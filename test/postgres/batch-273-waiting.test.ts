// postgres-suite: postgres-507 (estimate 260 s)
/**
 * BATCH-273, joined tests on PostgreSQL: lines that follow their stock when
 * they are saved (TAKEN-LINE-1) where lines wait for stock (WAITING-STOCK-1).
 *
 * A saved line first keeps what it still needs itself; only the rest goes to
 * the line that waits longest, once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { waitingAndSaved } from '../helpers/batch-273-waiting-design.js';
import { JOB } from '../helpers/part-for-record-designs.js';
import { savedSteps } from '../helpers/batch-273-steps.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

const LINES = `${JOB}_lines`;

test(
  'BATCH-273: a saved line and the lines that wait',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'batch-273-waiting',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          waitingAndSaved('edits'),
          'batch-273-waiting',
          connection,
          pool,
        );
        const { bring } = waitingSteps(w);
        const { add, job, change, held } = savedSteps(w);
        try {
          await t.test(
            '5 to 3 passes 2 on, once, to the line that waits longest',
            async () => {
              for (const [sku, paused] of [
                ['HOSE', true],
                ['PIPE', false],
              ] as const) {
                const item = await w.item(sku);
                await bring(item, '5');
                // In an open job only a line that was added later is free to
                // change: what the opening held waits for its release.
                const j = await job(`Lowers ${sku}`, [], 'open');
                const line = await add(j.recordId, 1, [item, '5']);
                if (paused) await w.move(JOB, j.recordId, 'pause');
                const elder = await job(`Elder ${sku}`, [[item, '3']]);
                const younger = await job(`Younger ${sku}`, [[item, '3']]);
                const now = () => held(line, ...elder.lines, ...younger.lines);
                assert.deepEqual(await now(), [5, 0, 0]);
                await change(LINES, line, { fixed: '3' });
                assert.deepEqual(
                  await now(),
                  [3, 2, 0],
                  'a lowered line did not pass on what it gave up, once',
                );
                // Saved again, or raised: it takes nothing back.
                await change(LINES, line, { description: 'Longer' });
                await change(LINES, line, { fixed: '5' });
                assert.deepEqual(await now(), [3, 2, 0]);
              }
            },
          );

          await t.test(
            'one number of a job lowers line 1 and raises line 2 of the same item: the job keeps the 2, whichever line is written first',
            async () => {
              for (const [sku, first, second] of [
                ['NAIL', '0', 'f'],
                ['RIVET', 'f', '0'],
              ] as const) {
                const item = await w.item(sku);
                const waits = await job(`Waits for ${sku}`, [[item, '2']]);
                const { recordId } = await job(`Calculated ${sku}`, [], 'open');
                // Lines are written in the order of their IDs. 6 less 1 for
                // each set, and 1 more for each set.
                const lines = [
                  await add(recordId, 1, [item, '6', '-1'], first),
                  await add(recordId, 2, [item, '1', '1'], second),
                ];
                await bring(item, '9');
                const now = () => held(...lines, ...waits.lines);
                assert.deepEqual(await now(), [5, 2, 2]);
                await change(JOB, recordId, { sets: '3' });
                assert.deepEqual(
                  await now(),
                  [3, 4, 2],
                  'what line 1 gave up did not serve line 2 of the same job',
                );
                // Another job waits for 1. With 2 sets line 2 gives up 1, and
                // line 1 needs 1 more: written second, it still comes first.
                const next = await job(`Next ${sku}`, [[item, '1']]);
                await change(JOB, recordId, { sets: '2' });
                assert.deepEqual(
                  await held(...lines, ...waits.lines, ...next.lines),
                  [4, 3, 2, 0],
                  'a job lost to another what its own line still needed',
                );
              }
            },
          );

          await t.test(
            'two jobs lower a line at one moment and each passes on to the other: both are saved',
            async () => {
              const [cap, nut] = [await w.item('CAP'), await w.item('NUT')];
              await bring(cap, '4');
              await bring(nut, '4');
              const one = await job('One', [], 'open');
              const two = await job('Two', [], 'open');
              const lines = [
                await add(one.recordId, 1, [cap, '4']),
                await add(two.recordId, 1, [nut, '4']),
                await add(one.recordId, 2, [nut, '2']),
                await add(two.recordId, 2, [cap, '2']),
              ];
              assert.deepEqual(await held(...lines), [4, 4, 0, 0]);
              await Promise.all([
                change(LINES, lines[0]!, { fixed: '2' }),
                change(LINES, lines[1]!, { fixed: '2' }),
              ]);
              assert.deepEqual(
                await held(...lines),
                [2, 2, 2, 2],
                'one of two lines lowered at one moment did not pass on',
              );
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
