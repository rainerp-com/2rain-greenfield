/**
 * OUTSIDE-1-A4: "Agree to these words", a thing any action can ask
 * (`wordsAgreed`). The words are a text of the design. A person's yes is given
 * on the page of the record alone, and is kept in the change document of that
 * very action: who, when, the whole words and their digest. Nothing changes
 * such a document, so an old yes keeps its own words whatever the design says
 * later. Who agreed is whoever the document names; nothing here lets anybody
 * from outside write one.
 */
import type {
  AgreedWords,
  CompiledMoveCondition,
} from './move-condition-schema.js';

/** The digests a person ticked, in the reviewed input of the action. */
export const WORDS_READ = 'wordsRead';
/** As many as an action can ask for. */
const MOST = 12;
const DIGEST = /^[0-9a-f]{64}$/u;

/** What a press says it agrees to; empty for anything that is no such list. */
export const wordsReadOf = (value: unknown): readonly string[] =>
  Array.isArray(value) &&
  value.length <= MOST &&
  value.every((one) => typeof one === 'string' && DIGEST.test(one))
    ? [...new Set(value as string[])]
    : [];

const KEPT = 'wordsAgreed.';
/** The entry of a change document that keeps a yes: one for each text. */
export const agreedEntry = (digest: string): string => `${KEPT}${digest}`;
export const isAgreedEntry = (fieldId: string): boolean =>
  fieldId.startsWith(KEPT);
export const wordsKept = (words: AgreedWords): string =>
  JSON.stringify({
    consentId: words.consentId,
    revision: words.revision,
    locale: words.locale,
    title: words.title,
    text: words.text,
  });
/** The history's words for it: the text as it was agreed to, and its digest,
 * by which it can be compared. Told from what was kept, never from the design. */
export function agreedWordsSaid(fieldId: string, kept: unknown): string {
  let words: { title?: unknown; text?: unknown } = {};
  try {
    words = JSON.parse(String(kept)) as typeof words;
  } catch {
    // An entry nobody can read is still told.
  }
  const { title, text } = words;
  return typeof title === 'string' && typeof text === 'string'
    ? `Agreed to “${title}”: ${text} (check number ${fieldId.slice(KEPT.length)})`
    : 'Agreed to words that cannot be read any more';
}

/** One text an action asks a person to agree to now. */
export interface WordsAsked {
  readonly digest: string;
  readonly title: string;
  readonly text: string;
}

/** The words an action asks for, whichever records it asks them of. */
export const wordsOf = (
  effect: unknown,
): readonly Extract<CompiledMoveCondition, { kind: 'wordsAgreed' }>[] =>
  (
    (effect as { readonly conditions?: readonly CompiledMoveCondition[] })
      .conditions ?? []
  ).filter((one) => one.kind === 'wordsAgreed');
