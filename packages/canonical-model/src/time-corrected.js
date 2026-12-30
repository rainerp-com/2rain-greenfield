import { billableCents } from './document-generation.js';
import { billedSeconds } from './time-billing.js';
/** What these entries cost together: each rounded once, the sum once. */
export function timeCents(seconds, terms) {
    const { rate, rounding } = terms;
    if (rate === undefined || rounding === undefined)
        return undefined;
    const total = seconds.reduce((sum, one) => sum + billedSeconds(one, rounding), 0);
    return billableCents(String(total), rate, 3600n);
}
/**
 * What is still to settle for time that was invoiced: what it costs now, less
 * what stands on live invoice lines, plus what live credits of this button gave
 * back. The lines are the one that billed the time first and those that billed
 * a difference, oldest first; a voided invoice's line is not among them, so
 * what it billed is due again. A credit somebody gave by hand lessens what is
 * given back, and is never billed again. What is given back is taken from the
 * newest line first, from each no more than is left of it.
 */
export function settleTime(owed, lines) {
    const sum = (of) => lines.reduce((total, line) => total + of(line), 0n);
    const beyond = stands(lines) - owed;
    const before = beyond > 0n ? beyond : 0n;
    const less = before - sum((line) => line.other);
    const toBack = less > 0n ? less : 0n;
    let left = toBack;
    const takes = lines.toReversed().flatMap((line) => {
        const free = line.cents - line.back - line.other;
        const cents = free < left ? free : left;
        if (cents <= 0n)
            return [];
        left -= cents;
        return [{ lineId: line.lineId, cents }];
    });
    return { toBill: beyond < 0n ? -beyond : 0n, toBack, before, takes };
}
/** What stands on live lines for this time, less what the button gave back. */
export const stands = (lines) => lines.reduce((total, line) => total + line.cents - line.back, 0n);
/** The key of a line that bills what a correction added, beside the keys of
 * the record's other time: the line that billed the time first, and which
 * such line of it this is, so two presses never write the same twice. */
export const correctedTimeKey = (entityId, blockId, recordId, entryIds, lineId, count) => JSON.stringify([
    '$time',
    entityId,
    blockId,
    recordId,
    entryIds,
    lineId,
    count,
]);
/** The key of a credit line for time a correction took away. */
export const timeBackKey = (entityId, recordId, ...line) => JSON.stringify(['$timeback', entityId, recordId, ...line]);
