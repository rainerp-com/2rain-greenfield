// postgres-suite: postgres-887 (estimate 240 s)
/**
 * SETS-1 on PostgreSQL, on record types no code names: one line sold at one
 * price stands for a set, and its parts leave the stock. 5 sets of 1 frame and
 * 2 wheels take 5 and 10, once; the list as it was; and a second company.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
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
} from '../helpers/sets-design.js';
import { ISSUE, RETURN, setsWorld } from '../helpers/sets-world.js';
import { STOCK } from '../helpers/sets-design.js';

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
            'a part is not changed, added or removed alone',
            async () => {
              const [part] = (
                await pool.query<{ id: string }>(
                  `SELECT record_id::text AS id FROM ${w.table(ent(PIECES))}
                  WHERE ${w.relation(rel(`${PIECES}_part_of`))} = $1 AND ${w.relation(rel(`${PIECES}_item`))} = $2`,
                  [line, wheel],
                )
              ).rows;
              for (const press of [
                () => w.change(PIECES, part!.id, { pieces: '9' }),
                () => w.act(PIECES, 'archive', part!.id),
              ])
                assert.match(
                  await w.refused(press()),
                  /Line 2 is a part of line 1 and follows it/u,
                );
              assert.match(
                await w.refused(
                  w.makes(
                    PIECES,
                    { line_number: '9', pieces: '1' },
                    { parent: order, item: wheel, part_of: line },
                  ),
                ),
                /written with the line that names it/u,
              );
              // Its words are its own.
              w.succeeded(await w.change(PIECES, part!.id, { remark: 'Left' }));
              assert.deepEqual(await w.pieces(order), [
                [frame, '5', line],
                [wheel, '10', line],
              ]);
            },
          );

          await t.test(
            'agreed, the parts are held, and follow the line',
            async () => {
              w.succeeded(await w.act(ORDER, 'action_agree', order));
              const held = async () =>
                (await w.world.list(`${NS}query.reservation_list`)).flatMap(
                  ({ values }) =>
                    String(values[`${NS}field.reservation_state`]).endsWith(
                      '_active',
                    )
                      ? [
                          [
                            values[`${NS}field.reservation_item_id`],
                            Number(values[`${NS}field.reservation_quantity`]),
                          ],
                        ]
                      : [],
                );
              const both = (f: number, wh: number) =>
                [
                  [frame, f],
                  [wheel, wh],
                ].sort();
              assert.deepEqual((await held()).sort(), both(5, 10));
              w.succeeded(await w.change(OFFERS, line, { how_many: '4' }));
              assert.deepEqual((await held()).sort(), both(4, 8));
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
            const wheels = (
              await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${w.table(ent(`${STOCK}_slip_lines`))}
                  WHERE ${w.relation(rel(`${STOCK}_slip_lines_parent`))} = $1
                    AND ${w.relation(rel(`${STOCK}_slip_lines_item`))} = $2`,
                [slip, wheel],
              )
            ).rows[0]!.id;
            const back = w.succeeded(
              await w.invoke(`custom_${STOCK}_draft_put_back`, {
                recordId: slip,
                quantities: [{ lineId: wheels, quantity: '1' }],
                sendAgain: false,
              }),
            ).recordId;
            w.succeeded(await w.post(await w.review(back, RETURN), RETURN));
            assert.deepEqual(
              [await w.onHand(frame), await w.onHand(wheel)],
              [9, 21],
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
              await w.offer(big, 1, '8', { quib: cart });
              assert.match(
                await w.refused(w.takeAll(big)),
                /WHEEL|negative|on hand/iu,
              );
              assert.deepEqual(
                [await w.onHand(frame), await w.onHand(wheel)],
                [9, 21],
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
              assert.match(
                await w.refused(w.takeSlip(old)),
                /Line 1 stands for .* not on this record as it says/u,
              );
              w.succeeded(await w.change(OFFERS, one, { words: 'Set again' }));
              w.succeeded(await w.takeSlip(old));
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
