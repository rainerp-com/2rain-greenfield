"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-718 (estimate 200 s)
/**
 * MADE-COST-1, example E: hours put right, a finish undone, a bill after the
 * finish, three of five finished. What waits goes back to where it came from;
 * what goods took is named and never booked. "Goods" is what this job's goods
 * hold, worked out by hand:
 *
 * | case | cost            | made      | then              | back  | waits | goods  |
 * | 1a   | 100.00          | 3 of 5    | the plan says 3   | 40.00 |  0.00 |  60.00 |
 * | 1b   | 2.50 h at 40.00 | 5 of 5    | 2.00 h            |  0.00 |  0.00 | 100.00 |
 * | 1b2  | 2.50 h at 40.00 | 3 of 5    | 1.25 h            | 40.00 |  0.00 |  60.00 |
 * | 1c   | 200.00 + 40.00  | 3 of 5    | the 40.00 is void | 40.00 | 56.00 | 144.00 |
 * | 1d   | 100.00          | 2 of 2    | a bill of 30.00   |  0.00 |  0.00 | 100.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const finish_world_js_1 = require("../helpers/finish-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const made_cost_world_js_1 = require("../helpers/made-cost-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-COST-1: every figure follows a correction, to the cent', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-cost-corrections', async ({ connection, pool }) => {
        const w = await (0, made_cost_world_js_1.madeCostWorld)('made-cost', connection, pool);
        try {
            let n = 0;
            /** A job for so many of an item of its own. */
            const job = async (count) => {
                stood = await cents('1410');
                const item = await w.item(`MADE${String(++n)}`);
                const { recordId } = await w.making(`Job ${String(n)}`, item, count, []);
                return { id: recordId, item };
            };
            const cents = async (code) => Math.round(Number((await w.books(code))[0]) * 100);
            /** On the waiting account since the last job was made: each case for itself. */
            let stood = 0;
            const waits = async () => (((await cents('1410')) - stood) / 100).toFixed(2);
            await w.rate('40', { work: 'welding' });
            await w.choose((await job('1')).id, [
                { line: 'parts', waits: true },
                { line: made_cost_world_js_1.LINES.hours, account: '6100', waits: true },
            ]);
            const stillWaits = (id, item, count, words) => strict_1.default.rejects(w.finish(id, item, count), words);
            await t.test('1a: the plan is lowered, and 40.00 goes back to where it came from', async () => {
                const { id, item } = await job('5');
                await w.outside(id, '100');
                await w.put(id);
                const { summary } = await w.finish(id, item, '3');
                strict_1.default.match(summary, /at CAD 60\.00/u);
                strict_1.default.equal(await waits(), '40.00');
                await strict_1.default.rejects(w.scoped((db) => db.query('SELECT north_star_internal.require_record_archivable($1,$2)', [(0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), id])), /stockFinish\.stillWaits/u, 'a record goes away with a cost that waits');
                await w.planned(id, '3');
                const before = await cents('6000');
                await w.back(id);
                strict_1.default.equal(await waits(), '0.00', 'what waits has no way back');
                strict_1.default.equal((await cents('6000')) - before, 4000);
                strict_1.default.deepEqual(await w.held(item), ['3', '60.00']);
                strict_1.default.match((await w.read('costsBack', id, { day: (0, made_cost_world_js_1.companyDay)() })).text, /Nothing of this record waits/u);
                await w.nothingApart();
            });
            await t.test('1b: hours put right after every piece is finished: named, never booked', async () => {
                const { id, item } = await job('5');
                const hours = await w.clocked(id, 150, { work: 'welding' });
                await w.put(id);
                await w.finish(id, item, '5');
                await w.corrected(hours, 120);
                const wages = await w.books('6100');
                const { text } = await w.read('costsWait', id, {
                    day: (0, made_cost_world_js_1.companyDay)(),
                });
                strict_1.default.match(text, /carry CAD 20\.00 more/u);
                strict_1.default.deepEqual(await w.books('6100'), wages);
                strict_1.default.deepEqual(await w.held(item), ['5', '100.00']);
                await w.nothingApart();
            });
            await t.test('1b2: a finish takes no more than the line may give, so 40.00 goes back first', async () => {
                const { id, item } = await job('5');
                const hours = await w.clocked(id, 150, { work: 'welding' });
                await w.put(id);
                await w.finish(id, item, '3');
                await w.corrected(hours, 75);
                await stillWaits(id, item, '2', /CAD 40\.00 more waits/u);
                const wages = await cents('6100');
                await w.back(id);
                strict_1.default.equal((await cents('6100')) - wages, 4000);
                strict_1.default.equal(await waits(), '0.00');
                // Nothing is left of its cost: the last two are finished at 0.00.
                const { summary } = await w.finish(id, item, '2');
                strict_1.default.match(summary, /at CAD 0\.00/u);
                strict_1.default.deepEqual(await w.held(item), ['5', '60.00']);
                await w.nothingApart();
            });
            for (const first of ['the void', 'the way back'])
                await t.test(`1c: a wrong bill, ${first} first: 56.00 waits and nothing is left in the cost`, async () => {
                    const { id, item } = await job('5');
                    const cost = (await w.books('6000'))[0];
                    await w.outside(id, '200');
                    const wrong = await w.outsideBill(id, '40');
                    await w.put(id);
                    await w.finish(id, item, '3');
                    strict_1.default.deepEqual(await w.held(item), ['3', '144.00']);
                    if (first === 'the void') {
                        await w.voidBill(wrong);
                        await stillWaits(id, item, '2', /CAD 40\.00 more waits/u);
                        await w.put(id);
                    }
                    else {
                        await w.back(id, '40');
                        await w.voidBill(wrong);
                    }
                    strict_1.default.equal(await waits(), '56.00');
                    strict_1.default.deepEqual((await w.books('6000'))[0], cost);
                    await w.finish(id, item, '2');
                    strict_1.default.equal(await waits(), '0.00');
                    strict_1.default.deepEqual(await w.held(item), ['5', '200.00']);
                    await w.nothingApart();
                });
            await t.test('1d: a bill after the last piece stays in the cost and is never added', async () => {
                const { id, item } = await job('2');
                await w.outside(id, '100');
                await w.put(id);
                await w.finish(id, item, '2');
                const cost = await cents('6000');
                await w.outside(id, '30');
                strict_1.default.match((await w.read('costsWait', id, { day: (0, made_cost_world_js_1.companyDay)() })).text, /"kind":"refused"/u);
                strict_1.default.equal((await cents('6000')) - cost, 3000);
                strict_1.default.equal(await waits(), '0.00');
                strict_1.default.deepEqual(await w.held(item), ['2', '100.00']);
            });
            await t.test('a bill whose cost waited and is in goods cannot be voided under them', async () => {
                const { id, item } = await job('2');
                const bill = await w.outsideBill(id, '653');
                await w.put(id);
                await w.finish(id, item, '2');
                await strict_1.default.rejects(w.voidBill(bill), /stockFinish\.costInStock/u);
                await w.nothingApart();
            });
            await t.test('a finish undone puts back what waited where it waited, and what did not where it was', async () => {
                const { id, item } = await job('5');
                const start = [...(await w.books('6100')), await waits()];
                await w.clocked(id, 60, { work: 'welding' });
                await w.put(id);
                await w.clocked(id, 90, { work: 'welding' });
                const { id: finish } = await w.finish(id, item, '3');
                // 100.00 over five: 60.00; 40.00 of it waited, 20.00 came straight.
                strict_1.default.deepEqual(await w.held(item), ['3', '60.00']);
                strict_1.default.equal(await waits(), start[1]);
                strict_1.default.equal((await cents('6100')) - Math.round(Number(start[0]) * 100), -6000);
                await w.takeOut(await w.undone(finish, '3'));
                strict_1.default.deepEqual(await w.held(item), ['0', '0.00']);
                strict_1.default.equal(await waits(), '40.00');
                strict_1.default.equal((await cents('6100')) - Math.round(Number(start[0]) * 100), -4000);
                await w.nothingApart();
                await w.finish(id, item, '5');
                strict_1.default.deepEqual(await w.held(item), ['5', '100.00']);
                strict_1.default.equal(await waits(), '0.00');
                await w.nothingApart();
            });
            await t.test('two lines in one press, and one of them undone: its own share waits again', async () => {
                const { id, item } = await job('5');
                await w.outside(id, '40');
                await w.clocked(id, 150, { work: 'welding' });
                await w.put(id);
                const { recordId: finish } = await w.world.create(finish_world_js_1.FINISHED, { name: 'Two lines', finished_at: w.instant() }, { made_on: id });
                for (const [k, quantity] of ['2', '3'].entries())
                    await w.world.create(`${finish_world_js_1.FINISHED}_lines`, { line_number: String(k + 1), quantity, unit: 'EA' }, { parent: finish, item, stock_location: w.main });
                await w.move(finish_world_js_1.FINISHED, finish, 'mark_ready');
                await w.putIn(finish);
                strict_1.default.deepEqual(await w.held(item), ['5', '140.00']);
                strict_1.default.equal(await waits(), '0.00');
                // The first line: two of five, 56.00 of the 140.00.
                await w.takeOut(await w.undone(finish, '2'));
                strict_1.default.deepEqual(await w.held(item), ['3', '84.00']);
                strict_1.default.equal(await waits(), '56.00');
                await w.nothingApart();
            });
            await t.test('thirds: 33.33, 33.34 and 33.33', async () => {
                const { id, item } = await job('3');
                await w.clocked(id, 150, { work: 'welding' });
                const each = [];
                for (const at of [1, 2, 3]) {
                    await w.finish(id, item, '1');
                    each.push((await w.held(item))[1]);
                    strict_1.default.equal((await w.held(item))[0], String(at));
                }
                strict_1.default.deepEqual(each, ['33.33', '66.67', '100.00']);
                await w.nothingApart();
            });
            await t.test('the job’s figure keeps two fifths of the hours when three of five are finished', async () => {
                const { id, item } = await job('5');
                await w.clocked(id, 150, { work: 'welding' });
                await w.put(id);
                strict_1.default.deepEqual(await w.labour(id), {
                    status: 'shown',
                    entries: 1,
                    missing: 0,
                    running: 0,
                    totals: [],
                    booked: { waiting: 9000, goods: 0 },
                });
                await w.finish(id, item, '3');
                strict_1.default.deepEqual((await w.labour(id)).booked, {
                    waiting: 3600,
                    goods: 5400,
                });
                await w.back(id);
                const { totals } = await w.labour(id);
                strict_1.default.deepEqual(totals, [
                    { currency: 'CAD', amount: '40.00', entries: 1 },
                ]);
            });
            await t.test('hours of another company, and hours at a rate in another currency, are left out and named', async () => {
                const { id, item } = await job('1');
                await w.outside(id, '10');
                await w.clocked(id, 60, { work: 'welding' });
                // The other company has the same rate, and its hour is still its own.
                const other = (0, node_crypto_1.randomUUID)();
                await w.rate('40', { work: 'welding', company: other });
                await w.clocked(id, 180, { work: 'welding', company: other });
                await w.rate('30', { work: 'helping', currency: 'USD' });
                await w.clocked(id, 90, { work: 'helping' });
                const { summary } = await w.finish(id, item, '1');
                strict_1.default.match(summary, /1\.50 hours have a cost rate in USD and are left out/u);
                strict_1.default.match(summary, /3\.00 hours belong to another company and are left out/u);
                strict_1.default.deepEqual(await w.held(item), ['1', '50.00'], 'an hour of somebody else is in it');
                await w.nothingApart();
            });
            await t.test('nothing goes into a closed month, and who may not see cost reads no amount', async () => {
                const { id } = await job('2');
                await w.outside(id, '77');
                const day = (0, made_cost_world_js_1.companyDay)(-1);
                await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [w.scope[2], day]);
                const closed = await w.read('costsWait', id, { day });
                strict_1.default.match(closed.text, new RegExp(`closed through ${day}`, 'u'));
                const company = w.scope[2];
                const roles = await (0, item_cost_people_js_1.rolesOf)(pool, w.runtime.identity, await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId)));
                const refused = async (acts, why) => {
                    for (const act of acts) {
                        const { text } = await w.read(act, id, { day: (0, made_cost_world_js_1.companyDay)() });
                        strict_1.default.match(text, /"kind":"refused"/u, `${why}: ${act}`);
                        strict_1.default.match(text, /You need the right/u, `${why}: ${act}`);
                        strict_1.default.doesNotMatch(text, /77\.00|\b40\b/u, act);
                    }
                };
                for (const right of [
                    'custom_outside_bill_stock_cost_add',
                    'custom_finished_goods_action_receive_stock',
                    // What goods cost stands on the company's own arrivals.
                    `${part_for_record_designs_js_1.ARRIVAL}_lines_read`,
                ]) {
                    await roles({ company, without: [right] });
                    await refused(['costsWait', 'costsBack'], right);
                }
                await roles({ company });
                await pool.query("UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id='northstar.ledger:permission.stock_setup' AND revoked_at IS NULL");
                await refused(['chooseCosts'], 'stock_setup');
                const { text } = await w.read('costsWait', id, {
                    day: (0, made_cost_world_js_1.companyDay)(),
                });
                strict_1.default.match(text, /CAD 77\.00/u);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
