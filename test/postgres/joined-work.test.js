"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-652 (estimate 100 s)
/**
 * LAST-RULES-1 on PostgreSQL: an agreed extra joins open work, by set-up alone.
 * Its two steps, 3.00 hours, are typed once; one press takes them to the bench
 * that is open already, and the extra goes on showing planned, used and left.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const joined_work_steps_js_1 = require("../helpers/joined-work-steps.js");
const bought_cost_days_js_1 = require("../helpers/bought-cost-days.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const MOVE = `${proof_names_js_1.N}operation.${joined_work_steps_js_1.BENCH}_move_benches_lines_generate`;
(0, node_test_1.default)('an agreed extra joins open work', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('joined-work', joined_work_steps_js_1.JOINED_STEPS, async (w) => {
    await (0, bought_cost_days_js_1.openBooks)(w);
    await w.seat('manager', 'Ana');
    const customer = await w.party('Fern Theatre');
    const { move, review } = (0, lines_mover_js_1.linesMover)(w.app.runtime, MOVE, (id) => w.revision(joined_work_steps_js_1.BENCH, id));
    let made = 0;
    /** A wish at its own price, and a bench with its steps, typed once. */
    const wished = async (name, agreed, steps) => {
        const wish = await w.create(joined_work_steps_js_1.WISH, { name, currency: 'CAD' }, { customer });
        const price = await w.create(joined_work_steps_js_1.WISH_PRICE, { line_number: '1', what: name, agreed }, { parent: wish });
        const bench = await w.create(joined_work_steps_js_1.BENCH, { name }, { customer, wish });
        const ids = [];
        for (const [step, planned] of steps)
            ids.push(await w.create(joined_work_steps_js_1.STEP, { line_number: String((made += 1)), step, planned }, { parent: bench, for_the_wish: wish }));
        return { wish, price, bench, steps: ids };
    };
    const opened = async (one) => {
        await w.move(joined_work_steps_js_1.WISH, one.wish, 'agree');
        await w.move(joined_work_steps_js_1.BENCH, one.bench, 'open_the_bench');
    };
    /** Planned, used and left, as the wish says them. */
    const hours = async (wish) => {
        const values = await w.values(joined_work_steps_js_1.WISH, wish);
        return ['planned', 'used', 'left'].map((one) => Number(values[(0, proof_names_js_1.field)(`${joined_work_steps_js_1.WISH}_hours_${one}`)] ?? NaN).toFixed(2));
    };
    const stepsOn = async (bench) => (await w.linesOf(joined_work_steps_js_1.STEP, bench))
        .map(({ values }) => String(values[(0, proof_names_js_1.field)(`${joined_work_steps_js_1.STEP}_step`)]))
        .sort();
    // The time clock runs by the test's own instants, forward only.
    let last = Date.now() - 86_400_000;
    const clocked = async (step, minutes) => {
        const at = (instant) => w.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${new Date(instant).toISOString()}'::timestamptz $$`);
        await at((last += 60_000));
        const { entryId, revision } = (await w.press(`${joined_work_steps_js_1.STEP}_clock_in`, { recordId: step })).capabilityResult;
        await at((last += minutes * 60_000));
        await w.press(`${joined_work_steps_js_1.STEP}_clock_out`, {
            recordId: step,
            arguments: { entryId, entryRevision: revision },
        });
    };
    const main = await wished('Puppet king', '900', [['Carve', '2']]);
    await opened(main);
    await t.test('one that is not agreed is refused in words', async () => {
        const asked = await wished('Crown', '80', [['Gild', '1']]);
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(joined_work_steps_js_1.BENCH, asked.bench, 'open_the_bench')), /Crown is Asked|must be Agreed/u);
        strict_1.default.match(await move(asked.bench, { lines: asked.steps, into: main.bench }), /is not available in this record's current state/u);
        strict_1.default.deepEqual(await stepsOn(main.bench), ['Carve']);
        strict_1.default.deepEqual(await stepsOn(asked.bench), ['Gild']);
    });
    await t.test('one press, and the extra keeps its hours', async () => {
        const extra = await wished('Strings', '350', [
            ['Drill', '2'],
            ['Thread', '1'],
        ]);
        await opened(extra);
        strict_1.default.deepEqual(await hours(extra.wish), ['3.00', '0.00', '3.00']);
        const shown = await review(extra.bench, {
            lines: extra.steps,
            into: main.bench,
        });
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.match(await move(extra.bench, { lines: extra.steps, into: main.bench }), /Moved: 2 lines to Puppet king\./u);
        strict_1.default.deepEqual(await stepsOn(main.bench), ['Carve', 'Drill', 'Thread']);
        strict_1.default.deepEqual(await stepsOn(extra.bench), []);
        strict_1.default.deepEqual(await hours(extra.wish), ['3.00', '0.00', '3.00']);
        strict_1.default.deepEqual(await hours(main.wish), ['2.00', '0.00', '2.00']);
        // Clocked where it stands now, counted once, for the extra alone.
        await clocked(extra.steps[0], 90);
        await clocked(main.steps[0], 30);
        strict_1.default.deepEqual(await hours(extra.wish), ['3.00', '1.50', '1.50']);
        strict_1.default.deepEqual(await hours(main.wish), ['2.00', '0.50', '1.50']);
        const page = await w.page(`${joined_work_steps_js_1.WISH}_detail`, {
            record: extra.wish,
            [`${proof_names_js_1.N}parameter.${joined_work_steps_js_1.WISH}_get_legal_entity_scope`]: w.company,
        });
        for (const one of [
            /Hours planned 3(?:\.00)?\b/u,
            /Hours used 1\.50?\b/u,
            /Hours left 1\.50?\b/u,
        ])
            strict_1.default.match(page, one);
        // A clock ran: it is not taken back.
        strict_1.default.match(await move(extra.bench, { lines: [], into: 'back' }), /Something has happened with a moved line since/u);
        strict_1.default.equal((await stepsOn(main.bench)).length, 3);
    });
    await t.test('taken back, joined again, billed at its price', async () => {
        const extra = await wished('Bells', '350', [['Sew', '1']]);
        await opened(extra);
        const join = () => move(extra.bench, { lines: extra.steps, into: main.bench });
        await join();
        strict_1.default.match(await move(extra.bench, { lines: [], into: 'back' }), /1 line/u);
        strict_1.default.deepEqual(await stepsOn(extra.bench), ['Sew']);
        strict_1.default.deepEqual(await hours(extra.wish), ['1.00', '0.00', '1.00']);
        await join();
        // Its emptied bench is closed; the wish is in hand and can be billed.
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(joined_work_steps_js_1.WISH, extra.wish, 'take_in_hand')), /Bells is Open/u);
        await w.move(joined_work_steps_js_1.BENCH, extra.bench, 'close_as_joined');
        await w.move(joined_work_steps_js_1.WISH, extra.wish, 'take_in_hand');
        strict_1.default.equal(await w.state(joined_work_steps_js_1.WISH, extra.wish), 'in_hand');
        const bill = await w.press(`${joined_work_steps_js_1.WISH}_puppet_bills_generate`, {
            ...(await w.onRecord(joined_work_steps_js_1.WISH, extra.wish)),
            shares: [{ lineId: extra.price, upTo: '100' }],
        });
        const { documentId } = bill.capabilityResult;
        const [line, ...more] = await w.linesOf(`${joined_work_steps_js_1.BILL}_lines`, documentId);
        strict_1.default.equal(more.length, 0);
        strict_1.default.equal(Number(line.values[(0, proof_names_js_1.field)(`${joined_work_steps_js_1.BILL}_lines_amount`)]), 350);
        await w.edit(joined_work_steps_js_1.BILL, documentId, { document_date: (0, proof2_repair_shop_js_1.day)() });
        await w.post(`${joined_work_steps_js_1.BILL}_action_issue`, documentId);
        // Nothing is taken back any more, from either bench.
        for (const bench of [extra.bench, main.bench])
            strict_1.default.match(await move(bench, { lines: [], into: 'back' }), /moved on since|current state|no move of this record/u);
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(joined_work_steps_js_1.BENCH, extra.bench, 'open_it_again')), /Bells is In hand/u);
        strict_1.default.ok((await stepsOn(main.bench)).includes('Sew'));
        strict_1.default.deepEqual(await hours(extra.wish), ['1.00', '0.00', '1.00']);
    });
}));
