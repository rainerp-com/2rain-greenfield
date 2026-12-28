// postgres-suite: postgres-783 (estimate 420 s)
/**
 * BATCH-279: STAGE-BILLS-1 with LINES-MOVE-1. 150.00 is agreed for 214.00 of
 * work. No line leaves that job, for it would be billed beside the total on the
 * other one; the total itself stays; and no line comes in, for it would never
 * be billed; the same for goodwill of 0.00. A clock that runs under that total
 * bills nothing. And two people at one moment, whoever is first: an action that
 * closes a job against a move of its lines, and against its undo.
 * Jobs of a repair shop are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { movingButton, movingDraft } from '../helpers/batch-279-lines.js';
import { linesMover } from '../helpers/lines-mover.js';
import { JOB } from '../helpers/proof-jobs.js';
import { entity, relation } from '../helpers/proof-names.js';
import { workshop } from '../helpers/proof2-repair-shop.js';
import { COST } from '../helpers/proof2-repair-stock-steps.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import { billing } from '../helpers/stage-bills-shop.js';
import { SHOP } from '../helpers/stage-bills-steps.js';
import { composeSteps, type Step } from '../helpers/three-in-one-setup.js';

const STEPS: readonly Step[] = [
  ...SHOP,
  {
    name: 'Other costs go to another job',
    draft: (authored) =>
      movingDraft(
        authored,
        entity(JOB),
        relation(`${COST}_parent`),
      ) as CustomizationPatch,
  },
];
const STANDS = /the agreed price “All of the job” stands for all of it/u;

test(
  'BATCH-279: no line leaves or joins work that has an agreed total',
  { timeout: 900_000 },
  (t) =>
    withRepairWorld('batch-279-stage-totals', STEPS, async (world) => {
      const w = await workshop(world);
      const b = billing(w);
      const { move, review, confirm } = linesMover(
        w.app.runtime,
        movingButton(composeSteps(STEPS).authored, JOB),
        (id) => world.revision(JOB, id),
      );

      for (const [name, total, bills] of [
        ['Agreed', '150', [['150.00'], ['80.00']]],
        ['Goodwill', '0', [['80.00']]],
      ] as const)
        await t.test(`${total}.00 agreed for 214.00 of work`, async () => {
          const agreed = await b.pump(name);
          const travel = await b.cost(agreed, 'Travel', '32');
          const all = await b.cost(
            agreed,
            'All of the job',
            total,
            'agreed_total',
          );
          const { id: other } = await w.job(`Other ${name}`, []);
          const lift = await b.cost(other, 'Lift', '80');
          // Nothing is offered on the page of the agreed job ...
          const shown = await review(agreed);
          assert.equal(shown?.kind, 'refused');
          assert.match(JSON.stringify(shown), STANDS);
          // ... and a choice that is sent all the same moves nothing.
          for (const line of [travel, all])
            assert.match(
              await move(agreed, { lines: [line], into: other }),
              STANDS,
            );
          assert.match(
            await move(other, { lines: [lift], into: agreed }),
            STANDS,
          );
          await b.complete(agreed);
          await b.complete(other);
          assert.deepEqual(await b.amounts(), bills);
        });

      await t.test(
        'a clock that runs under a total bills nothing',
        async () => {
          const id = await b.pump('Running');
          await b.cost(id, 'All of the job', '150', 'agreed_total');
          const entry = await w.clockIn(id);
          const said = await b.complete(id);
          assert.match(
            said,
            /One clock is still running; that total stands for its time as well\./u,
          );
          await w.clockOut(id, entry, 30);
          await b.reopen(id);
          await b.complete(id);
          assert.deepEqual(await b.amounts(), [['150.00']], said);
        },
      );

      /** Done, or what was said; PostgreSQL never ends one of them. */
      const outcome = async (run: Promise<unknown>) => {
        const said: string[] = [];
        try {
          said.push(JSON.stringify(await run));
        } catch (error) {
          for (let one = error; one; one = (one as Error).cause)
            said.push(
              `${String((one as { code?: string }).code)} ${String(one)}`,
            );
        }
        assert.doesNotMatch(said.join('\n'), /40P01|deadlock/iu);
      };
      const together = async (
        round: number,
        runs: readonly (() => Promise<unknown>)[],
      ) => {
        const [first, second] = round % 2 ? [...runs].reverse() : runs;
        const one = outcome(first!());
        await new Promise((resolve) => setTimeout(resolve, round * 10));
        await Promise.all([one, outcome(second!())]);
      };
      const finished = async (...ids: readonly string[]) => {
        for (const id of ids)
          if (
            JSON.stringify((await w.world.read(JOB, id)).values).includes(
              `state.${JOB}_open`,
            )
          )
            await b.complete(id);
        return (await b.amounts())
          .flat()
          .reduce((sum, amount) => sum + Number(amount), 0)
          .toFixed(2);
      };
      await t.test('closed while its line leaves: billed once', async () => {
        for (let round = 0; round < 8; round += 1) {
          const from = await b.pump(`Leaves ${String(round)}`);
          const travel = await b.cost(from, 'Travel', '32');
          await b.cost(from, 'Lift', '80');
          const { id: into } = await w.job(`Comes ${String(round)}`, []);
          const choice = { lines: [travel], into };
          const shown = await review(from, choice);
          assert.equal(shown?.kind, 'preview');
          const at = await world.revision(JOB, from);
          const read =
            shown.kind === 'preview' ? String(shown.carries?.read) : '';
          const reviewed = await b.review(JOB, from, 'complete');
          await together(round, [
            () => b.confirm(JOB, 'complete', reviewed),
            () => confirm(from, choice, read, { at }),
          ]);
          // 54.00 + 128.00 + 80.00 + 32.00, on whichever job the 32.00 is.
          assert.equal(await finished(from, into), '294.00');
        }
      });
      await t.test('closed again while it is undone: billed once', async () => {
        for (let round = 0; round < 8; round += 1) {
          const id = await b.pump(`Undone ${String(round)}`);
          await b.complete(id);
          const reviewed = await b.review(JOB, id, 'undo_complete');
          assert.ok(reviewed.grant, b.words(reviewed));
          await together(round, [
            () => b.confirm(JOB, 'undo_complete', reviewed),
            async () => {
              const again = await b.review(JOB, id, 'complete');
              return again.grant
                ? b.confirm(JOB, 'complete', again)
                : b.words(again);
            },
          ]);
          assert.equal(await finished(id), '182.00');
        }
      });
    }),
);
