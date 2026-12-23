"use client";

import { useId } from "react";
import { X } from "lucide-react";
import { Modal } from "@/components/Modal";

export type ViewerPicture = {
  src: string;
  /** What to call it: "Something that looks like a phone, 1:10". */
  label: string;
  /** The clock time, in full. */
  time: string;
};

/**
 * One picture, whole and as large as the screen allows.
 *
 * Whether a dark shape is a phone or a calculator is decided here, so nothing
 * is cut off. Previous and Next stay in place, because the judgement is a
 * comparison and closing the picture between two of them would lose it.
 */
export function PictureViewer({
  pictures,
  index,
  onMove,
  onClose,
}: {
  pictures: ViewerPicture[];
  index: number | null;
  onMove: (next: number) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const picture = index === null ? undefined : pictures[index];
  const move = (by: number) => {
    const next = (index ?? 0) + by;
    if (next >= 0 && next < pictures.length) onMove(next);
  };
  // `aria-disabled`, not `disabled`: a button that is switched off under the
  // finger loses the focus, and Escape would no longer reach the dialog.
  const step = (label: string, by: number) => {
    const off = !pictures[(index ?? 0) + by];
    return (
      <button
        type="button"
        aria-disabled={off}
        onClick={() => move(by)}
        className={`min-h-11 rounded-lg px-3 text-sm font-medium text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 ${off ? "opacity-40" : "hover:bg-slate-100"}`}
      >
        {label}
      </button>
    );
  };
  return (
    <Modal
      open={picture !== undefined}
      onClose={onClose}
      labelledBy={titleId}
      cardClassName="max-w-5xl"
    >
      {picture && (
        <div
          className="flex min-h-0 flex-col"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") move(-1);
            if (event.key === "ArrowRight") move(1);
          }}
        >
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-2">
            <div className="min-w-0" aria-live="polite">
              <p
                id={titleId}
                className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]"
              >
                {picture.label}
              </p>
              <p className="text-xs tabular-nums text-slate-500">
                {picture.time}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={picture.src}
            src={picture.src}
            alt={picture.label}
            className="h-[65vh] w-full bg-slate-100 object-contain"
          />
          {pictures.length > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-2 py-1">
              {step("Previous", -1)}
              <span className="text-xs tabular-nums text-slate-500">
                {(index ?? 0) + 1} of {pictures.length}
              </span>
              {step("Next", 1)}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
