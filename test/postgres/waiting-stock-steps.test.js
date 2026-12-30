"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-215 (estimate 420 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, round 2: from which step lines wait is the
 * company's own word. A business that holds when a job is opened: its drafts
 * wait for nothing until its owner says so in Customize, and a person can let
 * go what was held of free stock at any step. A quote takes no stock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
const said = async (work) => {
    try {
        await work;
        return 'done';
    }
    catch (error) {
        return String(error.message);
    }
};
(0, node_test_1.default)('WAITING-STOCK-1: lines wait from the step the company says', { timeout: 900_000 }, async (t) => {
    const base = (0, part_for_record_designs_js_1.withoutOrderingFor)(true);
    await (0, postgres_js_1.withEphemeralPostgres)('waiting-stock-steps', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(base, (0, part_for_record_designs_js_1.orderingChange)(base), 'waiting-stock-steps', connection, pool);
        const s = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        const { bring, held } = s;
        try {
            await t.test('nothing said: a draft waits for nothing', async () => {
                const pump = await w.item('PUMP');
                const quote = await w.job('Quote of March', [[pump, '3']], true);
                await bring(pump, '3');
                strict_1.default.deepEqual(await held(quote), [0], 'a draft took stock though the company holds at Open');
                const agreed = await w.job('Agreed in June', [[pump, '3']]);
                strict_1.default.deepEqual(await held(quote, agreed), [0, 3]);
                await w.move(part_for_record_designs_js_1.JOB, agreed.recordId, 'cancel');
                strict_1.default.deepEqual(await held(quote), [0], 'a draft took what a cancelled record let go');
            });
            await t.test('said: from Draft on', async () => {
                await w.publish((0, part_for_record_designs_js_1.waitsChange)('Draft'));
                const seal = await w.item('SEAL');
                const k = await w.job('K', [[seal, '4']], true);
                const l = await w.job('L', [[seal, '4']], true);
                await bring(seal, '6');
                strict_1.default.deepEqual(await held(k, l), [4, 2]);
                // K is a draft: no move of it lets go, so a person does.
                strict_1.default.equal(await w.letGo(k.lines[0]), 1);
                strict_1.default.deepEqual(await held(k, l), [0, 4]);
                strict_1.default.match(await said(w.world.invoke(`${part_for_record_designs_js_1.JOB}_archive`, {
                    recordId: l.recordId,
                    expectedRevision: (await w.world.read(part_for_record_designs_js_1.JOB, l.recordId))
                        .revision,
                })), /Let them go on its page before archiving it\./u, 'the refusal names a way that is not there');
                // Opened, L keeps its 4, and a person can still let them go.
                await w.move(part_for_record_designs_js_1.JOB, l.recordId, 'open');
                strict_1.default.deepEqual(await held(k, l), [0, 4]);
                strict_1.default.equal(await w.letGo(l.lines[0]), 2);
                strict_1.default.deepEqual(await held(k, l), [0, 0]);
            });
            await t.test('what a move holds is let go by moves only', async () => {
                const belt = await w.item('BELT');
                await bring(belt, '2');
                const j = await w.job('Held by Open', [[belt, '2']]);
                strict_1.default.deepEqual(await held(j), [2]);
                strict_1.default.match(await said(w.letGo(j.lines[0])), /A hold is released by its own record, not here/u, 'a hold that a move made was let go on its page');
            });
            await t.test('a step where nothing is held is refused', async () => {
                strict_1.default.match(await said(w.publish((0, part_for_record_designs_js_1.waitsChange)('Cancelled'))), /Nothing is held for a record at Cancelled/u);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
