/**
 * OUTSIDE-1-A4: "Agree to these words" as Customize writes it, for the form,
 * the assistant and the approver. The words are held as a signature slot holds
 * its own: an ID, a version, a language, a title and the text.
 */
import { z } from 'zod';

import {
  ConsentTextSchema,
  ConsentTitleSchema,
} from '../../canonical-model/src/consent-schema.js';
import {
  MAX_MOVE_CONDITIONS,
  type AgreedWords,
  type MoveConditionDefinition,
} from '../../canonical-model/src/move-condition.js';
import { localOf, namespaceOf, type Json } from './apply/shared.js';
import { CONSENT_LOCALES, consentWords } from './signature-slot-draft.js';

type WordsAgreed = Extract<MoveConditionDefinition, { kind: 'wordsAgreed' }>;
export const wordsParts = {
  /** What they are called, as the page and the history say it. */
  title: ConsentTitleSchema,
  text: ConsentTextSchema,
  /** The language they are written in; without it, English. */
  locale: z.enum(CONSENT_LOCALES).optional(),
};
export const WordsAgreedRequirement = z.strictObject({
  kind: z.literal('wordsAgreed'),
  ...wordsParts,
});
export type WordsAgreedRequirement = z.infer<typeof WordsAgreedRequirement>;

/** As typed on a form or by the assistant: one kind of line end, one normal
 * form. Throws the sentence that says what is wrong. */
export function wordsRequirement(typed: {
  readonly title?: unknown;
  readonly text?: unknown;
  readonly locale?: unknown;
}): WordsAgreedRequirement {
  const plain = (value: unknown) =>
    (typeof value === 'string' ? value : '')
      .replace(/\r\n?/gu, '\n')
      .trim()
      .normalize('NFC');
  const title = plain(typed.title);
  if (!title || title.length > 120)
    throw new Error('Give the words a title of at most 120 characters.');
  const text = consentWords(plain(typed.text));
  if (/[<>]/u.test(title + text))
    throw new Error(
      'The words are shown as plain text. Leave out the signs < and >.',
    );
  const locale = CONSENT_LOCALES.find((one) => one === typed.locale);
  return { kind: 'wordsAgreed', title, text, ...(locale && { locale }) };
}

const sameTitle = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
/** What a condition asks, whatever version its words are: for telling whether
 * the same thing stands on an action already. */
export const wordsApart = (one: Json): Json => {
  if (one.kind !== 'wordsAgreed') return one;
  const { revision, ...words } = one.consent as Record<string, unknown>;
  void revision;
  return { ...one, consent: words };
};
/** The same, whatever the words say: one title is one thing to agree to. */
export const wordsByTitle = (one: Json): Json =>
  one.kind === 'wordsAgreed'
    ? {
        kind: one.kind,
        title: (one.consent as AgreedWords).title.toLowerCase(),
      }
    : one;

/**
 * Asked by this one action alone, as a text or a number is: a yes says why
 * THIS action was made. Words under a title that is there already take the
 * place of the older ones as their next version, and are asked anew of
 * whichever records this change says; a yes to the older ones counts no more.
 * Returns why it cannot be asked, or null.
 */
export function applyWordsAgreed(
  definition: Json,
  move: Json,
  { title, text, locale = 'en-CA' }: WordsAgreedRequirement,
  where: { readonly action: string; readonly type: string },
): string | null {
  const had = (move.conditions ?? []) as MoveConditionDefinition[];
  const at = had.findIndex(
    (one) => one.kind === 'wordsAgreed' && sameTitle(one.consent.title, title),
  );
  const older = at < 0 ? undefined : (had[at] as WordsAgreed).consent;
  if (older?.text === text && older.title === title && older.locale === locale)
    return `“${where.action}” on ${where.type} already asks to agree to exactly these words.`;
  if (!older && had.length >= MAX_MOVE_CONDITIONS)
    return `“${where.action}” on ${where.type} already looks at ${String(MAX_MOVE_CONDITIONS)} things.`;
  const condition: WordsAgreed = {
    kind: 'wordsAgreed',
    consent: {
      consentId: `${namespaceOf(definition)}:consent.${localOf(String(move.transitionId)).replace(/^transition\./u, '')}`,
      revision: (older?.revision ?? 0) + 1,
      locale,
      title,
      text,
    },
    otherwise: 'refuse',
  };
  move.conditions = older ? had.with(at, condition) : [...had, condition];
  return null;
}

/** One wording for the form, the approver and the assistant. */
export const WORDS_AGREED_WORDS =
  'Whoever makes the action reads the words on the page of the record, ticks a box that is never ticked beforehand, and only then goes on. The history of the record keeps the very words, their check number, who agreed and when; nobody can change that afterwards. Only this action asks for it: another action into the same stage does not. Once somebody agreed for a record, this action asks nobody again for it until the words change; then it asks anew, and the old yes stays in the history with its own words. A workflow, the clock, the assistant and a press on many records at once cannot agree: they are refused while nobody did.';

export const wordsAgreedSentence = (
  type: string,
  moves: string,
  { consent }: WordsAgreed,
  /** Whether the page of the type shows its changes (`changeHistories`). */
  told: boolean,
): string =>
  `${moves} on ${type} is refused until a person has agreed to these words for that record. “${consent.title}” (version ${String(consent.revision)}, ${consent.locale}): “${consent.text}” ${WORDS_AGREED_WORDS}${told ? '' : ` The page of a ${type} does not show its changes yet: switch that on to read who agreed. What is agreed before that is kept as well and is then shown too.`}`;

/** Said when the words under a title change, beside the sentence above. */
export const wordsChangedSentence = (
  was: MoveConditionDefinition,
  now: MoveConditionDefinition,
): string =>
  was.kind === 'wordsAgreed' &&
  now.kind === 'wordsAgreed' &&
  was.consent.revision !== now.consent.revision
    ? ` Until now these were the words (version ${String(was.consent.revision)}): “${was.consent.text}” Whoever agreed to those is asked again.`
    : '';

export const WORDS_AGREED_GUIDANCE =
  'wordsAgreed (title, text, optional locale) makes the person agree to these very words at this one action ("they agree to our terms before Send"): plain text of 20 to 4000 characters as the person gave it, never written by you; refuse only. The same title again with another text replaces it.';
