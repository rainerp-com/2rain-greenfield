import {
  parseAgeingDays,
  type OpenAccountsAnswer,
} from '../../../packages/canonical-model/src/open-item-history.js';

/**
 * AGEING-STATEMENTS-1: who owes what, and since when, and one account's
 * statement: the page's address and words. Its markup is in the component
 * registry (`openAccountsBody`).
 */
export const OPEN_ACCOUNTS_PARAMETER = 'openAccounts';
export type OpenAccountsDirection = 'receivable' | 'payable';
export type OpenAccounts = Extract<OpenAccountsAnswer, { kind: 'accounts' }>;

export interface OpenAccountsPageGateway {
  read(
    view: never,
    request: {
      readonly direction: OpenAccountsDirection;
      readonly company: string;
      readonly day?: string | undefined;
      readonly ends?: readonly number[] | undefined;
      readonly partyId?: string | undefined;
      readonly since?: string | undefined;
    },
  ): Promise<OpenAccountsAnswer>;
}

export const OPEN_ACCOUNTS_WORDS = {
  receivable: {
    title: 'Who owes us',
    party: 'Customer',
    charges: 'Invoices',
    credits: 'Unused payments and credits',
    net: 'Owes us',
    account: 'receivable account',
  },
  payable: {
    title: 'What we owe',
    party: 'Supplier',
    charges: 'Bills',
    credits: 'Unused payments and credits',
    net: 'We owe',
    account: 'payable account',
  },
} as const;

export interface OpenAccountsAsk {
  readonly direction: OpenAccountsDirection;
  readonly company: string | null;
  readonly day: string | null;
  readonly ends: string | null;
  readonly party: string | null;
  readonly since: string | null;
  readonly print: boolean;
}

/** The page's own address; each value may be given once. */
export function readOpenAccountsAsk(url: URL): OpenAccountsAsk | null {
  const names = [
    OPEN_ACCOUNTS_PARAMETER,
    'company',
    'day',
    'ends',
    'party',
    'since',
    'print',
  ];
  if (names.some((name) => url.searchParams.getAll(name).length > 1))
    return null;
  const one = (name: string) => url.searchParams.get(name)?.trim() || null;
  const direction = one(OPEN_ACCOUNTS_PARAMETER);
  if (direction !== 'receivable' && direction !== 'payable') return null;
  return {
    direction,
    company: one('company'),
    day: one('day'),
    ends: one('ends'),
    party: one('party'),
    since: one('since'),
    print: one('print') === 'yes',
  };
}

export function openAccountsHref(
  ask: Partial<OpenAccountsAsk> & { direction: OpenAccountsDirection },
): string {
  const query = new URLSearchParams({
    [OPEN_ACCOUNTS_PARAMETER]: ask.direction,
  });
  for (const name of ['company', 'day', 'ends', 'party', 'since'] as const)
    if (ask[name]) query.set(name, ask[name]);
  if (ask.print) query.set('print', 'yes');
  return '/?' + query.toString();
}

/** 1234567.50 as 1,234,567.50; the digits are never rounded. */
export function groupedAmount(value: string): string {
  const [, sign, whole, rest] = /^(-?)(\d+)(\.\d+)?$/u.exec(value)!;
  return sign! + whole!.replace(/\B(?=(\d{3})+$)/gu, ',') + (rest ?? '');
}
export const zeroAmount = (value: string) => !/[1-9]/u.test(value);
export const currencyName = (currency: string | null) =>
  currency ?? 'No currency';

export const OPEN_ACCOUNTS_REFUSALS: Record<
  Exclude<OpenAccountsAnswer['kind'], 'accounts'>,
  string
> = {
  undeclared:
    'No record type counts here yet. Give an invoice, bill, payment or credit its amounts-owed role in Customize.',
  unavailable:
    'This page is not available to you for this company. It needs your access to every list it adds up: the documents, the payments and credits, and the customers or suppliers.',
  narrow:
    'There are too many documents to add up at once. Open one customer or supplier instead.',
  futureDay: 'Choose today or an earlier day.',
  wrongDays: 'Choose a first day that is not after the last day.',
  unproven:
    'The stored documents do not add up with their own history, so no total is shown. Ask for help before relying on these balances.',
};

/** The bands asked for; undefined for the ordinary ones, null when unusable. */
export function askedBands(
  ask: OpenAccountsAsk,
): readonly number[] | undefined | null {
  return ask.ends === null ? undefined : parseAgeingDays(ask.ends);
}
