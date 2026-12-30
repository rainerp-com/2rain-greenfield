"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-563 (estimate 242 s)
/**
 * MAKE-STOCK-1: a supplier gives a part of an outside job back. Before the
 * finish it lowers what the goods cost. Once the cost is in stock no credit
 * takes it from the job a second time, in part or whole; after the finish is
 * undone it is accepted, and the next finish is cheaper by it. The customer's
 * invoice for the job is no cost.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('MAKE-STOCK-1: a supplier gives a part of the cost back', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('stock-finish-credit', async ({ connection, pool }) => {
        const base = (0, part_for_record_books_js_1.withCreditAndInvoice)((0, finish_world_js_1.finishBase)());
        const w = await (0, finish_world_js_1.finishWorld)('stock-finish-credit', connection, pool, (0, part_for_record_designs_js_1.changed)(base, (0, finish_world_js_1.finishChange)(base)));
        try {
            const set = await w.item('SET');
            const frame = await w.item('FRAME');
            await w.shelf([[set, '5', '80']]);
            const job = await w.making('Job 1', frame, '1', [[set, '1']]);
            await w.take(job.recordId);
            await w.outsideBill(job.recordId, '45');
            const credit = (amount) => w.drafted(part_for_record_books_js_1.OUTSIDE_CREDIT, { item: 'Back' }, { job: job.recordId }, amount);
            const issue = `northstar.app:operation.${part_for_record_books_js_1.OUTSIDE_CREDIT}_action_issue`;
            await w.posted(issue, await credit('5'));
            await w.issue(part_for_record_books_js_1.JOB_INVOICE, { item: 'Frame' }, { job: job.recordId }, '300');
            const finish = await w.finished(job.recordId, frame, '1');
            await w.putIn(finish);
            strict_1.default.deepEqual(await w.held(frame), ['1', '120.00']);
            const books = await w.ledger();
            strict_1.default.deepEqual([books[5000], books[6000]], ['0.00', '0.00']);
            const late = await credit('10');
            await strict_1.default.rejects(w.posted(issue, late), /already in stock|costInStock/u);
            strict_1.default.deepEqual(await w.ledger(), books, 'a credit was counted twice');
            await w.takeOut(await w.undone(finish, '1'));
            await w.posted(issue, late);
            const again = await w.finished(job.recordId, frame, '1');
            strict_1.default.match((await w.review(finish_world_js_1.IDS.finish, again)).summary, /at CAD 110\.00\./u);
            await w.putIn(again);
            strict_1.default.deepEqual(await w.held(frame), ['1', '110.00']);
            strict_1.default.deepEqual(await w.reconciled(), EVEN);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
