/**
 * MADE-PLAN-1, part 2: "keep the planned cost when it is opened": the
 * declaration, its refusals, its sentences, and the form and the drafter.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  hasCostPlan,
  lineStockBindings,
} from '../../packages/canonical-model/src/line-stock.js';
import * as customization from '../../packages/customization/src/index.js';
import { costPlanSentences } from '../../packages/customization/src/apply/declare-cost-plan.js';
import { costPlanKind } from '../../packages/customization/src/change-kinds/index.js';
import { BUILD_CASES, dueDraftProblem } from '../agent/build-eval-cases.js';
import { KEEPING, withoutPlan } from '../helpers/made-plan.js';
import {
  changed,
  entity,
  JOB,
  ns,
  ORDER,
  type Json,
} from '../helpers/part-for-record-designs.js';

const plain = withoutPlan();
const kept = changed(plain, KEEPING);
const refused = (authored: Json, patch: Json): string => {
  const applied = customization.applyCustomizationPatches(
    authored,
    [customization.CustomizationPatchSchema.parse(patch)],
    undefined,
    true,
  ) as unknown as { status: string; code: string; message: string };
  assert.equal(applied.status, 'refused');
  assert.equal(applied.code, 'CUSTOMIZE_COST_PLAN_INVALID');
  return applied.message;
};

test('one key on the lines that take stock, and nothing without it', () => {
  assert.equal(hasCostPlan(plain), false);
  const definition = normalizeApplicationPackage(kept);
  assert.equal(hasCostPlan(definition), true);
  const host = lineStockBindings(definition).find(
    ({ binding }) => binding.host.entity === entity(JOB),
  )!.binding.host;
  assert.deepEqual(host.costPlan, {
    state: `${ns}derived_state_field.machine.${JOB}`,
    states: [KEEPING.stage],
  });
  assert.deepEqual(
    changed(kept, {
      kind: KEEPING.kind,
      entity: KEEPING.entity,
      keeping: 'no',
    }),
    plain,
  );
  for (const key of ['permissions', 'surfaces', 'relations'])
    assert.deepEqual(kept[key], plain[key]);
});

test('what it refuses, each in words', () => {
  assert.match(
    refused(plain, { ...KEEPING, entity: entity(ORDER) }),
    /whose lines take stock and put its cost on the record/u,
  );
  assert.match(
    refused(plain, { ...KEEPING, stage: `${ns}state.${JOB}_draft` }),
    /not the one a new record starts in/u,
  );
  assert.match(refused(kept, KEEPING), /kept at that stage already/u);
  assert.match(
    refused(plain, { ...KEEPING, keeping: 'no' }),
    /No plan of the cost is kept/u,
  );
});

test('the approver reads what is kept, who sees it, and what it leaves out', () => {
  const said = costPlanSentences(plain, kept).join(' ');
  assert.match(said, /When a “Jobs” moves to “Open”/u);
  assert.match(said, /only to people who may see what items cost/u);
  assert.match(said, /Hours and overhead are in neither figure/u);
  assert.match(said, /no permission is added/u);
  assert.deepEqual(costPlanSentences(kept, kept), []);
  assert.match(costPlanSentences(kept, plain)[0]!, /no longer keeps/u);
});

test('the form and the drafter propose the same change', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(plain) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(costPlanKind, targets);
  assert.deepEqual(
    offers.map((o) => (o as { label: string }).label),
    ['Jobs'],
  );
  const { keeping, stage } = KEEPING;
  const input = customization.changeKindFormInput(costPlanKind, offers[0], {
    keeping,
    stage,
  });
  assert.deepEqual(input, KEEPING);
  const [built] = customization.changeKindMembers(costPlanKind, input, targets);
  const scored = BUILD_CASES.find((c) => c.id === 'CP01')!;
  let step = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareCostPlan'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'scripted',
    next() {
      const answer = answers[step++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    scored.request,
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  assert.ok(scored.expect.outcome === 'costPlan');
  assert.equal(dueDraftProblem(scored.expect, result.patch), null);
});
