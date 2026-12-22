/**
 * HARDEN-1: linear-time trims for the anchored repetitions code scanning
 * flagged (`/0+$/u`, `/^_+|_+$/gu`). A global regular expression retries an
 * end-anchored run at every position, which is quadratic on a long run that
 * is not at the end. These scan once from each end and give the same result.
 */

/** `text.replace(/c+$/u, '')` for one ASCII character `c`. */
export function withoutTrailing(text: string, character: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === character) end -= 1;
  return text.slice(0, end);
}

/** `text.replace(/^c+/u, '')` for one ASCII character `c`. */
export function withoutLeading(text: string, character: string): string {
  let start = 0;
  while (start < text.length && text[start] === character) start += 1;
  return text.slice(start);
}

/**
 * `text.replaceAll(/^a+|b+$/gu, '')` for ASCII characters `a` and `b`
 * (CODE-SCAN-CLEAN-1: `a` and `b` may differ, as in `(` and `)`).
 */
export function withoutEdges(
  text: string,
  character: string,
  last: string = character,
): string {
  return withoutTrailing(withoutLeading(text, character), last);
}
