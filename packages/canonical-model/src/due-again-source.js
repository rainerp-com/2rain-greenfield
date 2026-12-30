import { DUE_STATUS } from './due-again-words.js';
import { bindDueAgain, declaresDueAgain, DueAgainRefusal, sourcesOfMeter, } from './due-again.js';
import { registerEngineSourceProvider, } from './engine-sources.js';
const P = 'northstar.due';
export const DUE_PROVIDER = P;
export const DUE_SOURCE = `${P}:source.due`;
/** With more things due than this in one company nothing is told. */
export const DUE_LIMIT = 50_000;
export const DUE = {
    /** The record it is due on; its page opens from the row. */
    record: `${P}:column.of_record`,
    title: `${P}:column.record`,
    type: `${P}:column.type`,
    what: `${P}:column.due`,
    about: `${P}:column.about`,
    aboutRecord: `${P}:column.about_record`,
    status: `${P}:column.status`,
    on: `${P}:column.next`,
    daysLeft: `${P}:column.days_left`,
    left: `${P}:column.left`,
    at: `${P}:column.due_at`,
    used: `${P}:column.used`,
    reading: `${P}:column.reading`,
    meter: `${P}:column.meter`,
    readOn: `${P}:column.read_on`,
    last: `${P}:column.last_done`,
    open: `${P}:column.in_progress`,
    openRecord: `${P}:column.in_progress_record`,
    notes: `${P}:column.notes`,
};
/** Numbered, because a choice stands in the order of its IDs: what is overdue
 * comes first wherever a list sorts by it. */
