// postgres-suite: postgres-219 (estimate 120 s)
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
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
} from '../../packages/customization/src/index.js';
import { ownerBookingsIds } from '../../packages/customization/src/booking-slot.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ARRIVAL,
  changed,
  entity,
  JOB,
  ns,
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';
import {
  OUTSIDE,
  partForRecordBooks,
  withBills,
} from '../helpers/part-for-record-books.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';

const LOADER = entity('custom_loader');
const SCHEDULE_RIGHT = `${ns}permission.${ARRIVAL}_create`;
/**
 * Jobs also book a loader, so a job has a bookings query with a right of its
 * own; an arrival has a second plain single-record query with another right.
 */
function withBookedJobs(base: Json): Json {
  const typed = changed(base, {
    kind: 'addRecordType',
    label: 'Loader',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  });
  const resources = bookableResourceTargets(typed as never);
  const resource = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: LOADER },
  });
  const slot = draftBookingSlot(
    resources,
    bookingOwnerTargets(typed as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: entity(JOB),
        resourceEntityId: LOADER,
        role: 'loader',
        roleLabel: 'Loader',
      },
    },
    [resource],
  );
  const booked = changed(typed, {
    kind: 'changeSet',
    patches: [resource, slot],
  });
  const queries = booked.queries as Json[];
  const own = queries.find((q) => q.queryId === `${ns}query.${ARRIVAL}_get`)!;
  const second = JSON.parse(
    JSON.stringify(own).replace(
      /"(northstar\.app:(?:query|parameter|selection)\.[^"]+)"/gu,
      '"$1_schedule"',
    ),
  ) as Json;
  (second.permission as Json).targetId = SCHEDULE_RIGHT;
  queries.push(second);
  return booked;
}

