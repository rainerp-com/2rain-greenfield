// postgres-suite: postgres-202 (estimate 159 s)
/**
 * OUTSIDE-1-A4 in a Task: nobody can agree to words there, so its review says
 * so before the steps that go first are done, of a record that is there and of
 * one the Task makes. Units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { NS } from '../agent/agent-world.js';
import {
  edgesRelease,
  edgesWorld,
  pageOf,
} from '../helpers/booking-edges-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const RULE = {
  kind: 'guardMove',
  entity: `${NS}:entity.${TYPES.unit}`,
  action: 'Send to repair',
  requires: {
    kind: 'wordsAgreed',
    title: 'House rules',
    text: 'The workshop is locked at six o’clock.',
  },
} as unknown as CustomizationPatch;

test('a Task says that words are agreed to elsewhere', async () => {
  const w = await edgesWorld('words-task', edgesRelease([RULE]));
  try {
    const make = await w.setting('W1');
    const unit = (await make.unit('Loader W1')).recordId;
    for (const task of ['repair_task', 'spare_task']) {
      const page = pageOf(w.world, TYPES.unit, unit);
      await page.post(task);
      const review = await page.post(task, { taskStage: 'prepare' });
      assert.match(
        review,
        /data-task-review-refusal><p>Send to repair asks a person to agree to “House rules” first\. That is done on the page of the record, by pressing Send to repair there\. Nobody can agree here, so here it is refused\. Nothing was changed\.</u,
        `${task}: ${review.slice(0, 1500)}`,
      );
      assert.doesNotMatch(review, /data-task-prepared/u);
    }
    assert.equal(await w.state(TYPES.unit, unit), 'available');
  } finally {
    await w.world.close();
  }
});
