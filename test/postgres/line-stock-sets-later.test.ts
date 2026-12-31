// postgres-suite: postgres-763 (estimate 240 s)
/**
 * SETS-1 on PostgreSQL: a saved line has one answer to "goods of its own, or
 * parts". Sets first and stock on the priced lines later; an item that is kept
 * in stock, or no longer, while an order stands. Every time what was sold
 * leaves once, is held once and is needed once.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
  rel,
  SHELF,
  shelfChange,
  STOCK,
  stockChange,
  wholeSetsList,
} from '../helpers/sets-design.js';
import {
  following,
  MANAGER_COOKIE,
  rowsOfSource,
  setsWorld,
} from '../helpers/sets-world.js';

/** Lines of a table count as needed while the order is agreed. */
const needed = (label: string, lines: string, item: string, many: string) => ({
  kind: 'declareItemFlow',
  schemaVersion: 'v6',
  label,
  direction: 'demand',
  recordType: ent(ORDER),
  lines: rel(`${lines}_parent`),
  item: rel(`${lines}_${item}`),
  quantity: fld(`${lines}_${many}`),
  settled: { kind: 'lineStock' },
  states: [`${NS}state.custom_${ORDER}_agreed`],
});
const NOTHING_LEFT = /Nothing on this record is left to take/u;

