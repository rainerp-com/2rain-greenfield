"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-144 (estimate 481 s)
/**
 * MAKE-STOCK-1: the design is rolled back while finished goods stand in stock.
 * The design before it has no Finish and no undo. What was finished stays in
 * stock at its cost, the cost that went into it is still guarded by the
 * ledger, and with the change made again the same finish is undone to the cent.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('MAKE-STOCK-1: an older design keeps what was finished, and guards its cost', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('stock-finish-rollback', async ({ connection, pool }) => {
        const base = (0, finish_world_js_1.finishBase)();
        const change = (0, finish_world_js_1.finishChange)(base);
        const w = await (0, finish_world_js_1.finishSteps)(await (0, part_for_record_world_js_1.partForRecordService)(base, change, 'stock-finish-rollback', connection, pool), pool);
        try {
            const set = await w.item('SET');
            const frame = await w.item('FRAME');
            await w.shelf([[set, '5', '80']]);
            const job = await w.making('Job 1', frame, '1', [[set, '1']]);
            await w.take(job.recordId);
            const bill = await w.outsideBill(job.recordId, '45');
            const finish = await w.finished(job.recordId, frame, '1');
            await w.putIn(finish);
            strict_1.default.deepEqual(await w.held(frame), ['1', '125.00']);
            const before = await w.ledger();
            strict_1.default.equal((await w.service.rollback()).status, 'rolledBack');
            strict_1.default.deepEqual(await w.held(frame), ['1', '125.00']);
            strict_1.default.deepEqual(await w.ledger(), before);
            strict_1.default.deepEqual(await w.reconciled(), EVEN);
            await strict_1.default.rejects(w.voidBill(bill), /stockFinish\.costInStock/u, 'the cost in stock was given back under the older design');
            // Without the design there is no such document: refused, not guessed.
            await strict_1.default.rejects(w.review(finish_world_js_1.IDS.finish, finish));
            await strict_1.default.rejects(w.review(finish_world_js_1.IDS.undoFinish, finish));
            await w.publish(change);
            strict_1.default.equal((await w.world.read(finish_world_js_1.FINISHED, finish)).recordId, finish);
            await w.takeOut(await w.undone(finish, '1'));
            strict_1.default.deepEqual(await w.held(frame), ['0', '0.00']);
            const after = await w.ledger();
            strict_1.default.deepEqual([after[5000], after[6000]], ['80.00', '45.00']);
            await w.voidBill(bill);
            strict_1.default.equal((await w.ledger())[6000] ?? '0.00', '0.00');
            strict_1.default.deepEqual(await w.reconciled(), EVEN);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
