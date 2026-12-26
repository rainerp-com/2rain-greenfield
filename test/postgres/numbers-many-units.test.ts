// postgres-suite: postgres-9002 (estimate 240 s)
/**
 * NUMBERS-MANY-1 beside MADE-UNIT-1: several pieces finished in one press are
 * a record each, with their own numbers; the undo takes those of the pieces it
 * takes out, and no other.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { IDS } from '../helpers/finish-world.js';
import { REPAIR, unitsWorld } from '../helpers/made-unit-world.js';
import { numbersManySteps, pieces } from '../helpers/numbers-many-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'NUMBERS-MANY-1: a record for each of several pieces',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'numbers-many-units',
      async ({ connection, pool }) => {
        const w = await numbersManySteps(
          await unitsWorld('numbers-many-units', connection, pool),
          pool,
        );
        try {
          const cart = await w.byUnit('CART');
          const job = await w.job('Order 1', cart, '4');
          let three = '';

          await t.test('three pieces are three records, once', async () => {
            three = await w.several(job, cart, pieces('C-1', 'C-2', 'C-3'));
            assert.match(
              (await w.review(IDS.finish, three)).summary,
              /makes 3 Equipment records, one of each piece, with its number\./u,
            );
            await w.putIn(three);
            assert.deepEqual(await w.names(), ['C-1', 'C-2', 'C-3']);
            assert.deepEqual(await w.held(cart), ['3', '240.00']);
            await assert.rejects(w.putIn(three));
            assert.deepEqual(await w.names(), ['C-1', 'C-2', 'C-3']);
          });

          await t.test('one is taken out, and its record with it', async () => {
            const undo = await w.backOut(three, [[1, '1']]);
            const { summary } = await w.review(IDS.undoFinish, undo);
            assert.match(summary, /Equipment “C-2” was made of this piece/u);
            assert.doesNotMatch(summary, /C-1|C-3/u);
            await w.takeOut(undo);
            assert.deepEqual(await w.names(), ['C-1', 'C-3']);
            assert.deepEqual(await w.held(cart), ['2', '160.00']);
          });

          await t.test('a repair of one holds the whole press', async () => {
            const { id } = (await w.units()).find((u) => u.name === 'C-3')!;
            const { recordId: repair } = await w.world.create(
              REPAIR,
              { name: 'R-1' },
              { unit: id },
            );
            const both = await w.backOut(three, [
              [0, '1'],
              [2, '1'],
            ]);
            await assert.rejects(
              w.takeOut(both),
              /Equipment “C-3” was made of this piece, and Repair “R-1” still names it/u,
            );
            assert.deepEqual(await w.names(), ['C-1', 'C-3']);
            assert.deepEqual(await w.held(cart), ['2', '160.00']);
            await w.archive(REPAIR, repair);
            await w.takeOut(both);
            assert.deepEqual(await w.names(), []);
            assert.deepEqual(await w.held(cart), ['0', '0.00']);
          });

          await t.test(
            'two finish the same numbers at one moment',
            async () => {
              const [one, other] = [
                await w.several(job, cart, pieces('D-1', 'D-2')),
                await w.several(job, cart, pieces('D-2', 'D-3')),
              ];
              const ended = await Promise.allSettled([
                w.putIn(one),
                w.putIn(other),
              ]);
              assert.equal(
                ended.filter(({ status }) => status === 'fulfilled').length,
                1,
                JSON.stringify(
                  ended.map((e) => String((e as { reason?: unknown }).reason)),
                ),
              );
              // All of one press, nothing of the other.
              assert.ok(
                ['D-1 D-2', 'D-2 D-3'].includes((await w.names()).join(' ')),
              );
              assert.deepEqual(await w.held(cart), ['2', '160.00']);
              assert.deepEqual(await w.reconciled(), [
                { difference: '0', first: null },
              ]);
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
