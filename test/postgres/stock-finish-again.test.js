"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-516 (estimate 260 s)
/**
 * MAKE-STOCK-1, code review round 1: after an undo the item is as if it had
 * never been finished. It can be finished, taken, sold, undone and merged
 * again, and Inventory value shows it, also where the undo took the only one,
 * where another unit came in between, and with a serial or a lot number. A
 * cost added to finished goods later is taken out first, so it never stays
 * behind on other goods. What a record made is never a part of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const inventory_value_reader_js_1 = require("../helpers/inventory-value-reader.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('MAKE-STOCK-1: finished again after an undo', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('stock-finish-again', async ({ connection, pool }) => {
        const w = await (0, finish_world_js_1.finishWorld)('stock-finish-again', connection, pool);
        try {
            const set = await w.item('SET');
            await w.shelf([[set, '40', '80']]);
            const made = async (name, item, bill) => {
                const job = await w.making(name, item, '1', [[set, '1']]);
                await w.take(job.recordId);
                if (bill)
                    await w.outsideBill(job.recordId, bill);
                return job.recordId;
            };
            const shown = async (item) => JSON.stringify(await (0, inventory_value_reader_js_1.inventoryValueReader)({
                runtime: w.runtime,
                pool,
                ns: part_for_record_designs_js_1.ns,
                item,
            }).shown());
            const broken = (item) => (0, inventory_value_reader_js_1.brokenMoments)(pool, item);
            const taken = async (name, item) => {
                const larger = await w.making(name, set, '1', [[item, '1']]);
                return {
                    job: larger.recordId,
                    slip: await w.take(larger.recordId),
                };
            };
            await t.test('the only one, undone and finished again', async () => {
                const frame = await w.item('FRAME');
                const job = await made('Job 1', frame, '45');
                const first = await w.finished(job, frame, '1');
                await w.putIn(first);
                await w.takeOut(await w.undone(first, '1'));
                strict_1.default.deepEqual(await broken(frame), []);
                const second = await w.finished(job, frame, '1');
                await w.putIn(second);
                strict_1.default.deepEqual(await w.held(frame), ['1', '125.00']);
                strict_1.default.match(await shown(frame), /125\.00/u);
                // Taken for another job, at 125.00, and put back.
                const cost = Number((await w.ledger())[5000]);
                const { slip, job: larger } = await taken('Job 2', frame);
                strict_1.default.equal(Number((await w.ledger())[5000]), cost + 125);
                await w.putBack(slip);
                strict_1.default.match(await shown(frame), /125\.00/u);
                // Undone a second time, finished a third.
                await w.takeOut(await w.undone(second, '1'));
                strict_1.default.deepEqual(await w.held(frame), ['0', '0.00']);
                await w.putIn(await w.finished(job, frame, '1'));
                strict_1.default.match(await shown(frame), /125\.00/u);
                strict_1.default.deepEqual(await broken(frame), []);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
                // And the item can still be merged into another one, once no open
                // job names it.
                for (const open of [job, larger])
                    await w.move(part_for_record_designs_js_1.JOB, open, 'close');
                const keep = await w.item('FRAME-NEW');
                const pair = {
                    entityId: (0, part_for_record_designs_js_1.entity)('item'),
                    duplicateId: frame,
                    keepId: keep,
                };
                const seen = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.preview(view, pair));
                strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
                const answer = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.confirm(view, {
                    ...pair,
                    ...seen.confirmation,
                    requestKey: (0, node_crypto_1.randomUUID)(),
                }));
                strict_1.default.equal(answer.kind, 'merged', JSON.stringify(answer));
                strict_1.default.deepEqual(await w.held(keep), ['1', '125.00']);
            });
            await t.test('another unit came in between', async () => {
                const gate = await w.item('GATE');
                const job = await made('Job 3', gate);
                const first = await w.finished(job, gate, '1');
                await w.putIn(first);
                await w.shelf([[gate, '1', '100']], true);
                await w.takeOut(await w.undone(first, '1'));
                strict_1.default.deepEqual(await w.held(gate), ['1', '100.00']);
                await taken('Job 4', gate);
                strict_1.default.deepEqual(await w.held(gate), ['0', '0.00']);
                await w.putIn(await w.finished(job, gate, '1'));
                strict_1.default.match(await shown(gate), /80\.00/u);
                strict_1.default.deepEqual(await broken(gate), []);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('a cost added later is taken out first', async () => {
                const step = await w.item('STEP');
                const job = await made('Job 5', step, '45');
                const alone = await w.finished(job, step, '1');
                await w.putIn(alone);
                const bill = await w.outsideBill(job, '10');
                await w.addToStock(bill, '10', alone);
                strict_1.default.deepEqual(await w.held(step), ['1', '135.00']);
                const refused = /added to these goods after they were finished/u;
                const undo = () => w.undone(alone, '1').then(w.takeOut);
                await strict_1.default.rejects(undo(), refused);
                // The same with another one, bought for 100.00, on the shelf.
                await w.shelf([[step, '1', '100']], true);
                await strict_1.default.rejects(undo(), refused);
                strict_1.default.deepEqual(await w.held(step), ['2', '235.00']);
                await w.offStock(bill);
                await undo();
                strict_1.default.deepEqual(await w.held(step), ['1', '100.00']);
                strict_1.default.deepEqual(await broken(step), []);
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
            await t.test('what it made before is no part of it', async () => {
                const [post, rail] = [await w.item('POST'), await w.item('RAIL')];
                const job = await w.making('Job 6', post, '5', [[set, '5']]);
                await w.take(job.recordId);
                await w.putIn(await w.finished(job.recordId, post, '2'));
                await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'reopen');
                await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, { line_number: '2', description: 'Sold', needed: '2' }, { parent: job.recordId, product: post });
                await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'open');
                await w.take(job.recordId);
                await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'reopen');
                // Corrected: the job makes another item from here on.
                const jobs = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB));
                await pool.query(`UPDATE ${jobs.name} SET ${jobs.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`))}=$1 WHERE record_id=$2`, [rail, job.recordId]);
                await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'open');
                const id = await w.finished(job.recordId, rail, '1');
                strict_1.default.match((await w.review(finish_world_js_1.IDS.finish, id)).summary, /at CAD 80\.00\. Job 6 holds CAD 240\.00 of cost\./u);
                await w.putIn(id);
                strict_1.default.deepEqual(await w.held(rail), ['1', '80.00']);
            });
            await t.test('a bill with tax counts for what it stands at on the job', async () => {
                const deck = await w.item('DECK');
                const job = await made('Job 7', deck);
                const bill = await w.outsideBill(job, '45');
                const id = await w.finished(job, deck, '1');
                await pool.query(`INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
                 invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
               SELECT tenant_id,environment_id,gen_random_uuid(),company_id,$2,$1,gen_random_uuid(),'input','charge','CAD',accounting_date,'documentDate',2,45,2.25,47.25
                 FROM platform.ledger_entries WHERE record_id=$1`, [bill, (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE)]);
                // TAX-IN-COST-1: the job holds the bill's 45.00, never its claimed tax.
                await w.putIn(id);
                strict_1.default.deepEqual(await w.held(deck), ['1', '125.00']);
            });
            await t.test('a day before a cost it takes', async () => {
                const lamp = await w.item('LAMP');
                const job = await made('Job 8', lamp);
                const id = await w.finished(job, lamp, '1', {
                    at: w.instant(3 * 86_400_000),
                });
                await strict_1.default.rejects(w.putIn(id), /A cost of this record is dated \d{4}-\d\d-\d\d\. Date the finish/u);
            });
            await t.test('with a serial number, and with a lot', async () => {
                const [tenantId, environmentId] = w.scope;
                await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, { tenantId, environmentId }, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, { tenantId, environmentId }, 'staff-owner'), agent_world_js_1.COMPANY);
                for (const [kind, sku, serial] of [
                    ['unit', 'PUMP', 'SN-1'],
                    ['batch', 'PAINT', 'LOT-1'],
                ]) {
                    const item = await w.item(sku, {
                        tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_${kind}`,
                    });
                    const job = await made(`Job ${sku}`, item);
                    for (let n = 0; n < 2; n += 1) {
                        const id = await w.finished(job, item, '1', { serial });
                        await w.putIn(id);
                        strict_1.default.match(await shown(item), /80\.00/u);
                        await w.takeOut(await w.undone(id, '1'));
                        strict_1.default.deepEqual(await w.held(item), ['0', '0.00']);
                    }
                    await w.putIn(await w.finished(job, item, '1', { serial }));
                    strict_1.default.match(await shown(item), /80\.00/u);
                    strict_1.default.deepEqual(await broken(item), []);
                }
                strict_1.default.deepEqual(await w.reconciled(), EVEN);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
