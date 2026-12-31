// postgres-suite: postgres-785 (estimate 200 s)
/**
 * FIRST-STOCK-1 on PostgreSQL: a second record type that brings goods in at a cost
 * goes live beside Purchases and is rolled back. Nothing came in by it: averages
 * show and goods are finished as before the trial, also for a role made later.
 * Something came in by it, here or in another own company: neither, for who cannot
 * read it. By hand: 10 bolts at 8.00 are 80.00, two frames take four, 32.00; 10
 * bolts more at 4.00 make 88.00 for 16.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  deliveriesChange,
  DELIVERY,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  costsToldTo,
  deliver,
  PEOPLE,
  press,
  review,
  roleOf,
  valueOf,
} from '../helpers/cost-home-world.js';
import { finishDesign, IDS } from '../helpers/finish-designs.js';
import { finishSteps } from '../helpers/finish-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const { BUYER, MANAGER } = PEOPLE;
const EVEN = [{ difference: '0', first: null }];
const NOTHING = [null, false, false];
const TYPES = [`${DELIVERY}_read`, `${DELIVERY}_lines_read`];

test(
  'FIRST-STOCK-1: a trial by which nothing came in takes nothing away, and one that brought goods in does',
  { timeout: 900_000 },
  async (t) => {
    const authored = withPurchases(finishDesign());
    await withEphemeralPostgres(
      'first-stock-day-before',
      async ({ connection, pool }) => {
        const service = await partForRecordService(
          authored,
          deliveriesChange(authored),
          'first-stock-day-before',
          connection,
          pool,
        );
        try {
          const w = await finishSteps(service, pool);
          const bolt = await w.item('BOLT');
          const frame = await w.item('FRAME');
          await w.shelf([[bolt, '10', '8']]);
          const role = await roleOf(w, pool);
          /** The value of the bolts, what one costs, and whether counts tell it. */
          const told = async (who: typeof BUYER) => {
            const value = await valueOf(w.runtime, who, bolt);
            const { costs, counts } = await costsToldTo(w, pool, who, bolt);
            return [
              typeof value === 'object' ? value.inventory_value : null,
              costs,
              counts,
            ];
          };
          const frames = async (name: string) => {
            const { recordId } = await w.making(name, frame, '2', [
              [bolt, '4'],
            ]);
            await w.take(recordId);
            return w.finished(recordId, frame, '2');
          };
          const finishes = async (finish: string) => {
            const seen = await review(w, BUYER, IDS.finish, finish);
            const done = await press(w, BUYER, IDS.finish, seen);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          const rollBack = async () => {
            const rolled = await w.service.rollback();
            assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
          };
          const unchecked = async (run: (db: PoolClient) => Promise<void>) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query("SET LOCAL session_replication_role='replica'");
              await run(db);
              await db.query('COMMIT');
            } catch (error) {
              await db.query('ROLLBACK');
              throw error;
            } finally {
              db.release();
            }
          };
          /** One stored row once more, with other values. */
          const copy = async (
            db: PoolClient,
            table: string,
            which: string,
            values: Readonly<Record<string, string>>,
          ) => {
            const { rows } = await db.query<{ names: string }>(
              `SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS names FROM pg_attribute
                WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
              [`platform.${table}`],
            );
            const { names } = rows[0]!;
            const { rowCount } = await db.query(
              `INSERT INTO platform.${table}(${names}) SELECT ${names} FROM (SELECT (jsonb_populate_record(m,$1::jsonb)).*
                 FROM platform.${table} m WHERE ${which} LIMIT 1) x`,
              [JSON.stringify(values)],
            );
            assert.equal(rowCount, 1);
          };
          await role(TYPES);
          assert.deepEqual(await told(BUYER), NOTHING);
          assert.deepEqual(await told(MANAGER), ['CAD 80.00', true, true]);
          assert.match(
            String((await w.service.status()).rollbackHides),
            /If goods came in by them, .* If nothing came in by them, nothing changes in who sees costs or finishes goods\./u,
          );
          await rollBack();

          await t.test('nothing came in: averages show again', async () => {
            assert.deepEqual(await told(BUYER), ['CAD 80.00', true, true]);
          });
          await t.test(
            'and a role made later sees them and finishes goods',
            async () => {
              // A new role each time: none can hold the read of a type that is out.
              for (const type of TYPES) {
                await role([type]);
                assert.deepEqual(await told(BUYER), ['CAD 80.00', true, true]);
              }
              await role(TYPES);
              await finishes(await frames('Frames'));
              assert.deepEqual(await w.held(frame), ['2', '32.00']);
              assert.deepEqual(await w.held(bolt), ['6', '48.00']);
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );
          await t.test(
            'it brought goods into another own company, whose cost can come here',
            async () => {
              const other = randomUUID();
              // As that company's own arrival stores it, its checks left out.
              await unchecked(async (db) => {
                await copy(db, 'inventory_posting_configurations', 'true', {
                  legal_entity_id: other,
                });
                await copy(
                  db,
                  'inventory_movement_facts',
                  "effect='receive' AND disposition<>'quantityOnly'",
                  {
                    company_id: other,
                    movement_id: randomUUID(),
                    transaction_id: randomUUID(),
                    source_entity_id: `${ns}entity.${DELIVERY}`,
                    source_line_entity_id: `${ns}entity.${DELIVERY}_lines`,
                  },
                );
              });
              for (const type of TYPES) {
                await role([type]);
                assert.deepEqual(
                  await told(BUYER),
                  NOTHING,
                  'a cost from another company is told',
                );
              }
              await role([]);
              assert.deepEqual(await told(BUYER), ['CAD 48.00', true, true]);
              await unchecked(async (db) => {
                await db.query(
                  'DELETE FROM platform.inventory_movement_facts WHERE company_id=$1',
                  [other],
                );
                await db.query(
                  'DELETE FROM platform.inventory_posting_configurations WHERE legal_entity_id=$1',
                  [other],
                );
              });
              await role(TYPES);
              assert.deepEqual(await told(BUYER), ['CAD 48.00', true, true]);
            },
          );
          await t.test('goods came in by it: it stays closed', async () => {
            await w.publish(deliveriesChange(authored));
            await w.books.enable(
              `${ns}operation.${DELIVERY}_action_receive_stock`,
            );
            await deliver(
              w,
              { item: bolt, quantity: '10', cost: '4' },
              w.instant() as ReturnType<typeof w.now>,
            );
            assert.deepEqual(await w.held(bolt), ['16', '88.00']);
            await rollBack();
            const finish = await frames('More frames');
            for (const type of TYPES) {
              await role([type]);
              assert.deepEqual(
                await told(BUYER),
                NOTHING,
                'an average is told after a rollback',
              );
              await assert.rejects(review(w, BUYER, IDS.finish, finish), {
                code: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
              });
            }
            await role([]);
            assert.deepEqual(await told(BUYER), await told(MANAGER));
            await finishes(finish);
            assert.deepEqual(await w.reconciled(), EVEN);
          });
        } finally {
          await service.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
