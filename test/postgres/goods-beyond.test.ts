// postgres-suite: postgres-911 (estimate 150 s)
/**
 * GOODS-ODD-1, more than the list says. A shop has 3 tubes at 4.00 on the list
 * and uses 5 on a job: 3 come from stock for 12.00, and 2 stand on the job at an
 * estimated 4.00 each, in no stock and in no books, until somebody settles them.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { IDS } from '../helpers/finish-designs.js';
import { numbersManySteps } from '../helpers/numbers-many-world.js';
import { goodsOddPlain } from '../helpers/goods-odd-steps.js';
import { oddWorld, tick } from '../helpers/goods-odd-world.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'GOODS-ODD-1: more than the list says',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'goods-beyond',
      async ({ connection, pool }) => {
        const w = await oddWorld('goods-beyond', connection, pool);
        const { slipOf, refusedAs, askedOf } = goodsOddPlain(w);
        try {
          const tube = await w.item('TUBE');
          await w.shelf([[tube, '3', '4']]);
          const why = { reason: 'The box had more in it' };
          const { recordId: job, lines } = await w.job('Bike 1', [[tube, '5']]);
          const answers = { line: lines[0]!, used: '5', ...why };
          const manager = await w.principalOf('manager');
          let stands: Record<string, string> = {};

          await t.test(
            'off for everybody, and closed until it is opened',
            async () => {
              assert.equal(
                await refusedAs(w.onJob(job), answers),
                'notAllowed',
              );
              await tick(pool, w.scope, manager, COMPANY, 'beyond');
              assert.equal(
                await refusedAs(w.onJob(job), answers),
                'notAllowed',
              );
            },
          );
          await w.open(true, 'usedBeyond');

          await t.test('3 from stock, 2 used and not on the list', async () => {
            const before = await w.booked();
            const { seen } = await w.pressing(w.onJob(job), answers);
            assert.equal(seen?.kind, 'review', JSON.stringify(seen));
            const read = JSON.stringify(seen);
            assert.match(read, /"On the list, on a slip now","value":"3 EA"/u);
            assert.match(read, /"Used, not on the list","value":"2 EA"/u);
            assert.match(read, /CAD 4, the average of what lies here/u);
            const key = randomUUID();
            const done = await w.done(w.onJob(job), answers, 'manager', key);
            // Sent again it does nothing more.
            const again = await w.pressing(
              w.onJob(job),
              answers,
              'manager',
              key,
            );
            assert.notEqual((await again.yes())?.kind, 'review');
            // Written down, and nothing moved or booked yet.
            assert.deepEqual(await w.booked(), before);
            assert.deepEqual(
              (await w.used(job)).map(({ said }) => said),
              ['2 open 0.00 8.00'],
            );
            await w.confirmTake(slipOf(done));
            assert.equal(await w.onHand(tube), 0);
            assert.deepEqual(
              (await w.used(job)).map(({ said }) => said),
              ['2 open 0.00 8.00', '3 stock 12.00 12.00'],
            );
          });

          await t.test('the ordinary Take leaves them out', async () => {
            const truck = await w.shelf([[tube, '2', '5']], true);
            assert.ok(truck);
            await assert.rejects(
              w.takeSlip(job),
              /Line 1: 2 of it were used already and were not on the list of stock/u,
            );
          });

          await t.test(
            'received after all: taken at what they cost',
            async () => {
              const [row] = await w.used(job);
              const settle = w.onRow('settleBeyond', row!.rowId);
              const received = {
                answer: 'received',
                quantity: '2',
                reason: 'The second box was booked late',
              };
              const done = await w.done(settle, received);
              // Not before the slip is confirmed.
              assert.deepEqual(
                (await w.used(job)).map(({ said }) => said),
                ['2 open 0.00 8.00', '3 stock 12.00 12.00'],
              );
              await w.confirmTake(slipOf(done));
              assert.deepEqual(
                (await w.used(job)).map(({ said }) => said),
                [
                  '0 received 0.00 0.00',
                  '2 stock 10.00 10.00',
                  '3 stock 12.00 12.00',
                ],
              );
              assert.equal(await w.onHand(tube), 0);
              assert.equal(await refusedAs(settle, received), 'already');
            },
          );

          await t.test(
            'a wrong count: refused until the list is right',
            async () => {
              const cap = await w.item('CAP');
              await w.shelf([[cap, '1', '2']]);
              const cone = await w.job('Bike 2', [[cap, '4']]);
              const first = await w.done(w.onJob(cone.recordId), {
                line: cone.lines[0]!,
                used: '4',
                ...why,
              });
              await w.confirmTake(slipOf(first));
              const open = (await w.used(cone.recordId)).find(({ said }) =>
                said.includes('open'),
              )!;
              const settle = w.onRow('settleBeyond', open.rowId);
              const counted = {
                answer: 'miscounted',
                quantity: '2',
                reason: 'Counted again',
              };
              assert.match(
                await askedOf(settle, counted),
                /The list has 0 of it .* Correct the count of the stock first/u,
              );
              await w.shelf([[cap, '2', '2']], true);
              await w.confirmTake(slipOf(await w.done(settle, counted)));
              // One of the three is left, and it was never used.
              assert.deepEqual(
                (await w.used(cone.recordId)).map(({ said }) => said),
                ['1 open 0.00 2.00', '1 stock 2.00 2.00', '2 stock 4.00 4.00'],
              );
              await w.done(settle, {
                answer: 'notUsed',
                quantity: '1',
                reason: 'It lay under the bench',
              });
              assert.deepEqual(
                (await w.used(cone.recordId))
                  .map(({ said }) => said)
                  .slice(0, 1),
                ['0 notUsed 0.00 0.00'],
              );
            },
          );

          await t.test('a slip that is discarded settles nothing', async () => {
            const pad = await w.item('PAD');
            const two = await w.job('Bike 3', [[pad, '2']]);
            // The list never had one: its cost is not known, and that is said.
            await w.done(w.onJob(two.recordId), {
              line: two.lines[0]!,
              used: '2',
              ...why,
            });
            assert.deepEqual(
              (await w.used(two.recordId)).map(({ said }) => said),
              ['2 open - -'],
            );
            await w.shelf([[pad, '2', '3']], true);
            const [row] = await w.used(two.recordId);
            const settle = w.onRow('settleBeyond', row!.rowId);
            const received = { answer: 'received', quantity: '2', ...why };
            const slip = slipOf(await w.done(settle, received));
            assert.equal(await refusedAs(settle, received), 'waits');
            await w.move('custom_jobs_lines_stock_slip', slip, 'discard');
            assert.equal(
              (await w.used(two.recordId))[0]!.said.split(' ')[1],
              'open',
            );
            await w.confirmTake(slipOf(await w.done(settle, received)));
            assert.deepEqual(
              (await w.used(two.recordId)).map(({ said }) => said),
              ['0 received - -', '2 stock 6.00 6.00'],
            );
          });

          await t.test(
            'what is not so is said, and nothing is written',
            async () => {
              const bell = await w.item('BELL');
              await w.shelf([[bell, '3', '4']]);
              const one = await w.job('Bike 4', [[bell, '5']]);
              const press = w.onJob(one.recordId);
              const line = one.lines[0]!;
              assert.match(
                await askedOf(press, { line, used: '3', ...why }),
                /nothing is missing/u,
              );
              assert.match(
                await askedOf(press, { line, used: '6', ...why }),
                /asks for 5 more/u,
              );
              assert.match(
                await askedOf(press, { line, used: '5', reason: 'no' }),
                /Say why/u,
              );
              // Between the look and the yes somebody else took one.
              const { yes } = await w.pressing(press, {
                line,
                used: '5',
                ...why,
              });
              const other = await w.job('Bike 5', [[bell, '1']]);
              await w.confirmTake(await w.takeSlip(other.recordId));
              assert.equal(
                ((await yes()) as { reason?: string }).reason,
                'changed',
              );
              assert.deepEqual(await w.used(one.recordId), []);
            },
          );

          await t.test('two at the same time: one note, not two', async () => {
            const bell = await w.item('HORN');
            await w.shelf([[bell, '2', '4']]);
            const one = await w.job('Bike 6', [[bell, '5']]);
            const press = w.onJob(one.recordId);
            const said = { line: one.lines[0]!, used: '5', ...why };
            const both = await Promise.all(
              [0, 1].map(() => w.pressing(press, said)),
            );
            const answers = await Promise.all(both.map((each) => each.yes()));
            assert.deepEqual(
              answers.map((each) => each?.kind).sort(),
              ['done', 'refused'],
              JSON.stringify(answers),
            );
            assert.deepEqual(
              (await w.used(one.recordId)).map(({ said }) => said),
              ['3 open 0.00 12.00'],
            );
            assert.equal((await w.reconciled())[0]!.difference, '0');
            stands = { custom_jobs: one.recordId, item: bell };
          });

          await t.test(
            'nothing of it is put away while they stand open',
            async () => {
              for (const [type, recordId] of Object.entries(stands)) {
                const { revision } = await w.world.read(type, recordId);
                await assert.rejects(
                  w.world.invoke(`${type}_archive`, {
                    recordId,
                    expectedRevision: revision,
                  }),
                  /nobody settled them yet/u,
                  `${type} was put away`,
                );
              }
            },
          );

          await t.test(
            'one with a number: settled by saying which',
            async () => {
              const n = await numbersManySteps(w, pool);
              const bolt = await w.item('BOLT');
              const frame = await n.followed('FRAME', 'unit');
              await w.shelf([[bolt, '1', '4']], true);
              const made = await w.making('Frames', frame, '1', [[bolt, '1']]);
              await w.take(made.recordId);
              const bike = await w.job('Bike 7', [[frame, '1']]);
              await w.done(w.onJob(bike.recordId), {
                line: bike.lines[0]!,
                used: '1',
                ...why,
              });
              await w.posted(
                IDS.finish,
                await w.finished(made.recordId, frame, '1', { serial: 'FR-1' }),
              );
              const [row] = await w.used(bike.recordId);
              const settle = w.onRow('settleBeyond', row!.rowId);
              const received = { answer: 'received', quantity: '1', ...why };
              assert.match(
                await askedOf(settle, received),
                /followed by lot or serial number\. Say which one was used/u,
              );
              await w.confirmTake(
                slipOf(await w.done(settle, { ...received, number: 'FR-1' })),
              );
              assert.deepEqual(
                (await w.used(bike.recordId)).map(
                  ({ said }) => said.split(' ')[1],
                ),
                ['received', 'stock'],
              );
              assert.equal(await w.onHand(frame), 0);
            },
          );

          await t.test('another company has none of it', async () => {
            const other = randomUUID();
            const { rows } = await w.scoped((db) =>
              db.query<{ here: string; there: string; may: boolean }>(
                `SELECT (SELECT count(*) FROM north_star_internal.goods_used_of($1,p.release_id,NULL,NULL))::text AS here,
                      (SELECT count(*) FROM north_star_internal.goods_used_of($2,p.release_id,NULL,NULL))::text AS there,
                      (SELECT beyond OR settle OR cost FROM platform.goods_odd_may($2,p.release_id)) AS may
                 FROM platform.active_release_pointers p LIMIT 1`,
                [COMPANY, other],
              ),
            );
            assert.notEqual(rows[0]!.here, '0');
            assert.deepEqual([rows[0]!.there, rows[0]!.may], ['0', false]);
            assert.equal(
              await refusedAs(w.onJob(job, other), answers),
              'notAllowed',
            );
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
