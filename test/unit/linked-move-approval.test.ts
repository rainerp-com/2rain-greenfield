/**
 * LINKED-STEP-MOVE-2: a linked move that needs its own approval compiles, is
 * offered and says so; and the Customize form and the assistant take a linked
 * step off with the same member.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { linkedMoveLine } from '../../apps/web/src/linked-step-review.js';
import { compiledLinkedSteps } from '../../packages/canonical-model/src/linked-step.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  compileInSandbox,
  customizationTargets,
  draftPatchFromRequest,
  draftingSystemPrompt,
  parseCustomizationPatch,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLinkedStep,
  draftLinkedStepRemoval,
  linkedStepSentence,
} from '../../packages/customization/src/linked-step.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  approveSendOut,
  deliveryId,
  deliveryVisit,
  linkedMoveAuthored,
  linkedMoveChain,
  sendOutOp,
} from '../helpers/linked-move-fixture.js';
import { completeOp, linkedStepBase } from '../helpers/linked-step-fixture.js';

const targetsOf = (authored: unknown) =>
  customizationTargets(authored as never);
const removal = {
  kind: 'addLinkedStep',
  entity: deliveryId,
  action: 'Complete',
  remove: true,
} as const;

test('a linked move with its own approval compiles, whichever is put on first, and the approver reads what it needs', async () => {
  const base = linkedStepBase();
  const { before, step } = linkedMoveChain(base);
  for (const chain of [
    [...before, approveSendOut, step],
    [...before, step, approveSendOut],
  ]) {
    const applied = applyCustomizationPatches(base, chain);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    const compiled = compiledLinkedSteps(applied.authored as never);
    assert.equal(compiled.problem, null);
    assert.equal(compiled.moves.get(completeOp)?.[0]?.operationId, sendOutOp);
  }
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      resolve('apps/web/release/app.authored.json'),
      'northstar.app:package.application',
    ),
    base,
    chain: [...before, approveSendOut, step],
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease(resolve('apps/web/release/app.compiled')),
      ).application,
    ),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
  const lines = (
    compiled as {
      steps: readonly { rendered: { lines: readonly string[] } }[];
    }
  ).steps.at(-1)!.rendered.lines;
  assert.ok(
    lines.some((line) =>
      line.endsWith(
        'Send out needs its own approval: without one that covers the visit as it is, neither record moves.',
      ),
    ),
    lines.join('\n'),
  );
});

test('the choice and the page say the approval is needed, and what to do', () => {
  const base = linkedStepBase();
  const { before } = linkedMoveChain(base);
  const ready = applyCustomizationPatches(base, [...before, approveSendOut]);
  assert.equal(ready.status, 'applied');
  const target = targetsOf(ready.authored).linkedSteps!.find(
    (t) => t.entityId === deliveryId,
  )!;
  const step = target.steps.find((s) => s.operation === sendOutOp)!;
  assert.equal(step.needsApproval, true);
  assert.match(
    linkedStepSentence(target, target.moves[0]!, step),
    /needs its own approval: without one that covers the Visit as it is, neither record moves\.$/u,
  );
  const line = linkedMoveLine(
    {
      kind: 'move',
      stepId: 's',
      operationId: sendOutOp,
      targetEntityId: 'b',
      targetRecordId: 'r',
      outcome: 'needsApproval',
    },
    {
      step: 'Send out',
      target: 'Visit',
      targetName: 'V-1',
      state: () => 'Out',
    },
  );
  assert.equal(
    line,
    'Visit V-1 needs an approval before Send out, and none covers it as it is now. Ask for approval of Send out on the visit, then come back and confirm.',
  );
});

test('taking a step off: the form and the assistant draft the same member, and the move is offered again', async () => {
  const authored = linkedMoveAuthored();
  const targets = targetsOf(authored);
  assert.deepEqual(
    targets.linkedStepRemovals?.map((r) => [
      r.entityId,
      r.action,
      r.targetLabel,
    ]),
    [[deliveryId, 'Complete', 'Visit']],
  );
  // The form.
  const drafted: unknown[] = [];
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      assert.equal(parseCustomizationPatch(input).status, 'parsed');
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(targets),
  } as unknown as CustomizeScreenService;
  const url = 'http://local/?customize';
  const page = await renderCustomizeScreen(service, url, null);
  const form =
    /<form method="post">(?:(?!<\/form>).)*?Take a linked step off Delivery.*?<\/form>/su.exec(
      page.html,
    )?.[0];
  assert.ok(form, 'no form takes the step off');
  // Post exactly what the rendered form carries.
  const fields = Object.fromEntries(
    [...form.matchAll(/name="(\w+)" value="([^"]*)"/gu)].map((m) => [
      m[1]!,
      m[2]!,
    ]),
  );
  const response = await renderCustomizeScreen(service, url, fields as never);
  assert.equal(response.statusCode, 200, response.html);
  assert.match(response.html, /Complete on a Delivery no longer also does/u);
  assert.deepEqual(drafted, [removal]);
  // The assistant.
  assert.match(draftingSystemPrompt(targets), /Linked steps moves do today/u);
  const answers = [
    {
      tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addLinkedStep'] },
    },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input: removal },
  ];
  const proposal = await draftPatchFromRequest(
    {
      modelId: 'linked-move-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer
            ? [{ id: 'c', input: answer.input, name: answer.tool }]
            : [],
        });
      },
    },
    'Completing a delivery should no longer send the visit out',
    targets,
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.deepEqual((proposal as { patch: unknown }).patch, removal);
  // It applies, and the move takes another step.
  const base = linkedStepBase();
  const { before, step } = linkedMoveChain(base);
  const off = applyCustomizationPatches(base, [
    ...before,
    step,
    removal as CustomizationPatch,
  ]);
  assert.equal(off.status, 'applied');
  const again = targetsOf(off.authored);
  assert.equal(again.linkedStepRemovals, undefined);
  assert.deepEqual(
    draftLinkedStep(again.linkedSteps!, {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      link: deliveryVisit,
      operation: sendOutOp,
    }),
    step,
  );
});

test('only a listed step is taken off, and a removal names no new step', () => {
  const removals = targetsOf(linkedMoveAuthored()).linkedStepRemovals!;
  for (const wrong of [
    { ...removal, action: 'Reopen' },
    { ...removal, entity: `${deliveryId}_x` },
    { ...removal, link: deliveryVisit, operation: sendOutOp },
  ])
    assert.throws(() => draftLinkedStepRemoval(removals, wrong));
  assert.throws(() => draftLinkedStep([], removal), /names no new step/u);
});
