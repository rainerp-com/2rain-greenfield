// postgres-suite: postgres-770 (estimate 200 s)
/**
 * TOTALS-FREE-1: saving a linked record is never refused for its number, on the
 * made-up types Harbour and Berthing. The 1,001st, the one after 10,000 and one
 * brought back are saved, 20 people at once; the total is right each time; a
 * rule that goes by it stays exact and waits for a berthing that is
 * being saved; a second company adds nothing to it and sees nothing of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { lockWaiters, outcome } from '../helpers/line-totals-suite.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import {
  BERTHING,
  COUNTED,
  HARBOUR,
  harbourDesign,
  LARGEST,
  MOST_ALLOWED,
  TONNES,
  TONNES_ALLOWED,
  TWICE,
  withHarbours,
} from '../helpers/totals-free-design.js';

const DESIGN = [...harbourDesign(), mayChange(BERTHING, ['harbour'])];
const REFUSED = /MODULE_VALIDATION_REFUSED/u;

test(
  'TOTALS-FREE-1: a linked record is saved however many there are',
  { timeout: 900_000 },
  (t) =>
    withHarbours('totals-free', DESIGN, async (w) => {
      const berth = (
        harbour: string,
        weight = '2',
        company: string = COMPANY,
      ) => w.made(BERTHING, { name: 'Boat', weight }, { harbour }, company);
      const figures = async (harbour: string, company: string = COMPANY) => {
        const { values } = (await w.get(HARBOUR, harbour, company))!;
        return [COUNTED, TONNES, TWICE, LARGEST].map((id) =>
          values[id] === null ? null : Number(values[id]),
        );
      };
      const allow = (harbour: string, patch: Record<string, string>) =>
        outcome(w.act(HARBOUR, 'update', harbour, { patch }));
      const harbour = await w.made(HARBOUR, { name: 'North' });
      const quay = await w.made(HARBOUR, { name: 'Quay' });
      const first = await berth(harbour);

      await t.test('the 1,001st is saved', async () => {
        await w.copied(BERTHING, first, 999);
        assert.deepEqual(await figures(harbour), [1_000, 2_000, 4_000, 2]);
        await berth(harbour, '3');
        assert.deepEqual(await figures(harbour), [1_001, 2_003, 4_006, 3]);
      });

      await t.test('one that is archived comes back', async () => {
        const { readBack } = await w.act(BERTHING, 'archive', first);
        assert.deepEqual(await figures(harbour), [1_000, 2_001, 4_002, 3]);
        const back = await outcome(
          w.act(BERTHING, 'restore', first, {}, readBack!.revision),
        );
        assert.match(back, /succeeded/u);
        assert.deepEqual(await figures(harbour), [1_001, 2_003, 4_006, 3]);
      });

      await t.test('20 people at once, past 10,000', async () => {
        await w.copied(BERTHING, first, 9_000);
        assert.equal((await figures(harbour))[0], 10_001);
        await Promise.all(Array.from({ length: 20 }, () => berth(harbour)));
        assert.deepEqual(await figures(harbour), [10_021, 20_043, 40_086, 3]);
      });

      await t.test('a rule that goes by the totals is exact', async () => {
        assert.match(
          await allow(harbour, { [MOST_ALLOWED]: '10020' }),
          REFUSED,
        );
        assert.match(
          await allow(harbour, { [TONNES_ALLOWED]: '20042.99' }),
          REFUSED,
        );
        assert.match(
          await allow(harbour, {
            [MOST_ALLOWED]: '10021',
            [TONNES_ALLOWED]: '20043',
          }),
          /succeeded/u,
        );
      });

      await t.test('the rule waits for one that is being saved', async () => {
        const { physicalTableName } = w.tableOf(HARBOUR);
        const { revision } = (await w.get(HARBOUR, harbour))!;
        const holder = await w.pool.connect();
        let saved: Promise<string>;
        let decided: Promise<string>;
        try {
          await holder.query('BEGIN');
          await holder.query(
            `SELECT 1 FROM north_star_module."${physicalTableName}" WHERE record_id = $1 FOR NO KEY UPDATE`,
            [harbour],
          );
          saved = berth(harbour);
          await lockWaiters(w.pool, 1);
          // It allows what is there now, and the one before it adds one more.
          decided = outcome(
            w.act(
              HARBOUR,
              'update',
              harbour,
              { patch: { [TONNES_ALLOWED]: '20043.01' } },
              revision,
            ),
          );
          await lockWaiters(w.pool, 2);
        } finally {
          await holder.query('ROLLBACK');
          holder.release();
        }
        await saved;
        assert.match(await decided, REFUSED);
        assert.equal((await figures(harbour))[1], 20_045);
      });

      await t.test('one moves to another record that has many', async () => {
        const there = await berth(quay, '5');
        await w.copied(BERTHING, there, 1_499);
        const mover = await berth(harbour, '7');
        assert.deepEqual(await figures(harbour), [10_023, 20_052, 40_104, 7]);
        const pages = linkLaterPages({
          run: (actor, body) =>
            w.world.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${actor}` } },
              body,
            ),
          gateway: w.world.runtime.linkChanges,
        });
        const moved = await pages.change(
          pages.ask(BERTHING, 'harbour', mover, quay),
        );
        assert.equal(moved.kind, 'changed', JSON.stringify(moved));
        assert.deepEqual(await figures(harbour), [10_022, 20_045, 40_090, 3]);
        assert.deepEqual(await figures(quay), [1_501, 7_507, 15_014, 7]);
      });

      await t.test('another company has its own, and gets none', async () => {
        const south = await w.made(HARBOUR, { name: 'South' }, {}, w.other);
        const one = await berth(south, '9', w.other);
        await w.copied(BERTHING, one, 1_000);
        await berth(south, '9', w.other);
        assert.deepEqual(
          await figures(south, w.other),
          [1_002, 9_018, 18_036, 9],
        );
        assert.match(
          await berth(harbour, '9', w.other).then(
            () => 'saved',
            (error: { code?: string }) => String(error.code),
          ),
          /MODULE_RELATION_TARGET_NOT_FOUND/u,
        );
        assert.deepEqual(await figures(harbour), [10_022, 20_045, 40_090, 3]);
        assert.equal(await w.get(HARBOUR, harbour, w.other), null);
      });
    }),
);
