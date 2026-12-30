/**
 * TIME-CLOCK slice 1: the page half of time entries on a record.
 *
 * Sentences live here, not in message-catalog.ts: ADR-0048 forbids
 * interpolated catalog sentences (BOOKING-SLOT-UI-1 decision). Every
 * sentence names the person the server resolved. Slice-1 sentences never
 * promise a correction by a lead (corrections are slice 2; A5).
 */
import { wallTime, hours, } from '../../../packages/runtime/src/time-words.js';
export { duration, entityWords, hours, timeClockSentence, wallDay, wallTime, } from '../../../packages/runtime/src/time-words.js';
/** CLOCK-FIX-1: why Clock in is not offered on this record now. */
export function clockStageSentence(words) {
    const { typeLabel, recordLabel, stage, allowed } = words;
    const names = allowed.length > 1
        ? `${allowed.slice(0, -1).join(', ')} or ${allowed.at(-1)}`
        : allowed[0];
    return `${recordLabel === null ? `This ${typeLabel}` : `The ${recordLabel} of this ${typeLabel}`} is ${stage}. People can clock in only while it is ${names}. Clocking out is always possible.`;
}
/** OPENED-FILLS-1: the clock of a record asks which open work it is for. */
export const clockWorkAsk = (typeLabel, workLabel) => `Time on this ${typeLabel} goes on its ${workLabel} while one is open. Which one do you work on? Open it to clock in there:`;
/** LOOSE-ENDS-271: why no clock starts where the work is over, and the way on. */
export function clockOverSentence(words) {
    const { typeLabel, recordLabel, stage, leadsOn } = words;
    const over = recordLabel ?? typeLabel;
    return `${recordLabel === null ? `This ${typeLabel}` : `The ${recordLabel} of this ${typeLabel}`} is ${stage}: the work on it is over, so no clock can start here. ${leadsOn
        ? `Take the ${over} back to a stage where work goes on first`
        : `No action leads on from ${stage}, so make a new ${over} for more work`}. Clocking out is always possible.`;
}
/** The result sentence of a clock operation, from the writer's result. */
export function timeClockResultSentence(result, zone, recordTitle) {
    const who = result.personName ?? 'You';
    if (result.state === 'open')
        return `${who} clocked in at ${wallTime(result.startedAt, zone)}${recordTitle ? ` on ${recordTitle}` : ''}.`;
    return `${who} clocked out at ${wallTime(result.endedAt ?? result.startedAt, zone)} (${hours(result.seconds ?? 0)}).`;
}
