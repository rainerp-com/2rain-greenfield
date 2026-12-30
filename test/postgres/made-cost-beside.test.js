"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-723 (estimate 170 s)
/**
 * MADE-COST-1, what happens beside a cost that waits: another currency, two
 * corrections that cancel, somebody else in the same moment. By hand:
 *
 * | case                                      | then                            | waits  |
 * | F1: 12 hours, overhead 15.00 USD an hour  | refused, on a job in CAD        |   0.00 |
 * | B1: 4.50 h at 15.25 USD, then 2 h in CAD  | 653.17 + 30.50; 4.50 h are named | 683.67 |
 * | F2: 500.00 waits, a bill of 80.00 USD     | the 500.00 goes back            |   0.00 |
 * | 20.00 setup and 30.00 overhead wait       | 30.00 and 20.00: back, put again |  50.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const made_cost_world_js_1 = require("../helpers/made-cost-world.js");
const made_cost_designs_js_1 = require("../helpers/made-cost-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-COST-1: a cost in another currency is never left out unsaid, and what waits always goes back', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-cost-beside', async ({ connection, pool }) => {
        const w = await (0, made_cost_world_js_1.madeCostWorld)('made-cost-beside', connection, pool);
        try {
            let n = 0;
            let stood = 0;
            const cents = async (code) => Math.round(Number((await w.books(code))[0]) * 100);
            const waits = async () => (((await cents('1410')) - stood) / 100).toFixed(2);
            const job = async (count) => {
                stood = await cents('1410');
                const item = await w.item(`BESIDE${String(++n)}`);
                const { recordId } = await w.making(`Beside ${String(n)}`, item, count, []);
                return { id: recordId, item };
            };
            /** A line for each currency there is, and no cent apart in any. */
            const nothingApart = async () => {
                const rows = await w.reconciled();
                strict_1.default.ok(rows.length);
                strict_1.default.deepEqual(rows.filter(({ difference }) => difference !== '0'), []);
            };
            const overhead = (currency, value = '15.00') => ({
                line: made_cost_world_js_1.LINES.overhead,
                account: '6190',
                value,
                currency,
                waits: true,
            });
            const PARTS = { line: 'parts', waits: true };
            const waitText = async (act, id, more = {}) => (await w.read(act, id, { day: (0, made_cost_world_js_1.companyDay)(), ...more })).text;
            /** An amount of the job itself, as a person types it. */
            const setup = async (id, amount) => {
                const table = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
                await pool.query(`UPDATE ${table.name} SET ${table.column(made_cost_designs_js_1.SETUP)}=$2 WHERE record_id=$1`, [id, amount]);
            };
            await t.test('F1: overhead of 15.00 USD an hour on a job in CAD is refused in words, never counted as nothing', async () => {
                const { id, item } = await job('1');
                await w.outside(id, '653');
                await w.choose(id, [PARTS, overhead('USD')]);
                await w.rate('38', { work: 'welding' });
                await w.clocked(id, 720, { work: 'welding' });
                strict_1.default.match(await waitText('costsWait', id), /more than one currency \(CAD, USD\)/u, 'an amount an hour in USD is left out unsaid');
                await strict_1.default.rejects(w.finish(id, item, '1'), /more than one currency \(CAD, USD\)/u, 'the goods go into stock 180.00 too low');
                await w.choose(id, [PARTS, overhead('CAD')]);
                await w.put(id);
                strict_1.default.equal(await waits(), '833.00');
                await w.finish(id, item, '1');
                strict_1.default.deepEqual(await w.held(item), ['1', '833.00']);
                await nothingApart();
            });
            await t.test('F1: a job without hours is not stopped by it', async () => {
                const { id, item } = await job('1');
                await w.outside(id, '40');
                await w.choose(id, [PARTS, overhead('USD')]);
                await w.finish(id, item, '1');
                strict_1.default.deepEqual(await w.held(item), ['1', '40.00']);
                await w.choose(id, [
                    PARTS,
                    overhead('CAD'),
                    {
                        line: made_cost_world_js_1.LINES.setup,
                        account: '6190',
                        currency: 'CAD',
                        waits: true,
                    },
                ]);
            });
            await t.test('F2: a bill of 80.00 USD names the job: what waits goes back, whole or a part', async () => {
                const { id, item } = await job('1');
                await w.outside(id, '500');
                await w.put(id);
                strict_1.default.equal(await waits(), '500.00');
                await w.outsideBill(id, '80', 'USD');
                strict_1.default.match(await waitText('costsWait', id), /more than one currency/u);
                await strict_1.default.rejects(w.finish(id, item, '1'), /more than one currency/u);
                const cost = await cents('6000');
                await w.back(id, '200');
                strict_1.default.equal(await waits(), '300.00');
                const text = await waitText('costsBack', id);
                strict_1.default.match(text, /CAD 300\.00/u);
                await w.back(id);
                strict_1.default.equal(await waits(), '0.00', 'what waits has no way back');
                strict_1.default.equal((await cents('6000')) - cost, 50000);
                await w.scoped((db) => db.query('SELECT north_star_internal.require_record_archivable($1,$2)', [(0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), id]));
                await nothingApart();
            });
            await t.test('F2: an amount of the job below zero holds nothing back either', async () => {
                const { id } = await job('1');
                await w.outside(id, '60');
                await w.put(id);
                await setup(id, '-5');
                strict_1.default.match(await waitText('costsWait', id), /below zero on this record/u);
                await w.back(id);
                strict_1.default.equal(await waits(), '0.00');
            });
            await t.test('two corrections that cancel: the way out is said, and it works', async () => {
                const { id, item } = await job('1');
                const hours = await w.clocked(id, 120, { work: 'welding' });
                await setup(id, '20');
                await w.put(id);
                strict_1.default.equal(await waits(), '50.00');
                // One hour less of overhead, 15.00; as much more of setup.
                await setup(id, '35');
                await w.corrected(hours, 60);
                await strict_1.default.rejects(w.finish(id, item, '1'), /15\.00 more waits/u);
                strict_1.default.match(await waitText('costsWait', id), /cancel each other.*Take waiting cost back/u);
                await w.back(id);
                await w.put(id);
                strict_1.default.equal(await waits(), '50.00');
                await w.finish(id, item, '1');
                strict_1.default.deepEqual(await w.held(item), ['1', '50.00']);
                await nothingApart();
            });
            await t.test('a part taken back is not told apart by bill, and that is said', async () => {
                const { id } = await job('1');
                await w.outside(id, '70');
                await w.put(id);
                strict_1.default.match(await waitText('costsBack', id, { much: '20' }), /not from one bill/u);
                strict_1.default.doesNotMatch(await waitText('costsBack', id), /not from one bill/u);
                await w.back(id);
            });
            await t.test('a bill and “Put the cost so far on its account” at once: each cent waits once, or not yet', async () => {
                const { id, item } = await job('1');
                await w.outside(id, '100');
                const seen = await w.read('costsWait', id, { day: (0, made_cost_world_js_1.companyDay)() });
                const [, answer] = await Promise.all([
                    w.outside(id, '30'),
                    seen.done(),
                ]);
                // Whoever was first: the press books what it read, or nothing.
                strict_1.default.ok(answer);
                strict_1.default.equal(await waits(), answer.kind === 'done' ? '100.00' : '0.00', JSON.stringify(answer).slice(0, 500));
                await w.put(id);
                strict_1.default.equal(await waits(), '130.00');
                await w.finish(id, item, '1');
                strict_1.default.deepEqual(await w.held(item), ['1', '130.00']);
                await nothingApart();
            });
            await t.test('a finish and “Put the cost so far on its account” at once: the goods take each cent once', async () => {
                const { id, item } = await job('1');
                await w.outside(id, '90');
                const seen = await w.read('costsWait', id, { day: (0, made_cost_world_js_1.companyDay)() });
                const finish = await w.finished(id, item, '1');
                const [put, taken] = await Promise.allSettled([
                    seen.done(),
                    w.putIn(finish),
                ]);
                const waited = put.status === 'fulfilled' && put.value?.kind === 'done';
                const finished = taken.status === 'fulfilled';
                strict_1.default.ok(waited || finished, 'both were refused');
                if (!finished) {
                    strict_1.default.equal(await waits(), '90.00');
                    await w.putIn(finish);
                }
                strict_1.default.deepEqual(await w.held(item), ['1', '90.00']);
                strict_1.default.equal(await waits(), '0.00', 'a cent waits and is in goods');
                await nothingApart();
            });
            // Last: it chooses from later days than the cases above.
            await t.test('B1: the amount an hour is put right from today: older hours in USD are left out and named, and the job is finished', async () => {
                const { id, item } = await job('1');
                const older = (0, made_cost_world_js_1.companyDay)(-5);
                const left = new RegExp(`“Overhead” leaves out 4\\.50 hours of ${older}: an older amount in USD counts for that day`, 'u');
                await w.choose(id, [PARTS, overhead('USD', '15.25')], (0, made_cost_world_js_1.companyDay)(-14));
                await w.outside(id, '653.17');
                await w.clocked(id, 270, { work: 'welding', day: older });
                strict_1.default.match(await waitText('costsWait', id), /more than one currency \(CAD, USD\)/u, 'an amount an hour in USD is left out unsaid');
                await strict_1.default.rejects(w.finish(id, item, '1'), /more than one currency \(CAD, USD\)/u);
                // Taken out from today on: the older hours are named all the same.
                await w.choose(id, [PARTS], (0, made_cost_world_js_1.companyDay)());
                strict_1.default.match(await waitText('costsWait', id), left, 'older hours are left out unsaid');
                await w.choose(id, [PARTS, overhead('CAD', '15.25')], (0, made_cost_world_js_1.companyDay)());
                await w.clocked(id, 120, { work: 'welding' });
                const before = [await cents('6000'), await cents('6190')];
                const text = await waitText('costsWait', id);
                strict_1.default.match(text, /CAD 683\.67/u);
                strict_1.default.match(text, left, 'older hours are left out unsaid');
                await w.put(id);
                strict_1.default.equal(await waits(), '683.67');
                const { id: finish, summary } = await w.finish(id, item, '1');
                strict_1.default.match(summary, /at CAD 683\.67/u);
                strict_1.default.match(summary, left);
                strict_1.default.deepEqual(await w.held(item), ['1', '683.67']);
                strict_1.default.equal(await waits(), '0.00');
                await nothingApart();
                await w.takeOut(await w.undone(finish, '1'));
                strict_1.default.deepEqual(await w.held(item), ['0', '0.00']);
                strict_1.default.equal(await waits(), '683.67');
                await w.back(id);
                strict_1.default.equal(await waits(), '0.00');
                strict_1.default.deepEqual([await cents('6000'), await cents('6190')], before, 'what waited is not back where it came from');
                await nothingApart();
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
