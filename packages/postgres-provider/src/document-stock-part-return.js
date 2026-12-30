import { decimal, minus, sign, } from '../../canonical-model/src/costing/rational.js';
import { InventoryPostingError } from './inventory-posting-error.js';
const refuse = (message) => {
    throw new InventoryPostingError('INVENTORY_DOCUMENT_RETURN_QUANTITY', message);
};
const text = (value) => {
    // Both operands are numeric(38,18), so the difference ends within 18 places.
    const units = (value.n * 10n ** 18n) / value.d;
    const digits = String(units).padStart(19, '0');
    const fraction = digits.slice(-18).replace(/0+$/u, '');
    return digits.slice(0, -18) + (fraction && '.' + fraction);
};
/** What a refusal calls the original and its goods. */
const PUT_BACK_WORDS = {
    nothing: 'Everything taken with this slip is already back.',
    otherLine: 'A line to put back is not a line of this slip.',
    twice: 'Each line can be put back once on one slip.',
    positive: 'Enter a quantity above zero for each line to put back.',
    left: (left, typed) => `Only ${left} is still out, not ${typed}.`,
    lineDone: 'Everything taken on this line is already back.',
};
/** SUPPLIER-CREDIT-1: the same rule, for goods that go back to the supplier. */
export const SEND_BACK_WORDS = {
    nothing: 'Everything from this arrival has already been sent back.',
    otherLine: 'A line to send back is not a line of this arrival.',
    twice: 'Each arrival line can be sent back once on one return.',
    positive: 'Enter a quantity above zero for each line to send back.',
    left: (left, typed) => `Only ${left} of this line can still be sent back, not ${typed}.`,
    lineDone: 'Everything on this line has already been sent back.',
};
/** BILL-PRICE-1: one return line is of goods billed or of goods not billed. */
export const partBilledWords = (left, typed) => `Only ${left} of this line ${left === '1' ? 'is' : 'are'} not billed yet, and what is not billed goes back first. Send back ${left} on this return, and the rest of the ${typed}, which is billed, on another return after it.`;
/** Goods of a billed return that come in again. */
export const TAKE_BACK_WORDS = {
    nothing: 'Everything on this return is credited or back in stock already.',
    otherLine: 'A line to take in again is not a line of this return.',
    twice: 'Each return line can be taken in again once on one document.',
    positive: 'Enter a quantity above zero for each line to take in again.',
    left: (left, typed) => `Only ${left} of this line is still waiting for the supplier's credit, not ${typed}.`,
    lineDone: 'Everything on this line is credited or back in stock already.',
};
/**
 * RETURN-PART-1: which original lines this return puts back, and how much.
 * Typed quantities are refused, never trimmed; nothing typed is everything
 * still out. A return that has posted answers with what it posted, so a retry
 * is judged on its own lines and never on what later returns left.
 */
export function chooseReturnLines(issued, typed, words = PUT_BACK_WORDS) {
    const part = {
        taken: Object.fromEntries(issued.map((l) => [l.id, l.quantity])),
        lines: typed.map(({ id, revision }) => ({ id, revision })),
    };
    if (issued.some((l) => l.own !== null))
        return {
            part,
            rows: issued.flatMap((l) => l.own === null ? [] : [{ ...l, quantity: l.own }]),
        };
    const out = (l) => minus(decimal(l.quantity), decimal(l.returned ?? l.quantity));
    if (!typed.length) {
        const rows = issued.flatMap((l) => sign(out(l)) > 0 ? [{ ...l, quantity: text(out(l)) }] : []);
        return rows.length ? { part, rows } : refuse(words.nothing);
    }
    const wanted = new Map();
    for (const { line, quantity } of typed) {
        const source = issued.find((l) => l.id === line);
        if (!line || !source)
            return refuse(words.otherLine);
        if (wanted.has(line))
            return refuse(words.twice);
        if (quantity === null || sign(decimal(quantity)) <= 0)
            return refuse(words.positive);
        const left = out(source);
        if (sign(minus(left, decimal(quantity))) < 0)
            return refuse(sign(left) <= 0
                ? words.lineDone
                : source.position?.partBilled
                    ? partBilledWords(text(left), quantity)
                    : words.left(text(left), quantity));
        wanted.set(line, quantity);
    }
    return {
        part,
        rows: issued.flatMap((l) => {
            const quantity = wanted.get(l.id);
            return quantity === undefined ? [] : [{ ...l, quantity }];
        }),
    };
}
