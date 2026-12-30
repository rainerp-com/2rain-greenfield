"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-572 (estimate 240 s)
/**
 * DROP-SHIP-1 beside FREIGHT-COST-1: a cost added later belongs to the goods
 * it was paid for. By hand; 5 of each item lie on the shelf at 50.00, and what
 * is delivered came at 80.00 (its order said 75.00):
 *
 * | step                                                | shelf     | record |
 * | 1 delivered                                         | 5, 250.00 |  80.00 |
 * | 12.00 of freight for that delivery                  | 5, 250.00 |  92.00 |
 * | the freight taken back, and added again             | 5, 250.00 |  92.00 |
 * | the customer brings it back: the freight is spent   | 6, 330.00 |  12.00 |
 * |                                                     |           |        |
 * | 1 delivered, then 12.00 of freight for the shelf's 5| 5, 262.00 |  80.00 |
 * | 1 more delivered, and that freight is taken back    | 5, 250.00 | 160.00 |
 * |                                                     |           |        |
 * | 2 delivered, 1 brought back, then 24.00 of freight  | 6, 342.00 |  92.00 |
 * | the same beside another delivery of 1 of that item  | 6, 342.00 |  92.00 |
 * | 12.00 of freight for that other one                 | 6, 342.00 |  92.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
(0, node_test_1.default)('DROP-SHIP-1: a cost added later follows the goods it was paid for', { timeout: 900_000 }, async (t) => {
    const costed = (0, part_for_record_designs_js_1.changed)((0, part_for_record_books_js_1.withBills)((0, direct_delivery_designs_js_1.withDirect)()), {
        kind: 'declareStockCosts',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE),
    });
    // Part of a slip can come back here.
    const parts = (0, index_js_1.draftRecordAdditions)(costed, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        partReturns: true,
    });
    strict_1.default.ok(parts);
    // MADE-PLAN-1: a job keeps what its lines were planned to cost.
    const authored = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(costed, parts), made_plan_js_1.KEEPING);
    await (0, postgres_js_1.withEphemeralPostgres)('direct-delivery-freight', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'direct-delivery-freight', connection, pool);
        try {
            const { drafted, issue } = await (0, direct_delivery_world_js_1.directBooks)(w, pool);
            const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
            const person = await w.runtime.entry.run(w.manager, (view) => Promise.resolve([
                view.tenantId,
                view.environmentId,
                view.principalId,
                view.release.releaseId,
            ]));
            const release = person[3];
            const scoped = async (run) => {
                const db = await pool.connect();
                try {
                    await db.query('BEGIN');
                    await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", person.slice(0, 3));
                    const result = await run(db);
                    await db.query('COMMIT');
                    return result;
                }
                catch (error) {
                    await db.query('ROLLBACK');
                    throw error;
                }
                finally {
                    db.release();
                }
            };
            /** A carrier's bill, issued, and all of it added to one arrival. */
            const freight = async (amount, arrival) => {
                const bill = await drafted(part_for_record_books_js_1.OUTSIDE, { item: 'Freight' }, {}, amount);
                await w.posted(`${part_for_record_designs_js_1.ns}operation.${part_for_record_books_js_1.OUTSIDE}_action_issue`, bill);
                const added = await scoped(async (db) => {
                    const { rows } = await db.query(`SELECT movement_id::text AS id FROM platform.inventory_movement_facts
                  WHERE source_record_id=$1 AND effect='receive'`, [arrival]);
                    const of = [
                        release,
                        agent_world_js_1.COMPANY,
                        (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE),
                        bill,
                        JSON.stringify({
                            amount,
                            split: 'value',
                            receipts: rows[0].id,
                        }),
                    ];
                    const plan = await db.query("SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5)->>'digest' AS digest", of);
                    const done = await db.query("SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)->>'id' AS id", [
                        release,
                        'test:operation.add',
                        ...of.slice(1),
                        plan.rows[0].digest,
                        (0, node_crypto_1.randomUUID)(),
                    ]);
                    return done.rows[0].id;
                });
                /** "Undo cost added to stock". */
                return () => scoped(async (db) => {
                    const of = [agent_world_js_1.COMPANY, (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE), bill, added];
                    const plan = await db.query("SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4)->>'digest' AS digest", of);
                    await db.query('SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8)', [
                        release,
                        'test:operation.undo',
                        ...of,
                        plan.rows[0].digest,
                        (0, node_crypto_1.randomUUID)(),
                    ]);
                });
            };
            /** Units and cents on the shelf, and what the record cost. */
            const stands = async (item, job) => {
                const [pool] = await scoped(async (db) => (await db.query('SELECT trim_scale(units)::text AS units, minor::text AS minor FROM north_star_internal.stock_cost_pool($1,$2)', [agent_world_js_1.COMPANY, item])).rows);
                return [
                    pool.units,
                    (Number(pool.minor) / 100).toFixed(2),
                    await d.cost(job),
                ];
            };
            /** 5 on the shelf at 50.00, and a record whose goods come direct. */
            const start = async (sku, needed) => {
                const item = await w.item(sku);
                const shelf = await w.order(`${sku} shelf`, [
                    { item, quantity: '5', rate: '50' },
                ]);
                const stocked = await w.arrival(`${sku} truck`, shelf.recordId, [
                    { item, quantity: '5', origin: shelf.lines[0], cost: '50' },
                ]);
                await w.receive(stocked);
                return { item, stocked, ...(await direct(sku, item, needed)) };
            };
            /** A record whose goods come direct, whatever lies on the shelf. */
            const direct = async (sku, item, needed) => {
                const job = await d.job(`Job ${sku}`, [[item, needed, true]]);
                const order = await w.order(`${sku} direct`, [
                    { item, quantity: needed, for: job.lines[0], rate: '75' },
                ]);
                const deliver = async (quantity, at) => {
                    const arrival = await w.arrival(`${sku} delivery`, order.recordId, [{ item, quantity, origin: order.lines[0], cost: '80' }], at);
                    await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, arrival));
                    return arrival;
                };
                return { job: job.recordId, order, deliver };
            };
            /** The customer brings one of the record's one slip back. */
            const broughtBack = async (job) => {
                const [slip] = await d.slips(job);
                const [line] = await w.linesOf(direct_delivery_world_js_1.STOCK.slipEntityId.split(':entity.')[1], slip.id);
                const { recordId } = w.succeeded(await w.press(direct_delivery_world_js_1.STOCK.putBackOperationId, {
                    recordId: slip.id,
                    quantities: [{ lineId: line, quantity: '1' }],
                    sendAgain: true,
                }));
                await w.posted(direct_delivery_world_js_1.STOCK.returnOperationId, recordId);
            };
            await t.test('the freight of a delivery is the customer’s record’s alone', async () => {
                const { item, job, order, deliver } = await start('PUMP', '1');
                const arrival = await deliver('1');
                // Billed at 80.00 where the order said 75.00.
                await issue(part_for_record_books_js_1.BILL, { description: 'Goods', billed: '1', price: '80', unit: 'EA' }, {
                    request: order.lines[0],
                    delivery: (await w.linesOf(part_for_record_designs_js_1.ARRIVAL, arrival))[0],
                    product: item,
                }, '80');
                strict_1.default.deepEqual(await stands(item, job), [
                    '5',
                    '250.00',
                    '80.00',
                ]);
                const undo = await freight('12', arrival);
                strict_1.default.deepEqual(await stands(item, job), ['5', '250.00', '92.00'], 'the freight of a delivery lies on the shelf');
                await undo();
                strict_1.default.deepEqual(await stands(item, job), [
                    '5',
                    '250.00',
                    '80.00',
                ]);
                await freight('12', arrival);
                await broughtBack(job);
                strict_1.default.deepEqual(await stands(item, job), [
                    '6',
                    '330.00',
                    '12.00',
                ]);
            });
            await t.test('the freight of the shelf stays on the shelf', async () => {
                const { item, stocked, job, deliver } = await start('VALVE', '2');
                await deliver('1');
                const undo = await freight('12', stocked);
                strict_1.default.deepEqual(await stands(item, job), ['5', '262.00', '80.00'], 'a delivery pays for the freight of other goods');
                // Not before the day from which the freight counts.
                await deliver('1', w.now(0));
                strict_1.default.deepEqual(await stands(item, job), [
                    '5',
                    '262.00',
                    '160.00',
                ]);
                // Nothing left the shelf since, so the freight can be undone.
                await undo();
                strict_1.default.deepEqual(await stands(item, job), [
                    '5',
                    '250.00',
                    '160.00',
                ]);
            });
            await t.test('BATCH-271: of two deliveries side by side each pays its own freight', async () => {
                const one = await start('FAN', '1');
                const two = await direct('FAN again', one.item, '2');
                const first = await one.deliver('1');
                const second = await two.deliver('2');
                await broughtBack(two.job);
                await freight('24', second);
                strict_1.default.deepEqual(await stands(one.item, two.job), ['6', '342.00', '92.00'], 'half the freight went back to the shelf with its unit');
                strict_1.default.equal(await d.cost(one.job), '80.00');
                await freight('12', first);
                strict_1.default.deepEqual(await stands(one.item, one.job), [
                    '6',
                    '342.00',
                    '92.00',
                ]);
                strict_1.default.equal(await d.cost(two.job), '92.00');
            });
            await t.test('BATCH-271: a line delivered straight to the customer is planned at 40.00 and used at 40.00, once', async () => {
                const item = await w.item('TANK', { standard_cost_cad: '40' });
                const job = await d.job('Tank on site', [[item, '1', true]]);
                const figures = async () => {
                    const { costPlan } = (await w.world.read(part_for_record_designs_js_1.JOB, job.recordId));
                    strict_1.default.ok(costPlan?.status === 'available');
                    return {
                        planned: costPlan.plan.lines.map((l) => [
                            l.item,
                            l.quantity,
                            l.minor,
                        ]),
                        used: costPlan.parts.map((l) => [
                            l.item,
                            l.quantity,
                            l.minor,
                        ]),
                        other: costPlan.other.map((l) => l.minor),
                    };
                };
                const planned = [[item, '1', '4000']];
                strict_1.default.deepEqual(await figures(), {
                    planned,
                    used: [],
                    other: [],
                });
                const order = await w.order('Tank order', [
                    { item, quantity: '1', for: job.lines[0], rate: '40' },
                ]);
                const arrival = await w.arrival('Tank truck', order.recordId, [
                    { item, quantity: '1', origin: order.lines[0], cost: '40' },
                ]);
                await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, arrival));
                strict_1.default.deepEqual(await figures(), { planned, used: planned, other: [] }, 'a direct delivery is not planned and used once');
                strict_1.default.equal(await d.cost(job.recordId), '40.00');
                // Its freight is a cost of the job beside its parts, not planned.
                await freight('12', arrival);
                strict_1.default.deepEqual(await figures(), {
                    planned,
                    used: planned,
                    other: ['1200'],
                });
                strict_1.default.equal(await d.cost(job.recordId), '52.00');
            });
            await t.test('what came back before the freight takes its own part of it', async () => {
                const { item, job, deliver } = await start('MOTOR', '2');
                const arrival = await deliver('2');
                await broughtBack(job);
                strict_1.default.deepEqual(await stands(item, job), [
                    '6',
                    '330.00',
                    '80.00',
                ]);
                await freight('24', arrival);
                strict_1.default.deepEqual(await stands(item, job), [
                    '6',
                    '342.00',
                    '92.00',
                ]);
            });
            strict_1.default.deepEqual(await (0, direct_delivery_world_js_1.stockDifference)(w, pool), [
                { difference: '0', first: null },
            ]);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
