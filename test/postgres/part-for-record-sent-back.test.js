"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-559 (estimate 243 s)
/**
 * PART-FOR-JOB-1 with SUPPLIER-CREDIT-1 on PostgreSQL: goods that came for a
 * record's line go back to the supplier, and come in again. By hand, for a line
 * that needs 3 and an order of 3:
 *
 * | step                    | here | held | still to come | to order |
 * | 3 arrive                |  3   |  3   |  0            |  0       |
 * | 1 goes back             |  2   |  2   |  1            |  0       |
 * | the order is closed     |  2   |  2   |  0            |  1       |
 * | or: 1 is taken in again |  3   |  3   |  0            |  0       |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const pg_1 = require("pg");
const postgres_js_1 = require("../helpers/postgres.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const ordered_for_read_js_1 = require("../../packages/postgres-provider/src/ordered-for-read.js");
(0, node_test_1.default)('PART-FOR-JOB-1: what goes back to the supplier is no longer held for its line, and is short or still to come', { timeout: 900_000 }, async (t) => {
    const authored = (0, part_for_record_designs_js_1.withGoodsBack)((0, part_for_record_books_js_1.withBills)((0, part_for_record_designs_js_1.withOrderingFor)()));
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-sent-back', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'part-for-record-sent-back', connection, pool);
        const reader = new pg_1.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 4,
        });
        try {
            const { books, issue } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
            for (const type of [part_for_record_designs_js_1.SENT, part_for_record_designs_js_1.AGAIN])
                await books.enable(`${part_for_record_designs_js_1.ns}operation.${type}_action_move_goods`);
            const orderedFor = (0, ordered_for_read_js_1.orderedForRead)(w.runtime.queryGateway, reader);
            /** Held, received and still to come per order, to order: by line. */
            const row = async (recordId) => {
                const supply = await w.runtime.entry.run(w.manager, (view) => (0, request_context_js_1.withReadSnapshot)(reader, () => orderedFor.forRecord(view, agent_world_js_1.COMPANY, {
                    entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                    recordId,
                })));
                strict_1.default.ok(supply?.status === 'ready', JSON.stringify(supply));
                return supply.lines.map((l) => [
                    l.held,
                    ...l.orders.map((o) => `${o.received} of ${o.ordered}`),
                    l.toOrder,
                ]);
            };
            /** `quantity` arrives for a job that needs 3, still in draft. */
            const arrived = async (name, quantity = '3') => {
                const item = await w.item(name.toUpperCase());
                const j = await w.job(name, [[item, '3']], true);
                const o = await w.order(`Order ${name}`, [
                    { item, quantity, for: j.lines[0] },
                ]);
                const truck = await w.arrival(`Truck ${name}`, o.recordId, [
                    { item, quantity, origin: o.lines[0], cost: '4' },
                ]);
                await w.receive(truck);
                return { item, j, o, truck, line: j.lines[0] };
            };
            const back = (a, quantity) => w.sendBack(a.truck, a.o.lines, [quantity]);
            await t.test('one of three held goes back', async () => {
                const a = await arrived('Hose');
                strict_1.default.deepEqual(await row(a.j.recordId), [['3', '3 of 3', '0']]);
                await w.confirmSent(await back(a, '1'));
                strict_1.default.equal(await w.heldFor(a.line), 2, 'what went back is still held, or more was let go');
                strict_1.default.deepEqual(await row(a.j.recordId), [['2', '2 of 3', '0']], 'what went back still counts as received');
                await w.move(part_for_record_designs_js_1.ORDER, a.o.recordId, 'close');
                strict_1.default.deepEqual(await row(a.j.recordId), [['2', '2 of 3', '1']]);
                // The two that stay can be taken, and go back no more.
                await w.move(part_for_record_designs_js_1.JOB, a.j.recordId, 'open');
                await w.confirmTake(await w.takeSlip(a.j.recordId)).then(() => strict_1.default.fail('3 were taken of 2'), () => undefined);
            });
            await t.test('all of it goes back, in parts', async () => {
                const a = await arrived('Seal');
                await w.confirmSent(await back(a, '2'));
                await w.confirmSent(await back(a, '1'));
                strict_1.default.equal(await w.heldFor(a.line), 0);
                strict_1.default.deepEqual(await row(a.j.recordId), [['0', '0 of 3', '0']], 'what went back still counts as received');
                // TAKEN-LINE-1: its receipt stands, so the line is not removed
                // from the order when the job ends.
                const atEnd = await w.runtime.entry.run(w.manager, (view) => w.runtime.orderedFor.endsWith(view, agent_world_js_1.COMPANY, `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_action_cancel`, a.j.recordId));
                strict_1.default.deepEqual(atEnd?.lines.map((l) => [l.received, l.coming, l.receipted]), [['0', '3', true]], 'an order line whose goods went back is taken for one that nothing came on');
            });
            await t.test('what is over goes first', async () => {
                // 5 came for a line that needs 3: 2 are free stock.
                const a = await arrived('Belt', '5');
                await w.confirmSent(await back(a, '2'));
                strict_1.default.equal(await w.heldFor(a.line), 3, 'a hold is lowered though what went back was free');
                await w.confirmSent(await back(a, '1'));
                strict_1.default.equal(await w.heldFor(a.line), 2);
            });
            await t.test('other free stock does not keep the hold', async () => {
                const a = await arrived('Clip');
                const shelf = await w.order('Shelf', [
                    { item: a.item, quantity: '10' },
                ]);
                const shelfTruck = await w.arrival('Shelf truck', shelf.recordId, [
                    {
                        item: a.item,
                        quantity: '10',
                        origin: shelf.lines[0],
                        cost: '4',
                    },
                ]);
                await w.receive(shelfTruck);
                await w.confirmSent(await back(a, '1'));
                strict_1.default.equal(await w.heldFor(a.line), 2, 'the line keeps a hold of what went back');
                // And goods that came for nobody never touch it.
                await w.confirmSent(await w.sendBack(shelfTruck, shelf.lines, ['10']));
                strict_1.default.equal(await w.heldFor(a.line), 2);
            });
            await t.test('another job took the free ones first', async () => {
                // 5 came for a line that needs 3; the 2 free ones are taken by
                // another job, so what goes back can only be what is held.
                const a = await arrived('Bolt', '5');
                const other = await w.job('Bolt other', [[a.item, '2']]);
                await w.confirmTake(await w.takeSlip(other.recordId));
                strict_1.default.equal(await w.heldFor(a.line), 3);
                // A cost is fixed in the order of time, and a return is entered to
                // the minute: it is dated in the minute after that take.
                await (0, promises_1.setTimeout)(60_000 - (Date.now() % 60_000) + 1_000);
                await w.confirmSent(await w.sendBack(a.truck, a.o.lines, ['1'], w.now(0)));
                strict_1.default.equal(await w.heldFor(a.line), 2, 'more is held than is there');
                strict_1.default.deepEqual(await row(a.j.recordId), [['2', '4 of 5', '0']], 'what went back still counts as received');
            });
            await t.test('who may not see the returns', async () => {
                const a = await arrived('Ring');
                await w.confirmSent(await back(a, '1'));
                const blind = (0, ordered_for_read_js_1.orderedForRead)({
                    invoke: (view, request) => w.runtime.queryGateway.invoke(view, request),
                    previewEligibility: (view, queryId, company) => queryId === `${part_for_record_designs_js_1.ns}query.${part_for_record_designs_js_1.SENT}_list`
                        ? Promise.resolve('denied')
                        : w.runtime.queryGateway.previewEligibility(view, queryId, company),
                }, reader);
                const supply = await w.runtime.entry.run(w.manager, (view) => (0, request_context_js_1.withReadSnapshot)(reader, () => blind.forRecord(view, agent_world_js_1.COMPANY, {
                    entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                    recordId: a.j.recordId,
                })));
                strict_1.default.ok(supply?.status === 'inPart' && !supply.offered, 'who may not see the returns is told what rests on them, or nothing at all');
                strict_1.default.deepEqual(supply.lines.map((l) => [
                    l.held,
                    l.orders.map((o) => [o.order, o.ordered]),
                ]), [['2', [['Order Ring', '3']]]]);
                strict_1.default.doesNotMatch(JSON.stringify(supply), /received|toOrder|owed/u, 'a figure that rests on the returns is told');
            });
            await t.test('its part is not merged away', async () => {
                const merge = async (duplicateId) => {
                    const keepId = await w.item(`KEEP-${duplicateId.slice(0, 8)}`);
                    const answer = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.preview(view, {
                        entityId: (0, part_for_record_designs_js_1.entity)('item'),
                        duplicateId,
                        keepId,
                    }));
                    strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
                    strict_1.default.equal(answer.confirmation, null, 'a part with open business can be merged away');
                    return answer.blockers.map(({ entityId }) => entityId).sort();
                };
                // Held for a record, and still on order for it.
                const held = await arrived('Cap');
                strict_1.default.deepEqual(await merge(held.item), [
                    (0, part_for_record_designs_js_1.entity)('custom_arrivals'), // not billed yet
                    (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                    (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER),
                    (0, part_for_record_designs_js_1.entity)('reservation'),
                ]);
                // Only an open order names this one.
                const item = await w.item('PLUG');
                const o = await w.order('Order Plug', [{ item, quantity: '1' }]);
                strict_1.default.deepEqual(await merge(item), [(0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER)]);
                await w.move(part_for_record_designs_js_1.ORDER, o.recordId, 'close');
            });
            await t.test('billed goods are taken in again', async () => {
                const a = await arrived('Pump');
                const [received] = await w.linesOf('custom_arrivals', a.truck);
                await issue(part_for_record_books_js_1.BILL, { description: 'Parts', billed: '3', price: '4', unit: 'EA' }, {
                    request: a.o.lines[0],
                    delivery: received,
                    product: a.item,
                }, '12');
                const sent = await back(a, '2');
                await w.confirmSent(sent);
                strict_1.default.deepEqual(await row(a.j.recordId), [['1', '1 of 3', '0']], 'what went back still counts as received');
                const { recordId } = await w.world.create(part_for_record_designs_js_1.AGAIN, { name: 'Again', taken_in_at: w.now() }, { return: sent });
                await w.world.create(`${part_for_record_designs_js_1.AGAIN}_lines`, {
                    line_number: '1',
                    description: 'Entry',
                    quantity: '1',
                    unit: 'EA',
                }, {
                    parent: recordId,
                    return_line: (await w.linesOf(part_for_record_designs_js_1.SENT, sent))[0],
                    order_line: a.o.lines[0],
                });
                await w.move(part_for_record_designs_js_1.AGAIN, recordId, 'mark_ready');
                await w.confirmAgain(recordId);
                strict_1.default.equal(await w.heldFor(a.line), 2, 'what came in again is free for anybody');
                strict_1.default.deepEqual(await row(a.j.recordId), [['2', '2 of 3', '0']]);
            });
            await t.test('a return beside a slip of the same line', async () => {
                const a = await arrived('Hub');
                await w.move(part_for_record_designs_js_1.JOB, a.j.recordId, 'open');
                const slip = await w.takeSlip(a.j.recordId);
                const sent = await back(a, '1');
                const outcome = (work) => work.then((r) => r.outcome, (e) => String(e.message));
                const blocker = await pool.connect();
                const both = [];
                try {
                    await blocker.query('BEGIN');
                    await blocker.query(`LOCK TABLE ${w.table((0, part_for_record_designs_js_1.entity)('posted_stock_balance')).name} IN SHARE MODE`);
                    const queued = async (n) => {
                        for (let i = 0; i < 400; i += 1) {
                            const { rows } = await pool.query(`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
                            if (rows.length >= n)
                                return;
                            await (0, promises_1.setTimeout)(25);
                        }
                        strict_1.default.fail(`only fewer than ${String(n)} sessions queued`);
                    };
                    both.push(outcome(w.trySent(sent)));
                    await queued(1);
                    both.push(outcome(w.tryTake(slip)));
                    await queued(2);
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
                const [first, second] = await Promise.all(both);
                strict_1.default.equal(first, 'succeeded');
                strict_1.default.notEqual(second, 'succeeded', '3 were taken of 2');
                strict_1.default.equal(await w.heldFor(a.line), 2);
            });
        }
        finally {
            await reader.end();
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
