import { canonicalizeAndHash } from './canonicalize.js';
/**
 * Which published price applies (ADR-0083): the billing engine's one rule,
 * moved here unchanged by PRICE-FORMS-2 so that a page that says which price
 * applies, and why, asks the rule that charges it.
 */
const MISSING = 'Missing effective rate table';
const digest = (v) => canonicalizeAndHash(v).contentHash;
export function instant(text) {
    if (typeof text !== 'string' ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/u.test(text))
        throw new Error('Billing requires UTC instants at millisecond precision');
    const value = Date.parse(text);
    if (!Number.isSafeInteger(value) ||
        new Date(value).toISOString() !== text.replace(/(?<!\.\d{3})Z$/u, '.000Z'))
        throw new Error('Invalid billing instant');
    return value;
}
const scaled = (text) => {
    const [whole = '0', part = ''] = text.split('.');
    return { units: BigInt(whole + part), scale: 10n ** BigInt(part.length) };
};
/** One price less a percentage, half up at the price's own scale. */
export function lessPercent(value, percent, scale) {
    const price = scaled(value);
    const off = scaled(percent);
    const unit = 10n ** BigInt(scale);
    const top = price.units * (100n * off.scale - off.units) * unit;
    const bottom = price.scale * 100n * off.scale;
    const n = (2n * top + bottom) / (2n * bottom);
    return scale
        ? `${String(n / unit)}.${String(n % unit).padStart(scale, '0')}`
        : String(n);
}
// Effective time orders a selector's versions. Publication time orders
// corrections with the same effective time within the visible snapshot.
function headsAt(rows, keyFor, opening, publishedThrough) {
    const heads = new Map();
    for (const row of rows) {
        const effective = instant(row.effectiveFrom), published = instant(row.publishedAt);
        if (effective > opening || published > publishedThrough)
            continue;
        const key = keyFor(row), head = heads.get(key);
        const order = head
            ? effective - instant(head[0].effectiveFrom) ||
                published - instant(head[0].publishedAt)
            : 1;
        if (order > 0)
            heads.set(key, [row]);
        else if (order === 0)
            head.push(row);
    }
    return heads;
}
/** The closest price wins: agreed on this record; then the customer's, first a
 * price of their own for this item or its group, then the price list given to
 * them (its price for the group before its price for everything); then the
 * item's own; its group's; and the price for everyone. A plan without
 * `pricedBy` has only `customer`, `priceList` and `base`, in the order they
 * always had. */
const RANKS = {
    record: 7,
    customerItem: 6,
    customerGroup: 5,
    customer: 4,
    listGroup: 3,
    priceList: 3,
    item: 2,
    group: 1,
    base: 0,
};
function isFor(s, customer, thing) {
    switch (s.kind) {
        case 'customer':
            return s.customerId === customer;
        case 'record':
            return s.recordId === thing?.recordId;
        case 'item':
            return s.itemId === thing?.itemId;
        case 'group':
        case 'listGroup':
            return s.groupId === thing?.groupId;
        case 'customerItem':
            return s.customerId === customer && s.itemId === thing?.itemId;
        case 'customerGroup':
            return s.customerId === customer && s.groupId === thing?.groupId;
        default:
            return true;
    }
}
/**
 * The time prices a set of this plan may leave out: only of a plan that says
 * what it prices by, and only prices the engine merely offers (the cheapest
 * combination of whole blocks), which nothing else of the plan names.
 */
