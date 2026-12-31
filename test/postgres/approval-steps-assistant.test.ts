// postgres-suite: postgres-853 (estimate 120 s)
/**
 * APPROVAL-STEPS-1, "done when" through the assistant: it is asked in words,
 * answers with the block's own member, and what it drafted is read, approved
 * and live as any change; then the steps work on a record. By hand:
 * owner-clicks-approval-steps.test.ts. A scripted model: no key, no spend.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DRAFT_CUSTOMIZATION_TOOL } from '../../packages/customization/src/index.js';
import { inOrder, KILN, THREE } from '../helpers/approval-steps-design.js';
import { REQUIRED, withKilns } from '../helpers/approval-steps-world.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';

test(
  'the assistant drafts the steps of an approval, and the record then asks them',
  { timeout: 600_000 },
  async () => {
    await withKilns(
      'approval-steps-assistant',
      async (w) => {
        const drafted = await w.service.draftFromRequest(
          'A kiln order for a grower abroad needs the shop, above 10,000 also the books, and then always me.',
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        assert.match(drafted.renderedDiff, /10,?000/u);
        // A draft of the assistant changes nothing until a person approves it.
        const abroad = await w.grower('abroad');
        await w.service.approve(drafted.patchId);
        const live = await w.service.activate(drafted.patchId);
        assert.equal(live.status, 'activated', JSON.stringify(live));

        const order = await w.order(abroad, ['9000']);
        assert.equal(await w.press(order), REQUIRED);
        assert.equal(
          await w.decide(w.people.sam, await w.ask(order)),
          'nextStep',
        );
        // The books are left out below 10,000.
        const [last] = await w.waiting(order);
        assert.deepEqual([last?.step, last?.role], [3, '@owner']);
        // A line lifts it above: asked again from the start, the books too.
        await w.line(order, '1000.01', '2');
        assert.equal(
          await w.decide(w.people.sue, await w.ask(order)),
          'nextStep',
        );
        const [books] = await w.waiting(order);
        assert.equal(books?.role, 'books');
        assert.equal(await w.decide(w.people.ben, books!.id), 'nextStep');
        const [owner] = await w.waiting(order);
        assert.equal(await w.decide(w.people.owner, owner!.id), 'decided');
        assert.equal(await w.press(order), 'succeeded');

        // Taken off while a record waits: the action asks nobody, and what
        // waited is in nobody's list.
        const waits = await w.order(abroad, ['20000']);
        await w.ask(waits);
        const list = () =>
          w.people.sam((view) => w.app.runtime.recordApprovals.worklist(view));
        assert.equal((await list()).length, 1);
        await w.publish([
          {
            kind: 'requireApproval',
            entity: KILN,
            action: 'Agree',
            required: false,
          },
        ]);
        assert.deepEqual(await list(), []);
        assert.equal(await w.press(waits), 'succeeded');
      },
      [],
      () =>
        Promise.resolve(
          scriptedDrafter([
            () => ({
              toolCalls: [
                { name: DRAFT_CUSTOMIZATION_TOOL, input: inOrder(THREE) },
              ],
            }),
          ]),
        ),
    );
  },
);
