"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-463 (estimate 284 s)
/**
 * MAKE-STOCK-1: who may finish, what waits, and goods that went elsewhere:
 * both rights, in this company; parts whose journal waits; a closed month; a
 * serial number; goods moved to another place; a bill at the same moment.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const node_crypto_1 = require("node:crypto");
const finish_world_js_1 = require("../helpers/finish-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const EVEN = [{ difference: '0', first: null }];
const ADD = 'custom_outside_bill_stock_cost_add';
const RECEIVE = 'custom_finished_goods_action_receive_stock';
(0, node_test_1.default)('MAKE-STOCK-1: who may finish, what waits, and goods that went elsewhere', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('stock-finish-people', async ({ connection, pool }) => {
        const w = await (0, finish_world_js_1.finishWorld)('stock-finish-people', connection, pool);
        try {
            const set = await w.item('SET');
            const frame = await w.item('FRAME');
            const gate = await w.item('GATE');
            await w.shelf([[set, '20', '10']]);
            const [tenantId, environmentId] = w.scope;
            const ready = async (name, item, count = '1') => {
                const job = await w.making(name, item, count, [[set, count]]);
                await w.take(job.recordId);
                return job.recordId;
            };
            await t.test('goods moved elsewhere are not undone', async () => {
                const job = await ready('Job 1', frame);
                const finish = await w.finished(job, frame, '1');
                await w.putIn(finish);
                // Another one of them, on the same shelf.
                await w.putIn(await w.finished(await ready('Job 2', frame), frame, '1'));
                const out = await w.place('OUT');
                // What a hand-over on hire writes: one unit, from place to place.
                // Asked in a transaction that is undone: such a pair is proved
                // against its booking, which this company has not.
                const asked = (back) => w.scoped(async (db) => {
                    for (const [from, to] of [
                        [w.main, out],
                        ...(back ? [[out, w.main]] : []),
                    ])
                        await db.query(`INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
                       source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,location_id,
                       base_unit_id,quantity_delta,effective_at,recorded_at,business_day)
                     SELECT m.tenant_id,m.environment_id,m.company_id,gen_random_uuid(),x.tx,m.operation_id,m.source_entity_id,x.tx,m.source_line_entity_id,
                       m.source_line_id,1,v.effect,'quantityOnly',m.item_id,v.place,m.base_unit_id,v.quantity,x.at,x.at,m.business_day
                     FROM (SELECT gen_random_uuid() AS tx,date_trunc('milliseconds',clock_timestamp()) AS at) x
                     CROSS JOIN (SELECT * FROM platform.inventory_movement_facts WHERE source_record_id=$1) m
                     CROSS JOIN (VALUES ('transferOut',$2::uuid,-1),('transferIn',$3::uuid,1)) v(effect,place,quantity)`, [finish, from, to]);
                    const { rows } = await db.query(`SELECT north_star_internal.stock_finish_undo_plan($1,transaction_id,jsonb_build_array(jsonb_build_object('movement',movement_id,'quantity','1')),business_day,NULL)->>'amount' AS amount
                     FROM platform.inventory_movement_facts WHERE source_record_id=$2`, [w.scope[2], finish]);
                    throw new Error('allowed ' + rows[0].amount);
                });
                await strict_1.default.rejects(asked(false), /stockFinish\.movedSince/u);
                await strict_1.default.rejects(asked(true), /allowed 1000/u);
                await w.takeOut(await w.undone(finish, '1'));
                strict_1.default.deepEqual(await w.held(frame), ['1', '10.00']);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('a finish keeps its serial number', async () => {
                await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, { tenantId, environmentId }, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, { tenantId, environmentId }, 'staff-owner'), w.scope[2]);
                const pump = await w.item('PUMP', {
                    tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_unit`,
                });
                const job = await ready('Job 3', pump);
                await strict_1.default.rejects(w.finished(job, pump, '1').then(w.putIn), /goes into stock with its own number/u);
                const id = await w.finished(job, pump, '1', { serial: 'SN-7' });
                const read = await w.review(finish_world_js_1.IDS.finish, id);
                strict_1.default.deepEqual([read.columns, read.rows[0].slice(2)], [
                    [
                        'Item',
                        'Location',
                        'Lot or serial',
                        'Quantity',
                        'Base unit',
                        'Cost object',
                        'Value',
                    ],
                    ['SN-7', '1', 'EA', 'Job 3', 'CAD 10.00'],
                ]);
                await w.putIn(id);
                strict_1.default.deepEqual(await w.held(pump), ['1', '10.00']);
            });
            await t.test('a bill at the same moment', async () => {
                const job = await ready('Job 4', gate, '2');
                const id = await w.finished(job, gate, '1');
                const before = await w.ledger();
                const done = await Promise.allSettled([
                    w.putIn(id),
                    w.outsideBill(job, '6'),
                ]);
                const words = done.flatMap((d) => d.status === 'rejected' ? [String(d.reason)] : []);
                for (const word of words)
                    strict_1.default.match(word, /changed|lock|try again/iu);
                const gateValue = Number((await w.held(gate))[1]);
                const books = await w.ledger();
                // Every cent of 20.00 and, when it got in, 6.00 is somewhere once.
                strict_1.default.equal(Math.round((gateValue +
                    Number(books[5000] ?? 0) +
                    Number(books[6000] ?? 0) -
                    Number(before[5000] ?? 0) -
                    Number(before[6000] ?? 0) +
                    (Number(books[2000] ?? 0) - Number(before[2000] ?? 0))) *
                    100), 0);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('parts whose journal waits, and a closed month', async () => {
                const active = (on) => pool.query("UPDATE platform.ledger_accounts SET active=$1 WHERE account_code='5000'", [on]);
                // Its own part: a part that waits is not taken a second time.
                const bolt = await w.item('BOLT');
                await w.shelf([[bolt, '1', '10']]);
                const { recordId: job } = await w.making('Job 5', gate, '1', [
                    [bolt, '1'],
                ]);
                await active(false);
                await w.take(job);
                await active(true);
                await strict_1.default.rejects(w.finished(job, gate, '1').then(w.putIn), /their cost is not in the books yet/u);
                const open = await ready('Job 6', gate);
                const id = await w.finished(open, gate, '1');
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, 'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1', [w.scope[2]]);
                await strict_1.default.rejects(w.putIn(id), /the books are closed through/u);
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, 'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1', [w.scope[2]]);
            });
            await t.test('both rights are asked, in this company', async () => {
                const job = await ready('Job 7', gate, '2');
                const id = await w.finished(job, gate, '1');
                const principal = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
                const roles = await (0, item_cost_people_js_1.rolesOf)(pool, { tenantId, environmentId }, principal);
                const books = await w.ledger();
                const company = w.scope[2];
                await roles({ company, without: [ADD] });
                await strict_1.default.rejects(w.putIn(id), /This needs two rights/u);
                await roles({ company, without: [RECEIVE] });
                await strict_1.default.rejects(w.putIn(id), /denied/u);
                // The second right in another company is no right here.
                await roles({ company, without: [ADD] }, { company: (0, node_crypto_1.randomUUID)(), only: [ADD] });
                await strict_1.default.rejects(w.putIn(id), /This needs two rights/u);
                strict_1.default.deepEqual(await w.ledger(), books);
                // A journal on the job: its number and amount are for a person who
                // may read journals. Others read that there is something else.
                await roles({ company });
                const number = await w.journalOn(job, 6000);
                const words = async () => {
                    const page = (await w.world.read(part_for_record_designs_js_1.JOB, job)).finishedGoods;
                    return [
                        (await w.review(finish_world_js_1.IDS.finish, id)).summary,
                        JSON.stringify(page.other),
                    ];
                };
                const [said, listed] = await words();
                strict_1.default.match(said, new RegExp(`CAD 60\\.00 \\(entry ${String(number)}\\)`, 'u'));
                strict_1.default.match(listed, /"6000"/u);
                await pool.query("UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id='northstar.ledger:permission.journal_read' AND revoked_at IS NULL");
                const [less, hidden] = await words();
                strict_1.default.match(less, /Something else is booked on this record/u);
                strict_1.default.ok(!/60\.00|\(entry/u.test(less), less);
                strict_1.default.equal(hidden, '"withheld"');
                await roles({ company });
                // Another company asking for the same record finds no cost at all.
                const lines = (of) => w.scoped(async (db) => {
                    const { rows } = await db.query("SELECT count(*)::int AS n FROM north_star_internal.stock_finish_lines($1,$2,$3,'{}')", [of, `${part_for_record_designs_js_1.ns}entity.${part_for_record_designs_js_1.JOB}`, job]);
                    return rows[0].n;
                });
                strict_1.default.equal(await lines(company), 2);
                strict_1.default.equal(await lines((0, node_crypto_1.randomUUID)()), 0, 'a company was crossed');
                await w.putIn(id);
                // And the same two to take it out again.
                const undo = await w.undone(id, '1');
                await roles({ company, without: [ADD] });
                await strict_1.default.rejects(w.takeOut(undo), /This needs two rights/u);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
