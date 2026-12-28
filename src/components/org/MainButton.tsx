import type { ComponentProps } from "react";

/** The black button of the console: the one main action of a page, form or dialog. */
export function MainButton({ className = "", ...rest }: ComponentProps<"button">) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-40 ${className}`}
      {...rest}
    />
  );
}
