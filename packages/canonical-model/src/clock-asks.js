import { z } from 'zod';
import { TimeClockOperationBinding, } from './time-clock.js';
/**
 * TIME-RULES-1: what a company asks of clocked time on one record type, all of
 * it in one part of that type's own Clock in (`asks`), so an application
 * without it is what it was. Its choices work together and none needs another:
 *
 * - `atEnd`: fields of the type that a person answers before their clock ends.
 *   A field says what is asked, in the company's words; the answer is kept
 *   with the time, never written on the record.
 * - `breaks`: a break people start and end, a break taken off by a rule, or
 *   both. The longer of the two counts, never their sum.
 * - `late`, `over`: a reason, asked at the clock. It never stops the work.
 * - `approve`: the period for which hours are approved.
 */
/** Operation family: an older runtime would end a clock nobody answered for,
 * and bill a break. */
export const CLOCK_ASKS_OPERATION_READER = 281;
/** What is asked beside the company's own fields; the page words it. */
export const LATE_ASK = '$late';
export const OVER_ASK = '$over';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const active = (row) => row.lifecycle !== 'retired' && row.lifecycle !== 'deprecated';
const target = (value) => String(value?.targetId ?? '');
/** Whether any operation carries the part, a retired one too. */
export const hasClockAsks = (definition) => rows(definition, 'operations').some((operation) => operation.timeClock?.asks !== undefined);
/** What the clock of a record type asks; null where nothing was chosen. */
export function clockAsksOf(definition, entityId) {
    for (const operation of rows(definition, 'operations')) {
        if (operation.timeClock === undefined || operation.lifecycle === 'retired')
            continue;
        const { data } = TimeClockOperationBinding.safeParse(operation.timeClock);
        if (data?.operation === 'clockIn' && data.entityId === entityId)
            return data.asks ?? null;
    }
    return null;
}
/** The fields of a type that can be asked when a clock ends: a text, a choice,
 * or a place for files that takes pictures. None that is filled by itself. */
export function clockAskFields(definition, entityId) {
    const filled = new Set([
        ...[
            'derivedDecimals',
            'rollups',
            'derivedTotals',
            'resolvedValues',
        ].flatMap((key) => rows(definition, key).map((one) => String(one.fieldId))),
        ...rows(definition, 'stateMachines').map((machine) => {
            const state = machine.stateField;
            return String(state?.fieldId ?? state?.targetId);
        }),
    ]);
    const own = rows(definition, 'fields').flatMap((field) => {
        const kind = field.fieldType?.kind;
        return active(field) &&
            target(field.entity) === entityId &&
            field.numbering === undefined &&
            !filled.has(String(field.fieldId)) &&
            (kind === 'textFieldType' || kind === 'enumFieldType')
            ? [
                {
                    id: String(field.fieldId),
                    label: String(field.label),
                    kind: kind === 'textFieldType' ? 'text' : 'choice',
                },
            ]
            : [];
    });
    const files = rows(definition, 'documentFields').flatMap((field) => field.type === 'files' &&
        field.lifecycle !== 'retired' &&
        field.entityId === entityId
        ? [
            {
                id: String(field.fieldId),
                label: String(field.label),
                kind: 'photo',
            },
        ]
        : []);
    return [...own, ...files];
}
/** The clock of a release as it is read: each question in the words the field
 * has now, with its choices. */
export function compiledClockAsks(definition, clock) {
    const { asks, entityId } = clock;
    if (!asks?.atEnd)
        return clock;
    const fields = clockAskFields(definition, String(entityId));
    return {
        ...clock,
        asks: {
            ...asks,
            atEnd: asks.atEnd.map(({ fieldId, kind }) => {
                const options = rows(definition, 'fields')
                    .filter((field) => field.fieldId === fieldId)
                    .flatMap((field) => rows(field.fieldType, 'options'))
                    .filter(active)
                    .map((one) => ({
                    id: String(one.optionId),
                    label: String(one.label),
                }));
                return {
                    fieldId,
                    kind,
                    label: fields.find(({ id }) => id === fieldId)?.label ?? fieldId,
                    ...(kind === 'choice' && { options }),
                };
            }),
        },
    };
}
/** What a person reads at Clock out, in the length a page takes: long names of
 * fields and then the Task's own words make room, what follows for them not. */
