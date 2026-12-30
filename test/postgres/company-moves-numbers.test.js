"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-789 (estimate 110 s)
/**
 * INTERCO-STOCK-1: lots, serial numbers and companies that keep no stock in
 * their books. A number that went over is found once, in the company that has
 * it, with its history in both.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const company_move_world_js_1 = require("../helpers/company-move-world.js");
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
(0, node_test_1.default)('numbers go over with their history, and pieces without books', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const { pool, scope } = w;
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const m = await (0, company_move_world_js_1.companyMoves)(w, p);
    await m.company(company_move_world_js_1.RENTAL, 'Rental', true);
    await m.company(company_move_world_js_1.VAN, 'Van', false);
    await m.company(company_move_world_js_1.HUT, 'Hut', false);
    await m.pair(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL);
    const pump = await m.numbered('unit', [agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, company_move_world_js_1.VAN, company_move_world_js_1.HUT]);
    await m.receiveIn(agent_world_js_1.COMPANY, pump, [
        { quantity: '1', unitCost: '400', number: 'P-1' },
        { quantity: '1', unitCost: '600', number: 'P-2' },
    ]);
    /** [company, quantity] of every movement of a number, oldest first. */
    const history = async (item, number) => {
        const entity = w.f.storage.entities.find((e) => e.factStorage);
        const cols = entity.factStorage.fieldColumns;
        const tracked = entity.columns.find((c) => c.canonicalFieldId.endsWith(':field.inventory_movement_tracking_number')).physicalName;
        const { rows } = await pool.query(`SELECT legal_entity_id::text AS c,"${cols.quantityDelta}"::float8::text AS q FROM north_star_module."${entity.physicalTableName}"
              WHERE "${cols.itemId}"::text=$1 AND "${tracked}"=$2 ORDER BY "${cols.recordedAt}",2`, [item, number]);
        return rows.map((r) => [r.c, Number(r.q)]);
    };
    await t.test('a serial number is found once, where it went', async () => {
        await m.refused(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [{ item: pump, quantity: '1' }]), /is followed by lot or serial number\. Enter the number/u);
        await m.refused(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [
            { item: pump, quantity: '1', number: 'P-9' },
        ]), /DEFAULT does not have that much of Pump unit P-9/u);
        const { shown, moved } = await m.move(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [
            { item: pump, quantity: '1', number: 'p-1' },
        ]));
        strict_1.default.equal(shown.lines[0].number, 'P-1');
        strict_1.default.equal(await m.onHand(agent_world_js_1.COMPANY, pump), 1);
        strict_1.default.equal(await m.onHand(company_move_world_js_1.RENTAL, pump), 1);
        const went = await history(pump, 'P-1');
        strict_1.default.equal(went.length, 3);
        strict_1.default.deepEqual(went[0], [agent_world_js_1.COMPANY, 1]);
        strict_1.default.deepEqual(went.slice(1).sort((a, b) => Number(a[1]) - Number(b[1])), [
            [agent_world_js_1.COMPANY, -1],
            [company_move_world_js_1.RENTAL, 1],
        ]);
        await m.agrees(agent_world_js_1.COMPANY, 'after the pump');
        await m.agrees(company_move_world_js_1.RENTAL, 'after the pump');
        // It went on: by name, and nothing comes back.
        await m.move(m.goods(company_move_world_js_1.RENTAL, agent_world_js_1.COMPANY, [
            { item: pump, quantity: '1', number: 'P-1' },
        ]));
        await m.refused({ undoes: moved.moveId }, /P-1/u);
    });
    await t.test('a held number never leaves', async () => {
        const letGo = await m.hold(pump, '1', 'P-2');
        await m.refused(m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [
            { item: pump, quantity: '1', number: 'P-2' },
        ]), /P-2 .*is held for/u);
        await letGo();
    });
    const paint = await m.numbered('batch', []);
    await t.test('the expiry date of a lot goes with it', async () => {
        await (0, count_books_world_js_1.openStockDifferences)(pool, true, 'lotExpiry');
        await m.receiveIn(agent_world_js_1.COMPANY, paint, [
            { quantity: '10', unitCost: '2', number: 'L-1' },
        ]);
        const who = await w.runtime.entry.run(w.manager, async (view) => view.principalId);
        const dated = (company, until) => pool.query(`INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,principal_id,lot,expires_on)
               VALUES ($1,$2,$3,$4,$5,'L-1',$6)`, [scope.t, scope.e, company, paint, who, until]);
        for (const company of [agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL])
            await pool.query(`INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
               VALUES ($1,$2,$3,'lotExpiry',$4,true,$5)`, [scope.t, scope.e, company, paint, who]);
        await dated(agent_world_js_1.COMPANY, '2030-05-31');
        const four = m.goods(agent_world_js_1.COMPANY, company_move_world_js_1.RENTAL, [
            { item: paint, quantity: '4', number: 'L-1' },
        ]);
        await m.move(four);
        const { rows } = await pool.query("SELECT to_char(expires_on,'YYYY-MM-DD') AS d FROM platform.stock_lot_dates WHERE company_id=$1 AND item_id=$2", [company_move_world_js_1.RENTAL, paint]);
        strict_1.default.deepEqual(rows, [{ d: '2030-05-31' }]);
        await dated(company_move_world_js_1.RENTAL, '2031-01-31');
        await m.refused(four, /Pump batch L-1 has one expiry date in DEFAULT and another in RENTAL/u);
    });
    await t.test('neither keeps stock in its books: pieces move, no entry', async () => {
        const bolt = await p.newItem();
        await m.adjust(company_move_world_js_1.VAN, bolt, '10');
        const before = await m.everything();
        const { shown, moved } = await m.move(m.goods(company_move_world_js_1.VAN, company_move_world_js_1.HUT, [{ item: bolt, quantity: '3' }]));
        strict_1.default.deepEqual([shown.books, shown.entries, shown.total, shown.lines[0].cost], [false, null, null, null]);
        strict_1.default.match(shown.told.join(' '), /without a known cost/u);
        strict_1.default.equal(await m.onHand(company_move_world_js_1.VAN, bolt), 7);
        strict_1.default.equal(await m.onHand(company_move_world_js_1.HUT, bolt), 3);
        const after = await m.everything();
        strict_1.default.deepEqual([after.entries, after.outcomes, after.facts], [before.entries, before.outcomes, before.facts]);
        await m.refused(m.goods(company_move_world_js_1.VAN, company_move_world_js_1.HUT, [{ item: bolt, quantity: '8' }]), /VAN does not have that much of/u);
        await m.adjust(company_move_world_js_1.HUT, bolt, '-1');
        await m.refused({ undoes: moved.moveId }, /is no longer at .* in HUT: it has moved on since/u);
        await m.adjust(company_move_world_js_1.HUT, bolt, '1');
        await m.move({ undoes: moved.moveId });
        strict_1.default.equal(await m.onHand(company_move_world_js_1.VAN, bolt), 10);
        strict_1.default.equal(await m.onHand(company_move_world_js_1.HUT, bolt), 0);
    });
    await t.test('a serial number without books, there and back', async () => {
        await m.adjust(company_move_world_js_1.HUT, pump, '1', 'P-7');
        const { moved } = await m.move(m.goods(company_move_world_js_1.HUT, company_move_world_js_1.VAN, [{ item: pump, quantity: '1', number: 'P-7' }]));
        strict_1.default.equal(await m.onHand(company_move_world_js_1.HUT, pump), 0);
        strict_1.default.equal(await m.onHand(company_move_world_js_1.VAN, pump), 1);
        await m.move({ undoes: moved.moveId });
        strict_1.default.equal(await m.onHand(company_move_world_js_1.HUT, pump), 1);
        strict_1.default.equal((await history(pump, 'P-7')).length, 5);
    });
}, true, 'purchases'));