test(
  'SETS-1: goods of its own or parts, one answer for a saved line',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-sets-later',
      async ({ connection, pool }) => {
        const w = await setsWorld(connection, pool, 'line-stock-sets-later', {
          first: [stockChange(), following('thing')],
        });
        try {
          const wheel = await w.stockItem('WHEEL', '200');
          const bolt = await w.stockItem('BOLT', '50');
          /** An item that is not kept in stock. */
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
          const keeps = async (item: string, kept: boolean) => {
            w.succeeded(
              await w.world.invoke('item_update', {
                recordId: item,
                expectedRevision: (await w.world.read('item', item)).revision,
                patch: {
                  [`${NS}field.item_inventory_policy`]: `${NS}option.item_inventory_policy_${kept ? 'stocked' : 'non_stocked'}`,
                },
              }),
            );
          };
          const heldOf = async (item: string) =>
            (await w.held())
              .filter(([id]) => id === item)
              .map(([, many]) => many);
          /** All that is held, an item once: a hold that grew has two rows. */
          const held = async () => {
            const sums = new Map<string, number>();
            for (const [item, many] of await w.held())
              sums.set(item, (sums.get(item) ?? 0) + many);
            return [...sums];
          };
          /** What the list of what to buy says is promised of an item. */
          const promised = async (item: string) => {
            const url = new URL('/', w.app.baseUrl);
            const surface = 'item_stock_list';
            url.searchParams.set('surface', `${NS}surface.${surface}`);
            url.searchParams.set(
              `${NS}parameter.${surface}_legal_entity_scope`,
              COMPANY,
            );
            const html = await (await fetch(url, MANAGER_COOKIE)).text();
            const row = html
              .split(`data-record-id="${item}"`)[1]
              ?.split('</tr>')[0];
            const said =
              /data-column-label="Committed"[^>]*>\s*(?:<[^>]+>)*\s*([\d.,]+)/u.exec(
                row ?? '',
              )?.[1];
            assert.ok(said, 'the list does not say what is promised');
            return Number(said.replaceAll(',', ''));
          };

          // Sets first, by the item: 3 wheels stand as a part of their line.
          const before = await w.wimble('Before');
          const plain = await w.offer(before, 1, '3', { thing: wheel });
          assert.deepEqual(await w.pieces(before), [[wheel, '3', plain]]);
          const stood = await w.wimble('Stood');
          await w.offer(stood, 1, '4', { thing: wheel });
          w.succeeded(await w.act(ORDER, 'action_agree', stood));

          // Then the priced lines take stock too.
          await w.ship({
            kind: 'changeSet',
            patches: [
              shelfChange,
              needed('Pieces', PIECES, 'item', 'pieces'),
              needed('Offers', OFFERS, 'thing', 'how_many'),
              wholeSetsList,
            ],
          });
          await w.reloadPlan();

          await t.test(
            'sets first, stock on the priced lines later: 3 leave for 3',
            async () => {
              // One is held already, for its part, and needed once.
              assert.deepEqual(await heldOf(wheel), [4]);
              assert.equal(await promised(wheel), 4);
              w.succeeded(await w.act(ORDER, 'action_agree', before));
              assert.deepEqual(
                (await heldOf(wheel)).sort((a, b) => a - b),
                [3, 4],
              );
              assert.equal(await promised(wheel), 7);
              assert.match(
                await w.refused(w.takeAll(before, SHELF)),
                NOTHING_LEFT,
              );
              await w.takeAll(before);
              assert.equal(await w.onHand(wheel), 197);
              assert.equal(await promised(wheel), 4);
              for (const stock of [STOCK, SHELF])
                assert.match(
                  await w.refused(w.takeAll(before, stock)),
                  NOTHING_LEFT,
                );
              await w.takeAll(stood);
              assert.match(
                await w.refused(w.takeAll(stood, SHELF)),
                NOTHING_LEFT,
              );
              assert.equal(await w.onHand(wheel), 193);
              assert.deepEqual(await w.held(), []);
              // A line added now leaves from itself, and has no parts.
              const now = await w.wimble('Now');
              await w.offer(now, 1, '3', { thing: wheel });
              assert.deepEqual(await w.pieces(now), []);
              assert.match(await w.refused(w.takeAll(now)), NOTHING_LEFT);
              await w.takeAll(now, SHELF);
              assert.equal(await w.onHand(wheel), 190);
            },
          );

          await t.test(
            '5 carts, kept in stock while the order stands: 15 wheels and no cart',
            async () => {
              const cart = await service('CART');
              await w.quib('Cart', [{ qty: '3', item: wheel }], { item: cart });
              const order = await w.wimble('Kept later');
              const line = await w.offer(order, 1, '5', { thing: cart });
              assert.deepEqual(await w.pieces(order), [[wheel, '15', line]]);
              await keeps(cart, true);
              await w.bring(cart, '9');
              w.succeeded(await w.act(ORDER, 'action_agree', order));
              assert.deepEqual(await held(), [[wheel, 15]]);
              assert.deepEqual(
                [await promised(wheel), await promised(cart)],
                [15, 0],
              );
              // Its number still changes the parts, and only those.
              w.succeeded(await w.change(OFFERS, line, { how_many: '4' }));
              w.succeeded(await w.change(OFFERS, line, { how_many: '5' }));
              assert.deepEqual(await held(), [[wheel, 15]]);
              // Removed and brought back it comes with its parts, held once.
              w.succeeded(await w.act(OFFERS, 'archive', line));
              assert.deepEqual(await w.held(), []);
              w.succeeded(await w.act(OFFERS, 'restore', line));
              assert.deepEqual(await w.pieces(order), [[wheel, '15', line]]);
              assert.deepEqual(await held(), [[wheel, 15]]);
              assert.match(
                await w.refused(w.takeAll(order, SHELF)),
                NOTHING_LEFT,
              );
              await w.takeAll(order);
              assert.deepEqual(
                [await w.onHand(wheel), await w.onHand(cart)],
                [175, 9],
              );
              assert.match(
                await w.refused(w.takeAll(order, SHELF)),
                NOTHING_LEFT,
              );
              // A new order takes the built carts, whoever makes them.
              const next = await w.wimble('Built');
              await w.offer(next, 1, '2', { thing: cart });
              assert.deepEqual(await w.pieces(next), []);
              await w.takeAll(next, SHELF);
              assert.equal(await w.onHand(cart), 7);
            },
          );

          await t.test(
            'the way back with 3 of 5 out: no parts on top of them, and the page says why',
            async () => {
              const cart = await service('TRAILER');
              await keeps(cart, true);
              await w.bring(cart, '3');
              const order = await w.wimble('Kept no longer');
              const line = await w.offer(order, 1, '5', { thing: cart });
              const slip = await w.takeOf(order, SHELF, { [line]: '3' });
              assert.equal(await w.onHand(cart), 0);
              await w.quib('Trailer', [{ qty: '3', item: wheel }], {
                item: cart,
              });
              await keeps(cart, false);
              const why =
                /Line 1: 3 of it left the stock from the line itself.*[Pp]ut them back/u;
              // Saved again as it is, it asks for its parts, and is told.
              assert.match(
                await w.refused(w.change(OFFERS, line, { how_many: '5' })),
                why,
              );
              assert.match(
                await w.refused(
                  w.makes(
                    PIECES,
                    { line_number: '1', pieces: '15' },
                    { parent: order, item: wheel, part_of: line },
                  ),
                ),
                why,
              );
              w.succeeded(await w.change(OFFERS, line, { how_many: '6' }));
              assert.deepEqual(await w.pieces(order), []);
              const pressed = await w.refused(w.takeSlip(order));
              assert.match(pressed, NOTHING_LEFT);
              assert.match(pressed, why);
              // Agreed, the hold says it as Take does.
              const agreed = await w.act(ORDER, 'action_agree', order);
              w.succeeded(agreed);
              assert.match(JSON.stringify(agreed), why);
              assert.equal(await w.onHand(wheel), 175);

              // What the page says to do, done: 5 stand for 15 wheels, once.
              await w.putBack(slip, { [cart]: '3' }, SHELF);
              w.succeeded(await w.change(OFFERS, line, { how_many: '5' }));
              assert.deepEqual(await w.pieces(order), [[wheel, '15', line]]);
              await w.takeAll(order);
              assert.match(
                await w.refused(w.takeAll(order, SHELF)),
                NOTHING_LEFT,
              );
              assert.deepEqual(
                [await w.onHand(wheel), await w.onHand(cart)],
                [160, 3],
              );
            },
          );

          await t.test(
            'a part by hand never takes the place of goods of the line itself',
            async () => {
              const order = await w.wimble('By hand');
              const line = await w.offer(order, 1, '2', { thing: wheel });
              assert.match(
                await w.refused(
                  w.makes(
                    PIECES,
                    { line_number: '1', pieces: '2' },
                    { parent: order, item: bolt, part_of: line },
                  ),
                ),
                /Line 1 takes goods from the shelf itself/u,
              );
              await w.takeAll(order, SHELF);
              assert.equal(await w.onHand(wheel), 158);
            },
          );

          await t.test(
            'a list made after the line, beside a loose bolt: the hold says it as Take does',
            async () => {
              const sledge = await service('SLEDGE');
              const order = await w.wimble('Listed later');
              await w.offer(order, 1, '2', { thing: sledge });
              await w.makes(
                PIECES,
                { line_number: '1', pieces: '4' },
                { parent: order, item: bolt },
              );
              await w.quib('Sledge', [{ qty: '1', item: wheel }], {
                item: sledge,
              });
              const says =
                /Line 1 stands for a set, and no parts are written for it/u;
              const agreed = await w.act(ORDER, 'action_agree', order);
              w.succeeded(agreed);
              assert.match(JSON.stringify(agreed), says);
              const taken = await w.takeSlip(order);
              const { recordId } = w.succeeded(taken);
              assert.match(JSON.stringify(taken), says);
              w.succeeded(
                await w.post(
                  await w.review(
                    recordId,
                    `${NS}operation.custom_${STOCK}_slip_take`,
                  ),
                  `${NS}operation.custom_${STOCK}_slip_take`,
                ),
              );
              const again = await w.refused(w.takeSlip(order));
              assert.match(again, NOTHING_LEFT);
              assert.match(again, says);
            },
          );

          await t.test(
            'an item kept in stock inside a list stays one part, whoever makes it',
            async () => {
              const rim = await w.stockItem('RIM', '9');
              await w.quib('Rim', [{ qty: '3', item: bolt }], { item: rim });
              const wagon = await service('WAGON');
              await w.quib('Wagon', [{ qty: '2', item: rim }], { item: wagon });
              const order = await w.wimble('Rims');
              const line = await w.offer(order, 1, '2', { thing: wagon });
              assert.deepEqual(await w.pieces(order), [[rim, '4', line]]);
              await w.takeAll(order);
              assert.equal(await w.onHand(rim), 5);
            },
          );

          await t.test(
            'goods of the line out, and a part linked by hand: nothing more is offered, and what is out is to be put back',
            async () => {
              // As it stands once sets were taken off and somebody linked a part.
              const cart = await service('TROLLEY');
              await keeps(cart, true);
              await w.bring(cart, '5');
              const order = await w.wimble('Both at once');
              const line = await w.offer(order, 1, '5', { thing: cart });
              await w.takeOf(order, SHELF, { [line]: '3' });
              await w.makes(
                PIECES,
                { line_number: '1', pieces: '15' },
                { parent: order, item: wheel },
              );
              const linked = await pool.query(
                `UPDATE ${w.table(ent(PIECES))} SET ${w.relation(rel(`${PIECES}_part_of`))} = $2
                  WHERE ${w.relation(rel(`${PIECES}_parent`))} = $1`,
                [order, line],
              );
              assert.equal(linked.rowCount, 1);
              const pressed = await w.refused(
                w.invoke(`custom_${SHELF}_draft_take`, { recordId: order }),
              );
              assert.match(
                pressed,
                /left to take.*Line 1: 3 of it left the stock from the line itself.*Put them back/u,
              );
              assert.equal(await w.onHand(cart), 2, 'two more carts left');
              // Nor does a move hold more of them.
              assert.match(
                await w.refused(w.act(ORDER, 'action_agree', order)),
                /Line 1 stands for a set.*Nothing was held/u,
              );
              assert.deepEqual(await heldOf(cart), []);
              await w.putBack(
                (
                  await pool.query<{ id: string }>(
                    `SELECT record_id::text AS id FROM ${w.table(ent(`${SHELF}_slip`))}
                      WHERE ${w.relation(rel(`${SHELF}_slip_wimble`))} = $1`,
                    [order],
                  )
                ).rows[0]!.id,
                { [cart]: '3' },
                SHELF,
              );
              assert.equal(await w.onHand(cart), 5);
            },
          );

          await t.test(
            'a save and a Take of one line at once: the slip has the parts of one of the two',
            async () => {
              const cart = await service('BARROW');
              await w.quib('Barrow', [{ qty: '3', item: wheel }], {
                item: cart,
              });
              await w.bring(wheel, '60');
              for (let round = 0; round < 4; round += 1) {
                const order = await w.wimble(`At once ${String(round)}`);
                const line = await w.offer(order, 1, '5', { thing: cart });
                const before = await w.onHand(wheel);
                const [saved, taken] = await Promise.allSettled([
                  w.change(OFFERS, line, { how_many: '4' }),
                  w.takeAll(order),
                ]);
                const gone = before - (await w.onHand(wheel));
                const [[, stand]] = (await w.pieces(order)) as [
                  readonly [string, string, string | null],
                ];
                const did =
                  saved.status === 'fulfilled' &&
                  saved.value.outcome === 'succeeded';
                assert.equal(stand, did ? '12' : '15');
                assert.ok(
                  taken.status === 'fulfilled'
                    ? gone === 12 || gone === 15
                    : gone === 0,
                  `${String(gone)} left, ${stand} stand`,
                );
              }
            },
          );

          await t.test(
            'more list lines than are opened at once is "too many", not an error',
            async () => {
              const many = await w.quib('Long', [{ qty: '1', item: wheel }]);
              const lines = `${w.table(ent('quib_lines'))}`;
              const { rows } = await pool.query<{ column_name: string }>(
                `SELECT attname AS column_name FROM pg_attribute
                  WHERE attrelid = '${lines}'::regclass AND attnum > 0
                    AND NOT attisdropped AND attgenerated = '' ORDER BY attnum`,
              );
              const names = rows.map(({ column_name }) => `"${column_name}"`);
              const number = w.column(
                ent('quib_lines'),
                fld('quib_lines_line_number'),
              );
              await pool.query(
                `INSERT INTO ${lines} (${names.join(',')})
                 SELECT ${names
                   .map((name) =>
                     name === '"record_id"'
                       ? 'gen_random_uuid()'
                       : name === number
                         ? '1 + n'
                         : `l.${name}`,
                   )
                   .join(',')}
                   FROM ${lines} l, generate_series(1, 5001) n
                  WHERE l.${w.relation(rel('quib_lines_parent'))} = $1`,
                [many],
              );
              assert.match(
                await w.refused(
                  rowsOfSource(w.app.runtime, wholeSetsList.surface),
                ),
                /SOURCE_LIST_TOO_MANY|too many/iu,
              );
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
