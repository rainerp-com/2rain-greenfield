"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dayForEach = exports.dearLevies = exports.heavyQuillons = void 0;
/**
 * CODE-FLOW-1: a workflow that reads a company's own query. The quillons that
 * weigh more than ten are heavy; whoever makes a zibbet sets a day for each.
 */
const node_crypto_1 = require("node:crypto");
const company_query_js_1 = require("../../packages/canonical-model/src/company-query.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_query_fixture_js_1 = require("./company-query-fixture.js");
const workflow_flow_levy_js_1 = require("./workflow-flow-levy.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
const UPDATE = (0, workflow_flow_world_js_1.operation)('quillon_update');
const DAY = { [(0, workflow_flow_world_js_1.field)('quillon_promised')]: '2027-01-04' };
/** Every record of a type whose number is over ten. */
const over = (id, label, type, of) => (0, company_query_fixture_js_1.compiledQuery)({
    logicBlockId: id,
    label,
    description: 'What is over ten.',
    inputs: [
        {
            key: 'all',
            label: 'All',
            type: 'rows',
            columns: [
                { key: 'id', label: 'Which', type: 'text' },
                { key: 'much', label: 'How much', type: 'integer', optional: true },
            ],
        },
    ],
    outputs: [
        {
            key: 'found',
            label: 'Found',
            type: 'rows',
            columns: [{ key: 'which', label: 'Which', type: 'text' }],
        },
    ],
    body: 'return { found: input.all.filter(({ much }) => much !== null && much > 1000).map(({ id }) => ({ which: id })) };',
    examples: [
        {
            label: 'One of two',
            input: {
                all: [
                    { id: 'a', much: 1250 },
                    { id: 'b', much: null },
                ],
            },
            output: { found: [{ which: 'a' }] },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'all',
                from: { kind: 'records', queryId: (0, workflow_flow_world_js_1.query)(`${type}_list`) },
                columns: [
                    { key: 'id', itself: true },
                    { key: 'much', of: (0, workflow_flow_world_js_1.field)(of), decimals: 2 },
                ],
                most: 200,
            },
        ],
        gives: {
            kind: 'rows',
            port: 'found',
            row: `One ${type}`,
            columns: [
                { key: 'which', value: { kind: 'record', typeId: (0, workflow_flow_world_js_1.entity)(type) } },
            ],
            standsFor: 'which',
        },
    },
});
const heavyQuillons = () => over('heavy-quillons', 'Heavy quillons', 'quillon', 'quillon_weight');
exports.heavyQuillons = heavyQuillons;
/** Over a type that neither the robot nor its approver may read. */
const dearLevies = () => over('dear-levies', 'Dear levies', 'levy', 'levy_price');
exports.dearLevies = dearLevies;
/** A new zibbet: a day is proposed for each quillon the query gives. */
const dayForEach = (queryId, workflowId) => {
    const source = (0, company_query_js_1.companyQuerySourceId)(queryId);
    const which = (0, company_query_js_1.companyQueryColumnId)(queryId, 'which');
    const says = 'It is heavy, and nobody set a day.';
    const quillon = (0, node_crypto_1.randomUUID)();
    return {
        workflowId,
        trigger: {
            kind: 'recordCreated',
            triggerVersion: 'v1',
            recordTypeId: (0, workflow_flow_world_js_1.entity)('zibbet'),
        },
        grants: {
            operations: [],
            queries: [],
            proposes: [UPDATE],
            reads: [source],
        },
        body: `
  const heavy = sdk.query(${(0, workflow_flow_levy_js_1.J)(source)}, {});
  if (heavy.outcome !== 'exact') return;
  const asked = heavy.records.map(({ values }) =>
    sdk.propose(${(0, workflow_flow_levy_js_1.J)(UPDATE)}, { recordId: String(values[${(0, workflow_flow_levy_js_1.J)(which)}]).split(' ')[1]!, patch: ${(0, workflow_flow_levy_js_1.J)(DAY)} }, ${(0, workflow_flow_levy_js_1.J)(says)}));
  if (!asked.length) return;
  sdk.waitFor([{ day: '2027-02-01' }]);
  for (const ticket of asked) sdk.withdraw(ticket);
`,
        fixtures: [
            {
                event: {
                    type: 'recordCreated',
                    eventId: (0, node_crypto_1.randomUUID)(),
                    recordTypeId: (0, workflow_flow_world_js_1.entity)('zibbet'),
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                },
                effects: [
                    {
                        call: { kind: 'query', id: source, input: {} },
                        result: {
                            outcome: 'exact',
                            records: [
                                {
                                    recordId: quillon,
                                    values: { [which]: `${(0, workflow_flow_world_js_1.entity)('quillon')} ${quillon}` },
                                },
                            ],
                        },
                    },
                    {
                        call: {
                            kind: 'propose',
                            act: UPDATE,
                            input: { recordId: quillon, patch: DAY },
                            says,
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
exports.dayForEach = dayForEach;
