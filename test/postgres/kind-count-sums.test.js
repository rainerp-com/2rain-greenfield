"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-723 (estimate 300 s)
/**
 * KIND-COUNT-1, the figures of the design's review: a pick never makes a kind
 * shorter, whoever picks first; a lost thing counts once; every reason has its
 * days; stock does not leave from under what is asked for; and what is asked
 * for can be made longer, larger and smaller.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
(0, node_test_1.default)('the sums of a kind', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kind-count-sums', (0, kind_count_steps_js_1.KIND_STEPS)('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');
    await t.test('two of three are down: the hand-over goes through in either order', async () => {
        for (const first of [0, 1]) {
            const y = await (0, kind_count_world_js_1.kindYard)(w, `-B${String(first)}`);
            const [p1, p2, p3] = y.pumps;
            const both = [await y.lineOf('Alder'), await y.lineOf('Birk')];
            for (const [k, { asks }] of both.entries()) {
                await w.clock(`2027-06-01T09:${String(10 * first + k + 1).padStart(2, '0')}`);
                strict_1.default.equal(await asks.hold('1'), 'succeeded');
                strict_1.default.equal(await asks.confirm(), 'succeeded');
            }
            await w.move(several_units_js_1.PUMP, p2, 'break');
            await w.move(several_units_js_1.PUMP, p3, 'break');
            // One is missing, for whoever asked last; the page and a save agree.
            strict_1.default.equal(await y.free(), 0);
            strict_1.default.deepEqual((await y.short(y.kind))?.lines.map((one) => one.by.recordId), [both[1].unit.line]);
            // The one machine that is left goes to whoever comes to fetch it.
            const [now, other] = [both[first], both[1 - first]];
            strict_1.default.equal(await now.asks.choose(p1), 'succeeded');
            strict_1.default.deepEqual((await y.short(y.kind))?.lines.map((one) => one.by.recordId), [other.unit.line]);
            strict_1.default.match(await other.asks.choose(p1), /booking\.classUnitTaken/u);
            for (const one of [p2, p3])
                await w.move(several_units_js_1.PUMP, one, 'mend');
            strict_1.default.equal(await other.asks.choose(p2), 'succeeded');
            strict_1.default.equal(await y.free(), 1);
        }
    });
    await t.test('booked by its name and lost: it is missing once', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-O');
        const [p1, , p3] = y.pumps;
        const [alder, birk, cedar] = [
            await y.lineOf('Alder'),
            await y.lineOf('Birk'),
            await y.lineOf('Cedar'),
        ];
        await alder.unit.hold(p1);
        await alder.unit.confirm();
        await birk.asks.hold('1');
        await birk.asks.confirm();
        // 3, less P-1, less one asked for. P-1 lost changes nothing here.
        await w.move(several_units_js_1.PUMP, p1, 'report_lost');
        strict_1.default.equal(await y.free(), 1);
        strict_1.default.match(await (0, kind_count_world_js_1.askPage)(w, cedar.unit.line, y.kind, '1'), /1 of Small-O is free for these hours\./u);
        strict_1.default.match(await cedar.asks.hold('2'), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await cedar.asks.hold('1'), 'succeeded');
        strict_1.default.equal(await y.free(), 0);
        strict_1.default.equal(await y.short(y.kind), null);
        await strict_1.default.rejects((await y.lineOf('Dune')).unit.hold(p3), /booking\.classCapacityTaken/u);
    });
    await t.test('every reason has its days', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-D');
        const [p1, p2] = y.pumps;
        const july = ['2027-07-10T09:00', '2027-07-12T09:00'];
        // In service on the 11th only.
        await y.service(p1, '2027-06-11', '2027-06-11');
        strict_1.default.equal(await y.free(), 2);
        strict_1.default.equal(await y.free('2027-06-12T09:00', '2027-06-13T09:00'), 3);
        strict_1.default.equal(await y.free('2027-06-10T09:00', '2027-06-10T18:00'), 3);
        // Being checked: not today, and free again from tomorrow on.
        await w.move(several_units_js_1.PUMP, p2, 'check');
        strict_1.default.equal(await y.free('2027-06-01T10:00', '2027-06-01T12:00'), 2);
        strict_1.default.equal(await y.free(...july), 3);
        const line = await y.lineOf('Elm', ...july);
        strict_1.default.equal(await line.asks.hold('3', ...july), 'succeeded');
        await w.move(several_units_js_1.PUMP, p2, 'pass');
        // Down has no end, so it takes one away from July too.
        await w.move(several_units_js_1.PUMP, p2, 'break');
        strict_1.default.equal((await y.short(y.kind))?.lines[0]?.missing, 1);
        await w.move(several_units_js_1.PUMP, p2, 'mend');
        strict_1.default.equal(await y.short(y.kind), null);
    });
    await t.test('late: today counts, next month does not', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-T');
        const [p1] = y.pumps;
        const line = await y.lineOf('Fir', '2027-06-01T10:00', '2027-06-02T10:00');
        await line.unit.hold(p1);
        await line.unit.confirm();
        await w.clock('2027-06-01T10:00');
        await line.unit.out();
        const later = await y.lineOf('Gale', '2027-07-10T09:00', '2027-07-12T09:00');
        await w.clock('2027-06-03T09:00');
        strict_1.default.equal(await y.free('2027-06-03T10:00', '2027-06-03T18:00'), 2);
        strict_1.default.equal(await y.free('2027-07-10T09:00', '2027-07-12T09:00'), 3);
        strict_1.default.equal(await later.asks.hold('3', '2027-07-10T09:00', '2027-07-12T09:00'), 'succeeded');
        await line.unit.back();
        strict_1.default.equal(await y.free('2027-06-03T10:00', '2027-06-03T18:00'), 3);
        await w.clock('2027-06-04T09:00');
    });
    await t.test('stock does not leave from under what is asked for', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-S');
        const line = await y.lineOf('Hill');
        strict_1.default.equal(await line.asks.hold('2'), 'succeeded');
        strict_1.default.equal(await line.asks.confirm(), 'succeeded');
        strict_1.default.equal(await y.free(), 1);
        strict_1.default.match(await y.slip('2'), /asks for things of this kind without saying which ones/u);
        strict_1.default.equal(await y.pieces(), '3/0');
        strict_1.default.equal(await y.slip('1'), 'succeeded');
        strict_1.default.equal(await y.pieces(), '2/1');
        // Three machines, two pieces: one has nothing to hand over.
        strict_1.default.equal(await y.free(), 0);
        strict_1.default.equal(await line.asks.cancel(), 'succeeded');
        strict_1.default.equal(await y.free(), 2);
        strict_1.default.equal(await y.slip('1'), 'succeeded');
        strict_1.default.equal(await y.free(), 1);
    });
    await t.test('nor is it sold or promised to an order', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-V');
        const line = await y.lineOf('Vale');
        strict_1.default.equal(await line.asks.hold('2'), 'succeeded');
        const buyer = await w.party('Buyer');
        await w.press('party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [(0, proof_world_js_1.field)('party_role_kind')]: `${proof_world_js_1.N}option.customer`,
                [(0, proof_world_js_1.field)('party_role_status')]: `${proof_world_js_1.N}option.active`,
            },
            relations: { [(0, proof_world_js_1.relation)('party_role_party')]: buyer },
        });
        const sale = async (quantity) => {
            const order = await (0, arrange_js_1.salesOrder)(w.world, buyer, [
                { item: y.item, quantity, price: '25.00' },
            ]);
            return (0, billing_drafts_world_js_1.outcome)((0, arrange_js_1.ship)(w.world, order, y.item, quantity, y.depot).then(() => ({
                outcome: 'succeeded',
            })));
        };
        strict_1.default.match(await sale('2'), /asks for things of this kind without saying which ones/u);
        strict_1.default.equal(await y.pieces(), '3/0');
        strict_1.default.equal(await y.free(), 1);
        strict_1.default.equal(await sale('1'), 'succeeded');
        strict_1.default.equal(await y.pieces(), '2/0');
        strict_1.default.equal(await y.free(), 0);
        strict_1.default.equal(await y.short(y.kind), null);
    });
    await t.test('longer, larger and smaller', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-C');
        const [one, two] = [await y.lineOf('Isle'), await y.lineOf('Jute')];
        const later = ['2027-06-12T09:00', '2027-06-14T09:00'];
        strict_1.default.equal(await one.asks.hold('2'), 'succeeded');
        strict_1.default.equal(await one.asks.confirm(), 'succeeded');
        strict_1.default.equal(await two.asks.hold('2', ...later), 'succeeded');
        strict_1.default.match(await one.asks.count('4'), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await one.asks.count('3'), 'succeeded');
        strict_1.default.equal(await y.free(), 0);
        strict_1.default.match(await one.asks.dates(kind_count_world_js_1.FROM, later[1]), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await one.asks.count('1'), 'succeeded');
        strict_1.default.equal(await y.free(), 2);
        strict_1.default.equal(await one.asks.dates(kind_count_world_js_1.FROM, later[1]), 'succeeded');
        strict_1.default.equal(await y.free(...later), 0);
        strict_1.default.equal((await one.asks.seen())?.quantity, 1);
        strict_1.default.equal((await one.asks.seen())?.state, 'confirmed');
        strict_1.default.match(await one.asks.count('0'), /booking\.|positive|whole/u);
    });
    await t.test("the role's own stages hold for the asking", async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-G');
        const line = await y.lineOf('Kiln');
        const draft = await line.order.unit(kind_count_world_js_1.FROM, kind_count_world_js_1.TO);
        strict_1.default.match(await y.asks(draft.line).hold('1'), /booking\.ownerStateNotAllowed/u);
        strict_1.default.equal(await line.asks.hold('2'), 'succeeded');
        // A line does not close while it still asks for something, as with a
        // booking by name; given back first, it does.
        await strict_1.default.rejects(line.unit.move('close'), /Pump by kind \(held\)/u);
        strict_1.default.equal(await line.asks.cancel(), 'succeeded');
        await line.unit.move('close');
        strict_1.default.equal(await y.live(line.unit.line, kind_count_steps_js_1.BY_KIND), undefined);
        strict_1.default.equal(await y.free(), 3);
    });
    await t.test('exchanged between two kinds, both ways at once', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-E');
        const [p1, p2, p3] = y.pumps;
        const large = await w.create(several_units_js_1.KIND, { name: 'Large' });
        strict_1.default.equal(await y.belongs('remove', y.kind, p3), 'succeeded');
        strict_1.default.equal(await y.belongs('add', large, p3), 'succeeded');
        const p4 = await y.pump('P-4');
        strict_1.default.equal(await y.belongs('add', large, p4), 'succeeded');
        const [one, two] = [await y.lineOf('Loom'), await y.lineOf('Mill')];
        await one.unit.hold(p1);
        await one.unit.confirm();
        await two.unit.hold(p3);
        await two.unit.confirm();
        const tell = (run) => run.then(() => 'succeeded', (error) => error.message);
        // Three pieces for four machines: the exchange that asks for the one
        // without a piece is refused, and neither waits for the other.
        const said = await Promise.all([
            tell(one.unit.exchange(p4)),
            tell(two.unit.exchange(p2)),
        ]);
        strict_1.default.ok(!said.join().includes('deadlock'), said.join());
        strict_1.default.ok(said.includes('succeeded'), said.join());
        const names = await Promise.all([one, two].map((x) => y.live(x.unit.line, several_units_js_1.SLOT)));
        strict_1.default.ok(names.every(Boolean));
    });
    await t.test('a pick beside "report lost" of the same thing', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-N');
        const [p1] = y.pumps;
        const line = await y.lineOf('Nord');
        strict_1.default.equal(await line.asks.hold('1'), 'succeeded');
        strict_1.default.equal(await line.asks.confirm(), 'succeeded');
        const said = await (0, kind_count_world_js_1.atOnce)(w, y.kind, [() => line.asks.choose(p1)], async () => {
            await w.move(several_units_js_1.PUMP, p1, 'report_lost');
        });
        // It was lost before the pick had its turn, so it is not picked.
        strict_1.default.notEqual(said[0], 'succeeded');
        strict_1.default.equal((await line.asks.seen())?.quantity, 1);
    });
    await t.test('a kind that still has things is not archived', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-A');
        strict_1.default.match(await w.tried(`${several_units_js_1.KIND}_archive`, await w.onRecord(several_units_js_1.KIND, y.kind)), /Things are still counted under this one/u);
    });
    await t.test('no more by kind: what was asked is still served', async () => {
        const y = await (0, kind_count_world_js_1.kindYard)(w, '-Z');
        const [p1, p2] = y.pumps;
        const line = await y.lineOf('Oak');
        const none = await y.lineOf('Pine');
        strict_1.default.equal(await line.asks.hold('2'), 'succeeded');
        strict_1.default.equal(await line.asks.confirm(), 'succeeded');
        await w.ship([kind_count_steps_js_1.NO_MORE_BY_KIND]);
        strict_1.default.notEqual(await none.asks.hold('1'), 'succeeded');
        // It is counted as before, by name too.
        strict_1.default.equal(await y.free(), 1);
        strict_1.default.match(await line.asks.count('3'), /booking\.kindEnded/u);
        strict_1.default.equal(await line.asks.count('1'), 'succeeded');
        // The stages and giving back hold until the last one is over.
        await strict_1.default.rejects(line.unit.move('close'), /Pump by kind/u);
        strict_1.default.equal(await line.asks.choose(p1), 'succeeded');
        strict_1.default.equal((await y.live(line.unit.line, several_units_js_1.SLOT))?.state, 'confirmed');
        await none.unit.hold(p2);
        strict_1.default.equal(await y.free(), 1);
        const page = await w.page(several_units_js_1.UNIT, line.unit.line);
        strict_1.default.match(page, /Hand over Pump/u);
        strict_1.default.doesNotMatch(page, /by kind/u);
    });
}));
