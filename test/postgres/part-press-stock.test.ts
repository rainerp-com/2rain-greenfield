// postgres-suite: postgres-902 (estimate 180 s)
/**
 * PARTS-2 PRESS with goods: an act whose function in the database takes a lock of
 * its own and shares nothing (`stock_hold_set`). After the ending nothing new is
 * held, also not by whoever was already waiting, and what is held is let go.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { lendingPart } from '../helpers/part-press-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  HOLDS_LIST,
  holdWorld,
  tickHolds,
} from '../helpers/stock-hold-world.js';

test('an act with a lock of its own is asked, and shares the row, before it counts', () =>
  withEphemeralPostgres(
    'part-press-stock',
    async ({ connection, pool }) => {
      const w = await holdWorld('part-press-stock', connection, pool);
      try {
        await tickHolds(
          pool,
          w.scope,
          await w.principalOf('manager'),
          COMPANY,
          'hold',
          'release',
        );
        await w.openHolds();
        const resin = await w.followed('RESIN', 'batch');
        await w.bought([
          { item: resin, quantity: '9', cost: '1', number: 'ONE' },
          { item: resin, quantity: '9', cost: '1', number: 'TWO' },
          { item: resin, quantity: '9', cost: '1', number: 'THREE' },
        ]);
        const holding = (number: string) =>
          w.pressing(w.onRecord('item', resin), {
            company: COMPANY,
            item: resin,
            number,
            reason: 'Cracked seals',
          });
        const held = async () =>
          (
            await pool.query<{ lot: string }>(
              `SELECT h.lot FROM platform.stock_holds h WHERE NOT EXISTS
                 (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id) ORDER BY 1`,
            )
          ).rows.map(({ lot }) => lot);
        const said = async (yes: () => Promise<unknown>) =>
          JSON.stringify(await yes());

        const parts = await lendingPart(
          pool,
          { tenantId: w.scope[0]!, environmentId: w.scope[1]! },
          { acts: ['holdStock', 'releaseStock'], finishes: ['releaseStock'] },
        );
        // Away: no button, and a press sent all the same holds nothing.
        const { seen } = await holding('ONE');
        assert.equal(seen?.kind, 'refused', JSON.stringify(seen));
        await parts.row(COMPANY, 'begun');
        assert.match(await said((await holding('ONE')).yes), /"kind":"done"/u);
        assert.deepEqual(await held(), ['ONE']);

        // It was read before the ending, and the yes comes after.
        const late = await holding('TWO');
        const wait = await holding('THREE');
        // And a yes that is given while the ending is being written: it waits.
        let waiting: Promise<string> | undefined;
        let answered = false;
        await parts.alone(async (client) => {
          await parts.add(client, { company: COMPANY, becomes: 'ending' });
          waiting = said(wait.yes);
          void waiting.then(() => (answered = true));
          await new Promise((resolve) => setTimeout(resolve, 700));
        });
        const told = await waiting!;
        assert.doesNotMatch(
          told,
          /"kind":"done"/u,
          `it held, ${answered ? 'before' : 'after'} the ending`,
        );
        assert.doesNotMatch(await said(late.yes), /"kind":"done"/u);
        assert.deepEqual(await held(), ['ONE'], 'nothing new is held');

        // What is held is let go by its own button.
        const { rows } = await w.list(HOLDS_LIST, 'Held now');
        const go = await w.pressing(w.onRow('releaseStock', rows[0]!.rowId), {
          which: 'this',
          reason: 'Seals are fine',
        });
        assert.match(await said(go.yes), /"kind":"done"/u);
        assert.deepEqual(await held(), []);
        await parts.row(COMPANY, 'begun');
        assert.match(await said((await holding('TWO')).yes), /"kind":"done"/u);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ));