const MOST_SAID = 240;
function said(own, photos, { breaks }) {
    const picture = (which) => photos.length
        ? `First add ${which}; where you cannot, the time says so.`
        : '';
    const named = picture(`a picture to this record under ${photos.map(({ label }) => `“${label}”`).join(' and ')}`);
    const short = picture('the pictures this record asks for');
    const rule = breaks?.rule
        ? `When it ran longer than ${secondsAsHours(breaks.rule.afterSeconds)} hours, ${secondsAsHours(breaks.rule.offSeconds)} hours are taken off as “${breaks.name}”.`
        : '';
    const ways = [
        [own, named, rule],
        [own, short, rule],
        [short, rule],
    ].map((one) => one.filter(Boolean).join(' '));
    return ways.find(({ length }) => length <= MOST_SAID) ?? ways.at(-1);
}
/**
 * The Clock out of a page with what this release asks: each question is an
 * input of that Task, worked out when a release is compiled and stored in no
 * design, so a field with another name or one more choice is asked as it is.
 */
export function withClockAsks(definition, composition) {
    const actions = rows(composition, 'actions');
    let changed = false;
    const next = actions.map((action) => {
        const steps = rows(action, 'steps');
        const operation = rows(definition, 'operations').find((one) => one.operationId === target(steps[0]?.operation) &&
            one.timeClock?.operation === 'clockOut');
        const step = steps[0];
        if (!operation ||
            steps.length !== 1 ||
            rows(step, 'bindings').some(({ path }) => path[1] === 'act'))
            return action;
        const entityId = String(operation.timeClock.entityId);
        const asks = clockAsksOf(definition, entityId);
        if (!asks)
            return action;
        const own = String(action.actionId).replace(':action.', ':input.');
        const { atEnd = [] } = compiledClockAsks(definition, {
            asks,
            entityId,
        }).asks;
        const wanted = [
            ...atEnd.flatMap(({ fieldId, kind, label, options }, at) => kind === 'photo'
                ? []
                : [
                    {
                        about: fieldId,
                        inputId: `${own}_asks_${String(at + 1)}`,
                        label: label,
                        required: true,
                        presentation: kind === 'text'
                            ? { kind: 'multiline' }
                            : {
                                kind: 'choice',
                                options: options.map((one) => ({
                                    value: one.id,
                                    label: one.label,
                                })),
                            },
                    },
                ]),
            ...(asks.late
                ? [
                    {
                        about: LATE_ASK,
                        inputId: `${own}_asks_late`,
                        label: `${asks.late.words} (if your day began after ${asks.late.after})`,
                        required: false,
                        presentation: { kind: 'multiline' },
                    },
                ]
                : []),
            ...(asks.over
                ? [
                    {
                        about: OVER_ASK,
                        inputId: `${own}_asks_over`,
                        label: `${asks.over.words} (if the hours pass the plan)`,
                        required: false,
                        presentation: { kind: 'multiline' },
                    },
                ]
                : []),
        ];
        const photos = atEnd.filter(({ kind }) => kind === 'photo');
        const rule = asks.breaks?.rule;
        if (!wanted.length && !photos.length && !rule)
            return action;
        changed = true;
        const inputs = rows(action, 'inputs');
        const from = Math.max(0, ...inputs.map((one) => Number(one.orderKey)));
        return {
            ...action,
            description: said(String(action.description ?? ''), photos, asks),
            inputs: [
                ...inputs,
                ...wanted.map(({ inputId, label, required, presentation }, at) => ({
                    inputId,
                    label,
                    required,
                    presentation,
                    orderKey: from + at + 1,
                    type: 'text',
                })),
            ],
            steps: [
                {
                    ...step,
                    bindings: [
                        ...rows(step, 'bindings'),
                        ...wanted.map(({ about, inputId }) => ({
                            path: ['arguments', 'answers', about],
                            value: { source: 'input', inputId },
                        })),
                    ],
                },
            ],
        };
    });
    return changed ? { ...composition, actions: next } : composition;
}
const PLANNED = new Set(['exactDecimalFieldType', 'integerFieldType']);
/** The numbers of a type that can be the hours planned for it. */
export const plannedHoursFields = (definition, entityId) => rows(definition, 'fields')
    .filter((field) => active(field) &&
    target(field.entity) === entityId &&
    PLANNED.has(String(field.fieldType?.kind)) &&
    !String(field.fieldId).endsWith('_line_number'))
    .map((field) => ({
    id: String(field.fieldId),
    label: String(field.label),
}));
/** Hours as a person writes them, "0.5" or "5.00", in seconds; else null. */
export function hoursToSeconds(typed) {
    const match = /^(\d{1,2})(?:\.(\d{1,2}))?$/u.exec(typed.trim());
    if (!match)
        return null;
    return ((Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))) * 36);
}
/** The same hours in words, "0.50". */
export const secondsAsHours = (seconds) => (seconds / 3600).toFixed(2);
/**
 * How much of a clocked time is a break: the same sum as
 * `north_star_internal.time_break_seconds`, for what a page says before a yes.
 */
