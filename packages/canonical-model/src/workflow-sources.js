/**
 * CODE-FLOW-1: what a company's own workflows let others LIST. `open`: a row is
 * a proposal that waits for a person. `runs`: a row is one step of a run, in
 * words. They are ordinary sources of `engine-sources.ts`: a list, a card, a
 * part of a record page and a button on a row are made from them in Customize
 * like from any other.
 *
 * Both are `judged`: who is told of a row is asked for each row, of the act's
 * own right, the record's own read and all that the run had read before.
 */
import { registerEngineSourceProvider, } from './engine-sources.js';
import routes from './stock-accounting-routes.json' with { type: 'json' };
const P = 'northstar.workflow';
export const WORKFLOW_SOURCE_PROVIDER = P;
export const WORKFLOW_OPEN_SOURCE = `${P}:source.open`;
export const WORKFLOW_RUNS_SOURCE = `${P}:source.runs`;
export const WORKFLOW_COLUMN = {
    record: `${P}:column.record`,
    title: `${P}:column.title`,
    act: `${P}:column.act`,
    says: `${P}:column.says`,
    workflow: `${P}:column.workflow`,
    since: `${P}:column.since`,
    run: `${P}:column.run`,
    step: `${P}:column.step`,
    what: `${P}:column.what`,
    who: `${P}:column.who`,
    stands: `${P}:column.stands`,
};
/** How a step of a run stands, by the option of the column. */
export const WORKFLOW_STANDS = {
    done: `${P}:stands.done`,
    waits: `${P}:stands.waits`,
    agreed: `${P}:stands.agreed`,
    declined: `${P}:stands.declined`,
    withdrawn: `${P}:stands.withdrawn`,
    lapsed: `${P}:stands.lapsed`,
    ended: `${P}:stands.ended`,
    stopped: `${P}:stands.stopped`,
    suspended: `${P}:stands.suspended`,
    failed: `${P}:stands.failed`,
};
/** SOURCES-MORE-1: what waits for this person and is no row of the list. */
export const WORKFLOW_ELSEWHERE = {
    one: 'more thing a workflow asks waits for you outside this list, such as in another company',
    many: 'more things that workflows ask wait for you outside this list, such as in another company',
};
/** The most rows one read goes over; more is a refusal in words. */
export const WORKFLOW_ROWS_LIMIT = 500;
const rowsOf = (revision, key) => {
    const found = revision?.[key];
    return Array.isArray(found) ? found : [];
};
const target = (value) => value?.targetId;
/** The acts the live workflows of a design may propose, each once. */
export const proposedActs = (revision) => [
    ...new Set(rowsOf(revision, 'workflows').flatMap(({ grants }) => grants
        ?.proposes ?? [])),
];
/** The record types a row of each source can stand for. `started`: those whose
 * records start a workflow. `acted`: those a proposed act is about, and, where a
 * workflow may do something itself after a yes, those that start it. */
