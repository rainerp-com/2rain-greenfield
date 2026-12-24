// postgres-suite: postgres-337 (estimate 180 s)
/**
 * DELIVER-UNIT-1 beside SERVICE-DUE-1: the check a return opens is what a unit
 * is due for, so each return waits for that unit's own key. Two lists that take
 * back the same two units in opposite order: one is done whole, the other is
 * told, and the database ends neither. One check each, counted.
 */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import pg from 'pg';

import {
  collectedUnitRelease,
  SWEEP,
} from '../helpers/collected-unit-fixture.js';
import { returningJob } from '../helpers/collected-unit-world.js';
import { stockedRental } from '../helpers/returned-unit-stocked.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';

const ROUNDS = 6;
let opened: ReturnType<typeof returnedUnitWorld> | undefined;
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});

test('two lists return the same two units in opposite order at once: one whole, no deadlock, one check each', async () => {
  const w = await (opened = returnedUnitWorld(
    'collected-unit-due',
    collectedUnitRelease(true),
  ));
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  const deadlocks = async () =>
    (
      await admin.query<{ n: string }>(
        'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
      )
    ).rows[0]!.n;
  try {
    const before = await deadlocks();
    for (let round = 0; round < ROUNDS; round += 1) {
      const a = await stockedRental(w, `A${String(round)}`);
      const b = await stockedRental(w, `B${String(round)}`);
      const lists = [
        await returningJob(w, SWEEP, { first: a.rental, second: b.rental }),
        await returningJob(w, SWEEP, { first: b.rental, second: a.rental }),
      ];
      await a.later(async () => {
        const read = [await lists[0]!.review(), await lists[1]!.review()];
        const settled = await Promise.allSettled(
          lists.map((list, at) => list.confirm(read[at]!)),
        );
        assert.equal(
          settled.filter(({ status }) => status === 'fulfilled').length,
          1,
          JSON.stringify(
            settled.map((one) => 'reason' in one && String(one.reason)),
          ),
        );
        const lost = settled.find((one) => one.status === 'rejected')!;
        assert.equal(
          (lost.reason as { code?: string }).code,
          'MODULE_LINKED_STEP_REFUSED',
          String(lost.reason),
        );
      });
      for (const hire of [a, b]) {
        assert.equal((await w.named(w.CHECK, hire.name)).length, 1);
        assert.deepEqual(await hire.stock(), { [hire.make.place]: 1 });
      }
    }
    // Statistics arrive a moment after the transaction.
    await admin.query('SELECT pg_stat_force_next_flush()');
    await new Promise((done) => setTimeout(done, 1_500));
    assert.equal(await deadlocks(), before, 'the database ended one of them');
  } finally {
    await admin.end();
  }
});
