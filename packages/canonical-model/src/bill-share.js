/**
 * EVERY-LINKED-1: a line billed in shares. At each press a person types up to
 * which percent of the line's agreed amount is billed; that bill takes what it
 * comes to, less what the live bills of the line charge already, whichever
 * button or kind of bill made them. So the same press twice bills nothing the
 * second time, no cent is lost between bills, and at 100 % the bills are
 * exactly the agreed amount. Each claim keeps the STEP it billed (40, then
 * 60), so a void in any order gives back exactly its own.
 */
import { nothingToCredit } from './let-go.js';
/** The press's one input beside the record: `[{ lineId, upTo }]`. */
export const BILL_SHARES = 'shares';
/** Percents are counted in ten-thousandths, the scale the claim stores. */
export const SHARE_PERCENT_SCALE = 4;
const PERCENT = 10n ** BigInt(SHARE_PERCENT_SCALE);
const WHOLE = 100n * PERCENT;
export const NOTHING_BILLED = {
    percent: 0n,
    minor: 0n,
    depositMinor: 0n,
};
export const billedShares = (rows) => rows.reduce((sum, row) => ({
    percent: sum.percent + (percentUnits(row.share_percent) ?? 0n),
    minor: sum.minor + BigInt(row.share_minor ?? '0'),
    depositMinor: sum.depositMinor + BigInt(row.share_deposit_minor ?? '0'),
}), NOTHING_BILLED);
/** A stored percent in ten-thousandths; null when it is blank or no such
 * number (more than four decimals is none). */
export function percentUnits(value) {
    const match = /^(\d+)(?:\.(\d{1,4})0*)?$/u.exec(value?.trim() ?? '');
    return match
        ? BigInt(match[1]) * PERCENT +
            BigInt((match[2] ?? '').padEnd(SHARE_PERCENT_SCALE, '0'))
        : null;
}
/** "40", "33.33": for a sentence and for the claim. */
export function percentText(units) {
    const rest = String(units % PERCENT)
        .padStart(SHARE_PERCENT_SCALE, '0')
        .replace(/0+$/u, '');
    return `${String(units / PERCENT)}${rest ? `.${rest}` : ''}`;
}
/** That percent of an amount in cents, half a cent up. */
export const shareCents = (minor, percent) => (2n * minor * percent + WHOLE) / (2n * WHOLE);
/** What the next bill of a line takes. `agreedMinor` is above zero, `billed`
 * every live share of the line but the draft this press replaces. */
export function nextShare(line, billed) {
    const { agreedMinor, upTo } = line;
    if (upTo > WHOLE)
        return { kind: 'refused', why: 'aboveWhole' };
    if (upTo < billed.percent)
        return { kind: 'refused', why: 'belowBilled' };
    const minor = shareCents(agreedMinor, upTo) - billed.minor;
    if (minor < 0n)
        return { kind: 'refused', why: 'overbilled' };
    if (minor === 0n)
        return upTo > billed.percent
            ? { kind: 'none', comesTo: upTo }
            : { kind: 'none' };
    const deposit = line.depositMinor ?? 0n;
    if (deposit < 0n || deposit > agreedMinor)
        return { kind: 'refused', why: 'depositInvalid' };
    const depositMinor = shareCents(deposit, upTo) - billed.depositMinor;
    if (depositMinor < 0n)
        return { kind: 'refused', why: 'depositOverused' };
    return {
        kind: 'share',
        from: billed.percent,
        percent: upTo - billed.percent,
        agreedMinor,
        minor,
        ...(deposit > 0n && {
            deposit: { agreedMinor: deposit, minor: depositMinor },
        }),
    };
}
/** Whether a stored draft share is still what the next bill would take. */
export const sameShare = (row, next) => next.kind === 'share' &&
    percentUnits(row.share_percent) === next.percent &&
    row.share_agreed_minor === String(next.agreedMinor) &&
    row.share_minor === String(next.minor) &&
    (row.share_deposit_agreed_minor ?? null) ===
        (next.deposit ? String(next.deposit.agreedMinor) : null) &&
    (row.share_deposit_minor ?? null) ===
        (next.deposit ? String(next.deposit.minor) : null);
/** Cents as people read them: 10,000.00. */
export function shareMoney(minor) {
    const sign = minor < 0n ? '-' : '';
    const abs = minor < 0n ? -minor : minor;
    return `${sign}${String(abs / 100n).replace(/\B(?=(\d{3})+$)/gu, ',')}.${String(abs % 100n).padStart(2, '0')}`;
}
/** What the bill line says, in at most `length` characters: the figures are
 * always whole, a long name is shortened. */
