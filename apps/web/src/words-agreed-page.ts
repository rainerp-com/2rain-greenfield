/**
 * OUTSIDE-1-A4: what the page that asks a person to agree to words sends
 * (`wordsQuestion` in `surface-runtime.ts` draws it). What was ticked travels by
 * the digest of the words that stood beside it.
 */
import type { WordsAsked } from '../../../packages/canonical-model/src/words-agreed.js';

const TICK = /^agree_([0-9a-f]{64})$/u;

/** The digests of the words this submission ticked. */
export const wordsTicked = (
  submission: Readonly<Record<string, unknown>>,
): readonly string[] =>
  Object.entries(submission).flatMap(([name, value]) => {
    const digest = TICK.exec(name)?.[1];
    return digest && value === 'yes' ? [digest] : [];
  });
export const isWordsTick = (name: string): boolean => TICK.test(name);

/** Which words still have to be read, and whether they are others than those
 * that were ticked; null: nothing. */
export function wordsStillToRead(
  asked: readonly WordsAsked[],
  ticked: readonly string[],
): { readonly words: readonly WordsAsked[]; readonly changed: boolean } | null {
  if (asked.every(({ digest }) => ticked.includes(digest))) return null;
  return {
    words: asked,
    changed: ticked.some(
      (digest) => !asked.some((one) => one.digest === digest),
    ),
  };
}
