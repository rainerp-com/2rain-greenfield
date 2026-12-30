"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-720 (estimate 150 s)
/**
 * MADE-COST-1, parts 1 and 2: hours, overhead and other costs go into what is
 * made. By hand, two carts of 653.00 of parts and outside work:
 *
 * | step                                   | being built | wages   | overhead | stock    |
 * | A: 6.5 hours at 38.00 wait             |      247.00 | -247.00 |          |          |
 * | A: both carts are finished             |        0.00 | -247.00 |          |   900.00 |
 * | B: the same, 12 hours at 15.00 beside  |      427.00 | -247.00 |  -180.00 |          |
 * | B: both are finished, 540.00 each      |        0.00 |         |          | 1,080.00 |
 * | C: 2 h at 40.00 and 1 h at 25.00       |        none | -105.00 |          |   105.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const wip_js_1 = require("../../packages/domain/src/inventory/costing/wip.js");
const made_cost_world_js_1 = require("../helpers/made-cost-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-COST-1: what is made costs its hours and overhead too, and waits as an asset', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-cost', async ({ connection, pool }) => {
        const w = await (0, made_cost_world_js_1.madeCostWorld)('made-cost', connection, pool);
        try {
            const part = await w.item('PART');
            await w.shelf([[part, '40', '100']]);
            const cart = await w.item('CART');
            const two = async (name, item = cart) => {
                const { recordId } = await w.making(name, item, '2', [[part, '6']]);
                await w.take(recordId);
                await w.outside(recordId, '53');
                return recordId;
            };
            const CODES = ['1200', '1410', '5000', '6000', '6100', '6190'];
            await t.test('without a choice nothing is different: hours are said to be left out', async () => {
                const job = await two('Before');
                await w.rate('38', { work: 'welding' });
                await w.clocked(job, 390, { work: 'welding' });
                const { summary } = await w.finish(job, cart, '2');
                strict_1.default.match(summary, /into MAIN at CAD 653\.00/u);
                strict_1.default.match(summary, /Hours of your own staff are not in this cost/u);
                strict_1.default.deepEqual(await w.held(cart), ['2', '653.00']);
                const refused = await w.read('costsWait', job, {
                    day: (0, made_cost_world_js_1.companyDay)(),
                });
                strict_1.default.match(refused.text, /has not said yet how the cost is gathered/u);
            });
            const first = await two('Carts A');
            await t.test('the company names every account; none is chosen for it', async () => {
                const asked = await w.read('chooseCosts', first, null);
                strict_1.default.match(asked.text, /Recommended/u);
                strict_1.default.doesNotMatch(asked.text, /"value":"[0-9a-f-]{36}"/u);
                const none = await w.read('chooseCosts', first, {
                    from: (0, made_cost_world_js_1.companyDay)(-300),
                    'lines.0.line': made_cost_world_js_1.LINES.hours,
                });
                strict_1.default.match(none.text, /No account is chosen for you/u);
                await w.choose(first, [
                    { line: 'parts' },
                    { line: made_cost_world_js_1.LINES.hours, account: '6100', waits: true },
                ]);
            });
            await t.test('A: the hours leave the wage account and wait; the finish takes 900.00 and nothing waits', async () => {
                const start = await w.books(...CODES);
                await w.clocked(first, 390, { work: 'welding' });
                const review = await w.read('costsWait', first, {
                    day: (0, made_cost_world_js_1.companyDay)(),
                });
                strict_1.default.match(review.text, /CAD 247\.00/u);
                strict_1.default.match(review.text, /1410 Being built/u);
                strict_1.default.match(review.text, /No overhead is in this figure/u);
                const answer = await review.done();
                strict_1.default.equal(answer?.kind, 'done', JSON.stringify(answer));
                const waiting = await w.books(...CODES);
                strict_1.default.equal(waiting[1], '247.00', 'the hours do not wait on Being built');
                strict_1.default.equal(waiting[4], '-247.00', 'a wage counts twice');
                strict_1.default.deepEqual([waiting[0], waiting[2]], [start[0], start[2]]);
                const again = await w.read('costsWait', first, {
                    day: (0, made_cost_world_js_1.companyDay)(),
                });
                strict_1.default.match(again.text, /nothing new/u);
                strict_1.default.deepEqual((await w.labour(first)).totals, [], 'the job counts hours that wait');
                const { summary } = await w.finish(first, cart, '2');
                strict_1.default.match(summary, /at CAD 900\.00/u);
                strict_1.default.match(summary, /Hours: CAD 247\.00 for 6\.50 hours in all/u);
                const done = await w.books(...CODES);
                strict_1.default.equal(done[1], '0.00', 'something still waits');
                strict_1.default.equal(done[4], '-247.00');
                strict_1.default.equal(Number(done[0]) - Number(start[0]), 900);
                strict_1.default.deepEqual(await w.held(cart), ['4', '1553.00']);
                strict_1.default.deepEqual(await w.labour(first), {
                    status: 'shown',
                    entries: 1,
                    missing: 0,
                    running: 0,
                    totals: [],
                    booked: { waiting: 0, goods: 23400 },
                });
                await w.nothingApart();
            });
            await t.test('B: with overhead at 15.00 an hour each cart is 540.00', async () => {
                const item = await w.item('CARTB');
                const job = await two('Carts B', item);
                await w.choose(job, [
                    { line: 'parts' },
                    { line: made_cost_world_js_1.LINES.hours, account: '6100', waits: true },
                    {
                        line: made_cost_world_js_1.LINES.overhead,
                        account: '6190',
                        value: '15.00',
                        currency: 'CAD',
                        waits: true,
                    },
                ], (0, made_cost_world_js_1.companyDay)(-200));
                await w.rate('19', { work: 'helping' });
                // 12 hours: 1 h at 38.00 and 11 h at 19.00 are 247.00.
                await w.clocked(job, 60, { work: 'welding' });
                await w.clocked(job, 660, { work: 'helping' });
                const start = await w.books(...CODES);
                await w.put(job);
                const waiting = await w.books(...CODES);
                strict_1.default.equal(waiting[1], '427.00');
                strict_1.default.equal(Number(waiting[5]) - Number(start[5]), -180);
                await w.finish(job, item, '2');
                strict_1.default.deepEqual(await w.held(item), ['2', '1080.00']);
                strict_1.default.equal((await w.books('1410'))[0], '0.00');
                await w.nothingApart();
            });
            await t.test('C: 2 hours at 40.00 and 1 at 25.00 are 105.00, straight from the wage account', async () => {
                const item = await w.item('BENCH');
                const { recordId: job } = await w.making('Bench', item, '1', []);
                await w.choose(job, [{ line: 'parts' }, { line: made_cost_world_js_1.LINES.hours, account: '6100' }], (0, made_cost_world_js_1.companyDay)(-100));
                await w.rate('40', { work: 'welding' });
                await w.rate('25', { work: 'helping' });
                // Her own rate is for nobody's eyes and for no book.
                await w.rate('91', { person: true });
                await w.clocked(job, 120, { work: 'welding' });
                await w.clocked(job, 60, { work: 'helping' });
                const { summary } = await w.finish(job, item, '1');
                strict_1.default.match(summary, /at CAD 105\.00/u);
                strict_1.default.deepEqual(await w.held(item), ['1', '105.00']);
                await w.nothingApart();
            });
            await t.test('hours that only a person’s own rate fits are not booked, and nobody reads that there is one', async () => {
                const item = await w.item('SHELF');
                const { recordId: job } = await w.making('Shelf', item, '1', [
                    [part, '1'],
                ]);
                await w.take(job);
                await w.clocked(job, 120);
                const id = await w.finished(job, item, '1');
                await strict_1.default.rejects(w.putIn(id), (error) => {
                    strict_1.default.match(error.message, /2\.00 hours have no cost rate of work/u, 'a person’s rate went into the books');
                    strict_1.default.doesNotMatch(error.message, /91|182|person/u);
                    return true;
                });
            });
            await t.test('month’s end: only what is dated up to the day counts, and the rest is named', async () => {
                const item = await w.item('RACK');
                const { recordId: job } = await w.making('Rack', item, '1', []);
                await w.choose(job, [
                    { line: 'parts', waits: true },
                    { line: made_cost_world_js_1.LINES.hours, account: '6100', waits: true },
                ], (0, made_cost_world_js_1.companyDay)(-60));
                await w.outside(job, '120');
                await w.clocked(job, 60, {
                    work: 'welding',
                    day: (0, made_cost_world_js_1.companyDay)(-3),
                });
                await w.clocked(job, 60, { work: 'welding' });
                const past = await w.read('costsWait', job, {
                    day: (0, made_cost_world_js_1.companyDay)(-2),
                });
                strict_1.default.match(past.text, /CAD 40\.00/u);
                strict_1.default.match(past.text, new RegExp(`CAD 120\\.00 of ${(0, made_cost_world_js_1.companyDay)()} is not in this figure`, 'u'));
                await past.done();
                strict_1.default.equal((await w.books('1410'))[0], '40.00');
                await w.put(job);
                strict_1.default.equal((await w.books('1410'))[0], '200.00', 'an unfinished job is no asset');
                const early = await w.read('costsWait', job, {
                    day: (0, made_cost_world_js_1.companyDay)(-2),
                });
                strict_1.default.match(early.text, /Name that day or a later one/u);
                await w.back(job);
                strict_1.default.equal((await w.books('1410'))[0], '0.00');
                await w.nothingApart();
            });
            await t.test('drawn: each line gives what the model of work in progress gives, to the cent', async () => {
                const { recordId: any } = await w.making('Any', cart, '1', []);
                await w.choose(any, [
                    { line: 'parts', waits: true },
                    { line: made_cost_world_js_1.LINES.hours, account: '6100', waits: true },
                ], (0, made_cost_world_js_1.companyDay)(-50));
                let seed = 286;
                const drawn = (from, to) => {
                    seed = (seed * 48271) % 2147483647;
                    return from + (seed % (to - from + 1));
                };
                for (let turn = 1; turn <= 4; turn += 1) {
                    const count = drawn(3, 7);
                    const item = await w.item(`DRAWN${String(turn)}`);
                    const { recordId: job } = await w.making(`Drawn ${String(turn)}`, item, String(count), []);
                    const pools = {
                        parts: (0, wip_js_1.openWipPool)('c', 'parts', String(count)),
                        hours: (0, wip_js_1.openWipPool)('c', 'hours', String(count)),
                    };
                    const step = (line, one) => {
                        const done = (0, wip_js_1.applyWipStep)(pools[line], one, {
                            tenant: 't',
                            environment: 'e',
                            locks: new Set([(0, wip_js_1.wipLockKey)('t', 'e', 'c', line)]),
                        });
                        strict_1.default.ok(done.ok, `the model refuses ${one.kind}`);
                        pools[line] = done.pool;
                        return done;
                    };
                    let left = count;
                    let goods = 0n;
                    for (let k = 0; left > 0; k += 1) {
                        const id = `${String(turn)}.${String(k)}`;
                        const minor = drawn(1, 99999);
                        await w.outside(job, (minor / 100).toFixed(2));
                        step('parts', {
                            kind: 'inflow',
                            id,
                            currency: 'CAD',
                            minor: BigInt(minor),
                            complete: true,
                        });
                        // Six minutes at 40.00 are 4.00.
                        const tenths = drawn(1, 60);
                        await w.clocked(job, tenths * 6, { work: 'welding' });
                        step('hours', {
                            kind: 'inflow',
                            id,
                            currency: 'CAD',
                            minor: BigInt(tenths * 400),
                            complete: true,
                        });
                        if (drawn(0, 1))
                            await w.put(job);
                        const now = drawn(1, left);
                        await w.finish(job, item, String(now));
                        for (const line of ['parts', 'hours'])
                            goods +=
                                step(line, {
                                    kind: 'completion',
                                    id: `${id}.out`,
                                    quantity: String(now),
                                }).finished?.minor ?? 0n;
                        left -= now;
                        strict_1.default.deepEqual(await w.held(item), [String(count - left), (Number(goods) / 100).toFixed(2)], `turn ${id}`);
                        // The plan is lowered: what is left goes back, as the model's close.
                        if (left > 0 && k === 1) {
                            await w.put(job);
                            const waits = Math.round(Number((await w.books('1410'))[0]) * 100);
                            await w.planned(job, String(count - left));
                            await w.put(job);
                            const rest = ['parts', 'hours'].reduce((sum, line) => sum +
                                (step(line, { kind: 'close', id: `${id}.close` })
                                    .variance?.minor ?? 0n), 0n);
                            strict_1.default.equal(BigInt(waits), rest);
                            left = 0;
                        }
                    }
                    strict_1.default.equal((await w.books('1410'))[0], '0.00');
                }
                await w.nothingApart();
            });
            await t.test('a journal by hand on the waiting account belongs to no record, and that is said', async () => {
                const { recordId: job } = await w.making('Odd', cart, '1', []);
                await w.outside(job, '80');
                await w.put(job);
                const even = await w.read('chooseCosts', job, null);
                strict_1.default.match(even.text, /1410 Being built: CAD 80\.00 waits for records, and CAD 80\.00 stands there in the books\."/u);
                await w.scoped((db) => db.query(`SELECT north_star_internal.ledger_write_entry((SELECT release_id FROM platform.active_release_pointers LIMIT 1),$1,'manual',$2,'CAD',$3,
                   jsonb_build_object('operationReceiptId',gen_random_uuid(),'entryOrdinal',1),NULL)`, [
                    w.scope[2],
                    JSON.stringify({ civil: (0, made_cost_world_js_1.companyDay)() }),
                    JSON.stringify([
                        {
                            accountId: w.accounts.get('1410'),
                            side: 'D',
                            amount: 500,
                        },
                        {
                            accountId: w.accounts.get('6195'),
                            side: 'C',
                            amount: 500,
                        },
                    ]),
                ]));
                const odd = await w.read('chooseCosts', job, null);
                strict_1.default.match(odd.text, /CAD 5\.00 of it belongs to no record/u);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
