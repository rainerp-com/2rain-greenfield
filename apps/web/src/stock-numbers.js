/**
 * LOT-SERIAL-2: lot and serial numbers on a Task's rows. A person types them
 * when stock comes in, one to a line, a lot with its quantity ("L-17 = 12"),
 * and picks them from what is on hand when stock leaves. Either way the row
 * keeps one text, so the page, a retry and the assistant read the same thing,
 * and the row's steps run once for each number.
 */
import { canonicalStockTrackingNumber } from '../../../packages/canonical-model/src/stock-tracking.js';
import { withoutTrailing } from '../../../packages/canonical-model/src/linear-text.js';
export const NO_NUMBERS_HERE = { rows: [], total: 0 };
export const NUMBERS_WITHHELD = 'You may not see the stock at this place, so no number can be chosen.';
/** Most numbers one line, and one press, takes. */
export const MAXIMUM_NUMBERS_PER_LINE = 200;
/** NUMBERS-MANY-1: beside a typed list, a first number and how many. */
export const SERIES_FIRST = '+first';
export const SERIES_COUNT = '+count';
/**
 * "F-001" and 5 are F-001 to F-005: the digits at the end count on and keep
 * their width. A number without digits at its end is refused, never guessed.
 */
export function numberSeries(first, count) {
    const [from, many] = [first.trim(), count.trim()];
    if (!from && !many)
        return { numbers: [] };
    if (!from)
        return { problem: 'Give the first number.' };
    if (!/^[1-9]\d{0,8}$/u.test(many))
        return { problem: 'Say how many numbers, as a whole number.' };
    if (Number(many) > MAXIMUM_NUMBERS_PER_LINE)
        return {
            problem: `Give at most ${String(MAXIMUM_NUMBERS_PER_LINE)} numbers in one press.`,
        };
    if (many === '1')
        return { numbers: [from] };
    const digits = /\d{1,30}$/u.exec(from)?.[0];
    if (!digits)
        return {
            problem: `“${from}” does not end in a digit, so it cannot be counted on. Type the numbers, one to a line.`,
        };
    const stem = from.slice(0, -digits.length);
    return {
        numbers: Array.from({ length: Number(many) }, (_, at) => stem + String(BigInt(digits) + BigInt(at)).padStart(digits.length, '0')),
    };
}
/** The list box as this request sent it, beside its series; undefined when the
 * request did not come from them. */
export const sentNumbers = (key, submission) => submission[key] ??
    (submission[key + SERIES_FIRST] === undefined ? undefined : '');
/** The typed list with the counted numbers under it, or what is wrong. */
export function typedNumbers(key, submission) {
    const series = numberSeries(submission[key + SERIES_FIRST] ?? '', submission[key + SERIES_COUNT] ?? '');
    if ('problem' in series)
        return series;
    const typed = (submission[key] ?? '').trim();
    return { text: [typed, ...series.numbers].filter(Boolean).join('\n') };
}
/** A plain decimal without its idle zeros, or null when it is not one. */
export function plainDecimal(value) {
    const match = /^(\d+)(?:\.(\d+))?$/u.exec(value.trim());
    if (!match)
        return null;
    const whole = match[1].replace(/^0+(?=\d)/u, '');
    const fraction = withoutTrailing(match[2] ?? '', '0');
    return fraction ? `${whole}.${fraction}` : whole;
}
const POSITIVE = /^(?!0+(?:\.0+)?$)(?:0|[1-9]\d*)(?:\.\d{1,18})?$/u;
/** A number, and how many of it: the spaces tell the two apart. */
const SPLIT = /^(.*\S)\s+=\s+(\S+)$/u;
/** The numbers a text names, whatever is wrong with its quantities. */
export const namedNumbers = (text) => text
    .split(/[\r\n]+/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => SPLIT.exec(line)?.[1] ?? line);
/** The one text of a list of numbers. */
export const numbersText = (entries) => entries.map((entry) => `${entry.number} = ${entry.quantity}`).join('\n');
/**
 * Reads the text against the row's own quantity. The quantity always comes
 * from the person: the numbers never change it, they must add up to it.
 */
