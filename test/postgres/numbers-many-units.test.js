"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-813 (estimate 240 s)
/**
 * NUMBERS-MANY-1 beside MADE-UNIT-1: several pieces finished in one press are
 * a record each, with their own numbers; the undo takes those of the pieces it
 * takes out, and no other.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const numbers_many_world_js_1 = require("../helpers/numbers-many-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('NUMBERS-MANY-1: a record for each of several pieces', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('numbers-many-units', async ({ connection, pool }) => {
        const w = await (0, numbers_many_world_js_1.numbersManySteps)(await (0, made_unit_world_js_1.unitsWorld)('numbers-many-units', connection, pool), pool);
        try {
            const cart = await w.byUnit('CART');
            const job = await w.job('Order 1', cart, '4');
            let three = '';
            await t.test('three pieces are three records, once', async () => {
                three = await w.several(job, cart, (0, numbers_many_world_js_1.pieces)('C-1', 'C-2', 'C-3'));
                strict_1.default.match((await w.review(finish_world_js_1.IDS.finish, three)).summary, /makes 3 Equipment records, one of each piece, with its number\./u);
                await w.putIn(three);
                strict_1.default.deepEqual(await w.names(), ['C-1', 'C-2', 'C-3']);
                strict_1.default.deepEqual(await w.held(cart), ['3', '240.00']);
                await strict_1.default.rejects(w.putIn(three));
                strict_1.default.deepEqual(await w.names(), ['C-1', 'C-2', 'C-3']);
            });
            await t.test('one is taken out, and its record with it', async () => {
                const undo = await w.backOut(three, [[1, '1']]);
                const { summary } = await w.review(finish_world_js_1.IDS.undoFinish, undo);
                strict_1.default.match(summary, /Equipment “C-2” was made of this piece/u);
                strict_1.default.doesNotMatch(summary, /C-1|C-3/u);
                await w.takeOut(undo);
                strict_1.default.deepEqual(await w.names(), ['C-1', 'C-3']);
                strict_1.default.deepEqual(await w.held(cart), ['2', '160.00']);
            });
            await t.test('a repair of one holds the whole press', async () => {
                const { id } = (await w.units()).find((u) => u.name === 'C-3');
                const { recordId: repair } = await w.world.create(made_unit_world_js_1.REPAIR, { name: 'R-1' }, { unit: id });
                const both = await w.backOut(three, [
                    [0, '1'],
                    [2, '1'],
                ]);
                await strict_1.default.rejects(w.takeOut(both), /Equipment “C-3” was made of this piece, and Repair “R-1” still names it/u);
                strict_1.default.deepEqual(await w.names(), ['C-1', 'C-3']);
                strict_1.default.deepEqual(await w.held(cart), ['2', '160.00']);
                await w.archive(made_unit_world_js_1.REPAIR, repair);
                await w.takeOut(both);
                strict_1.default.deepEqual(await w.names(), []);
                strict_1.default.deepEqual(await w.held(cart), ['0', '0.00']);
            });
            await t.test('two finish the same numbers at one moment', async () => {
                const [one, other] = [
                    await w.several(job, cart, (0, numbers_many_world_js_1.pieces)('D-1', 'D-2')),
                    await w.several(job, cart, (0, numbers_many_world_js_1.pieces)('D-2', 'D-3')),
                ];
                const ended = await Promise.allSettled([
                    w.putIn(one),
                    w.putIn(other),
                ]);
                strict_1.default.equal(ended.filter(({ status }) => status === 'fulfilled').length, 1, JSON.stringify(ended.map((e) => String(e.reason))));
                // All of one press, nothing of the other.
                strict_1.default.ok(['D-1 D-2', 'D-2 D-3'].includes((await w.names()).join(' ')));
                strict_1.default.deepEqual(await w.held(cart), ['2', '160.00']);
                strict_1.default.deepEqual(await w.reconciled(), [
                    { difference: '0', first: null },
                ]);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
