// postgres-suite: postgres-893 (estimate 260 s)
/**
 * LOT-TRACE-1 at the edges of what the trace tells and a hold stops: goods that
 * were finished before a lot was taken, a finish that was undone, one number on
 * two items, a trace that is too long, a recall that comes before the goods,
 * and a hold that outlives the part and its people.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type pg from 'pg';

import {
  STOCK_COLUMNS as C,
  TRACE_STEPS,
} from '../../packages/canonical-model/src/stock-sources.js';
import { fulfillmentDecimal } from '../../packages/postgres-provider/src/fulfillment.js';
import {
  freeAtAll,
  holdColumns,
  lineStockHoldIdentityKey,
} from '../../packages/postgres-provider/src/line-stock-hold.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import {
  HELD,
  carried,
  clonedJobs,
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
        const planted = async (
          work: (db: pg.PoolClient) => Promise<unknown>,
        ) => {
          const db = await pool.connect();
          try {
            await db.query('BEGIN');
            await db.query("SET LOCAL session_replication_role='replica'");
            await work(db);
            await db.query('COMMIT');
          } catch (error) {
            await db.query('ROLLBACK');
            throw error;
          } finally {
            db.release();
          }
        };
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
        // BATCH-293
        await t.test(
          'many shelves in one question: each loses only what is held there',
          async () => {
            const [varnish, pump, glue] = [
              await w.followed('VARNISH', 'batch'),
              await w.item('PUMP'),
              await w.item('GLUE'),
            ];
            const back = await w.place('BACK');
            await w.bought([
              { item: varnish, quantity: '4', cost: '1', number: 'BAD' },
              { item: varnish, quantity: '6', cost: '1', number: 'GOOD' },
              {
                item: varnish,
                quantity: '5',
                cost: '1',
                number: 'GOOD',
                at: back,
              },
              { item: pump, quantity: '7', cost: '1', at: back },
              { item: pump, quantity: '10', cost: '1' },
              { item: glue, quantity: '10', cost: '1' },
            ]);
            const shelves = [
              { item: varnish, location: w.main },
              { item: pump, location: back },
              { item: pump, location: w.main },
              { item: varnish, location: back },
              { item: glue, location: w.main },
            ];
            const free = async () => {
              const db = await pool.connect();
              try {
                await db.query('BEGIN');
                await db.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                  [w.scope[0]!, w.scope[1]!],
                );
                const found = await freeAtAll(
                  db,
                  holdColumns(w.storage)!,
                  { tenantId: w.scope[0]!, environmentId: w.scope[1]! },
                  COMPANY,
                  shelves,
                );
                return shelves.map(({ item, location }) =>
                  fulfillmentDecimal(
                    found.get(lineStockHoldIdentityKey(item, location))!,
                  ),
                );
              } finally {
                await db.query('ROLLBACK');
                db.release();
              }
            };
            assert.deepEqual(await free(), ['10', '7', '10', '5', '10']);
            try {
              await hold({ item: varnish, lot: 'BAD' });
              await hold({ place: back });
              // Of the varnish at the main place the number BAD goes off, 10 - 4;
              // at the back nothing is free; the rest stands as it was.
              assert.deepEqual(
                await free(),
                ['6', '0', '10', '0', '10'],
                'a shelf of many tells what is held as free',
              );
            } finally {
              await release();
            }
          },
        );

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
          'in a company without stock books a finish is not recorded as one: both ways the trace says that it does not know, and ends',
          async () => {
            const job = await w.wanted(
              'Unsure',
              w.customer,
              [[pigment, '1']],
              [paint, '1'],
            );
            await w.confirmTake(await w.slipOf(job, [0, '1', 'TWO']));
            await w.putIn(await w.several(job.recordId, paint, [['U-1', '1']]));
            // FIXTURE: such a company writes the same movement and its fact,
            // and no row of what was finished.
            await planted(async (db) => {
              const { rowCount } = await db.query(
                'DELETE FROM platform.stock_finishes WHERE order_record_id=$1',
                [job.recordId],
              );
              assert.equal(rowCount, 1);
            });
            const { rows, untold } = await w.follow('TWO');
            assert.ok(
              rows.some(
                ({ values }) =>
                  values[C.happened] === 'also_came' &&
                  values[C.number] === 'U-1',
              ),
            );
            assert.match(untold ?? '', /1 way ends without being followed/u);
            assert.deepEqual(await steps('U-1'), [
              'back entered 1 U-1',
              'back part_maybe 1 TWO',
            ]);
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

        await t.test(
          'one lot in 300 jobs of 14 parts is found whole; more than can be followed says so, and is never held as the whole',
          async () => {
            const coil = await w.followed('COIL', 'batch');
            const frame = await w.followed('FRAME', 'batch');
            const rod = await w.item('ROD');
            await w.bought([
              { item: coil, quantity: '10', cost: '1', number: 'COIL-7' },
              { item: rod, quantity: '20', cost: '1' },
            ]);
            // The lot, and 13 other parts without a number.
            const parts = Array.from({ length: 14 }, (_, at) => at);
            const job = await w.wanted(
              'Weld',
              w.customer,
              parts.map((at) => [at ? rod : coil, '1'] as const),
              [frame, '1'],
            );
            await w.confirmTake(
              await w.slipOf(
                job,
                ...parts.map((at) =>
                  at ? ([at, '1'] as const) : ([at, '1', 'COIL-7'] as const),
                ),
              ),
            );
            await w.putIn(await w.several(job.recordId, frame, [['F-0', '1']]));
            await planted((db) => clonedJobs(w, db, job.recordId, 299));
            const everything = { which: 'all', reason: 'Cracked seals' };
            const look = async () => {
              const { rows, untold } = await w.follow('COIL-7');
              const all = await w.pressing(
                w.onRow('holdTraced', rows[0]!.rowId),
                everything,
              );
              return { untold: untold ?? '', held: all.seen };
            };
            const whole = await look();
            assert.doesNotMatch(whole.untold, /This is not all/u);
            assert.match(
              JSON.stringify(whole.held),
              /301 numbers of 2 items\./u,
              'not every frame of the 300 jobs was found',
            );

            // Carried 4,500 times from place to place before it was used: no
            // row tells that, and what came after it is found all the same.
            await planted((db) => carried(w, db, coil, 4_500));
            const far = await look();
            assert.doesNotMatch(far.untold, /This is not all/u);
            assert.match(JSON.stringify(far.held), /301 numbers of 2 items\./u);
            // More than it looks at: it says so and is not held as the whole.
            await planted((db) => carried(w, db, coil, 38_000));
            const cut = await look();
            assert.match(cut.untold, /^This is not all: at most 12 steps/u);
            assert.equal(
              cut.held?.kind === 'refused' && cut.held.reason,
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
