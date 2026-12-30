"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-416 (estimate 174 s)
/**
 * PART-FOR-JOB-1, review round 1, on PostgreSQL with two connections in a
 * forced order. What is held at a place is never more than is there: a line
 * lowered beside a slip of the same stock, both ways round. And of two people
 * who order for the same line at one moment, the second is asked.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const outcome = async (work) => {
    try {
        const done = await work;
        return done?.outcome ?? 'succeeded';
    }
    catch (error) {
        return `${String(error.code)}: ${String(error.message)}`;
    }
};
(0, node_test_1.default)('PART-FOR-JOB-1: two people at one moment never hold or order one thing twice', { timeout: 900_000 }, async (t) => {
    const authored = (0, part_for_record_designs_js_1.withCalculatedLines)((0, part_for_record_designs_js_1.withOrderingFor)());
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-races', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'part-for-record-races', connection, pool);
        /** What the sessions that wait for a lock wait for, once `n` do. */
        const waits = async (n) => {
            for (let i = 0;; i += 1) {
                const { rows } = await pool.query(`SELECT wait_event AS on FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock' ORDER BY 1`);
                if (rows.length >= n)
                    return rows.map((r) => r.on);
                strict_1.default.ok(i < 400, `only ${String(rows.length)} sessions queued`);
                await (0, promises_1.setTimeout)(25);
            }
        };
        /**
         * `first` runs until it writes to `table`, which is locked; `second`
         * starts then. Both end once the table is free again.
         */
        const inOrder = async (table, first, second) => {
            const blocker = await pool.connect();
            const both = [];
            let queued = [];
            try {
                await blocker.query('BEGIN');
                await blocker.query(`LOCK TABLE ${table} IN SHARE MODE`);
                both.push(outcome(first()));
                await waits(1);
                both.push(outcome(second()));
                queued = await waits(2);
                await blocker.query('COMMIT');
            }
            catch (error) {
                await blocker.query('ROLLBACK').catch(() => undefined);
                throw error;
            }
            finally {
                blocker.release();
                await Promise.allSettled(both);
            }
            return { queued, ended: await Promise.all(both) };
        };
        // A write's evidence is written last, after everything it changed.
        const EVIDENCE = 'platform.trust_business_change_documents';
        const BALANCE = w.table((0, part_for_record_designs_js_1.entity)('posted_stock_balance')).name;
        const onHand = async (item) => {
            const c = (name) => w
                .table((0, part_for_record_designs_js_1.entity)('posted_stock_balance'))
                .column((0, part_for_record_designs_js_1.field)(`posted_stock_balance_${name}`));
            const { rows } = await pool.query(`SELECT trim_scale(coalesce(sum(${c('posted_quantity')}), 0))::text AS n FROM ${BALANCE} WHERE ${c('item_id')} = $1`, [item]);
            return Number(rows[0].n);
        };
        /** `quantity` arrives for a new job that needs `needs`, in draft. */
        const held = async (name, item, quantity) => {
            const j = await w.job(name, [[item, quantity]]);
            const o = await w.order(`Order ${name}`, [
                { item, quantity, for: j.lines[0] },
            ]);
            await w.receive(await w.arrival(`Truck ${name}`, o.recordId, [
                { item, quantity, origin: o.lines[0], cost: '3' },
            ]));
            await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'reopen');
            strict_1.default.equal(await w.heldFor(j.lines[0]), Number(quantity));
            return j;
        };
        try {
            await t.test('a line is lowered, then a slip counts', async () => {
                const hose = await w.item('HOSE');
                const a = await held('Lowers', hose, '3');
                const c = await w.job('Takes', [[hose, '3']]);
                const slip = await w.takeSlip(c.recordId);
                const { queued, ended } = await inOrder(EVIDENCE, () => w.setNeeded(a.lines[0], '2'), () => w.tryTake(slip));
                strict_1.default.equal(ended[0], 'succeeded');
                strict_1.default.match(ended[1], /FULFILLMENT_RESERVATION_SHORTAGE/u, 'a slip took what is still held for a lowered line');
                strict_1.default.equal(await onHand(hose), 3);
                strict_1.default.equal(await w.heldFor(a.lines[0]), 2);
                strict_1.default.ok(queued.includes('advisory'), `the slip does not wait for the stock itself: ${queued.join()}`);
            });
            await t.test('a slip posts, then a line is lowered', async () => {
                const belt = await w.item('BELT');
                const a = await held('Lowers later', belt, '3');
                const shelf = await w.order('Shelf', [
                    { item: belt, quantity: '1' },
                ]);
                await w.receive(await w.arrival('Shelf truck', shelf.recordId, [
                    {
                        item: belt,
                        quantity: '1',
                        origin: shelf.lines[0],
                        cost: '3',
                    },
                ]));
                const c = await w.job('Takes one', [[belt, '1']]);
                const slip = await w.takeSlip(c.recordId);
                const { queued, ended } = await inOrder(BALANCE, () => w.tryTake(slip), () => w.setNeeded(a.lines[0], '2'));
                strict_1.default.ok(queued.includes('advisory'), `the lowered line does not wait for the stock itself: ${queued.join()}`);
                strict_1.default.deepEqual(ended, ['succeeded', 'succeeded']);
                strict_1.default.equal(await onHand(belt), 3);
                strict_1.default.equal(await w.heldFor(a.lines[0]), 2);
            });
            await t.test('a record is edited beside its receipt', async () => {
                const hub = await w.item('HUB');
                const a = await w.job('Edited', [[hub, '3']], true);
                const o = await w.order('Order Edited', [
                    { item: hub, quantity: '3', for: a.lines[0] },
                ]);
                const truck = (quantity) => w.arrival(`Truck Edited ${quantity}`, o.recordId, [
                    { item: hub, quantity, origin: o.lines[0], cost: '3' },
                ]);
                await w.receive(await truck('2'));
                const last = await truck('1');
                const { revision } = await w.world.read(part_for_record_designs_js_1.JOB, a.recordId);
                // The edit calculates the lines again; it stops at them, with the
                // record's row and, first of all, the stock its lines hold.
                const { queued, ended } = await inOrder(w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`)).name, () => w.world.invoke(`${part_for_record_designs_js_1.JOB}_update`, {
                    recordId: a.recordId,
                    expectedRevision: revision,
                    patch: { [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_sets`)]: '2' },
                }), () => w.tryReceive(last));
                strict_1.default.ok(queued.includes('advisory'), `the receipt has the stock and waits for the record, which the edit has: ${queued.join()}`);
                strict_1.default.deepEqual(ended, ['succeeded', 'succeeded']);
                strict_1.default.equal(await onHand(hub), 3);
                strict_1.default.equal(await w.heldFor(a.lines[0]), 3);
            });
            await t.test('two order lines for one line', async () => {
                const seal = await w.item('SEAL');
                const j = await w.job('Wanted', [[seal, '3']]);
                const [ann, bob] = [
                    await w.order('Order Ann', [], true),
                    await w.order('Order Bob', [], true),
                ];
                const save = (order, quantity = '3') => w.orderLine(order.recordId, 1, seal, quantity, j.lines[0]);
                const { ended } = await inOrder(EVIDENCE, () => save(ann), () => save(bob));
                strict_1.default.equal(ended[0], 'succeeded');
                strict_1.default.match(ended[1], /^ORDERED_FOR_EXTRA: What this line is for is covered already/u, 'the same part was ordered twice without a word');
                // Another quantity is another question; the same one is a yes.
                strict_1.default.match(await outcome(save(bob, '2')), /^ORDERED_FOR_EXTRA/u);
                strict_1.default.equal(await outcome(save(bob)), 'succeeded');
            });
            await t.test('two order lines raised for one line', async () => {
                const clip = await w.item('CLIP');
                const j = await w.job('Raised', [[clip, '3']]);
                const lines = [];
                for (const name of ['Raise Ann', 'Raise Bob'])
                    lines.push((await w.orderLine((await w.order(name, [], true)).recordId, 1, clip, '1', j.lines[0])).recordId);
                // One of them can bring 2 of the 3 beside the other's 1, not both.
                const raise = (line, revision = 1) => w.world.invoke(`${part_for_record_designs_js_1.ORDER}_lines_update`, {
                    recordId: line,
                    expectedRevision: revision,
                    patch: { [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`)]: '2' },
                });
                const { queued, ended } = await inOrder(w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`)).name, () => raise(lines[0]), () => raise(lines[1]));
                strict_1.default.ok(queued.includes('transactionid'), `the second does not wait for the line they order for: ${queued.join()}`);
                strict_1.default.equal(ended[0], 'succeeded');
                strict_1.default.match(ended[1], /^ORDERED_FOR_EXTRA/u, 'two raised orders for one line did not see each other');
                strict_1.default.equal(await outcome(raise(lines[1])), 'succeeded');
            });
            await t.test('one held part is let go', async () => {
                const cap = await w.item('CAP');
                const a = await held('Lets go', cap, '2');
                const c = await w.job('More urgent', [[cap, '2']]);
                const slip = await w.takeSlip(c.recordId);
                strict_1.default.match(await outcome(w.tryTake(slip)), /FULFILLMENT_RESERVATION_SHORTAGE/u);
                strict_1.default.equal(await w.letGo(a.lines[0]), 1);
                strict_1.default.equal(await w.heldFor(a.lines[0]), 0);
                strict_1.default.equal(await outcome(w.tryTake(slip)), 'succeeded');
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