export function shareDescription(name, share, length) {
    const figures = `${percentText(share.percent)} % of ${shareMoney(share.agreedMinor)}${share.deposit && share.deposit.minor > 0n ? `; deposit to take off this bill ${shareMoney(share.deposit.minor)}` : ''}`;
    const room = length - figures.length - 2;
    const shown = name.length <= room
        ? name
        : room > 8
            ? `${[...name.slice(0, room - 1)].join('').trimEnd()}…`
            : '';
    return shown ? `${shown}: ${figures}` : figures;
}
/** The longest the figures alone can be is asked of the field at compile. */
export const SHARE_TEXT_LENGTH = 120;
/** Why a line cannot be billed as it stands, after its name. `undo` says how
 * what is billed already is taken back: a draft is never voided. */
export function shareRefusal(why, billed, undo = 'void a bill of it') {
    const done = `${percentText(billed.percent)} % (${shareMoney(billed.minor)})`;
    switch (why) {
        case 'aboveWhole':
            return `cannot be billed above 100 %. Billed so far: ${done}, so at most ${percentText(WHOLE - billed.percent)} % more.`;
        case 'belowBilled':
            return `is billed up to ${done} already, which is more than you typed. Type a higher percent, or ${undo} first.`;
        case 'overbilled':
            return `now comes to less than its bills charge already (${done}). Correct the agreed amount, or ${undo}.`;
        case 'depositInvalid':
            return 'has a deposit that is not an amount from 0.00 to its agreed amount; correct it and bill again.';
        case 'depositOverused':
            return `has an agreed deposit that is now less than its bills used already (${shareMoney(billed.depositMinor)}). Correct the deposit, or ${undo}.`;
    }
}
/** A typed percent, or why it is none. */
export function typedPercent(value) {
    const upTo = percentUnits(value);
    return upTo === null || upTo === 0n
        ? {
            problem: 'Type a percent above 0 and up to 100, with at most 4 decimals.',
        }
        : { upTo };
}
/** What the page says of one line; every figure is one that is stored. */
export function billedSoFar(line) {
    if (line.whole.length)
        return [
            `Billed whole, on ${line.whole.map((number) => number ?? 'a draft').join(' and ')}. Nothing is left to bill.`,
        ];
    const money = (minor, currency = line.currency) => `${currency ? `${currency} ` : ''}${shareMoney(minor)}`;
    // Shares of a line are in one currency; the record's may have changed since.
    const other = line.bills.find((bill) => bill.currency !== line.currency);
    if (other)
        return [
            ...line.bills.map((b) => `${b.number ?? 'A draft'} bills ${percentText(b.percent)} %, ${money(b.minor, b.currency)}.`),
            `This record is in ${line.currency ?? 'no currency'} now. The rest of this line is billed in ${other.currency} only: set the currency back, or take those bills back first.`,
        ];
    const sum = (of, bills = line.bills) => bills.reduce((total, bill) => total + of(bill), 0n);
    const percent = sum((b) => b.percent);
    const minor = sum((b) => b.minor);
    const drafted = sum((b) => b.minor, line.bills.filter((b) => b.number === null));
    const credited = sum((b) => b.creditedMinor);
    const left = line.agreedMinor - minor;
    const taken = sum((b) => b.depositMinor);
    return [
        `Billed so far ${percentText(percent)} %, ${money(minor)} of ${money(line.agreedMinor)}${drafted ? `, ${money(drafted)} of it on a draft` : ''}. ${left > 0n && line.cancelled ? `This record is cancelled: no button bills the other ${money(left)}. Bill by hand what is still owed.` : left > 0n ? `At most ${percentText(WHOLE - percent)} % more, ${money(left)}, is still to bill.` : left === 0n ? 'Nothing is left to bill.' : `That is ${money(-left)} more than is agreed.`}`,
        ...(credited
            ? [
                `${money(credited)} of it was credited. A credit gives no share back: to charge that again, add a line for it.`,
            ]
            : []),
        ...(line.depositMinor
            ? [
                `Deposit agreed ${money(line.depositMinor)}: ${money(taken)} of it belongs to these bills.`,
            ]
            : []),
        ...line.bills.flatMap((b) => b.letGo
            ? [
                `${b.number ?? 'A bill'} was voided, and its ${money(b.minor)} is not to be billed: ${nothingToCredit([b.letGo])}.${b.depositMinor ? ` There is no deposit to take off it: ${money(b.depositMinor)} of the deposit is free, to be used on another bill or given back.` : ''}`,
            ]
            : []),
        ...line.bills.flatMap((b) => b.depositMinor && b.number !== null && !b.letGo
            ? [
                `${b.number}: deposit to take off this bill ${money(b.depositMinor)}; ${b.appliedMinor === undefined ? 'the money applied to it is not shown to you' : `money really applied to it so far ${money(b.appliedMinor ?? 0n)}`}${b.creditsUsedMinor ? `, and credits of ${money(b.creditsUsedMinor)}, which are no deposit` : ''}. Taking it off is a step of its own: on the customer's payment press “Show open balances”, choose ${b.number} and type ${shareMoney(b.depositMinor).replaceAll(',', '')}.`,
            ]
            : []),
    ];
}