export function flowTypes(revision) {
    const acts = new Set(proposedActs(revision));
    const readsOne = new Map(acts.size
        ? rowsOf(revision, 'queries').flatMap((one) => one.queryType === 'get' && one.lifecycle !== 'retired'
            ? [[one.queryId, target(one.sourceEntity)]]
            : [])
        : []);
    const each = (types) => [...new Set(types)].filter((one) => one !== undefined).sort();
    const starts = rowsOf(revision, 'workflows').map(({ trigger, grants }) => ({
        // The one trigger from before the types were named in it is a plain word
        // (ADR-0073 A1): the document that books goods in, as the stock routes say.
        type: typeof trigger === 'string'
            ? `northstar.app:entity.${routes.receipt.family}`
            : trigger
                ?.recordTypeId,
        does: !!grants
            ?.operations?.length,
    }));
    return {
        acted: each([
            ...(acts.size
                ? rowsOf(revision, 'operations').map((one) => acts.has(String(one.operationId))
                    ? readsOne.get(target(one.readBack))
                    : undefined)
                : []),
            ...starts.map(({ type, does }) => (does ? type : undefined)),
        ]),
        started: each(starts.map(({ type }) => type)),
    };
}
const text = (columnId, label, empty = true) => ({
    columnId,
    label,
    value: { kind: 'text' },
    ...(empty && { empty: true }),
});
const recordColumns = (typeIds) => [
    {
        columnId: WORKFLOW_COLUMN.record,
        label: 'Record',
        value: {
            kind: 'record',
            typeIds,
            title: { columnId: WORKFLOW_COLUMN.title },
        },
    },
    text(WORKFLOW_COLUMN.title, 'Name'),
];
/** The columns of a source, its records being of these types. */
export const workflowColumns = (sourceId, typeIds) => sourceId === WORKFLOW_OPEN_SOURCE
    ? [
        ...recordColumns(typeIds),
        text(WORKFLOW_COLUMN.act, 'What it would do', false),
        text(WORKFLOW_COLUMN.says, 'What the workflow says'),
        text(WORKFLOW_COLUMN.workflow, 'Workflow', false),
        {
            columnId: WORKFLOW_COLUMN.since,
            label: 'Since',
            value: { kind: 'instant' },
        },
    ]
    : [
        ...recordColumns(typeIds),
        text(WORKFLOW_COLUMN.workflow, 'Workflow', false),
        text(WORKFLOW_COLUMN.run, 'Run', false),
        {
            columnId: WORKFLOW_COLUMN.since,
            label: 'When',
            value: { kind: 'instant' },
        },
        {
            columnId: WORKFLOW_COLUMN.step,
            label: 'Step',
            value: { kind: 'count', unit: 'steps' },
        },
        text(WORKFLOW_COLUMN.what, 'What', false),
        text(WORKFLOW_COLUMN.who, 'Who'),
        {
            columnId: WORKFLOW_COLUMN.stands,
            label: 'How it stands',
            value: {
                kind: 'choice',
                options: [
                    { optionId: WORKFLOW_STANDS.done, label: 'Done' },
                    { optionId: WORKFLOW_STANDS.waits, label: 'Waits' },
                    { optionId: WORKFLOW_STANDS.agreed, label: 'Agreed' },
                    { optionId: WORKFLOW_STANDS.declined, label: 'Declined' },
                    {
                        optionId: WORKFLOW_STANDS.withdrawn,
                        label: 'Taken back',
                    },
                    {
                        optionId: WORKFLOW_STANDS.lapsed,
                        label: 'Can no longer be answered',
                    },
                    { optionId: WORKFLOW_STANDS.ended, label: 'Ended' },
                    {
                        optionId: WORKFLOW_STANDS.stopped,
                        label: 'Stopped by a person',
                    },
                    {
                        optionId: WORKFLOW_STANDS.suspended,
                        label: 'Stopped, because your design changed',
                    },
                    { optionId: WORKFLOW_STANDS.failed, label: 'Failed' },
                ],
            },
        },
    ];
