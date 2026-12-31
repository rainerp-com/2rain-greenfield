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
const OF_NONE = 'none';
/** The entry of a change document that keeps a yes: one for each text, with the
 * company of the record, since one record ID may stand in two companies; for a
 * type without a company it says that there is none. */
export const agreedEntry = (digest: string, company: string | null): string =>
  `${KEPT}${digest}.${company?.toLowerCase() ?? OF_NONE}`;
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
/** The history's words for it: the text as it was agreed to, and all its digest
 * is worked out from, so that a reader can do so too; where the kept words do
 * not give it, that is said. Told from what was kept, never from the design. */
export function agreedWordsSaid(
  fieldId: string,
  kept: unknown,
  digestOf: (words: AgreedWords) => string,
): string {
  let words: Partial<Record<keyof AgreedWords, unknown>> = {};
  try {
    words = JSON.parse(String(kept)) as typeof words;
  } catch {
    // An entry nobody can read is still told.
  }
  const { title, text, revision, locale } = words;
  if (typeof title !== 'string' || typeof text !== 'string')
    return 'Agreed to words that cannot be read any more';
  const [digest = ''] = fieldId.slice(KEPT.length).split('.');
  let fits = false;
  try {
    fits = digestOf(words as AgreedWords) === digest;
  } catch {
    // Words that give no number at all do not give this one.
  }
  return `Agreed to “${title}” (version ${String(revision)}, ${String(locale)}): ${text} (check number ${digest}${fits ? '' : '; these words do not give that number, so they are not the ones that were agreed to'})`;
}

/** One text an action asks a person to agree to now. */
export interface WordsAsked {
  readonly digest: string;
  readonly title: string;
  readonly text: string;
  /** False: the action or its steps may still decide whether it is asked. */
  readonly sure: boolean;
}

/** OUTSIDE-1-A4: what whoever cannot agree on the spot (a Task, the assistant)
 * is told of an action that asks for words; null where none are left. */
export function wordsElsewhere(
  action: string,
  asked: readonly WordsAsked[],
): { readonly sentence: string; readonly sure: boolean } | null {
  const sure = asked.some((one) => one.sure);
  const named = asked.filter((one) => one.sure === sure);
  if (!named.length) return null;
  const titles = named.map(({ title }) => `“${title}”`).join(' and ');
  return {
    sure,
    sentence: `${action} ${sure ? 'asks' : 'may ask'} a person to agree to ${titles} first. That is done on the page of the record, by pressing ${action} there. ${sure ? 'Nobody can agree here, so here it is refused.' : 'Nobody can agree here, so if it asks, it is refused here.'}`,
  };
}

/** The words an action asks for, whichever records it asks them of. */
export const wordsOf = (
  effect: unknown,
): readonly Extract<CompiledMoveCondition, { kind: 'wordsAgreed' }>[] =>
  (
    (effect as { readonly conditions?: readonly CompiledMoveCondition[] })
      .conditions ?? []
  ).filter((one) => one.kind === 'wordsAgreed');
