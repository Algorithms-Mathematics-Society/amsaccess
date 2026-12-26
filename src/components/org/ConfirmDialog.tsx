"use client";

import { useCallback, useId, useRef, useState } from "react";
import { Modal } from "@/components/Modal";

export type ConfirmOptions = {
  title: string;
  /** What happens, to whom, and whether it can be undone. */
  body: React.ReactNode;
  /** Repeat the verb and the object: "End contest", "Revoke Priya's login". */
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** For actions that cannot be undone and hit everyone: the user must type this word. */
  typeToConfirm?: string;
  /** The action cannot go ahead yet; the body says why. */
  blocked?: boolean;
};

type Press = { x: number; y: number; at: number };

/** The last press of a mouse or a finger in this page. Keys and assistive
 * technology report a click count of 0: they are not aimed at a place. */
let lastPress: Press | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(
    "click",
    (event) => {
      if (event.detail > 0) lastPress = pressOf(event);
    },
    true,
  );
}

function pressOf(event: MouseEvent): Press {
  return { x: event.clientX, y: event.clientY, at: event.timeStamp };
}

/** Whether a press follows another one at once and at the same place. The
 * click count alone does not say so: Safari counts every tap as a first one. */
function repeats(event: MouseEvent, first: Press) {
  return (
    event.detail > 0 &&
    Math.hypot(event.clientX - first.x, event.clientY - first.y) < 44 &&
    (event.detail > 1 || event.timeStamp - first.at < 500)
  );
}

/**
 * One confirmation pattern for every risky action in the console.
 *
 * `const [dialog, confirm] = useConfirm();` then render `{dialog}` and
 * `if (!(await confirm({...}))) return;` before the request.
 */
export function useConfirm(): [React.ReactNode, (options: ConfirmOptions) => Promise<boolean>] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [typed, setTyped] = useState("");
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const opening = useRef<Press | null>(null);
  const titleId = useId();
  const bodyId = useId();
  const inputId = useId();

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    opening.current = lastPress;
    setTyped("");
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  function close(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  }

  // The second half of a double click or a double tap is meant for the button
  // that opened the dialog, and lands on whatever the dialog puts there. It
  // answers nothing, and it leaves the focus where it is.
  function skipRepeat(event: React.MouseEvent) {
    if (!opening.current || event.detail === 0) return;
    if (!repeats(event.nativeEvent, opening.current)) {
      opening.current = null;
      return;
    }
    opening.current = pressOf(event.nativeEvent);
    event.preventDefault();
    event.stopPropagation();
  }

  // In a low window the browser would leave the field behind the buttons. Its
  // scroll margin is higher than they are.
  function showField(field: HTMLElement) {
    field.parentElement?.scrollIntoView({ block: "nearest" });
  }

  const word = options?.typeToConfirm;
  const blocked =
    Boolean(options?.blocked) ||
    (Boolean(word) && typed.trim().toUpperCase() !== word!.toUpperCase());

  const dialog = options && (
    <div className="contents" onMouseDownCapture={skipRepeat} onClickCapture={skipRepeat}>
      <Modal open onClose={() => close(false)} labelledBy={titleId} describedBy={bodyId} cardClassName="max-w-md">
        <form
          // Scrolls in a low window, and the buttons stay in view.
          className="overflow-y-auto px-5 pt-5 text-left"
          onSubmit={(event) => {
            event.preventDefault();
            if (!blocked) close(true);
          }}
        >
          <h2 id={titleId} className="break-words text-base font-semibold text-slate-950">{options.title}</h2>
          <div id={bodyId} className="mt-2 space-y-2 break-words text-sm text-slate-700">{options.body}</div>
          {word && (
            <div className="mt-4 scroll-mb-24">
              <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
                Type <span className="font-mono">{word}</span> to confirm
              </label>
              <input
                id={inputId}
                value={typed}
                onFocus={(event) => showField(event.currentTarget)}
                onChange={(event) => {
                  setTyped(event.target.value);
                  showField(event.currentTarget);
                }}
                autoComplete="off"
                className="mt-1 w-full rounded-md border border-slate-400 px-3 py-2 font-mono text-sm"
              />
            </div>
          )}
          <div className="sticky bottom-0 -mx-5 mt-2 flex justify-end gap-2 bg-white px-5 pb-5 pt-3">
            <button
              type="button"
              onClick={() => close(false)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 [@media(pointer:coarse)]:min-h-[44px]"
            >
              {options.cancelLabel ?? "Cancel"}
            </button>
            <button
              type="submit"
              disabled={blocked}
              className={`rounded-md px-3 py-2 text-sm font-medium text-white disabled:opacity-40 [@media(pointer:coarse)]:min-h-[44px] ${
                options.danger ? "bg-red-700 hover:bg-red-800" : "bg-slate-900 hover:bg-slate-800"
              }`}
            >
              {options.confirmLabel}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );

  return [dialog, confirm];
}