registerEngineSourceProvider({
    provider: P,
    sources(revision) {
        if (!rowsOf(revision, 'workflows').length)
            return [];
        const listOf = new Map(rowsOf(revision, 'queries').flatMap((one) => one.queryType === 'list' && one.lifecycle !== 'retired'
            ? [[target(one.sourceEntity), String(one.queryId)]]
            : []));
        const labels = new Map(rowsOf(revision, 'entities').map((one) => [
            String(one.entityId),
            String(one.label),
        ]));
        const types = flowTypes(revision);
        const parts = (of) => of.flatMap((entityId) => {
            const list = listOf.get(entityId);
            return list
                ? [
                    {
                        partId: entityId,
                        label: labels.get(entityId) ?? entityId,
                        rests: { queryIds: [list], fieldIds: [] },
                    },
                ]
                : [];
        });
        const acted = parts(types.acted);
        const started = parts(types.started);
        const typeIds = (of) => of.map(({ partId }) => partId);
        const common = {
            standsFor: { columnId: WORKFLOW_COLUMN.record },
            speaksOf: 'now',
            companies: 'one',
            judged: true,
            ownStep: true,
            narrowedBy: [WORKFLOW_COLUMN.record],
            limits: { rows: WORKFLOW_ROWS_LIMIT },
        };
        return [
            ...(acted.length
                ? [
                    {
                        ...common,
                        sourceId: WORKFLOW_OPEN_SOURCE,
                        label: 'Proposed by a workflow',
                        row: 'One act that a workflow of your own has prepared and that waits for a person.',
                        columns: workflowColumns(WORKFLOW_OPEN_SOURCE, typeIds(acted)),
                        parts: acted,
                        elsewhere: WORKFLOW_ELSEWHERE,
                        order: [
                            {
                                columnId: WORKFLOW_COLUMN.since,
                                direction: 'ascending',
                            },
                        ],
                        // BATCH-286: answered beside the row, as on the record's page.
                        ready: [
                            {
                                label: 'Proposed by a workflow',
                                views: [
                                    {
                                        label: 'Waiting for an answer',
                                        columns: [
                                            WORKFLOW_COLUMN.title,
                                            WORKFLOW_COLUMN.act,
                                            WORKFLOW_COLUMN.says,
                                            WORKFLOW_COLUMN.workflow,
                                            WORKFLOW_COLUMN.since,
                                        ],
                                        sort: [
                                            {
                                                column: WORKFLOW_COLUMN.since,
                                                direction: 'ascending',
                                            },
                                        ],
                                    },
                                ],
                                buttons: [
                                    { label: 'Say yes', does: 'sayYes' },
                                    { label: 'Say no', does: 'sayNo' },
                                ],
                            },
                        ],
                    },
                ]
                : []),
            ...(started.length
                ? [
                    {
                        ...common,
                        sourceId: WORKFLOW_RUNS_SOURCE,
                        label: 'What your workflows did',
                        row: 'One step of a run of a workflow of your own.',
                        columns: workflowColumns(WORKFLOW_RUNS_SOURCE, typeIds(started)),
                        parts: started,
                        together: { columnId: WORKFLOW_COLUMN.run },
                        order: [
                            {
                                columnId: WORKFLOW_COLUMN.since,
                                direction: 'descending',
                            },
                            {
                                columnId: WORKFLOW_COLUMN.step,
                                direction: 'ascending',
                            },
                        ],
                    },
                ]
                : []),
        ];
    },
});
/**
 * The record types of a workflow of which nobody can answer yet what it asks:
 * neither on their own pages, shown there with a button to say yes, nor beside
 * the rows of a list of what is proposed, which tells of all of them.
 */
export function unshownFlowTypes(revision, workflow) {
    const { acted } = flowTypes({
        ...revision,
        workflows: [workflow],
    });
    const surfaces = rowsOf(revision, 'surfaces').filter(({ lifecycle }) => lifecycle !== 'retired');
    const says = (page) => rowsOf(page, 'popupActions').some(({ status, target: does }) => status === 'active' &&
        does.action === 'sayYes');
    if (!acted.length ||
        surfaces.some((page) => page.list?.source?.sourceId === WORKFLOW_OPEN_SOURCE && says(page)))
        return [];
    const typeOf = new Map(rowsOf(revision, 'queries').map((one) => [
        one.queryId,
        target(one.sourceEntity),
    ]));
    const shown = new Set(surfaces.flatMap((page) => {
        const parts = rowsOf(page, 'layouts').flatMap(({ body }) => rowsOf(body, 'parts'));
        const tells = parts.some((part) => rowsOf(part, 'entries').some(({ source }) => source === WORKFLOW_OPEN_SOURCE));
        const answers = says(page);
        const type = typeOf.get(target(page.dataSource));
        return tells && answers && type ? [type] : [];
    }));
    return acted.filter((type) => !shown.has(type));
}
