// postgres-suite: postgres-700 (estimate 108 s)
/**
 * SETS-1 on PostgreSQL, on record types no code names: one line sold at one
 * price stands for a set, and its parts leave the stock. 5 sets of 1 frame and
 * 2 wheels take 5 and 10, once; the list as it was; and a second company.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { notesFor } from '../../packages/postgres-provider/src/standing-yes-told.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import type { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ent,
  fld,
  NS,
  OFFERS,
  ORDER,
  PIECES,
  QUIB,
  rel,
  STOCK,
} from '../helpers/sets-design.js';
import { ISSUE, MANAGER_COOKIE, setsWorld } from '../helpers/sets-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf } from '../helpers/tracked-documents.js';

test(
  'SETS-1: one priced line, and its parts leave the stock',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-sets',
      async ({ connection, pool }) => {
        const w = await setsWorld(connection, pool, 'line-stock-sets');
        try {
          const frame = await w.stockItem('FRAME', '14');
          const wheel = await w.stockItem('WHEEL', '30');
          const list = await w.quib('Cart', [
            { qty: '1', item: frame },
            { qty: '2', item: wheel },
          ]);
          const order = await w.wimble('W-1');
          const line = await w.offer(order, 1, '5', { quib: list });
          let slip = '';

          await t.test(
            'the parts stand on the record in the same save',
            async () => {
              assert.deepEqual(await w.pieces(order), [
                [frame, '5', line],
                [wheel, '10', line],
              ]);
              const offers = await pool.query<{ price: string }>(
                `SELECT trim_scale(${w.column(ent(OFFERS), fld(`${OFFERS}_price`))})::text AS price
                 FROM ${w.table(ent(OFFERS))}
                WHERE ${w.relation(rel(`${OFFERS}_parent`))} = $1`,
                [order],
              );
              assert.deepEqual(offers.rows, [{ price: '100' }]);
            },
          );

          await t.test(
            'a later version of the list changes no saved line',
            async () => {
              await w.makes(
                `${QUIB}_lines`,
                { line_number: '3', qty: '7' },
                { parent: list, item: frame },
              );
              w.succeeded(await w.change(OFFERS, line, { how_many: '6' }));
              assert.deepEqual(await w.pieces(order), [
                [frame, '6', line],
                [wheel, '12', line],
              ]);
              w.succeeded(await w.change(OFFERS, line, { how_many: '5' }));
              // A new line reads the list as it is now.
              const other = await w.wimble('W-1b');
              const later = await w.offer(other, 1, '1', { quib: list });
              assert.deepEqual(await w.pieces(other), [
                [frame, '8', later],
                [wheel, '2', later],
              ]);
            },
          );

          await t.test(
            'another number of one part by hand stays so, as the number for one set',
            async () => {
              const wheels = await w.partId(line, wheel);
              w.succeeded(await w.change(PIECES, wheels, { pieces: '12' }));
              w.succeeded(await w.change(OFFERS, line, { how_many: '10' }));
              assert.deepEqual(await w.pieces(order), [
                [frame, '10', line],
                [wheel, '24', line],
              ]);
              // Two figures that do not agree are refused.
              assert.match(
                await w.refused(
                  w.change(PIECES, wheels, { pieces: '7', for_one: '2' }),
                ),
                /do not fit the 10 of line 1/u,
              );
              w.succeeded(await w.change(PIECES, wheels, { for_one: '2' }));
              w.succeeded(await w.change(OFFERS, line, { how_many: '5' }));
              // Its words are its own.
              w.succeeded(await w.change(PIECES, wheels, { remark: 'Left' }));
              assert.deepEqual(await w.pieces(order), [
                [frame, '5', line],
                [wheel, '10', line],
              ]);
            },
          );

          await t.test('a part removed by hand stays removed', async () => {
            const other = await w.wimble('W-1c');
            const small = await w.quib('Small', [
              { qty: '1', item: frame },
              { qty: '1', item: wheel },
            ]);
            const one = await w.offer(other, 1, '2', { quib: small });
            const frames = await w.partId(one, frame);
            w.succeeded(await w.act(PIECES, 'archive', frames));
            w.succeeded(await w.act(OFFERS, 'archive', one));
            w.succeeded(await w.act(OFFERS, 'restore', one));
            assert.deepEqual(await w.pieces(other), [[wheel, '2', one]]);
            // Brought back by hand it says what the line says by then.
            w.succeeded(await w.change(OFFERS, one, { how_many: '3' }));
            w.succeeded(await w.act(PIECES, 'restore', frames));
            assert.deepEqual(await w.pieces(other), [
              [frame, '3', one],
              [wheel, '3', one],
            ]);
            // Nothing below zero, and nothing left open, stands for a set.
            assert.match(
              await w.refused(w.change(OFFERS, one, { how_many: '-1' })),
              /not below zero/u,
            );
            w.succeeded(await w.change(OFFERS, one, { how_many: '0' }));
            w.succeeded(await w.change(OFFERS, one, { how_many: '1' }));
            assert.deepEqual(await w.pieces(other), [
              [frame, '1', one],
              [wheel, '1', one],
            ]);
          });

          await t.test(
            'a set in a set, by a list on the list: 15 for 5',
            async () => {
              const pair = await w.quib('Pair', [{ qty: '2', item: wheel }]);
              const trike = await w.quib('Trike', [
                { qty: '1', list: pair },
                { qty: '1', item: wheel },
              ]);
              const other = await w.wimble('W-1e');
              const one = await w.offer(other, 1, '5', { quib: trike });
              assert.deepEqual(await w.pieces(other), [[wheel, '15', one]]);
            },
          );

          await t.test('3 made from 1 sheet: 30 sets take 10', async () => {
            const thirds = await w.quib('Thirds', [{ qty: '1', item: frame }], {
              makes: '3',
            });
            const other = await w.wimble('W-1d');
            const one = await w.offer(other, 1, '30', { quib: thirds });
            assert.deepEqual(await w.pieces(other), [[frame, '10', one]]);
            // A third of a sheet is no figure of two places.
            assert.match(
              await w.refused(w.change(OFFERS, one, { how_many: '1' })),
              /Line 1: 1 of it need FRAME in a part of its unit/u,
            );
            assert.deepEqual(await w.pieces(other), [[frame, '10', one]]);
          });

          await t.test(
            'agreed, the parts are held, and follow the line',
            async () => {
              w.succeeded(await w.act(ORDER, 'action_agree', order));
              const both = (f: number, wh: number) =>
                [
                  [frame, f],
                  [wheel, wh],
                ].sort(([a], [b]) => (String(a) < String(b) ? -1 : 1));
              assert.deepEqual(await w.held(), both(5, 10));
              w.succeeded(await w.change(OFFERS, line, { how_many: '4' }));
              assert.deepEqual(await w.held(), both(4, 8));
              w.succeeded(await w.change(OFFERS, line, { how_many: '5' }));
            },
          );

          await t.test(
            '5 frames and 10 wheels leave once, under two presses',
            async () => {
              const presses = await Promise.allSettled([
                w.takeSlip(order),
                w.takeSlip(order),
              ]);
              assert.equal(
                presses.filter(
                  (one) =>
                    one.status === 'fulfilled' &&
                    one.value.outcome === 'succeeded',
                ).length,
                1,
              );
              const [ready, ...more] = await w.slips(order);
              assert.deepEqual(more, []);
              slip = ready!.id;
              const [one, two] = [
                await w.review(slip, ISSUE),
                await w.review(slip, ISSUE),
              ];
              await Promise.allSettled([
                w.post(one, ISSUE),
                w.post(two, ISSUE),
              ]);
              assert.deepEqual(
                [await w.onHand(frame), await w.onHand(wheel)],
                [9, 20],
              );
            },
          );

          await t.test(
            'out, the line is not lowered or removed below it',
            async () => {
              for (const press of [
                () => w.change(OFFERS, line, { how_many: '4' }),
                () => w.act(OFFERS, 'archive', line),
              ])
                assert.match(await w.refused(press()), /put back|out/iu);
              assert.deepEqual(await w.pieces(order), [
                [frame, '5', line],
                [wheel, '10', line],
              ]);
            },
          );

          await t.test('one wheel comes back alone', async () => {
            await w.putBack(slip, { [wheel]: '1' });
            assert.deepEqual(
              [await w.onHand(frame), await w.onHand(wheel)],
              [9, 21],
            );
            // 9 wheels and 5 frames are out: 4 sets ask for 8 and 4.
            assert.match(
              await w.refused(w.change(OFFERS, line, { how_many: '4' })),
              /Line 1 stands for a set, and a part of it is still out/u,
            );
            await w.putBack(slip, { [wheel]: '1', [frame]: '1' });
            w.succeeded(await w.change(OFFERS, line, { how_many: '4' }));
            assert.match(
              await w.refused(w.takeSlip(order)),
              /Nothing on this record is left to take/u,
            );
            // 7 owe 3 frames and 6 wheels more; none of it is short.
            w.succeeded(await w.change(OFFERS, line, { how_many: '7' }));
            const more = await w.takeAll(order);
            assert.deepEqual(
              [await w.onHand(frame), await w.onHand(wheel)],
              [7, 16],
            );
            await w.putBack(more, { [wheel]: '6', [frame]: '3' });
            assert.deepEqual(
              [await w.onHand(frame), await w.onHand(wheel)],
              [10, 22],
            );
          });

          await t.test(
            'short of one part, nothing leaves, and it is named',
            async () => {
              const big = await w.wimble('W-2');
              const cart = await w.quib('Small cart', [
                { qty: '1', item: frame },
                { qty: '3', item: wheel },
              ]);
              await w.offer(big, 1, '9', { quib: cart });
              // The first order still holds the 3 frames and 6 wheels it owes.
              const drafted = await w.takeSlip(big);
              assert.match(
                JSON.stringify(drafted),
                /Short here: FRAME \(7 of 9\), WHEEL \(16 of 27\)\./u,
              );
              const { recordId } = w.succeeded(drafted);
              // Whoever reads what an act said of a slip reads what is on a shelf only
              // with a right to all of it: the items, and what is there of them.
              const told = async () => {
                const { rows } = await pool.query<{
                  result: ImmutableJsonValue;
                }>(
                  "SELECT mutation_result AS result FROM platform.semantic_operation_receipts WHERE mutation_result->>'slipId'=$1",
                  [recordId],
                );
                assert.equal(rows.length, 1);
                const { runtime } = w.app;
                return (
                  await runtime.entry.run(MANAGER_COOKIE, (view) =>
                    notesFor(runtime.queryGateway, view, w.company, {
                      ...(rows[0]!.result as object),
                    }),
                  )
                ).join(' ');
              };
              assert.match(await told(), /^Short here: FRAME \(7 of 9\)/u);
              const stock = `${NS}permission.posted_stock_balance_read`;
              await w.mayAll(stock, false);
              assert.equal(
                await told(),
                'Something is short here. Nothing of it leaves until all of it is there, or less is taken.',
              );
              await w.mayAll(stock, true);
              await w.refused(
                w.review(recordId, ISSUE).then((read) => w.post(read, ISSUE)),
              );
              assert.deepEqual(
                [await w.onHand(frame), await w.onHand(wheel)],
                [10, 22],
              );
            },
          );

          await t.test(
            'removed, its parts go; brought back, they come back',
            async () => {
              const third = await w.wimble('W-3');
              const small = await w.quib('Pair', [{ qty: '2', item: wheel }]);
              const one = await w.offer(third, 1, '2', { quib: small });
              w.succeeded(await w.act(OFFERS, 'archive', one));
              assert.deepEqual(await w.pieces(third), []);
              w.succeeded(await w.act(OFFERS, 'restore', one));
              assert.deepEqual(await w.pieces(third), [[wheel, '4', one]]);
            },
          );

          await t.test(
            'a line without its parts is named by Take, never taken short',
            async () => {
              const old = await w.wimble('W-4');
              const pair = await w.quib('Two', [{ qty: '2', item: wheel }]);
              const one = await w.offer(old, 1, '1', { quib: pair });
              await w.offer(old, 2, '1', { quib: pair });
              // As a line that was saved before the company turned it on.
              await pool.query(
                `UPDATE ${w.table(ent(PIECES))} SET ${w.relation(rel(`${PIECES}_part_of`))} = NULL, archived_at = now()
                WHERE ${w.relation(rel(`${PIECES}_part_of`))} = $1`,
                [one],
              );
              for (const press of [
                () => w.act(ORDER, 'action_agree', old),
                () => w.takeSlip(old),
              ])
                assert.match(
                  await w.refused(press()),
                  /Line 1 stands for a set, and its .* are not on this record as it says/u,
                );
              // A new price alone adds nothing to an order that stood before.
              w.succeeded(await w.change(OFFERS, one, { price: '90' }));
              assert.equal((await w.pieces(old)).length, 1);
              // Saved again just as it is, it has them.
              w.succeeded(await w.change(OFFERS, one, { how_many: '1' }));
              assert.equal((await w.pieces(old)).length, 2);
              w.succeeded(await w.act(ORDER, 'action_agree', old));
              w.succeeded(await w.takeSlip(old));
            },
          );

          await t.test(
            'a list with nothing on it is told by Take and by the hold',
            async () => {
              const bare = await w.quib('Bare', []);
              const pair = await w.quib('One', [{ qty: '1', item: wheel }]);
              const order = await w.wimble('W-5');
              await w.offer(order, 1, '1', { quib: bare });
              const says =
                /Line 1 names a parts list with nothing on it that is kept in stock/u;
              assert.match(await w.refused(w.takeSlip(order)), says);
              await w.offer(order, 2, '1', { quib: pair });
              const agreed = await w.act(ORDER, 'action_agree', order);
              w.succeeded(agreed);
              assert.match(JSON.stringify(agreed), says);
              assert.match(JSON.stringify(await w.takeSlip(order)), says);
            },
          );

          await t.test(
            'a part followed by serial number is asked for it',
            async () => {
              const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
              };
              await switchStockTracking(
                pool,
                scope,
                await seatStaffAccount(pool, scope, 'staff-owner'),
                w.company,
              );
              const bell = await itemsOf(w)('unit', 'BELL');
              await comesIn(w.world, bell, w.van, [
                ['B-1', '1'],
                ['B-2', '1'],
              ]);
              const ringing = await w.quib('Ringing', [
                { qty: '1', item: wheel },
                { qty: '1', item: bell },
              ]);
              const order = await w.wimble('W-S');
              const line = await w.offer(order, 1, '1', { quib: ringing });
              assert.match(
                await w.refused(w.takeSlip(order)),
                /BELL[^"]*serial number/u,
              );
              const before = await w.onHand(wheel);
              const { recordId } = w.succeeded(
                await w.invoke(`custom_${STOCK}_draft_take`, {
                  recordId: order,
                  quantities: [
                    { lineId: await w.partId(line, wheel), quantity: '1' },
                    {
                      lineId: await w.partId(line, bell),
                      quantity: '1',
                      trackingNumber: 'B-2',
                    },
                  ],
                }),
              );
              w.succeeded(await w.post(await w.review(recordId, ISSUE), ISSUE));
              assert.deepEqual(
                [await w.onHand(wheel), await w.onHand(bell)],
                [before - 1, 1],
              );
            },
          );

          await t.test('a second company sees and gets nothing', async () => {
            const { company, world } = await w.elsewhere();
            for (const type of [QUIB, ORDER, OFFERS, PIECES])
              assert.deepEqual(
                await world
                  .list(`${NS}query.custom_${type}_list`)
                  .catch(() => []),
                [],
              );
            await assert.rejects(world.read(`custom_${QUIB}`, list));
            await assert.rejects(
              w.review(slip, ISSUE, company as typeof COMPANY),
            );
            const theirs = await w.makes(
              ORDER,
              { name: 'Theirs' },
              { take_from: w.van },
              company,
            );
            assert.match(
              await w.refused(
                w.makes(
                  OFFERS,
                  { line_number: '1', how_many: '1' },
                  { parent: theirs, quib: list },
                  company,
                ),
              ),
              /./u,
            );
            assert.deepEqual(await w.pieces(theirs), []);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
