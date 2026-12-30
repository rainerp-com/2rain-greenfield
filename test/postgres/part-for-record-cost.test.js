"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-496 (estimate 209 s)
/**
 * PART-FOR-JOB-1 on PostgreSQL: the cost of what is bought for a record
 * reaches it once. By hand:
 *
 * | step                                 | stock | not billed | job cost |
 * | 2 to the shelf at 10.00              | 20.00 |      20.00 |     0.00 |
 * | 2 for the job at 16.00               | 52.00 |      52.00 |     0.00 |
 * | the job takes 2 at the average 13.00 | 26.00 |      52.00 |    26.00 |
 * | the supplier bills the 2 at 16.00    | 26.00 |      20.00 |    26.00 |
 * | an outside repair of 45.00 is billed | 26.00 |      20.00 |    71.00 |
 *
 * The purchase and its bill never reach the job beside the take.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
(0, node_test_1.default)('PART-FOR-JOB-1: what is bought for a record costs it once', { timeout: 900_000 }, async () => {
    const authored = (0, part_for_record_books_js_1.withCreditAndInvoice)((0, part_for_record_books_js_1.withBills)((0, part_for_record_designs_js_1.withOrderingFor)(true)));
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-cost', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'part-for-record-cost', connection, pool);
        try {
            const { ledger, drafted, issue } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
            const part = await w.item('PART');
            const job = await w.job('Job 1', [[part, '2']], true);
            const jobCost = async () => {
                const pl = (await w.world.read(part_for_record_designs_js_1.JOB, job.recordId))
                    .costObjectProfitAndLoss;
                strict_1.default.equal(pl?.status, 'available', JSON.stringify(pl));
                return pl.totals[0]?.cost ?? '0.00';
            };
            const shelf = await w.order('Shelf', [{ item: part, quantity: '2' }]);
            await w.receive(await w.arrival('Shelf truck', shelf.recordId, [
                {
                    item: part,
                    quantity: '2',
                    origin: shelf.lines[0],
                    cost: '10',
                },
            ]));
            strict_1.default.deepEqual(await ledger(), { 1200: '20.00', 2100: '-20.00' });
            const order = await w.order('Order 1', [
                { item: part, quantity: '2', for: job.lines[0], rate: '16' },
            ]);
            const truck = await w.arrival('Truck 1', order.recordId, [
                { item: part, quantity: '2', origin: order.lines[0], cost: '16' },
            ]);
            await w.receive(truck);
            strict_1.default.equal(await w.heldFor(job.lines[0]), 2);
            strict_1.default.equal(await jobCost(), '0.00', 'the purchase cost the job');
            // Opening the job holds what it needs: it has it already.
            await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'open');
            strict_1.default.equal(await w.heldFor(job.lines[0]), 2, 'opening held the part a second time');
            await w.confirmTake(await w.takeSlip(job.recordId));
            strict_1.default.equal(await w.heldFor(job.lines[0]), 0);
            const taken = {
                1200: '26.00',
                2100: '-52.00',
                5000: '26.00',
            };
            strict_1.default.deepEqual(await ledger(), taken);
            strict_1.default.equal(await jobCost(), '26.00');
            const arrived = (await w.world.list(`${part_for_record_designs_js_1.ns}query.${part_for_record_designs_js_1.ARRIVAL}_lines_list`, {
                parentScope: {
                    recordId: truck,
                    relationId: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ARRIVAL}_lines_parent`),
                },
            }))[0].recordId;
            await issue(part_for_record_books_js_1.BILL, { description: 'Parts', billed: '2', price: '16', unit: 'EA' }, {
                request: order.lines[0],
                delivery: arrived,
                product: part,
            }, '32');
            strict_1.default.deepEqual(await ledger(), {
                ...taken,
                2000: '-32.00',
                2100: '-20.00',
            });
            strict_1.default.equal(await jobCost(), '26.00', 'the bill for the part cost the job a second time');
            // Never in stock: work done outside, billed with the job named.
            await issue(part_for_record_books_js_1.OUTSIDE, { item: 'Outside repair' }, { job: job.recordId }, '45');
            strict_1.default.deepEqual(await ledger(), {
                ...taken,
                2000: '-77.00',
                2100: '-20.00',
                6000: '45.00',
            });
            strict_1.default.equal(await jobCost(), '71.00', 'the outside repair does not cost the job exactly once');
            // A bill whose line names the job and the order line that is for a
            // line of that job: 2 at 16.00 were taken, and would cost it again.
            const books = await ledger();
            await strict_1.default.rejects(issue(part_for_record_books_js_1.OUTSIDE, { item: 'The part again' }, { job: job.recordId, ordered_as: order.lines[0] }, '32'), /Line 1 of this bill would cost Job 1 a second time\. Its goods were ordered for Job 1 on Order 1 and cost it when they are taken from stock\. Take Job 1 off this line, or, when the line is another cost of Job 1, such as freight, take the order line off it instead\. Then issue the bill again\./u, 'the bill costs the job what its take cost already');
            strict_1.default.deepEqual(await ledger(), books);
            strict_1.default.equal(await jobCost(), '71.00');
            // For the shelf, or for work that is never in stock, it is the cost.
            const weld = await w.item('WELD', {
                inventory_policy: `${part_for_record_designs_js_1.ns}option.item_inventory_policy_non_stocked`,
            });
            const other = await w.job('Job 2', [[weld, '1']], true);
            const service = await w.order('Order 2', [
                { item: weld, quantity: '1', for: other.lines[0], rate: '5' },
            ]);
            await issue(part_for_record_books_js_1.OUTSIDE, { item: 'Welding' }, { job: other.recordId, ordered_as: service.lines[0] }, '5');
            await issue(part_for_record_books_js_1.OUTSIDE, { item: 'Freight' }, { job: job.recordId, ordered_as: shelf.lines[0] }, '4');
            strict_1.default.equal(await jobCost(), '75.00');
            // BATCH-260. The way the refusal names works to its end: freight on
            // the job's own order line, without that line, is billed.
            const freight = { item: 'Freight for the part' };
            await strict_1.default.rejects(issue(part_for_record_books_js_1.OUTSIDE, freight, { job: job.recordId, ordered_as: order.lines[0] }, '4'), /such as freight, take the order line off it instead/u);
            await issue(part_for_record_books_js_1.OUTSIDE, freight, { job: job.recordId }, '4');
            strict_1.default.equal(await jobCost(), '79.00');
            // A bill typed without the order line costs the part twice (a limit
            // that is listed). The supplier's credit that undoes it names the
            // job and the order line, and is no second cost.
            await issue(part_for_record_books_js_1.OUTSIDE, { item: 'The part, by hand' }, { job: job.recordId }, '32');
            strict_1.default.equal(await jobCost(), '111.00');
            const own = { job: job.recordId, ordered_as: order.lines[0] };
            await issue(part_for_record_books_js_1.OUTSIDE_CREDIT, { item: 'Billed twice' }, own, '32');
            strict_1.default.equal(await jobCost(), '79.00', 'a credit that undoes a double cost does not lower the cost');
            // What the customer is billed for the part is no cost of the job.
            await issue(part_for_record_books_js_1.JOB_INVOICE, { item: 'The part, sold' }, own, '50');
            strict_1.default.equal(await jobCost(), '79.00');
            // Its item is not kept in stock when the bill is reviewed, and is
            // before it is confirmed: only the check under the lock can see it.
            const plate = await w.item('PLATE', {
                inventory_policy: `${part_for_record_designs_js_1.ns}option.item_inventory_policy_non_stocked`,
            });
            const last = await w.job('Job 3', [[plate, '2']], true);
            const late = await w.order('Order 3', [
                { item: plate, quantity: '2', for: last.lines[0], rate: '16' },
            ]);
            const bill = await drafted(part_for_record_books_js_1.OUTSIDE, { item: 'Parts' }, { job: last.recordId, ordered_as: late.lines[0] }, '32');
            const operationId = `${part_for_record_designs_js_1.ns}operation.${part_for_record_books_js_1.OUTSIDE}_action_issue`;
            const reviewed = await w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.prepareIssueConfirmation(view, operationId, bill, agent_world_js_1.COMPANY));
            w.succeeded(await w.world.invoke('item_update', {
                recordId: plate,
                expectedRevision: (await w.world.read('item', plate)).revision,
                patch: {
                    [(0, part_for_record_designs_js_1.field)('item_inventory_policy')]: `${part_for_record_designs_js_1.ns}option.item_inventory_policy_stocked`,
                },
            }));
            const before = await ledger();
            await strict_1.default.rejects(w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: reviewed.review.input,
                confirmationGrant: reviewed.grant,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }, w.runtime.operationMediation.issueInvocation(view, 'UI'))), /Line 1 of this bill would cost the record it names a second time/u, 'a bill reviewed before its item was kept in stock costs the job twice');
            strict_1.default.deepEqual(await ledger(), before);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
