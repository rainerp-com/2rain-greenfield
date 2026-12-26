// postgres-suite: postgres-685 (estimate 230 s)
/**
 * LINES-MOVE-1 on PostgreSQL, the code review of slice 1: what a move adds to a
 * hold is let go when it is taken back, and a record that does not hold yet
 * holds only what came with its line.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { STOCK_MOVE_STEPS } from '../helpers/lines-move-stock-steps.js';
import { stockMoves } from '../helpers/lines-move-stock-world.js';
import { JOB, PART } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { refused, workshop } from '../helpers/proof2-make-world.js';

test('a hold goes along and comes back as it was', (t) =>
  withMakeWorld('lines-move-holds', STOCK_MOVE_STEPS, async (company) => {
    const w = await workshop(company);
    await w.enableAll();
    const m = stockMoves(w);
    let hose = '';
    const stock = async (many: string) => {
      hose = await w.item('HOSE');
      await (await w.buy([[hose, many, '7.25']])).receive();
    };
    /** Two tasks with 4 and 2 hoses, open: 6 held. */
    const two = async (name: string) => {
      const { id } = await w.job(name, [], {}, {}, false);
      const tasks = [await m.task(id, 1, 'Fit'), await m.task(id, 2, 'Test')];
      const parts = [
        await m.part(id, 1, hose, '4', tasks[0]!),
        await m.part(id, 2, hose, '2', tasks[1]!),
      ];
      await w.move(JOB, id, 'open');
      return { id, tasks, parts };
    };
    await t.test(
      'from a quote and back: 0 held and 3 free, 3 and 0, 0 and 3',
      async () => {
        await stock('3');
        /** Free for whoever comes next: held by a work order of its own. */
        const free = async (name: string, all: string) => {
          const next = await w.job(name, [], {}, {}, false);
          const task = await m.task(next.id, 1, 'Next');
          await m.part(next.id, 1, hose, all, task);
          const said = await refused(w.move(JOB, next.id, 'open'));
          const has = await m.heldSum(next.id);
          if (said === 'done') await w.move(JOB, next.id, 'close');
          return said === 'done' ? has : 0;
        };
        const order = await w.job('F-1', []);
        const quote = await w.job('F-2', [], {}, {}, false);
        const task = await m.task(quote.id, 1, 'Fit');
        await m.part(quote.id, 1, hose, '4', task);
        assert.equal(await m.heldSum(quote.id), 0);
        assert.equal(await free('F-3', '3'), 3);
        assert.equal(
          await m.move(quote.id, { lines: [task], into: order.id }),
          'Moved: 1 line to F-1.',
        );
        assert.equal(await m.heldSum(order.id), 3);
        assert.equal(await free('F-4', '1'), 0);
        const back = { lines: [], into: 'back' };
        const shown = await m.review(quote.id, back);
        assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
        assert.match(
          shown.rows[0]![1]!,
          /back to F-2, and 3 held for Parts 1 Part 1 since the move is let go/u,
        );
        assert.equal(await m.move(quote.id, back), 'Moved: 1 line from F-1.');
        assert.equal(await m.heldSum(order.id), 0);
        assert.equal(
          await m.heldSum(quote.id),
          0,
          'a quote went on holding what the move had held',
        );
        assert.equal(await free('F-5', '3'), 3);
        await w.move(JOB, order.id, 'close');
      },
    );
    await t.test(
      '4 held go into a new draft: 4 held, not 10, and it can be edited',
      async () => {
        await stock('20');
        const one = await two('V-1');
        assert.equal(
          await m.move(one.id, {
            lines: [one.tasks[0]!],
            into: 'new',
            name: 'V-2',
          }),
          'Moved: 1 line to V-2.',
        );
        const draft = (await m.named('V-2'))!;
        assert.equal(await m.heldSum(one.id), 2);
        assert.equal(await m.heldSum(draft), 4);
        const more = await m.task(draft, 2, 'More');
        await m.part(draft, 2, hose, '6', more);
        assert.equal(
          await m.heldSum(draft),
          4,
          'a draft began to hold for every line that is saved in it',
        );
        await w.edit(PART, one.parts[0]!, { needed: '3' });
        assert.equal(await m.heldSum(draft), 3);
        // Opened, it holds for all of its lines: 3 and 6.
        await w.move(JOB, draft, 'open');
        assert.equal(await m.heldSum(draft), 9);
        // Back where an action placed it, a hold is that action's again.
        const again = await two('V-3');
        await m.move(again.id, {
          lines: [again.tasks[0]!],
          into: 'new',
          name: 'V-4',
        });
        await m.move(again.id, { lines: [], into: 'back' });
        assert.equal(await m.heldSum(again.id), 6);
        assert.match(
          await refused(w.edit(PART, again.parts[0]!, { needed: '3' })),
          /Release the hold before changing the lines/u,
        );
        for (const id of [one.id, draft, again.id])
          await w.move(JOB, id, 'close');
      },
    );
  }));
