/**
 * BILLING-MANY-1: an owner-built record type carries several named billing
 * bindings through the one Customize member bindRatePlan. The visual
 * builder's form and the AI drafter draft them from the one shared catalog
 * (byte-equal); each compiles with its own quote, prices and Generate; a
 * second binding under the same name, the same plan, another customer or
 * another invoice type is refused in plain words.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  billingDraftsApplication,
  billingDraftsAuthored,
  bindFeesMember,
  bindRatePlanMember,
  FEES_GENERATE,
  FEES_PLAN,
  feesPlan,
  GENERATE,
  WEEKLY_PLAN,
} from '../helpers/billing-drafts-fixture.js';
import { NOTE } from '../helpers/open-item-fixture.js';
import {
  NS,
  operation,
  type Authored,
} from '../helpers/role-binding-fixture.js';

const parse = (input: unknown) =>
  customization.CustomizationPatchSchema.parse(input);
const INVALID = 'CUSTOMIZE_BILLING_BINDING_INVALID';
const OPTIONS = {
  posting: true,
  lines: [{ componentId: 'time', roleId: 'northstar.ledger:role.revenue' }],
  fees: {
    lines: [
      { componentId: 'cleaning', roleId: 'northstar.ledger:role.other_income' },
    ],
  },
} as const;
const addFees = {
  kind: 'addRatePlanVersion',
  schemaVersion: 'v6',
  ratePlan: feesPlan,
};

/** The release with the time binding only, ready for a second. */
function withTimeBinding(): Authored {
  const unbound = billingDraftsAuthored({ ...OPTIONS, unbound: true }).authored;
  const r = customization.applyCustomizationPatches(unbound, [
    parse(bindRatePlanMember(OPTIONS)),
    parse(addFees),
  ]);
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  return r.authored as Authored;
}
const bindOver = (base: Authored, member: unknown) =>
  customization.applyCustomizationPatches(base, [parse(member)]);

test('a second, named binding applies beside the first with its own IDs, prices and Generate', () => {
  const r = bindOver(withTimeBinding(), bindFeesMember(OPTIONS));
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  const authored = r.authored as Authored;
  const plans = authored.billingPlans as Authored[];
  const time = plans.find((p) => p.id === WEEKLY_PLAN)!.bindings;
  const fees = plans.find((p) => p.id === FEES_PLAN)!.bindings;
  assert.ok(time && fees, 'both plans must stay bound');
  assert.equal(
    fees.quoteQueryId,
    `${NS}:query.custom_agreement_fees_billing_quote`,
  );
  assert.equal(
    fees.termsFieldId,
    `${NS}:field.custom_agreement_fees_billing_proposal`,
  );
  assert.equal(fees.drafts.generateOperationId, FEES_GENERATE);
  assert.equal(time.drafts.generateOperationId, GENERATE);
  assert.equal(fees.drafts.documentEntityId, NOTE);
  assert.equal(time.drafts.documentEntityId, NOTE);
  const labels = (authored.operations as Authored[])
    .filter((o) => [GENERATE, FEES_GENERATE].includes(o.operationId))
    .map((o) => o.label)
    .sort();
  assert.deepEqual(labels, ['Generate charges', 'Generate fees charges']);
  assert.ok(
    (authored.operations as Authored[]).some(
      (o) => o.operationId === operation('agreement_fees_billing_publish'),
    ),
  );
});

test('both bindings compile into one application', () => {
  const compiled = billingDraftsApplication(OPTIONS);
  assert.ok(compiled, 'the two-binding release must compile');
});

test('the second binding is drafted from the one catalog the screen form and the AI drafter share, byte-equal', () => {
  const base = withTimeBinding();
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(base) as never,
  ).ratePlanBindings!;
  const agreement = targets.billedTypes.find(
    (t) => t.entityId === `${NS}:entity.custom_agreement`,
  )!;
  assert.deepEqual(agreement.boundAs, ['']);
  assert.ok(targets.plans.some((p) => p.id === FEES_PLAN));
  assert.ok(!targets.plans.some((p) => p.id === WEEKLY_PLAN));
  const typed = bindFeesMember(OPTIONS);
  const choice: Record<string, unknown> = { ...typed };
  delete choice.schemaVersion;
  const drafted = customization.draftRatePlanBinding(targets, choice);
  assert.equal(JSON.stringify(drafted), JSON.stringify(typed));
  // Unnamed, the drafter refuses it before apply, naming the way out.
  const unnamed = { ...choice };
  delete unnamed.binding;
  assert.throws(
    () => customization.draftRatePlanBinding(targets, unnamed),
    /Agreement is billed already; name this binding, such as "fees", to bill it a second way\./u,
  );
});

const REFUSALS: readonly { row: string; member: unknown; message: string }[] = [
  {
    row: 'an unnamed second binding',
    member: { ...bindFeesMember(OPTIONS), binding: undefined },
    message:
      'Agreement already bills under rate plan agreement-weekly. Name this binding, such as "fees", to bill it a second way.',
  },
  {
    row: 'a second binding of the same plan under a name',
    member: {
      ...bindRatePlanMember(OPTIONS),
      binding: 'again',
      timing: undefined,
    },
    message:
      'Agreement already bills under rate plan agreement-weekly as "again". Changing a binding is not available yet.',
  },
  {
    row: 'another customer',
    member: {
      ...bindFeesMember(OPTIONS),
      roles: {
        ...bindFeesMember(OPTIONS).roles,
        customer: `${NS}:field.custom_agreement_customer_code`,
      },
      drafts: undefined,
    },
    message:
      'Every binding on Agreement bills the same customer; choose the customer its other binding reads.',
  },
];

for (const refusal of REFUSALS)
  test(`refuses ${refusal.row} in plain words`, () => {
    const r = bindOver(withTimeBinding(), refusal.member);
    assert.ok(r.status === 'refused', JSON.stringify(r).slice(0, 400));
    assert.equal(r.code, INVALID);
    assert.equal(r.message, refusal.message);
  });

test('refuses a second binding under a name already used', () => {
  const r = bindOver(withTimeBinding(), bindFeesMember(OPTIONS));
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  const more = customization.applyCustomizationPatches(r.authored as Authored, [
    parse({
      kind: 'addRatePlanVersion',
      schemaVersion: 'v6',
      ratePlan: { ...feesPlan, id: 'agreement-fees-2' },
    }),
    parse({
      ...bindFeesMember(OPTIONS),
      plan: { id: 'agreement-fees-2', version: '1' },
    }),
  ]);
  assert.ok(more.status === 'refused', JSON.stringify(more).slice(0, 400));
  assert.equal(
    more.message,
    'Agreement already bills under rate plan agreement-fees as "fees". Changing a binding is not available yet.',
  );
});
