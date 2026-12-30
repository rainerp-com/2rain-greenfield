import { roundHalfEvenRatio } from './fixed-asset-depreciation.js';
import { decimalUnits, unitsDecimal } from './line-stock.js';
const positive = (units) => (units > 0n ? units : 0n);
const CENTS = decimalUnits('0.01');
/**
 * SECTIONS-ONE-BILL-1: the part of an order line that no issued bill charges
 * yet, at the line's own amount, in cents rounded once, half to even. More
 * that arrived than was ordered will be billed too; of a closed order only
 * what arrived is. A bill line without a quantity takes its amount off.
 */
export function stillToPay(line) {
    // Nobody has ordered it yet.
    if (line.status === 'draft' || line.status === 'waiting')
        return null;
    const [ordered, received] = [line.ordered, line.received].map(decimalUnits);
    const due = line.status === 'closed' || received > ordered ? received : ordered;
    const counted = line.billed.reduce((sum, { quantity }) => sum + decimalUnits(quantity ?? '0'), 0n);
    const open = positive(due - counted);
    let cents;
    if (line.amount !== null && ordered > 0n)
        cents = roundHalfEvenRatio(decimalUnits(line.amount) * open, ordered * CENTS);
    else if (line.price !== null)
        cents = roundHalfEvenRatio(decimalUnits(line.price) * open, decimalUnits('1') * CENTS);
    else
        return null;
    const plain = line.billed.reduce((sum, { quantity, amount }) => quantity === null ? sum + decimalUnits(amount ?? '0') : sum, 0n);
    const left = positive(cents - plain / CENTS);
    return `${String(left / 100n)}.${String(left % 100n).padStart(2, '0')}`;
}
/** What is still to come on one order for a line, and can be for it. */
export const comingOn = (order) => order.status === 'closed' || order.misfit !== null
    ? 0n
    : positive(decimalUnits(order.ordered) - decimalUnits(order.received));
/** What a line still needs beyond what is held for it. */
export const stillNeeded = (line) => positive(positive(decimalUnits(line.owed)) - decimalUnits(line.held));
/** What of `mine` is held when it comes: whatever comes first is held, up to
 * what the line still needs, so other orders for it leave a range. */
export function heldOnArrival(needs, mine, others) {
    const most = mine < needs ? mine : needs;
    const left = positive(needs - others);
    return { least: left < mine ? left : mine, most };
}
/**
 * What an order's line of `quantity` brings beyond what its record's line
 * still has to be ordered, when something covers that line already: it is
 * held, taken, or on another order. Null when nothing does, or nothing is over.
 * `came` is what this order's line brought already; it covers the line, and
 * is not still to come.
 */
export function orderedBeyond(line, quantity, others, came = '0') {
    const needs = stillNeeded(line);
    const covered = others > 0n || needs < positive(decimalUnits(line.needed));
    const extra = positive(decimalUnits(quantity) - decimalUnits(came)) -
        positive(needs - others);
    return covered && extra > 0n ? { needs, extra } : null;
}
/**
 * What each line still has to be ordered: what it owes, less what is held for
 * it, less what is coming on orders, drafts included, less what is free where
 * it is taken from. Lines that share an item and a place share what is free,
 * the first line first, so the same free stock never covers two of them.
 *
 * Of an item that is not kept in stock no shelf counts. Whether it is bought
 * at all (a service) or done here (own work), nobody said until an order
 * names the line; until then nothing is offered.
 */
export function stillToOrder(lines, free) {
    const left = new Map([...free].map(([key, quantity]) => [key, positive(decimalUnits(quantity))]));
    return lines.map(({ shelf: at, ...line }) => {
        if (!line.fromStock && !line.orders.length)
            return '0';
        const shelf = line.fromStock ? at : null;
        const open = positive(stillNeeded(line) -
            line.orders.reduce((sum, order) => sum + comingOn(order), 0n));
        const here = shelf === null ? 0n : (left.get(shelf) ?? 0n);
        const used = here < open ? here : open;
        if (shelf !== null)
            left.set(shelf, here - used);
        return unitsDecimal(open - used);
    });
}
/**
 * The lines of one form that are for one line of a record. `asks`: what the
 * order AS IT WILL BE SAVED brings beyond the need, each new or raised line
 * after the lines before it. `steps`: what each write finds when it runs, with
 * the lines after it still as they were stored.
 */
export function orderedByForm(line, form) {
    const stored = new Map(line.orders.map((o) => [o.orderLineId, o]));
    const mine = form.map((f, index) => {
        const before = f.lineId === null ? undefined : stored.get(f.lineId);
        const came = before?.received ?? '0';
        return {
            ...f,
            index,
            came,
            key: f.lineId ?? `new ${String(index)}`,
            comes: f.ordered !== null && f.fits && before?.status !== 'closed'
                ? positive(decimalUnits(f.ordered) - decimalUnits(came))
                : 0n,
            /** The write asks of a line that is new or orders more than before. */
            more: f.ordered !== null &&
                f.fits &&
                before?.status !== 'closed' &&
                (before === undefined ||
                    decimalUnits(f.ordered) > decimalUnits(before.ordered)),
        };
    });
    const walk = (coming) => mine.flatMap((f) => {
        coming.delete(f.key);
        const others = [...coming.values()].reduce((sum, n) => sum + n, 0n);
        coming.set(f.key, f.comes);
        const beyond = f.more
            ? orderedBeyond(line, f.ordered, others, f.came)
            : null;
        return beyond ? [{ index: f.index, others, ...beyond }] : [];
    });
    const before = line.orders.map((o) => [o.orderLineId, comingOn(o)]);
    const formLines = new Set(mine.map((f) => f.key));
    return {
        asks: walk(new Map([
            ...before.filter(([id]) => !formLines.has(id)),
            ...mine
                .filter((f) => !f.more)
                .map((f) => [f.key, f.comes]),
        ])),
        steps: walk(new Map(before)),
    };
}
/** What becomes of what stays on its order after the move. */
export const afterTheEnd = (lines, 
/** Of goods for the shelf. */
stock) => {
    const has = (direct) => lines.some((line) => line.direct === direct);
    return [
        ...(has(undefined) ? [stock] : []),
        ...(has('still')
            ? [
                'what the supplier delivers to the customer can still be received for it',
            ]
            : []),
        ...(has('never')
            ? [
                'what the supplier delivers to the customer cannot be received for it any more',
            ]
            : []),
    ].join(', and ');
};
/** LINES-FOLLOW-1: a line in words alone, by its name (`Line 2 'a seal'`). */
export const withoutItemSentence = (line) => `${line}: choose its item first. Until then nothing is held or taken for it, and no bill takes it.`;
export const heldInPartSentence = (line) => {
    const count = (quantity) => `${quantity}${line.unit ? ` ${line.unit}` : ''}`;
    return `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}: it still needs ${count(line.needs)}, and ${line.held === '0' ? 'nothing' : count(line.held)} is held for this record. ${line.held === '0' ? 'Nobody keeps it' : `Nobody keeps the other ${count(line.open)}`} for this record.`;
};
/** Before the yes to a move that ends the record's need, on every door. */
export const stillToComeSentence = (lines) => `Still on order for this record: ${lines
    .map((line) => `line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}, ${line.coming}${line.unit ? ` ${line.unit}` : ''} on ${line.order}`)
    .join('; ')}. Unless it is taken off the order, it stays there, and ${afterTheEnd(lines, 'what arrives after this is not kept for this record')}.`;
export const STILL_TO_COME_HIDDEN = 'Whether something is still on order for this record is not shown to you. What is stays on its order.';