export function readNumbers(text, mode, quantity) {
    const lines = text
        .split(/[\r\n]+/u)
        .map((line) => line.trim())
        .filter(Boolean);
    if (mode === 'none')
        return lines.length
            ? {
                problem: 'This item is not followed by lot or serial number. Leave this empty.',
            }
            : { entries: [] };
    const what = mode === 'unit' ? 'serial' : 'lot';
    if (!lines.length)
        return {
            problem: mode === 'unit'
                ? 'Give the serial number of each piece, one to a line.'
                : 'Give the lot number.',
        };
    const entries = [];
    for (const line of lines) {
        const split = SPLIT.exec(line);
        const amount = split ? plainDecimal(split[2]) : null;
        if (mode === 'unit') {
            // "S-1 = 1" is what a chosen serial reads as; any other "=" is a part
            // of the number itself.
            entries.push(split && amount === '1'
                ? { number: split[1], quantity: '1' }
                : { number: line, quantity: '1' });
            continue;
        }
        // "A=12" may be a lot's own number: never guessed.
        if (!split && line.includes('='))
            return {
                problem: `Put a space on each side of the “=” that says how many: “${line.split('=')[0].trim()} = 12”.`,
            };
        if (split) {
            if (amount === null || !POSITIVE.test(amount))
                return { problem: `Write lot ${split[1]} as “${split[1]} = 12”.` };
            entries.push({ number: split[1], quantity: amount });
        }
        else if (lines.length === 1)
            entries.push({ number: line, quantity });
        else
            return {
                problem: `Several lots each say how many, one to a line, such as “${line} = 12”.`,
            };
    }
    if (entries.length > MAXIMUM_NUMBERS_PER_LINE)
        return {
            problem: `Enter at most ${String(MAXIMUM_NUMBERS_PER_LINE)} numbers in one press.`,
        };
    const seen = new Set();
    for (const { number } of entries) {
        const key = number.normalize('NFKC').toUpperCase();
        if (seen.has(key))
            return { problem: `Number ${number} is here twice.` };
        seen.add(key);
    }
    const total = text18(entries.reduce((sum, entry) => sum + scaled18(entry.quantity), 0n));
    if (total !== plainDecimal(quantity))
        return {
            problem: `The ${what} numbers add up to ${total}, and the quantity is ${quantity}. Make them the same.`,
        };
    return { entries };
}
/** NUMBERS-MANY-1: an amount beside a line that is about to become several.
 * Whether it is for one piece or for all of them stands nowhere, so it is
 * neither copied nor shared: the person says it on the lines. */
export const amountBesideNumbers = (label, value, lines) => `This line also says ${label} ${value}, and it would stand on each of the ${String(lines)} lines. Empty ${label} here first, list the numbers and save, then give it on the lines it belongs to.`;
/** What a person reads once a line's numbers are listed. */
export const listedNumbersWords = (entries, 
/** The line holds a value this person may not see. */
hidden) => `${String(entries.length)} ${entries.length === 1 ? 'number' : 'numbers'}: ${entries.map(({ number }) => number).join(', ')}. Look at them, then save: each becomes a line of its own, with what else this line says.${hidden && entries.length > 1 ? ' A value of this line that you may not see stays on the first of them only.' : ''}`;
/** Between a row's input name and the chosen number it is for. */
export const CHOSEN = '~';
/** The row's text as posted: typed, or put together from the chosen numbers. */
export function submittedNumbers(key, submission) {
    // What was ticked, then what was typed because it was not listed.
    const read = typedNumbers(key, submission);
    const typed = 'text' in read ? read.text : (submission[key] ?? '').trim();
    const prefix = key + CHOSEN;
    const chosen = numbersText(Object.entries(submission)
        .filter(([name, value]) => name.startsWith(prefix) && value.trim())
        .map(([name, value]) => ({
        number: name.slice(prefix.length),
        quantity: value.trim(),
    })));
    return [chosen, typed].filter(Boolean).join('\n');
}
/** Numbers that cannot be taken at the place, in the words of the page. Each
 * was looked up by name there, so "not on hand" is never a cut-off list. */
