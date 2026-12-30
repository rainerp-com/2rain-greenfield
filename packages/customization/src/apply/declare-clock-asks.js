import { blockHost, TIME_CLOCK_NAME_TOKEN } from '@north-star/canonical-model';
import { clockAskFields, clockAsksOf, clockAsksProblem, hoursToSeconds, isDay, plannedHoursFields, } from '../../../canonical-model/src/clock-asks.js';
import { recordComposition } from './editor.js';
import { copyEngineButtons } from './engine-buttons.js';
import { isTenantId, list, localOf, nextOrder, RECORD_ACTION_DISPLAY_LIMIT, refusal, } from './shared.js';
/** What is asked where the company worded nothing itself. */
export const LATE_WORDS = 'Why did you start later?';
export const OVER_WORDS = 'Why more hours than planned?';
export const BREAK_WORD = 'Break';
/** The rule as chosen, or why it cannot be. */
function asksOf(authored, patch, type) {
    const fields = clockAskFields(authored, patch.entity);
    const atEnd = (patch.atEnd ?? []).map((id) => fields.find((field) => field.id === id));
    if (atEnd.some((field) => !field) || new Set(atEnd).size !== atEnd.length)
        return `Choose each field once, from the texts, choices and files of ${type}: ${fields.map((field) => field.label).join(', ') || 'it has none yet'}.`;
    const asks = {};
    if (atEnd.length)
        asks.atEnd = atEnd.map((field) => ({
            fieldId: field.id,
            kind: field.kind,
        }));
    const { breakAfter, breakOff } = patch;
    if ((breakAfter === undefined) !== (breakOff === undefined))
        return 'Say both: after how many hours a break is taken off, and how long it is.';
    if (breakAfter !== undefined || patch.breakPressed) {
        const after = hoursToSeconds(breakAfter ?? '1');
        const off = hoursToSeconds(breakOff ?? '0.5');
        if (after === null || off === null || !after || !off || after > 86_400)
            return 'Write hours as a number with at most two decimals, for example 5.00 and 0.50.';
        if (off >= after)
            return 'A break taken off has to be shorter than the time after which it is taken off.';
        asks.breaks = {
            name: patch.breakName ?? BREAK_WORD,
            ...(patch.breakPressed && { pressed: true }),
            ...(breakAfter !== undefined && {
                rule: { afterSeconds: after, offSeconds: off },
            }),
        };
    }
    else if (patch.breakName !== undefined)
        return 'A word for a break needs a break: let people start one, or say after how many hours one is taken off.';
    if (patch.lateAfter !== undefined) {
        if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(patch.lateAfter))
            return 'Write the time of the day as 07:00.';
        asks.late = {
            after: patch.lateAfter,
            words: patch.lateWords ?? LATE_WORDS,
        };
    }
    else if (patch.lateWords !== undefined)
        return 'Say later than which time the reason is asked for.';
    if (patch.overField !== undefined) {
        const planned = plannedHoursFields(authored, patch.entity);
        if (!planned.some((field) => field.id === patch.overField))
            return `Choose the number of ${type} that holds the hours planned: ${planned.map((field) => field.label).join(', ') || 'it has none yet'}.`;
        asks.over = {
            fieldId: patch.overField,
            words: patch.overWords ?? OVER_WORDS,
        };
    }
    else if (patch.overWords !== undefined)
        return 'Choose the number that holds the hours planned.';
    if ((patch.approveEvery === undefined) !== (patch.approveFrom === undefined))
        return 'Say both: for how long hours are approved, and a day on which such a period begins.';
    if (patch.approveEvery !== undefined) {
        if (!isDay(patch.approveFrom))
            return 'Write the day on which a period begins as YYYY-MM-DD.';
        asks.approve = { every: patch.approveEvery, from: patch.approveFrom };
    }
    return asks;
}
/** The two Tasks of a break, beside Clock in and Clock out. */
const breakTasks = (entityId) => {
    const at = (kind, suffix) => `${entityId.split(':')[0]}:${kind}.${localOf(entityId)}_break_${suffix}`;
    return {
        start: { taskId: at('action', 'start'), stepId: at('step', 'start') },
        end: { taskId: at('action', 'end'), stepId: at('step', 'end') },
    };
};
/**
 * TIME-RULES-1: writes what a clock asks on the type's own Clock in, or takes
 * it off; without a choice the design is as it was before.
 */
