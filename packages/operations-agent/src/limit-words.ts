/**
 * AI-BASE-1: a limit of the company in words, the same on every page, in the
 * review of who adds or lifts it, and in its result.
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import type { AiLimit, LimitedKind, LimitSum } from './run-rights.js';

export const DEED_WORDS: Readonly<Record<LimitedKind, string>> = {
  read: 'Looking things up',
  reversibleEdit: 'Changes that can be undone',
  createUpdate: 'Adding and changing records',
  bulk: 'Many changes at once',
  deleteRetire: 'Removing and archiving',
  customize: 'Changing how the software works',
  permissions: 'Rights and access',
  signForBusiness: 'Signing for the business',
  outwardSend: 'Sending something out of the company',
  moneyMoving: 'Money, stock and postings',
  askPerson: 'Asking another person something',
};
/**
 * The kinds the host asks the limits about today: every write the AI has. It
 * looks things up without asking, and has no tool yet that changes the design
 * or rights, or that signs: a limit on those would hold nothing, so it is not
 * offered. "Everything it does" covers them from the day it has them.
 */
export const LIMITED_DEEDS = [
  'reversibleEdit',
  'createUpdate',
  'bulk',
  'deleteRetire',
  'outwardSend',
  'moneyMoving',
  'askPerson',
] as const satisfies readonly LimitedKind[];
export const ALL_DEEDS = 'Everything it does';
export const ALL_RECORDS = 'All records';
export const HOW_WORDS: Readonly<Record<AiLimit['how'], string>> = {
  ask: 'Asks first',
  never: 'Never does it',
};
export const WHEN_WORDS: Readonly<Record<AiLimit['when'], string>> = {
  always: 'Always',
  nobodyThere: 'Only when nobody is in the chat',
};

/** An amount in the smallest unit of its currency, as people write it. */
export function amountWords({
  currency,
  amount,
}: NonNullable<AiLimit['above']>): string {
  const units =
    (CURRENCY_MINOR_UNITS_V0 as Readonly<Record<string, number>>)[currency] ??
    0;
  const digits = amount.toString().padStart(units + 1, '0');
  const at = digits.length - units;
  const whole = digits.slice(0, at).replace(/\B(?=(?:\d{3})+$)/gu, ',');
  return `${whole}${units ? `.${digits.slice(at)}` : ''} ${currency}`;
}

export interface LimitWords {
  readonly how: string;
  readonly deeds: string;
  readonly records: string;
  readonly when: string;
  readonly above: string;
}
export const limitWords = (
  { kinds, recordTypeIds, how, when, above }: Omit<AiLimit, 'limitId'>,
  typeName: (entityId: string) => string,
): LimitWords => ({
  how: HOW_WORDS[how],
  deeds:
    kinds === 'all'
      ? ALL_DEEDS
      : kinds.map((kind) => DEED_WORDS[kind]).join(', '),
  records:
    recordTypeIds === 'all'
      ? ALL_RECORDS
      : recordTypeIds.map(typeName).join(', '),
  when: WHEN_WORDS[when],
  above: above ? `${amountWords(above)} in one chat` : 'Any amount',
});

/** On the card, for each limit with an amount: what the yes then answers. */
export function sumSentence({ above, before, total, now }: LimitSum): string {
  const wants = `Your company wants to be asked above ${amountWords(above)} in one chat.`;
  if (!now)
    return `${wants} How much this comes to is not known before it is done. Your yes covers it, whatever it is.`;
  const what = now.map(amountWords).join(' and ');
  if (now.some(({ currency }) => currency !== above.currency))
    return `${wants} This is ${what}, which cannot be compared with that.`;
  // What was done before had no amount, or one in another currency.
  if (!total)
    return `${wants} How much was done before is not known in ${above.currency}; this one is ${what}.`;
  return before === null || before.amount === 0n
    ? `${wants} This comes to ${amountWords(total)}.`
    : `${wants} With the ${amountWords(before)} that this chat and those it opened did since your last yes to this, it comes to ${amountWords(total)}.`;
}
/** What no limit with an amount adds together. */
export const NOT_ADDED =
  'Amounts are added up over one chat and the chats it opens, from one yes to the next. A second chat, a routine that begins a new chat each day, and each job over many records are counted by themselves.';

/** In one line, for who hears it or picks it from others. */
export const limitSentence = (words: LimitWords): string =>
  [
    `${words.how}: ${words.deeds}`,
    words.records,
    words.when,
    ...(words.above === 'Any amount' ? [] : [`above ${words.above}`]),
  ].join(', ');
