// postgres-suite: postgres-717 (estimate 300 s)
/**
 * KIND-COUNT-1, the figures of the code review. A shortage stays in its shop
 * and in its days: it never refuses a booking elsewhere, and never pays for a
 * new one. Things with a number are kept like things without; and a sale takes
 * its turn with every booking of the kind, the very first one too.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openingStock,
  reserve,
  salesOrder,
  ship,
  shipReserved,
} from '../agent/arrange.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { KIND_STEPS, SHOPS } from '../helpers/kind-count-steps.js';
import {
  askPage,
  atOnce,
  customerOf,
  kindYard,
} from '../helpers/kind-count-world.js';
import {
  withProofWorld,
  type Json,
  type ProofWorld,
} from '../helpers/proof-world.js';
import { KIND, PUMP, SLOT } from '../helpers/several-units.js';

const june = (day: number) => `2027-06-${String(day).padStart(2, '0')}T09:00`;
const july = (day: number) => `2027-07-${String(day).padStart(2, '0')}T09:00`;
const TAKEN = /booking\.classCapacityTaken/u;
const NOT_WITHOUT = /asks for things of this kind without saying which ones/u;

/** A sale of some of the yard's machines, reserved and shipped. */
async function seller(w: ProofWorld, y: Awaited<ReturnType<typeof kindYard>>) {
  const buyer = await customerOf(w, 'Buyer');
  return async (quantity: string, number?: string) => {
    const order = await salesOrder(w.world, buyer, [
      { item: y.item, quantity, price: '25.00' },
    ]);
    return outcome(
      ship(w.world, order, y.item, quantity, y.depot, number).then(() => ({
        outcome: 'succeeded',
      })),
    );
  };
}

