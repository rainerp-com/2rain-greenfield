"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.callThem = exports.CALLS = exports.WHO_OWES_SOURCE = exports.whoOwes = exports.WHO_OWES = void 0;
/**
 * BATCH-284: "Who owes us", a company's own query over the open documents of an
 * engine, which names customers that every company shares; and a workflow that
 * reads it, or the same rows of the engine itself, and proposes a day.
 */
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const company_query_fixture_js_1 = require("./company-query-fixture.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
exports.WHO_OWES = 'who-owes';
const columns = [
    { key: 'who', label: 'Who', type: 'text', optional: true },
    { key: 'bill', label: 'Document', type: 'text' },
];
/** Every open document with whom it is with, and how many there are. `narrowed`:
 * saved again under its own name, over nothing but the company's quillons. */
const whoOwes = (narrowed = false) => (0, company_query_fixture_js_1.compiledQuery)({
    logicBlockId: exports.WHO_OWES,
    label: 'Who owes us',
    description: 'The open documents, each with whom it is with.',
    inputs: [{ key: 'open', label: 'Open', type: 'rows', columns }],
    outputs: [{ key: 'found', label: 'Found', type: 'rows', columns }],
    // The last line counts them, so that there is one also when none is open.
    body: 'return { found: [...input.open.map(({ who, bill }) => ({ who, bill })), { who: null, bill: `Open in all: ${input.open.length}` }] };',
    examples: [
        {
            label: 'One',
            input: { open: [{ who: 'Tidewater', bill: 'A' }] },
            output: {
                found: [
                    { who: 'Tidewater', bill: 'A' },
                    { who: null, bill: 'Open in all: 1' },
                ],
            },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'open',
                ...(narrowed
                    ? {
                        from: { kind: 'records', queryId: (0, workflow_flow_world_js_1.query)('quillon_list') },
                        columns: [
                            { key: 'who', of: (0, workflow_flow_world_js_1.field)('quillon_name') },
                            { key: 'bill', itself: true },
                        ],
                    }
                    : {
                        from: { kind: 'source', sourceId: index_js_1.OPEN_DOCUMENTS_SOURCE },
                        columns: [
                            { key: 'who', of: index_js_1.OPEN_DOCUMENT.partyName },
                            { key: 'bill', of: index_js_1.OPEN_DOCUMENT.title },
                        ],
                    }),
                most: 500,
            },
        ],
        gives: {
            kind: 'rows',
            port: 'found',
            row: 'One open document',
            sameBy: ['bill'],
            columns: [
                { key: 'who', value: { kind: 'text' } },
                { key: 'bill', value: { kind: 'text' } },
            ],
        },
    },
});
exports.whoOwes = whoOwes;
exports.WHO_OWES_SOURCE = (0, index_js_1.companyQuerySourceId)(exports.WHO_OWES);
const UPDATE = (0, workflow_flow_world_js_1.operation)('quillon_update');
const DAY = { [(0, workflow_flow_world_js_1.field)('quillon_promised')]: '2027-01-04' };
exports.CALLS = 'Tidewater owes for two months; call them on that day.';
/** A new quillon: a day to call is proposed on it, by what these rows say; or by
 * a sum of ours, where `sums` says what it is asked. */
const callThem = (workflowId, source, sums) => {
    const quillon = (0, node_crypto_1.randomUUID)();
    const input = sums ?? {};
    return {
        workflowId,
        trigger: {
            kind: 'recordCreated',
            triggerVersion: 'v1',
            recordTypeId: (0, workflow_flow_world_js_1.entity)('quillon'),
        },
        grants: {
            operations: [],
            queries: sums ? [source] : [],
            proposes: [UPDATE],
            ...(!sums && { reads: [source] }),
        },
        body: `
  const open = sdk.query(${JSON.stringify(source)}, ${JSON.stringify(input)});
  if (open.outcome !== 'exact') return;
  const ticket = sdk.propose(${JSON.stringify(UPDATE)}, { recordId: event.recordId, patch: ${JSON.stringify(DAY)} }, ${JSON.stringify(exports.CALLS)});
  sdk.waitFor([{ day: '2027-02-01' }]);
  sdk.withdraw(ticket);
`,
        fixtures: [
            {
                event: {
                    type: 'recordCreated',
                    eventId: (0, node_crypto_1.randomUUID)(),
                    recordTypeId: (0, workflow_flow_world_js_1.entity)('quillon'),
                    recordId: quillon,
                    legalEntityId: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
                },
                effects: [
                    {
                        call: { kind: 'query', id: source, input },
                        result: {
                            outcome: 'exact',
                            ...(sums ? { value: '0' } : { records: [] }),
                        },
                    },
                    {
                        call: {
                            kind: 'propose',
                            act: UPDATE,
                            input: { recordId: quillon, patch: DAY },
                            says: exports.CALLS,
                        },
                        result: 1,
                    },
                    {
                        call: { kind: 'waitFor', branches: [{ day: '2027-02-01' }] },
                        result: { branch: 0, tickets: [] },
                    },
                    { call: { kind: 'withdraw', ticket: 1 }, result: 'withdrawn' },
                ],
            },
        ],
    };
};
exports.callThem = callThem;
