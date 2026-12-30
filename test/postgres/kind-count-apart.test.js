"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-717 (estimate 300 s)
/**
 * KIND-COUNT-1, the figures of the code review. A shortage stays in its shop
 * and in its days: it never refuses a booking elsewhere, and never pays for a
 * new one. Things with a number are kept like things without; and a sale takes
 * its turn with every booking of the kind, the very first one too.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const arrange_js_1 = require("../agent/arrange.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const june = (day) => `2027-06-${String(day).padStart(2, '0')}T09:00`;
const july = (day) => `2027-07-${String(day).padStart(2, '0')}T09:00`;
const TAKEN = /booking\.classCapacityTaken/u;
const NOT_WITHOUT = /asks for things of this kind without saying which ones/u;
/** A sale of some of the yard's machines, reserved and shipped. */
async function seller(w, y) {
    const buyer = await (0, kind_count_world_js_1.customerOf)(w, 'Buyer');
    return async (quantity, number) => {
        const order = await (0, arrange_js_1.salesOrder)(w.world, buyer, [
            { item: y.item, quantity, price: '25.00' },
        ]);
        return (0, billing_drafts_world_js_1.outcome)((0, arrange_js_1.ship)(w.world, order, y.item, quantity, y.depot, number).then(() => ({
            outcome: 'succeeded',
        })));
    };
}
(0, node_test_1.default)('stopped', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kind-count-apart', [...(0, kind_count_steps_js_1.KIND_STEPS)('stop'), ...kind_count_steps_js_1.SHOPS], async (w) => {
    await w.clock('2027-06-01T09:00');
    /** Machines that all stand in one shop. */
    const oneShop = async (code, more = {}) => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, code, more);
        for (const pump of y.pumps)
            await w.edit(several_units_js_1.PUMP, pump, { shop: 'North' });
        const asker = await y.lineOf('Asker', undefined, undefined, 'North');
        return {
            ...y,
            free: (from, to) => y.free(from, to, undefined, asker.unit.line),
            lineOf: (name, from, to) => y.lineOf(name, from, to, 'North'),
        };
    };
    await t.test('one missing in North stops nobody in South', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-S', { stocked: '10' });
        const south = [];
        for (const [k, pump] of y.pumps.entries())
            await w.edit(several_units_js_1.PUMP, pump, { shop: k < 2 ? 'North' : 'South' });
        for (let k = 4; k <= 10; k += 1) {
            const pump = await y.pump(`P-${String(k)}`);
            await w.edit(several_units_js_1.PUMP, pump, { shop: 'South' });
            strict_1.default.equal(await y.belongs('add', y.kind, pump), 'succeeded');
            south.push(pump);
        }
        const alder = await y.lineOf('Alder', june(8), june(14), 'South');
        const birk = await y.lineOf('Birk', june(9), june(12), 'North');
        strict_1.default.equal(await alder.asks.hold('5', june(8), june(14)), 'succeeded');
        strict_1.default.equal(await birk.asks.hold('2', june(9), june(12)), 'succeeded');
        strict_1.default.equal(await alder.asks.confirm(), 'succeeded');
        await w.move(several_units_js_1.PUMP, y.pumps[0], 'report_lost');
        strict_1.default.deepEqual((await y.short(y.kind))?.lines.map((one) => [
            one.by.recordId,
            one.missing,
        ]), [[birk.unit.line, 1]]);
        // The page says three in South, and three can be booked.
        const cedar = await y.lineOf('Cedar', june(9), june(12), 'South');
        strict_1.default.match(await (0, kind_count_world_js_1.askPage)(w, cedar.unit.line, y.kind, '3', june(9), june(12)), /3 of Small-S are free for these hours\./u);
        await cedar.unit.hold(south[0]);
        await cedar.unit.confirm();
        strict_1.default.equal(await cedar.asks.hold('2', june(9), june(12)), 'succeeded');
        strict_1.default.equal(await cedar.asks.confirm(), 'succeeded');
        const dune = await y.lineOf('Dune', june(9), june(12), 'South');
        strict_1.default.match(await dune.asks.hold('1', june(9), june(12)), TAKEN);
        strict_1.default.equal(await alder.asks.choose(south[1]), 'succeeded');
        await w.clock(june(9));
        await y.handOver(cedar.unit.line, 'start');
        strict_1.default.equal((await y.live(cedar.unit.line, several_units_js_1.SLOT))?.state, 'inUse');
        await w.clock(june(1));
    });
    await t.test('one missing in June does not pay for one in July', async () => {
        for (const how of ['by kind', 'by name']) {
            const y = await oneShop(how === 'by kind' ? '-K' : '-N');
            const birk = await y.lineOf('Birk', june(10), june(12));
            const cedar = await y.lineOf('Cedar', june(10), june(12));
            const dune = await y.lineOf('Dune', july(1), july(3));
            strict_1.default.equal(await birk.asks.hold('2', june(10), june(12)), 'succeeded');
            if (how === 'by kind')
                strict_1.default.equal(await cedar.asks.hold('1', june(10), june(12)), 'succeeded');
            else
                await cedar.unit.hold(y.pumps[0]);
            strict_1.default.equal(await dune.asks.hold('2', july(1), july(3)), 'succeeded');
            await w.move(several_units_js_1.PUMP, y.pumps[2], 'report_lost');
            strict_1.default.equal(await y.free(july(1), july(3)), 0);
            const move = (from, to) => how === 'by kind'
                ? cedar.asks.dates(from, to)
                : y.moveNamed(cedar.unit.line, from, to);
            strict_1.default.match(await move(july(1), july(3)), TAKEN, how);
            // Longer over days that are free, although it is short already;
            // and to days on which one is left.
            strict_1.default.equal(await move(june(10), june(20)), 'succeeded', how);
            strict_1.default.equal(await move(july(5), july(7)), 'succeeded', how);
            strict_1.default.equal(await y.short(y.kind), null, how);
        }
    });
    for (const numbered of [false, true])
        await t.test(`${numbered ? 'with' : 'without'} a number: nothing leaves from under it`, async () => {
            const y = await oneShop(numbered ? '-W' : '-O', { numbered });
            const birk = await y.lineOf('Birk');
            strict_1.default.equal(await birk.asks.hold('3'), 'succeeded');
            strict_1.default.equal(await birk.asks.confirm(), 'succeeded');
            const which = numbered ? 'P-2' : undefined;
            const sell = await seller(w, y);
            const tries = {
                sale: () => sell('1', which),
                'moved away': () => y.slip('1', which),
                'written off': () => y.slip('1', which, true),
            };
            for (const [what, run] of Object.entries(tries))
                strict_1.default.match(await run(), NOT_WITHOUT, what);
            strict_1.default.equal(await y.pieces(), '3/0');
            strict_1.default.equal(await y.short(y.kind), null);
            strict_1.default.equal(await birk.asks.count('1'), 'succeeded');
            for (const [what, run] of Object.entries(tries).slice(0, 2)) {
                strict_1.default.equal(await run(), 'succeeded', what);
                if (numbered)
                    break;
            }
            strict_1.default.equal(await y.free(), numbered ? 1 : 0);
            strict_1.default.equal(await y.short(y.kind), null);
        });
    await t.test('seven of six on one day', async () => {
        const y = await oneShop('-D', { stocked: '8' });
        const pumps = [...y.pumps];
        for (const k of [4, 5, 6, 7, 8]) {
            const pump = await y.pump(`P-${String(k)}`);
            await w.edit(several_units_js_1.PUMP, pump, { shop: 'North' });
            strict_1.default.equal(await y.belongs('add', y.kind, pump), 'succeeded');
            pumps.push(pump);
        }
        for (const [k, pump] of pumps.entries()) {
            const from = k > 5 ? june(11) : june(13 + k);
            const named = await y.lineOf('Named', from, k > 5 ? june(14) : july(9));
            await named.unit.hold(pump);
            await named.unit.confirm();
        }
        for (const day of [9, 12, 13, 14, 15, 16, 17]) {
            const { asks } = await y.lineOf('Elm', june(8), june(day));
            strict_1.default.equal(await asks.hold('1', june(8), june(day)), 'succeeded');
            strict_1.default.equal(await asks.confirm(), 'succeeded');
        }
        const more = await y.lineOf('One more', june(8), june(12));
        strict_1.default.equal(await y.free(june(8), june(12)), 0);
        strict_1.default.match(await (0, kind_count_world_js_1.askPage)(w, more.unit.line, y.kind, '1', june(8), june(12)), /none is free then/u);
        strict_1.default.match(await more.asks.hold('1', june(8), june(12)), TAKEN);
    });
    await t.test('a number that is promised to an order', async () => {
        const buyer = await (0, kind_count_world_js_1.customerOf)(w, 'Buyer');
        const promise = async (y, number) => {
            const order = await (0, arrange_js_1.salesOrder)(w.world, buyer, [
                { item: y.item, quantity: '1', price: '25.00' },
            ]);
            const held = await (0, billing_drafts_world_js_1.outcome)((0, arrange_js_1.reserve)(w.world, order, y.item, '1', y.depot, number).then((id) => ({ outcome: 'succeeded', id })));
            return { held, order };
        };
        // A fourth piece, S-9, is no machine: P-2 is not promised all the same.
        const four = await oneShop('-4', { numbered: true });
        await (0, arrange_js_1.openingStock)(w.world, four.item, four.depot, '1', undefined, 'S-9');
        const birk = await four.lineOf('Birk');
        strict_1.default.equal(await birk.asks.hold('3'), 'succeeded');
        strict_1.default.match((await promise(four, 'P-2')).held, NOT_WITHOUT);
        strict_1.default.equal((await promise(four, 'S-9')).held, 'succeeded');
        strict_1.default.equal(await birk.asks.count('2'), 'succeeded');
        strict_1.default.equal((await promise(four, 'P-2')).held, 'succeeded');
        strict_1.default.equal(await four.free(), 0);
        // What was promised goes out, although others are short meanwhile.
        for (const numbered of [true, false]) {
            const y = await oneShop(numbered ? '-Q' : '-U', { numbered });
            const line = await y.lineOf('Birk');
            strict_1.default.equal(await line.asks.hold('2'), 'succeeded');
            const number = numbered ? 'P-2' : undefined;
            const order = await (0, arrange_js_1.salesOrder)(w.world, buyer, [
                { item: y.item, quantity: '1', price: '25.00' },
            ]);
            const held = await (0, arrange_js_1.reserve)(w.world, order, y.item, '1', y.depot, number);
            await w.move(several_units_js_1.PUMP, y.pumps[2], 'report_lost');
            // Without numbers nobody knows which piece was the lost machine's: two
            // are left for the two good ones.
            const missing = numbered ? 1 : undefined;
            const short = async () => (await y.short(y.kind))?.lines[0]?.missing;
            strict_1.default.equal(await short(), missing);
            await (0, arrange_js_1.shipReserved)(w.world, order, held, y.item, '1', y.depot, number);
            strict_1.default.equal(await y.pieces(), '2/0');
            strict_1.default.equal(await short(), missing);
        }
    });
    await t.test('ten of one lot, three of them in the kind', async () => {
        const y = await oneShop('-7', { numbered: 'lot', stocked: '10' });
        const buyer = await (0, kind_count_world_js_1.customerOf)(w, 'Buyer');
        const promise = async (quantity) => {
            const order = await (0, arrange_js_1.salesOrder)(w.world, buyer, [
                { item: y.item, quantity, price: '25.00' },
            ]);
            return (0, billing_drafts_world_js_1.outcome)((0, arrange_js_1.reserve)(w.world, order, y.item, quantity, y.depot, 'L-7').then(() => ({ outcome: 'succeeded' })));
        };
        strict_1.default.equal(await y.free(), 3);
        const birk = await y.lineOf('Birk');
        strict_1.default.equal(await birk.asks.hold('1'), 'succeeded');
        // 10 less 1 and 3: six are left for three things.
        strict_1.default.equal(await promise('1'), 'succeeded');
        strict_1.default.equal(await promise('3'), 'succeeded');
        strict_1.default.equal(await birk.asks.cancel(), 'succeeded');
        strict_1.default.equal(await y.free(), 3);
        // 10 less 8: two are left.
        strict_1.default.equal(await promise('4'), 'succeeded');
        strict_1.default.equal(await y.free(), 2);
        strict_1.default.equal(await birk.asks.hold('2'), 'succeeded');
        strict_1.default.match(await promise('1'), NOT_WITHOUT);
        strict_1.default.match(await y.slip('1', 'L-7'), NOT_WITHOUT);
        strict_1.default.equal(await y.short(y.kind), null);
    });
    await t.test('one piece of their lot beside five of another', async () => {
        const y = await oneShop('-8', { numbered: 'lot', stocked: '1' });
        await (0, arrange_js_1.openingStock)(w.world, y.item, y.depot, '5', undefined, 'L-8');
        // Three things of lot L-7: one of them can go out with its number.
        strict_1.default.equal(await y.free(), 1);
        const birk = await y.lineOf('Birk');
        strict_1.default.match(await birk.asks.hold('2'), TAKEN);
        strict_1.default.equal(await birk.asks.hold('1'), 'succeeded');
        strict_1.default.equal(await y.free(), 0);
    });
    await t.test('one from its reservation and one that is free, on one slip', async () => {
        const y = await oneShop('-R');
        const birk = await y.lineOf('Birk');
        const order = await (0, arrange_js_1.salesOrder)(w.world, await (0, kind_count_world_js_1.customerOf)(w, 'Buyer'), [{ item: y.item, quantity: '1', price: '25.00' }]);
        const held = await (0, arrange_js_1.reserve)(w.world, order, y.item, '1', y.depot);
        strict_1.default.equal(await birk.asks.hold('2'), 'succeeded');
        // No page of today makes such a slip, so its rows are written here.
        const slip = async (pieces) => {
            const db = await w.pool.connect();
            try {
                await db.query('BEGIN');
                const { rows } = await db.query(`SELECT north_star_internal.booked_stock_plan(tenant_id,environment_id,release_id) AS plan FROM platform.active_release_pointers`);
                const plan = rows[0].plan;
                const { kept, left, of } = plan.reservation;
                const [[fact, cols] = ['', {}]] = Object.entries(plan.facts);
                await db.query(`UPDATE north_star_module."${kept}" SET "${left}"=0 WHERE "${of}"=$1`, [held]);
                const names = await db.query(`SELECT string_agg(quote_ident(column_name),',') AS names FROM information_schema.columns
                  WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER'`, [fact]);
                const made = await db.query(`INSERT INTO north_star_module."${fact}" (${names.rows[0].names}) SELECT ${names.rows[0].names} FROM
                   (SELECT (jsonb_populate_record(m,$3::jsonb)).* FROM north_star_module."${fact}" m
                     WHERE m."${cols.itemId}"=$1 AND m."${cols.locationId}"=$2 LIMIT 1) made`, [
                    y.item,
                    y.depot,
                    JSON.stringify({
                        record_id: (0, node_crypto_1.randomUUID)(),
                        [cols.quantityDelta]: -pieces,
                        [cols.sourceId]: (0, node_crypto_1.randomUUID)(),
                        [cols.sourceLine]: (0, node_crypto_1.randomUUID)(),
                    }),
                ]);
                strict_1.default.equal(made.rowCount, 1);
                await db.query('SET CONSTRAINTS ALL IMMEDIATE');
                return 'succeeded';
            }
            catch (error) {
                return error.message;
            }
            finally {
                await db.query('ROLLBACK');
                db.release();
            }
        };
        strict_1.default.equal(await slip(1), 'succeeded');
        strict_1.default.equal(await slip(2), 'stock.askedByKind');
    });
    await t.test('a sale beside the very first request', async () => {
        const y = await oneShop('-F');
        const birk = await y.lineOf('Birk');
        const said = await (0, kind_count_world_js_1.atOnce)(w, y.kind, [
            () => birk.asks.hold('3'),
            () => y.slip('1'),
        ]);
        strict_1.default.deepEqual(said.map((one) => one === 'succeeded').sort(), [false, true], said.join('\n'));
        // Whoever waits reads the result, or is told to try again: never both.
        strict_1.default.match(said.join(), /classCapacityTaken|without saying which|Try again/u);
        strict_1.default.equal(await y.short(y.kind), null);
    });
    await t.test('two items of one kind sold at once', async () => {
        const [x, y] = [await oneShop('-X'), await oneShop('-Y')];
        const either = await w.create(several_units_js_1.KIND, { name: 'Either' });
        for (const [yard, pump] of [
            [x, x.pumps[0]],
            [y, y.pumps[0]],
        ]) {
            strict_1.default.equal(await yard.belongs('remove', yard.kind, pump), 'succeeded');
            strict_1.default.equal(await yard.belongs('add', either, pump), 'succeeded');
        }
        const birk = await x.lineOf('Birk');
        strict_1.default.equal(await birk.asks.hold('1', undefined, undefined, either), 'succeeded');
        const said = await (0, kind_count_world_js_1.atOnce)(w, either, [
            () => x.slip('3'),
            () => y.slip('3'),
        ]);
        strict_1.default.deepEqual(said.map((one) => one === 'succeeded').sort(), [false, true], said.join('\n'));
        strict_1.default.match(said.join(), /without saying which|Try again/u);
    });
}));
