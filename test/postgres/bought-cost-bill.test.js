"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-654 (estimate 150 s)
/**
 * LAST-RULES-1 on PostgreSQL, a company nobody has heard of: an errand was
 * guessed at 120.00 and is charged at 144.00, 20 % on top. What the outfitter
 * bills for the wish it is linked to is what it did cost, by itself: 135.00
 * makes 18.00 more on the client's next draft.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bought_cost_days_js_1 = require("../helpers/bought-cost-days.js");
const bought_cost_steps_js_1 = require("../helpers/bought-cost-steps.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
(0, node_test_1.default)('what the supplier charged reaches the bill', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('bought-cost-bill', (0, bought_cost_steps_js_1.tripSteps)(bought_cost_steps_js_1.BY_ERRAND), async (w) => {
    const x = await (0, bought_cost_days_js_1.expeditions)(w);
    /** A trip whose one errand was asked for as a wish of 120.00, billed. */
    const started = async (name, more = {}) => {
        await x.fresh();
        const trip = await x.trip(name);
        const { request, line: wish } = await x.wish(trip);
        const errand = await x.errand(trip, 'Ropes', more, {
            asked_for_as: wish,
        });
        return { trip, request, wish, errand };
    };
    await t.test('two bills for one line, in part, and a credit', async () => {
        const { trip, wish } = await started('Two bills');
        await x.home(trip);
        strict_1.default.deepEqual(await x.drafts(), [['144.00']], 'nothing is billed yet');
        await x.issue();
        strict_1.default.equal(await x.ready(trip), null);
        // 5 of 10 for 65.00, the other 5 at the price of the request: 125.00.
        await x.note([{ trip, wish, amount: '65', count: '5' }]);
        strict_1.default.equal(await x.ready(trip), 'CAD 6.00');
        strict_1.default.match(await x.charge(trip), /CAD 6\.00 more is billed/u);
        strict_1.default.deepEqual(await x.drafts(), [['6.00']]);
        // The other 5 for 70.00: 135.00 in all. The draft follows.
        const second = await x.note([{ trip, wish, amount: '70', count: '5' }]);
        strict_1.default.match(await x.charge(trip), /CAD 18\.00 more is billed/u);
        strict_1.default.deepEqual(await x.drafts(), [['18.00']]);
        const [draft] = (await x.bills()).filter((one) => one.state === 'draft');
        strict_1.default.match(draft.text, /Ropes, difference/u);
        strict_1.default.doesNotMatch(draft.text, /135|125|120/u);
        // Credited 5.00 of the second bill, before it is issued: 130.00.
        await x.credit([{ trip, noteLine: second.lines[0], amount: '5' }]);
        await strict_1.default.rejects(x.issue(), 'an old difference was issued');
        strict_1.default.match(await x.charge(trip), /CAD 12\.00 more is billed/u);
        strict_1.default.deepEqual(await x.issue(), ['12.00']);
        strict_1.default.match(await x.charge(trip), /Nothing new to bill/u);
        strict_1.default.equal(await x.ready(trip), null);
        // 2 pieces sent back, 28.00: 102.00. Said, and nothing issued changes.
        await x.credit([
            { trip, noteLine: second.lines[0], amount: '28', count: '2' },
        ]);
        strict_1.default.match(await x.charge(trip), /makes CAD 33\.60 less/u);
        strict_1.default.deepEqual((await x.bills()).map(({ amounts }) => amounts).sort(), [
            ['12.00'],
            ['144.00'],
        ]);
    });
    await t.test('a bill that is taken back is charged to nobody', async () => {
        const { trip, wish } = await started('Taken back');
        const note = await x.note([{ trip, wish, amount: '135', count: '10' }]);
        strict_1.default.match(await x.home(trip), /CAD 18\.00 more is billed/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00', '18.00']]);
        strict_1.default.equal(await x.voided(bought_cost_steps_js_1.NOTE, note.id), 'done');
        await strict_1.default.rejects(x.issue(), 'a difference without its bill issued');
        await x.charge(trip);
        strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
        strict_1.default.deepEqual(await x.issue(), ['144.00']);
        // It comes again, and is taken back after the client was billed.
        const again = await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.charge(trip);
        strict_1.default.deepEqual(await x.issue(), ['18.00']);
        strict_1.default.equal(await x.voided(bought_cost_steps_js_1.NOTE, again.id), 'done');
        strict_1.default.match(await x.charge(trip), /no supplier’s bill any more, which makes CAD 18\.00 less/u);
        strict_1.default.deepEqual((await x.bills()).map(({ amounts }) => amounts).sort(), [
            ['144.00'],
            ['18.00'],
        ]);
    });
    await t.test('a figure a person typed wins, and says so', async () => {
        const { trip, wish, errand } = await started('Typed', {
            turned_out: '130',
        });
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        const said = await x.home(trip);
        strict_1.default.match(said, /CAD 12\.00 more is billed/u);
        strict_1.default.match(said, /what a person typed as its cost counts here, not what the supplier billed/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00', '12.00']]);
        await w.move('custom_expeditions', trip, 'go_again');
        await w.edit(bought_cost_steps_js_1.ERRAND, errand, { turned_out: null });
        strict_1.default.match(await x.home(trip), /CAD 18\.00 more is billed/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00', '18.00']]);
    });
    await t.test('one total price does not grow by it', async () => {
        const { trip, wish } = await started('One price', { sort: bought_cost_steps_js_1.FIXED });
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.home(trip);
        strict_1.default.deepEqual(await x.issue(), ['144.00']);
        strict_1.default.match(await x.charge(trip), /Nothing new to bill/u);
        strict_1.default.equal(await x.ready(trip), null);
    });
    await t.test('an own price, or less than expected, is said', async () => {
        const own = await started('Own price', { charged: '162' });
        await x.note([
            { trip: own.trip, wish: own.wish, amount: '135', count: '10' },
        ]);
        strict_1.default.match(await x.home(own.trip), /Look at it by hand/u);
        strict_1.default.deepEqual(await x.drafts(), [['162.00']]);
        const less = await started('Less');
        await x.note([
            { trip: less.trip, wish: less.wish, amount: '110', count: '10' },
        ]);
        strict_1.default.match(await x.home(less.trip), /makes CAD 12\.00 less/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
    });
    await t.test('what ends on the request is not waited for', async () => {
        const { trip, wish, request } = await started('Ended');
        await x.note([{ trip, wish, amount: '65', count: '5' }]);
        await w.move(bought_cost_steps_js_1.REQUEST, request, 'end');
        // 65.00 and nothing more to come: 78.00 instead of 144.00.
        strict_1.default.match(await x.home(trip), /makes CAD 66\.00 less/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
    });
    await t.test('what nobody can work out is left to a person', async () => {
        // One wish for two errands: its bill is not charged on twice.
        const { trip, wish } = await started('Shared');
        await x.errand(trip, 'Knots', {}, { asked_for_as: wish });
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        strict_1.default.match(await x.home(trip), /another line is linked to as well/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00', '144.00']]);
        const other = await started('Dollars');
        await x.note([{ trip: other.trip, wish: other.wish, amount: '135', count: '10' }], 'USD');
        strict_1.default.match(await x.home(other.trip), /in another currency/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
        // A bill that says it is a cost of another trip is not for this one.
        const mine = await started('Mine');
        await x.note([
            { trip: other.trip, wish: mine.wish, amount: '135', count: '10' },
        ]);
        await x.home(mine.trip);
        strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
    });
    await t.test('who may not read suppliers’ bills is told none', async () => {
        const { trip, wish } = await started('Not told');
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.without(`${bought_cost_steps_js_1.NOTE}_read`, async () => {
            const said = await x.home(trip);
            strict_1.default.match(said, /came in higher than expected; the difference/u);
            strict_1.default.doesNotMatch(said, /18\.00|135|15\.00|Ropes on/u);
            // The client's bill is right all the same.
            strict_1.default.deepEqual(await x.drafts(), [['144.00', '18.00']]);
            strict_1.default.deepEqual(await x.issue(), ['144.00', '18.00']);
            strict_1.default.doesNotMatch((await x.bills())[0].text, /135|120/u);
        });
    });
}));
