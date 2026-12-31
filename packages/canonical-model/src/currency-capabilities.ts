/**
 * CURRENCY-1: what the ledger's capabilities for other currencies accept: their
 * steps, capability ids and argument keys. The acts (`books-acts.ts`), the
 * operations of the books and the executor read this one contract.
 */
export const CURRENCY_STEPS = [
  'setup',
  'rate',
  'account',
  'exchange',
  'exchange_void',
  'month_end',
] as const;
export type CurrencyStep = (typeof CURRENCY_STEPS)[number];

export const CURRENCY_CAPABILITY_IDS: Readonly<Record<CurrencyStep, string>> =
  Object.freeze({
    setup: 'northstar.ledger:capability.currency_setup',
    rate: 'northstar.ledger:capability.currency_rate',
    account: 'northstar.ledger:capability.currency_account',
    exchange: 'northstar.ledger:capability.currency_exchange',
    exchange_void: 'northstar.ledger:capability.currency_exchange_void',
    month_end: 'northstar.ledger:capability.currency_month_end',
  });

/** The argument keys of each step, in input order. */
export const CURRENCY_ARGUMENTS: Readonly<
  Record<CurrencyStep, readonly string[]>
> = Object.freeze({
  setup: [
    'homeCurrency',
    'currencies',
    'gainAccount',
    'lossAccount',
    'monthGainAccount',
    'monthLossAccount',
    'rateDays',
    // Which set-up the person read; the review fills it.
    'expectedSetup',
  ],
  rate: ['currency', 'date', 'rate', 'sure'],
  account: ['account', 'currency'],
  // The rate the review was made with, where neither side is in home money.
  exchange: ['from', 'to', 'left', 'arrived', 'date', 'words', 'expectedRate'],
  exchange_void: ['entryNumber', 'reason'],
  // What the review found to work out; another figure since then is refused.
  month_end: ['date', 'expectedRows'],
});
