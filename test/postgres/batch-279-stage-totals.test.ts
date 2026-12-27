// postgres-suite: postgres-783 (estimate 200 s)
/**
 * BATCH-279: STAGE-BILLS-1 with LINES-MOVE-1. 150.00 is agreed for 214.00 of
 * work. No line leaves that job, for it would be billed beside the total on the
 * other one; the total itself stays; and no line comes in, for it would never
 * be billed. Jobs of a repair shop are a test case only (rule 17).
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
  () =>
    withRepairWorld('batch-279-stage-totals', STEPS, async (world) => {
      const w = await workshop(world);
      const b = billing(w);
      const { move, review } = linesMover(
        w.app.runtime,
        movingButton(composeSteps(STEPS).authored, JOB),
        (id) => world.revision(JOB, id),
      );
      const agreed = await b.pump('Agreed');
      const travel = (await b.cost(agreed, 'Travel', '32')) as unknown;
      const total = await b.cost(
        agreed,
        'All of the job',
        '150',
        'agreed_total',
      );
      const id = (made: unknown) =>
        typeof made === 'string'
          ? made
          : (made as { recordId: string }).recordId;
      const { id: other } = await w.job('Other', []);
      const lift = await b.cost(other, 'Lift', '80');

      // Nothing is offered on the page of the agreed job ...
      const shown = await review(agreed);
      assert.equal(shown?.kind, 'refused');
      assert.match(JSON.stringify(shown), STANDS);
      // ... and a choice that is sent all the same moves nothing.
      for (const line of [travel, total])
        assert.match(
          await move(agreed, { lines: [id(line)], into: other }),
          STANDS,
        );
      assert.match(
        await move(other, { lines: [id(lift)], into: agreed }),
        STANDS,
      );
      await b.complete(agreed);
      await b.complete(other);
      assert.deepEqual(await b.amounts(), [['150.00'], ['80.00']]);
    }),
);
