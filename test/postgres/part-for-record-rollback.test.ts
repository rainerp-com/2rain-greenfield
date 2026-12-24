// postgres-suite: postgres-241 (estimate 240 s)
/**
 * PART-FOR-JOB-1, review round 1: a design without ordering for a record's
 * lines would let go nothing that arrived for them, so none is entered while
 * something is held. Through the Customize service an owner uses, and at the
 * switch itself. Once taken or let go, the change can be rolled back, and made
 * again finds nothing left over.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  JOB,
  orderingChange,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';

for (const holding of [false, true])
  test(
    `PART-FOR-JOB-1: ordering for a record is not undone while something is held${holding ? ', where a move holds too' : ''}`,
    { timeout: 900_000 },
    async () => {
      const slug = `part-for-record-rollback${holding ? '-hold' : ''}`;
      const authored = withoutOrderingFor(holding);
      await withEphemeralPostgres(
        slug,
        async ({ connection, pool }) => {
          const w = await partForRecordService(
            authored,
            orderingChange(authored),
            slug,
            connection,
            pool,
          );
          try {
            const rollback = () =>
              w.service.rollback().then(
                ({ status }) => status,
                (error: unknown) =>
                  `${String((error as { code?: string }).code)}: ${String((error as Error).message)}`,
              );
            // In draft where a move holds: what the move holds is not counted.
            const receive = async (name: string) => {
              const pump = await w.item(`PUMP-${name}`);
              const j = await w.job(
                name,
                [
                  [pump, '2'],
                  [pump, '1'],
                ],
                holding,
              );
              const o = await w.order(`Order ${name}`, [
                { item: pump, quantity: '2', for: j.lines[0]! },
                { item: pump, quantity: '1', for: j.lines[1]! },
              ]);
              await w.receive(
                await w.arrival(`Truck ${name}`, o.recordId, [
                  {
                    item: pump,
                    quantity: '2',
                    origin: o.lines[0]!,
                    cost: '4',
                  },
                  {
                    item: pump,
                    quantity: '1',
                    origin: o.lines[1]!,
                    cost: '4',
                  },
                ]),
              );
              return j;
            };
            const j = await receive('One');
            if (holding) {
              // Another job holds by its own move, which the design before
              // this change lets go too: that alone keeps nobody here.
              const pump = await w.item('PUMP');
              const shelf = await w.order('Shelf', [
                { item: pump, quantity: '1' },
              ]);
              await w.receive(
                await w.arrival('Shelf truck', shelf.recordId, [
                  {
                    item: pump,
                    quantity: '1',
                    origin: shelf.lines[0]!,
                    cost: '4',
                  },
                ]),
              );
              const own = await w.job('Own hold', [[pump, '1']]);
              assert.equal(await w.heldFor(own.lines[0]!), 1);
            }
            assert.match(
              await rollback(),
              /^CUSTOMIZE_ARRIVALS_HELD: The design without “Order what its lines are short of” cannot be live yet\. 2 reservations hold what arrived for the lines of 1 record,/u,
              'the change was rolled back and nothing lets the goods go',
            );
            const { rows } = await pool.query<{
              tenant: string;
              env: string;
              release: string;
              before: string;
            }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS env, p.release_id AS release,
                      (SELECT h.from_release_id FROM platform.release_activation_history h
                        WHERE (h.tenant_id, h.environment_id, h.to_release_id) = (p.tenant_id, p.environment_id, p.release_id) LIMIT 1) AS before
                 FROM platform.active_release_pointers p`,
            );
            const live = rows[0]!;
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await assert.rejects(
                client.query(
                  'UPDATE platform.active_release_pointers SET release_id=$1, fence=fence+1 WHERE (tenant_id,environment_id)=($2,$3)',
                  [live.before, live.tenant, live.env],
                ),
                { message: 'stock.arrivalsHeld', detail: '2 1' },
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
            if (holding) {
              // The move that ends it lets both go; no "Let go" beside it.
              await assert.rejects(
                w.letGo(j.lines[0]!),
                /A hold is released by its own record, not here/u,
                'a hold was let go beside the move that does it',
              );
              await w.move(JOB, j.recordId, 'open');
              await w.move(JOB, j.recordId, 'cancel');
            } else {
              assert.equal(await w.letGo(j.lines[1]!), 1);
              assert.match(await rollback(), /1 reservation holds/u);
              // The job takes both: its own two and the one let go.
              await w.confirmTake(await w.takeSlip(j.recordId));
            }
            assert.deepEqual(
              [await w.heldFor(j.lines[0]!), await w.heldFor(j.lines[1]!)],
              [0, 0],
            );
            assert.equal(await rollback(), 'rolledBack');
            if (holding) return;
            // Made again: nothing is left over, and an arrival is held.
            await w.publish(orderingChange(authored));
            assert.deepEqual(await w.holds(), []);
            const again = await receive('Two');
            assert.deepEqual(
              [
                await w.heldFor(again.lines[0]!),
                await w.heldFor(again.lines[1]!),
              ],
              [2, 1],
            );
          } finally {
            await w.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
    },
  );
