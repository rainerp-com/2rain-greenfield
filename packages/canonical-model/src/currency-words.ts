/**
 * CURRENCY-1: what the books say about another currency, in whole sentences and
 * with the figures of the refusal. One place for every door: a page, a button,
 * the assistant and a workflow. Null for any other refusal.
 */
const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );
const day = (text: string) => {
  const [year = '', month = '', date = ''] = text.split('-');
  return `${String(Number(date))} ${MONTHS[Number(month) - 1] ?? month} ${year}`;
};

const DOES_NOT_ADD_UP =
  'What this entry is worth in the currency of the books does not follow from its rate. Try again; if it stays, tell whoever looks after the program.';

type Say = (told: readonly string[]) => string;
const SENTENCES: Readonly<Record<string, Say>> = {
  currencyNotSetUp: ([home, asked]) =>
    asked && home && home !== 'none'
      ? `These books are kept in ${home}. Set up ${asked} as another currency first, or write this in ${home}.`
      : 'These books are kept in one currency. Set up other currencies first.',
  currencyNeedsReview: ([asked]) =>
    `This journal is in ${asked ?? 'another currency'}, and is posted only after its rate and what it is worth in the currency of the books were read. Open the journal, press Post there and confirm what it shows.`,
  currencyNotHere: ([home, asked]) =>
    home && asked
      ? `This cannot be booked in ${asked}: these books are kept in ${home}, and this kind of entry is in ${home} only.`
      : 'This kind of entry is booked in the currency of the books only.',
  currencyTax: () =>
    'Tax on a paper in another currency is not booked yet: your accountant has to name the rate for tax first. Take the tax off, or write the paper in the currency of the books.',
  currencyKept: ([home, account]) =>
    home && account
      ? `Account ${account} is kept in ${home} only. What stands there keeps what it was worth on the day it came.`
      : 'This account is kept in the currency of the books only.',
  currencyAccount: ([account, kind]) =>
    `Account ${account && account !== 'none' ? account : 'without a code'} is not in use for ${kind === 'exchange_loss' ? 'exchange losses' : 'exchange gains'}. Put such an account first.`,
  currencyUnknown: ([asked]) =>
    `The books know no currency ${asked ? `“${asked}”` : 'of that name'}.`,
  currencyIsHome: ([home]) =>
    `${home ?? 'That currency'} is the currency of the books already. Name another one.`,
  currencyNamed: () => 'Name the other currencies these accounts are for.',
  accountCurrency: ([account, takes, asked]) =>
    account && takes && asked
      ? `Account ${account} is in ${takes} and takes no ${asked}. Choose an account in ${asked}, or say the currency of a new one first.`
      : 'That account is in another currency. Choose one in the currency of this entry.',
  accountHolds: ([account, held, asked]) =>
    account && held && asked
      ? `Account ${account} holds ${held} already, so it cannot be in ${asked}. Put a new account for ${asked}.`
      : 'That account holds another currency already. Put a new account.',
  accountSaysNone: ([account]) =>
    `${account ? `Account ${account}` : 'That account'} says no currency: only a bank account, a till, money on its way to the bank or a loan does.`,
  notOwnMoney: ([account]) =>
    `${account && account !== 'none' ? `“${account}”` : 'That'} is no cash or bank account in use in this company.`,
  sameCurrency: ([one]) =>
    `Both accounts are in ${one ?? 'one currency'}. That is money between two own accounts: use that act.`,
  clearingAccount: ([count]) =>
    count === '0' || count === undefined
      ? 'Money that changes its currency goes through an account in between. Put one of the kind currency_clearing first.'
      : 'There is more than one account in between (kind currency_clearing) in use. Switch off all but one.',
  dayAhead: ([today]) =>
    `Name today or an earlier day.${today ? ` Today is ${day(today)}.` : ''}`,
  exchangeUnknown: ([entry]) =>
    `Entry ${entry ?? 'with that number'} is no money that changed its currency.`,
  exchangeUndone: ([on]) =>
    `That was taken back already${on ? `, on ${day(on)}` : ''}.`,
  exchangeMatched: () =>
    'One of its two entries is matched with the bank. Undo the match first.',
  monthEndAhead: ([today]) =>
    `Name a day before today.${today ? ` Today is ${day(today)}.` : ''}`,
  monthEndNothing: ([on]) =>
    `Nothing is left to work out${on ? ` through ${day(on)}` : ''}: every open amount is at the rate of that day already.`,
  monthEndHalf: () => DOES_NOT_ADD_UP,
  monthEndUnbound: () => DOES_NOT_ADD_UP,
  closeCurrencyDue: ([asked, held, account, on]) =>
    asked && held && account && on
      ? `${asked} ${held} on account ${account} is not at the rate of ${day(on)} yet. Work out open amounts through ${day(on)} first.`
      : 'Amounts in another currency are not at the rate of that day yet. Work out open amounts first.',
  exchangeOfPaper: ([entry]) =>
    `Entry ${entry ?? 'with that number'} belongs to a payment. Take that payment off its papers and void it: both entries go back with it.`,
  cashMovedNeeded: ([account, home, paper]) =>
    account && home && paper
      ? `Account ${account} is in ${home}, and this is in ${paper}. Say how much ${home} the bank shows for it.`
      : 'That account is in another currency. Say what the bank shows for this there.',
  cashMovedInvalid: () =>
    'What the bank shows is an amount above nothing, such as 1392.40.',
  creditUsedOn: () =>
    'The paper this credit is used on is not in the books. Look again.',
  settlementDiverged: () => DOES_NOT_ADD_UP,
  settlementMissing: () => DOES_NOT_ADD_UP,
  settlementHalf: () => DOES_NOT_ADD_UP,
  settlementUnbound: () => DOES_NOT_ADD_UP,
  exchangeHalf: () => DOES_NOT_ADD_UP,
  exchangeUnbound: () => DOES_NOT_ADD_UP,
  homeCurrencyFrozen: ([home]) =>
    home && home !== 'none'
      ? `These books are kept in ${home}. That cannot change once they hold an entry.`
      : 'These books hold more than one currency, and that cannot change any more.',
  homeCurrencySeveral: ([held]) =>
    `These books hold ${held ? held : 'several currencies'} without a rate, so they stay apart by currency. Start new books to use currencies.`,
  homeAmountZero: () =>
    'At that rate this comes to nothing in the currency of the books. Check the rate and the amount.',
  homeAmountWrong: () => DOES_NOT_ADD_UP,
  homeAmountMissing: () => DOES_NOT_ADD_UP,
  homeUnbalanced: () => DOES_NOT_ADD_UP,
  takesBackUnnamed: () =>
    'What takes an entry in another currency back has to name it, so that it goes back at its own rate. Turn that entry back from its own page.',
  rateDays: () => 'Say in whole days how old a rate may be, from 0 to 31.',
  rateAhead: ([today]) =>
    `A rate is of today or of an earlier day.${today ? ` Today is ${day(today)}.` : ''}`,
  rateFarOff: ([typed, last, of]) =>
    typed && last && of
      ? `${typed} is more than a tenth away from the last rate, ${last} of ${day(of)}. If it is right, say so and go on.`
      : 'That rate is more than a tenth away from the last one. If it is right, say so and go on.',
  rateMissing: ([asked, of]) =>
    asked && of
      ? `There is no rate for ${asked} on or before ${day(of)}. Type one first.`
      : 'There is no exchange rate for these currencies on that day. Enter one first.',
  rateStale: ([asked, last, of]) =>
    asked && last && of
      ? `The last rate for ${asked} is of ${day(last)}. Type one for ${day(of)}.`
      : 'The last exchange rate for these currencies is too old for that day. Enter a newer one first.',
};

