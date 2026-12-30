import { designRows, designTarget, listedTypes, localType, recordColumns, typeParts, } from './engine-listed-types.js';
import { DOCUMENT_SEND_WAYS } from './document-send.js';
import { MOST_DAYS_BACK, registerEngineSourceProvider, } from './engine-sources.js';
import { issuedStates, paperSentByUs } from './issued-paper.js';
import { normalizeApplicationPackage } from './normalize.js';
import { bindOpenItems } from './open-item.js';
import { sharedNameFieldIds } from './shared-names.js';
const P = 'northstar.papers';
export const PAPERS_PROVIDER = P;
export const PAPERS_SOURCE = `${P}:source.issued`;
export const PAPERS_LIMIT = 100_000;
export const PAPERS = {
    record: `${P}:column.record`,
    title: `${P}:column.title`,
    type: `${P}:column.type`,
    dated: `${P}:column.dated`,
    state: `${P}:column.state`,
    on: `${P}:column.sent_on`,
    way: `${P}:column.way`,
    to: `${P}:column.sent_to`,
    times: `${P}:column.send_number`,
    note: `${P}:column.note`,
};
/** Numbered, because a choice stands in the order of its IDs. */
export const PAPER_STATES = {
    notSent: `${P}:state.s1_not_sent`,
    sent: `${P}:state.s2_sent`,
    carriedIn: `${P}:state.s3_taken_over`,
};
export const paperWay = (way) => `${P}:way.${way.toLowerCase()}`;
export const paperFigureId = (entityId) => `${P}:figure.sent_${localType(entityId)}`;
export const paperTypeOf = (item) => ({
    stateFieldId: item.stateFieldId,
    documentDateFieldId: item.posting?.documentDateFieldId ?? null,
    issued: issuedStates(item),
    void: item.states.void,
});
/** The open items of a design, also of one that is still being written, whose
 * defaults are filled in first; none while it cannot be read. */
