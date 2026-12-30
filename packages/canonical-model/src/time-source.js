/**
 * SOURCES-MORE-1: clocked time as rows of any list, and the hours of a record
 * beside it. The time engine answers with its own read and its own right: who
 * may see the time on a type of record. No wage and no cost is told here.
 */
import { designRows, designTarget, listedTypes, localType, recordColumns, typeParts, } from './engine-listed-types.js';
import { registerEngineSourceProvider, } from './engine-sources.js';
import { clockAsksOf } from './clock-asks.js';
import { recordTimeSources } from './time-entries-source.js';
import { dayClockEntities, isTimeEntriesRead } from './time-clock.js';
const P = 'northstar.time';
export const TIME_PROVIDER = P;
export const TIME_SOURCES = {
    /** One clocked time. */
    entries: `${P}:source.clocked`,
    /** One person's day, all its times added up. */
    days: `${P}:source.days`,
    /** One clock of a whole day, and how much of it was on jobs. */
    shifts: `${P}:source.shifts`,
};
/** Years of a workshop's clocked times; beyond it nothing is told as the whole. */
export const TIME_LIMIT = 100_000;
/** Clocked time grows for good: a list goes back this far, or as it says. */
const REACHES = {
    days: 92,
    most: 1_100,
};
export const TIME = {
    record: `${P}:column.record`,
    title: `${P}:column.title`,
    type: `${P}:column.type`,
    person: `${P}:column.person`,
    mine: `${P}:column.mine`,
    day: `${P}:column.day`,
    from: `${P}:column.from`,
    to: `${P}:column.to`,
    hours: `${P}:column.hours`,
    state: `${P}:column.state`,
    corrected: `${P}:column.corrected`,
    marks: `${P}:column.marks`,
    note: `${P}:column.note`,
    /** TIME-RULES-1: what a clock asks and what a company approves. */
    break: `${P}:column.break`,
    answers: `${P}:column.answers`,
    owed: `${P}:column.owed`,
    approved: `${P}:column.approved`,
    entries: `${P}:column.entries`,
    running: `${P}:column.running`,
    onJobs: `${P}:column.on_jobs`,
    onNoJob: `${P}:column.on_no_job`,
    leftOut: `${P}:column.left_out`,
};
/** Numbered, because a choice stands in the order of its IDs. */
export const TIME_STATES = {
    open: `${P}:state.s1_running`,
    closed: `${P}:state.s2_closed`,
};
export const timeFigureId = (entityId) => `${P}:figure.hours_${localType(entityId)}`;
const text = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'text' },
    empty: true,
});
const hours = (columnId, label, empty = false) => ({
    columnId,
    label,
    value: { kind: 'quantity', unit: 'h' },
    adds: true,
    ...(empty && { empty: true }),
});
/** Taken off the hours beside it already; empty where there was none. */
const BREAK = hours(TIME.break, 'Break', true);
/** A sum that is not of everything says so. */
const LEFT_OUT = text(TIME.leftOut, 'Not in it');
const PERSON = [
    { columnId: TIME.person, label: 'Person', value: { kind: 'text' } },
    { columnId: TIME.mine, label: 'My own', value: { kind: 'yesNo' } },
    { columnId: TIME.day, label: 'Day', value: { kind: 'date' } },
];
const FROM = [
    { columnId: TIME.from, label: 'From', value: { kind: 'instant' } },
    {
        columnId: TIME.to,
        label: 'To',
        value: { kind: 'instant' },
        empty: true,
    },
];
const mine = {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: { kind: 'engine', schemaVersion: 'v6', valueId: TIME.mine },
    right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'boolean', value: true },
    },
};
const BY_DAY = [
    { column: TIME.day, direction: 'descending' },
    { column: TIME.person, direction: 'ascending' },
];
const NEWEST = [
    { column: TIME.day, direction: 'descending' },
    { column: TIME.from, direction: 'descending' },
];
const orderOf = (sort) => sort.map(({ column, direction }) => ({ columnId: column, direction }));
/** Mine first, then everybody whose time the person may see. */
const ready = (label, columns, sort = NEWEST) => [
    {
        label,
        views: [
            {
                label: 'Mine',
                // A list keeps the column that names its rows.
                columns: columns.filter((columnId) => columnId !== TIME.person || columnId === columns[0]),
                sort,
                conditions: mine,
                totals: [TIME.hours],
            },
            { label: 'Everybody', columns, sort, totals: [TIME.hours] },
        ],
    },
];
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const reads = timeReads(revision);
        const days = dayClockEntities(revision);
        const types = listedTypes(revision, reads.keys());
        const stages = new Map(designRows(revision, 'stateMachines').flatMap((machine) => machine.lifecycle === 'retired' || !machine.stateField
            ? []
            : [
                [
                    designTarget(machine.entity),
                    String(machine.stateField.fieldId),
                ],
            ]));
        /** The day's own clock is never the time on a job: added up, it would
         * count twice. */
        const jobs = types.filter(({ entityId }) => !days.has(entityId));
        /** TIME-RULES-1: a ready list shows them where a clock asks something. */
        const asks = types.some(({ entityId }) => clockAsksOf(revision, entityId) !== null);
        const ofRules = (columns) => (asks ? columns : []);
        const shifts = types.filter(({ entityId }) => days.has(entityId));
        const parts = (of) => typeParts(P, of, ({ entityId, titleFieldIds }) => ({
            readQueryIds: [reads.get(entityId)],
            // The stage says that a clock runs on a record that is over.
            nameFieldIds: [
                ...titleFieldIds,
                ...[stages.get(entityId) ?? []].flat(),
            ],
        }));
        /** What is worked out from the time on every type: without one of them it
         * would be another figure, so it is not shown then. */
        const everyJob = {
            queryIds: jobs.map(({ queryId }) => queryId),
            readQueryIds: jobs.map(({ entityId }) => reads.get(entityId)),
            fieldIds: [],
        };
        const overAll = (columns) => columns.map((column) => ({ ...column, rests: everyJob }));
        const base = {
            speaksOf: 'now',
            companies: 'one',
            parts: parts(jobs),
            order: orderOf(NEWEST),
            reaches: { column: { columnId: TIME.day }, ...REACHES },
            limits: { rows: TIME_LIMIT },
        };
        const onJobs = [
            {
                ...base,
                sourceId: TIME_SOURCES.entries,
                label: 'Clocked time',
                row: 'One time that a person was clocked in on a record.',
                columns: [
                    ...recordColumns(jobs, TIME),
                    ...PERSON,
                    ...FROM,
                    hours(TIME.hours, 'Hours', true),
                    {
                        columnId: TIME.state,
                        label: 'Clock',
                        value: {
                            kind: 'choice',
                            options: [
                                { optionId: TIME_STATES.open, label: 'Still running' },
                                { optionId: TIME_STATES.closed, label: 'Closed' },
                            ],
                        },
                    },
                    {
                        columnId: TIME.corrected,
                        label: 'Corrected or added',
                        value: { kind: 'yesNo' },
                    },
                    text(TIME.marks, 'Marks'),
                    text(TIME.note, 'Note'),
                    BREAK,
                    text(TIME.answers, 'What was answered'),
                    text(TIME.owed, 'To be filled in'),
                    text(TIME.approved, 'Approved'),
                ],
                standsFor: { columnId: TIME.record },
                ready: ready('Time', [
                    TIME.title,
                    TIME.type,
                    TIME.person,
                    TIME.day,
                    TIME.from,
                    TIME.to,
                    TIME.hours,
                    TIME.state,
                    ...ofRules([TIME.break]),
                    TIME.marks,
                    TIME.note,
                    ...ofRules([TIME.answers, TIME.owed, TIME.approved]),
                ]),
            },
            {
                ...base,
                sourceId: TIME_SOURCES.days,
                order: orderOf(BY_DAY),
                label: 'Time by day',
                row: 'One day of one person: every time they were clocked in on work that day, added up.',
                columns: [
                    ...PERSON,
                    ...overAll([
                        ...FROM,
                        hours(TIME.hours, 'Hours'),
                        BREAK,
                        {
                            columnId: TIME.entries,
                            label: 'Times clocked',
                            value: { kind: 'count', unit: 'times' },
                            adds: true,
                        },
                        {
                            columnId: TIME.running,
                            label: 'A clock still runs',
                            value: { kind: 'yesNo' },
                        },
                        LEFT_OUT,
                    ]),
                ],
                ready: ready('Time by day', [
                    TIME.person,
                    TIME.day,
                    TIME.from,
                    TIME.to,
                    TIME.hours,
                    ...ofRules([TIME.break]),
                    TIME.entries,
                    TIME.running,
                    TIME.leftOut,
                ], BY_DAY),
            },
        ];
        return [
            // Of one record alone, for its page: no list is offered there twice.
            ...recordTimeSources(revision),
            ...(jobs.length ? onJobs : []),
            ...(shifts.length
                ? [
                    {
                        ...base,
                        sourceId: TIME_SOURCES.shifts,
                        label: 'Whole days',
                        row: 'One clock of a person’s whole day, and how much of it was on jobs. A day or a job that still runs counts up to now.',
                        // What was on jobs is worked out from the time on every type.
                        parts: parts(types),
                        columns: [
                            ...recordColumns(shifts, TIME),
                            ...PERSON,
                            ...FROM,
                            hours(TIME.hours, 'Length'),
                            BREAK,
                            ...overAll([
                                hours(TIME.onJobs, 'On jobs', true),
                                hours(TIME.onNoJob, 'On no job', true),
                                LEFT_OUT,
                            ]),
                            {
                                columnId: TIME.running,
                                label: 'Still running',
                                value: { kind: 'yesNo' },
                            },
                            text(TIME.marks, 'Marks'),
                        ],
                        standsFor: { columnId: TIME.record },
                        ready: ready('Whole days', [
                            TIME.title,
                            TIME.person,
                            TIME.day,
                            TIME.from,
                            TIME.to,
                            TIME.hours,
                            ...ofRules([TIME.break]),
                            TIME.onJobs,
                            TIME.onNoJob,
                            TIME.leftOut,
                            TIME.marks,
                        ]),
                    },
                ]
                : []),
        ];
    },
    figures: (revision) => {
        const reads = timeReads(revision);
        return listedTypes(revision, reads.keys()).map(({ entityId, queryId }) => ({
            figureId: timeFigureId(entityId),
            ofTypeId: entityId,
            label: 'Hours clocked',
            about: 'the hours people were clocked in on each record, without a clock that still runs. No wage or cost is shown',
            value: { kind: 'quantity', unit: 'h' },
            rests: {
                queryIds: [queryId],
                fieldIds: [],
                readQueryIds: [reads.get(entityId)],
            },
            known: 'every',
            speaksOf: 'now',
            limits: { rows: TIME_LIMIT },
        }));
    },
});
/** The Time read of each type that people clock in on. */
function timeReads(revision) {
    return new Map(designRows(revision, 'queries').flatMap((query) => query.lifecycle !== 'retired' && isTimeEntriesRead(query)
        ? [[designTarget(query.sourceEntity), String(query.queryId)]]
        : []));
}
