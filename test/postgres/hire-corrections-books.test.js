"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-372 (estimate 320 s)
/**
 * HIRE-CORRECT-1 where a company keeps its stock in the books: a hand-over put
 * right or taken back moves the unit between its two places and no value.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
const unit_exchange_world_js_1 = require("../helpers/unit-exchange-world.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const kept = (0, unit_exchange_world_js_1.exchangeWorld)('hire-corrections-books', {
    books: true,
    corrections: true,
});
const moment = (value, seconds) => new Date(Date.parse(value) + seconds * 1000).toISOString();
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
(0, node_test_1.default)('where stock is kept in the books, a correction moves the unit and no value: no journal line, and the next issue costs what it did', async () => {
    const { u, admin, world, made } = kept;
    const { rows } = await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`);
    const work = (0, unit_stock_costs_js_1.costedStockWork)({
        world,
        admin,
        supplier: rows[0].id,
        ...made,
    });
    const [yard, out] = [await u.location('Yard'), await u.location('Out')];
    const item = await work.newItem();
    await work.receive(item, yard);
    const books = async () => (await admin.query(`SELECT (SELECT coalesce(sum(minor_delta),0)::text FROM platform.inventory_cost_components WHERE company_id=$1) AS facts,
                (SELECT count(*)::text FROM platform.ledger_lines WHERE company_id=$1) AS lines`, [agent_world_js_1.COMPANY])).rows[0];
    const received = await books();
    const at = async () => [
        await u.onHand(yard, item),
        await u.onHand(out, item),
    ];
    const { last, correct } = (0, hire_correct_world_js_1.corrector)(world, 'custom_visit', 'rental');
    const v = await u.confirmedVisit(await u.unitOf(yard, out, item));
    await wait(3000);
    const handed = await v.handOver();
    strict_1.default.deepEqual(await at(), [19, 1]);
    await correct(v.visit, {
        start: moment((await last(v.visit)).handedOver, -1),
    });
    strict_1.default.deepEqual(await at(), [19, 1]);
    await correct(v.visit, { takeBack: true });
    strict_1.default.deepEqual(await at(), [20, 0]);
    strict_1.default.deepEqual(await books(), received, 'a correction changed the books');
    const { rows: outcomes } = await admin.query(`SELECT DISTINCT o.disposition,o.entry_id FROM platform.stock_accounting_outcomes o
       JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE g.reviewed#>>'{custody,bookingId}'=$1`, [handed.bookingId]);
    strict_1.default.deepEqual(outcomes, [
        { disposition: 'neutralTransfer', entry_id: null },
    ]);
    strict_1.default.equal((await work.takeOut(item, yard, '19')).cost, 'issue -19 complete CAD -19000');
});