export function notFree(entries, onHand) {
    const free = new Map(onHand.rows.map((row) => [row.number, plainDecimal(row.free) ?? '0']));
    const booked = new Map(onHand.rows.map((row) => [row.number, row.booked]));
    for (const entry of entries) {
        const key = canonicalStockTrackingNumber(entry.number);
        const left = free.get(key);
        const why = booked.get(key);
        if (left === undefined)
            return `Number ${entry.number} is not on hand here.`;
        if (left === '0' && why)
            return `Number ${entry.number} ${why}, so it cannot be taken here.`;
        if (left === '0')
            return `Number ${entry.number} is here, but it is kept for something else.`;
        if (scaled18(entry.quantity) > scaled18(left))
            return `Only ${left} of ${entry.number} can be taken here.${why ? ` Some of it ${why}.` : ''}`;
    }
    return null;
}
/** Said beside a list that may hold a booked number, or null. The database
 * refuses that number all the same. */
export const bookingsNote = (onHand) => onHand.bookingsUnknown
    ? 'Bookings could not be checked here, so a number listed here may be booked. A booked number is refused when you post.'
    : null;
/** How many there are, and how to reach the ones not listed; or null. */
export function moreNumbers(onHand) {
    const listed = onHand.rows.filter((row) => row.free !== '0').length;
    const booked = onHand.booked ?? 0;
    const said = [
        ...(onHand.total > listed
            ? [
                `${String(listed)} of the ${String(onHand.total)} numbers here are listed. Type any other one.`,
            ]
            : []),
        // BOOKED-NUMBER-1: what a person sees in the yard and not in the list.
        ...(booked
            ? [
                `${String(booked)} more ${booked === 1 ? 'is' : 'are'} booked and not listed. Type one to see for what.`,
            ]
            : []),
    ];
    return said.length ? said.join(' ') : null;
}
/** SHOP-STOCK-1: beside a lot that has a date; nothing beside any other. */
export const expiryWords = (row) => row.expires
    ? row.expired
        ? ` · EXPIRED ${row.expires}`
        : ` · expires ${row.expires}`
    : '';
/**
 * SHOP-STOCK-1: what is left of each lot at a place while the lines of one
 * form are gone through in turn. Two lines of one item never get, and never
 * take, the same goods twice.
 */
export class SharedLots {
    #used = new Map();
    #left(onHand, row) {
        const used = this.#used.get(`${onHand.shelf ?? ''}/${row.number}`) ?? 0n;
        return scaled18(plainDecimal(row.free) ?? '0') - used;
    }
    #use(onHand, number, quantity) {
        const key = `${onHand.shelf ?? ''}/${number}`;
        this.#used.set(key, (this.#used.get(key) ?? 0n) + quantity);
    }
    /** What a line starts with: the usable lots that have a date, in the order
     * they end, up to what it needs and what the lines before it left. */
    first(onHand, needed) {
        let open = scaled18(plainDecimal(needed) ?? '0');
        return onHand.rows.flatMap((row) => {
            const left = this.#left(onHand, row);
            if (!row.expires || row.expired || open <= 0n || left <= 0n)
                return [];
            const taken = left < open ? left : open;
            open -= taken;
            this.#use(onHand, row.number, taken);
            return [{ number: row.number, quantity: text18(taken) }];
        });
    }
    /** Takes what a line names; in words when the lines together want more. */
    take(entries, onHand) {
        for (const entry of entries) {
            const number = canonicalStockTrackingNumber(entry.number);
            const row = onHand.rows.find((one) => one.number === number);
            if (!row)
                continue;
            const left = this.#left(onHand, row);
            const wanted = scaled18(entry.quantity);
            this.#use(onHand, number, wanted);
            if (wanted > left)
                return `Only ${plainDecimal(row.free) ?? row.free} of ${entry.number} can be taken here, and the lines above take ${left > 0n ? `all but ${text18(left)}` : 'all'} of it.`;
        }
        return null;
    }
}
function scaled18(value) {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole + fraction.padEnd(18, '0').slice(0, 18));
}
function text18(value) {
    const digits = value.toString().padStart(19, '0');
    const fraction = digits.slice(-18).replace(/0+$/u, '');
    return digits.slice(0, -18) + (fraction ? `.${fraction}` : '');
}
