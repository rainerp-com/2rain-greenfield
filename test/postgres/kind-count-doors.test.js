"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-720 (estimate 330 s)
/**
 * KIND-COUNT-1: two people take the last one at the same moment; two kinds;
 * several lines on one order; a kind that changes on a booked thing; a person
 * who may not see bookings.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const OUTCOMES = (said) => said.map((one) => (one === 'succeeded' ? one : 'refused')).sort();
(0, node_test_1.default)('every door asks the one count', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kind-count-doors', (0, kind_count_steps_js_1.KIND_STEPS)('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');
    await t.test('the last one, two people at the same moment', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w);
        const [p1, , p3] = y.pumps;
        const [alder, birk, cedar, dune] = [
            await y.lineOf('Alder'),
            await y.lineOf('Birk'),
            await y.lineOf('Cedar'),
            await y.lineOf('Dune'),
        ];
        await alder.unit.hold(p1);
        await alder.unit.confirm();
        strict_1.default.equal(await birk.asks.hold('1'), 'succeeded');
        // Both wait for the kind's row, held here; then one goes after the other.
        const said = await (0, kind_count_world_js_1.atOnce)(w, y.kind, [
            () => cedar.asks.hold('1'),
            () => dune.unit.hold(p3).then(() => 'succeeded', (error) => error.message),
        ]);
        strict_1.default.deepEqual(OUTCOMES(said), ['refused', 'succeeded'], said.join());
        strict_1.default.equal(await y.free(), 0);
    });
    await t.test('the same thing picked for two at the same moment', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-P');
        const [p1] = y.pumps;
        const [one, two] = [await y.lineOf('Elm'), await y.lineOf('Fir')];
        for (const { asks } of [one, two]) {
            strict_1.default.equal(await asks.hold('1'), 'succeeded');
            strict_1.default.equal(await asks.confirm(), 'succeeded');
        }
        const said = await (0, kind_count_world_js_1.atOnce)(w, y.kind, [
            () => one.asks.choose(p1),
            () => two.asks.choose(p1),
        ]);
        strict_1.default.deepEqual(OUTCOMES(said), ['refused', 'succeeded'], said.join());
        strict_1.default.match(said.join(), /booking\.classUnitTaken/u);
        // One is booked by name, one still asked for: 1 of 3 is free.
        strict_1.default.equal(await y.free(), 1);
    });
    await t.test('two kinds, and a thing that changes its kind', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-K');
        const [p1, p2] = y.pumps;
        const large = await w.create(several_units_js_1.KIND, { name: 'Large' });
        const [one, two] = [await y.lineOf('Gale'), await y.lineOf('Hill')];
        strict_1.default.match(await one.asks.hold('1', undefined, undefined, large), /booking\.classCapacityTaken/u);
        await one.unit.hold(p2);
        await one.unit.confirm();
        strict_1.default.equal(await two.asks.hold('1'), 'succeeded');
        strict_1.default.equal(await y.free(), 1);
        // P-2 is booked by its name; it belongs to Large from now on, and is no
        // free one there for these days either.
        strict_1.default.match(await y.belongs('add', large, p2), /booking\.classMemberExists/u);
        strict_1.default.equal(await y.belongs('remove', y.kind, p2), 'succeeded');
        strict_1.default.equal(await y.belongs('add', large, p2), 'succeeded');
        strict_1.default.equal(await y.free(), 1);
        strict_1.default.equal(await y.free(undefined, undefined, large), 0);
        await one.unit.cancel();
        strict_1.default.equal(await y.free(), 1);
        strict_1.default.equal(await y.free(undefined, undefined, large), 1);
        // The last two are taken; the one that is asked for keeps its thing.
        strict_1.default.equal(await y.belongs('remove', y.kind, p1), 'succeeded');
        strict_1.default.equal(await y.free(), 0);
        strict_1.default.match(await y.belongs('remove', y.kind, y.pumps[2]), /booking\.classCapacityTaken/u);
        strict_1.default.match(await two.asks.choose(p1), /booking\.classMemberRequired/u);
    });
    await t.test('two on one line, picked onto two lines of the order', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-L');
        const [p1, p2] = y.pumps;
        const { order, asks, unit } = await y.lineOf('Isle');
        const other = await order.unit('2027-06-10T09:00', '2027-06-12T09:00');
        const elsewhere = await y.lineOf('Jute');
        strict_1.default.equal(await asks.hold('2'), 'succeeded');
        strict_1.default.equal(await asks.confirm(), 'succeeded');
        strict_1.default.equal(await asks.choose(p1), 'succeeded');
        strict_1.default.equal(asks.claim() && (await asks.seen())?.quantity, 1);
        strict_1.default.equal(await y.free(), 1);
        // This line has its thing. The next one goes onto another line of the
        // same order, which must be in a stage that books; never onto another order.
        strict_1.default.match(await asks.choose(p2), /booking\.slotOccupied/u);
        strict_1.default.match(await asks.choose(p2, other.line), /booking\.ownerStateNotAllowed/u);
        strict_1.default.match(await asks.choose(p2, elsewhere.unit.line), /booking\.kindOtherRecord/u);
        await other.move('agree');
        strict_1.default.equal(await asks.choose(p2, other.line), 'succeeded');
        strict_1.default.equal(await y.live(unit.line, kind_count_steps_js_1.BY_KIND), undefined);
        strict_1.default.equal((await y.live(other.line, several_units_js_1.SLOT))?.state, 'confirmed');
        strict_1.default.equal(await y.free(), 1);
        await w.clock('2027-06-10T09:30');
        await y.handOver(unit.line, 'start');
        await y.handOver(other.line, 'start');
        strict_1.default.equal(await y.pieces(), '1/2');
        await w.clock('2027-06-01T09:00');
    });
    await t.test('exchanged, and moved to other days', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-X');
        const [p1, p2, p3] = y.pumps;
        const [one, two] = [await y.lineOf('Kiln'), await y.lineOf('Loom')];
        await one.unit.hold(p1);
        await one.unit.confirm();
        strict_1.default.equal(await two.asks.hold('2'), 'succeeded');
        strict_1.default.equal(await y.free(), 0);
        // The other one goes out in its place: as many are taken as before.
        await one.unit.exchange(p2);
        strict_1.default.equal(await y.free(), 0);
        const three = await y.lineOf('Mill');
        await strict_1.default.rejects(three.unit.hold(p3), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await three.asks.hold('3', '2027-06-12T09:00', '2027-06-13T09:00'), 'succeeded');
    });
    await t.test('the number free without the right to see bookings', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-R');
        const line = await y.lineOf('Nord');
        strict_1.default.equal(await line.asks.hold('2'), 'succeeded');
        strict_1.default.equal(await line.asks.confirm(), 'succeeded');
        // Two go away: the booking is short, and is named to who may see it.
        await w.move('custom_pumps', y.pumps[0], 'report_lost');
        await w.move('custom_pumps', y.pumps[1], 'report_lost');
        strict_1.default.equal((await y.short(y.kind))?.lines.length, 1);
        await y.withoutBookings(async () => {
            strict_1.default.equal(await y.free(), 0);
            strict_1.default.deepEqual(await y.short(y.kind), {
                lines: [],
                hidden: 1,
                unsure: 0,
                closed: 0,
                more: false,
                loose: [],
            });
        });
    });
}));
