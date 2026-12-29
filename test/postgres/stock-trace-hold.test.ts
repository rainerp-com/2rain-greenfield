// postgres-suite: postgres-853 (estimate 200 s)
/**
 * LOT-TRACE-1, by hand. Pigment lot BAD (10) and lot GOOD (10) come from one
 * supplier. Three jobs take 2 of BAD each and make paint C-1, C-2 and C-3; the
 * third takes 1 of GOOD as well, and 1 of glue, which has no number. C-1 and
 * C-2 go to Kay, C-3 to Lou. BAD is 4 on the shelf.
 *
 * From BAD: three paints, two partners. From C-3: BAD, GOOD, the glue that is
 * not followed, and who delivered them. One press holds all of it; nothing of it
 * leaves; released, it does. All record types here are the company's own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { STOCK_COLUMNS as C } from '../../packages/canonical-model/src/stock-sources.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  holdWorld,
  HOLDS_LIST,
  tickHolds,
} from '../helpers/stock-hold-world.js';
import { COMPANY } from '../agent/agent-world.js';

const HELD = /is held since \d{4}-\d{2}-\d{2}: “Cracked seals”/u;

test('LOT-TRACE-1', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'stock-trace-hold',
    async ({ connection, pool }) => {
      const w = await holdWorld('stock-trace-hold', connection, pool);
      try {
        const pigment = await w.followed('PIGMENT', 'batch');
        const paint = await w.followed('PAINT', 'batch');
        const glue = await w.item('GLUE');
        const { orderLines, recordId: truck } = await w.bought([
          { item: pigment, quantity: '10', cost: '10', number: 'BAD' },
          { item: pigment, quantity: '10', cost: '10', number: 'GOOD' },
          { item: glue, quantity: '10', cost: '1' },
        ]);
        const kay = await w.partner('C-11', 'Kay');
        const lou = await w.partner('C-12', 'Lou');
        const inHouse = w.customer;
        for (const [k, parts] of [
          [1, [[0, '2', 'BAD']]],
          [2, [[0, '2', 'BAD']]],
          [
            3,
            [
              [0, '2', 'BAD'],
              [0, '1', 'GOOD'],
              [1, '1'],
            ],
          ],
        ] as const) {
          const job = await w.wanted(
            `Mix ${String(k)}`,
            inHouse,
            k === 3
              ? [
                  [pigment, '3'],
                  [glue, '1'],
                ]
              : [[pigment, '2']],
            [paint, '2'],
          );
          await w.confirmTake(await w.slipOf(job, ...parts));
          await w.putIn(
            await w.several(job.recordId, paint, [[`C-${String(k)}`, '2']]),
          );
        }
        const sold = async (
          name: string,
          to: string,
          ...numbers: readonly string[]
        ) => {
          const job = await w.wanted(name, to, [
            [paint, String(numbers.length)],
          ]);
          await w.confirmTake(
            await w.slipOf(
              job,
              ...numbers.map((number) => [0, '1', number] as const),
            ),
          );
        };
        await sold('For Kay', kay, 'C-1', 'C-2');
        await sold('For Lou', lou, 'C-3');

        await t.test(
          'from the bad lot: what it went into, and who got it',
          async () => {
            const { said, rows, partly } = await w.follow('bad');
            assert.equal(partly, false);
            const forward = said.filter((one) => one.startsWith('forward'));
            assert.deepEqual(forward.toSorted(), [
              'forward | 1 | taken | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 1 | Customer A (C-10)',
              'forward | 1 | taken | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 2 | Customer A (C-10)',
              'forward | 1 | taken | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 3 | Customer A (C-10)',
              'forward | 2 | for_partner | 1 | Sample PAINT (PAINT) | C-1 | For Kay | Kay (C-11)',
              'forward | 2 | for_partner | 1 | Sample PAINT (PAINT) | C-2 | For Kay | Kay (C-11)',
              'forward | 2 | for_partner | 1 | Sample PAINT (PAINT) | C-3 | For Lou | Lou (C-12)',
              'forward | 2 | made | 2 | Sample PAINT (PAINT) | C-1 | Mix 1 | -',
              'forward | 2 | made | 2 | Sample PAINT (PAINT) | C-2 | Mix 2 | -',
              'forward | 2 | made | 2 | Sample PAINT (PAINT) | C-3 | Mix 3 | -',
            ]);
            assert.equal(rows[0]!.values[C.there], '4');
          },
        );
        await t.test(
          'from a finished one: every lot in it, and who delivered it',
          async () => {
            const { said } = await w.follow('C-3');
            assert.deepEqual(
              said.filter((one) => one.startsWith('back')).toSorted(),
              [
                'back | 1 | made_on | 2 | Sample PAINT (PAINT) | C-3 | Mix 3 | Customer A (C-10)',
                'back | 2 | came | 10 | Sample PIGMENT (PIGMENT) | BAD | Shelf | Supplier A (S-10)',
                'back | 2 | came | 10 | Sample PIGMENT (PIGMENT) | GOOD | Shelf | Supplier A (S-10)',
                'back | 2 | part | 1 | Sample GLUE (GLUE) | - | Mix 3 | -',
                'back | 2 | part | 1 | Sample PIGMENT (PIGMENT) | GOOD | Mix 3 | -',
                'back | 2 | part | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 3 | -',
              ],
            );
          },
        );
        await t.test('a number that is not there finds nothing', async () => {
          assert.deepEqual((await w.follow('NEVER')).rows, []);
          assert.deepEqual((await w.follow('')).rows, []);
        });

        const manager = await w.principalOf('manager');
        const start = (await w.follow('BAD')).rows[0]!.rowId;
        const everything = { which: 'all', reason: 'Cracked seals' };
        const holds = async () =>
          (await w.list(HOLDS_LIST, 'Held now')).rows.map(
            ({ values }) => values[C.number] ?? values[C.whatName],
          );

        await t.test('closed, and without the tick, nobody holds', async () => {
          const role = await tickHolds(pool, w.scope, manager, COMPANY, 'hold');
          const closed = await w.pressing(
            w.onRow('holdTraced', start),
            everything,
          );
          assert.equal(closed.seen?.kind, 'refused');
          await w.openHolds();
          await pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE role_id=$1',
            [role],
          );
          const without = await w.pressing(
            w.onRow('holdTraced', start),
            everything,
          );
          assert.equal(without.seen?.kind, 'refused');
          assert.deepEqual(await holds(), []);
        });

        await tickHolds(pool, w.scope, manager, COMPANY, 'hold');
        const next = await w.wanted(
          'Mix 4',
          inHouse,
          [[pigment, '2']],
          [paint, '2'],
        );
        const ready = await w.slipOf(next, [0, '2', 'BAD']);
        const late = await w.wanted('Late', kay, [[paint, '1']]);
        const lateSlip = await w.slipOf(late, [0, '1', 'C-2']);

        await t.test(
          'one press holds every number that was found',
          async () => {
            const { yes } = await w.pressing(
              w.onRow('holdTraced', start),
              everything,
            );
            const both = await Promise.all([yes(), yes()]);
            assert.ok(
              both.some((one) => one?.kind === 'done'),
              JSON.stringify(both),
            );
            assert.deepEqual((await holds()).toSorted(), [
              'BAD',
              'C-1',
              'C-2',
              'C-3',
            ]);
            assert.match(
              JSON.stringify(await yes()),
              /was done already by this very form/u,
            );
            assert.equal((await holds()).length, 4);
            const seen = await w.follow('BAD');
            assert.ok(
              seen.rows
                .filter(({ values }) => values[C.number])
                .every(({ values }) => values[C.isHeld] === 'yes'),
            );
          },
        );

        await t.test(
          'nothing of it leaves: not used, not sold, not sent back, no finish undone',
          async () => {
            const before = await w.held(pigment);
            await assert.rejects(w.confirmTake(ready), HELD);
            await assert.rejects(w.confirmTake(lateSlip), HELD);
            await assert.rejects(
              w
                .sendBack(truck, orderLines, ['4'], w.instant())
                .then(w.confirmSent),
              HELD,
            );
            const finish = await pool.query<{ id: string }>(
              'SELECT source_record_id::text AS id FROM platform.inventory_movement_facts JOIN platform.stock_finishes USING (tenant_id,environment_id,company_id,movement_id) ORDER BY platform.stock_finishes.recorded_at LIMIT 1',
            );
            await assert.rejects(
              w.backOut(finish.rows[0]!.id, [[0, '2']]).then(w.takeOut),
              HELD,
            );
            assert.deepEqual(await w.held(pigment), before);
            // Another lot of the same goods goes out as ever.
            await w.confirmTake(
              await w.slipOf(
                await w.wanted(
                  'Mix 5',
                  inHouse,
                  [[pigment, '1']],
                  [paint, '1'],
                ),
                [0, '1', 'GOOD'],
              ),
            );
          },
        );

        await t.test(
          'who may hold may not release; released, it leaves',
          async () => {
            const { rows } = await w.list(HOLDS_LIST, 'Held now');
            const bad = rows.find(({ values }) => values[C.number] === 'BAD')!;
            assert.equal(bad.values[C.reason], 'Cracked seals');
            assert.equal(bad.values[C.there], '4');
            const release = w.onRow('releaseStock', bad.rowId);
            const answers = { which: 'all', reason: 'Tested, it is good' };
            assert.equal(
              (await w.pressing(release, answers)).seen?.kind,
              'refused',
            );
            await tickHolds(pool, w.scope, manager, COMPANY, 'release');
            await w.done(release, answers);
            assert.deepEqual(await holds(), []);
            await w.confirmTake(ready);
            await w.confirmTake(lateSlip);
            const all = await w.list(HOLDS_LIST, 'All, with those released');
            assert.ok(
              all.rows.length === 4 &&
                all.rows.every(
                  ({ values }) =>
                    values[C.reason] === 'Cracked seals' &&
                    values[C.endReason] === 'Tested, it is good',
                ),
            );
          },
        );

        await t.test(
          'a place holds all in it, also goods without a number',
          async () => {
            await w.done(w.onRecord('location', w.main), {
              company: COMPANY,
              place: w.main,
              reason: 'Water came in',
            });
            const wet = await w.slipOf(
              await w.wanted('Wet', kay, [[glue, '1']]),
              [0, '1'],
            );
            await assert.rejects(
              w.confirmTake(wet),
              /Everything at this place is held since .*Water came in/u,
            );
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
