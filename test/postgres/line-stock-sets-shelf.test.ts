// postgres-suite: postgres-884 (estimate 260 s)
/**
 * SETS-1 on PostgreSQL: an order whose priced lines take plain goods from the
 * shelf, turned on while orders stand. Plain goods leave from their own line, a
 * line that names a set through its parts, never both; sets in sets, by item;
 * what was filled by hand before stays; and how many whole sets there are.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  editableChange,
  holdChange,
  NS,
  OFFERS,
  ORDER,
  PIECES,
  rel,
  setsChange,
  SHELF,
  shelfChange,
  stockChange,
  wholeSetsList,
} from '../helpers/sets-design.js';
import {
  MANAGER_COOKIE,
  rowsOfSource,
  setsWorld,
} from '../helpers/sets-world.js';
import { holdsBy } from '../helpers/stock-hold-world.js';
import { comesIn } from '../helpers/tracked-documents.js';

test(
  'SETS-1: plain goods and sets on one order, turned on while orders stand',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-sets-shelf',
      async ({ connection, pool }) => {
        const w = await setsWorld(connection, pool, 'line-stock-sets-shelf', {
          first: [
            shelfChange,
            stockChange(),
            {
              ...editableChange,
              stock: {
                ...holdChange.stock,
                lines: rel(`${OFFERS}_parent`),
                itemLater: true,
              },
            },
          ],
        });
        try {
          const wheel = await w.stockItem('WHEEL', '100');
          const rim = await w.stockItem('RIM', '9');
          const service = async (sku: string) => {
            const recordId = randomUUID();
            const { values } = await w.world.read('item', w.labour);
            w.succeeded(
              await w.world.invoke('item_create', {
                recordId,
                relations: {},
                values: {
                  ...Object.fromEntries(
                    Object.entries(values).filter(
                      ([id, value]) =>
                        value !== null &&
                        /item_(?:base_unit|inventory_policy|status|type|tracking)/u.test(
                          id,
                        ),
                    ),
                  ),
                  [`${NS}field.item_sku`]: sku,
                  [`${NS}field.item_name`]: sku,
                } as never,
              }),
            );
            return recordId;
          };
          const pair = await service('PAIR');
          const cart = await service('CART');
          await w.quib('Pair of wheels', [{ qty: '2', item: wheel }], {
            item: pair,
          });
          const carts = await w.quib(
            'Cart',
            [
              { qty: '1', item: pair },
              { qty: '1', item: wheel },
              { qty: '1', item: w.labour },
            ],
            { item: cart },
          );
          // Made by a list and kept on the shelf: an ordinary thing.
          await w.quib('Rim', [{ qty: '3', item: wheel }], { item: rim });

          // An order that stands: its 10 wheels were written by hand and taken.
          const old = await w.wimble('Old');
          const sold = await w.offer(old, 1, '5', { thing: cart });
          await w.makes(
            PIECES,
            { line_number: '1', pieces: '10' },
            { parent: old, item: wheel },
          );
          await w.takeAll(old);
          assert.equal(await w.onHand(wheel), 90);

          const sets = setsChange('thing');
          await w.ship({
            ...sets,
            stock: { ...sets.stock, linesFollow: holdChange.stock.linesFollow },
          });
          await w.ship(wholeSetsList);
          await w.reloadPlan();

          await t.test(
            'an order that stood goes on as it is, whatever is changed on it',
            async () => {
              w.succeeded(await w.change(OFFERS, sold, { price: '95' }));
              w.succeeded(await w.change(OFFERS, sold, { how_many: '6' }));
              assert.deepEqual(await w.pieces(old), [[wheel, '10', null]]);
              assert.match(
                await w.refused(w.takeSlip(old)),
                /Nothing on this record is left to take/u,
              );
              w.succeeded(await w.act(ORDER, 'action_agree', old));
              assert.deepEqual(await w.held(), []);
            },
          );

          await t.test(
            'a set in a set, by item: 3 wheels each, 15 for 5; the plain goods beside it leave once',
            async () => {
              const order = await w.wimble('New');
              const set = await w.offer(order, 1, '5', { thing: cart });
              await w.offer(order, 2, '3', { thing: wheel });
              await w.offer(order, 3, '2', { thing: rim });
              await w.offer(order, 4, '1', { thing: w.labour });
              assert.deepEqual(await w.pieces(order), [[wheel, '15', set]]);
              w.succeeded(await w.act(ORDER, 'action_agree', order));
              assert.deepEqual(
                (await w.held()).map(([, many]) => many).sort((a, b) => a - b),
                [2, 3, 15],
              );
              await w.takeAll(order);
              assert.equal(await w.onHand(wheel), 75);
              await w.takeAll(order, SHELF);
              assert.deepEqual(
                [await w.onHand(wheel), await w.onHand(rim)],
                [72, 7],
              );
              assert.deepEqual(await w.held(), []);
              for (const stock of [undefined, SHELF])
                assert.match(
                  await w.refused(w.takeAll(order, stock)),
                  /Nothing on this record is left to take/u,
                );
            },
          );

          await t.test('dropped, both let go of what they held', async () => {
            const order = await w.wimble('Dropped');
            await w.offer(order, 1, '1', { thing: cart });
            await w.offer(order, 2, '1', { thing: wheel });
            w.succeeded(await w.act(ORDER, 'action_agree', order));
            assert.equal((await w.held()).length, 2);
            w.succeeded(await w.act(ORDER, 'action_drop', order));
            assert.deepEqual(await w.held(), []);
          });

          await t.test(
            'both tables hold, its item is kept by now: brought back, its parts are held and it is not',
            async () => {
              const trap = await service('TRAP');
              await w.quib('Trap', [{ qty: '1', item: rim }], { item: trap });
              const order = await w.wimble('Trap');
              const line = await w.offer(order, 1, '2', { thing: trap });
              await w.offer(order, 2, '1', { thing: wheel });
              w.succeeded(await w.act(ORDER, 'action_agree', order));
              w.succeeded(
                await w.world.invoke('item_update', {
                  recordId: trap,
                  expectedRevision: (await w.world.read('item', trap)).revision,
                  patch: {
                    [`${NS}field.item_inventory_policy`]: `${NS}option.item_inventory_policy_stocked`,
                  },
                }),
              );
              await w.bring(trap, '5');
              const both = [
                [rim, 2],
                [wheel, 1],
              ].sort(([a], [b]) => (String(a) < String(b) ? -1 : 1));
              for (const action of ['archive', 'restore'])
                w.succeeded(await w.act(OFFERS, action, line));
              assert.deepEqual(await w.held(), both);
              w.succeeded(await w.change(OFFERS, line, { price: '90' }));
              assert.deepEqual(await w.held(), both);
              w.succeeded(await w.act(ORDER, 'action_drop', order));
              assert.deepEqual(await w.held(), []);
            },
          );

          await t.test('a loose line beside one set stays loose', async () => {
            const order = await w.wimble('Loose');
            const set = await w.offer(order, 1, '1', { thing: cart });
            await w.makes(
              PIECES,
              { line_number: '9', pieces: '4' },
              { parent: order, item: rim },
            );
            w.succeeded(await w.change(OFFERS, set, { how_many: '2' }));
            assert.deepEqual(await w.pieces(order), [
              [wheel, '6', set],
              [rim, '4', null],
            ]);
          });

          await t.test(
            'the set chosen on a saved line, beside a loose rim',
            async () => {
              const barrow = await service('BARROW');
              await w.quib('Barrow', [{ qty: '1', item: wheel }], {
                item: barrow,
              });
              const order = await w.wimble('Chosen later');
              const line = await w.offer(order, 1, '2', {});
              await w.makes(
                PIECES,
                { line_number: '1', pieces: '4' },
                { parent: order, item: rim },
              );
              w.succeeded(await w.choose(line, barrow));
              assert.deepEqual(await w.pieces(order), [
                [rim, '4', null],
                [wheel, '2', line],
              ]);
            },
          );

          await t.test(
            'which list counts is asked for, never guessed',
            async () => {
              const box = await service('BOX');
              for (const name of ['Box A', 'Box B'])
                await w.quib(name, [{ qty: '1', item: wheel }], { item: box });
              const order = await w.wimble('Boxes');
              assert.match(
                await w.refused(w.offer(order, 1, '1', { thing: box })),
                /Line 1: BOX has more than one parts list, and which one counts is not said: Box A, Box B/u,
              );
            },
          );

          await t.test(
            '7 wheels and 9 frames are 3 whole sets, for each place by itself',
            async () => {
              const [f, wh] = [
                await w.stockItem('F-9', '9'),
                await w.stockItem('W-7', '7'),
              ];
              const kit = await w.quib('Kit', [
                { qty: '1', item: f },
                { qty: '2', item: wh },
              ]);
              const whole = async () =>
                (await rowsOfSource(w.app.runtime, wholeSetsList.surface)).map(
                  (values) =>
                    ['parts_list_name', 'whole_sets', 'stops'].map((name) => {
                      const value = values[`northstar.stock:column.${name}`];
                      return value === null ? null : String(value);
                    }),
                );
              const kitRows = async () =>
                (await whole()).filter(([name]) => name === 'Kit');
              assert.deepEqual(await kitRows(), [['Kit', '3', 'W-7']]);
              // Held for somebody, a wheel is not free.
              const order = await w.wimble('Holds');
              await w.offer(order, 1, '2', { thing: wh });
              w.succeeded(await w.act(ORDER, 'action_agree', order));
              assert.deepEqual(await kitRows(), [['Kit', '2', 'W-7']]);
              // A cart: 72 wheels less the held ones, 3 each.
              assert.deepEqual(
                (await whole()).filter(([name]) => name === 'Cart'),
                [['Cart', '24', 'WHEEL']],
              );
              void [kit, carts];
            },
          );

          await t.test(
            '4 wheels in one place and 3 in another: 2 sets and 1, never 3',
            async () => {
              const [f, wh] = [
                await w.stockItem('F-2', '9'),
                await w.stockItem('W-2', '4'),
              ];
              await w.quib('Two places', [
                { qty: '1', item: f },
                { qty: '2', item: wh },
              ]);
              const { values } = await w.world.read('location', w.van);
              const yard = randomUUID();
              w.succeeded(
                await w.world.invoke('location_create', {
                  recordId: yard,
                  relations: {},
                  values: {
                    ...Object.fromEntries(
                      Object.entries(values).filter(
                        ([id, value]) =>
                          value !== null &&
                          /location_(?:type|status)$/u.test(id),
                      ),
                    ),
                    [`${NS}field.location_code`]: 'YARD',
                    [`${NS}field.location_name`]: 'Yard',
                  } as never,
                }),
              );
              await comesIn(w.world, wh, yard, [['', '3']]);
              await comesIn(w.world, f, yard, [['', '9']]);
              const at = (name: string) => `northstar.stock:column.${name}`;
              const sets = async () =>
                (await rowsOfSource(w.app.runtime, wholeSetsList.surface))
                  .filter((row) => row[at('parts_list_name')] === 'Two places')
                  .map(
                    (row) =>
                      `${String(row[at('whole_sets')])} ${String(row[at('stops')])}`,
                  )
                  .sort();
              assert.deepEqual(await sets(), ['1 W-2', '2 W-2']);
              // The yard on hold (LOT-TRACE-1): neither frame nor wheel of it is free.
              const principal = await w.app.runtime.entry.run(
                MANAGER_COOKIE,
                (view) => Promise.resolve(view.principalId),
              );
              const { tenantId, environmentId } = w.app.runtime.identity;
              const holds = await holdsBy(pool, {
                tenant: tenantId,
                environment: environmentId,
                principal,
              });
              await holds.hold({ place: yard });
              assert.deepEqual(await sets(), ['0 F-2', '2 W-2']);
              await holds.release();
              assert.deepEqual(await sets(), ['1 W-2', '2 W-2']);
            },
          );

          await t.test(
            'a second company that sells the same item knows nothing of its list',
            async () => {
              const { company } = await w.elsewhere();
              const theirs = await w.makes(
                ORDER,
                { name: 'Theirs' },
                { take_from: w.van },
                company,
              );
              const sale = await w.makes(
                OFFERS,
                { line_number: '1', words: 'Cart', how_many: '5' },
                { parent: theirs, thing: cart },
                company,
              );
              assert.ok(sale);
              assert.deepEqual(await w.pieces(theirs), []);
            },
          );

          await t.test(
            'taken off again, the parts stay plain lines',
            async () => {
              const order = await w.wimble('Off');
              const set = await w.offer(order, 1, '1', { thing: cart });
              await w.ship(setsChange(null));
              await w.reloadPlan();
              w.succeeded(await w.change(OFFERS, set, { how_many: '4' }));
              assert.deepEqual(await w.pieces(order), [[wheel, '3', set]]);
              await w.takeAll(order);
              assert.equal(await w.onHand(wheel), 69);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
