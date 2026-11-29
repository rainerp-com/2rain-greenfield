/**
 * X12 Customize member `addDerivedValue` (rule 12): the drafter emits a whole
 * chain from plain English through a scripted (fake) model, the member
 * places each declaration, and the placed chain binds to exactly what the
 * hand-written fixture declares. The member never invents an ID: a total's
 * ID comes from its label, and an expression names a total by label.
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
  parseCustomizationPatch,
  renderReleaseDiff,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import {
  chainAuthored,
  chainPatchedAuthored,
  DRAFTED_CHAIN,
  FREIGHT,
  GRAND_TOTAL,
  SUBTOTAL,
} from '../helpers/derived-chains-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  CONTRACT,
  compileRental,
  h,
  LINES,
} from '../helpers/line-totals-fixture.js';

const f = (fieldId: string) => ({ kind: 'field', fieldId });
const op = (operator: string, left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const member = (entity: string, value: unknown) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value,
});

function scripted(toolInput: unknown, seen: string[]): DraftingModel {
  let index = 0;
  return {
    modelId: 'scripted',
    next(request) {
      seen.push(
        request.system +
          JSON.stringify(request.tools.map((tool) => tool.inputSchema ?? tool)),
      );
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

test('X12 drafter: plain English drafts the whole chain as one change set the patch parser reads', async () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(chainPatchedAuthored()),
  );
  const seen: string[] = [];
  const result = await draftPatchFromRequest(
    scripted(DRAFTED_CHAIN, seen),
    'On rental contracts, compute each line amount as days times daily rate, the allowance as the discount percent of it, the net as amount less allowance, a subtotal of line nets, and a grand total of subtotal plus freight.',
    targets,
  );
  assert.ok(
    seen.some((text) => text.includes('addDerivedValue')),
    'the drafter does not offer the member',
  );
  // DRAFT-BUDGET-1: the catalog stage lists the member in one line; its
  // schema is offered only once chosen.
  assert.ok(
    seen[0]!.includes('- addDerivedValue: '),
    'the catalog does not list the member',
  );
  assert.ok(
    !seen[0]!.includes('"derivedTotal"') && seen[1]!.includes('"derivedTotal"'),
    "the member's schema is offered before it is chosen",
  );
  assert.ok(
    result.status === 'parsed' && result.patch.kind === 'changeSet',
    JSON.stringify(result),
  );
});

test('X12 member: the placed chain binds to exactly the fixture declarations, the total named by its label', () => {
  const patch = CustomizationPatchSchema.parse(DRAFTED_CHAIN);
  const applied = applyCustomizationPatches(chainPatchedAuthored(), [patch]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const authored = applied.authored as Record<string, unknown>;
  const placed = bindLineTotals(normalizeApplicationPackage(authored));
  const fixture = bindLineTotals(
    normalizeApplicationPackage(chainAuthored({ validations: false })),
  );
  assert.ok(placed.status === 'bound' && fixture.status === 'bound');
  assert.deepEqual(
    [...placed.binding.derived.get(LINES)!],
    [...fixture.binding.derived.get(LINES)!],
    'the member placed a different chain',
  );
  assert.deepEqual(
    placed.binding.rollups.get(CONTRACT)!.map((r) => r.fieldId),
    [SUBTOTAL],
  );
  const total = placed.binding.derivedTotals.get(CONTRACT)!;
  assert.deepEqual(
    total.map((t) => t.expression),
    [op('add', f(SUBTOTAL), f(FREIGHT))],
    'the derived total did not resolve its total by label',
  );
  assert.equal(total[0]!.fieldId, h('grand_total'));
  assert.equal(GRAND_TOTAL, h('grand_total'));
  // Compiles as a tenant would get it, with the chain's floors.
  assert.equal(compileRental(authored).status, 'compiled');
  // The approver reads each computation in plain language.
  const diff = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: chainPatchedAuthored() as never,
    storage: [],
    to: authored as never,
  });
  const text = JSON.stringify(diff);
  for (const phrase of [
    'Computes “Net”',
    'as the sum of “Net” over its live lines',
    'Shows “Grand total”',
    'Fixes “Currency”',
    // X12 fix round: every absence default is shown to the approver.
    'A missing “Discount” counts as 0.',
    'A missing “Freight” counts as 0.',
  ])
    assert.ok(text.includes(phrase), `the diff does not say ${phrase}`);
});

test('X12 member: a value named by an unknown label, a field that is not the tenant’s, and a repeated total refuse', () => {
  const unknown = CustomizationPatchSchema.parse(
    member(CONTRACT, {
      kind: 'derivedTotal',
      label: 'Total',
      expression: op('add', { kind: 'value', label: 'Missing' }, f(FREIGHT)),
      scale: 2,
    }),
  );
  const refused = applyCustomizationPatches(chainPatchedAuthored(), [unknown]);
  assert.ok(
    refused.status === 'refused' &&
      refused.message ===
        'No total or derived total of this record is named Missing.',
    JSON.stringify(refused),
  );
  const firstParty = applyCustomizationPatches(chainPatchedAuthored(), [
    CustomizationPatchSchema.parse(
      member(CONTRACT, {
        kind: 'createOnly',
        fieldId: 'northstar.app:field.party_name',
      }),
    ),
  ]);
  assert.equal(firstParty.status, 'refused');
  const twice = CustomizationPatchSchema.parse(DRAFTED_CHAIN.patches[4]);
  const repeated = applyCustomizationPatches(chainPatchedAuthored(), [
    twice,
    twice,
  ]);
  assert.equal(repeated.status, 'refused');
  assert.equal(
    parseCustomizationPatch({ ...DRAFTED_CHAIN.patches[1], extra: 1 }).status,
    'invalid',
  );
});
