"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-726 (estimate 370 s)
/**
 * BATCH-277: LINK-START-1 beside PRICE-LIST-ANY-1. The words a price list
 * leaves on a line, "The price is 0.125, more decimal places than this field
 * keeps", tell the price itself. A role without cost and price reads none of
 * them: not on the record, in a list, by a search or in the answer of its own
 * save. Orders and buying are a test case only.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const line_prices_world_js_1 = require("../helpers/line-prices-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const shown_prices_world_js_1 = require("../helpers/shown-prices-world.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
/** Bought besides, where a price had to be filled in until it started so. */
const MORE = `${line_prices_fixture_js_1.BUYS}_extras`;
const EXTRAS = [
    {
        kind: 'addLineTable',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.BUYS),
        label: 'Extras',
        fields: [
            { label: 'What', type: 'text' },
            { label: 'Quantity', type: 'decimal', scale: 2 },
            {
                label: 'Price',
                type: 'money',
                currency: { kind: 'stored', fieldId: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.BUYS}_currency`) },
                required: true,
            },
        ],
    },
    {
        kind: 'addLink',
        entity: (0, line_prices_fixture_js_1.entity)(MORE),
        target: (0, line_prices_fixture_js_1.entity)('item'),
        label: 'Item',
        required: false,
    },
];
const extraPrice = {
    ...line_prices_fixture_js_1.buyPrice,
    entity: (0, line_prices_fixture_js_1.entity)(MORE),
    fieldId: (0, line_prices_fixture_js_1.field)(`${MORE}_price`),
    from: `supplierPrices ${(0, line_prices_fixture_js_1.relation)(`${MORE}_item`)}`,
    quantityField: (0, line_prices_fixture_js_1.field)(`${MORE}_quantity`),
};
const TOLD = /0\.125|0\.13|0\.12|decimal places|\bW\b|X-77/u;
(0, node_test_1.default)('a price in the words of a line reaches nobody who may not see it', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-277-price-words', line_prices_fixture_js_1.PRICE_SETUP, async (w) => {
    const p = (0, line_prices_world_js_1.pricesWorld)(w);
    await w.ship([
        { name: 'Extras', draft: () => (0, line_prices_fixture_js_1.changeSet)(EXTRAS) },
        {
            name: 'Lines start from a price',
            draft: () => (0, line_prices_fixture_js_1.changeSet)([line_prices_fixture_js_1.buyPrice, extraPrice]),
        },
    ]);
    await w.ship([
        {
            name: 'Technicians',
            draft: (authored) => {
                const { kind, role } = (0, role_reads_fixture_js_1.technicianRole)(authored, [
                    (0, role_reads_fixture_js_1.permission)('party_read'),
                    (0, role_reads_fixture_js_1.permission)('item_read'),
                ]);
                return {
                    kind,
                    role: {
                        ...role,
                        // Who may write a supplier's price has to see it.
                        applicationPermissions: role.applicationPermissions.filter((id) => !id.startsWith((0, role_reads_fixture_js_1.permission)(line_prices_fixture_js_1.SUPPLIER_PRICES)) ||
                            id.endsWith('_read')),
                    },
                };
            },
        },
    ]);
    const { ship, read } = await (0, shown_prices_world_js_1.technicianOf)(w);
    await ship('Technicians do not see what suppliers ask', (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.SUPPLIER_PRICES, (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.SUPPLIER_PRICES}_price`)));
    const ben = (body) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${shown_prices_world_js_1.BEN}` } }, body);
    const save = (operation, input) => ben((view) => {
        const { operationGateway, operationMediation } = w.app.runtime;
        return operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${proof_world_js_1.N}operation.${operation}`,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: null,
        }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
    });
    const edit = async (type, recordId, values) => save(`${type}_update`, {
        recordId,
        expectedRevision: await w.revision(type, recordId),
        patch: Object.fromEntries(Object.entries((0, starting_values_world_js_1.typed)(values)).map(([key, value]) => [
            (0, line_prices_fixture_js_1.field)(`${type}_${key}`),
            value,
        ])),
    });
    const washer = await p.item('Washer');
    const supplier = await w.party('Fine');
    await p.supplierPrice(washer, supplier, '1', '0.125', {
        supplier_item_number: 'X-77',
    });
    const buy = await p.order(supplier, '2026-07-02', 'CAD', line_prices_fixture_js_1.BUYS);
    const line = await p.line(buy, washer, '1000', {}, line_prices_fixture_js_1.BUY_LINES);
    const words = async () => (await p.shown(line, line_prices_fixture_js_1.BUY_LINES))[2];
    const FROM = (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.BUY_LINES}_price_comes_from`);
    await t.test('the owner reads the price in the words', async () => {
        strict_1.default.match(String(await words()), /^The price is 0\.125, more decimal places than this field keeps/u);
    });
    await t.test('their own save answers without them', async () => {
        const { readBack } = await edit(line_prices_fixture_js_1.BUY_LINES, line, { what: 'Called' });
        strict_1.default.equal(readBack.values[(0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.BUY_LINES}_what`)], 'Called');
        strict_1.default.doesNotMatch(JSON.stringify(readBack), TOLD);
        strict_1.default.ok(readBack.withheldFieldIds.includes(FROM));
        strict_1.default.match(String(await words()), /0\.125/u, 'they still stand');
    });
    await t.test('nor when the price is asked again', async () => {
        const said = await (0, billing_drafts_world_js_1.outcome)(edit(line_prices_fixture_js_1.BUY_LINES, line, { quantity: '2000' }).then((done) => {
            strict_1.default.doesNotMatch(JSON.stringify(done.readBack), TOLD);
            return done;
        }));
        strict_1.default.doesNotMatch(said, TOLD);
    });
    await t.test('nor on the record, in a list or by a search', async () => {
        strict_1.default.doesNotMatch(JSON.stringify((await read(line_prices_fixture_js_1.BUY_LINES, line)).values), TOLD);
        const listed = (search) => ben((view) => w.app.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${proof_world_js_1.N}query.${line_prices_fixture_js_1.BUY_LINES}_list`,
            arguments: {
                [`${proof_world_js_1.N}parameter.${line_prices_fixture_js_1.BUY_LINES}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                includeArchived: false,
                list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 25,
                    relationLabels: [],
                    schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                    search,
                    sort: [],
                },
            },
        }));
        const all = await listed('');
        strict_1.default.equal(all.records.length, 1);
        strict_1.default.doesNotMatch(JSON.stringify(all.records), TOLD);
        strict_1.default.equal((await listed('0.125')).records.length, 0);
    });
    await t.test('nor on a line they make themselves', async () => {
        const input = (recordId) => ({
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: Object.fromEntries(Object.entries((0, starting_values_world_js_1.typed)({ line_number: '1', quantity: '10' })).map(([key, value]) => [(0, line_prices_fixture_js_1.field)(`${MORE}_${key}`), value])),
            relations: {
                [(0, line_prices_fixture_js_1.relation)(`${MORE}_parent`)]: buy,
                [(0, line_prices_fixture_js_1.relation)(`${MORE}_item`)]: washer,
            },
        });
        // With the rule the price may stay empty, and the line says why.
        strict_1.default.equal(await w.tried(`${MORE}_create`, input((0, node_crypto_1.randomUUID)())), 'succeeded');
        const { readBack } = await save(`${MORE}_create`, input((0, node_crypto_1.randomUUID)()));
        strict_1.default.equal(readBack.values[(0, line_prices_fixture_js_1.field)(`${MORE}_line_number`)], '1');
        strict_1.default.doesNotMatch(JSON.stringify(readBack), TOLD);
    });
}));