/** What an amount in another currency is worth in the currency of the books. */
export interface CurrencyWorth {
  /** Bound by the yes; it is never shown. */
  readonly rateId: string;
  readonly rate: string;
  readonly day: string;
  /** The currency of the books. */
  readonly currency: string;
  readonly amount: string;
  readonly worth: string;
}
/** As every review says it, before the yes. */
export const worthWords = (
  currency: string,
  told: Omit<CurrencyWorth, 'rateId'>,
): string =>
  `${currency} ${told.amount} at ${told.rate} of ${told.day}: ${told.currency} ${told.worth}.`;

/** RULE-ACCOUNT-1: what a step of a posting rule books, as the books tell it: one line
 * for each account and side, in the order of the entry. */
export interface RuleBooks {
  readonly paper: string;
  /** The day of the entry. */
  readonly bookedOn: string;
  /** In the money of the books. */
  readonly home: boolean;
  readonly lines: readonly {
    readonly side: 'D' | 'C';
    /** Its number and name. */
    readonly account: string;
    readonly amount: string;
  }[];
}
const NO_AMOUNT = 'You may not see the amount.';
/** The sentence before the yes, with its figures and as who may not see them reads it. */
export const ruleBooksWords = (told: RuleBooks): readonly [string, string] => {
  const on = `This step books on ${day(told.bookedOn)}`;
  const side = (one: RuleBooks['lines'][number]) =>
    `${one.account} (${one.side === 'D' ? 'debit' : 'credit'})`;
  return [
    `${on}: ${told.lines.map((one) => `${told.paper} ${one.amount} to ${side(one)}`).join(', ')}.`,
    `${on} to ${told.lines.map(side).join(', ')}. ${NO_AMOUNT}`,
  ];
};
/** Whether who read this sentence was not shown its amounts. */
export const withoutAmount = (seen: string): boolean =>
  seen.endsWith(NO_AMOUNT);
