import type { ComponentProps } from "react";

/** The black button of the console: the one main action of a page, form or dialog.
 *  On a phone it is as high as a finger needs. */
export function MainButton({ className = "", ...rest }: ComponentProps<"button">) {
  return (
    <button
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-40 sm:min-h-0 ${className}`}
      {...rest}
    />
  );
}
