// postgres-suite: postgres-873 (estimate 200 s)
/**
 * STANDING-YES-1, slice 4, on PostgreSQL: what a job cost so far is put on its account,
 * and taken back, by a company's own program under a standing yes; stock and books agree.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { COSTS, costedBooks } from '../helpers/standing-yes-costs-world.js';
import type { YesTerms } from '../helpers/standing-yes-world.js';
import { J } from '../helpers/workflow-prepared-world.js';

/** “Up to 50.00 each, and 150.00 and 5 a day.” */
const TERMS: YesTerms = {
  most_count: 5,
  measure: 'total',
  currency: 'CAD',
  most_one: 5_000,
  most_day: 15_000,
};

test(
  'the cost of a job is put aside and taken back by itself, and what is left out is a person’s to read',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'standing-yes-books-cost',
      async ({ connection, pool }) => {
        const { job, w, y } = await costedBooks(connection, pool);
        const done = async (what: 'wait' | 'back', record: string) => {
          const at = await y.nudge(what, record);
          await y.pass();
          assert.deepEqual(y.faults, []);
          return y.ask(at);
        };
        try {
          await y.signed(COSTS.wait, TERMS);
          await y.signed(COSTS.back, TERMS);
          // One hour at 38.00 waits as an asset, and goes back whole.
          const carts = await job('Carts', 60);
          const put = await done('wait', carts);
          assert.equal(put?.state, 'done', J(put));
          assert.equal(put.figure, '3800');
          assert.deepEqual(await w.books('1410', '6100'), ['38.00', '-38.00']);
          const back = await done('back', carts);
          assert.equal(back?.state, 'done', J(back));
          assert.equal(back.figure, '3800');
          assert.deepEqual(await w.books('1410', '6100'), ['0.00', '0.00']);
          // Two hours are above the most for one.
          const more = await done('wait', await job('More', 120));
          assert.equal(
            more?.why,
            'CAD 76.00 is above 50.00, the most for one.',
          );
          assert.deepEqual(await w.books('1410'), ['0.00']);
          // Hours at another currency are left out of the figure: that somebody reads.
          await w.rate('50', { work: 'helping', currency: 'USD' });
          const mixed = await job('Mixed', 30);
          await w.clocked(mixed, 30, { work: 'helping' });
          const read = await done('wait', mixed);
          assert.equal(
            read?.why,
            'There is a warning that somebody has to read first.',
          );
          assert.deepEqual(await w.books('1410'), ['0.00']);
          await w.nothingApart();
        } finally {
          await y.close();
        }
      },
      { ...LINEAGE_INSTALL_VOLUME },
    );
  },
);
