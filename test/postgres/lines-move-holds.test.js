"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-756 (estimate 230 s)
/**
 * LINES-MOVE-1 on PostgreSQL, the code review of slice 1: what a move adds to a
 * hold is let go when it is taken back, and a record that does not hold yet
 * holds only what came with its line.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const lines_move_stock_steps_js_1 = require("../helpers/lines-move-stock-steps.js");
const lines_move_stock_world_js_1 = require("../helpers/lines-move-stock-world.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
(0, node_test_1.default)('a hold goes along and comes back as it was', (t) => (0, proof2_make_open_js_1.withMakeWorld)('lines-move-holds', lines_move_stock_steps_js_1.STOCK_MOVE_STEPS, async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const m = (0, lines_move_stock_world_js_1.stockMoves)(w);
    let hose = '';
    const stock = async (many) => {
        hose = await w.item('HOSE');
        await (await w.buy([[hose, many, '7.25']])).receive();
    };
    /** Two tasks with 4 and 2 hoses, open: 6 held. */
    const two = async (name) => {
        const { id } = await w.job(name, [], {}, {}, false);
        const tasks = [await m.task(id, 1, 'Fit'), await m.task(id, 2, 'Test')];
        const parts = [
            await m.part(id, 1, hose, '4', tasks[0]),
            await m.part(id, 2, hose, '2', tasks[1]),
        ];
        await w.move(proof2_make_build_js_1.JOB, id, 'open');
        return { id, tasks, parts };
    };
    await t.test('from a quote and back: 0 held and 3 free, 3 and 0, 0 and 3', async () => {
        await stock('3');
        /** Free for whoever comes next: held by a work order of its own. */
        const free = async (name, all) => {
            const next = await w.job(name, [], {}, {}, false);
            const task = await m.task(next.id, 1, 'Next');
            await m.part(next.id, 1, hose, all, task);
            const said = await (0, proof2_make_world_js_1.refused)(w.move(proof2_make_build_js_1.JOB, next.id, 'open'));
            const has = await m.heldSum(next.id);
            if (said === 'done')
                await w.move(proof2_make_build_js_1.JOB, next.id, 'close');
            return said === 'done' ? has : 0;
        };
        const order = await w.job('F-1', []);
        const quote = await w.job('F-2', [], {}, {}, false);
        const task = await m.task(quote.id, 1, 'Fit');
        await m.part(quote.id, 1, hose, '4', task);
        strict_1.default.equal(await m.heldSum(quote.id), 0);
        strict_1.default.equal(await free('F-3', '3'), 3);
        strict_1.default.equal(await m.move(quote.id, { lines: [task], into: order.id }), 'Moved: 1 line to F-1.');
        strict_1.default.equal(await m.heldSum(order.id), 3);
        strict_1.default.equal(await free('F-4', '1'), 0);
        const back = { lines: [], into: 'back' };
        const shown = await m.review(quote.id, back);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.match(shown.rows[0][1], /back to F-2, and 3 held for Parts 1 Part 1 since the move is let go/u);
        strict_1.default.equal(await m.move(quote.id, back), 'Moved: 1 line from F-1.');
        strict_1.default.equal(await m.heldSum(order.id), 0);
        strict_1.default.equal(await m.heldSum(quote.id), 0, 'a quote went on holding what the move had held');
        strict_1.default.equal(await free('F-5', '3'), 3);
        await w.move(proof2_make_build_js_1.JOB, order.id, 'close');
    });
    await t.test('4 held go into a new draft: 4 held, not 10, and it can be edited', async () => {
        await stock('20');
        const one = await two('V-1');
        strict_1.default.equal(await m.move(one.id, {
            lines: [one.tasks[0]],
            into: 'new',
            name: 'V-2',
        }), 'Moved: 1 line to V-2.');
        const draft = (await m.named('V-2'));
        strict_1.default.equal(await m.heldSum(one.id), 2);
        strict_1.default.equal(await m.heldSum(draft), 4);
        const more = await m.task(draft, 2, 'More');
        await m.part(draft, 2, hose, '6', more);
        strict_1.default.equal(await m.heldSum(draft), 4, 'a draft began to hold for every line that is saved in it');
        await w.edit(proof2_make_build_js_1.PART, one.parts[0], { needed: '3' });
        strict_1.default.equal(await m.heldSum(draft), 3);
        // Opened, it holds for all of its lines: 3 and 6.
        await w.move(proof2_make_build_js_1.JOB, draft, 'open');
        strict_1.default.equal(await m.heldSum(draft), 9);
        // Back where an action placed it, a hold is that action's again.
        const again = await two('V-3');
        await m.move(again.id, {
            lines: [again.tasks[0]],
            into: 'new',
            name: 'V-4',
        });
        await m.move(again.id, { lines: [], into: 'back' });
        strict_1.default.equal(await m.heldSum(again.id), 6);
        strict_1.default.match(await (0, proof2_make_world_js_1.refused)(w.edit(proof2_make_build_js_1.PART, again.parts[0], { needed: '3' })), /Release the hold before changing the lines/u);
        for (const id of [one.id, draft, again.id])
            await w.move(proof2_make_build_js_1.JOB, id, 'close');
    });
}));
