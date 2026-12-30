"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-841 (estimate 150 s)
/**
 * LAST-RULES-1 on PostgreSQL, the edges its code review named: a bill split
 * between two trips, one in another unit, a part that is still to come, a line
 * that was moved, and a supplier's void beside an Issue. Nothing is charged to
 * a client that nobody knows is owed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bought_cost_days_js_1 = require("../helpers/bought-cost-days.js");
const bought_cost_steps_js_1 = require("../helpers/bought-cost-steps.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
(0, node_test_1.default)('what a bill leaves open', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('bought-cost-parts', (0, bought_cost_steps_js_1.tripSteps)(bought_cost_steps_js_1.BY_ERRAND), async (w) => {
    const x = await (0, bought_cost_days_js_1.expeditions)(w);
    const started = async (name, worth = '120') => {
        await x.fresh();
        const trip = await x.trip(name);
        const { request, line: wish } = await x.wish(trip, {}, { worth });
        const errand = await x.errand(trip, 'Ropes', {}, { asked_for_as: wish });
        return { trip, request, wish, errand };
    };
    await t.test('billed for two trips: nothing is to come', async () => {
        const { trip, wish } = await started('Alder');
        const birch = await x.trip('Birch');
        await x.note([
            { trip, wish, amount: '84', count: '6' },
            { trip: birch, wish, amount: '56', count: '4' },
        ]);
        // 84.00, never 84.00 and four more at 12.00: 100.80 instead of 144.00.
        const words = await x.home(trip);
        strict_1.default.match(words, /makes CAD 43\.20 less/u);
        strict_1.default.match(words, /is a cost of another record, so it is not counted/u);
        strict_1.default.doesNotMatch(words, /more is billed|still to come/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
    });
    await t.test('another unit is never topped up', async () => {
        for (const [name, count, measure] of [
            ['One lot', '1', 'lot'],
            ['No quantity', undefined, undefined],
        ]) {
            const { trip, wish } = await started(name, '150');
            await x.note([
                {
                    trip,
                    wish,
                    amount: '130',
                    ...(count && { count }),
                    ...(measure && { measure }),
                },
            ]);
            const words = await x.home(trip);
            strict_1.default.match(words, /what is still to come is not known/u, `${name}, said instead: ${words}`);
            strict_1.default.doesNotMatch(words, /CAD|makes/u, name);
            strict_1.default.deepEqual(await x.drafts(), [['144.00']], name);
        }
        // A unit is one however it is typed: 10 of 10 came, for 130.00.
        const same = await started('Capitals', '150');
        await x.note([
            {
                trip: same.trip,
                wish: same.wish,
                amount: '130',
                count: '10',
                measure: 'Pcs ',
            },
        ]);
        strict_1.default.match(await x.home(same.trip), /CAD 12\.00 more is billed/u);
        // As dear as the order or dearer: nothing is to come in any unit, and
        // that nobody knows how many it was is said.
        const { trip, wish } = await started('Whole lot');
        await x.note([{ trip, wish, amount: '135', count: '1', measure: 'lot' }]);
        const words = await x.home(trip);
        strict_1.default.match(words, /CAD 18\.00 more is billed/u);
        strict_1.default.match(words, /so more of it may still come/u);
    });
    await t.test('a part still to come is said with its amount', async () => {
        const { trip, wish } = await started('To come');
        await x.note([{ trip, wish, amount: '65', count: '5' }]);
        const words = await x.home(trip);
        strict_1.default.match(words, /Ropes on To come: CAD 60\.00 of it is still to come, at the order’s price\./u);
        strict_1.default.deepEqual(await x.issue(), ['144.00', '6.00']);
        await x.note([{ trip, wish, amount: '41', count: '3' }]);
        // 65.00, 41.00 and 2 pieces at 12.00: 130.00, 6.00 more than was billed.
        const row = await x.readyRow(trip);
        strict_1.default.equal(row?.amount, 'CAD 6.00');
        strict_1.default.match(row.says.join(' '), /CAD 24\.00 of it is still to come/u);
        await x.note([{ trip, wish, amount: '29', count: '2' }]);
        strict_1.default.doesNotMatch(await x.charge(trip), /still to come/u);
    });
    await t.test('“Ready to bill” keeps back what the press does', async () => {
        const { trip, wish } = await started('Kept back');
        await x.home(trip);
        await x.issue();
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        strict_1.default.equal(await x.ready(trip), 'CAD 18.00');
        await x.without(`${bought_cost_steps_js_1.NOTE}_read`, async () => {
            const row = await x.readyRow(trip);
            strict_1.default.ok(row, 'it says nothing of a trip with something to bill');
            strict_1.default.deepEqual([row.amount, row.untold, row.open], [null, true, true]);
        });
    });
    await t.test('not known is never said to be less', async () => {
        const { trip, wish } = await started('Not less');
        await x.home(trip);
        await x.issue();
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.charge(trip);
        strict_1.default.deepEqual(await x.issue(), ['18.00']);
        const other = await x.trip('Second');
        await x.errand(other, 'Ropes too', {}, { asked_for_as: wish });
        const words = await x.charge(trip);
        strict_1.default.match(words, /another line is linked to as well/u);
        strict_1.default.doesNotMatch(words, /came in lower|makes/u);
    });
    const { move } = (0, lines_mover_js_1.linesMover)(w.app.runtime, w.authored.documentGenerations.find(({ label }) => label === 'Move chosen lines').operationId, (id) => w.revision(bought_cost_steps_js_1.TRIP, id));
    await t.test('a line that moved keeps its supplier’s bill', async () => {
        const { trip, wish, errand } = await started('Old place');
        const there = await x.trip('New place');
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        strict_1.default.match(await move(trip, { lines: [errand], into: there }), /Moved/u);
        const words = await x.home(there);
        strict_1.default.match(words, /CAD 18\.00 more is billed/u);
        strict_1.default.doesNotMatch(words, /cost of another record/u);
        strict_1.default.deepEqual(await x.drafts(), [['144.00', '18.00']]);
        strict_1.default.equal((await w.linesOf(bought_cost_steps_js_1.ERRAND, trip)).length, 0);
    });
    await t.test('but none that came where it no longer stood', async () => {
        // Moved on Monday, billed on Tuesday: 6 pieces here and 4 there.
        const split = async (here, other, wish) => {
            await x.note([
                { trip: here, wish, amount: '84', count: '6' },
                { trip: other, wish, amount: '56', count: '4' },
            ]);
            const words = await x.home(here);
            strict_1.default.match(words, /makes CAD 43\.20 less/u);
            strict_1.default.match(words, /is a cost of another record/u);
            strict_1.default.doesNotMatch(words, /more is billed/u);
            strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
        };
        const first = await started('Written here');
        const meant = await x.trip('Meant for');
        await move(first.trip, { lines: [first.errand], into: meant });
        await split(meant, first.trip, first.wish);
        // Moved, and the move taken back: it stands where it stood.
        const back = await started('Back again');
        const away = await x.trip('Away');
        await move(back.trip, { lines: [back.errand], into: away });
        strict_1.default.match(await move(back.trip, { lines: [], into: 'back' }), /1 line/u);
        await split(back.trip, away, back.wish);
    });
    await t.test('billed on, then the supplier’s bill is void', async () => {
        const { trip, wish } = await started('Void later');
        const note = await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.home(trip);
        strict_1.default.deepEqual(await x.issue(), ['144.00', '18.00']);
        strict_1.default.equal(await x.ready(trip), null);
        strict_1.default.equal(await x.voided(bought_cost_steps_js_1.NOTE, note.id), 'done');
        const LESS = /Ropes.* has no supplier’s bill any more, which makes CAD 18\.00 less/u;
        strict_1.default.match(await x.charge(trip), LESS);
        const row = await x.readyRow(trip);
        strict_1.default.equal(row?.amount, null);
        strict_1.default.match(row.says.join(' '), LESS);
        await x.without(`${bought_cost_steps_js_1.NOTE}_read`, async () => {
            const said = (await x.readyRow(trip)).says.join(' ');
            strict_1.default.match(said, /was taken back after a difference/u);
            strict_1.default.doesNotMatch(said, /18|Ropes/u);
        });
        strict_1.default.deepEqual(await x.drafts(), []);
    });
    await t.test('a part given back is not billed again', async () => {
        const { trip, wish } = await started('Goodwill');
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.home(trip);
        await x.issue();
        await x.give('5');
        for (const press of ['first', 'second']) {
            const words = await x.charge(trip);
            strict_1.default.match(words, /Nothing new to bill/u, `${press}: ${words}`);
            strict_1.default.doesNotMatch(words, /credited|less/u, press);
            strict_1.default.deepEqual(await x.drafts(), [], press);
            strict_1.default.equal(await x.readyRow(trip), null, press);
        }
    });
    await t.test('what was credited in full counts as not billed', async () => {
        const { trip, wish } = await started('Credited');
        const note = await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.home(trip);
        await x.issue();
        strict_1.default.equal(await x.voided(bought_cost_steps_js_1.NOTE, note.id), 'done');
        // 5.00 of the 18.00 is given back: 13.00 is still charged for nothing.
        await x.give('5');
        strict_1.default.match(await x.charge(trip), /which makes CAD 13\.00 less/u);
        await x.give('13');
        strict_1.default.doesNotMatch(await x.charge(trip), /less/u);
        strict_1.default.equal(await x.readyRow(trip), null);
        // Billed by the supplier once more: the client owes the 18.00 again.
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        strict_1.default.equal(await x.ready(trip), 'CAD 18.00');
        const words = await x.charge(trip);
        strict_1.default.match(words, /CAD 18\.00 more is billed/u);
        strict_1.default.match(words, /CAD 18\.00 of what was billed more .* credited/u);
        strict_1.default.deepEqual(await x.issue(), ['18.00']);
        strict_1.default.match(await x.charge(trip), /Nothing new to bill/u);
        strict_1.default.equal(await x.ready(trip), null);
    });
    await t.test('agreed as one total since: the true reason', async () => {
        const PLAIN = bought_cost_steps_js_1.FIXED.replace('fixed_sum', 'plain');
        const { trip, wish, errand } = await started('Agreed since');
        await w.edit(bought_cost_steps_js_1.ERRAND, errand, { sort: PLAIN });
        await x.home(trip);
        await x.issue();
        await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.charge(trip);
        await x.issue();
        await w.move(bought_cost_steps_js_1.TRIP, trip, 'go_again');
        // Nobody makes it a total while a bill of it stands ...
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.edit(bought_cost_steps_js_1.ERRAND, errand, { sort: bought_cost_steps_js_1.FIXED })), /cannot change: it is on issued client bills/u);
        // ... but its owner can give the choice another meaning in Customize,
        // which leaves a line as this puts it.
        await relabel(w.pool, errand, PLAIN, bought_cost_steps_js_1.FIXED);
        const words = await x.home(trip);
        strict_1.default.match(words, /agreed as one total now.* makes CAD 18\.00 less/u);
        strict_1.default.doesNotMatch(words, /no supplier’s bill any more/u);
    });
    await t.test('a void beside an Issue: one of two true answers', async (r) => {
        const won = { issue: 0, void: 0 };
        for (let round = 0; round < 12; round += 1) {
            const { trip, wish } = await started(`Both ${String(round)}`);
            const note = await x.note([
                { trip, wish, amount: '135', count: '10' },
            ]);
            await x.home(trip);
            const issue = await x.toIssue();
            // First the one a moment ahead, then the other.
            const wait = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
            const lead = (round - 6) * 25;
            const [issued, voided] = await Promise.all([
                wait(lead).then(() => (0, proof2_repair_world_js_1.said)(issue())),
                wait(-lead).then(() => x.voided(bought_cost_steps_js_1.NOTE, note.id)),
            ]);
            strict_1.default.doesNotMatch(`${issued} ${voided}`, /40P01|deadlock/iu);
            strict_1.default.equal(voided, 'done');
            if (issued === 'done')
                won.issue += 1;
            else {
                won.void += 1;
                strict_1.default.match(issued, /openItem\.lineSourceChanged/u);
            }
            const words = await x.charge(trip);
            if (issued === 'done')
                strict_1.default.match(words, /makes CAD 18\.00 less/u);
            else
                strict_1.default.deepEqual(await x.drafts(), [['144.00']]);
        }
        r.diagnostic(`Issue was first ${String(won.issue)} times, the void ${String(won.void)}`);
    });
}));
/** One stored choice of a record, put as another; no page can do this. */
async function relabel(pool, recordId, from, to) {
    const { rows: tables } = await pool.query(`SELECT table_name AS name, '' AS at FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'archived_at'`);
    for (const { name } of tables) {
        const { rows } = await pool.query(`SELECT e.key AS at, '' AS name FROM north_star_module."${name}" r, jsonb_each_text(to_jsonb(r)) e
        WHERE r.record_id = $1 AND e.value = $2`, [recordId, from]);
        if (!rows[0])
            continue;
        const { rowCount } = await pool.query(`UPDATE north_star_module."${name}" SET "${rows[0].at}" = $1 WHERE record_id = $2`, [to, recordId]);
        strict_1.default.equal(rowCount, 1);
        return;
    }
    throw new Error('no such record');
}
