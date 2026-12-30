/** The kinds of price a rule with `pricedBy` takes, by what they are for. */
export const PRICED_KINDS = [
    'record',
    'item',
    'group',
    'customerItem',
    'customerGroup',
    'listGroup',
];
const NAME_LIMIT = 48;
const name = (text, otherwise) => !text
    ? otherwise
    : text.length > NAME_LIMIT
        ? `${text.slice(0, NAME_LIMIT - 1)}…`
        : text;
/** "Price for Large pumps": whom or what a set of prices is for. */
export function pricedForWords(selector, names) {
    const item = name(names.item, 'this one'), group = name(names.group, 'its kind'), customer = name(names.customer, 'this customer');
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
export const equalPricesWords = (tables, names = {}) => tables
    .map(({ selector, effectiveFrom }) => `“${pricedForWords(selector, names)}” from ${effectiveFrom.slice(0, 10)}`)
    .join(' and ');
/** Why the price for everyone is used where a closer one was possible. */
export function noCloserWords(has, names) {
    const why = has.group
        ? `there is no price for ${name(names.group, 'its kind')}`
        : has.item
            ? `there is no price for ${name(names.item, 'this one')} and it has no kind`
            : 'nothing on this record has a price of its own';
    return `${why}, so the price for everyone is used`;
}
/** That the customer has a price list, and it was passed over. */
export const listPassedWords = (lists) => lists.length ? `price list ${lists.join(', ')} has no price for it` : '';
const ORDER = ['hour', 'day', 'week', 'fourWeek', 'month'];
const NAMES = {
    hour: 'hourly',
    day: 'daily',
    week: 'weekly',
    fourWeek: '4-week',
    month: 'monthly',
};
const ONE = {
    hour: 'one hour',
    day: 'one day',
    week: 'one week',
    fourWeek: '4 weeks',
    month: 'one month',
};
const listed = (units, last) => units
    .map((unit) => NAMES[unit])
    .join(', ')
    .replace(/, ([^,]*)$/u, ` ${last} $1`);
/** What a set leaves out and what that does; empty when it leaves out nothing.
 * `offered` are the prices that are charged, `leftOut` the ones that are not. */
export function leftOutWords(offered, leftOut) {
    if (!leftOut.length)
        return '';
    const shortest = ORDER.find((unit) => offered.includes(unit));
    const shorter = shortest !== undefined &&
        leftOut.some((unit) => ORDER.indexOf(unit) < ORDER.indexOf(shortest));
    return `it has no ${listed(leftOut, 'or')} price${shorter ? `, so at least ${ONE[shortest]} is charged` : ''}`;
}
/** "Price for Large pumps; it has no daily price, so at least one week is
 * charged." */
export function priceSourceWords(source, names, 
/** Why it is a price of the list level, on the page only. */
passed = '') {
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
export function priceSourceOnInvoice(source, names) {
    const { selector } = source;
    const what = 'groupId' in selector
        ? name(names.group, 'this kind')
        : 'itemId' in selector
            ? name(names.item, 'this one')
            : null;
    const lead = selector.kind === 'record'
        ? 'Agreed price'
        : what === null
            ? 'List price'
            : `${'customerId' in selector ? 'Agreed price' : selector.kind === 'listGroup' ? 'List price' : 'Price'} for ${what}`;
    const left = leftOutWords(source.offered, source.leftOut);
    return `${lead}${left && `; ${left}`}.`;
}
