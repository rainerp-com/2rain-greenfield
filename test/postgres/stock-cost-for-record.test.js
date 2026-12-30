"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-495 (estimate 210 s)
/**
 * FREIGHT-COST-1 beside PART-FOR-JOB-1, and who may read a record a cost is
 * for. By hand:
 *
 * | step                                    | stock | expense | job cost |
 * | 2 for the job at 16.00                  | 32.00 |         |     0.00 |
 * | 12.00 of freight is billed, no job      | 32.00 |   12.00 |     0.00 |
 * | the freight is added to stock           | 44.00 |    0.00 |     0.00 |
 * | the job takes 2                         |  0.00 |    0.00 |    44.00 |
 * | 6.00 more, billed and added afterwards  |  0.00 |    0.00 |    50.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const LOADER = (0, part_for_record_designs_js_1.entity)('custom_loader');
const SCHEDULE_RIGHT = `${part_for_record_designs_js_1.ns}permission.${part_for_record_designs_js_1.ARRIVAL}_create`;
/**
 * Jobs also book a loader, so a job has a bookings query with a right of its
 * own; an arrival has a second plain single-record query with another right.
 */
function withBookedJobs(base) {
    const typed = (0, part_for_record_designs_js_1.changed)(base, {
        kind: 'addRecordType',
        label: 'Loader',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    });
    const resources = (0, index_js_1.bookableResourceTargets)(typed);
    const resource = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: LOADER },
    });
    const slot = (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(typed), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            resourceEntityId: LOADER,
            role: 'loader',
            roleLabel: 'Loader',
        },
    }, [resource]);
    const booked = (0, part_for_record_designs_js_1.changed)(typed, {
        kind: 'changeSet',
        patches: [resource, slot],
    });
    const queries = booked.queries;
    const own = queries.find((q) => q.queryId === `${part_for_record_designs_js_1.ns}query.${part_for_record_designs_js_1.ARRIVAL}_get`);
    const second = JSON.parse(JSON.stringify(own).replace(/"(northstar\.app:(?:query|parameter|selection)\.[^"]+)"/gu, '"$1_schedule"'));
    second.permission.targetId = SCHEDULE_RIGHT;
    queries.push(second);
    return booked;
}
(0, node_test_1.default)('FREIGHT-COST-1: freight on what is bought for a record costs it once, and its name is told to who may read it', { timeout: 600_000 }, async (t) => {
    const authored = (0, part_for_record_designs_js_1.changed)((0, part_for_record_books_js_1.withBills)(withBookedJobs((0, part_for_record_designs_js_1.withOrderingFor)(true))), {
        kind: 'declareStockCosts',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE),
    });
    await (0, postgres_js_1.withEphemeralPostgres)('stock-cost-for-record', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'stock-cost-for-record', connection, pool);
        try {
            const { ledger, drafted, issue } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
            const person = await w.runtime.entry.run(w.manager, (view) => Promise.resolve({
                tenant: view.tenantId,
                environment: view.environmentId,
                principal: view.principalId,
                release: view.release.releaseId,
            }));
            const scoped = async (run) => {
                const db = await pool.connect();
                try {
                    await db.query('BEGIN');
                    await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [person.tenant, person.environment, person.principal]);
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
            /** Issues a bill of `cents` and adds all of it to the goods of `receipt`. */
            const added = async (bill, amount, receipt) => scoped(async (db) => {
                const { rows } = await db.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [receipt]);
                const of = [
                    person.release,
                    agent_world_js_1.COMPANY,
                    (0, part_for_record_designs_js_1.entity)(part_for_record_books_js_1.OUTSIDE),
                    bill,
                    JSON.stringify({
                        amount,
                        split: 'value',
                        receipts: rows[0].id,
                    }),
                ];
                const plan = (await db.query('SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan', of)).rows[0].plan;
                await db.query('SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)', [
                    person.release,
                    'test:operation.add',
                    ...of.slice(1),
                    plan.digest,
                    (0, node_crypto_1.randomUUID)(),
                ]);
                return plan.stocked;
            });
            const jobCost = async (id) => {
                const pl = (await w.world.read(part_for_record_designs_js_1.JOB, id)).costObjectProfitAndLoss;
                strict_1.default.equal(pl?.status, 'available', JSON.stringify(pl));
                return pl.totals[0]?.cost ?? '0.00';
            };
            const part = await w.item('PART');
            const job = await w.job('Job 1', [[part, '2']], true);
            await t.test('the job gets its share of the freight once, with the goods it takes', async () => {
                const order = await w.order('Order 1', [
                    { item: part, quantity: '2', for: job.lines[0], rate: '16' },
                ]);
                const truck = await w.arrival('Truck 1', order.recordId, [
                    {
                        item: part,
                        quantity: '2',
                        origin: order.lines[0],
                        cost: '16',
                    },
                ]);
                await w.receive(truck);
                const received = { 1200: '32.00', 2100: '-32.00' };
                strict_1.default.deepEqual(await ledger(), received);
                const ordered = { ordered_as: order.lines[0] };
                await strict_1.default.rejects(issue(part_for_record_books_js_1.OUTSIDE, { item: 'Freight' }, { ...ordered, job: job.recordId }, '12'), /For freight or another extra cost: take Job 1 off this line instead and, once the bill is issued, add the cost to stock; Job 1 then gets its share with the goods it takes\. Then issue the bill again\./u, 'the freight costs the job beside what it takes');
                strict_1.default.deepEqual(await ledger(), received);
                // The way the words name, to its end.
                const freight = async (total) => {
                    const id = await drafted(part_for_record_books_js_1.OUTSIDE, { item: 'Freight' }, ordered, total);
                    await w.posted(`${part_for_record_designs_js_1.ns}operation.${part_for_record_books_js_1.OUTSIDE}_action_issue`, id);
                    return id;
                };
                const bill = await freight('12');
                strict_1.default.equal(await jobCost(job.recordId), '0.00');
                strict_1.default.equal(await added(bill, '12', truck), '1200');
                const stocked = {
                    ...received,
                    1200: '44.00',
                    2000: '-12.00',
                    6000: '0.00',
                };
                strict_1.default.deepEqual(await ledger(), stocked);
                strict_1.default.equal(await jobCost(job.recordId), '0.00');
                await w.move(part_for_record_designs_js_1.JOB, job.recordId, 'open');
                await w.confirmTake(await w.takeSlip(job.recordId));
                strict_1.default.equal(await jobCost(job.recordId), '44.00', 'the job did not get the freight exactly once');
                // A second freight bill, after the job took the goods.
                strict_1.default.equal(await added(await freight('6'), '6', truck), '0');
                strict_1.default.equal(await jobCost(job.recordId), '50.00', 'the late freight did not reach the job exactly once');
                strict_1.default.deepEqual(await ledger(), {
                    ...stocked,
                    1200: '0.00',
                    2000: '-18.00',
                    5000: '50.00',
                });
            });
            await t.test('only the read of a record itself tells its name, never another query of its type', async () => {
                const order = await w.order('Order 2', [
                    { item: part, quantity: '1' },
                ]);
                const truck = await w.arrival('Truck 2', order.recordId, [
                    {
                        item: part,
                        quantity: '1',
                        origin: order.lines[0],
                        cost: '1',
                    },
                ]);
                const asked = (type, record, other, revoked) => scoped(async (db) => {
                    await db.query('SAVEPOINT whole');
                    if (revoked)
                        strict_1.default.ok((await db.query('UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL', [revoked])).rowCount, revoked);
                    const { rows } = await db.query(`SELECT north_star_internal.stock_cost_names($1,$2,$3,ARRAY[$4::uuid])->>$4::text AS name,
                       north_star_internal.ledger_may($1,$5,$3) AS other`, [agent_world_js_1.COMPANY, person.release, (0, part_for_record_designs_js_1.entity)(type), record, other]);
                    await db.query('ROLLBACK TO SAVEPOINT whole');
                    return rows[0];
                });
                for (const [type, record, name, other] of [
                    [
                        part_for_record_designs_js_1.JOB,
                        job.recordId,
                        'Jobs Job 1',
                        (0, booking_slot_js_1.ownerBookingsIds)((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).permissionId,
                    ],
                    [part_for_record_designs_js_1.ARRIVAL, truck, 'Arrivals Truck 2', SCHEDULE_RIGHT],
                ]) {
                    const ask = (revoked) => asked(type, record, other, revoked);
                    strict_1.default.deepEqual(await ask(null), { name, other: true });
                    strict_1.default.deepEqual(await ask(`${part_for_record_designs_js_1.ns}permission.${type}_read`), { name: null, other: true }, 'another right than the read of the record told its name');
                    strict_1.default.deepEqual(await ask(other), { name, other: false });
                }
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