test(
  'FREIGHT-COST-1: freight on what is bought for a record costs it once, and its name is told to who may read it',
  { timeout: 600_000 },
  async (t) => {
    const authored = changed(withBills(withBookedJobs(withOrderingFor(true))), {
      kind: 'declareStockCosts',
      entity: entity(OUTSIDE),
    });
    await withEphemeralPostgres(
      'stock-cost-for-record',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'stock-cost-for-record',
          connection,
          pool,
        );
        try {
          const { ledger, drafted, issue } = await partForRecordBooks(w, pool);
          const person = await w.runtime.entry.run(w.manager, (view) =>
            Promise.resolve({
              tenant: view.tenantId,
              environment: view.environmentId,
              principal: view.principalId,
              release: view.release.releaseId,
            }),
          );
          const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [person.tenant, person.environment, person.principal],
              );
              const result = await run(db);
              await db.query('COMMIT');
              return result;
            } catch (error) {
              await db.query('ROLLBACK');
              throw error;
            } finally {
              db.release();
            }
          };
          /** Issues a bill of `cents` and adds all of it to the goods of `receipt`. */
          const added = async (bill: string, amount: string, receipt: string) =>
            scoped(async (db) => {
              const { rows } = await db.query<{ id: string }>(
                'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
                [receipt],
              );
              const of = [
                person.release,
                COMPANY,
                entity(OUTSIDE),
                bill,
                JSON.stringify({
                  amount,
                  split: 'value',
                  receipts: rows[0]!.id,
                }),
              ];
              const plan = (
                await db.query<{ plan: { digest: string; stocked: string } }>(
                  'SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan',
                  of,
                )
              ).rows[0]!.plan;
              await db.query(
                'SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)',
                [
                  person.release,
                  'test:operation.add',
                  ...of.slice(1),
                  plan.digest,
                  randomUUID(),
                ],
              );
              return plan.stocked;
            });
          const jobCost = async (id: string) => {
            const pl = (await w.world.read(JOB, id)).costObjectProfitAndLoss as
              Json | undefined;
            assert.equal(pl?.status, 'available', JSON.stringify(pl));
            return ((pl.totals as Json[])[0]?.cost as string) ?? '0.00';
          };
          const part = await w.item('PART');
          const job = await w.job('Job 1', [[part, '2']], true);

          await t.test(
            'the job gets its share of the freight once, with the goods it takes',
            async () => {
              const order = await w.order('Order 1', [
                { item: part, quantity: '2', for: job.lines[0]!, rate: '16' },
              ]);
              const truck = await w.arrival('Truck 1', order.recordId, [
                {
                  item: part,
                  quantity: '2',
                  origin: order.lines[0]!,
                  cost: '16',
                },
              ]);
              await w.receive(truck);
              const received = { 1200: '32.00', 2100: '-32.00' };
              assert.deepEqual(await ledger(), received);
              const ordered = { ordered_as: order.lines[0]! };
              await assert.rejects(
                issue(
                  OUTSIDE,
                  { item: 'Freight' },
                  { ...ordered, job: job.recordId },
                  '12',
                ),
                /For freight or another extra cost: take Job 1 off this line instead and, once the bill is issued, add the cost to stock; Job 1 then gets its share with the goods it takes\. Then issue the bill again\./u,
                'the freight costs the job beside what it takes',
              );
              assert.deepEqual(await ledger(), received);
              // The way the words name, to its end.
              const freight = async (total: string) => {
                const id = await drafted(
                  OUTSIDE,
                  { item: 'Freight' },
                  ordered,
                  total,
                );
                await w.posted(`${ns}operation.${OUTSIDE}_action_issue`, id);
                return id;
              };
              const bill = await freight('12');
              assert.equal(await jobCost(job.recordId), '0.00');
              assert.equal(await added(bill, '12', truck), '1200');
              const stocked = {
                ...received,
                1200: '44.00',
                2000: '-12.00',
                6000: '0.00',
              };
              assert.deepEqual(await ledger(), stocked);
              assert.equal(await jobCost(job.recordId), '0.00');
              await w.move(JOB, job.recordId, 'open');
              await w.confirmTake(await w.takeSlip(job.recordId));
              assert.equal(
                await jobCost(job.recordId),
                '44.00',
                'the job did not get the freight exactly once',
              );
              // A second freight bill, after the job took the goods.
              assert.equal(await added(await freight('6'), '6', truck), '0');
              assert.equal(
                await jobCost(job.recordId),
                '50.00',
                'the late freight did not reach the job exactly once',
              );
              assert.deepEqual(await ledger(), {
                ...stocked,
                1200: '0.00',
                2000: '-18.00',
                5000: '50.00',
              });
            },
          );

          await t.test(
            'only the read of a record itself tells its name, never another query of its type',
            async () => {
              const order = await w.order('Order 2', [
                { item: part, quantity: '1' },
              ]);
              const truck = await w.arrival('Truck 2', order.recordId, [
                {
                  item: part,
                  quantity: '1',
                  origin: order.lines[0]!,
                  cost: '1',
                },
              ]);
              const asked = (
                type: string,
                record: string,
                other: string,
                revoked: string | null,
              ) =>
                scoped(async (db) => {
                  await db.query('SAVEPOINT whole');
                  if (revoked)
                    assert.ok(
                      (
                        await db.query(
                          'UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id=$1 AND revoked_at IS NULL',
                          [revoked],
                        )
                      ).rowCount,
                      revoked,
                    );
                  const { rows } = await db.query<{
                    name: string | null;
                    other: boolean;
                  }>(
                    `SELECT north_star_internal.stock_cost_names($1,$2,$3,ARRAY[$4::uuid])->>$4::text AS name,
                       north_star_internal.ledger_may($1,$5,$3) AS other`,
                    [COMPANY, person.release, entity(type), record, other],
                  );
                  await db.query('ROLLBACK TO SAVEPOINT whole');
                  return rows[0]!;
                });
              for (const [type, record, name, other] of [
                [
                  JOB,
                  job.recordId,
                  'Jobs Job 1',
                  ownerBookingsIds(entity(JOB)).permissionId,
                ],
                [ARRIVAL, truck, 'Arrivals Truck 2', SCHEDULE_RIGHT],
              ] as const) {
                const ask = (revoked: string | null) =>
                  asked(type, record, other, revoked);
                assert.deepEqual(await ask(null), { name, other: true });
                assert.deepEqual(
                  await ask(`${ns}permission.${type}_read`),
                  { name: null, other: true },
                  'another right than the read of the record told its name',
                );
                assert.deepEqual(await ask(other), { name, other: false });
              }
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
