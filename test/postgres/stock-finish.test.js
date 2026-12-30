"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-432 (estimate 179 s)
/**
 * MAKE-STOCK-1: what a job made goes into stock at what the job cost. By hand,
 * for a frame of 4 bars at 12.50 and 1 kit at 30.00, with 45.00 of work done
 * outside:
 *
 * | step                    | stock  | cost of sales | expense | frame in stock |
 * | 4 bars, 1 kit arrive    |  80.00 |               |         |                |
 * | the job takes them      |   0.00 |         80.00 |         |                |
 * | the outside bill, 45.00 |   0.00 |         80.00 |   45.00 |                |
 * | the frame is finished   | 125.00 |          0.00 |    0.00 | 1 at 125.00    |
 * | undone                  |   0.00 |         80.00 |   45.00 |                |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
(0, node_test_1.default)('MAKE-STOCK-1: a finished frame goes into stock at what its job cost', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('stock-finish', async ({ connection, pool }) => {
        // Which lines a button makes may read what they link to in a rule.
        const raised = [];
        const { prototype } = module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter;
        const { executeRaisedCreate } = prototype;
        prototype.executeRaisedCreate = function (request, lines) {
            raised.push(lines.lines?.readsLinks ?? null);
            return executeRaisedCreate.call(this, request, lines);
        };
        const w = await (0, finish_world_js_1.finishWorld)('stock-finish', connection, pool);
        try {
            const bar = await w.item('BAR');
            const kit = await w.item('KIT');
            const frame = await w.item('FRAME');
            await w.shelf([
                [bar, '4', '12.5'],
                [kit, '1', '30'],
            ]);
            const job = await w.making('Job 1', frame, '1', [
                [bar, '4'],
                [kit, '1'],
            ]);
            await w.take(job.recordId);
            await w.outside(job.recordId, '45');
            const before = {
                1200: '0.00',
                2000: '-45.00',
                2100: '-80.00',
                5000: '80.00',
                6000: '45.00',
            };
            strict_1.default.deepEqual(await w.ledger(), before);
            let finish = '';
            await t.test('the person reads the cost, then it is there', async () => {
                // The button fills in what the job makes, how many and where.
                finish = await w.pressFinish(job.recordId);
                const read = await w.review(finish_world_js_1.IDS.finish, finish);
                strict_1.default.match(read.summary, /^1 Sample FRAME \(FRAME\) into MAIN at CAD 125\.00\. Job 1 holds CAD 125\.00 of cost\. Debit inventory CAD 125\.00; credit 5000 \(5000\) CAD 80\.00, 6000 \(6000\) CAD 45\.00, on Job 1\./u);
                strict_1.default.deepEqual(await w.ledger(), before, 'reading posted');
                await w.putIn(finish);
                strict_1.default.deepEqual(await w.ledger(), {
                    ...before,
                    1200: '125.00',
                    5000: '0.00',
                    6000: '0.00',
                });
                strict_1.default.deepEqual(await w.held(frame), ['1', '125.00']);
                strict_1.default.deepEqual(await w.held(bar), ['0', '0.00']);
                strict_1.default.deepEqual(await w.reconciled(), [
                    { difference: '0', first: null },
                ]);
            });
            await t.test('undone, the job holds its cost again', async () => {
                const undo = await w.pressUndo(finish);
                const read = await w.review(finish_world_js_1.IDS.undoFinish, undo);
                strict_1.default.match(read.summary, /^1 taken out of stock again, with the CAD 125\.00 they went in at\./u);
                await w.takeOut(undo);
                // Only the one line made from the job itself; the undo copies
                // lines, as every other button that makes lines does.
                strict_1.default.deepEqual(raised, [true, null]);
                strict_1.default.deepEqual(await w.ledger(), before);
                strict_1.default.deepEqual(await w.held(frame), ['0', '0.00']);
                strict_1.default.deepEqual(await w.reconciled(), [
                    { difference: '0', first: null },
                ]);
            });
        }
        finally {
            prototype.executeRaisedCreate = executeRaisedCreate;
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
