/** One quoted CSV field, exactly as given. For values that must not change. */
export const exactCsvCell = (value: unknown): string =>
  `"${String(value ?? "").replaceAll('"', '""')}"`;

/**
 * One quoted CSV field that a spreadsheet shows as text.
 *
 * Names and addresses come from the people themselves, and Excel runs a cell
 * that begins with = + - or @ as a formula, also after blanks. An apostrophe
 * in front keeps it text.
 */
export function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return exactCsvCell(
    /^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)
      ? `'${text}`
      : text,
  );
}
