"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-677 (estimate 180 s)
/**
 * BILL-PRICE-1, two people at once. A person holds the item, as every stock
 * posting does, until the other act is seen waiting; then both run on through
 * the same gateways the pages use. Whoever is second is shown the goods anew or
 * takes them at the corrected cost, no cent is counted twice, and no two of
 * these acts wait for each other.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const ITEMS = (0, storage_js_1.physicalNameFor)('table', 'northstar.app:entity.item');
const ORDERS = (0, storage_js_1.physicalNameFor)('table', `northstar.app:entity.${supplier_credit_world_js_1.T.order}`);
(0, node_test_1.default)('BILL-PRICE-1: a take, a return and another bill beside the Issue', async (t) => {
    await (0, bill_price_world_js_1.withBillPrice)('bill-price-races', async (w) => {
        const { operation: op, told } = w;
        /** Every backend that waits for a lock, by what it runs. */
        const waiting = async () => Number((await w.pool.query('SELECT count(*)::text AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0')).rows[0].n);
        /** Both acts are at the item's lock, the first first, when it opens. */
        const lined = async (item, first, second, 
        /** Whom both also need: held by neither while they wait for the item. */
        order) => {
            const db = await w.pool.connect();
            let runs;
            try {
                await db.query('BEGIN');
                await db.query(`SELECT FROM north_star_module.${ITEMS} WHERE record_id=$1 FOR UPDATE`, [item]);
                const until = async (n) => {
                    for (let tries = 0; (await waiting()) < n; tries += 1) {
                        strict_1.default.ok(tries < 400, `${String(n)} did not wait for the item`);
                        await new Promise((done) => setTimeout(done, 25));
                    }
                };
                const one = first();
                one.catch(() => undefined);
                await until(1);
                const two = second();
                two.catch(() => undefined);
                await until(2);
                if (order)
                    await w.pool
                        .query(`SELECT FROM north_star_module.${ORDERS} WHERE record_id=$1 FOR UPDATE NOWAIT`, [order])
                        .catch(() => strict_1.default.fail('an act holds the order and waits for the item'));
                runs = Promise.allSettled([one, two]);
            }
            finally {
                await db.query('ROLLBACK');
                db.release();
            }
            const done = await runs;
            for (const one of done)
                if (one.status === 'rejected')
                    strict_1.default.doesNotMatch(String(one.reason), /deadlock|40P01/u, 'two acts waited for each other');
            return done;
        };
        const failed = (result, words) => {
            strict_1.default.equal(result.status, 'rejected', 'both acts went through');
            strict_1.default.match(String(result.reason), words);
        };
        const start = async (name) => {
            const item = await w.item(name);
            const lot = await w.lot(item, '10', '12');
            const bill = await w.drafted(lot, '10', '13');
            return { item, lot, bill, seen: await w.review(bill, op.issueBill) };
        };
        await t.test('the take first: the bill is shown anew', async () => {
            const { item, bill, seen } = await start('TAKEFIRST');
            const { job, slip } = await w.slipAt(item, '4', new Date());
            const take = await w.review(slip, op.takeOut);
            const [taken, issued] = await lined(item, () => w.post(take, op.takeOut), () => w.post(seen, op.issueBill));
            strict_1.default.equal(taken.status, 'fulfilled', JSON.stringify(taken));
            failed(issued, /previewChanged/u);
            strict_1.default.equal(await w.onRecord(job), 4800);
            await w.confirm(bill, op.issueBill);
            // 4 of the 10.00 are gone, on the job; 78.00 stay on 6.
            strict_1.default.equal(await w.onRecord(job), 5200);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
            strict_1.default.equal(await w.agree('take first'), '0');
        });
        await t.test('the bill first: the take leaves at the corrected cost', async () => {
            const { item, seen } = await start('BILLFIRST');
            const { job, slip } = await w.slipAt(item, '4', new Date());
            const take = await w.review(slip, op.takeOut);
            const [issued, taken] = await lined(item, () => w.post(seen, op.issueBill), () => w.post(take, op.takeOut));
            strict_1.default.equal(issued.status, 'fulfilled', JSON.stringify(issued));
            failed(taken, /review|changed/iu);
            await w.confirm(slip, op.takeOut);
            strict_1.default.equal(await w.onRecord(job), 5200);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
            strict_1.default.equal(await w.agree('bill first'), '0');
        });
        await t.test('goods sent back beside the bill', async () => {
            const { item, lot, seen } = await start('SENTBESIDE');
            const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
            const back = await w.review(sent.id, op.sendBack);
            const [issued, gone] = await lined(item, () => w.post(seen, op.issueBill), () => w.post(back, op.sendBack));
            strict_1.default.equal(issued.status, 'fulfilled', JSON.stringify(issued));
            failed(gone, /review|changed|billed/iu);
            await w.confirm(sent.id, op.sendBack);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
            strict_1.default.equal(await w.agree('sent back beside'), '5200');
        });
        await t.test('a void beside a take of its goods', async () => {
            const { item, bill, seen } = await start('VOIDBESIDE');
            await w.post(seen, op.issueBill);
            const { slip } = await w.slipAt(item, '4', new Date());
            const take = await w.review(slip, op.takeOut);
            const [taken, voided] = await lined(item, () => w.post(take, op.takeOut), () => w.voidIt(supplier_credit_world_js_1.T.bill, bill));
            strict_1.default.equal(taken.status, 'fulfilled', JSON.stringify(taken));
            failed(voided, /left stock after it was issued/u);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
            await w.agree('void beside a take');
        });
        await t.test('the rest of the order arrives beside its first bill', async () => {
            const item = await w.item('RESTARRIVES');
            const lot = await w.buyPart(item, '10', '6', '12');
            const bill = await w.drafted(lot, '6', '13');
            const seen = await w.review(bill, op.issueBill);
            for (const billFirst of [true, false]) {
                // Both on this one order: whoever holds it waits for nobody's goods.
                const issue = billFirst
                    ? seen
                    : await w.review(await w.drafted(await w.arrived(lot, '1', '12'), '1', '13'), op.issueBill);
                // Received last: stock takes no arrival dated before another one.
                const rest = await w.arrive(lot, billFirst ? '2' : '1', '12');
                const receipt = await w.review(rest, op.receive);
                const acts = [
                    () => w.post(issue, op.issueBill),
                    () => w.post(receipt, op.receive),
                ];
                const done = await lined(item, acts[billFirst ? 0 : 1], acts[billFirst ? 1 : 0], lot.order);
                strict_1.default.equal(done[0].status, 'fulfilled', JSON.stringify(done[0]));
                // Whoever is second may be shown the goods anew, and says yes again.
                if (done[1].status === 'rejected') {
                    failed(done[1], /previewChanged|review/iu);
                    await (billFirst
                        ? w.confirm(rest, op.receive)
                        : w.confirm(issue.review.input.recordId, op.issueBill));
                }
            }
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 127.00', 'CAD 12.7']);
            await w.agree('the rest beside the bill');
        });
        await t.test('two bills for the same goods: one of them', async () => {
            const { item, lot, seen } = await start('TWOBILLS');
            const other = await w.review(await w.drafted(lot, '10', '14'), op.issueBill);
            const [first, second] = await lined(item, () => w.post(seen, op.issueBill), () => w.post(other, op.issueBill));
            strict_1.default.equal(first.status, 'fulfilled', JSON.stringify(first));
            // Nothing of the arrival is left to bill: as any second bill is refused.
            failed(second, /stockLineExpense/u);
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 130.00', 'CAD 13']);
            await w.agree('two bills');
        });
    });
});
