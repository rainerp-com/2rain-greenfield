// postgres-suite: postgres-271 (estimate 130 s)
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
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Pool } from 'pg';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  partForRecordBooks,
  withBills,
} from '../helpers/part-for-record-books.js';
import {
  AGAIN,
  entity,
  JOB,
  ns,
  ORDER,
  SENT,
  withGoodsBack,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';

test(
  'PART-FOR-JOB-1: what goes back to the supplier is no longer held for its line, and is short or still to come',
  { timeout: 900_000 },
  async (t) => {
    const authored = withGoodsBack(withBills(withOrderingFor()));
    await withEphemeralPostgres(
      'part-for-record-sent-back',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'part-for-record-sent-back',
          connection,
          pool,
        );
        const reader = new Pool({
          ...connection,
          user: 'north_star_runtime',
          max: 4,
        });
        try {
          const { books, issue } = await partForRecordBooks(w, pool);
          for (const type of [SENT, AGAIN])
            await books.enable(`${ns}operation.${type}_action_move_goods`);
          const orderedFor = orderedForRead(w.runtime.queryGateway, reader);
          /** Held, received and still to come per order, to order: by line. */
          const row = async (recordId: string) => {
            const supply = await w.runtime.entry.run(w.manager, (view) =>
              withReadSnapshot(reader, () =>
                orderedFor.forRecord(view, COMPANY, {
                  entityId: entity(JOB),
                  recordId,
                }),
              ),
            );
            assert.ok(supply?.status === 'ready', JSON.stringify(supply));
            return supply.lines.map((l) => [
              l.held,
              ...l.orders.map((o) => `${o.received} of ${o.ordered}`),
              l.toOrder,
            ]);
          };
          /** `quantity` arrives for a job that needs 3, still in draft. */
          const arrived = async (name: string, quantity = '3') => {
            const item = await w.item(name.toUpperCase());
            const j = await w.job(name, [[item, '3']], true);
            const o = await w.order(`Order ${name}`, [
              { item, quantity, for: j.lines[0]! },
            ]);
            const truck = await w.arrival(`Truck ${name}`, o.recordId, [
              { item, quantity, origin: o.lines[0]!, cost: '4' },
            ]);
            await w.receive(truck);
            return { item, j, o, truck, line: j.lines[0]! };
          };
          type Arrived = Awaited<ReturnType<typeof arrived>>;
          const back = (a: Arrived, quantity: string) =>
            w.sendBack(a.truck, a.o.lines, [quantity]);

          await t.test('one of three held goes back', async () => {
            const a = await arrived('Hose');
            assert.deepEqual(await row(a.j.recordId), [['3', '3 of 3', '0']]);
            await w.confirmSent(await back(a, '1'));
            assert.equal(
              await w.heldFor(a.line),
              2,
              'what went back is still held, or more was let go',
            );
            assert.deepEqual(
              await row(a.j.recordId),
              [['2', '2 of 3', '0']],
              'what went back still counts as received',
            );
            await w.move(ORDER, a.o.recordId, 'close');
            assert.deepEqual(await row(a.j.recordId), [['2', '2 of 3', '1']]);
            // The two that stay can be taken, and go back no more.
            await w.move(JOB, a.j.recordId, 'open');
            await w.confirmTake(await w.takeSlip(a.j.recordId)).then(
              () => assert.fail('3 were taken of 2'),
              () => undefined,
            );
          });

          await t.test('all of it goes back, in parts', async () => {
            const a = await arrived('Seal');
            await w.confirmSent(await back(a, '2'));
            await w.confirmSent(await back(a, '1'));
            assert.equal(await w.heldFor(a.line), 0);
            assert.deepEqual(
              await row(a.j.recordId),
              [['0', '0 of 3', '0']],
              'what went back still counts as received',
            );
          });

          await t.test('what is over goes first', async () => {
            // 5 came for a line that needs 3: 2 are free stock.
            const a = await arrived('Belt', '5');
            await w.confirmSent(await back(a, '2'));
            assert.equal(
              await w.heldFor(a.line),
              3,
              'a hold is lowered though what went back was free',
            );
            await w.confirmSent(await back(a, '1'));
            assert.equal(await w.heldFor(a.line), 2);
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
                origin: shelf.lines[0]!,
                cost: '4',
              },
            ]);
            await w.receive(shelfTruck);
            await w.confirmSent(await back(a, '1'));
            assert.equal(
              await w.heldFor(a.line),
              2,
              'the line keeps a hold of what went back',
            );
            // And goods that came for nobody never touch it.
            await w.confirmSent(
              await w.sendBack(shelfTruck, shelf.lines, ['10']),
            );
            assert.equal(await w.heldFor(a.line), 2);
          });

          await t.test('billed goods are taken in again', async () => {
            const a = await arrived('Pump');
            const [received] = await w.linesOf('custom_arrivals', a.truck);
            await issue(
              BILL,
              { description: 'Parts', billed: '3', price: '4', unit: 'EA' },
              {
                request: a.o.lines[0]!,
                delivery: received!,
                product: a.item,
              },
              '12',
            );
            const sent = await back(a, '2');
            await w.confirmSent(sent);
            assert.deepEqual(
              await row(a.j.recordId),
              [['1', '1 of 3', '0']],
              'what went back still counts as received',
            );
            const { recordId } = await w.world.create(
              AGAIN,
              { name: 'Again', taken_in_at: w.now() },
              { return: sent },
            );
            await w.world.create(
              `${AGAIN}_lines`,
              {
                line_number: '1',
                description: 'Entry',
                quantity: '1',
                unit: 'EA',
              },
              {
                parent: recordId,
                return_line: (await w.linesOf(SENT, sent))[0]!,
                order_line: a.o.lines[0]!,
              },
            );
            await w.move(AGAIN, recordId, 'mark_ready');
            await w.confirmAgain(recordId);
            assert.equal(
              await w.heldFor(a.line),
              2,
              'what came in again is free for anybody',
            );
            assert.deepEqual(await row(a.j.recordId), [['2', '2 of 3', '0']]);
          });

          await t.test('a return beside a slip of the same line', async () => {
            const a = await arrived('Hub');
            await w.move(JOB, a.j.recordId, 'open');
            const slip = await w.takeSlip(a.j.recordId);
            const sent = await back(a, '1');
            const outcome = (work: Promise<{ outcome: string }>) =>
              work.then(
                (r) => r.outcome,
                (e: unknown) => String((e as Error).message),
              );
            const blocker = await pool.connect();
            const both: Promise<string>[] = [];
            try {
              await blocker.query('BEGIN');
              await blocker.query(
                `LOCK TABLE ${w.table(entity('posted_stock_balance')).name} IN SHARE MODE`,
              );
              const queued = async (n: number) => {
                for (let i = 0; i < 400; i += 1) {
                  const { rows } = await pool.query(
                    `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
                  );
                  if (rows.length >= n) return;
                  await sleep(25);
                }
                assert.fail(`only fewer than ${String(n)} sessions queued`);
              };
              both.push(outcome(w.trySent(sent)));
              await queued(1);
              both.push(outcome(w.tryTake(slip)));
              await queued(2);
              await blocker.query('COMMIT');
            } catch (error) {
              await blocker.query('ROLLBACK').catch(() => undefined);
              throw error;
            } finally {
              blocker.release();
              await Promise.allSettled(both);
            }
            const [first, second] = await Promise.all(both);
            assert.equal(first, 'succeeded');
            assert.notEqual(second, 'succeeded', '3 were taken of 2');
            assert.equal(await w.heldFor(a.line), 2);
          });
        } finally {
          await reader.end();
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
