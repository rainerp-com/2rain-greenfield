// postgres-suite: postgres-9003 (estimate 300 s)
/**
 * NUMBERS-MANY-1: the most one press takes. 200 pieces of 1,000.01 in one
 * press, each cent accounted for; 201 are refused in words. The press and the
 * undo of all of them stay under a time a person waits for.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { finishWorld, IDS } from '../helpers/finish-world.js';
import { numbersManySteps, pieces } from '../helpers/numbers-many-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const many = (count: number) =>
  pieces(
    ...Array.from(
      { length: count },
      (_, at) => `M-${String(at + 1).padStart(3, '0')}`,
    ),
  );

test(
  'NUMBERS-MANY-1: two hundred in one press',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'numbers-many-most',
      async ({ connection, pool }) => {
        const w = await numbersManySteps(
          await finishWorld('numbers-many-most', connection, pool),
          pool,
        );
        const timed = async (what: string, run: () => Promise<unknown>) => {
          const from = performance.now();
          await run();
          const seconds = (performance.now() - from) / 1000;
          t.diagnostic(`${what}: ${seconds.toFixed(1)} s`);
          assert.ok(seconds < 45, `${what} took ${seconds.toFixed(1)} s`);
        };
        try {
          const cent = await w.item('CENT');
          const tag = await w.followed('TAG', 'unit');
          await w.shelf([[cent, '1', '1000.01']]);
          const job = await w.making('Job 1', tag, '201', [[cent, '1']]);
          await w.take(job.recordId);
          const over = await w.several(job.recordId, tag, many(201));
          await assert.rejects(
            w.putIn(over),
            /Put at most 200 lines into stock at once/u,
          );
          assert.deepEqual(await w.held(tag), ['0', '0.00']);
          const most = await w.several(job.recordId, tag, many(200), '200');
          await timed('review', () => w.review(IDS.finish, most));
          await timed('put into stock', () => w.putIn(most));
          assert.deepEqual(await w.held(tag), ['200', '1000.01']);
          const costs = Object.values(await w.costs(most)).map(Number);
          assert.deepEqual([costs[0], costs[1], costs.at(-1)], [501, 500, 500]);
          assert.equal(
            costs.reduce((sum, minor) => sum + minor, 0),
            100_001,
          );
          const undo = await w.pressUndo(most);
          await timed('take out again', () => w.takeOut(undo));
          assert.deepEqual(await w.held(tag), ['0', '0.00']);
          assert.deepEqual(await w.reconciled(), [
            { difference: '0', first: null },
          ]);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
