"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-781 (estimate 300 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, a repair shop: "Complete" prepares the bill in
 * the same yes. What is still to bill, each once; an agreed total of 150.00
 * stands for 214.00 of lines, parts and hours; 18.00 more when outside work
 * came in at 135.00 instead of 120.00; and "Reopen" takes the draft back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_stock_steps_js_1 = require("../helpers/proof2-repair-stock-steps.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const stage_bills_shop_js_1 = require("../helpers/stage-bills-shop.js");
const stage_bills_steps_js_1 = require("../helpers/stage-bills-steps.js");
(0, node_test_1.default)('a job that is completed prepares its bill', { timeout: 900_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('stage-bills-shop', stage_bills_steps_js_1.SHOP, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    const b = (0, stage_bills_shop_js_1.billing)(w);
    await t.test('all that is still to bill, on one draft, once', async () => {
        const id = await b.pump('All of it');
        await b.cost(id, 'Travel', '32');
        const said = await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['128.00', '54.00', '32.00']], said);
        strict_1.default.equal((await b.bills())[0].state, 'draft');
        // Undone, nothing is left; done again, the same once more.
        strict_1.default.match(await b.undone(id), /The draft bill it made is removed/u);
        strict_1.default.deepEqual(await b.amounts(), []);
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['128.00', '54.00', '32.00']]);
    });
    await t.test('billed before by a button: only the rest', async () => {
        const id = await b.pump('Billed in part');
        const { draft } = await w.bill(id);
        strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, draft), '182.00');
        await b.cost(id, 'Travel', '32');
        await b.complete(id);
        strict_1.default.deepEqual((await b.amounts()).sort(), [
            ['128.00', '54.00'],
            ['32.00'],
        ]);
        // What was issued before is not touched by the undo.
        await b.undone(id);
        strict_1.default.deepEqual(await b.amounts(), [['128.00', '54.00']]);
    });
    await t.test('150.00 agreed for 214.00 of work is 150.00', async () => {
        const id = await b.pump('Agreed');
        await b.cost(id, 'Travel', '32');
        await b.cost(id, 'All of the job', '150', 'agreed_total');
        const said = await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['150.00']], said);
        strict_1.default.match(said, /Travel on Agreed is covered by “All of the job”/u);
        strict_1.default.match(said, /has an agreed total \(“All of the job”\)/u);
        // Whichever button is pressed by itself: nothing beside it.
        for (const button of [w.TAKEN, w.TIME, stage_bills_shop_js_1.COSTS])
            strict_1.default.match(await w.said(w.button(id, button)), /has an agreed total|Nothing new to bill/u);
        const [bill] = await b.bills();
        strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, bill.id), '150.00');
        // Issued: the undo names the bill, and nothing is undone.
        const back = await b.review(proof_jobs_js_1.JOB, id, 'undo_complete');
        strict_1.default.equal(back.grant ?? null, null);
        strict_1.default.match(b.words(back), /was issued since, on \S+\. Void that bill/u);
        // Opened again: half an hour more is covered, an extra comes on top.
        await b.reopen(id);
        await w.clocked(id, 30);
        await b.cost(id, 'A new hose', '32', 'extra');
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['150.00'], ['32.00']]);
    });
    await t.test('an extra on top: 150.00 and 32.00', async () => {
        const id = await b.pump('Extra');
        await b.cost(id, 'All of the job', '150', 'agreed_total');
        await b.cost(id, 'A second visit', '32', 'extra');
        await b.cost(id, 'Our own rag', '5', 'ours');
        const said = await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['150.00', '32.00']], said);
        strict_1.default.match(said, /Our own rag on Extra is marked as never billed/u);
    });
    await t.test('0.00 agreed is 0.00; not filled in is said', async () => {
        const id = await b.pump('Goodwill');
        await b.cost(id, 'Goodwill', '0', 'agreed_total');
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), []);
        const other = await b.pump('Not filled in');
        await b.cost(other, 'All of the job', null, 'agreed_total');
        strict_1.default.match(await b.complete(other), /it has no amount yet/u);
        strict_1.default.deepEqual(await b.amounts(), []);
    });
    await t.test('two totals on one job are refused, both named', async () => {
        const id = await b.pump('Two');
        await b.cost(id, 'First', '150', 'agreed_total');
        strict_1.default.match(await w.said(b.cost(id, 'Second', '180', 'agreed_total')), /“First” and “Second” are both marked/u);
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['150.00']]);
    });
    await t.test('billed before it was agreed is named by number', async () => {
        const id = await b.pump('Too late');
        const { draft } = await w.bill(id);
        strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, draft), '182.00');
        await b.cost(id, 'All of the job', '150', 'agreed_total');
        const reviewed = await b.review(proof_jobs_js_1.JOB, id, 'complete');
        strict_1.default.equal(reviewed.grant ?? null, null);
        strict_1.default.match(b.words(reviewed), /a part of that is billed on \S+ already\. Void \S+ first/u);
        strict_1.default.equal(await w.voided(proof_jobs_js_1.BILL, draft), 'done');
        await b.complete(id);
        strict_1.default.deepEqual((await b.bills())
            .filter(({ state }) => state === 'draft')
            .map(({ lines }) => lines.map(({ amount }) => amount)), [['150.00']]);
    });
    await t.test('a covered draft is not issued beside the total', async () => {
        const id = await b.pump('Draft first');
        const { draft } = await w.bill(id);
        await b.cost(id, 'All of the job', '150', 'agreed_total');
        await strict_1.default.rejects(w.issue(proof_jobs_js_1.BILL, draft));
        await b.complete(id);
        strict_1.default.deepEqual((await b.amounts()).filter((one) => one.length), [['150.00']]);
    });
    await t.test('135.00 instead of 120.00, plus 20 %: 18.00 more', async () => {
        const { id } = await w.job('Outside', []);
        await b.fresh();
        const line = await b.cost(id, 'Welding', '144', undefined, {
            expected: '120',
        });
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['144.00']]);
        const cameIn = async (paid) => {
            await b.reopen(id);
            await w.edit(proof2_repair_stock_steps_js_1.COST, line, { came_in_at: paid });
            return b.complete(id);
        };
        // The 144.00 is a draft: the difference stands beside it, not in it.
        strict_1.default.match(await cameIn('135'), /CAD 18\.00 more is billed/u);
        strict_1.default.deepEqual(await b.amounts(), [['144.00', '18.00']]);
        const [first] = await b.bills();
        const difference = first.lines[1].text.join(' ');
        strict_1.default.match(difference, /Welding, difference/u);
        strict_1.default.doesNotMatch(difference, /135|120|20 ?%/u);
        strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, first.id), '162.00');
        await b.fresh();
        // 140.00 makes 168.00: 6.00 more, on a bill of its own, once.
        await cameIn('140');
        strict_1.default.deepEqual(await b.amounts(), [['6.00']]);
        await b.reopen(id);
        await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['6.00']]);
        strict_1.default.equal(await w.issue(proof_jobs_js_1.BILL, (await b.bills())[0].id), '6.00');
        // 130.00 makes 156.00: 12.00 less, said and never taken off by itself.
        strict_1.default.match(await cameIn('130'), /came in lower than expected, which makes CAD 12\.00 less/u);
        strict_1.default.deepEqual(await b.amounts(), [['6.00']]);
    });
    await t.test('a price of somebody’s own makes no difference', async () => {
        const { id } = await w.job('Own price', []);
        await b.fresh();
        await b.cost(id, 'Filled again', '162', undefined, {
            expected: '120',
            came_in_at: '135',
        });
        await b.cost(id, 'Not expected', '144', undefined, {
            came_in_at: '135',
        });
        const said = await b.complete(id);
        strict_1.default.deepEqual(await b.amounts(), [['162.00', '144.00']]);
        strict_1.default.match(said, /Filled again on Own price came in at another cost/u);
    });
    await t.test('a mark is held once its line is billed', async () => {
        const { id } = await w.job('Held', []);
        await b.fresh();
        const line = await b.cost(id, 'All of the job', '150', 'agreed_total');
        await b.complete(id);
        const [bill] = await b.bills();
        await w.issue(proof_jobs_js_1.BILL, bill.id);
        // Open again, the line may be changed, but not what it was billed as.
        await b.reopen(id);
        await w.edit(proof2_repair_stock_steps_js_1.COST, line, { came_in_at: '100' });
        strict_1.default.match(await w.said(w.edit(proof2_repair_stock_steps_js_1.COST, line, { kind: (0, stage_bills_steps_js_1.kind)('ordinary') })), /bill|invoice/iu);
    });
}));
