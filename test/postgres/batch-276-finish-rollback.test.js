"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-660 (estimate 200 s)
/**
 * BATCH-276, MADE-UNIT-1 beside COST-HOME-1: parts came in by two types of
 * arrival, a unit was made of them, and the later type is taken out by a
 * rollback. The undo of the finish takes the goods, their value and the record
 * of the unit out together, to the cent, or none of them. By hand: 40
 * parts at 80.00 and 40 at 40.00 are 60.00 each, and a cart takes one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const stock_finish_js_1 = require("../../packages/canonical-model/src/stock-finish.js");
const cost_home_designs_js_1 = require("../helpers/cost-home-designs.js");
const cost_home_world_js_1 = require("../helpers/cost-home-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const STOCK_FINISH_GONE = `INVENTORY_STOCK_ACCOUNTING_REFUSED: ${(0, stock_finish_js_1.stockFinishSentence)('stockFinish.sourceGone')}`;
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('with a type of arrival rolled back, the undo of a finish takes record and goods together or neither', { timeout: 900_000 }, async (t) => {
    const authored = (0, cost_home_designs_js_1.withPurchases)((0, made_unit_world_js_1.unitsDesign)());
    await (0, postgres_js_1.withEphemeralPostgres)('batch-276-finish-rollback', async ({ connection, pool }) => {
        const service = await (0, part_for_record_world_js_1.partForRecordService)(authored, (0, cost_home_designs_js_1.deliveriesChange)(authored), 'batch-276-finish-rollback', connection, pool);
        try {
            const w = await (0, made_unit_world_js_1.unitsSteps)(await (0, finish_world_js_1.finishSteps)(service, pool), pool);
            await w.books.enable(`${part_for_record_designs_js_1.ns}operation.${cost_home_designs_js_1.DELIVERY}_action_receive_stock`);
            await (0, cost_home_world_js_1.deliver)(w, { item: w.set, quantity: '40', cost: '40' }, w.now(120_000));
            strict_1.default.deepEqual(await w.held(w.set), ['80', '4800.00']);
            const cart = await w.byUnit('CART');
            const made = async (serial) => {
                const job = await w.job(`Order ${serial}`, cart, '1');
                const finish = await w.piece(job, cart, serial);
                await w.putIn(finish);
                return finish;
            };
            const first = await made('SN-1');
            const second = await made('SN-2');
            /** The live units, the carts and the parts in the books. */
            const stands = async () => ({
                units: await w.names(),
                carts: await w.held(cart),
                parts: await w.held(w.set),
            });
            strict_1.default.deepEqual(await stands(), {
                units: ['SN-1', 'SN-2'],
                carts: ['2', '120.00'],
                parts: ['78', '4680.00'],
            });
            // What a rollback stops is said before it is pressed.
            strict_1.default.match(String((await w.service.status()).rollbackHides), /Until then finished goods cannot be put into stock, and a finish cannot be undone\./u);
            const rolled = await w.service.rollback();
            strict_1.default.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
            // Nobody is told a cost while the type is out (COST-HOME-1), and the
            // undo of a finish asks for it. It is refused whole: the record and
            // its goods stay together. That it cannot be done meanwhile is a known
            // limit, in the record of BUILT-IN-OUT-1.
            let waiting = '';
            await t.test('rolled back: SN-1 and its 60.00 stay together, neither goes alone', async () => {
                waiting = await w.undone(first, '1');
                await strict_1.default.rejects(w.takeOut(waiting), {
                    code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
                    // The true reason, never a right that is missing.
                    message: STOCK_FINISH_GONE,
                });
                strict_1.default.deepEqual(await stands(), {
                    units: ['SN-1', 'SN-2'],
                    carts: ['2', '120.00'],
                    parts: ['78', '4680.00'],
                });
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('with the type back SN-1 and its 60.00 go together, once', async () => {
                await w.publish((0, cost_home_designs_js_1.deliveriesChange)(authored));
                await w.takeOut(waiting);
                strict_1.default.deepEqual(await stands(), {
                    units: ['SN-2'],
                    carts: ['1', '60.00'],
                    parts: ['78', '4680.00'],
                });
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('and then the other', async () => {
                await w.takeOut(await w.undone(second, '1'));
                const { units, carts } = await stands();
                strict_1.default.ok(!units.includes('SN-2'));
                strict_1.default.equal(Number(carts[0]), units.length);
                strict_1.default.equal(Number(carts[1]), units.length * 60);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
        }
        finally {
            await service.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
