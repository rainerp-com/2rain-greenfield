// postgres-suite: postgres-557 (estimate 150 s)
/**
 * SHOP-RESULT-2, H1 and H2: a job finished into stock takes what each shop holds
 * of it, once: 60.00 from North's shelf and 40.00 from South's are 100.00 in
 * stock, never 200.00, and the undo takes 100.00 out again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { goodsMarksWorld } from '../helpers/goods-marks-world.js';

test(
  'a job of two shops goes into stock at its cost, once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'goods-marks-finished',
      async ({ connection, pool }) => {
        const w = await goodsMarksWorld(
          'goods-marks-finished',
          connection,
          pool,
        );
        try {
          const { North, South } = w.names;
          const north = await w.shelfOf('NORTH', North);
          const south = await w.shelfOf('SOUTH', South);
          const [bar, kit, frame, gate] = [
            await w.item('BAR'),
            await w.item('KIT'),
            await w.item('FRAME'),
            await w.item('GATE'),
          ];
          await w.shelfAt(north, [[bar, '20', '15']]);
          await w.shelfAt(south, [[kit, '10', '40']]);
          const job = async (name: string, makes: string) => {
            const { recordId } = await w.making(name, makes, '1', [
              [bar, '4'],
              [kit, '1'],
            ]);
            await w.takeFrom(recordId, [north, south]);
            return recordId;
          };

          await t.test('60.00 and 40.00 are 100.00, and back', async () => {
            const made = await job('Job 1', frame);
            assert.deepEqual(
              await w.byShop(),
              { North: 6000, South: 4000 },
              'the cost of a job stands on the wrong shop',
            );
            const finish = await w.pressFinish(made);
            const read = await w.review(w.IDS.finish, finish);
            assert.match(
              read.summary,
              /at CAD 100\.00\. Job 1 holds CAD 100\.00/u,
            );
            assert.match(
              read.summary,
              /credit 5000 \(5000\) CAD (?:60\.00 of North, 5000 \(5000\) CAD 40\.00 of South|40\.00 of South, 5000 \(5000\) CAD 60\.00 of North), on Job 1\./u,
            );
            await w.putIn(finish);
            assert.deepEqual(await w.held(frame), ['1', '100.00']);
            assert.deepEqual(
              await w.byShop(),
              {},
              'the cost of a job stands on the wrong shop',
            );
            await w.takeOut(await w.pressUndo(finish));
            assert.deepEqual(await w.held(frame), ['0', '0.00']);
            assert.deepEqual(
              await w.byShop(),
              { North: 6000, South: 4000 },
              'the cost of a job stands on the wrong shop',
            );
            await w.putIn(await w.finished(made, frame, '1'));
            assert.deepEqual(
              await w.byShop(),
              {},
              'the cost of a job stands on the wrong shop',
            );
          });

          await t.test(
            'who may not see the shops finishes it all the same',
            async () => {
              const made = await job('Job 2', gate);
              await w.outside(made, '45');
              const { rows } = await pool.query<{ id: string }>(
                "SELECT record_id AS id FROM platform.ledger_entries WHERE reason_code='openItem.issue' ORDER BY entry_number DESC LIMIT 1",
              );
              assert.ok(rows[0]);
              assert.deepEqual(
                await w.byShop(),
                {
                  North: 6000,
                  South: 4000,
                  '-': 4500,
                },
                'the cost of a job stands on the wrong shop',
              );
              await w.setArchived(South, true);
              await w.withoutShopRead(async () =>
                w.putIn(await w.finished(made, gate, '1')),
              );
              await w.setArchived(South, false);
              assert.deepEqual(await w.held(gate), ['1', '145.00']);
              assert.deepEqual(
                await w.byShop(),
                {},
                'the cost of a job stands on the wrong shop',
              );
            },
          );

          await t.test(
            '30.00 taken for North without the job still refuses the finish',
            async () => {
              const { recordId } = await w.making('Job 3', frame, '1', [
                [bar, '2'],
              ]);
              const slip = await w.takeFrom(recordId, [north]);
              // As a design that recorded no job on its takes booked it: the
              // cost is North's and names no job. A storage step.
              const db = await pool.connect();
              try {
                await db.query('SET session_replication_role = replica');
                const { rowCount } = await db.query(
                  `WITH alone AS (INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
                     SELECT s.tenant_id,s.environment_id,s.company_id,jsonb_build_array(s.members->1) FROM platform.ledger_dimension_sets s
                      WHERE s.members @> jsonb_build_array(jsonb_build_object('recordId',$1::text)) RETURNING set_id)
                   UPDATE platform.ledger_lines l SET dimension_set_id=alone.set_id FROM alone,platform.ledger_entries x
                    WHERE x.entry_id=l.entry_id AND l.dimension_set_id IS NOT NULL AND x.record_id IN (
                      SELECT m.transaction_id FROM platform.inventory_movement_facts m WHERE m.source_record_id=$2)`,
                  [recordId, slip],
                );
                assert.equal(rowCount, 1);
              } finally {
                await db.query('RESET session_replication_role');
                db.release();
              }
              assert.deepEqual(
                await w.byShop(),
                { North: 3000 },
                'the cost of a job stands on the wrong shop',
              );
              assert.deepEqual(
                await w.jobByShop(recordId),
                {},
                'the cost of a job stands on the wrong shop',
              );
              await assert.rejects(
                w.finished(recordId, frame, '1').then(w.putIn),
                /without recording their cost on it/u,
              );
              assert.deepEqual(
                await w.byShop(),
                { North: 3000 },
                'the cost of a job stands on the wrong shop',
              );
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
