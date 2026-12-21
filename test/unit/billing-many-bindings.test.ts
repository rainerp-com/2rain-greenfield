/**
 * BILLING-MANY-1: an owner-built record type carries several named billing
 * bindings through the one Customize member bindRatePlan. The visual
 * builder's form and the AI drafter draft them from the one shared catalog
 * (byte-equal); each compiles with its own quote and prices, and one
 * Generate drafts them all; a second binding for the same time, under the
 * same name, the same plan, another customer, currency or invoice type is
 * refused in plain words.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_SHARED_GENERATE_READER,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  billedTwiceProblem,
  BindingNameSchema,
  deriveBindingIds,
} from '../../packages/customization/src/billing-binding.js';
import { billingBindingProblem } from '../../packages/compiler/src/billing.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  billingDraftsApplication,
  billingDraftsAuthored,
  bindFeesMember,
  bindRatePlanMember,
  EQUIPMENT,
  FEES_PLAN,
  feesPlan,
  GENERATE,
  POSSESSION_SLOT,
  WEEKLY_PLAN,
  weeklyPlan,
} from '../helpers/billing-drafts-fixture.js';
import { NOTE } from '../helpers/open-item-fixture.js';
import {
  AGREEMENT,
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

test('a second, named binding applies beside the first with its own IDs and prices, and joins its one Generate', () => {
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
  assert.equal(
    fees.drafts.generateOperationId,
    GENERATE,
    'a named binding joins the record type’s one Generate (its charges missed otherwise)',
  );
  assert.equal(time.drafts.generateOperationId, GENERATE);
  assert.equal(fees.drafts.documentEntityId, NOTE);
  assert.equal(time.drafts.documentEntityId, NOTE);
  const labels = (authored.operations as Authored[])
    .filter((o) => String(o.label).startsWith('Generate'))
    .map((o) => o.label);
  assert.deepEqual(labels, ['Generate charges']);
  // No grant beyond the first binding's: only its quote and terms copies.
  const before = withTimeBinding();
  const ids = (a: Authored) =>
    (a.permissions as Authored[]).map((p) => p.permissionId as string);
  assert.deepEqual(
    ids(authored).filter((p) => !ids(before).includes(p)),
    [
      `${NS}:permission.custom_agreement_fees_billing_quote`,
      `${NS}:permission.custom_agreement_fees_billing_publish`,
    ],
  );
  // The page keeps its one Task, and the first plan's bytes do not move.
  const tasks = (a: Authored) =>
    JSON.stringify(a.surfaces).split('custom_agreement_billing_generate')
      .length;
  assert.equal(tasks(authored), tasks(before));
  assert.deepEqual(
    plans.find((p) => p.id === WEEKLY_PLAN),
    (before.billingPlans as Authored[]).find((p) => p.id === WEEKLY_PLAN),
  );
  assert.deepEqual(
    (authored.operations as Authored[])
      .filter((o) => String(o.operationId).includes('agreement_fees_billing'))
      .map((o) => o.label),
    ['Publish fees prices', 'Override fees price', 'Assign fees price'],
  );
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

// ------------------------------------------------- fix round 1: D1 to D3, L4

const SECOND = 'agreement-weekly-2';
const TIME_TWICE = `Agreement's time is already billed by rate plan ${WEEKLY_PLAN}; a second time charge would bill the same days twice. Put both rates in one plan.`;
const addPlan = (ratePlan: unknown) => ({
  kind: 'addRatePlanVersion',
  schemaVersion: 'v6',
  ratePlan,
});
const choiceOf = (member: Authored) => {
  const choice = { ...member };
  delete choice.schemaVersion;
  return choice;
};
const targetsOf = (authored: Authored) =>
  customization.customizationTargets(
    normalizeApplicationPackage(authored) as never,
  ).ratePlanBindings!;

for (const binding of ['new', undefined])
  test(`time beside time is refused, ${binding ? 'named' : 'unnamed: never advised to name it'} (apply and the drafter)`, () => {
    const added = customization.applyCustomizationPatches(withTimeBinding(), [
      parse(addPlan({ ...weeklyPlan, id: SECOND })),
    ]);
    assert.ok(added.status === 'applied', JSON.stringify(added).slice(0, 400));
    const base = added.authored as Authored;
    const member = {
      ...bindRatePlanMember(OPTIONS),
      ...(binding && { binding }),
      plan: { id: SECOND, version: '1' },
    } as Authored;
    const r = bindOver(base, member);
    assert.equal(
      r.status === 'refused' ? r.message : r.status,
      TIME_TWICE,
      'the same days must never be billed under two plans (double billing)',
    );
    assert.throws(
      () =>
        customization.draftRatePlanBinding(targetsOf(base), choiceOf(member)),
      { message: TIME_TWICE },
    );
  });

test('the double-billing check: one meter once; possession of two different slots is two units of time', () => {
  const work = (planId: string, more: object = {}) => ({
    planId,
    time: false,
    streams: [],
    ...more,
  });
  const time = { time: true };
  const ask = (next: object, other: object) =>
    billedTwiceProblem('Agreement', work('b', next), [work('a', other)]);
  assert.match(String(ask(time, time)), /same days twice/u);
  assert.match(
    String(ask({ ...time, slotId: 's1' }, { ...time, slotId: 's1' })),
    /same days twice/u,
  );
  assert.match(
    String(ask({ ...time, slotId: 's1' }, time)),
    /same days twice/u,
  );
  assert.equal(ask({ ...time, slotId: 's1' }, { ...time, slotId: 's2' }), null);
  assert.equal(
    ask({ streams: ['km'] }, { streams: ['h', 'km'] }),
    "Agreement's meter km is already billed by rate plan a; a second charge on it would bill the same readings twice.",
  );
  assert.equal(ask({ streams: ['km'] }, { ...time, streams: ['h'] }), null);
});

test('possession of two different tracked slots binds twice (apply and the drafter)', () => {
  const options = { ...OPTIONS, possession: {} };
  const base = billingDraftsAuthored({ ...options, unbound: true }).authored;
  const resources = customization.bookableResourceTargets(base as never);
  const slot = customization.draftBookingSlot(
    resources,
    customization.bookingOwnerTargets(base as never),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: AGREEMENT,
        resourceEntityId: EQUIPMENT,
        role: 'attachment',
        roleLabel: 'Attachment',
        fulfilment: 'tracked',
        maxBackdateDays: 2,
      },
    },
    [],
  );
  const first = bindRatePlanMember(options);
  const r = customization.applyCustomizationPatches(
    base,
    [
      slot,
      first,
      addPlan({ ...weeklyPlan, id: SECOND, serviceUnit: 'each' }),
    ].map(parse),
  );
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  const on = (slotId: string) =>
    ({
      ...first,
      binding: 'attachment',
      plan: { id: SECOND, version: '1' },
      source: { kind: 'bookingPossession', slotId },
    }) as Authored;
  const second = bindOver(r.authored as Authored, on(slot.slotId));
  assert.ok(second.status === 'applied', JSON.stringify(second).slice(0, 400));
  const targets = targetsOf(r.authored as Authored);
  assert.ok(
    customization.draftRatePlanBinding(targets, choiceOf(on(slot.slotId))),
  );
  // The slot already billed is refused by both.
  const same = bindOver(r.authored as Authored, on(POSSESSION_SLOT));
  assert.equal(
    same.status === 'refused' ? same.message : same.status,
    TIME_TWICE,
  );
  assert.throws(
    () =>
      customization.draftRatePlanBinding(
        targets,
        choiceOf(on(POSSESSION_SLOT)),
      ),
    { message: TIME_TWICE },
  );
});

test('one plan carries both time rates, as the refusal advises: each is rated on its own', () => {
  const plan = {
    ...weeklyPlan,
    slots: [
      { id: 'a', kind: 'money', currency: 'CAD', scale: 2 },
      { id: 'b', kind: 'money', currency: 'CAD', scale: 2 },
    ],
    components: ['a', 'b'].map((slot) => ({
      kind: 'time',
      id: `time_${slot}`,
      base: 'serviceInterval',
      stage: 'beforeMinimum',
      taxClassification: 'standard',
      rates: { day: slot },
    })),
    bindings: withTimeBinding().billingPlans.find(
      (p: Authored) => p.id === WEEKLY_PLAN,
    ).bindings,
  };
  delete plan.bindings.drafts;
  const at = (day: number) =>
    new Date(
      Date.parse('2027-06-10T06:00:00.000Z') + day * 86_400_000,
    ).toISOString();
  const compiled = compileRatePlan(plan);
  const reviewed = reviewArrearsCharges(compiled.plan, {
    schemaVersion: 'northstar.billing-quote-evidence/v1',
    tenantId: 't',
    environmentId: 'e',
    companyId: 'c',
    serviceId: 's',
    sourceQueryId: 'q',
    sourceRevision: '1',
    cursor: '1',
    release: 'r',
    customerId: 'account',
    currency: 'CAD',
    serviceUnit: weeklyPlan.serviceUnit,
    zone: 'America/Edmonton',
    anchor: at(0),
    periodStart: at(0),
    serviceEnd: at(7),
    asOf: at(8),
    basis: 'agreed',
    bands: [
      {
        id: 's',
        quantity: '1',
        intervals: [{ id: 's', revision: '1', start: at(0), end: at(7) }],
      },
    ],
    pauses: [],
    usage: [],
    tables: [
      {
        schemaVersion: 'northstar.billing-rate-table/v1',
        publishedAt: '2020-01-01T00:00:00.000Z',
        version: 'a',
        planDigest: compiled.digest,
        currency: 'CAD',
        effectiveFrom: '2020-01-01T00:00:00.000Z',
        selector: { kind: 'base' },
        values: { a: '30', b: '4' },
      },
    ],
    assignments: [],
    allocations: [],
  } as never);
  assert.ok(reviewed.status === 'due', JSON.stringify(reviewed));
  assert.deepEqual(
    reviewed.quote.lines.map((l) => [l.componentId, l.differenceCents]),
    [
      ['time_a', '21000'],
      ['time_b', '2800'],
    ],
  );
});

test('another currency is refused: one Generate drafts onto one invoice (apply and the drafter)', () => {
  const usd = {
    ...feesPlan,
    id: 'agreement-fees-usd',
    currency: 'USD',
    slots: feesPlan.slots.map((s) => ({ ...s, currency: 'USD' })),
  };
  const added = customization.applyCustomizationPatches(withTimeBinding(), [
    parse(addPlan(usd)),
  ]);
  assert.ok(added.status === 'applied', JSON.stringify(added).slice(0, 400));
  const base = added.authored as Authored;
  const member = {
    ...bindFeesMember(OPTIONS),
    plan: { id: usd.id, version: '1' },
  } as Authored;
  const message =
    'Every binding on Agreement drafts onto one invoice in one currency; its other binding charges in CAD.';
  const r = bindOver(base, member);
  assert.equal(r.status === 'refused' ? r.message : r.status, message);
  assert.throws(
    () => customization.draftRatePlanBinding(targetsOf(base), choiceOf(member)),
    { message },
  );
});

test('a shared Generate raises the reader floor; two plans of one record type may not have two Generates', () => {
  const authored = billingDraftsAuthored(OPTIONS).authored;
  const def = normalizeApplicationPackage(authored) as never as Authored;
  assert.equal(
    billingReleaseTerms(def.billingPlans).floor,
    BILLING_SHARED_GENERATE_READER,
    'an older reader would draft the first plan only (a charge missed without a word)',
  );
  assert.ok(
    billingReleaseTerms([def.billingPlans[0]]).floor <
      BILLING_SHARED_GENERATE_READER,
    'one binding keeps its reader',
  );
  assert.equal(billingBindingProblem(def as never), undefined);
  const split = structuredClone(def);
  split.billingPlans.find(
    (p: Authored) => p.id === FEES_PLAN,
  ).bindings.drafts.generateOperationId = operation('agreement_other_generate');
  assert.equal(
    billingBindingProblem(split as never),
    'BILLING_DRAFT_TARGET_INVALID',
  );
});

test('a binding name has at most 23 characters, and at the limit it binds, on the longest record type too', () => {
  const longest = 'twenty_three_characters';
  assert.equal(longest.length, 23);
  assert.ok(BindingNameSchema.safeParse(longest).success);
  assert.ok(!BindingNameSchema.safeParse(`${longest}s`).success);
  const r = bindOver(withTimeBinding(), {
    ...bindFeesMember(OPTIONS),
    binding: longest,
  });
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  const ids = deriveBindingIds({
    billedType: `${NS}:entity.custom_${'a'.repeat(40)}`,
    binding: longest,
    drafts: { documentType: NOTE },
  } as never);
  assert.equal(ids.stem.length, 64);
});

test('the preview names the binding, its real buttons, the other plan and the shared invoice', () => {
  const definition = (authored: Authored) =>
    normalizeApplicationPackage(
      authored,
    ) as unknown as customization.DiffDefinition;
  const render = (from: Authored, to: Authored) =>
    customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from: definition(from),
      to: definition(to),
      storage: [],
    }).text;
  const base = withTimeBinding();
  const r = bindOver(base, bindFeesMember(OPTIONS));
  assert.ok(r.status === 'applied');
  const text = render(base, r.authored as Authored);
  for (const sentence of [
    'Bills “Agreement” as “Fees” under rate plan “agreement-fees” version 1',
    'Adds actions “Publish fees prices”, “Override fees price” and “Assign fees price”; “Generate charges” drafts these charges too (drafts “Fee note”: cleaning → posting role',
    '“Agreement” is also billed by rate plan “agreement-weekly”.',
    '“Generate charges” drafts every one of them onto the same “Fee note”: if one cannot be drafted, nothing is.',
  ])
    assert.ok(text.includes(sentence), `${sentence}\n---\n${text}`);
  assert.ok(!text.includes('billed in advance holds back'));
  const advance = structuredClone(r.authored as Authored);
  advance.billingPlans.find(
    (p: Authored) => p.id === WEEKLY_PLAN,
  ).components[0].timing = { when: 'advance', earlyEnd: 'keepPaidPeriod' };
  assert.ok(
    render(base, advance).includes(
      'An invoice posts only once every charge on it is earned, so a charge billed in advance holds back the others on that invoice.',
    ),
  );
});
