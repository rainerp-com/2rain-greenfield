"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-792 (estimate 90 s)
/**
 * INTERCO-STOCK-1: a piece that is booked never leaves for another company, and
 * a person reads that before the yes. Free again, it goes.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const company_move_world_js_1 = require("../helpers/company-move-world.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
(0, node_test_1.default)('a booked piece never leaves for another company', { timeout: 600_000 }, async () => (0, agent_world_js_1.withAgentWorlds)('company-moves-booked', async (worlds) => {
    const world = await worlds.fresh('company-moves-booked', (0, unit_stock_fixture_js_1.costedUnitStock)().release);
    const pool = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, pool);
        const [scope] = (await pool.query('SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1')).rows;
        const s = await u.stockedUnit();
        const manager = {
            headers: { cookie: 'northstar-demo-actor=manager' },
        };
        const m = await (0, company_move_world_js_1.companyMoves)({
            world,
            runtime: world.runtime,
            manager,
            ns: agent_world_js_1.NS + ':',
            pool,
            scope: scope,
            location: s.from,
            f: { storage: u.storage },
        }, { scoped: () => strict_1.default.fail('no books here'), supplier: '' });
        await m.company(company_move_world_js_1.VAN, 'Van', false);
        const one = m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.VAN, [{ item: u.item, quantity: '1' }]);
        const free = m.said(await m.preview(one));
        const visit = await u.confirmedVisit(s.unit);
        await m.refused(one, /is booked.*Nothing was moved/u);
        // Booked between the review and the yes: the commit asks again.
        const before = await m.everything();
        const late = await m.confirm(one, free);
        strict_1.default.equal(late.kind, 'refused');
        strict_1.default.match(late.sentence, /is booked/u);
        strict_1.default.deepEqual(await m.everything(), before);
        strict_1.default.deepEqual(await u.sides(s), [1, 0]);
        await visit.press('cancel', {
            bookingId: visit.bookingId,
            bookingRevision: visit.revision,
            reason: null,
        });
        await m.move(one);
        strict_1.default.deepEqual(await u.sides(s), [0, 0]);
        strict_1.default.equal(await m.onHand(company_move_world_js_1.VAN, u.item), 1);
    }
    finally {
        await pool.end();
        await world.close();
    }
}));