/** Said where a press in the money of the books books otherwise than was read. */
export const booksOtherwise = (now: string): string =>
  `What this step books changed since you read it, so nothing was booked. It is now: ${now} Look again.`;
/** Two days of a refusal, in words. */
export const dayInWords = day;

/** What the yes to a step of a posting rule was given to: the sentence that was read, word for
 * word. It travels with the confirmed input; the writer compares it with what was booked. */
export const RULE_WORTH_SEEN = 'ruleWorthSeen';
/** Said where a press books otherwise than was read. Nothing was booked then. */
export const worthChanged = (now: readonly string[]): string =>
  `What this is worth in the currency of the books changed since you read it, so nothing was booked. It is now: ${now.join(' ')} Look again.`;

/** What a refusal tells, in its order. A name that a company gives may hold a
 * comma, and what stands beside it never does; so it takes all that is left. */
const NAME_FIRST = /^([\s\S]*), ([^,]*), ([^,]*)$/u;
const NAMED: Readonly<Record<string, RegExp>> = {
  accountCurrency: NAME_FIRST,
  accountHolds: NAME_FIRST,
  cashMovedNeeded: NAME_FIRST,
  accountSaysNone: /^([\s\S]+)$/u,
  notOwnMoney: /^([\s\S]+)$/u,
  currencyKept: /^([^,]*), ([\s\S]*)$/u,
  closeCurrencyDue: /^([^,]*), ([^,]*), ([\s\S]*), ([^,]*)$/u,
};
const figures = (code: string, told: string): readonly string[] =>
  Object.hasOwn(NAMED, code)
    ? (NAMED[code]!.exec(told)?.slice(1) ?? [])
    : told
      ? told.split(', ')
      : [];

const CODE = /^ledger\.([A-Za-z]+)(?:: ([\s\S]*))?$/u;

/** By the message of a refusal, with or without its figures. */
export function currencySentence(message: string): string | null {
  const [, code = '', told = ''] = CODE.exec(message.trim()) ?? [];
  return Object.hasOwn(SENTENCES, code)
    ? SENTENCES[code]!(figures(code, told))
    : null;
}
export const CURRENCY_REFUSALS: readonly string[] = Object.freeze(
  Object.keys(SENTENCES).map((code) => `ledger.${code}`),
);

/** What the uses of a payment gain or lose at home, as its preview tells it. */
export interface UseResults {
  readonly currency: string;
  readonly results: readonly {
    readonly result: 'gain' | 'loss';
    readonly amount: string;
    readonly account: string;
  }[];
  /** Only where its own day is closed: the first open one, which it takes. */
  readonly bookedOn?: string;
}
/** The line of the review, read before the yes; nothing where there is none. */
export const useResultWords = (
  told: UseResults | null,
  /** It is taken back: what was gained goes, and what was lost comes back. */
  back = false,
): string =>
  [
    ...(told?.results ?? []).map(({ result, amount, account }) =>
      back
        ? `The ${result === 'gain' ? 'loss' : 'gain'} of ${told!.currency} ${amount} on ${account} is taken back.`
        : `${result === 'gain' ? 'Gain' : 'Loss'} ${told!.currency} ${amount}, on ${account}.`,
    ),
    ...(told?.bookedOn && told.results.length
      ? [
          `The books are closed for the day of the payment, so it is booked on ${day(told.bookedOn)}, the first open day.`,
        ]
      : []),
  ].join(' ');
