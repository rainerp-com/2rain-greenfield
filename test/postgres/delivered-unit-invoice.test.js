"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-550 (estimate 246 s)
/**
 * DELIVER-UNIT-1 beside money: a company that keeps its stock in the books. One
 * press hands a unit over, takes the parts at their cost and issues the
 * invoice. The unit's transfer writes no journal entry and no value; the parts
 * and the invoice write exactly what they write without it.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const finished_with_unit_fixture_js_1 = require("../helpers/finished-with-unit-fixture.js");
const inventory_valuation_fixture_js_1 = require("../helpers/inventory-valuation-fixture.js");
const step_posting_world_js_1 = require("../helpers/step-posting-world.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
(0, node_test_1.default)('a unit, its parts at cost and the invoice in one press', async (t) => {
    const s = await (0, step_posting_world_js_1.stepPostingWorld)('delivered-unit-invoice', (0, finished_with_unit_fixture_js_1.finishedWithUnitRelease)());
    await s.books();
    await s.costedStock();
    const { admin, world, review, confirm } = s;
    const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
    // That world's booking clock stands still in 2031; the hire here is of now.
    await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$');
    const supplier = (await admin.query(`SELECT record_id::text AS id FROM ${s.table(`${agent_world_js_1.NS}:entity.party`)} LIMIT 1`)).rows[0].id;
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
        item: u.item,
        location: from,
        customer: supplier,
        scope: s.company,
        invoke: world.invoke,
        create: (local, values, relations) => world.create(local, values, relations),
    }, { costs: ['10', '10'] });
    /** An order of one part billed at 20.00, on a visit with a booked unit. */
    const order = async (label) => {
        const v = await u.confirmedVisit(await u.unitOf(from, out));
        const id = await s.create('work_order', { name: label, currency: 'CAD', po_number: 'PO-1' }, { client: s.client, take_from: s.van, visit: v.visit });
        await s.create('work_order_lines', {
            line_number: '1',
            part: `${label} 1`,
            qty: '1',
            amount: '20',
            done_on: '2026-01-05',
            kind: `${agent_world_js_1.NS}:option.custom_work_order_lines_kind_parts`,
        }, { parent: id, item: s.item });
        return { id, v };
    };
    const journal = async () => (await admin.query(`SELECT x.entry_number::int AS n, x.reason_code AS reason,
                array_agg(a.account_code || ' ' || l.side || ' ' || l.amount ORDER BY a.account_code, l.side) AS lines
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a ON a.account_id=l.account_id
          GROUP BY x.entry_number, x.reason_code ORDER BY x.entry_number`)).rows;
    const places = async () => [await u.onHand(from), await u.onHand(out)];
    const finish = (id) => review('work_order', 'finish', id);
    await t.test('two entries, and none for the unit', async () => {
        const { id, v } = await order('M1');
        const [before, held] = [await journal(), await places()];
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
        strict_1.default.deepEqual(await journal(), before, 'the review posted');
        strict_1.default.deepEqual(await places(), held, 'the review moved the unit');
        const done = await confirm('work_order', 'finish', prepared);
        strict_1.default.equal(done.outcome, 'done', done.why);
        const added = (await journal()).slice(before.length);
        strict_1.default.deepEqual(added.map(({ reason, lines }) => [reason, lines]), [
            ['stock.shipment', ['1200 C 1000', '5000 D 1000']],
            ['openItem.issue', ['1100 D 2100', '2100 C 100', '4000 C 2000']],
        ]);
        strict_1.default.deepEqual(await places(), [held[0] - 1, held[1] + 1]);
        strict_1.default.equal((await u.booked(v.bookingId)).state, 'inUse');
        strict_1.default.deepEqual((await admin.query(`SELECT o.disposition,o.entry_id FROM platform.stock_accounting_outcomes o
             JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
            WHERE g.reviewed#>>'{custody,bookingId}'=$1`, [v.bookingId])).rows, [{ disposition: 'neutralTransfer', entry_id: null }]);
    });
    await t.test('a unit that left meanwhile keeps the parts and the invoice back', async () => {
        const { id, v } = await order('M2');
        const prepared = await finish(id);
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
        await v.handOver();
        const before = await journal();
        const refused = await confirm('work_order', 'finish', prepared);
        strict_1.default.notEqual(refused.outcome, 'done');
        strict_1.default.deepEqual(await journal(), before, 'something was posted');
        strict_1.default.deepEqual((await s.left('M2', id)).invoices, []);
        strict_1.default.equal(await s.stateOf('work_order', id), 'open');
    });
});
