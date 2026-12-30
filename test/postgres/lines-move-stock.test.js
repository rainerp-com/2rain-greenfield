"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-762 (estimate 500 s)
/**
 * LINES-MOVE-1 on PostgreSQL, with stock in the books: what is held for a part
 * goes with it and the sum stays; what was taken stays where it was booked, to
 * the cent; the kept plan is kept anew for both.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const lines_move_stock_steps_js_1 = require("../helpers/lines-move-stock-steps.js");
const lines_move_stock_world_js_1 = require("../helpers/lines-move-stock-world.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
(0, node_test_1.default)('what is held goes with a line, and what was booked stays', (t) => (0, proof2_make_open_js_1.withMakeWorld)('lines-move-stock', lines_move_stock_steps_js_1.STOCK_MOVE_STEPS, async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const m = (0, lines_move_stock_world_js_1.stockMoves)(w);
    const entries = async () => (await w.pool.query('SELECT count(*)::text AS n FROM platform.ledger_entries')).rows[0].n;
    // Each case has goods of its own: none uses up what another counts on.
    let hose = '';
    const stock = async (many) => {
        hose = await w.item('HOSE');
        await (await w.buy([[hose, many, '7.25']])).receive();
    };
    /** Two tasks with 4 and 2 hoses, open: 6 held. */
    const two = async (name, open = true) => {
        const { id } = await w.job(name, [], {}, {}, false);
        const tasks = [await m.task(id, 1, 'Fit'), await m.task(id, 2, 'Test')];
        const parts = [
            await m.part(id, 1, hose, '4', tasks[0]),
            await m.part(id, 2, hose, '2', tasks[1]),
        ];
        if (open)
            await w.move(proof2_make_build_js_1.JOB, id, 'open');
        return { id, tasks, parts };
    };
    await t.test('4 and 2 held: 6 before, 6 after, on two records', async () => {
        await stock('20');
        const one = await two('H-1');
        const other = await two('H-2');
        strict_1.default.equal(await m.heldSum(one.id), 6);
        const choice = { lines: [one.tasks[1]], into: other.id };
        const shown = await m.review(one.id, choice);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.deepEqual(shown.rows, [
            ['Tasks 2 Test', 'Parts 2 Part 2 (2 held)', 'nothing'],
        ]);
        const books = [await w.ledger(), await entries()];
        strict_1.default.equal(await m.move(one.id, choice), 'Moved: 1 line to H-2.');
        strict_1.default.equal(await m.heldSum(one.id), 4, 'what is held for a line did not go with it');
        strict_1.default.equal(await m.heldSum(other.id), 8);
        strict_1.default.deepEqual([await w.ledger(), await entries()], books);
        // It is taken there, and relieves that very hold.
        await w.take(other.id);
        strict_1.default.equal(await m.heldSum(other.id), 0);
        strict_1.default.equal(await m.heldSum(one.id), 4);
        strict_1.default.equal(await m.move(one.id, { lines: [], into: 'back' }), 'Move chosen lines: Something has happened with a moved line since. Nothing was moved back. Move the lines by hand if you still want to.');
        await w.move(proof2_make_build_js_1.JOB, one.id, 'close');
        await w.move(proof2_make_build_js_1.JOB, other.id, 'close');
    });
    await t.test('a part that was taken stays with its cost; its task goes', async () => {
        await stock('20');
        const one = await two('T-1');
        await w
            .press(`${proof2_make_build_js_1.PART}_stock_draft_take`, {
            recordId: one.id,
            quantities: [{ lineId: one.parts[1], quantity: '1' }],
        })
            .then((made) => w.posted(`${proof2_make_build_js_1.PART}_stock_slip_take`, made.readBack.recordId));
        const choice = { lines: [one.tasks[1]], into: 'new', name: 'T-2' };
        const shown = await m.review(one.id, choice);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.deepEqual(shown.rows, [
            [
                'Tasks 2 Test',
                'nothing more',
                'Parts 2 Part 2: something was taken from stock for it (1 taken, CAD 7.25, and 1 still held for it)',
            ],
        ]);
        const books = [await w.ledger(), await entries()];
        strict_1.default.equal(await m.move(one.id, choice), 'Moved: 1 line to T-2.');
        strict_1.default.deepEqual([await w.ledger(), await entries()], books);
        strict_1.default.equal(await m.heldSum(one.id), 5);
        // W-1 can still be saved, and takes the rest.
        await w.edit(proof2_make_build_js_1.TASK, one.tasks[0], { task: 'Still here' });
        await w.take(one.id);
        await w.move(proof2_make_build_js_1.JOB, one.id, 'close');
    });
    await t.test('into a record that holds: 3 of 4 are free, 3 held, 1 short', async () => {
        await stock('20');
        const free = Number((await w.shelf(hose)).split(' / ')[0]);
        const eat = await w.job('E-0', [[hose, String(free - 3)]]);
        const other = await w.job('E-1', []);
        const draft = await w.job('E-2', [], {}, {}, false);
        const task = await m.task(draft.id, 1, 'Fit');
        await m.part(draft.id, 1, hose, '4', task);
        const choice = { lines: [task], into: other.id };
        const shown = await m.review(draft.id, choice);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.match(shown.rows[0][1], /Parts 1 Part 1 is 1 short there/u);
        strict_1.default.equal(await m.move(draft.id, choice), 'Moved: 1 line to E-1.');
        strict_1.default.equal(await m.heldSum(other.id), 3);
        await w.move(proof2_make_build_js_1.JOB, eat.id, 'close');
        await w.move(proof2_make_build_js_1.JOB, other.id, 'close');
    });
    await t.test('another place: not a place for these lines', async () => {
        await stock('20');
        const one = await two('P-1');
        const elsewhere = await w.outPlace();
        const other = await w.job('P-2', [], {}, { location: elsewhere });
        strict_1.default.match(await m.move(one.id, { lines: [one.tasks[0]], into: other.id }), /not open for these lines/u, 'held lines went to a record at another place');
        strict_1.default.equal(await m.heldSum(one.id), 6);
        await w.move(proof2_make_build_js_1.JOB, one.id, 'close');
    });
    await t.test('a slip that waits, on either record, stops it', async () => {
        await stock('20');
        const one = await two('S-1');
        const other = await two('S-2');
        await w.press(`${proof2_make_build_js_1.PART}_stock_draft_take`, { recordId: other.id });
        const choice = { lines: [one.tasks[0]], into: other.id };
        strict_1.default.match(await m.move(one.id, choice), /wait/iu, 'a line went into a record whose slip waits');
        strict_1.default.match(await m.move(other.id, { lines: [other.tasks[0]], into: one.id }), /a slip for it is waiting\. Nothing was moved\./u);
        strict_1.default.equal(await m.heldSum(one.id), 6);
    });
    await t.test('a take or a receipt at the same time', async () => {
        await stock('90');
        for (let round = 0; round < 3; round += 1) {
            const one = await two(`Q-${String(round)}`);
            const other = await two(`R-${String(round)}`);
            const more = await w.buy([[hose, '1', '7.25']]);
            const said = await Promise.all([
                m.move(one.id, { lines: [one.tasks[0]], into: other.id }),
                (0, proof2_make_world_js_1.refused)(w.take(one.id)),
                (0, proof2_make_world_js_1.refused)(more.receive()),
            ]);
            // Whoever is second reads what the first did, never a deadlock.
            strict_1.default.equal(said[2], 'done', said.join(' | '));
            strict_1.default.doesNotMatch(said.join(' '), /deadlock|40P01/iu);
            const held = (await m.heldSum(one.id)) + (await m.heldSum(other.id));
            // 12 were held; what was taken of them is not held any more.
            strict_1.default.ok([12, 10, 6].includes(held), `${String(held)} ${said.join(' | ')}`);
            await w.move(proof2_make_build_js_1.JOB, other.id, 'close');
        }
    });
    await t.test('the kept plans: together what was planned before the move', async () => {
        await stock('20');
        const one = await two('K-1');
        const plans = async (id) => (await w.pool.query(`SELECT coalesce((SELECT sum((l->>'minor')::numeric) FROM jsonb_array_elements(p.lines) l), 0)::text AS sum
                 FROM platform.cost_plans p WHERE p.record_id=$1 ORDER BY p.position`, [id])).rows.map(({ sum }) => (Number(sum) / 100).toFixed(2));
        const other = await w.job('K-2', []);
        strict_1.default.deepEqual(await plans(one.id), ['43.50']);
        strict_1.default.equal(await m.move(one.id, { lines: [one.tasks[1]], into: other.id }), 'Moved: 1 line to K-2.');
        strict_1.default.deepEqual(await plans(one.id), ['43.50', '29.00']);
        strict_1.default.deepEqual(await plans(other.id), ['0.00', '14.50']);
        // Into a new one and back, from the page of either of the two.
        for (const [name, from] of [
            ['K-3', 'old'],
            ['K-4', 'new'],
        ]) {
            const again = await two(name);
            await m.move(again.id, {
                lines: [again.tasks[1]],
                into: 'new',
                name: `${name} new`,
            });
            strict_1.default.deepEqual(await plans(again.id), ['43.50', '29.00']);
            const made = (await m.named(`${name} new`));
            const before = await plans(made);
            strict_1.default.match(await m.move(from === 'old' ? again.id : made, {
                lines: [],
                into: 'back',
            }), /^Moved: 1 line /u);
            strict_1.default.deepEqual(await plans(again.id), ['43.50', '29.00', '43.50'], 'the plan kept last is not of the lines that stand there');
            strict_1.default.deepEqual(await plans(made), before);
        }
    });
}));
