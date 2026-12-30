"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-625 (estimate 194 s)
/**
 * MADE-UNIT-1: who may, and what stays when the choice is taken off. The
 * record is added and archived with the person's own rights: without them the
 * goods stay where they are. An undo finds the record by the finish itself.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const finish_world_js_1 = require("../helpers/finish-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('MADE-UNIT-1: the rights of the person, and a choice taken off later', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-unit-rights', async ({ connection, pool }) => {
        const base = (0, made_unit_world_js_1.unitsBase)();
        const change = (0, made_unit_world_js_1.unitsChange)(base);
        const w = await (0, made_unit_world_js_1.unitsSteps)(await (0, finish_world_js_1.finishSteps)(await (0, part_for_record_world_js_1.partForRecordService)(base, undefined, 'made-unit-rights', connection, pool), pool), pool);
        try {
            const cart = await w.byUnit('CART');
            const order = await w.job('Order', cart, '6');
            await w.putIn(await w.piece(order, cart, 'SN-0'));
            strict_1.default.deepEqual(await w.names(), [], 'made without the choice');
            await w.publish(change);
            strict_1.default.deepEqual(await w.names(), [], 'made for goods from before');
            const company = w.scope[2];
            const principal = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
            const roles = await (0, item_cost_people_js_1.rolesOf)(pool, w.tenantScope, principal);
            const before = async () => [
                await w.units(),
                await w.held(cart),
                await w.ledger(),
            ];
            await t.test('without the right to add one, nothing goes in', async () => {
                const finish = await w.piece(order, cart, 'SN-1');
                const stood = await before();
                await roles({ company, without: ['custom_equipment_create'] });
                await strict_1.default.rejects(w.putIn(finish), /Put into stock was not recorded, because it also opens a Equipment record and that was refused\. You need permission to add one\. Nothing was changed\./u);
                await roles({ company: null });
                strict_1.default.deepEqual(await before(), stood);
                await w.putIn(finish);
                strict_1.default.deepEqual(await w.names(), ['SN-1']);
                const undo = await w.undone(finish, '1');
                const standing = await before();
                await roles({ company, without: ['custom_equipment_archive'] });
                await strict_1.default.rejects(w.takeOut(undo), /it also archives Equipment “SN-1” and you have no permission for that\. Nothing was changed\./u);
                await roles({ company: null });
                strict_1.default.deepEqual(await before(), standing);
                await w.takeOut(undo);
                strict_1.default.deepEqual(await w.names(), []);
            });
            await t.test('the choice taken off: the undo still finds it', async () => {
                const kept = await w.piece(order, cart, 'SN-2');
                await w.putIn(kept);
                strict_1.default.deepEqual(await w.names(), ['SN-2']);
                strict_1.default.equal((await w.service.rollback()).status, 'rolledBack');
                await w.putIn(await w.piece(order, cart, 'SN-3'));
                strict_1.default.deepEqual(await w.names(), ['SN-2'], 'made after it was off');
                await w.takeOut(await w.undone(kept, '1'));
                strict_1.default.deepEqual(await w.names(), []);
                strict_1.default.deepEqual(await w.held(cart), ['2', '160.00']);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
