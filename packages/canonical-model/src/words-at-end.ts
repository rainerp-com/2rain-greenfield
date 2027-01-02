/**
 * Words at the end of a name or a sentence, found without a pattern that reads
 * the same spaces again and again: a long name takes no longer than its length.
 */

/** A name without one of these words at its end, and without the spaces before
 * it. A name that is only the word, or has no space before it, stays whole. */
export function withoutLastWord(name: string, last: RegExp): string {
  const at = last.exec(name)?.index;
  if (at === undefined) return name;
  const before = name.slice(0, at);
  const kept = before.trimEnd();
  return kept.length < before.length ? kept : name;
}

/** “A, B or C” as “A, B and C”: the first “or” after the last comma. */
export function orAsAnd(list: string): string {
  const at = list.indexOf(' or ', list.lastIndexOf(',') + 1);
  return at < 0 ? list : `${list.slice(0, at)} and ${list.slice(at + 4)}`;
}
