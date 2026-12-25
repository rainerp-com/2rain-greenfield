// postgres-suite: postgres-488 (estimate 150 s)
/**
 * WAITING-STOCK-1 on PostgreSQL with two connections in a forced order: two
 * arrivals of one item, an arrival beside a cancelled record, and two records
 * that let go what the other waits for. Nothing is held twice, nothing for a
 * record that ended, and neither person is refused.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  entity,
  JOB,
  withOrderingFor,
  withWaits,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'WAITING-STOCK-1: two people free the same stock at one moment',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'waiting-stock-races',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withWaits(withOrderingFor()),
          'waiting-stock-races',
          connection,
          pool,
        );
        const { bring, held, truck } = waitingSteps(w);
        const waits = async (n: number) => {
          for (let i = 0; ; i += 1) {
            const { rows } = await pool.query<{ on: string }>(
              `SELECT wait_event AS on FROM pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock' ORDER BY 1`,
            );
            if (rows.length >= n) return rows.map((r) => r.on);
            assert.ok(i < 400, `only ${String(rows.length)} sessions queued`);
            await sleep(25);
          }
        };
        /** `first` runs until it writes to `table`; `second` starts then. */
        const inOrder = async (
          table: string,
          first: () => Promise<unknown>,
          second: () => Promise<unknown>,
        ) => {
          const blocker = await pool.connect();
          const both: Promise<unknown>[] = [];
          let queued: string[] = [];
          try {
            await blocker.query('BEGIN');
            await blocker.query(`LOCK TABLE ${table} IN SHARE MODE`);
            both.push(first());
            await waits(1);
            both.push(second());
            queued = await waits(2);
            await blocker.query('COMMIT');
          } catch (error) {
            await blocker.query('ROLLBACK').catch(() => undefined);
            throw error;
          } finally {
            blocker.release();
            await Promise.allSettled(both);
          }
          await Promise.all(both);
          return queued;
        };
        const RESERVATION = w.table(entity('reservation')).name;
        const BALANCE = w.table(entity('posted_stock_balance')).name;
        try {
          await t.test('two arrivals', async () => {
            const seal = await w.item('SEAL');
            const k = await w.job('K', [[seal, '4']], true);
            const l = await w.job('L', [[seal, '4']], true);
            const [a, b] = [await truck(seal, '3'), await truck(seal, '3')];
            const queued = await inOrder(
              RESERVATION,
              () => w.receive(a),
              // What a person sees of a receipt posted in between: the cost
              // changed, look again. As before; they confirm it again.
              () =>
                w.receive(b).catch((error: { code?: string }) => {
                  assert.equal(error.code, 'INVENTORY_DOCUMENT_REVIEW_CHANGED');
                  return w.receive(b);
                }),
            );
            assert.ok(
              queued.includes('advisory'),
              `the second arrival does not wait for the stock: ${queued.join()}`,
            );
            assert.deepEqual(
              await held(k, l),
              [4, 2],
              'two arrivals at one moment held other than 6 in all, oldest first',
            );
          });

          await t.test('the oldest is cancelled meanwhile', async () => {
            const belt = await w.item('BELT');
            const k = await w.job('Ends', [[belt, '4']]);
            const l = await w.job('Stays', [[belt, '4']]);
            const a = await truck(belt, '6');
            await inOrder(
              // The cancellation has its row and stops at its evidence.
              'platform.trust_business_change_documents',
              () => w.move(JOB, k.recordId, 'cancel'),
              () => w.receive(a),
            );
            assert.deepEqual(
              await held(k, l),
              [0, 4],
              'free stock was held for a record that had just ended',
            );
          });

          await t.test('two records let go at one moment', async () => {
            const [cap, nut] = [await w.item('CAP'), await w.item('NUT')];
            const one = await w.job('One', [
              [cap, '2'],
              [nut, '2'],
            ]);
            const two = await w.job('Two', [
              [nut, '2'],
              [cap, '2'],
            ]);
            // One holds the caps and waits for nuts; Two the other way round.
            await bring(cap, '2');
            await bring(nut, '2');
            assert.equal(await w.letGo(one.lines[1]!), 1);
            const now = async () => [
              await w.heldFor(one.lines[0]!),
              await w.heldFor(one.lines[1]!),
              await w.heldFor(two.lines[0]!),
              await w.heldFor(two.lines[1]!),
            ];
            assert.deepEqual(await now(), [2, 0, 2, 0]);
            await inOrder(
              RESERVATION,
              () => w.move(JOB, one.recordId, 'cancel'),
              () => w.move(JOB, two.recordId, 'cancel'),
            );
            assert.deepEqual(
              await now(),
              [0, 0, 0, 0],
              'a cancelled record holds what the other let go',
            );
          });

          await t.test('an arrival and a cancel lock crosswise', async () => {
            const [ring, rod] = [await w.item('RING'), await w.item('ROD')];
            /** A job with a chosen ID: records are locked in the order of theirs. */
            const job = async (
              first: string,
              name: string,
              parts: readonly string[],
            ) => {
              const id = first + randomUUID().slice(1);
              await w.world.create(
                JOB,
                { name },
                { customer: w.customer, location: w.main },
                id,
              );
              const lines: string[] = [];
              for (const [k, product] of parts.entries())
                lines.push(
                  (
                    await w.world.create(
                      `${JOB}_lines`,
                      {
                        line_number: String(k + 1),
                        description: 'Part',
                        needed: '2',
                      },
                      { parent: id, product },
                    )
                  ).recordId,
                );
              await w.move(JOB, id, 'open');
              return { recordId: id, lines };
            };
            const k = await job('f', 'Holds rings', [ring, rod]);
            await bring(ring, '2');
            const l = await job('0', 'Waits for both', [ring, rod]);
            // Enough for both, so the arrival locks both.
            const rods = await truck(rod, '4');
            // The cancel has K and wants L, for its rings; the arrival has L
            // and wants K, which waits for rods. PostgreSQL ends one of them.
            const ended = async () =>
              Number(
                (
                  await pool.query<{ n: string }>(
                    'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname = current_database()',
                  )
                ).rows[0]!.n,
              );
            const before = await ended();
            await inOrder(
              RESERVATION,
              () => w.move(JOB, k.recordId, 'cancel'),
              () => w.receive(rods),
            );
            for (let i = 0; i < 100 && (await ended()) === before; i += 1)
              await sleep(50);
            assert.equal(await ended(), before + 1, 'the two never met');
            const now = async (id: string) => w.heldFor(id);
            assert.deepEqual(
              [
                await now(k.lines[0]!),
                await now(k.lines[1]!),
                await now(l.lines[0]!),
                await now(l.lines[1]!),
              ],
              [0, 0, 2, 2],
              'an arrival or a cancel was lost in a deadlock',
            );
          });

          await t.test(
            'an arrival beside a cancellation of its line',
            async () => {
              const hub = await w.item('HUB');
              const k = await w.job('Late end', [[hub, '3']]);
              const l = await w.job('Next one', [[hub, '3']]);
              const a = await truck(hub, '3');
              // The arrival is writing; the cancellation then lets go again.
              await inOrder(
                BALANCE,
                () => w.receive(a),
                () => w.move(JOB, k.recordId, 'cancel'),
              );
              assert.deepEqual(
                await held(k, l),
                [0, 3],
                'what the cancelled record had just got stayed with it',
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