function boundItems(revision) {
    const whole = designRows(revision, 'entities').every(({ lifecycle }) => lifecycle !== undefined);
    try {
        return bindOpenItems((whole
            ? revision
            : normalizeApplicationPackage(structuredClone(revision))));
    }
    catch {
        return null;
    }
}
/** The papers of a design that we send, by record type. */
function papersOf(revision) {
    const found = new Map();
    if (!designRows(revision, 'openItems').length)
        return found;
    const bound = boundItems(revision);
    if (bound?.status !== 'bound')
        return found;
    const live = new Set(designRows(revision, 'operations').flatMap((operation) => operation.lifecycle === 'retired' ? [] : [operation.operationId]));
    for (const [operationId, binding] of bound.binding.operations) {
        const item = live.has(operationId) ? paperSentByUs(binding) : null;
        if (item)
            found.set(item.entityId, item);
    }
    return found;
}
/** Whom the papers of these types went to: the name of each one's customer. */
function addressee(revision, papers) {
    const relations = designRows(revision, 'relations');
    const parties = new Set(papers.map(({ counterpartyRelationId }) => designTarget(relations.find(({ relationId }) => relationId === counterpartyRelationId)?.targetEntity)));
    return {
        queryIds: [],
        fieldIds: [],
        names: [...parties].map((party) => {
            const queryId = `${party.replace(':entity.', ':query.')}_get`;
            const names = sharedNameFieldIds(party);
            const query = designRows(revision, 'queries').find((one) => one.queryId === queryId);
            return {
                queryId,
                fieldIds: (Array.isArray(query?.selections)
                    ? query.selections
                    : []).flatMap(({ field }) => names.has(designTarget(field)) ? [designTarget(field)] : []),
            };
        }),
    };
}
const STATE = {
    kind: 'choice',
    options: [
        { optionId: PAPER_STATES.notSent, label: 'Not sent yet' },
        { optionId: PAPER_STATES.sent, label: 'Sent' },
        {
            optionId: PAPER_STATES.carriedIn,
            label: 'Taken over from your old system; sending is not recorded here',
        },
    ],
};
const sending = (to) => [
    {
        columnId: PAPERS.on,
        label: 'Sent on',
        value: { kind: 'date' },
        empty: true,
    },
    {
        columnId: PAPERS.way,
        label: 'How',
        value: {
            kind: 'choice',
            options: Object.entries(DOCUMENT_SEND_WAYS).map(([way, label]) => ({ optionId: paperWay(way), label })),
        },
        empty: true,
    },
    {
        columnId: PAPERS.to,
        label: 'Sent to',
        value: { kind: 'text' },
        empty: true,
        rests: to,
    },
    {
        columnId: PAPERS.times,
        label: 'How many times sent',
        value: { kind: 'count', unit: '' },
        empty: true,
    },
];
const notSent = {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: { kind: 'engine', schemaVersion: 'v6', valueId: PAPERS.state },
    right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'text', value: PAPER_STATES.notSent },
    },
};
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const papers = papersOf(revision);
        const types = listedTypes(revision, papers.keys());
        if (types.length === 0)
            return [];
        const to = addressee(revision, types.map(({ entityId }) => papers.get(entityId)));
        const shown = [
            PAPERS.title,
            PAPERS.type,
            PAPERS.dated,
            PAPERS.state,
            PAPERS.on,
            PAPERS.way,
            PAPERS.to,
        ];
        const sort = [
            { column: PAPERS.dated, direction: 'descending' },
            { column: PAPERS.title, direction: 'descending' },
        ];
        return [
            {
                sourceId: PAPERS_SOURCE,
                label: 'Issued papers',
                row: 'One paper that was issued to a customer and stands.',
                columns: [
                    ...recordColumns(types, PAPERS),
                    {
                        columnId: PAPERS.dated,
                        label: 'Date',
                        value: { kind: 'date' },
                        empty: true,
                    },
                    { columnId: PAPERS.state, label: 'Sent', value: STATE },
                    ...sending(to),
                ],
                standsFor: { columnId: PAPERS.record },
                parts: typeParts(P, types, ({ entityId, titleFieldIds }) => {
                    const { stateFieldId, documentDateFieldId } = paperTypeOf(papers.get(entityId));
                    return {
                        fieldIds: [stateFieldId, ...[documentDateFieldId ?? []].flat()],
                        nameFieldIds: titleFieldIds,
                    };
                }),
                speaksOf: 'now',
                // An old paper that was never sent matters: a year and more. One
                // without a date of its own is never left out by its age.
                ...(types.some(({ entityId }) => paperTypeOf(papers.get(entityId)).documentDateFieldId) && {
                    reaches: {
                        column: { columnId: PAPERS.dated },
                        days: 400,
                        most: MOST_DAYS_BACK,
                    },
                }),
                companies: 'one',
                narrowedBy: [PAPERS.record],
                order: sort.map(({ column, direction }) => ({
                    columnId: column,
                    direction,
                })),
                limits: { rows: PAPERS_LIMIT },
                ready: [
                    {
                        label: 'Issued papers',
                        views: [
                            {
                                label: 'Issued, not sent',
                                columns: shown.slice(0, 4),
                                sort,
                                conditions: notSent,
                            },
                            { label: 'All', columns: shown, sort },
                        ],
                    },
                ],
            },
        ];
    },
    figures: (revision) => {
        const papers = papersOf(revision);
        return listedTypes(revision, papers.keys()).map(({ entityId, queryId }) => {
            const item = papers.get(entityId);
            return {
                figureId: paperFigureId(entityId),
                ofTypeId: entityId,
                label: 'Sent',
                about: 'whether each paper that was issued has been sent, on which day and how, as people recorded it',
                value: STATE,
                beside: [
                    {
                        columnId: PAPERS.note,
                        label: 'Sent on and how',
                        value: { kind: 'text' },
                        empty: true,
                    },
                    ...sending(addressee(revision, [item])).filter(
                    // To whom has a right of its own, which a figure cannot say.
                    ({ rests }) => !rests),
                ],
                note: { columnId: PAPERS.note },
                rests: { queryIds: [queryId], fieldIds: [item.stateFieldId] },
                known: 'every',
                speaksOf: 'now',
                limits: { rows: PAPERS_LIMIT },
            };
        });
    },
});
