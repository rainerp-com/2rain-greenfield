// postgres-suite: postgres-687 (estimate 116 s)
/**
 * RETURN-PART-1: the database's own rule, for every return of every version
 * and from any writer: what is back never exceeds what went out. In a company
 * without stock books, where costs may be partly unknown.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';

test(
  'no return brings back more than went out, whoever writes it',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, false);
        const { pool } = w;
        const columns = (
          await pool.query<{ names: string }>(
            `SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) AS names FROM pg_attribute
              WHERE attrelid='platform.inventory_movement_facts'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
          )
        ).rows[0]!.names;
        /** A return written straight into the facts, as no kernel would. */
        const direct = (
          db: PoolClient,
          line: string,
          quantity: string,
          change: Record<string, unknown> = {},
        ) =>
          db.query(
            `INSERT INTO platform.inventory_movement_facts (${columns})
              SELECT ${columns} FROM (SELECT (jsonb_populate_record(NULL::platform.inventory_movement_facts,
                to_jsonb(m)||jsonb_build_object('movement_id',gen_random_uuid(),'transaction_id',gen_random_uuid(),
                  'effect','return','quantity_delta',$2::numeric,'reversal_of_movement_id',m.movement_id)||$3::jsonb)).*
                FROM platform.inventory_movement_facts m WHERE m.effect='issue' AND m.source_line_id=$1) direct`,
            [line, quantity, JSON.stringify(change)],
          );
        const inTransaction = async (
          run: (db: PoolClient) => Promise<void>,
          begin = 'BEGIN',
        ) => {
          const db = await pool.connect();
          try {
            await db.query(begin);
            await run(db);
          } finally {
            await db.query('ROLLBACK');
            db.release();
          }
        };
        const slip = await p.slipOf('7', [['7', '5']]);

        await t.test('6 more on a slip with 5 out is refused', async () => {
          await p.putBack(slip, '2');
          await inTransaction(async (db) => {
            await assert.rejects(
              direct(db, slip.line, '6'),
              { message: 'inventory.returnExceedsIssue' },
              'more came back than went out',
            );
          });
          await inTransaction(async (db) => {
            await direct(db, slip.line, '5');
            await assert.rejects(direct(db, slip.line, '0.0001'), {
              message: 'inventory.returnExceedsIssue',
            });
          });
        });

        await t.test('a return is of the movement it names', async () => {
          for (const change of [
            { item_id: randomUUID() },
            { location_id: randomUUID() },
            { base_unit_id: 'KG' },
            { cost_object_record_id: randomUUID() },
            { source_line_id: randomUUID() },
          ])
            await inTransaction(async (db) => {
              await assert.rejects(
                direct(db, slip.line, '1', change),
                { message: 'inventory.returnMismatch' },
                Object.keys(change)[0],
              );
            });
        });

        await t.test('an older snapshot cannot judge a return', async () => {
          await inTransaction(async (db) => {
            await assert.rejects(direct(db, slip.line, '1'), {
              message: 'inventory.returnIsolation',
            });
          }, 'BEGIN ISOLATION LEVEL REPEATABLE READ');
        });

        await t.test(
          'the page keeps saying parts are out until all are back',
          async () => {
            const own = await w.createHeader();
            const item = await p.newItem();
            await p.receive(item, [['7', '5']]);
            const drafted = await w.draft('7', undefined, false, item, own);
            await w.post(await w.review(drafted.id));
            const taken = { id: drafted.id, line: drafted.line, item };
            const out = async () => {
              const page = (await w.world.read(w.f.name, own))
                .costObjectProfitAndLoss;
              assert.ok(page?.status === 'available');
              return page.partsNotIncluded;
            };
            assert.equal(await out(), 1);
            await p.putBack(taken, '2');
            assert.equal(await out(), 1, 'the page says no parts are missing');
            await p.putBack(taken);
            assert.equal(await out(), 0);
          },
        );

        await t.test(
          'a partly known cost comes back in the same shares',
          async () => {
            const item = await p.newItem();
            await p.receive(item, [
              ['1', '10'],
              ['2', null],
            ]);
            const mixed = await p.take(item, '3');
            for (const quantity of ['1', '1', '1'])
              await p.putBack(mixed, quantity);
            const { rows } = await pool.query(
              `SELECT m.disposition,k.minor_delta::text AS minor,m.unvalued_quantity_delta AS unknown,k.covered_quantity_delta AS known,k.unit_cost AS rate
                 FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
                WHERE m.effect='return' AND m.source_line_id=$1 ORDER BY m.recorded_at`,
              [mixed.line],
            );
            assert.deepEqual(
              rows,
              ['333', '334', '333'].map((minor) => ({
                disposition: 'partial',
                minor,
                unknown: { n: '2', d: '3' },
                known: { n: '1', d: '3' },
                rate: { n: '10', d: '1' },
              })),
            );
          },
        );

        // Last: the direct return it commits has no approval, so the company's
        // cost history is withheld from here on.
        await t.test(
          'two direct returns of 4 on 7 at once: the second waits, then is refused',
          async () => {
            const raced = await p.slipOf('7', [['7', '5']]);
            const [first, second] = [
              await pool.connect(),
              await pool.connect(),
            ];
            try {
              await first.query('BEGIN');
              await second.query('BEGIN');
              const pid = (
                await second.query<{ pid: number }>(
                  'SELECT pg_backend_pid() AS pid',
                )
              ).rows[0]!.pid;
              await direct(first, raced.line, '4');
              const waiting = direct(second, raced.line, '4').then(
                () => null,
                (error: unknown) => error as Error,
              );
              const deadline = performance.now() + 10_000;
              let blocked = false;
              while (!blocked && performance.now() < deadline)
                blocked = (
                  await pool.query<{ blocked: boolean }>(
                    'SELECT cardinality(pg_blocking_pids($1))>0 AS blocked',
                    [pid],
                  )
                ).rows[0]!.blocked;
              await first.query('COMMIT');
              const error = await waiting;
              assert.equal(
                error?.message,
                'inventory.returnExceedsIssue',
                'both returns of 4 on 7 were saved',
              );
              assert.ok(blocked, 'the second return never waited');
            } finally {
              for (const db of [first, second]) {
                await db.query('ROLLBACK');
                db.release();
              }
            }
          },
        );
      },
      true,
      'unmanaged',
    ),
);