export const DUE_STATUS_OPTIONS = {
    overdue: `${P}:status.s1_overdue`,
    soon: `${P}:status.s2_soon`,
    unknown: `${P}:status.s3_unknown`,
    later: `${P}:status.s4_later`,
};
const local = (id) => id.split(':')[1].replaceAll('.', '_');
export const duePartId = ({ id }) => `${P}:part.${local(id)}`;
export const dueRuleOption = ({ id }) => `${P}:rule.${local(id)}`;
/** Every list a rule's answer is worked out from. */
export function listsBehindDue(binding, rule) {
    const lists = [
        rule,
        rule.followUp,
        ...(rule.about ? [rule.about] : []),
        ...(rule.use
            ? sourcesOfMeter(binding.readings, rule.about?.entityId ?? rule.entityId, rule.use.meter)
            : []),
    ];
    return [
        ...new Map(lists.map(({ listQueryId, entityId }) => [
            listQueryId,
            { queryId: listQueryId, entityId },
        ])).values(),
    ];
}
const amount = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'quantity', unit: { columnId: DUE.meter } },
    empty: true,
});
function columnsOf(rules) {
    const labels = (of) => [...of].map(([optionId, label]) => ({ optionId, label }));
    const types = new Map(rules.map(({ entityId, entityLabel }) => [entityId, entityLabel]));
    // Two rules of one name are told apart by their record type.
    const shared = (rule) => rules.some((other) => other !== rule && other.label === rule.label);
    const names = new Map(rules.map((rule) => [
        dueRuleOption(rule),
        shared(rule) ? `${rule.label} (${rule.entityLabel})` : rule.label,
    ]));
    const abouts = new Set(rules.flatMap(({ about }) => about?.entityId ?? []));
    const uses = rules.some(({ use }) => use);
    return [
        {
            columnId: DUE.record,
            label: 'Opens',
            value: {
                kind: 'record',
                typeIds: [...types.keys()],
                title: { columnId: DUE.title },
            },
        },
        {
            columnId: DUE.title,
            label: 'Record',
            value: { kind: 'text' },
            empty: true,
        },
        {
            columnId: DUE.what,
            label: 'Due',
            value: { kind: 'choice', options: labels(names) },
        },
        {
            columnId: DUE.type,
            label: 'Kind',
            value: { kind: 'choice', options: labels(types) },
        },
        ...(abouts.size
            ? [
                {
                    columnId: DUE.about,
                    label: 'About',
                    value: { kind: 'text' },
                    empty: true,
                },
                {
                    columnId: DUE.aboutRecord,
                    label: 'About (record)',
                    value: {
                        kind: 'record',
                        typeIds: [...abouts],
                        title: { columnId: DUE.about },
                    },
                    empty: true,
                },
            ]
            : []),
        {
            columnId: DUE.status,
            label: 'Status',
            value: {
                kind: 'choice',
                options: ['overdue', 'soon', 'unknown', 'later'].map((status) => ({
                    optionId: DUE_STATUS_OPTIONS[status],
                    label: DUE_STATUS[status],
                })),
            },
        },
        { columnId: DUE.on, label: 'Due on', value: { kind: 'date' }, empty: true },
        {
            columnId: DUE.daysLeft,
            label: 'Days left',
            value: { kind: 'count', unit: 'days' },
            empty: true,
        },
        ...(uses
            ? [
                amount(DUE.left, 'Use left'),
                amount(DUE.at, 'Due at'),
                amount(DUE.used, 'Used since'),
                amount(DUE.reading, 'Last reading'),
                {
                    columnId: DUE.readOn,
                    label: 'Read on',
                    value: { kind: 'date' },
                    empty: true,
                },
                {
                    columnId: DUE.meter,
                    label: 'Meter',
                    value: { kind: 'text' },
                    empty: true,
                },
            ]
            : []),
        {
            columnId: DUE.last,
            label: 'Last done',
            value: { kind: 'date' },
            empty: true,
        },
        {
            columnId: DUE.open,
            label: 'In progress',
            value: { kind: 'text' },
            empty: true,
        },
        {
            columnId: DUE.openRecord,
            label: 'In progress (record)',
            value: {
                kind: 'record',
                typeIds: [...new Set(rules.map(({ followUp }) => followUp.entityId))],
                title: { columnId: DUE.open },
            },
            empty: true,
        },
        {
            columnId: DUE.notes,
            label: 'Notes',
            value: { kind: 'text' },
            empty: true,
            // Put into words for the rows of one page.
            known: 'shown',
        },
    ];
}
/** What is to be done now, each status apart, and all of it. */
function readyDue(columns) {
    const has = new Set(columns.map(({ columnId }) => columnId));
    const shown = [
        DUE.title,
        DUE.what,
        DUE.about,
        DUE.status,
        DUE.on,
        DUE.daysLeft,
        DUE.at,
        DUE.left,
        DUE.last,
        DUE.open,
        DUE.notes,
    ].filter((columnId) => has.has(columnId));
    const status = (operator, is) => ({
        kind: 'comparison',
        schemaVersion: 'v6',
        operator,
        left: { kind: 'engine', schemaVersion: 'v6', valueId: DUE.status },
        right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: { kind: 'text', value: DUE_STATUS_OPTIONS[is] },
        },
    });
    const view = (label, conditions) => ({
        label,
        columns: shown,
        sort: [
            { column: DUE.status, direction: 'ascending' },
            { column: DUE.on, direction: 'ascending' },
            { column: DUE.title, direction: 'ascending' },
        ],
        ...(conditions && { conditions }),
    });
    return {
        label: 'Due',
        views: [
            view('Due now', status('notEqual', 'later')),
            view('Overdue', status('equal', 'overdue')),
            view('Due soon', status('equal', 'soon')),
            view('Everything'),
        ],
    };
}
const rulesOf = (revision) => {
    if (!declaresDueAgain(revision))
        return { readings: [], rules: [] };
    try {
        return bindDueAgain(revision);
    }
    catch (error) {
        if (error instanceof DueAgainRefusal)
            return { readings: [], rules: [] };
        throw error;
    }
};
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const binding = rulesOf(revision);
        const { rules } = binding;
        if (rules.length === 0)
            return [];
        const columns = columnsOf(rules);
        return [
            {
                sourceId: DUE_SOURCE,
                label: 'Due again',
                row: 'One thing that is due again on a record, by the calendar or by use.',
                columns,
                standsFor: { columnId: DUE.record },
                parts: rules.map((rule) => {
                    const queryIds = listsBehindDue(binding, rule).map(({ queryId }) => queryId);
                    return {
                        partId: duePartId(rule),
                        label: `${rule.entityLabel}: ${rule.label}`,
                        // Every record of each list counts: a finished one that a person
                        // does not see would leave a day that is wrong.
                        rests: { queryIds, wholeQueryIds: queryIds, fieldIds: [] },
                    };
                }),
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [
                    DUE.record,
                    ...(columns.some(({ columnId }) => columnId === DUE.aboutRecord)
                        ? [DUE.aboutRecord]
                        : []),
                ],
                order: [
                    { columnId: DUE.status, direction: 'ascending' },
                    { columnId: DUE.on, direction: 'ascending' },
                    { columnId: DUE.title, direction: 'ascending' },
                ],
                limits: { rows: DUE_LIMIT },
                ready: [readyDue(columns)],
            },
        ];
    },
});