test('stopped', { timeout: 900_000 }, (t) =>
  withProofWorld(
    'kind-count-apart',
    [...KIND_STEPS('stop'), ...SHOPS],
    async (w) => {
      await w.clock('2027-06-01T09:00');
      /** Machines that all stand in one shop. */
      const oneShop = async (
        code: string,
        more: Parameters<typeof kindYard>[2] = {},
      ) => {
        const y = await kindYard(w, code, more);
        for (const pump of y.pumps) await w.edit(PUMP, pump, { shop: 'North' });
        const asker = await y.lineOf('Asker', undefined, undefined, 'North');
        return {
          ...y,
          free: (from?: string, to?: string) =>
            y.free(from, to, undefined, asker.unit.line),
          lineOf: (name: string, from?: string, to?: string) =>
            y.lineOf(name, from, to, 'North'),
        };
      };

      await t.test('one missing in North stops nobody in South', async () => {
        const y = await kindYard(w, '-S', { stocked: '10' });
        const south: string[] = [];
        for (const [k, pump] of y.pumps.entries())
          await w.edit(PUMP, pump, { shop: k < 2 ? 'North' : 'South' });
        for (let k = 4; k <= 10; k += 1) {
          const pump = await y.pump(`P-${String(k)}`);
          await w.edit(PUMP, pump, { shop: 'South' });
          assert.equal(await y.belongs('add', y.kind, pump), 'succeeded');
          south.push(pump);
        }
        const alder = await y.lineOf('Alder', june(8), june(14), 'South');
        const birk = await y.lineOf('Birk', june(9), june(12), 'North');
        assert.equal(
          await alder.asks.hold('5', june(8), june(14)),
          'succeeded',
        );
        assert.equal(await birk.asks.hold('2', june(9), june(12)), 'succeeded');
        assert.equal(await alder.asks.confirm(), 'succeeded');
        await w.move(PUMP, y.pumps[0]!, 'report_lost');
        assert.deepEqual(
          (await y.short(y.kind))?.lines.map((one) => [
            one.by.recordId,
            one.missing,
          ]),
          [[birk.unit.line, 1]],
        );
        // The page says three in South, and three can be booked.
        const cedar = await y.lineOf('Cedar', june(9), june(12), 'South');
        assert.match(
          await askPage(w, cedar.unit.line, y.kind, '3', june(9), june(12)),
          /3 of Small-S are free for these hours\./u,
        );
        await cedar.unit.hold(south[0]!);
        await cedar.unit.confirm();
        assert.equal(
          await cedar.asks.hold('2', june(9), june(12)),
          'succeeded',
        );
        assert.equal(await cedar.asks.confirm(), 'succeeded');
        const dune = await y.lineOf('Dune', june(9), june(12), 'South');
        assert.match(await dune.asks.hold('1', june(9), june(12)), TAKEN);
        assert.equal(await alder.asks.choose(south[1]!), 'succeeded');
        await w.clock(june(9));
        await y.handOver(cedar.unit.line, 'start');
        assert.equal((await y.live(cedar.unit.line, SLOT))?.state, 'inUse');
        await w.clock(june(1));
      });

      await t.test(
        'one missing in June does not pay for one in July',
        async () => {
          for (const how of ['by kind', 'by name']) {
            const y = await oneShop(how === 'by kind' ? '-K' : '-N');
            const birk = await y.lineOf('Birk', june(10), june(12));
            const cedar = await y.lineOf('Cedar', june(10), june(12));
            const dune = await y.lineOf('Dune', july(1), july(3));
            assert.equal(
              await birk.asks.hold('2', june(10), june(12)),
              'succeeded',
            );
            if (how === 'by kind')
              assert.equal(
                await cedar.asks.hold('1', june(10), june(12)),
                'succeeded',
              );
            else await cedar.unit.hold(y.pumps[0]!);
            assert.equal(
              await dune.asks.hold('2', july(1), july(3)),
              'succeeded',
            );
            await w.move(PUMP, y.pumps[2]!, 'report_lost');
            assert.equal(await y.free(july(1), july(3)), 0);
            const move = (from: string, to: string) =>
              how === 'by kind'
                ? cedar.asks.dates(from, to)
                : y.moveNamed(cedar.unit.line, from, to);
            assert.match(await move(july(1), july(3)), TAKEN, how);
            // Longer over days that are free, although it is short already;
            // and to days on which one is left.
            assert.equal(await move(june(10), june(20)), 'succeeded', how);
            assert.equal(await move(july(5), july(7)), 'succeeded', how);
            assert.equal(await y.short(y.kind), null, how);
          }
        },
      );

      for (const numbered of [false, true])
        await t.test(
          `${numbered ? 'with' : 'without'} a number: nothing leaves from under it`,
          async () => {
            const y = await oneShop(numbered ? '-W' : '-O', { numbered });
            const birk = await y.lineOf('Birk');
            assert.equal(await birk.asks.hold('3'), 'succeeded');
            assert.equal(await birk.asks.confirm(), 'succeeded');
            const which = numbered ? 'P-2' : undefined;
            const sell = await seller(w, y);
            const tries = {
              sale: () => sell('1', which),
              'moved away': () => y.slip('1', which),
              'written off': () => y.slip('1', which, true),
            };
            for (const [what, run] of Object.entries(tries))
              assert.match(await run(), NOT_WITHOUT, what);
            assert.equal(await y.pieces(), '3/0');
            assert.equal(await y.short(y.kind), null);
            assert.equal(await birk.asks.count('1'), 'succeeded');
            for (const [what, run] of Object.entries(tries).slice(0, 2)) {
              assert.equal(await run(), 'succeeded', what);
              if (numbered) break;
            }
            assert.equal(await y.free(), numbered ? 1 : 0);
            assert.equal(await y.short(y.kind), null);
          },
        );

      await t.test('seven of six on one day', async () => {
        const y = await oneShop('-D', { stocked: '8' });
        const pumps = [...y.pumps];
        for (const k of [4, 5, 6, 7, 8]) {
          const pump = await y.pump(`P-${String(k)}`);
          await w.edit(PUMP, pump, { shop: 'North' });
          assert.equal(await y.belongs('add', y.kind, pump), 'succeeded');
          pumps.push(pump);
        }
        for (const [k, pump] of pumps.entries()) {
          const from = k > 5 ? june(11) : june(13 + k);
          const named = await y.lineOf(
            'Named',
            from,
            k > 5 ? june(14) : july(9),
          );
          await named.unit.hold(pump);
          await named.unit.confirm();
        }
        for (const day of [9, 12, 13, 14, 15, 16, 17]) {
          const { asks } = await y.lineOf('Elm', june(8), june(day));
          assert.equal(await asks.hold('1', june(8), june(day)), 'succeeded');
          assert.equal(await asks.confirm(), 'succeeded');
        }
        const more = await y.lineOf('One more', june(8), june(12));
        assert.equal(await y.free(june(8), june(12)), 0);
        assert.match(
          await askPage(w, more.unit.line, y.kind, '1', june(8), june(12)),
          /none is free then/u,
        );
        assert.match(await more.asks.hold('1', june(8), june(12)), TAKEN);
      });

      await t.test('a number that is promised to an order', async () => {
        const buyer = await customerOf(w, 'Buyer');
        const promise = async (
          y: Awaited<ReturnType<typeof oneShop>>,
          number?: string,
        ) => {
          const order = await salesOrder(w.world, buyer, [
            { item: y.item, quantity: '1', price: '25.00' },
          ]);
          const held = await outcome(
            reserve(w.world, order, y.item, '1', y.depot, number).then(
              (id) => ({ outcome: 'succeeded', id }),
            ),
          );
          return { held, order };
        };
        // A fourth piece, S-9, is no machine: P-2 is not promised all the same.
        const four = await oneShop('-4', { numbered: true });
        await openingStock(
          w.world,
          four.item,
          four.depot,
          '1',
          undefined,
          'S-9',
        );
        const birk = await four.lineOf('Birk');
        assert.equal(await birk.asks.hold('3'), 'succeeded');
        assert.match((await promise(four, 'P-2')).held, NOT_WITHOUT);
        assert.equal((await promise(four, 'S-9')).held, 'succeeded');
        assert.equal(await birk.asks.count('2'), 'succeeded');
        assert.equal((await promise(four, 'P-2')).held, 'succeeded');
        assert.equal(await four.free(), 0);

        // What was promised goes out, although others are short meanwhile.
        for (const numbered of [true, false]) {
          const y = await oneShop(numbered ? '-Q' : '-U', { numbered });
          const line = await y.lineOf('Birk');
          assert.equal(await line.asks.hold('2'), 'succeeded');
          const number = numbered ? 'P-2' : undefined;
          const order = await salesOrder(w.world, buyer, [
            { item: y.item, quantity: '1', price: '25.00' },
          ]);
          const held = await reserve(
            w.world,
            order,
            y.item,
            '1',
            y.depot,
            number,
          );
          await w.move(PUMP, y.pumps[2]!, 'report_lost');
          // Without numbers nobody knows which piece was the lost machine's: two
          // are left for the two good ones.
          const missing = numbered ? 1 : undefined;
          const short = async () => (await y.short(y.kind))?.lines[0]?.missing;
          assert.equal(await short(), missing);
          await shipReserved(
            w.world,
            order,
            held,
            y.item,
            '1',
            y.depot,
            number,
          );
          assert.equal(await y.pieces(), '2/0');
          assert.equal(await short(), missing);
        }
      });

      await t.test('ten of one lot, three of them in the kind', async () => {
        const y = await oneShop('-7', { numbered: 'lot', stocked: '10' });
        const buyer = await customerOf(w, 'Buyer');
        const promise = async (quantity: string) => {
          const order = await salesOrder(w.world, buyer, [
            { item: y.item, quantity, price: '25.00' },
          ]);
          return outcome(
            reserve(w.world, order, y.item, quantity, y.depot, 'L-7').then(
              () => ({ outcome: 'succeeded' }),
            ),
          );
        };
        assert.equal(await y.free(), 3);
        const birk = await y.lineOf('Birk');
        assert.equal(await birk.asks.hold('1'), 'succeeded');
        // 10 less 1 and 3: six are left for three things.
        assert.equal(await promise('1'), 'succeeded');
        assert.equal(await promise('3'), 'succeeded');
        assert.equal(await birk.asks.cancel(), 'succeeded');
        assert.equal(await y.free(), 3);
        // 10 less 8: two are left.
        assert.equal(await promise('4'), 'succeeded');
        assert.equal(await y.free(), 2);
        assert.equal(await birk.asks.hold('2'), 'succeeded');
        assert.match(await promise('1'), NOT_WITHOUT);
        assert.match(await y.slip('1', 'L-7'), NOT_WITHOUT);
        assert.equal(await y.short(y.kind), null);
      });

      await t.test(
        'one piece of their lot beside five of another',
        async () => {
          const y = await oneShop('-8', { numbered: 'lot', stocked: '1' });
          await openingStock(w.world, y.item, y.depot, '5', undefined, 'L-8');
          // Three things of lot L-7: one of them can go out with its number.
          assert.equal(await y.free(), 1);
          const birk = await y.lineOf('Birk');
          assert.match(await birk.asks.hold('2'), TAKEN);
          assert.equal(await birk.asks.hold('1'), 'succeeded');
          assert.equal(await y.free(), 0);
        },
      );

      await t.test(
        'one from its reservation and one that is free, on one slip',
        async () => {
          const y = await oneShop('-R');
          const birk = await y.lineOf('Birk');
          const order = await salesOrder(
            w.world,
            await customerOf(w, 'Buyer'),
            [{ item: y.item, quantity: '1', price: '25.00' }],
          );
          const held = await reserve(w.world, order, y.item, '1', y.depot);
          assert.equal(await birk.asks.hold('2'), 'succeeded');
          // No page of today makes such a slip, so its rows are written here.
          const slip = async (pieces: number) => {
            const db = await w.pool.connect();
            try {
              await db.query('BEGIN');
              const { rows } = await db.query<{ plan: Json; id: string }>(
                `SELECT north_star_internal.booked_stock_plan(tenant_id,environment_id,release_id) AS plan FROM platform.active_release_pointers`,
              );
              const plan = rows[0]!.plan as {
                reservation: Record<string, string>;
                facts: Record<string, Record<string, string>>;
              };
              const { kept, left, of } = plan.reservation;
              const [[fact, cols] = ['', {} as Record<string, string>]] =
                Object.entries(plan.facts);
              await db.query(
                `UPDATE north_star_module."${kept!}" SET "${left!}"=0 WHERE "${of!}"=$1`,
                [held],
              );
              const names = await db.query<{ names: string }>(
                `SELECT string_agg(quote_ident(column_name),',') AS names FROM information_schema.columns
                  WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER'`,
                [fact],
              );
              const made = await db.query(
                `INSERT INTO north_star_module."${fact}" (${names.rows[0]!.names}) SELECT ${names.rows[0]!.names} FROM
                   (SELECT (jsonb_populate_record(m,$3::jsonb)).* FROM north_star_module."${fact}" m
                     WHERE m."${cols.itemId!}"=$1 AND m."${cols.locationId!}"=$2 LIMIT 1) made`,
                [
                  y.item,
                  y.depot,
                  JSON.stringify({
                    record_id: randomUUID(),
                    [cols.quantityDelta!]: -pieces,
                    [cols.sourceId!]: randomUUID(),
                    [cols.sourceLine!]: randomUUID(),
                  }),
                ],
              );
              assert.equal(made.rowCount, 1);
              await db.query('SET CONSTRAINTS ALL IMMEDIATE');
              return 'succeeded';
            } catch (error) {
              return (error as Error).message;
            } finally {
              await db.query('ROLLBACK');
              db.release();
            }
          };
          assert.equal(await slip(1), 'succeeded');
          assert.equal(await slip(2), 'stock.askedByKind');
        },
      );

      await t.test('a sale beside the very first request', async () => {
        const y = await oneShop('-F');
        const birk = await y.lineOf('Birk');
        const said = await atOnce(w, y.kind, [
          () => birk.asks.hold('3'),
          () => y.slip('1'),
        ]);
        assert.deepEqual(
          said.map((one) => one === 'succeeded').sort(),
          [false, true],
          said.join('\n'),
        );
        // Whoever waits reads the result, or is told to try again: never both.
        assert.match(
          said.join(),
          /classCapacityTaken|without saying which|Try again/u,
        );
        assert.equal(await y.short(y.kind), null);
      });

      await t.test('two items of one kind sold at once', async () => {
        const [x, y] = [await oneShop('-X'), await oneShop('-Y')];
        const either = await w.create(KIND, { name: 'Either' });
        for (const [yard, pump] of [
          [x, x.pumps[0]!],
          [y, y.pumps[0]!],
        ] as const) {
          assert.equal(
            await yard.belongs('remove', yard.kind, pump),
            'succeeded',
          );
          assert.equal(await yard.belongs('add', either, pump), 'succeeded');
        }
        const birk = await x.lineOf('Birk');
        assert.equal(
          await birk.asks.hold('1', undefined, undefined, either),
          'succeeded',
        );
        const said = await atOnce(w, either, [
          () => x.slip('3'),
          () => y.slip('3'),
        ]);
        assert.deepEqual(
          said.map((one) => one === 'succeeded').sort(),
          [false, true],
          said.join('\n'),
        );
        assert.match(said.join(), /without saying which|Try again/u);
      });
    },
  ),
);
