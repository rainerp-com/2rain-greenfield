/**
 * DELIVER-UNIT-1 in Customize: a step that hands over or takes back what is
 * kept in stock is offered in the form, drafted the same by the form and by the
 * assistant, and the owner, the approver of the change and the approver of the
 * record each read that stock moves with it. Without stock nothing is added.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  applyCustomizationPatches,
  customizationTargets,
  draftPatchFromRequest,
  draftSlotStock,
  draftStockedBooking,
  parseCustomizationPatch,
  renderReleaseDiff,
  slotStockTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { listedForAssistant } from '../../packages/customization/src/linked-step.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { approvalStepSentence } from '../../packages/runtime/src/approval-linked-step.js';
import { jobTypes } from '../helpers/delivered-unit-fixture.js';
import type { Authored } from '../helpers/open-item-fixture.js';

const ns = 'northstar.app:';
const raw = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Authored;
/** Every change over the released application, as a release applies them. */
const apply = (chain: readonly unknown[]) => {
  const result = applyCustomizationPatches(
    raw,
    chain as CustomizationPatch[],
    undefined,
    true,
  );
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 700));
  return (result as { authored: Authored }).authored;
};
const booked = [
  draftStockedBooking(raw as never, 'Visit', {
    record: 'Equipment',
    itemLink: 'Stock item',
    homeLink: 'Available at',
    outLink: 'Out at',
  }),
  ...jobTypes(),
];
const stocked = apply(booked);
const slotId = slotStockTargets(stocked).find((one) => one.linked)!.slotId;
const unlinked = [
  ...booked,
  ...draftSlotStock(slotStockTargets(stocked), {
    action: 'unlinkStock',
    slotId,
  }),
];
const plain = apply(unlinked);
const targetsOf = (app: Authored) =>
  customizationTargets(normalizeApplicationPackage(app) as never);
const steps = [
  {
    entity: `${ns}entity.custom_delivery`,
    link: `${ns}relation.custom_delivery_visit`,
    operation: `${ns}operation.custom_visit_equipment_start`,
  },
  {
    entity: `${ns}entity.custom_pickup`,
    link: `${ns}relation.custom_pickup_visit`,
    operation: `${ns}operation.custom_visit_equipment_return`,
  },
];
const STOCK = /is kept in stock, so its stock moves with it: one unit/u;

/** What the form sends on, and the page it answers with. */
async function clicked(app: Authored, step: (typeof steps)[number]) {
  const drafted: unknown[] = [];
  const service = {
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
    targets: () => Promise.resolve(targetsOf(app)),
    draft: (patch: unknown) => {
      drafted.push(patch);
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
  } as unknown as CustomizeScreenService;
  const shown = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    null,
  );
  const option = `value="${step.link} ${step.operation}">([^<]*)<`;
  const offered = new RegExp(option, 'u').exec(shown.html)?.[1];
  assert.ok(offered, 'the form does not offer the step');
  const page = await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'draft',
    kind: 'addLinkedStep',
    entity: step.entity,
    move: 'Complete',
    step: `${step.link} ${step.operation}`,
  });
  return { drafted, offered, page: page.html };
}

test('the form offers the step on a stocked role, says that stock moves, and the assistant drafts the same', async () => {
  for (const step of steps) {
    const { drafted, offered, page } = await clicked(stocked, step);
    assert.match(offered, /, and its stock moves with it$/u);
    assert.equal(drafted.length, 1, page.slice(0, 500));
    assert.match(page, STOCK);
    const wanted = { kind: 'addLinkedStep', action: 'Complete', ...step };
    assert.deepEqual(drafted[0], wanted);
    const answers = [
      {
        name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
        input: { kinds: ['addLinkedStep'] },
      },
      { name: DRAFT_CUSTOMIZATION_TOOL, input: wanted },
    ];
    const ai = await draftPatchFromRequest(
      {
        modelId: 'delivered-unit-scripted',
        next: () =>
          Promise.resolve({
            text: '',
            toolCalls: [{ id: 'call', ...answers.shift()! }],
          }),
      },
      'When the job is done the unit goes with it',
      targetsOf(stocked),
    );
    assert.ok('status' in ai && ai.status === 'parsed', JSON.stringify(ai));
    const parsed = parseCustomizationPatch(drafted[0]);
    assert.ok(parsed.status === 'parsed');
    assert.deepEqual(ai.patch, parsed.patch);
  }
  assert.match(describeDrafterKind('addLinkedStep'), /listed with movesStock/u);
  const listed = targetsOf(stocked).linkedSteps!.map(listedForAssistant);
  assert.match(listed.join(''), /"movesStock":true/u);
});

test('without stock the form says nothing of it, and the choice is what it was', async () => {
  for (const step of steps) {
    const { drafted, offered, page } = await clicked(plain, step);
    assert.doesNotMatch(offered, /stock/u);
    assert.equal(drafted.length, 1);
    assert.doesNotMatch(page, /stock moves/u);
  }
  assert.doesNotMatch(
    targetsOf(plain).linkedSteps!.map(listedForAssistant).join(''),
    /movesStock/u,
  );
});

test('who approves the change reads it for a new step, and when a step in use begins or stops to move stock', () => {
  const members = steps.map((step) => ({
    kind: 'addLinkedStep',
    action: 'Complete',
    ...step,
  }));
  const [moving, still] = [
    apply([...booked, ...members]),
    apply([...unlinked, ...members]),
  ];
  const said = (from: Authored, to: Authored) =>
    renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(from),
      to: normalizeApplicationPackage(to),
    } as never).text;
  const count = (text: string) =>
    text.split('its stock moves with it: one unit').length - 1;
  assert.equal(count(said(stocked, moving)), 2);
  assert.equal(count(said(plain, still)), 0);
  assert.equal(count(said(still, moving)), 2, 'a step in use begins to');
  assert.equal(
    said(moving, still).split('It no longer moves stock.').length - 1,
    2,
  );
  assert.equal(count(said(moving, moving)), 0);
});

test('who approves the record is told that stock moves with the step', () => {
  const sentence = (app: Authored) =>
    approvalStepSentence(
      {
        operationId: steps[0]!.operation,
        targetEntityId: `${ns}entity.custom_visit`,
        access: 'read',
        targetRecordId: 'V-1',
      },
      (normalizeApplicationPackage(app) as unknown as { operations: never[] })
        .operations,
      { target: 'Visit', state: (id) => id },
    );
  assert.match(sentence(stocked), /both are done, or neither\. Stock moves/u);
  assert.doesNotMatch(sentence(plain), /[Ss]tock/u);
});
