// postgres-suite: postgres-771 (estimate 200 s)
/**
 * LINES-FOLLOW-1, code read P1, on PostgreSQL: a record type with no stage in
 * which its records always hold. “Open” holds, “Start” leads to the same stage
 * and holds nothing, and goods are taken in every stage. Its own hold says that
 * a record holds, and the hold follows its line as everywhere. By hand, for a
 * repair and for a sale:
 *
 * | 6 seals, a line of 6 that holds | here | held | free |
 * | the line goes to 4              |    6 |    4 |    2 |
 * | it is removed                   |    6 |    0 |    6 |
 * | 8 seals, 6 to 8                 |    8 |    8 |    0 |
 * | seal to gasket, 6 gaskets       |  6+6 |    6 |  6 seals |
 * | 5 of 6 out, to 3, 2 put back    |    3 |    0 |    3 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { lineStockBindings } from '../../packages/canonical-model/src/line-stock.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { TRADES, withFollowing } from '../helpers/lines-follow-designs.js';
import { linesFollowWorld } from '../helpers/lines-follow-world.js';
import { entity, JOB } from '../helpers/part-for-record-designs.js';

test(
  'LINES-FOLLOW-1: a hold follows its line where no stage always holds',
  { timeout: 900_000 },
  async (t) => {
    const authored = withFollowing({ itemLater: true, neverSure: true });
    for (const type of TRADES) {
      const { host } = lineStockBindings(authored).find(
        ({ binding }) => binding.host.entity === entity(type),
      )!.binding;
      assert.deepEqual(host.hold?.holdingStates ?? [], [], 'a stage holds');
      assert.equal(host.takeIn, undefined);
      assert.equal(host.orderedOn, undefined);
    }
    await withEphemeralPostgres(
      'lines-follow-ways',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          authored,
          'lines-follow-ways',
          connection,
          pool,
        );
        try {
          for (const type of TRADES) {
            const r = w.of(type);
            const sku = (name: string) =>
              w.item(`${name}-${type === JOB ? 'R' : 'S'}`);
            /** A line of 6 whose record holds, and what then lies there. */
            const six = async (name: string, on = '6') => {
              const item = await sku(name);
              await w.shelve(item, on);
              const a = await r.open(name, [[item, '6']]);
              assert.deepEqual(await w.shelf(item), {
                here: Number(on),
                held: 6,
                free: Number(on) - 6,
              });
              return { item, line: a.lines[0]!, record: a.recordId };
            };

            await t.test(
              `${type}: lowered, removed and raised, the hold follows`,
              async () => {
                const { item, line } = await six('SEAL');
                await r.need(line, '4');
                assert.deepEqual(
                  await w.shelf(item),
                  { here: 6, held: 4, free: 2 },
                  'a lowered line keeps what it no longer needs',
                );
                w.succeeded(await r.remove(line));
                assert.deepEqual(
                  await w.shelf(item),
                  { here: 6, held: 0, free: 6 },
                  'a removed line keeps its stock',
                );
                const more = await six('SEAL-8', '8');
                await r.need(more.line, '8');
                assert.deepEqual(
                  await w.shelf(more.item),
                  { here: 8, held: 8, free: 0 },
                  'a raised line does not hold what is free',
                );
              },
            );

            await t.test(
              `${type}: another item on the line is held, and the first is free`,
              async () => {
                const { item, line } = await six('SEAL-A');
                const gasket = await sku('GASKET');
                await w.shelve(gasket, '6');
                w.succeeded(await r.choose(line, gasket));
                assert.deepEqual(
                  [await w.shelf(item), await w.shelf(gasket)],
                  [
                    { here: 6, held: 0, free: 6 },
                    { here: 6, held: 6, free: 0 },
                  ],
                  'the hold stays with the item the line no longer names',
                );
              },
            );

            await t.test(
              `${type}: 5 out, lowered to 3 with 2 put back: they are free`,
              async () => {
                const { item, line, record } = await six('SEAL-B');
                await r.take(record, { [line]: '5' });
                assert.deepEqual(await w.shelf(item), {
                  here: 1,
                  held: 1,
                  free: 0,
                });
                const ask = (await r.ask(line, '3'))!;
                assert.equal(ask.back, '2');
                w.succeeded(await r.answer(line, '3', ask));
                assert.deepEqual(
                  await w.shelf(item),
                  { here: 3, held: 0, free: 3 },
                  'what came back stays held for a line that needs nothing',
                );
              },
            );

            await t.test(
              `${type}: started without a hold, a raised line holds nothing`,
              async () => {
                const item = await sku('SEAL-C');
                await w.shelve(item, '8');
                const a = await r.start('Started', [[item, '6']]);
                await w.move(type, a.recordId, 'plan');
                await w.move(type, a.recordId, 'start');
                await r.need(a.lines[0]!, '8');
                assert.deepEqual(await w.shelf(item), {
                  here: 8,
                  held: 0,
                  free: 8,
                });
              },
            );

            await t.test(
              `${type}: once the parts were let go, a line that is raised holds nothing either`,
              async () => {
                const { item, line, record } = await six('SEAL-D', '8');
                await w.move(type, record, 'let_the_parts_go');
                await w.move(type, record, 'start');
                await r.need(line, '8');
                assert.deepEqual(await w.shelf(item), {
                  here: 8,
                  held: 0,
                  free: 8,
                });
              },
            );
          }
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
