/**
 * BOOKS-HANDS-1: what a review asks a person to choose before it can be read,
 * answered by name. The review itself hands over what may be chosen, so nothing
 * else can be meant. The assistant may propose one of them; only the person's
 * words, or a record that the plan rests on, let it be taken without a question.
 * In every other case the plan waits as a card that names it.
 */
import {
  CashAccountChoiceNeeded,
  SpreadEndChoiceNeeded,
} from '../../runtime/src/semantic-operation-gateway.js';

/** The answers as the gateway takes them. */
export type ReviewChosen = {
  readonly cashAccount?: string;
  readonly endsRecord?: string;
};
export type ReviewAsk = 'account' | 'ends';
export const REVIEW_ASKS: readonly ReviewAsk[] = ['account', 'ends'];

interface Choice {
  readonly id: string;
  /** In full, as a person reads it. */
  readonly label: string;
  /** What else it is known by. */
  readonly names: readonly string[];
  /** Of an account: which of its names is its number. */
  readonly number?: string;
}
export interface ReviewQuestion {
  readonly ask: ReviewAsk;
  readonly key: keyof ReviewChosen;
  readonly says: string;
  /** What the card says of a choice that nobody made. */
  readonly proposes: (label: string) => string;
  readonly choices: readonly Choice[];
}

/** The question a review stopped at, or null where it stopped for another reason. */
export function reviewQuestion(error: unknown): ReviewQuestion | null {
  if (error instanceof CashAccountChoiceNeeded)
    return {
      ask: 'account',
      key: 'cashAccount',
      says: 'This company has more than one cash or bank account the money can go through',
      proposes: (label) =>
        `Nobody said which account the money goes through. The AI proposes ${label}: with your yes it is booked there.`,
      choices: error.choices.map(({ accountId, code, currency, label }) => {
        // CURRENCY-1 says its currency behind the name; nobody has to say it.
        const beside = ` (${String(currency)})`;
        return {
          id: accountId,
          label: `${code} ${label}`,
          names: [
            code,
            label,
            ...(currency && label.endsWith(beside)
              ? [label.slice(0, -beside.length)]
              : []),
          ],
          number: code,
        };
      }),
    };
  if (error instanceof SpreadEndChoiceNeeded)
    return {
      ask: 'ends',
      key: 'endsRecord',
      says: 'No month is due now. A cost that still has months to book can be ended early',
      proposes: (label) =>
        `Nobody said which cost ends early. The AI proposes ${label}: with your yes it ends.`,
      choices: error.choices.map(({ recordId, words }) => ({
        id: recordId,
        label: words,
        names: [],
      })),
    };
  return null;
}

const plain = (text: string) =>
  text.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();

/** The one choice these words name, or why none is taken, in words. */
export function chosenOf(
  { ask, says, choices }: ReviewQuestion,
  said: string | undefined,
): { readonly choice: Choice } | { readonly refused: string } {
  const listed = choices.map(({ label }) => JSON.stringify(label)).join(', ');
  const how = `Nothing was planned. Ask the person which one unless they said it, then plan this step again with arguments {"${ask}": "<one of these>"}: ${listed}. One that you propose yourself is shown to them on a card, and waits for their yes.`;
  if (said === undefined) return { refused: `${says}. ${how}` };
  const words = plain(said);
  const whole = choices.filter(
    ({ id, label }) => plain(label) === words || id === said.toLowerCase(),
  );
  const found = whole.length
    ? whole
    : choices.filter(({ names }) =>
        names.some((name) => plain(name) === words),
      );
  if (found.length === 1) return { choice: found[0]! };
  return {
    refused: found.length
      ? `${JSON.stringify(said)} is the name of several of them. ${how}`
      : `${JSON.stringify(said)} is none of the choices. ${says}. ${how}`,
  };
}

const escaped = (part: string) =>
  part.trim().replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
/** What stands before the account that money goes through. */
const THROUGH = String.raw`(?<![\p{L}\p{N}])(?:from|out\s+of|through|via|into|use|using|with)\s+(?:(?:the|our|my)\s+)?`;
/** What may stand after it. Any other word names something else: a bank
 * statement, the fee of the bank. Too narrow costs a card, too wide a booking. */
const ENDS =
  /^(?:\s+account)?(?:\s*$|\s*\n\s*\n|\s*[.,;:!?)]+(?:\s|$)|\s+(?:today|please|and|on|for|to)(?![\p{L}\p{N}'’-]))/iu;
const NOT = /(?:\b(?:not|never|without|cannot)\b|n['’]t\b)[^.,;:!?\n]*$/iu;

/**
 * The choices that the person's own words name, by their ID: as the whole
 * answer, or as what the money goes through ("from the bank", "via account
 * 1010"). Narrow on purpose: what is not found here is asked on a card. A bare
 * number may be an amount, and a name inside a longer one ("Bank Street
 * Supplies", "the bank statement") is something else.
 */
export function saidIn(
  words: string,
  { choices }: Pick<ReviewQuestion, 'choices'>,
): ReadonlySet<string> {
  const answers = words
    .split(/\n\s*\n/u)
    .map((part) => plain(part).replace(/[.!]$/u, ''));
  const found = choices.flatMap(({ id, label, names, number }) => {
    const spoken = [label, ...names];
    if (spoken.some((name) => answers.includes(plain(name))))
      return [{ id, from: -1, to: -1 }];
    const parts = spoken.map((name) =>
      name === number ? `account\\s+${escaped(name)}` : escaped(name),
    );
    return parts.flatMap((part) =>
      [
        ...words.matchAll(
          new RegExp(`${THROUGH}${part}(?![\\p{L}\\p{N}])`, 'giu'),
        ),
      ].flatMap((match) => {
        const to = match.index + match[0].length;
        return NOT.test(words.slice(0, match.index))
          ? []
          : [{ id, from: match.index, to }];
      }),
    );
  });
  // "Bank" at the beginning of "Bank savings" is not meant.
  const meant = found.filter(
    (one) =>
      !found.some((other) => other.from === one.from && other.to > one.to),
  );
  // One that goes on as something else names nothing alone. Beside another one
  // it still counts: two were spoken of, and the card asks.
  return new Set(
    meant.some(({ to }) => to < 0 || ENDS.test(words.slice(to)))
      ? meant.map(({ id }) => id)
      : [],
  );
}

/** A field in which a record says an account of the company. */
const SAYS_ACCOUNT = /_account(?:_code|_number)?$/u;

/** The choices that these values of a record name, each whole. On a record that
 * is only linked a bare number may be somebody else's: our number there. */
export function recordedIn(
  values: Readonly<Record<string, unknown>>,
  question: ReviewQuestion,
  linked: boolean,
): readonly string[] {
  return question.ask !== 'account'
    ? []
    : Object.entries(values).flatMap(([fieldId, value]) => {
        if (!SAYS_ACCOUNT.test(fieldId) || typeof value !== 'string') return [];
        const found = chosenOf(question, value);
        if (!('choice' in found)) return [];
        const { id, number } = found.choice;
        return linked && number !== undefined && plain(value) === plain(number)
          ? []
          : [id];
      });
}
