/**
 * AI-BASE-1: a limit of the company in words, the same on every page, in the
 * review of who adds or lifts it, and in its result.
 */
import { CURRENCY_MINOR_UNITS_V0 } from '../../canonical-model/src/index.js';
import type {
  AiLimit,
  LimitCount,
  LimitedKind,
  LimitSum,
} from './run-rights.js';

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
  askPerson: 'Asking or telling a colleague something',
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

/** How the design calls what a limit names. */
export interface LimitNames {
  type(entityId: string): string;
  steps(entityId: string, operationIds: readonly string[]): readonly string[];
  /** The steps it has now that are not among these, by other names. */
  otherSteps(
    entityId: string,
    named: readonly string[],
    then: readonly string[],
  ): readonly string[];
  amount(entityId: string, id: string): string;
}

export interface LimitWords {
  readonly how: string;
  readonly deeds: string;
  readonly records: string;
  readonly when: string;
  readonly above: string;
  /** By which amount `above` goes; empty where any amount will do. */
  readonly by: string;
  /** All of it in one line, for who hears it or picks it from others. */
  readonly sentence: string;
}

const EVERY_AMOUNT = 'Any amount';
/** What a limit with a number counts. */
export const COUNTS = 'How many records, or people told or asked';
const manyWords = (many: number): string =>
  many.toString().replace(/\B(?=(?:\d{3})+$)/gu, ',');
/** The number of a limit, on the limit and in the proof of an act alike. */
export const manyInChat = (many: number): string =>
  `${manyWords(many)} in one chat`;

/** "Site entry" as people say several of them within a sentence. */
function several(label: string): string {
  const words = label
    .split(' ')
    .map((word) => (/^\p{Lu}\p{Ll}*$/u.test(word) ? word.toLowerCase() : word))
    .join(' ');
  return /s$/iu.test(words)
    ? words
    : /[^aeiou]y$/iu.test(words)
      ? `${words.slice(0, -1)}ies`
      : `${words}${/(?:x|z|ch|sh)$/iu.test(words) ? 'es' : 's'}`;
}

export function limitWords(
  {
    kinds,
    recordTypeIds,
    how,
    when,
    above,
    steps,
    stepsThen,
    goesBy,
    aboveMany,
  }: Omit<AiLimit, 'limitId'>,
  names: LimitNames,
): LimitWords {
  const [typeId] = recordTypeIds === 'all' ? [] : recordTypeIds;
  const named = steps && typeId ? names.steps(typeId, steps) : null;
  // What the type got after the limit was set is held as well, so it is said.
  const newer =
    steps && typeId ? names.otherSteps(typeId, steps, stepsThen ?? []) : [];
  const also =
    newer.length === 0
      ? ''
      : `. ${
          stepsThen
            ? 'New since then, and held as well'
            : 'It is not known whether these came later, so the AI asks first'
        }: ${newer.join(', ')}`;
  const amount = above && goesBy && typeId ? names.amount(typeId, goesBy) : '';
  const words = {
    how: HOW_WORDS[how],
    deeds: named
      ? `${named.join(', ')}${also}`
      : kinds === 'all'
        ? ALL_DEEDS
        : kinds.map((kind) => DEED_WORDS[kind]).join(', '),
    records:
      recordTypeIds === 'all'
        ? ALL_RECORDS
        : recordTypeIds.map((id) => names.type(id)).join(', '),
    when: WHEN_WORDS[when],
    above: above
      ? `${amountWords(above)} in one chat`
      : aboveMany !== undefined
        ? manyInChat(aboveMany)
        : EVERY_AMOUNT,
    by: above
      ? amount || 'What the step itself names or books'
      : aboveMany !== undefined
        ? COUNTS
        : '',
  };
  const by = amount ? ` by ${amount}` : '';
  const sentence =
    named && typeId
      ? [
          `${how === 'ask' ? 'Asks first before' : 'Never does'} ${named.join(' or ')} on ${several(names.type(typeId))}`,
          ...(when === 'always' ? [] : ['only when nobody is in the chat']),
          ...(above ? [`above ${amountWords(above)}${by}`] : []),
          ...(aboveMany === undefined ? [] : [`above ${words.above}`]),
        ]
      : [
          `${words.how}: ${words.deeds}`,
          words.records,
          words.when,
          ...(above ? [`above ${words.above}${by}`] : []),
          ...(aboveMany === undefined ? [] : [`above ${words.above}`]),
        ];
  return { ...words, sentence: `${sentence.join(', ')}${also}` };
}

/** On the card, for each limit with an amount: what the yes then answers. */
export function sumSentence(sum: LimitSum | LimitCount): string {
  return 'aboveMany' in sum ? countSentence(sum) : amountSentence(sum);
}
function countSentence({ aboveMany, before, total, now }: LimitCount): string {
  const wants = `Your company wants to be asked above ${manyWords(aboveMany)} in one chat.`;
  if (now === null)
    return `${wants} How many this is about is not known before it is done. Your yes covers it, whatever it is.`;
  if (total === null)
    return `${wants} How many were done before is not known; this is ${manyWords(now)}.`;
  return !before
    ? `${wants} This is ${manyWords(total)}.`
    : `${wants} With the ${manyWords(before)} that this chat and those it opened did since your last yes to this, it comes to ${manyWords(total)}.`;
}
function amountSentence({
  above,
  before,
  total,
  now,
  begun,
}: LimitSum): string {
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
    : `${wants} With the ${amountWords(before)} that this chat and those it opened ${begun ? 'began' : 'did'} since your last yes to this, it comes to ${amountWords(total)}.${begun ? ' A change to many records counts whole from its beginning, also when it was stopped.' : ''}`;
}
/** What no limit with an amount adds together. */
export const NOT_ADDED =
  'Amounts and numbers are added up over one chat and the chats it opens, from one yes to the next. A change to many records counts whole from its beginning, also when it was stopped. A second chat, and a routine that begins a new chat each day, are counted by themselves.';
