"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-630 (estimate 380 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL: the price with its every place, beside the
 * one a line shows, is told by no door to a role from which the price is
 * hidden, whenever it was hidden (split from `line-prices-roles`, BATCH-277).
 *
 * Orders and buying are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const line_prices_world_js_1 = require("../helpers/line-prices-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const shown_prices_world_js_1 = require("../helpers/shown-prices-world.js");
(0, node_test_1.default)('an exact price is told by no door to whom the price is hidden from', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('line-prices-exact', line_prices_fixture_js_1.PRICE_SETUP, async (w) => {
    const p = (0, line_prices_world_js_1.pricesWorld)(w);
    const washer = await p.item('Washer');
    const customer = await w.party('Plain');
    await p.priceList('W', {
        of: washer,
        prices: [['1', '0.125']],
        customers: [customer],
    });
    const EXACT = (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price_exact`);
    const amount = (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', { savedRecords: 'keep' });
    amount.value.expression.right.fieldId = EXACT;
    await w.ship([
        {
            name: 'Prices with every place',
            draft: () => (0, line_prices_fixture_js_1.changeSet)([{ ...line_prices_fixture_js_1.orderPrice, places: 'all' }, amount]),
        },
        {
            name: 'What was changed on an order',
            draft: () => ({
                kind: 'declareChangeHistory',
                entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
                show: true,
            }),
        },
    ]);
    await w.ship([
        {
            name: 'Technicians, who write no line',
            draft: (authored) => {
                const { kind, role } = (0, role_reads_fixture_js_1.technicianRole)(authored, [
                    'party',
                    'item',
                    'price_list',
                    'price_list_entry',
                    'price_list_assignment',
                ].map((one) => (0, role_reads_fixture_js_1.permission)(`${one}_read`)));
                return {
                    kind,
                    role: {
                        ...role,
                        applicationPermissions: role.applicationPermissions.filter((id) => !id.startsWith((0, role_reads_fixture_js_1.permission)(line_prices_fixture_js_1.LINES)) || id.endsWith('_read')),
                    },
                };
            },
        },
    ]);
    const { ship, technician } = await (0, shown_prices_world_js_1.technicianOf)(w);
    await technician();
    const order = await p.order(customer, '2026-07-02');
    const line = await p.line(order, washer, '1000');
    // The history then tells the amount of before.
    await w.edit(line_prices_fixture_js_1.LINES, line, { what: 'Looked at', quantity: '2000' });
    const as = (actor, body) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body);
    const ask = (actor, query, args) => as(actor, (view) => w.app.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `northstar.app:query.${line_prices_fixture_js_1.LINES}_${query}`,
        arguments: {
            [`northstar.app:parameter.${line_prices_fixture_js_1.LINES}_${query}_legal_entity_scope`]: agent_world_js_1.COMPANY,
            ...args,
        },
    }));
    const list = (actor, more = {}) => ask(actor, 'list', {
        includeArchived: false,
        list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 25,
            relationLabels: [],
            schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            ...more,
        },
    });
    const html = async (actor) => (await fetch(String(w.urlOf(line_prices_fixture_js_1.ORDERS, order)), {
        headers: { cookie: `northstar-demo-actor=${actor}` },
    })).text();
    const assistant = (actor) => new index_js_1.OperationsAgentSession({
        immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
        runtime: w.app.runtime,
        personHeaders: { cookie: `northstar-demo-actor=${actor}` },
        companyId: agent_world_js_1.COMPANY,
        businessCalendar: {
            timeZone: 'America/New_York',
            businessDayBoundary: '00:00',
        },
        autoApproveReversible: true,
        approve: async () => true,
    }).call('erp_query', {
        queryId: `northstar.app:query.${line_prices_fixture_js_1.LINES}_get`,
        arguments: { recordId: line },
    });
    const doors = {
        record: (actor) => ask(actor, 'get', { recordId: line }),
        // Search, reports and a download read this same list; lines have no
        // download of their own.
        list: (actor) => list(actor),
        page: html,
        history: (actor) => as(actor, (view) => w.app.runtime.recordChanges(view, agent_world_js_1.COMPANY, 
        // The page of the order tells those of its lines.
        { entityId: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS), recordId: order }, true)),
        assistant,
    };
    const FIGURES = /0?\.1250*\b|\b125\.0/u;
    const told = async (actor) => {
        const found = [];
        for (const [door, open] of Object.entries(doors))
            if (FIGURES.test(JSON.stringify(await open(actor))))
                found.push(door);
        return found;
    };
    const every = Object.keys(doors);
    await t.test('while the price is shown, every door tells it', async () => {
        strict_1.default.deepEqual(await told('manager'), every);
        strict_1.default.deepEqual(await told(shown_prices_world_js_1.BEN), every);
        strict_1.default.equal((await list(shown_prices_world_js_1.BEN, { search: '0.125' })).records.length, 1);
    });
    await t.test('hidden later, no door tells it', async () => {
        await ship('No prices for them', (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.LINES, (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price`)));
        strict_1.default.deepEqual(await told('manager'), every);
        strict_1.default.deepEqual(await told(shown_prices_world_js_1.BEN), []);
        // The doors are open: they read the line, without its price.
        strict_1.default.match(JSON.stringify(await list(shown_prices_world_js_1.BEN)), /Looked at/u);
        strict_1.default.equal((await list(shown_prices_world_js_1.BEN, { search: '0.125' })).records.length, 0);
        await strict_1.default.rejects(list(shown_prices_world_js_1.BEN, { sort: [{ fieldId: EXACT, direction: 'ascending' }] }));
    });
    await t.test('given back, both are told again', async () => {
        await ship('Prices for them again', (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.LINES));
        strict_1.default.deepEqual(await told(shown_prices_world_js_1.BEN), every);
    });
}));
