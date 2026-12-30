/**
 * RHYTHM-CUSTOMER-1: how often a price rule is billed when more than the rule
 * itself may say it. The declaration is `bindings.rhythm`; this file is the
 * rule: who is asked, in which order, and which billing periods an answer
 * gives. No reading and no writing here.
 *
 * One order of asking, as for the days to pay (`due-terms.ts`): the billed
 * record, else the one it belongs to, else the customer, else the company,
 * which is the rule's own schedule. Nothing filled in is no answer. One record
 * gives one whole answer: how often, and whether ahead.
 *
 * An answer only says WHEN time is billed. What the time costs is one running
 * total from its start, so no answer changes an amount, and the prices of a
 * rule are the same ones under each of them.
 */
import { z } from 'zod';
/** The most days between two bills that can be agreed. */
export const RHYTHM_DAYS_LIMIT = 366;
/** From this day on it is the last day of every month. */
export const LAST_DAY = 31;
/** The labels of the fields an answer is given in; made where missing. */
export const RHYTHM_FIELDS = {
    days: 'Billed every so many days',
    day: 'Billed monthly, through this day',
    done: 'Billed when it is done',
    ahead: 'Billed ahead',
};
export function rhythmFieldsSchema(id) {
    return z.strictObject({
        name: z.string().min(1).max(200),
        entityId: id,
        daysFieldId: id,
        dayFieldId: id,
        doneFieldId: id,
        aheadFieldId: id.optional(),
    });
}
const refusedAnswer = (why) => ({
    status: 'refused',
    why,
});
const whole = (text, most) => {
    const count = /^\d{1,4}$/u.test(text) ? Number(text) : Number.NaN;
    return count >= 1 && count <= most ? count : null;
};
export function readRhythm(values) {
    const text = (value) => (value ?? '').trim();
    const [days, day] = [text(values.days), text(values.day)];
    const done = values.done === 'true';
    const ahead = values.ahead === 'true';
    const said = [days !== '', day !== '', done].filter(Boolean).length;
    if (said > 1)
        return refusedAnswer(`says more than one thing about how often it is billed: keep one of “${RHYTHM_FIELDS.days}”, “${RHYTHM_FIELDS.day}” and “${RHYTHM_FIELDS.done}”`);
    if (!said)
        return ahead
            ? refusedAnswer(`says “${RHYTHM_FIELDS.ahead}” and not how often: fill in “${RHYTHM_FIELDS.days}” or “${RHYTHM_FIELDS.day}” beside it`)
            : { status: 'none' };
    if (done)
        return ahead
            ? refusedAnswer(`says “${RHYTHM_FIELDS.done}” and “${RHYTHM_FIELDS.ahead}”: keep one of them`)
            : { status: 'said', answer: { kind: 'done', ahead } };
    if (days !== '') {
        const count = whole(days, RHYTHM_DAYS_LIMIT);
        return count === null
            ? refusedAnswer(`has no whole number from 1 to ${String(RHYTHM_DAYS_LIMIT)} in “${RHYTHM_FIELDS.days}”`)
            : { status: 'said', answer: { kind: 'days', days: count, ahead } };
    }
    const last = whole(day, LAST_DAY);
    return last === null
        ? refusedAnswer(`has no day from 1 to ${String(LAST_DAY)} in “${RHYTHM_FIELDS.day}”`)
        : { status: 'said', answer: { kind: 'month', day: last, ahead } };
}
/** "every 28 days", "every month, through its last day". */
export function rhythmWords(answer) {
    const often = answer.kind === 'done'
        ? 'once, when it is done'
        : answer.kind === 'days'
            ? answer.days === 1
                ? 'every day'
                : `every ${String(answer.days)} days`
            : `every month, through ${answer.day >= LAST_DAY ? 'its last day' : `day ${String(answer.day)}`}`;
    return answer.ahead ? `${often}, ahead` : often;
}
/** Who is asked, in the one order, for the form and the approver. */
export const rhythmOrderWords = (rhythm) => [...rhythm.records, rhythm.customer]
    .map(({ name }, at) => `${at ? 'else ' : ''}the ${name}`)
    .join(', ') + ', else the company';
/** Why the bills of a rule cannot follow another rhythm than its own. */
export function rhythmRefusals(plan) {
    const start = 'How often it is billed can follow the customer only ';
    return [
        ...(plan.components.some((c) => c.kind === 'time')
            ? []
            : [`${start}for a price of time`]),
        ...(plan.components.some((c) => c.kind === 'meter' ||
            (c.kind === 'fixed' && c.occurrence?.kind === 'recurring'))
            ? [
                `${start}where no amount hangs on the period: a fee that repeats and a meter have periods of their own`,
            ]
            : []),
        ...(plan.bindings?.arrearsSource?.kind === undefined ||
            plan.bindings.arrearsSource.kind === 'periodMeter'
            ? [`${start}where a rule bills each period in turn`]
            : []),
    ];
}
