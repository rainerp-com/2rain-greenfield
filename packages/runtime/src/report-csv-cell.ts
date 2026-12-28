/** One cell of a report's file; words that a spreadsheet would run are quoted. */
export function csvCell(value: string, numeric = false) {
  const text =
    !numeric &&
    (/^[=+@-]/u.test(value.trimStart()) ||
      (value.length > 0 && value.charCodeAt(0) < 32))
      ? "'" + value
      : value;
  return '"' + text.replaceAll('"', '""') + '"';
}
