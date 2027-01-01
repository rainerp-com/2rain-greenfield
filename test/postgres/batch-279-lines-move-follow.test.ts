// postgres-suite: postgres-680 (estimate 220 s)
/**
 * BATCH-279: LINES-MOVE-1 with LINES-FOLLOW-1, for a repair and for a sale. No
 * stage of these records always holds: “Open” holds, and the record's own hold
 * says so. A held line of 6 goes to another record with its hold. The record it
 * left goes on holding, so a line of 2 added there later is held; what held
 * nothing before the line came does not begin to. (A role held to the
 * lines it made moves none of a colleague's: `lines-follow-own`.)
 *
 * Trades are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { moverOf, moving } from '../helpers/batch-279-lines.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { TRADES, withFollowing } from '../helpers/lines-follow-designs.js';
import { linesFollowWorld } from '../helpers/lines-follow-world.js';
import { JOB } from '../helpers/part-for-record-designs.js';

test(
  'BATCH-279: a held line leaves, and its record goes on holding',
  { timeout: 900_000 },
  async (t) => {
    const authored = TRADES.reduce(
      moving,
      withFollowing({ itemLater: true, neverSure: true }),
    );
    await withEphemeralPostgres(
      'batch-279-lines-move-follow',
      async ({ connection, pool }) => {
        const w = await linesFollowWorld(
          authored,
          'batch-279-move-follow',
          connection,
          pool,
        );
        try {
          for (const type of TRADES) {
            const r = w.of(type);
            const { move } = moverOf(w, authored, type);
            const sku = (name: string) =>
              w.item(`${name}-${type === JOB ? 'R' : 'S'}`);
            await t.test(
              `${type}: the line of 6 goes with its hold; 2 more on the old record are held`,
              async () => {
                const item = await sku('SEAL');
                await w.shelve(item, '8');
                const from = await r.open('From', [[item, '6']]);
                const other = await sku('RING');
                await w.shelve(other, '1');
                const to = await r.open('To', [[other, '1']]);
                assert.deepEqual(await w.shelf(item), {
                  here: 8,
                  held: 6,
                  free: 2,
                });
                assert.equal(
                  await move(from.recordId, {
                    lines: [from.lines[0]!],
                    into: to.recordId,
                  }),
                  'Moved: 1 line to To.',
                );
                assert.deepEqual(
                  await w.shelf(item),
                  { here: 8, held: 6, free: 2 },
                  'the move held or freed something',
                );
                const added = await r.add(from.recordId, item, '2', '1');
                assert.deepEqual(
                  await w.shelf(item),
                  { here: 8, held: 8, free: 0 },
                  'the record that was left forgot that it holds',
                );
                w.succeeded(await r.remove(added));
                assert.deepEqual(await w.shelf(item), {
                  here: 8,
                  held: 6,
                  free: 2,
                });
                // The moved line follows on its new record: 6 to 4.
                await r.need(from.lines[0]!, '4');
                assert.deepEqual(await w.shelf(item), {
                  here: 8,
                  held: 4,
                  free: 4,
                });
              },
            );
            await t.test(
              `${type}: into a record that holds nothing, the hold comes along and nothing else begins to hold`,
              async () => {
                const item = await sku('HOSE');
                await w.shelve(item, '9');
                const from = await r.open('Held', [[item, '6']]);
                const to = await r.start('Not held', [[item, '1']]);
                await w.move(type, to.recordId, 'plan');
                await w.move(type, to.recordId, 'start');
                assert.equal(
                  await move(from.recordId, {
                    lines: [from.lines[0]!],
                    into: to.recordId,
                  }),
                  'Moved: 1 line to Not held.',
                );
                await r.add(to.recordId, item, '2', '7');
                assert.deepEqual(
                  await w.shelf(item),
                  { here: 9, held: 6, free: 3 },
                  'the new record began to hold for other lines',
                );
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