export function breakSecondsOf(rule, breaks, from, to) {
    const elapsed = to - from;
    const pressed = breaks.reduce((sum, one) => sum + Math.max(0, Math.min(one.to ?? to, to) - Math.max(one.from, from)), 0);
    const ruled = rule && elapsed > rule.afterSeconds ? rule.offSeconds : 0;
    return Math.min(elapsed, Math.max(pressed, ruled));
}
const DAY = 86_400_000;
const dayOf = (time) => new Date(time).toISOString().slice(0, 10);
const timeOf = (day) => Date.parse(`${day}T00:00:00Z`);
/** The period a day lies in, by the company's rule; both ends belong to it. */
export function timePeriodOf({ every, from }, day) {
    if (every === 'month') {
        const begins = Number(from.slice(8));
        const at = new Date(timeOf(day));
        const month = at.getUTCMonth() - (at.getUTCDate() < begins ? 1 : 0);
        return {
            from: dayOf(Date.UTC(at.getUTCFullYear(), month, begins)),
            to: dayOf(Date.UTC(at.getUTCFullYear(), month + 1, begins) - DAY),
        };
    }
    const length = every === 'week' ? 7 : 14;
    const since = Math.floor((timeOf(day) - timeOf(from)) / DAY / length);
    const start = timeOf(from) + since * length * DAY;
    return { from: dayOf(start), to: dayOf(start + (length - 1) * DAY) };
}
/** The periods that have ended before `today`, the latest first. */
export function endedPeriods(rule, today, most) {
    const periods = [];
    let day = dayOf(timeOf(timePeriodOf(rule, today).from) - DAY);
    while (periods.length < most) {
        const period = timePeriodOf(rule, day);
        periods.push(period);
        day = dayOf(timeOf(period.from) - DAY);
    }
    return periods;
}
export const CLOCK_ASKS_SENTENCES = {
    field: 'A clock can ask, when it ends, only for a text, a choice or files of the record type it runs on, and not for one that fills itself in.',
    planned: 'The hours planned have to be a number of the record type the clock runs on.',
    overOfDay: 'A whole day has no planned hours to pass.',
    rule: 'A break taken off has to be shorter than the time after which it is taken off.',
    month: 'A month has to begin on one of its first 28 days.',
    correct: 'Hours can be approved only where somebody may correct them. Add “Correct time” first.',
    place: 'What a clock asks stands on Clock in alone.',
};
/** The compiler's check; null when everything chosen can be asked. */
export function clockAsksProblem(definition) {
    if (!hasClockAsks(definition))
        return null;
    for (const operation of rows(definition, 'operations')) {
        if (operation.timeClock === undefined || operation.lifecycle === 'retired')
            continue;
        const subject = String(operation.operationId);
        const fail = (rule) => ({ subject, rule });
        const { data } = TimeClockOperationBinding.safeParse(operation.timeClock);
        if (!data || !('asks' in data) || !data.asks)
            continue;
        if (data.operation !== 'clockIn')
            return fail(CLOCK_ASKS_SENTENCES.place);
        const { atEnd, breaks, over, approve } = data.asks;
        // What the compiler writes is never an author's.
        if (atEnd?.some((one) => one.label !== undefined || one.options))
            return fail(CLOCK_ASKS_SENTENCES.field);
        const fields = clockAskFields(definition, data.entityId);
        if (atEnd?.some((one) => !fields.some(({ id, kind }) => id === one.fieldId && kind === one.kind)) ||
            new Set(atEnd?.map((one) => one.fieldId)).size !== (atEnd?.length ?? 0))
            return fail(CLOCK_ASKS_SENTENCES.field);
        if (breaks?.rule && breaks.rule.offSeconds >= breaks.rule.afterSeconds)
            return fail(CLOCK_ASKS_SENTENCES.rule);
        if (over && data.day)
            return fail(CLOCK_ASKS_SENTENCES.overOfDay);
        if (over &&
            !plannedHoursFields(definition, data.entityId).some(({ id }) => id === over.fieldId))
            return fail(CLOCK_ASKS_SENTENCES.planned);
        if (approve) {
            if (approve.every === 'month' && Number(approve.from.slice(8)) > 28)
                return fail(CLOCK_ASKS_SENTENCES.month);
            if (!rows(definition, 'operations').some((other) => {
                const clock = other.timeClock;
                return (other.lifecycle !== 'retired' &&
                    clock?.operation === 'correct' &&
                    clock.entityId === data.entityId);
            }))
                return fail(CLOCK_ASKS_SENTENCES.correct);
        }
    }
    return null;
}
/** A day that exists, `YYYY-MM-DD`. */
export const isDay = (typed) => z.iso.date().safeParse(typed).success;
