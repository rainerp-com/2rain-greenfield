"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-719 (estimate 420 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, two people at one job: "Complete" against
 * "Complete", against each bill button, Issue and the undo, on connections of
 * their own, in both orders. Whoever comes second reads a sentence; PostgreSQL
 * ends nobody, and everything is billed once.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const stage_bills_shop_js_1 = require("../helpers/stage-bills-shop.js");
const stage_bills_steps_js_1 = require("../helpers/stage-bills-steps.js");
const ROUNDS = 10;
(0, node_test_1.default)('two people bill one job', { timeout: 1_200_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('stage-bills-people', stage_bills_steps_js_1.SHOP, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    const b = (0, stage_bills_shop_js_1.billing)(w);
    /** What went wrong, in every cause: a lock PostgreSQL gave up is never one. */
    const outcome = async (run) => {
        try {
            await run;
            return 'done';
        }
        catch (error) {
            const said = [];
            for (let one = error; one; one = one.cause)
                said.push(`${String(one.code)} ${String(one)}`);
            strict_1.default.doesNotMatch(said.join('\n'), /40P01|deadlock/iu);
            return said.join('\n');
        }
    };
    const total = async () => (await b.bills())
        .filter(({ state }) => state !== 'void')
        .flatMap(({ lines }) => lines.map(({ amount }) => Number(amount)))
        .reduce((sum, one) => sum + one, 0)
        .toFixed(2);
    const stage = async (id) => {
        const reviewed = await b.review(proof_jobs_js_1.JOB, id, 'complete');
        return () => b.confirm(proof_jobs_js_1.JOB, 'complete', reviewed);
    };
    /** Both at once, the first a moment ahead, then the other way round. */
    const both = async (name, agreed, other, wanted) => {
        for (let round = 0; round < ROUNDS; round += 1) {
            const id = await b.pump(`${name} ${String(round)}`);
            await b.cost(id, 'Travel', '32');
            if (agreed)
                await b.cost(id, 'All', '150', 'agreed_total');
            const runs = [await stage(id), await other(id)];
            if (round % 2)
                runs.reverse();
            const first = outcome(runs[0]());
            await new Promise((resolve) => setTimeout(resolve, round * 8));
            const results = await Promise.all([first, outcome(runs[1]())]);
            strict_1.default.ok(results.includes('done'), results.join('\n---\n'));
            // Whoever was refused presses again, and nothing is billed twice.
            const { values } = await w.world.read(proof_jobs_js_1.JOB, id);
            if (JSON.stringify(values).includes(`state.${proof_jobs_js_1.JOB}_open`))
                await b.complete(id);
            strict_1.default.equal(await total(), wanted, `${name}, round ${String(round)}`);
        }
    };
    const button = (operation) => async (id) => () => w.button(id, operation);
    await t.test('the same action twice', () => both('Twice', false, stage, '214.00'));
    await t.test('and “Bill costs”', () => both('Costs', false, button(stage_bills_shop_js_1.COSTS), '214.00'));
    await t.test('and “Bill time”', () => both('Time', false, button(w.TIME), '214.00'));
    await t.test('and “Bill what was taken”', () => both('Taken', false, button(w.TAKEN), '214.00'));
    await t.test('with an agreed total: 150.00, whoever is first', async () => {
        await both('Total', true, stage, '150.00');
        await both('Total time', true, button(w.TIME), '150.00');
        await both('Total costs', true, button(stage_bills_shop_js_1.COSTS), '150.00');
    });
    await t.test('Issue of a draft of the work it covers', async () => {
        for (let round = 0; round < ROUNDS; round += 1) {
            const id = await b.pump(`Issue ${String(round)}`);
            const { draft } = await w.bill(id);
            await b.cost(id, 'All', '150', 'agreed_total');
            const run = await stage(id);
            const results = await Promise.all([
                outcome(run()),
                outcome(w.issue(proof_jobs_js_1.BILL, draft)),
            ]);
            strict_1.default.ok(results.includes('done'), results.join('\n---\n'));
            // Never both: the 182.00 is not issued beside an agreed total.
            strict_1.default.equal((await b.bills()).filter(({ state }) => state === 'issued').length, 0);
            const { values } = await w.world.read(proof_jobs_js_1.JOB, id);
            if (JSON.stringify(values).includes(`state.${proof_jobs_js_1.JOB}_open`))
                await b.complete(id);
            strict_1.default.equal(await total(), '150.00');
        }
    });
    await t.test('the undo and a bill button', async () => {
        for (let round = 0; round < ROUNDS; round += 1) {
            const id = await b.pump(`Undo ${String(round)}`);
            await b.cost(id, 'Travel', '32');
            await b.complete(id);
            const reviewed = await b.review(proof_jobs_js_1.JOB, id, 'undo_complete');
            strict_1.default.ok(reviewed.grant, b.words(reviewed));
            const runs = [
                () => b.confirm(proof_jobs_js_1.JOB, 'undo_complete', reviewed),
                () => w.button(id, stage_bills_shop_js_1.COSTS),
            ];
            if (round % 2)
                runs.reverse();
            await Promise.all(runs.map((run) => outcome(run())));
            const { values } = await w.world.read(proof_jobs_js_1.JOB, id);
            if (JSON.stringify(values).includes(`state.${proof_jobs_js_1.JOB}_open`))
                await b.complete(id);
            strict_1.default.equal(await total(), '214.00');
        }
    });
}));
