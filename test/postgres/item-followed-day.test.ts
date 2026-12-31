// postgres-suite: postgres-901 (estimate 200 s)
/**
 * PARTS-2-FOLLOWED: one item that two own companies share. What today's
 * customers have is carried over as it is; then one company begins to follow an
 * item by batch and ends it again, and the other only ever counts it. Company
 * separation and stock: every sum is read from the ledger.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { lateStockSentence } from '../../packages/runtime/src/refusal-sentences.js';
import { companyMoves, HUT, VAN } from '../helpers/company-move-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import {
  adjusted,
  BATCHES,
  drafted,
  followedWorld,
  PIECES,
  said,
  whilePaperIsHeld,
} from '../helpers/followed-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const DAY = 86_400_000;

test(
  'PARTS-2-FOLLOWED: each company follows an item in its own way, from a day on',
  { timeout: 900_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        await m.company(VAN, 'Van', false);
        await m.company(HUT, 'Hut', false);
        const scope = { tenantId: w.scope.t, environmentId: w.scope.e };
        const seat = await seatStaffAccount(w.pool, scope, 'staff-owner');
        await switchStockTracking(w.pool, scope, seat, VAN);
        const follow = followedWorld(w.pool, scope, seat);
        const { ns, world, location: place } = w;
        let made = 0;
        const item = async (mode?: 'batch' | 'unit') => {
          const recordId = randomUUID();
          made += 1;
          const created = await world.invoke('item_create', {
            recordId,
            relations: {},
            values: {
              [`${ns}field.item_sku`]: `FOL-${String(made)}`,
              [`${ns}field.item_name`]: `Followed ${String(made)}`,
              [`${ns}field.item_base_unit`]: 'EA',
              ...(mode && {
                [`${ns}field.item_tracking`]: `${ns}option.item_tracking_${mode}`,
              }),
            },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          return recordId;
        };
        const modes = async (...items: string[]) =>
          Promise.all(
            [VAN, HUT].map((company) =>
              Promise.all(
                items.map(async (one) => (await follow.of(company, one)).mode),
              ),
            ),
          );
        const put = (
          company: string,
          one: string,
          number: string | null,
          quantity: string,
          at?: string,
        ) =>
          said(adjusted(world, company, one, place, [[number, quantity]], at));
        const yesterday = new Date(Date.now() - DAY).toISOString();

        const wax = await item('batch');
        const saw = await item('unit');
        const rope = await item();
        assert.equal(await put(VAN, wax, 'L-1', '5'), 'posted');
        assert.equal(await put(VAN, saw, 'S-1', '1'), 'posted');
        assert.equal(await put(VAN, rope, null, '3'), 'posted');

        await t.test(
          'PARTS-2-FOLLOWED today: with no part of its own the box answers, and nothing is carried',
          async () => {
            assert.equal(await follow.carry(), 0);
            assert.deepEqual(await modes(wax, saw, rope), [
              ['batch', 'unit', 'none'],
              ['batch', 'unit', 'none'],
            ]);
            const { rows } = await w.pool.query(
              'SELECT 1 FROM platform.part_rows',
            );
            assert.equal(rows.length, 0);
          },
        );

        await t.test(
          'PARTS-2-FOLLOWED carried: every item is followed as before where the company has it, and once',
          async () => {
            // A way of following that no part answers stops the go-live.
            await follow.declare([[BATCHES, 'batch']]);
            await assert.rejects(follow.carry(), {
              message: 'part.followedOtherwise',
            });
            assert.deepEqual(await modes(wax, saw, rope), [
              ['batch', 'unit', 'none'],
              ['batch', 'unit', 'none'],
            ]);
            await follow.declare([[PIECES, 'number']]);
            // Two parts of the company, and the two items it follows.
            assert.equal(await follow.carry(), 4);
            assert.equal(await follow.carry(), 0, 'carried over twice');
            assert.deepEqual(await modes(wax, saw, rope), [
              ['batch', 'unit', 'none'],
              ['none', 'none', 'none'],
            ]);
            // As before in the one: its numbers go on, and nothing without.
            assert.equal(await put(VAN, wax, 'L-1', '-1'), 'posted');
            assert.match(
              await put(VAN, wax, null, '1'),
              /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
            );
            assert.equal(
              await put(VAN, wax, 'L-0', '1', yesterday),
              'posted',
              'a paper of yesterday is entered as before',
            );
            assert.match(
              await put(VAN, saw, 'S-1', '1'),
              /INVENTORY_TRACKING_UNIT_DUPLICATE/u,
            );
          },
        );

        await t.test(
          'PARTS-2-FOLLOWED new: an item gets the answer of its box in the companies that follow',
          async () => {
            const oil = await item('batch');
            assert.deepEqual(await modes(oil), [['batch'], ['none']]);
            // Before it ever moved the box may be changed, both ways.
            const change = async (to: 'none' | 'unit') => {
              const { revision } = await world.read('item', oil);
              const done = await world.invoke('item_update', {
                recordId: oil,
                expectedRevision: revision,
                patch: {
                  [`${ns}field.item_tracking`]: `${ns}option.item_tracking_${to}`,
                },
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await change('unit');
            assert.deepEqual(await modes(oil), [['unit'], ['none']]);
            await change('none');
            assert.deepEqual(await modes(oil), [['none'], ['none']]);
            assert.equal(await put(VAN, oil, null, '2'), 'posted');
          },
        );

        await t.test(
          'PARTS-2-FOLLOWED later: a company that turns it on follows what never moved there, and goes on counting the rest',
          async () => {
            assert.equal(await put(HUT, wax, null, '2'), 'posted');
            await switchStockTracking(w.pool, scope, seat, HUT);
            assert.deepEqual(await modes(wax, saw, rope), [
              ['batch', 'unit', 'none'],
              ['none', 'unit', 'none'],
            ]);
            assert.equal(await put(HUT, wax, null, '1'), 'posted');
            assert.equal(await put(HUT, saw, 'S-9', '1'), 'posted');
          },
        );

        await t.test(
          'PARTS-2-FOLLOWED day: the start closes the days before it for that company alone',
          async () => {
            assert.equal(await put(HUT, rope, null, '5'), 'posted');
            assert.equal(await put(VAN, rope, null, '-3'), 'posted');
            await follow.begin(VAN, BATCHES, rope);
            await assert.rejects(follow.begin(VAN, PIECES, rope), {
              message: 'part.oneAnswer',
            });
            assert.equal(await put(VAN, rope, 'R-1', '3'), 'posted');
            const late = await adjusted(
              world,
              VAN,
              rope,
              place,
              [['R-1', '1']],
              yesterday,
            ).then(
              () => 'posted',
              (error: unknown) => lateStockSentence(error),
            );
            const { firstDay } = await follow.of(VAN, rope);
            assert.match(
              String(late),
              new RegExp(
                `since ${firstDay!}.*Date it ${firstDay!} or later and give its number`,
                'u',
              ),
            );
            assert.match(
              await put(VAN, rope, null, '1'),
              /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
            );
            // The other company goes on as it did, also for yesterday.
            assert.equal(await put(HUT, rope, null, '1', yesterday), 'posted');
            assert.match(
              await put(HUT, rope, 'R-1', '1'),
              /INVENTORY_TRACKING_NUMBER_NOT_TRACKED/u,
            );
            assert.deepEqual(
              [await m.onHand(VAN, rope), await m.onHand(HUT, rope)],
              [3, 6],
            );
          },
        );

        await t.test(
          'PARTS-2-FOLLOWED end: it closes the days before it as well, and nothing is left that cannot move',
          async () => {
            assert.equal(await put(VAN, rope, 'R-1', '-3'), 'posted');
            await follow.end(VAN, BATCHES, rope);
            const late = await adjusted(
              world,
              VAN,
              rope,
              place,
              [['R-9', '5']],
              yesterday,
            ).then(
              () => 'posted',
              (error: unknown) => lateStockSentence(error),
            );
            assert.match(String(late), /or later, without a number/u);
            assert.equal(await put(VAN, rope, null, '5'), 'posted');
            assert.equal(await put(VAN, rope, null, '-5'), 'posted');
            assert.match(
              await put(VAN, rope, 'R-9', '1'),
              /INVENTORY_TRACKING_NUMBER_NOT_TRACKED/u,
            );
            // Begun again on the same day, and the same shelf goes on.
            await follow.begin(VAN, PIECES, rope);
            assert.equal(await put(VAN, rope, 'R-1', '1'), 'posted');
            assert.deepEqual(
              [await m.onHand(VAN, rope), await m.onHand(HUT, rope)],
              [1, 6],
            );
          },
        );

        await t.test(
          'PARTS-2-FOLLOWED at once: a posting beside a start waits, and is judged by what stands then',
          async () => {
            const yard = await (async () => {
              const recordId = randomUUID();
              const { values } = await world.read('location', place);
              const done = await world.invoke('location_create', {
                recordId,
                relations: {},
                values: {
                  ...Object.fromEntries(
                    Object.entries(values).filter(
                      ([, value]) => value !== null,
                    ),
                  ),
                  [`${ns}field.location_code`]: 'YARD-2',
                  [`${ns}field.location_name`]: 'Second yard',
                },
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              return recordId;
            })();
            const nail = await item();
            const late: Promise<string>[] = [];
            const [near, far] = [
              await drafted(world, VAN, nail, place, [[null, '1']]),
              await drafted(world, VAN, nail, yard, [['N-1', '1']]),
            ];
            await follow.beginHeld(VAN, BATCHES, nail, place, async () => {
              // One at the very place, one at another, which waits later.
              late.push(said(near()), said(far()));
              await new Promise((resolve) => setTimeout(resolve, 1_500));
            });
            const [here, there] = await Promise.all(late);
            assert.match(here!, /INVENTORY_TRACKING_NUMBER_REQUIRED/u);
            // At the other place it waited for the item, and has its number.
            assert.equal(there, 'posted');
            assert.equal(await m.onHand(VAN, nail), 1);
            assert.equal(
              (await world.read('item', nail)).values[
                `${ns}field.item_tracking`
              ],
              `${ns}option.item_tracking_batch`,
              'the box tells what began',
            );
            // One that took its moment before a start, and its item after it.
            const bolt = await item();
            const early = await drafted(world, VAN, bolt, yard, [['B-1', '1']]);
            const waits: Promise<string>[] = [];
            await whilePaperIsHeld(w.pool, early.id, async () => {
              waits.push(said(early()));
              await new Promise((resolve) => setTimeout(resolve, 1_500));
              await follow.begin(VAN, BATCHES, bolt);
            });
            assert.match(
              (await waits[0])!,
              /INVENTORY_RECORDED_AT_REGRESSION/u,
              'kept as one of after the start',
            );
            assert.equal(await m.onHand(VAN, bolt), 0);
            assert.equal(await put(VAN, bolt, 'B-1', '1'), 'posted');
            assert.match(
              await said(
                follow.beginHeld(HUT, BATCHES, rope, place, async () => {
                  throw new Error('changed my mind');
                }),
              ),
              /changed my mind/u,
            );
            assert.equal((await follow.of(HUT, rope)).mode, 'none');
          },
        );

        await t.test(
          'PARTS-2-FOLLOWED apart: another customer is told nothing',
          async () => {
            const { rows } = await followedWorld(
              w.pool,
              { tenantId: randomUUID(), environmentId: randomUUID() },
              seat,
            ).as('north_star_module_runtime', (client) =>
              client.query(
                'SELECT answer,first_day,since,carried FROM north_star_internal.item_followed($1,$2,current_date)',
                [VAN, [rope]],
              ),
            );
            assert.deepEqual(rows, [
              { answer: null, first_day: null, since: null, carried: false },
            ]);
          },
        );
      },
      true,
      'purchases',
    ),
);
