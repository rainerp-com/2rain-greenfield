import type { BillingRateTable } from '../../canonical-model/src/billing.js';
import type { TimePriceUnit } from './booked-record-draft.js';

/**
 * PRICE-KIND-1: which published price a charge used and where it comes from, in
 * one wording for the record page, the price confirmations, the review of
 * Generate charges and the invoice line. The engine's own selection decides;
 * these only word it.
 */
export type PriceSelector = BillingRateTable['selector'];
/** The kinds of price a rule with `pricedBy` takes, by what they are for. */
export const PRICED_KINDS = [
  'record',
  'item',
  'group',
  'customerItem',
  'customerGroup',
  'listGroup',
] as const;
export type PricedKind = (typeof PRICED_KINDS)[number];
/** The names a person may read; null or absent when they may not. */
export interface PricedNames {
  readonly item?: string | null | undefined;
  readonly group?: string | null | undefined;
  readonly customer?: string | null | undefined;
}

const NAME_LIMIT = 48;
const name = (text: string | null | undefined, otherwise: string) =>
  !text
    ? otherwise
    : text.length > NAME_LIMIT
      ? `${text.slice(0, NAME_LIMIT - 1)}…`
      : text;

/** "Price for Large pumps": whom or what a set of prices is for. */
export function pricedForWords(
  selector: PriceSelector,
  names: PricedNames,
): string {
  const item = name(names.item, 'this one'),
    group = name(names.group, 'its kind'),
    customer = name(names.customer, 'this customer');
  switch (selector.kind) {
    case 'record':
      return 'Price agreed for this record';
    case 'customerItem':
      return `Price of ${customer} for ${item}`;
    case 'customerGroup':
      return `Price of ${customer} for ${group}`;
    case 'item':
      return `Price for ${item}`;
    case 'group':
      return `Price for ${group}`;
    case 'customer':
      return `Price of ${customer}`;
    case 'listGroup':
      return `Price list ${selector.listId} for ${group}`;
    case 'priceList':
      return `Price list ${selector.listId}`;
    case 'base':
      return 'Price for everyone';
  }
}

/** The names of prices that stand equal, so that a person can follow one. */
export const equalPricesWords = (
  tables: readonly Pick<BillingRateTable, 'selector' | 'effectiveFrom'>[],
  names: PricedNames = {},
): string =>
  tables
    .map(
      ({ selector, effectiveFrom }) =>
        `“${pricedForWords(selector, names)}” from ${effectiveFrom.slice(0, 10)}`,
    )
    .join(' and ');

/** Why the price for everyone is used where a closer one was possible. */
export function noCloserWords(
  has: { readonly item: boolean; readonly group: boolean },
  names: PricedNames,
): string {
  const why = has.group
    ? `there is no price for ${name(names.group, 'its kind')}`
    : has.item
      ? `there is no price for ${name(names.item, 'this one')} and it has no kind`
      : 'nothing on this record has a price of its own';
  return `${why}, so the price for everyone is used`;
}
/** That the customer has a price list, and it was passed over. */
export const listPassedWords = (lists: readonly string[]) =>
  lists.length ? `price list ${lists.join(', ')} has no price for it` : '';

const ORDER = [
  'hour',
  'hourBlock',
  'day',
  'week',
  'fourWeek',
  'month',
] as const;
const NAMES: Record<TimePriceUnit, string> = {
  hour: 'hourly',
  hourBlock: 'hour block',
  day: 'daily',
  week: 'weekly',
  fourWeek: '4-week',
  month: 'monthly',
};
const ONE: Record<TimePriceUnit, string> = {
  hour: 'one hour',
  hourBlock: 'one block of hours',
  day: 'one day',
  week: 'one week',
  fourWeek: '4 weeks',
  month: 'one month',
};
const listed = (units: readonly TimePriceUnit[], last: string) =>
  units
    .map((unit) => NAMES[unit])
    .join(', ')
    .replace(/, ([^,]*)$/u, ` ${last} $1`);

/** What a set leaves out and what that does; empty when it leaves out nothing.
 * `offered` are the prices that are charged, `leftOut` the ones that are not. */
export function leftOutWords(
  offered: readonly TimePriceUnit[],
  leftOut: readonly TimePriceUnit[],
): string {
  if (!leftOut.length) return '';
  const shortest = ORDER.find((unit) => offered.includes(unit));
  const shorter =
    shortest !== undefined &&
    leftOut.some((unit) => ORDER.indexOf(unit) < ORDER.indexOf(shortest));
  return `it has no ${listed(leftOut, 'or')} price${shorter ? `, so at least ${ONE[shortest]} is charged` : ''}`;
}

/** "Price for Large pumps; it has no daily price, so at least one week is
 * charged." */
export function priceSourceWords(
  source: {
    readonly selector: PriceSelector;
    readonly percentOff?: string | undefined;
    readonly offered: readonly TimePriceUnit[];
    readonly leftOut: readonly TimePriceUnit[];
    readonly filled: readonly TimePriceUnit[];
  },
  names: PricedNames,
  /** Why it is a price of the list level, on the page only. */
  passed = '',
): string {
  return `${[
    source.percentOff === undefined
      ? pricedForWords(source.selector, names)
      : `${source.percentOff}% off, agreed for this record`,
    passed,
    leftOutWords(source.offered, source.leftOut),
    source.filled.length
      ? `its ${listed(source.filled, 'and')} price is the one for everyone`
      : '',
  ]
    .filter(Boolean)
    .join('; ')}.`;
}

/**
 * The same for the invoice line, which is stored and goes to the customer: the
 * thing's or kind's own name and what its prices lack, never a list's name, a
 * customer's name, the percentage that was agreed or the price before it.
 */
export function priceSourceOnInvoice(
  source: Parameters<typeof priceSourceWords>[0],
  names: PricedNames,
): string {
  const { selector } = source;
  const what =
    'groupId' in selector
      ? name(names.group, 'this kind')
      : 'itemId' in selector
        ? name(names.item, 'this one')
        : null;
  const lead =
    selector.kind === 'record'
      ? 'Agreed price'
      : what === null
        ? 'List price'
        : `${'customerId' in selector ? 'Agreed price' : selector.kind === 'listGroup' ? 'List price' : 'Price'} for ${what}`;
  const left = leftOutWords(source.offered, source.leftOut);
  return `${lead}${left && `; ${left}`}.`;
}
