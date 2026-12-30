/**
 * G13 through the Customize members (rule 12): `addDerivedValue` offers the
 * count, min, max, `where` and `window` of a total inside its own schema and
 * guidance; a scripted (fake) model drafts them from plain English; the
 * member places them and they bind to exactly the hand-written fixture; the
 * approver reads the operator, the records counted, the filter and the
 * window. `addValidation` lists a record's totals and compares a field with
 * one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { bindLiteralValidation } from '../../packages/canonical-model/src/formula-validation-bindings.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  renderReleaseDiff,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  aggregatePatches,
  o,
  ORDER,
  RECENT_HOURS,
  workOrderAuthored,
} from '../helpers/filtered-aggregates-fixture.js';

const DRAFTED = { kind: 'changeSet', patches: aggregatePatches };

function scripted(toolInput: unknown, seen: string[]): DraftingModel {
  let index = 0;
  return {
    modelId: 'scripted',
    next(request) {
      seen.push(JSON.stringify(request));
      if (choosesKinds(request))
        return Promise.resolve(kindChoice([toolInput]) as never);
      index += 1;
      return Promise.resolve({
        text: '',
        toolCalls:
          index === 1
            ? [
                {
                  id: 'call-1',
                  input: toolInput,
                  name: DRAFT_CUSTOMIZATION_TOOL,
                },
              ]
            : [],
      });
    },
  };
}

test('G13 drafter: the member offers count, where and window, and plain English drafts three totals as one change set', async () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(workOrderAuthored({ aggregates: false })),
  );
  const seen: string[] = [];
  const result = await draftPatchFromRequest(
    scripted(DRAFTED, seen),
    'On work orders, show how many linked visits are not Done, the hours of the visits in the 7 days before the start, and the longest visit.',
    targets,
  );
  for (const phrase of [
    '(no aggregandFieldId)',
    'of the records linking to it (relationId is their link)',
    'last 30 days = from start shift -30 days',
    'operator present/absent need no value',
  ])
    assert.ok(
      seen.some((text) => text.includes(phrase)),
      `the drafter is not told ${phrase}`,
    );
  assert.ok(
    result.status === 'parsed' && result.patch.kind === 'changeSet',
    JSON.stringify(result),
  );
});

test('G13 member: the placed totals bind to the fixture, and the approver reads the operator, the records, the filter and the window', () => {
  const base = workOrderAuthored({ aggregates: false });
  const applied = applyCustomizationPatches(base, [
    CustomizationPatchSchema.parse(DRAFTED),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Record<string, unknown>;
  const placed = bindLineTotals(normalizeApplicationPackage(authored));
  const fixture = bindLineTotals(
    normalizeApplicationPackage(workOrderAuthored()),
  );
  assert.ok(placed.status === 'bound' && fixture.status === 'bound');
  assert.deepEqual(
    [...placed.binding.rollups.get(ORDER)!],
    [...fixture.binding.rollups.get(ORDER)!],
  );
  const text = JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: base as never,
      storage: [],
      to: authored as never,
    }),
  );
  for (const phrase of [
    'as the count of the live Visit records that link to it, counting only those where “Status” is not “Done”',
    'as the sum of “Hours” over the live Visit records that link to it, counting only those whose “Visit date” is from “Start” − 7 days (included) to “Start” (not included)',
    'as the largest “Hours” over the live Visit records that link to it',
    // TOTALS-FREE-1: the one thing a total of linked records cannot hold.
    'computed when it is read. However many records there are, it has room for 20 digits before the point; a longer figure says “Too large to show here”, and a rule that goes by it then refuses.',
  ])
    assert.ok(text.includes(phrase), `the diff does not say ${phrase}`);
  // A count and a largest have no such limit.
  for (const line of text.split('Shows “').slice(1))
    if (/ as the (?:count|largest)/u.test(line))
      assert.doesNotMatch(line, /However many records/u);
});

test('G13 addValidation: a record lists its totals, and a scripted model compares a field with one; the drafted rule binds', async () => {
  const authored = workOrderAuthored();
  const targets = customizationTargets(normalizeApplicationPackage(authored));
  const target = targets.validationTargets?.find(
    ({ entityId }) => entityId === ORDER,
  );
  assert.ok(
    target?.totals?.some(({ fieldId }) => fieldId === RECENT_HOURS),
    'the totals are not offered to the validation drafter',
  );
  const seen: string[] = [];
  const result = await draftPatchFromRequest(
    scripted(
      {
        kind: 'addValidation',
        entity: ORDER,
        validation: {
          fieldId: o('hour_limit'),
          check: 'compareFields',
          operator: 'greaterThanOrEqual',
          otherFieldId: RECENT_HOURS,
          message: 'The hour limit is below the recent hours.',
        },
      },
      seen,
    ),
    'A work order hour limit can never be below its recent hours.',
    targets,
  );
  assert.ok(
    seen.some((text) =>
      /Totals [^\n]*custom_work_order_recent_hours/u.test(text),
    ),
    'the prompt does not list the totals',
  );
  assert.ok(result.status === 'parsed', JSON.stringify(result));
  const applied = applyCustomizationPatches(authored, [result.patch]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const normalized = normalizeApplicationPackage(applied.authored);
  const rule = (normalized as { formulaRules?: unknown[] }).formulaRules!.at(
    -1,
  ) as Parameters<typeof bindLiteralValidation>[0];
  const bound = bindLiteralValidation(rule, normalized as never);
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  assert.equal(bound.binding.aggregates?.[0]?.fieldId, RECENT_HOURS);
});
