"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-604 (estimate 150 s)
/**
 * SHOP-RESULT-2: a cost that arrives later leaves the shop of its bill and goes
 * where the goods are: into stock, and for goods already gone to the shop that
 * took them. A copied mark is never asked again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const goods_marks_world_js_1 = require("../helpers/goods-marks-world.js");
(0, node_test_1.default)('a later cost follows the goods, whoever adds it', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('goods-marks-later-cost', async ({ connection, pool }) => {
        const w = await (0, goods_marks_world_js_1.goodsMarksWorld)('goods-marks-later-cost', connection, pool);
        try {
            const { North, South } = w.names;
            const north = await w.shelfOf('NORTH', North);
            const south = await w.shelfOf('SOUTH', South);
            const freight = async (to, amount) => {
                const id = await w.drafted('custom_outside_bill', { item: 'Freight' }, {}, amount);
                if (to !== null)
                    await w.belongs('custom_outside_bill', id, to);
                await w.posted('northstar.app:operation.custom_outside_bill_action_issue', id);
                return id;
            };
            await t.test('Ben, who may not see shops, adds the 100.00 of North to the goods', async () => {
                const pump = await w.item('PUMP');
                const truck = await w.shelfAt(north, [[pump, '10', '20']]);
                const bill = await freight(North, '100');
                strict_1.default.deepEqual(await w.byShop(), { North: 10000 }, 'a later cost stands on the wrong shop');
                await w.withoutShopRead(() => w.addToStock(bill, '100', truck));
                strict_1.default.deepEqual(await w.byShop(), {}, 'a later cost stands on the wrong shop');
                strict_1.default.deepEqual(await w.held(pump), ['10', '300.00']);
                await w.withoutShopRead(() => w.offStock(bill));
                strict_1.default.deepEqual(await w.byShop(), { North: 10000 }, 'a later cost stands on the wrong shop');
                // North is merged away and archived: the way in stays open.
                await w.setArchived(North, true);
                await w.addToStock(bill, '100', truck);
                strict_1.default.deepEqual(await w.byShop(), {}, 'a later cost stands on the wrong shop');
                await w.offStock(bill);
                await w.setArchived(North, false);
                await w.addToStock(bill, '100', truck);
                strict_1.default.deepEqual(await w.byShop(), {}, 'a later cost stands on the wrong shop');
            });
            await t.test('goods already gone: each shop that took them, to the cent', async () => {
                const hose = await w.item('HOSE');
                const truck = await w.shelfAt(north, [[hose, '4', '10']]);
                const a = await w.jobFor('Job a', null, [[hose, '1']]);
                const b = await w.jobFor('Job b', South, [[hose, '1']]);
                await w.takeFrom(a, [north]);
                await w.takeFrom(b, [north]);
                strict_1.default.deepEqual(await w.byShop(), { North: 1000, South: 1000 }, 'a later cost stands on the wrong shop');
                // The shelf goes to South afterwards: what left it stays North's.
                await w.belongs('location', north, South);
                const bill = await freight(null, '100.01');
                await w.withoutShopRead(() => w.addToStock(bill, '100.01', truck));
                strict_1.default.deepEqual(await w.byShop(), { North: 3500, South: 3500 }, 'a later cost stands on the wrong shop');
                strict_1.default.deepEqual(await w.jobByShop(a), { North: 3500 }, 'a later cost stands on the wrong shop');
                strict_1.default.deepEqual(await w.jobByShop(b), { South: 3500 }, 'a later cost stands on the wrong shop');
                strict_1.default.deepEqual(await w.held(hose), ['2', '70.01']);
                // Back: the goods with their share of the freight that is theirs.
                await w.offStock(bill);
                strict_1.default.deepEqual(await w.byShop(), {
                    North: 1000,
                    South: 1000,
                    '-': 10001,
                }, 'a later cost stands on the wrong shop');
                await w.belongs('location', north, North);
            });
            await t.test('one job of two shops: two lines, one sum', async () => {
                const bolt = await w.item('BOLT');
                const truck = await w.shelfAt(north, [[bolt, '2', '10']]);
                const more = await w.shelfAt(south, [[bolt, '2', '10']]);
                strict_1.default.ok(more);
                const job = await w.jobFor('Job c', null, [
                    [bolt, '1'],
                    [bolt, '1'],
                ]);
                const before = await w.byShop();
                await w.takeFrom(job, [north, south]);
                const bill = await freight(null, '40');
                await w.addToStock(bill, '40', truck);
                strict_1.default.deepEqual(await w.jobByShop(job), {
                    North: 2000,
                    South: 2000,
                }, 'a later cost stands on the wrong shop');
                const after = await w.byShop();
                strict_1.default.equal(after.North - before.North, 2000);
                strict_1.default.equal(after.South - before.South, 2000);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
