"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-783 (estimate 420 s)
/**
 * BATCH-279: STAGE-BILLS-1 with LINES-MOVE-1. 150.00 is agreed for 214.00 of
 * work. No line leaves that job, for it would be billed beside the total on the
 * other one; the total itself stays; and no line comes in, for it would never
 * be billed; the same for goodwill of 0.00. A clock that runs under that total
 * bills nothing. And two people at one moment, whoever is first: an action that
 * closes a job against a move of its lines, and against its undo.
 * Jobs of a repair shop are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const batch_279_lines_js_1 = require("../helpers/batch-279-lines.js");
const lines_mover_js_1 = require("../helpers/lines-mover.js");
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_stock_steps_js_1 = require("../helpers/proof2-repair-stock-steps.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const stage_bills_shop_js_1 = require("../helpers/stage-bills-shop.js");
const stage_bills_steps_js_1 = require("../helpers/stage-bills-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const STEPS = [
    ...stage_bills_steps_js_1.SHOP,
    {
        name: 'Other costs go to another job',
        draft: (authored) => (0, batch_279_lines_js_1.movingDraft)(authored, (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), (0, proof_names_js_1.relation)(`${proof2_repair_stock_steps_js_1.COST}_parent`)),
    },
];
const STANDS = /the agreed price “All of the job” stands for all of it/u;
(0, node_test_1.default)('BATCH-279: no line leaves or joins work that has an agreed total', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('batch-279-stage-totals', STEPS, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    const b = (0, stage_bills_shop_js_1.billing)(w);
    const { move, review, confirm } = (0, lines_mover_js_1.linesMover)(w.app.runtime, (0, batch_279_lines_js_1.movingButton)((0, three_in_one_setup_js_1.composeSteps)(STEPS).authored, proof_jobs_js_1.JOB), (id) => world.revision(proof_jobs_js_1.JOB, id));
    for (const [name, total, bills] of [
        ['Agreed', '150', [['150.00'], ['80.00']]],
        ['Goodwill', '0', [['80.00']]],
    ])
        await t.test(`${total}.00 agreed for 214.00 of work`, async () => {
            const agreed = await b.pump(name);
            const travel = await b.cost(agreed, 'Travel', '32');
            const all = await b.cost(agreed, 'All of the job', total, 'agreed_total');
            const { id: other } = await w.job(`Other ${name}`, []);
            const lift = await b.cost(other, 'Lift', '80');
            // Nothing is offered on the page of the agreed job ...
            const shown = await review(agreed);
            strict_1.default.equal(shown?.kind, 'refused');
            strict_1.default.match(JSON.stringify(shown), STANDS);
            // ... and a choice that is sent all the same moves nothing.
            for (const line of [travel, all])
                strict_1.default.match(await move(agreed, { lines: [line], into: other }), STANDS);
            strict_1.default.match(await move(other, { lines: [lift], into: agreed }), STANDS);
            await b.complete(agreed);
            await b.complete(other);
            strict_1.default.deepEqual(await b.amounts(), bills);
        });
    await t.test('a clock that runs under a total bills nothing', async () => {
        const id = await b.pump('Running');
        await b.cost(id, 'All of the job', '150', 'agreed_total');
        const entry = await w.clockIn(id);
        const said = await b.complete(id);
        strict_1.default.match(said, /One clock is still running; that total stands for its time as well\./u);
        await w.clockOut(id, entry, 30);
        await b.reopen(id);
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['150.00']], said);
    });
    /** Done, or what was said; PostgreSQL never ends one of them. */
    const outcome = async (run) => {
        const said = [];
        try {
            said.push(JSON.stringify(await run));
        }
        catch (error) {
            for (let one = error; one; one = one.cause)
                said.push(`${String(one.code)} ${String(one)}`);
        }
        strict_1.default.doesNotMatch(said.join('\n'), /40P01|deadlock/iu);
    };
    const together = async (round, runs) => {
        const [first, second] = round % 2 ? [...runs].reverse() : runs;
        const one = outcome(first());
        await new Promise((resolve) => setTimeout(resolve, round * 10));
        await Promise.all([one, outcome(second())]);
    };
    const finished = async (...ids) => {
        for (const id of ids)
            if (JSON.stringify((await w.world.read(proof_jobs_js_1.JOB, id)).values).includes(`state.${proof_jobs_js_1.JOB}_open`))
                await b.complete(id);
        return (await b.amounts())
            .flat()
            .reduce((sum, amount) => sum + Number(amount), 0)
            .toFixed(2);
    };
    await t.test('closed while its line leaves: billed once', async () => {
        for (let round = 0; round < 8; round += 1) {
            const from = await b.pump(`Leaves ${String(round)}`);
            const travel = await b.cost(from, 'Travel', '32');
            await b.cost(from, 'Lift', '80');
            const { id: into } = await w.job(`Comes ${String(round)}`, []);
            const choice = { lines: [travel], into };
            const shown = await review(from, choice);
            strict_1.default.equal(shown?.kind, 'preview');
            const at = await world.revision(proof_jobs_js_1.JOB, from);
            const read = shown.kind === 'preview' ? String(shown.carries?.read) : '';
            const reviewed = await b.review(proof_jobs_js_1.JOB, from, 'complete');
            await together(round, [
                () => b.confirm(proof_jobs_js_1.JOB, 'complete', reviewed),
                () => confirm(from, choice, read, { at }),
            ]);
            // 54.00 + 128.00 + 80.00 + 32.00, on whichever job the 32.00 is.
            strict_1.default.equal(await finished(from, into), '294.00');
        }
    });
    await t.test('closed again while it is undone: billed once', async () => {
        for (let round = 0; round < 8; round += 1) {
            const id = await b.pump(`Undone ${String(round)}`);
            await b.complete(id);
            const reviewed = await b.review(proof_jobs_js_1.JOB, id, 'undo_complete');
            strict_1.default.ok(reviewed.grant, b.words(reviewed));
            await together(round, [
                () => b.confirm(proof_jobs_js_1.JOB, 'undo_complete', reviewed),
                async () => {
                    const again = await b.review(proof_jobs_js_1.JOB, id, 'complete');
                    return again.grant
                        ? b.confirm(proof_jobs_js_1.JOB, 'complete', again)
                        : b.words(again);
                },
            ]);
            strict_1.default.equal(await finished(id), '182.00');
        }
    });
}));