export function optionalPriceSlots(plan) {
    const named = new Set();
    if (plan.bindings?.pricedBy === undefined)
        return named;
    const uses = plan.components.flatMap((c) => c.kind === 'time'
        ? [
            ...Object.values(c.rates),
            ...(c.minimumMoney ? [c.minimumMoney] : []),
            ...(typeof c.cap === 'string' ? [c.cap] : []),
        ]
        : c.kind === 'fixed'
            ? [c.amount]
            : c.kind === 'meter'
                ? [c.overageRate]
                : [c.rate]);
    for (const c of plan.components) {
        if (c.kind !== 'time' ||
            Object.keys(c.rates).length < 2 ||
            (c.combination && c.combination.rule !== 'bestPrice') ||
            c.partial ||
            c.partialTime === 'prorateShortestTail' ||
            typeof c.cap === 'object' ||
            c.minimumDuration ||
            plan.components.some((m) => m.kind === 'meter' &&
                m.allowanceBasis.kind === 'perBilledPeriod' &&
                m.allowanceBasis.timeComponent === c.id))
            continue;
        for (const slot of Object.values(c.rates))
            if (uses.filter((use) => use === slot).length === 1)
                named.add(slot);
    }
    return named;
}
/** What the prices of one billed record may be for, from its evidence. */
export function pricedThing(plan, evidence) {
    const by = plan.bindings?.pricedBy;
    return (by && {
        recordId: evidence.serviceId,
        ...evidence.priced,
        ...(by.gaps && { fill: [...optionalPriceSlots(plan)] }),
    });
}
/** The prices that are charged: the set's own, then those that filled it. */
export const selectedValues = ({ table, fill, }) => fill ? { ...fill.table.values, ...table.values } : table.values;
/** A set as its pin digests it: without its publication instant. */
const setDigest = ({ publishedAt, ...body }) => {
    void publishedAt;
    return digest(body);
};
/**
 * What a term pin says of the prices it holds. Of a set whose gaps the set for
 * everyone filled it names both, so that a program that knows only one set per
 * pin finds none and refuses in words, instead of charging the one alone.
 */
export const FILLED = '+';
export const pinnedSet = ({ table, assignment, fill, }) => ({
    publishedAt: table.publishedAt,
    tableDigest: fill
        ? digest([setDigest(table), setDigest(fill.table)])
        : setDigest(table),
    version: fill ? table.version + FILLED + fill.table.version : table.version,
    assignment,
});
/** The sets a pin names, among those still published; null when one is not. */
export function pinnedTables(tables, version) {
    const of = (name) => tables.find((t) => t.version === name);
    const whole = of(version);
    if (whole)
        return { table: whole };
    const [own = '', list, ...more] = version.split(FILLED);
    const table = of(own), fill = list === undefined ? undefined : of(list);
    return table && fill && !more.length ? { table, fill } : null;
}
/** Of the sets published on a record the one that counts at an instant: the
 * newest agreement that names it, whatever day an older one counts from. One
 * taken back names its days too, and then none counts. */
const standingAt = (tables, at, publishedThrough = Infinity) => tables
    .filter((t) => t.selector.kind === 'record' &&
    instant(t.publishedAt) <= publishedThrough &&
    instant(t.effectiveFrom) <= at &&
    (!t.effectiveEnd || at < instant(t.effectiveEnd)))
    .sort((a, b) => instant(b.publishedAt) - instant(a.publishedAt) ||
    instant(b.effectiveFrom) - instant(a.effectiveFrom))[0];
/** The price agreed on a record at an instant, or null: none was, or it was
 * taken back. */
export function agreedOnRecord(tables, at, publishedThrough) {
    const head = standingAt(tables, at, publishedThrough);
    return head && !head.takenBack ? head : null;
}
/** The moments after `opening` from which another agreed price counts on the
 * record, or none does any more. */
export function agreedChanges(tables, opening, publishedThrough) {
    const moments = tables
        .filter((t) => t.selector.kind === 'record')
        .flatMap((t) => [
        instant(t.effectiveFrom),
        ...(t.effectiveEnd ? [instant(t.effectiveEnd)] : []),
    ])
        .filter((at) => at > opening)
        .sort((a, b) => a - b);
    const standing = (at) => agreedOnRecord(tables, at, publishedThrough)?.version;
    let before = standing(opening);
    return moments.filter((at) => {
        const now = standing(at);
        const changed = now !== before;
        before = now;
        return changed;
    });
}
/** What was published last on the record, one taken back included: a draft
 * worked out before it holds other prices. */
export const newestOnRecord = (tables) => tables
    .filter((t) => t.selector.kind === 'record')
    .sort((a, b) => instant(b.publishedAt) - instant(a.publishedAt) ||
    (a.version < b.version ? 1 : -1))[0];
/** Whether a record's price was agreed for another thing than it has now. */
const agreedForAnother = ({ agreedFor }, thing) => agreedFor !== undefined &&
    ((agreedFor.groupId ?? thing?.groupId) !== undefined
        ? agreedFor.groupId !== thing?.groupId
        : agreedFor.itemId !== thing?.itemId);
