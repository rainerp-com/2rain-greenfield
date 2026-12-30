"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILLED-CHARGE-1: which values of a collected record an invoice line is made
 * from, and that a type nobody collects is not even looked up.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const docgen_invoiced_guard_js_1 = require("../../packages/postgres-provider/src/docgen-invoiced-guard.js");
const record_state_move_js_1 = require("../../packages/postgres-provider/src/record-state-move.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const field = (name) => `northstar.app:field.${name}`;
const link = (name) => `northstar.app:relation.${name}`;
const entityId = 'northstar.app:entity.trip';
const source = {
    entityId,
    counterpartyRelationId: link('client'),
    currency: { fieldId: field('currency') },
    billableStateIds: ['northstar.app:state.done'],
    earnedFieldId: field('done_on'),
    quantity: {
        kind: 'duration',
        startFieldId: field('out'),
        endFieldId: field('back'),
    },
    price: { kind: 'field', fieldId: field('rate') },
};
(0, node_test_1.default)('a collected line is made from the customer, currency, day, quantity, price, tax code and copied texts of its record', () => {
    strict_1.default.deepEqual([
        ...(0, document_generation_js_1.collectedFromIds)({
            ...source,
            taxCode: { fieldId: field('tax') },
            copy: [{ from: field('name'), to: field('line_item') }],
            words: {
                toFieldId: field('line_words'),
                ownFieldId: field('text'),
                link: { relationId: link('part'), nameFieldId: field('part_name') },
            },
        }),
    ].sort(), [
        ...[
            'back',
            'currency',
            'done_on',
            'name',
            'out',
            'rate',
            'tax',
            'text',
        ].map(field),
        ...['client', 'part'].map(link),
    ].sort());
});
(0, node_test_1.default)('a calculated price also holds what its formula reads and its rate is looked up by, never a value of another record', () => {
    const ids = (0, document_generation_js_1.collectedFromIds)({
        ...source,
        quantity: { kind: 'field', fieldId: field('miles') },
        price: {
            kind: 'calculated',
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: field('per_mile') },
                right: {
                    kind: 'arithmetic',
                    operator: 'add',
                    left: { kind: 'field', fieldId: field('factor') },
                    right: {
                        kind: 'path',
                        relationIds: [link('client')],
                        fieldId: field('discount'),
                    },
                },
            },
            lookups: [
                {
                    tableEntityId: 'northstar.app:entity.rates',
                    valueFieldId: field('per_mile'),
                    band: { fromFieldId: field('from'), measureFieldId: field('weight') },
                    match: [{ tableKey: field('table_zone'), recordKey: field('zone') }],
                },
            ],
        },
    });
    strict_1.default.deepEqual([...ids].sort(), [
        ...['currency', 'done_on', 'factor', 'miles', 'weight', 'zone'].map(field),
        link('client'),
    ].sort());
});
const collects = {
    documentGenerations: [
        {
            schemaVersion: 'v6',
            operationId: 'northstar.app:operation.collect',
            label: 'Collect',
            sourceEntityId: 'northstar.app:entity.invoice',
            target: {
                kind: 'collect',
                periodFromFieldId: field('from'),
                periodToFieldId: field('to'),
                sources: [source],
            },
        },
    ],
};
const refuse = (code, message) => Object.assign(new Error(message), {
    name: 'ModuleRuntimeInterpreterError',
    code,
});
const catalog = {
    kind: 'operationCatalogPayload',
    operations: [],
    schemaVersion: semantic_operation_gateway_js_1.OPERATION_CATALOG_PAYLOAD_VERSION,
};
const issuedLine = () => ({
    query: (text) => Promise.resolve({
        // MONEY-ASKS-1: its invoice stands, so no void left it unbilled.
        rows: text.includes('open_item_lines_let_go')
            ? []
            : [{ line_id: '00000000-0000-4000-8000-000000000003', issued: true }],
    }),
});
const archive = (client, surface) => (0, docgen_invoiced_guard_js_1.requireCollectedUnchanged)(client, { entities: [], relations: [] }, {
    surface,
    operation: catalog,
    query: { queries: [] },
}, {
    effectKind: 'archiveRecordEffect',
    entityId,
    recordId: '00000000-0000-4000-8000-000000000001',
    company: () => Promise.resolve('00000000-0000-4000-8000-000000000002'),
    columns: () => ({}),
    relations: {},
    linkSet: undefined,
    stage: undefined,
    label: () => undefined,
    mayOpen: () => Promise.resolve(false),
}, refuse);
(0, node_test_1.default)('a company that collects nothing sees no difference: nothing is read for its writes', async () => {
    const asked = [];
    const client = {
        query: (text) => {
            asked.push(text);
            return Promise.resolve({ rows: [] });
        },
    };
    await archive(client, {});
    strict_1.default.deepEqual(asked, []);
});
(0, node_test_1.default)('a person who may not open invoices is told what to do, without the number, on the page too', async () => {
    const client = issuedLine();
    const said = 'This record cannot be archived: it is on an issued invoice. Ask someone who may open invoices to void it first, or to credit it and leave the record as it is.';
    await strict_1.default.rejects(archive(client, collects), (error) => {
        strict_1.default.equal(error.message, said);
        strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(error), said);
        return true;
    });
});
(0, node_test_1.default)('an engine that moves a stage by itself is refused by the single state writer check, and may move to another billed stage', async () => {
    const move = (toStateId, fromStateId = 'northstar.app:state.done') => (0, record_state_move_js_1.assertRecordStateMove)(issuedLine(), {
        release: { releaseId: 'release' },
        projections: {
            operation: { payload: catalog },
            surface: { payload: collects },
            query: { payload: { queries: [] } },
        },
    }, {
        operationId: 'northstar.app:operation.reverse',
        effect: { kind: 'registeredCapabilityEffect' },
    }, {
        entityId,
        stateFieldId: field('state'),
        fromStateId,
        toStateId,
        recordId: '00000000-0000-4000-8000-000000000001',
        legalEntityId: '00000000-0000-4000-8000-000000000002',
    });
    await move('northstar.app:state.done');
    await move('northstar.app:state.stored', 'northstar.app:state.filed');
    await strict_1.default.rejects(move('northstar.app:state.reversed'), (error) => {
        strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(error), 'This record cannot leave the stage it was billed in: it is on an issued invoice. Ask someone who may open invoices to void it first, or to credit it and leave the record as it is.');
        return true;
    });
});
