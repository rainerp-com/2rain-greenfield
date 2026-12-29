/**
 * BOOKS-HANDS-1: what a review asks a person to choose before it can be read,
 * answered by name. The review itself hands over what may be chosen, so nothing
 * else can be meant; the assistant never chooses for the person.
 */
import {
  CashAccountChoiceNeeded,
  SpreadEndChoiceNeeded,
} from '../../runtime/src/semantic-operation-gateway.js';

/** The answers as the gateway takes them. */
export interface ReviewChosen {
  readonly cashAccount?: string;
  readonly endsRecord?: string;
}
export type ReviewAsk = 'account' | 'ends';
export const REVIEW_ASKS: readonly ReviewAsk[] = ['account', 'ends'];

interface Choice {
  readonly id: string;
  /** In full, as a person reads it. */
  readonly label: string;
  /** What else it is known by. */
  readonly names: readonly string[];
}
export interface ReviewQuestion {
  readonly ask: ReviewAsk;
  readonly key: keyof ReviewChosen;
  readonly says: string;
  readonly choices: readonly Choice[];
}

/** The question a review stopped at, or null where it stopped for another reason. */
export function reviewQuestion(error: unknown): ReviewQuestion | null {
  if (error instanceof CashAccountChoiceNeeded)
    return {
      ask: 'account',
      key: 'cashAccount',
      says: 'This company has more than one cash or bank account the money can go through',
      choices: error.choices.map(({ accountId, code, label }) => ({
        id: accountId,
        label: `${code} ${label}`,
        names: [code, label],
      })),
    };
  if (error instanceof SpreadEndChoiceNeeded)
    return {
      ask: 'ends',
      key: 'endsRecord',
      says: 'No month is due now. A cost that still has months to book can be ended early',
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
  const how = `Nothing was planned. Ask the person which one unless they said it, then plan this step again with arguments {"${ask}": "<one of these>"}: ${listed}.`;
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
