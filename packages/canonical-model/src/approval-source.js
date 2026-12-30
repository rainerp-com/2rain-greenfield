import { designRows, listedTypes, localType, recordColumns, typeParts, } from './engine-listed-types.js';
import { registerEngineSourceProvider, } from './engine-sources.js';
import { compiledApprovalBindings, declaresMoveApprovals, } from './move-approval.js';
const P = 'northstar.approvals';
export const APPROVALS_PROVIDER = P;
export const APPROVAL_SOURCES = {
    /** What waits for a yes now; it never grows for good. */
    waiting: `${P}:source.waiting`,
    /** What was approved, done or sent back. */
    decided: `${P}:source.decided`,
};
export const APPROVALS_LIMIT = 50_000;
export const APPROVALS_UNTOLD = {
    one: 'more request waits on a record you may not open',
    many: 'more requests wait on records you may not open',
};
export const APPROVALS_ELSEWHERE = {
    one: 'more request waits outside this list, in another company or on a record that no list of a company has; “Record approvals” in your account menu tells of it',
    many: 'more requests wait outside this list, in another company or on records that no list of a company has; “Record approvals” in your account menu tells of them',
};
export const APPROVALS = {
    record: `${P}:column.record`,
    title: `${P}:column.title`,
    type: `${P}:column.type`,
    what: `${P}:column.what`,
    step: `${P}:column.step`,
    steps: `${P}:column.steps`,
    state: `${P}:column.state`,
    mine: `${P}:column.mine`,
    can: `${P}:column.can`,
    asked: `${P}:column.asked_by_me`,
    by: `${P}:column.asked_by`,
    since: `${P}:column.since`,
    decidedBy: `${P}:column.decided_by`,
    decidedOn: `${P}:column.decided_on`,
    reason: `${P}:column.reason`,
};
/** Numbered, because a choice stands in the order of its IDs. */
export const APPROVAL_STATES = {
    PENDING: `${P}:state.s1_waiting`,
    LAPSED: `${P}:state.s2_lapsed`,
    APPROVED: `${P}:state.s3_approved`,
    CONSUMED: `${P}:state.s4_done`,
    DECLINED: `${P}:state.s5_declined`,
};
export const WAITS_FOR = {
    me: `${P}:waits.w1_me`,
    others: `${P}:waits.w2_others`,
};
export const approvalFigureId = (entityId) => `${P}:figure.waits_${localType(entityId)}`;
/** Each action that asks for a yes, its words, and the type it is asked on. */
function askedActions(revision) {
    if (!declaresMoveApprovals(revision))
        return [];
    const { moves, changes } = compiledApprovalBindings(revision);
    return designRows(revision, 'operations').flatMap((operation) => {
        const operationId = String(operation.operationId);
        const move = moves.get(operationId);
        const change = changes.get(operationId);
        const entityId = change?.header.entityId ?? move?.deciderResourceId;
        return entityId === undefined || operation.lifecycle === 'retired'
            ? []
            : [
                {
                    operationId,
                    entityId,
                    label: String(operation.label ?? (move ? 'Action' : 'Record change')),
                },
            ];
    });
}
const is = (valueId, value) => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: { kind: 'engine', schemaVersion: 'v6', valueId },
    right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: typeof value === 'boolean'
            ? { kind: 'boolean', value }
            : { kind: 'text', value },
    },
});
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const actions = askedActions(revision);
        const types = listedTypes(revision, actions.map(({ entityId }) => entityId));
        if (types.length === 0)
            return [];
        const typeName = new Map(types.map(({ entityId, label }) => [entityId, label]));
        const listed = actions.filter(({ entityId }) => typeName.has(entityId));
        // Two actions of one name are told apart by their record type.
        const shared = (label) => listed.filter((one) => one.label === label).length > 1;
        const columns = [
            ...recordColumns(types, APPROVALS),
            {
                columnId: APPROVALS.what,
                label: 'What was asked',
                value: {
                    kind: 'choice',
                    options: listed.map(({ operationId, entityId, label }) => ({
                        optionId: operationId,
                        label: shared(label)
                            ? `${label} (${typeName.get(entityId)})`
                            : label,
                    })),
                },
            },
            {
                columnId: APPROVALS.step,
                label: 'Step',
                value: { kind: 'count', unit: '' },
                empty: true,
            },
            {
                columnId: APPROVALS.steps,
                label: 'Of how many steps',
                value: { kind: 'count', unit: '' },
                empty: true,
            },
        ];
        const state = {
            columnId: APPROVALS.state,
            label: 'Answer',
            value: {
                kind: 'choice',
                options: [
                    { optionId: APPROVAL_STATES.PENDING, label: 'Waiting' },
                    {
                        optionId: APPROVAL_STATES.LAPSED,
                        label: 'Approved, but it no longer counts',
                    },
                    {
                        optionId: APPROVAL_STATES.APPROVED,
                        label: 'Approved, not done yet',
                    },
                    { optionId: APPROVAL_STATES.CONSUMED, label: 'Approved and done' },
                    { optionId: APPROVAL_STATES.DECLINED, label: 'Sent back' },
                ],
            },
        };
        const who = [
            {
                columnId: APPROVALS.mine,
                label: 'Mine to decide',
                value: { kind: 'yesNo' },
            },
            // Whoever had a part in another step may still say no to this one.
            {
                columnId: APPROVALS.can,
                label: 'I can answer it',
                value: { kind: 'yesNo' },
            },
            {
                columnId: APPROVALS.asked,
                label: 'Asked by me',
                value: { kind: 'yesNo' },
            },
            {
                columnId: APPROVALS.by,
                label: 'Asked by',
                value: { kind: 'text' },
                empty: true,
            },
            { columnId: APPROVALS.since, label: 'Since', value: { kind: 'instant' } },
        ];
        const answer = [
            {
                columnId: APPROVALS.decidedBy,
                label: 'Decided by',
                value: { kind: 'text' },
                empty: true,
            },
            {
                columnId: APPROVALS.decidedOn,
                label: 'Decided on',
                value: { kind: 'instant' },
                empty: true,
            },
            {
                columnId: APPROVALS.reason,
                label: 'Reason',
                value: { kind: 'text' },
                empty: true,
            },
        ];
        const asked = [
            APPROVALS.title,
            APPROVALS.type,
            APPROVALS.what,
            APPROVALS.step,
            APPROVALS.by,
            APPROVALS.since,
        ];
        const answered = [
            ...asked,
            APPROVALS.state,
            APPROVALS.decidedBy,
            APPROVALS.decidedOn,
            APPROVALS.reason,
        ];
        const longest = [
            { column: APPROVALS.since, direction: 'ascending' },
        ];
        const newest = [
            { column: APPROVALS.decidedOn, direction: 'descending' },
        ];
        const base = {
            standsFor: { columnId: APPROVALS.record },
            parts: typeParts(P, types),
            speaksOf: 'now',
            companies: 'one',
            judged: true,
            narrowedBy: [APPROVALS.record],
            limits: { rows: APPROVALS_LIMIT },
        };
        return [
            {
                ...base,
                sourceId: APPROVAL_SOURCES.waiting,
                label: 'Approvals that wait',
                row: 'One request on a record that waits for a yes, or whose yes no longer counts.',
                columns: [...columns, state, ...who],
                actsWhen: { columnId: APPROVALS.can },
                untold: APPROVALS_UNTOLD,
                elsewhere: APPROVALS_ELSEWHERE,
                order: [{ columnId: APPROVALS.since, direction: 'ascending' }],
                ready: [
                    {
                        label: 'Approvals',
                        views: [
                            {
                                label: 'Mine to decide',
                                columns: asked,
                                sort: longest,
                                conditions: is(APPROVALS.mine, true),
                            },
                            {
                                label: 'Asked by me',
                                columns: asked,
                                sort: longest,
                                conditions: is(APPROVALS.asked, true),
                            },
                            {
                                label: 'All that wait',
                                columns: [...asked, APPROVALS.state],
                                sort: longest,
                            },
                        ],
                        buttons: [
                            { label: 'Approve', does: 'approveRequest' },
                            { label: 'Send back', does: 'sendBackRequest' },
                            {
                                label: 'Approve',
                                does: 'approveRequest',
                                together: 'each',
                            },
                            {
                                label: 'Send back',
                                does: 'sendBackRequest',
                                together: 'each',
                            },
                        ],
                    },
                ],
            },
            {
                ...base,
                sourceId: APPROVAL_SOURCES.decided,
                label: 'Approvals that were decided',
                row: 'One request on a record that was approved, done or sent back.',
                columns: [
                    ...columns,
                    state,
                    ...who.filter(({ columnId }) => columnId !== APPROVALS.mine && columnId !== APPROVALS.can),
                    ...answer,
                ],
                order: [{ columnId: APPROVALS.decidedOn, direction: 'descending' }],
                reaches: {
                    column: { columnId: APPROVALS.decidedOn },
                    days: 92,
                    most: 1_100,
                },
                ready: [
                    {
                        label: 'Decided approvals',
                        views: [
                            { label: 'All', columns: answered, sort: newest },
                            {
                                label: 'Asked by me',
                                columns: answered,
                                sort: newest,
                                conditions: is(APPROVALS.asked, true),
                            },
                            {
                                label: 'Sent back',
                                columns: answered,
                                sort: newest,
                                conditions: is(APPROVALS.state, APPROVAL_STATES.DECLINED),
                            },
                        ],
                    },
                ],
            },
        ];
    },
    figures: (revision) => listedTypes(revision, askedActions(revision).map(({ entityId }) => entityId)).map(({ entityId, queryId }) => ({
        figureId: approvalFigureId(entityId),
        ofTypeId: entityId,
        // Empty is not a no: the heading says how far it goes.
        label: 'Waits for approval, as far as you may know',
        about: 'whether a request on each record waits for a yes, as far as the person looking may decide it or asked for it. Of any other request nothing is said',
        value: {
            kind: 'choice',
            options: [
                {
                    optionId: WAITS_FOR.me,
                    label: 'Waits for you',
                    ofViewer: true,
                },
                { optionId: WAITS_FOR.others, label: 'Waits for somebody else' },
            ],
        },
        rests: { queryIds: [queryId], fieldIds: [] },
        // Whoever neither decides nor asks here is told nothing by it.
        judged: true,
        known: 'every',
        speaksOf: 'now',
        limits: { rows: APPROVALS_LIMIT },
    })),
});
