// postgres-suite: postgres-858 (estimate 240 s)
/**
 * LOT-TRACE-1 at the edges of what the trace tells and a hold stops: goods that
 * were finished before a lot was taken, a finish that was undone, one number on
 * two items, a trace that is too long, a recall that comes before the goods,
 * and a hold that outlives the part and its people.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  STOCK_COLUMNS as C,
  TRACE_STEPS,
} from '../../packages/canonical-model/src/stock-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import {
  HELD,
  HOLDS_LIST,
  holdsBy,
  holdWorld,
  tickHolds,
} from '../helpers/stock-hold-world.js';

test('LOT-TRACE-1 edges', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'stock-hold-edges',
    async ({ connection, pool }) => {
      const w = await holdWorld('stock-hold-edges', connection, pool);
      try {
        const pigment = await w.followed('PIGMENT', 'batch');
        const paint = await w.followed('PAINT', 'batch');
        const resin = await w.followed('RESIN', 'batch');
        await w.bought([
          { item: pigment, quantity: '20', cost: '10', number: 'ONE' },
          { item: pigment, quantity: '20', cost: '10', number: 'TWO' },
          { item: paint, quantity: '5', cost: '10', number: 'ONE' },
        ]);
        const manager = await w.principalOf('manager');
        const { hold, release } = await holdsBy(pool, {
          tenant: w.scope[0]!,
          environment: w.scope[1]!,
          principal: manager,
        });
        const steps = async (number: string, item?: string) =>
          (await w.follow(number)).rows
            .filter(
              ({ values }) =>
                values[C.way] !== 'asked' &&
                (!item || String(values[C.asked]).includes(item)),
            )
            .map(({ values: v }) =>
              [v[C.way], v[C.happened], v[C.quantity], v[C.number] ?? '-'].join(
                ' ',
              ),
            )
            .toSorted();
        const job = await w.wanted(
          'Mix 1',
          w.customer,
          [[pigment, '2']],
          [paint, '2'],
        );
        await w.confirmTake(await w.slipOf(job, [0, '1', 'ONE']));
        const first = await w.several(job.recordId, paint, [
          ['C-1', '1'],
          ['C-2', '1'],
        ]);
        await w.putIn(first);
        await w.confirmTake(await w.slipOf(job, [0, '1', 'TWO']));

        await t.test(
          'what was finished before the lot was taken is named so, both ways',
          async () => {
            assert.deepEqual(await steps('TWO'), [
              'back came 20 TWO',
              'forward made_before 1 C-1',
              'forward made_before 1 C-2',
              'forward taken 1 TWO',
            ]);
            assert.deepEqual(await steps('C-1'), [
              'back came 20 ONE',
              'back came 20 TWO',
              'back made_on 1 C-1',
              'back part 1 ONE',
              'back part_after 1 TWO',
            ]);
          },
        );

        await t.test(
          'one number on two items: each is followed and held by itself',
          async () => {
            assert.deepEqual(await steps('ONE', 'PAINT'), ['back came 5 ONE']);
            assert.deepEqual(await steps('ONE', 'PIGMENT'), [
              'back came 20 ONE',
              'forward made 1 C-1',
              'forward made 1 C-2',
              'forward taken 1 ONE',
            ]);
            const { rows, untold } = await w.follow('ONE');
            assert.match(untold ?? '', /This number is on 2 items\./u);
            const start = rows.find(
              ({ values }) =>
                values[C.way] === 'asked' &&
                String(values[C.asked]).includes('PAINT'),
            )!;
            const { seen, yes } = await w.pressing(
              w.onRow('holdTraced', start.rowId),
              { which: 'all', reason: 'Cracked seals' },
            );
            assert.match(JSON.stringify(seen), /1 number of 1 item\./u);
            assert.equal((await yes())?.kind, 'done');
            assert.deepEqual(
              (await w.list(HOLDS_LIST, 'Held now')).rows.map(
                ({ values }) =>
                  `${String(values[C.whatName])} ${String(values[C.number])}`,
              ),
              ['Sample PAINT (PAINT) ONE'],
            );
            await release();
          },
        );

        await t.test(
          'an undone finish: refused while held, even where it may go back to the supplier; the part taken off is gone from the trace',
          async () => {
            await hold({ item: paint, lot: 'C-1' }, true);
            await assert.rejects(
              w.backOut(first, [[0, '1']]).then(w.takeOut),
              HELD,
            );
            await release();
            await w.takeOut(await w.backOut(first, [[0, '1']]));
            assert.deepEqual(await steps('ONE', 'PIGMENT'), [
              'back came 20 ONE',
              'forward made 1 C-2',
              'forward taken 1 ONE',
            ]);
            await w.takeOut(await w.backOut(first, [[1, '1']]));
            assert.deepEqual(await steps('ONE', 'PIGMENT'), [
              'back came 20 ONE',
              // Nothing was made on it after all: it stands for its customer.
              'forward for_partner 1 ONE',
            ]);
          },
        );

        await t.test(
          'a hold can come before the goods: it is asked twice, and then holds what comes in',
          async () => {
            const { seen, yes } = await w.pressing(w.onRecord('item', resin), {
              company: COMPANY,
              item: resin,
              number: 'late-9',
              reason: 'Cracked seals',
            });
            assert.match(
              JSON.stringify(seen),
              /LATE-9 of this item was never in stock here/u,
            );
            assert.equal((await yes())?.kind, 'done');
            await w.bought([
              { item: resin, quantity: '3', cost: '10', number: 'LATE-9' },
            ]);
            const slip = await w.slipOf(
              await w.wanted('Late', w.customer, [[resin, '1']]),
              [0, '1', 'LATE-9'],
            );
            await assert.rejects(w.confirmTake(slip), HELD);
            await release();
            await w.confirmTake(slip);
          },
        );

        await t.test(
          'the part is closed and its last person gone: the tick to release can still be given, and lets go',
          async () => {
            const waits = async (choice: string) =>
              (
                await pool.query<{ waits: boolean }>(
                  'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits',
                  [
                    w.scope[0],
                    w.scope[1],
                    JSON.stringify({ role: { choices: [choice] } }),
                  ],
                )
              ).rows[0]!.waits;
            const scope = { tenantId: w.scope[0]!, environmentId: w.scope[1]! };
            await recordStaffKinds(pool, scope as never, true, {
              kinds: ['roleChoices'],
              ruling: 'test ruling: the ticks of a role',
            });
            await hold({ item: paint, lot: 'ONE' });
            await w.openHolds(false);
            await pool.query(
              `UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
                WHERE EXISTS (SELECT FROM platform.current_policy_roles r WHERE r.role_id=m.role_id AND r.role_key LIKE 'holds-%')`,
            );
            assert.equal(await waits('releaseStock'), false);
            assert.equal(await waits('holdStock'), true);
            await assert.rejects(release(), /stockHold\.denied/u);
            await tickHolds(pool, w.scope, manager, COMPANY, 'release');
            await release();
            assert.equal(await waits('releaseStock'), true);
          },
        );

        await t.test(
          'a trace that is too long says so, and is never held as the whole',
          async () => {
            await tickHolds(pool, w.scope, manager, COMPANY, 'hold');
            await w.openHolds();
            const last = TRACE_STEPS + 1;
            for (let k = 0; k < last; k += 1) {
              const [from, into] = k % 2 ? [paint, pigment] : [pigment, paint];
              const step = await w.wanted(
                `Step ${String(k)}`,
                w.customer,
                [[from, '1']],
                [into, '1'],
              );
              await w.confirmTake(
                await w.slipOf(step, [0, '1', k ? `N-${String(k)}` : 'TWO']),
              );
              await w.putIn(
                await w.several(step.recordId, into, [
                  [`N-${String(k + 1)}`, '1'],
                ]),
              );
            }
            const found = await w.follow('TWO');
            assert.match(
              found.untold ?? '',
              /^This is not all: at most 12 steps/u,
            );
            const all = await w.pressing(
              w.onRow('holdTraced', found.rows[0]!.rowId),
              { which: 'all', reason: 'Cracked seals' },
            );
            assert.equal(
              all.seen?.kind === 'refused' && all.seen.reason,
              'cut',
              'a part was offered to be held as the whole',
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