export const AGREED_FOR_ANOTHER = 'The agreed price was for something else than the record has';
/** Two prices of equal standing: neither is taken, and both are named. */
export class AmbiguousPrices extends Error {
    tables;
    constructor(tables) {
        super('Ambiguous rate table selection');
        this.tables = tables;
    }
}
/**
 * The prices from the moment another agreed price counts, inside a period that
 * opened at `opening`: that price, or when it was taken back what applies to
 * the period without one.
 */
export function selectSince(tables, since, ...[customer, assignments, opening, publishedThrough, thing]) {
    const agreed = agreedOnRecord(tables, since, publishedThrough);
    const chosen = selectTable([
        ...tables.filter((t) => t.selector.kind !== 'record'),
        ...(agreed
            ? [{ ...agreed, effectiveFrom: new Date(opening).toISOString() }]
            : []),
    ], customer, assignments, opening, publishedThrough, thing);
    return agreed ? { ...chosen, table: agreed } : chosen;
}
export function selectTable(published, customer, assignments, opening, publishedThrough, thing) {
    // Of the record's own prices only the one that counts then.
    const agreed = agreedOnRecord(published.filter((t) => isFor(t.selector, customer, thing)), opening, publishedThrough);
    const tables = published.filter((t) => t.selector.kind !== 'record' || t === agreed);
    if (thing?.frozenAt !== undefined) {
        const { frozenAt, ...rest } = thing;
        const then = (rows) => rows.filter((row) => instant(row.publishedAt) <= instant(frozenAt));
        const select = (from, given) => selectTable(from, customer, given, opening, publishedThrough, rest);
        try {
            return select([
                ...then(tables.filter((t) => t.selector.kind !== 'record')),
                ...tables.filter((t) => t.selector.kind === 'record'),
            ], then(assignments));
        }
        catch (error) {
            // None was found at the hand-over, so there is nothing to keep.
            if (error.message !== MISSING)
                throw error;
            return select(tables, assignments);
        }
    }
    let best = [];
    // A successor ends only the series with the identical selector. An ended
    // successor never revives an older override.
    const assignmentHeads = headsAt(assignments, (a) => a.listId, opening, publishedThrough);
    const series = headsAt(tables, (t) => digest(t.selector), opening, publishedThrough);
    for (const t of [...series.values()].flat()) {
        if (t.effectiveEnd && instant(t.effectiveEnd) <= opening)
            continue;
        const s = t.selector;
        if (!isFor(s, customer, thing))
            continue;
        const matches = s.kind === 'priceList' || s.kind === 'listGroup'
            ? (assignmentHeads.get(s.listId) ?? []).filter((a) => !a.effectiveEnd || opening < instant(a.effectiveEnd))
            : [null];
        for (const assignment of matches) {
            const rank = RANKS[s.kind];
            const candidate = {
                rank,
                // Of one list its price for the group is closer than its general one.
                priority: 2 * (assignment?.priority ?? 0) + (s.kind === 'listGroup' ? 1 : 0),
                table: t,
                assignment,
            };
            const first = best[0];
            if (!first ||
                rank > first.rank ||
                (rank === first.rank && candidate.priority > first.priority))
                best = [candidate];
            else if (rank === first.rank && candidate.priority === first.priority)
                best.push(candidate);
        }
    }
    if (!best.length)
        throw new Error(MISSING);
    if (best.length > 1)
        throw new AmbiguousPrices(best.map((b) => b.table));
    const [chosen] = best;
    // Never another price instead: the person agrees it again, or takes it back.
    if (agreedForAnother(chosen.table, thing))
        throw new Error(AGREED_FOR_ANOTHER);
    const gaps = (thing?.fill ?? []).filter((slot) => chosen.table.values[slot] === undefined);
    const everyone = tables.filter((t) => t.selector.kind === 'base');
    if (!gaps.length ||
        chosen.table.selector.kind === 'base' ||
        !everyone.length)
        return chosen;
    let table;
    try {
        ({ table } = selectTable(everyone, customer, [], opening, publishedThrough));
    }
    catch (error) {
        // No price for everyone that day fills nothing; two that tie are refused.
        if (error.message === MISSING)
            return chosen;
        throw error;
    }
    return gaps.some((slot) => table.values[slot] !== undefined)
        ? { ...chosen, fill: { table } }
        : chosen;
}
