/**
 * X7 through the Customize member `addDerivedValue` (rule 12): the drafter is
 * offered the date-maths terms inside the member's own schema and guidance,
 * a scripted (fake) model drafts them from plain English, the member places
 * them, and the placed declarations bind to exactly the hand-written fixture.
 * The approver reads each duration's unit, ends and rounding.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  renderReleaseDiff,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  dateMathsAuthored,
  dateMathsPatchedAuthored,
  DRAFTED_DATE_MATHS,
} from '../helpers/date-maths-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import { LINES } from '../helpers/line-totals-fixture.js';

function scripted(toolInput: unknown, seen: string[]): DraftingModel {
  let index = 0;
  return {
    modelId: 'scripted',
    next(request) {
      // The whole tool list: the member's guidance is its description.
      seen.push(request.system + JSON.stringify(request.tools));
      // DRAFT-BUDGET-1: the first stage chooses the kinds the draft uses.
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

test('X7 drafter: the member offers durations and shifts, and plain English drafts them as one change set', async () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(dateMathsPatchedAuthored()),
  );
  const seen: string[] = [];
  const result = await draftPatchFromRequest(
    scripted(DRAFTED_DATE_MATHS, seen),
    'On rental lines, work out the hours between out and back, the days charged (a part day counts as a whole day), the charge as hours times the hourly rate, the warranty end as the sold date plus the warranty days, and the due-back time two days after out.',
    targets,
  );
  // DRAFT-BUDGET-1: the catalog stage's one line names the date maths, so a
  // date-only request still chooses the member.
  assert.ok(
    seen[0]!.includes(
      '- addDerivedValue: Use for a value the system computes instead of a person typing it: a number, a total, a date moved by days, or the time between two dates.',
    ),
    'the catalog line does not offer date maths',
  );
  // The guidance and the member's schema (a JSON string in the tool list).
  for (const phrase of [
    'counts a part day as a whole',
    'warranty end = sold + 365 days',
    '\\"ceiling\\"',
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

test('X7 member: the placed date maths binds to exactly the fixture, and the approver reads each unit and rounding', () => {
  const patch = CustomizationPatchSchema.parse(DRAFTED_DATE_MATHS);
  const applied = applyCustomizationPatches(dateMathsPatchedAuthored(), [
    patch,
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Record<string, unknown>;
  const placed = bindLineTotals(normalizeApplicationPackage(authored));
  const fixture = bindLineTotals(
    normalizeApplicationPackage(dateMathsAuthored({ validation: false })),
  );
  assert.ok(placed.status === 'bound', JSON.stringify(placed));
  assert.ok(fixture.status === 'bound');
  assert.deepEqual(
    [...placed.binding.derived.get(LINES)!],
    [...fixture.binding.derived.get(LINES)!],
    'the member placed different date maths',
  );
  const text = JSON.stringify(
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: dateMathsPatchedAuthored() as never,
      storage: [],
      to: authored as never,
    }),
  );
  for (const phrase of [
    'the hours from “Out” to “Back”, rounded half away from zero to 2 decimal places',
    'the days from “Out” to “Back”, rounded up to 0 decimal places, counted on the calendar',
    '(“Sold” + “Warranty days” calendar days)',
    'a missing date or time leaves it blank',
  ])
    assert.ok(text.includes(phrase), `the diff does not say ${phrase}`);
  // A malformed term never reaches the binder.
  assert.equal(
    CustomizationPatchSchema.safeParse({
      ...DRAFTED_DATE_MATHS,
      patches: [
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: LINES,
          value: {
            kind: 'derived',
            fieldId: LINES,
            expression: {
              kind: 'duration',
              unit: 'weeks',
              from: { kind: 'field', fieldId: LINES },
              to: { kind: 'field', fieldId: LINES },
              scale: 0,
              rounding: 'ceiling',
            },
          },
        },
      ],
    }).success,
    false,
  );
});