export function applyClockAsks(authored, patch) {
    const refuse = (sentence) => refusal('CUSTOMIZE_CLOCK_ASKS_INVALID', sentence);
    const entity = list(authored, 'entities').find((candidate) => candidate.entityId === patch.entity);
    if (!entity ||
        entity.lifecycle === 'retired' ||
        !isTenantId(String(entity.entityId)))
        return refuse(`Choose a record type you built (${patch.entity}).`);
    const type = String(entity.label);
    const operation = (command) => list(authored, 'operations').find((candidate) => {
        const clock = candidate.timeClock;
        return (candidate.lifecycle !== 'retired' &&
            clock?.operation === command &&
            clock.entityId === patch.entity);
    });
    const clockIn = operation('clockIn');
    const clockOut = operation('clockOut');
    const host = blockHost(authored, patch.entity);
    if (!clockIn || !clockOut || !host)
        return refuse(`${type} has no time entries. Add Time entries to it first.`);
    const asks = asksOf(authored, patch, type);
    if (typeof asks === 'string')
        return refuse(asks);
    const was = clockAsksOf(authored, patch.entity);
    const { wasApproved: _kept, ...before } = was ?? {};
    void _kept;
    if (JSON.stringify(before) === JSON.stringify(asks))
        return refuse(was
            ? `The clock of ${type} asks this already.`
            : `The clock of ${type} asks nothing yet. Choose what it asks.`);
    // Hours that are approved stay so: the way to take it back stays with them.
    if (!asks.approve && (was?.approve ?? was?.wasApproved))
        asks.wasApproved = true;
    const { asks: _was, ...bare } = clockIn.timeClock;
    void _was;
    const chosen = Object.keys(asks).length > 0;
    clockIn.timeClock = { ...bare, ...(chosen && { asks }) };
    // The Tasks of a break come, change their word and go with the choice.
    const tasks = breakTasks(patch.entity);
    const composition = recordComposition(authored, host.page, patch.entity);
    const actions = composition.actions;
    const own = [tasks.start.taskId, tasks.end.taskId];
    const name = asks.breaks?.name;
    const words = {
        start: `Start ${name} as ${TIME_CLOCK_NAME_TOKEN}`,
        end: `End ${name} as ${TIME_CLOCK_NAME_TOKEN}`,
    };
    const there = actions.filter((one) => own.includes(String(one.actionId)));
    if (!asks.breaks?.pressed)
        composition.actions = actions.filter((one) => !there.includes(one));
    else if (there.length) {
        if (was?.breaks?.name !== name)
            for (const one of there)
                one.label =
                    one.actionId === tasks.start.taskId ? words.start : words.end;
    }
    else {
        if (actions.length + 2 > RECORD_ACTION_DISPLAY_LIMIT)
            return refuse(`The ${type} page already shows ${String(actions.length)} actions; a break needs 2 more.`);
        const mine = (field) => ({ source: 'timeClock', field });
        for (const [act, { taskId, stepId }] of [
            ['breakStart', tasks.start],
            ['breakEnd', tasks.end],
        ])
            actions.push({
                actionId: taskId,
                label: act === 'breakStart' ? words.start : words.end,
                description: act === 'breakStart'
                    ? 'Your clock runs on, and this time is not counted until you end it.'
                    : 'Your time counts again from now.',
                orderKey: nextOrder(actions),
                conditions: [
                    {
                        value: mine('myOpenEntryId'),
                        operator: 'notEquals',
                        compare: null,
                    },
                    {
                        value: mine('myBreakSince'),
                        operator: act === 'breakStart' ? 'equals' : 'notEquals',
                        compare: null,
                    },
                ],
                inputs: [],
                steps: [
                    {
                        stepId,
                        operation: {
                            kind: 'operationReference',
                            targetId: clockOut.operationId,
                            schemaVersion: 'v6',
                        },
                        bindings: [
                            {
                                path: ['recordId'],
                                value: { source: 'record', field: 'recordId' },
                            },
                            {
                                path: ['arguments', 'act'],
                                value: { source: 'literal', value: act },
                            },
                            {
                                path: ['arguments', 'entryId'],
                                value: mine('myOpenEntryId'),
                            },
                            {
                                path: ['arguments', 'entryRevision'],
                                value: mine('myOpenRevision'),
                            },
                        ],
                    },
                ],
            });
    }
    const problem = clockAsksProblem(authored);
    if (problem)
        return refuse(problem.rule);
    copyEngineButtons(authored, patch.buttons);
    return null;
}
