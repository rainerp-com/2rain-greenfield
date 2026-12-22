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
  BILLING_SHARED_GENERATE_SURFACE_READER,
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
import { BillingReviewRefusal } from '../../packages/canonical-model/src/billing-evidence.js';
import { bindingRefused } from '../../packages/postgres-provider/src/billing-generate.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  ATTACHMENT_SLOT,
  billingDraftsApplication,
  billingDraftsAuthored,
  bindFeesMember,
  bindRatePlanMember,
  FEES_PLAN,
  feesPlan,
  GENERATE,
  POSSESSION_SLOT,
  WEEKLY_PLAN,
  weeklyPlan,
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

/** The release with the time binding only, before any fees plan. */
function withTimeBindingOnly(): Authored {
  const unbound = billingDraftsAuthored({ ...OPTIONS, unbound: true }).authored;
  const r = customization.applyCustomizationPatches(unbound, [
    parse(bindRatePlanMember(OPTIONS)),
  ]);
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  return r.authored as Authored;
}

/** The same with the fees plan listed, ready for a second binding. */
function withTimeBinding(): Authored {
  const r = customization.applyCustomizationPatches(withTimeBindingOnly(), [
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

test('the double-billing check: time once, one meter once, one fee once', () => {
  const work = (planId: string, more: object = {}) => ({
    planId,
    time: false,
    streams: [],
    fees: [],
    ...more,
  });
  const time = { time: true };
  const ask = (next: object, other: object) =>
    billedTwiceProblem('Agreement', work('b', next), [work('a', other)]);
  assert.match(String(ask(time, time)), /same days twice/u);
  assert.equal(
    ask({ streams: ['km'] }, { streams: ['h', 'km'] }),
    "Agreement's meter km is already billed by rate plan a; a second charge on it would bill the same readings twice.",
  );
  assert.equal(ask({ streams: ['km'] }, { ...time, streams: ['h'] }), null);
  assert.equal(
    ask({ fees: ['rent'] }, { fees: ['cleaning', 'rent'] }),
    "Agreement's fee rent is already billed by rate plan a; a second fee with the same ID would bill it twice. If it is a different fee, give it its own ID in the plan.",
  );
  assert.equal(ask({ ...time, fees: ['rent'] }, { fees: ['cleaning'] }), null);
});

// Fix round 2 (B2, ruled): the case that let two slots bind twice is turned
// around; with one of the slots unused, nothing could ever be drafted.
test('time beside time is refused whatever the slots: two different tracked slots too (apply and the drafter)', () => {
  const options = { ...OPTIONS, possession: { attachment: true } };
  const base = billingDraftsAuthored({ ...options, unbound: true }).authored;
  const first = bindRatePlanMember(options);
  const r = customization.applyCustomizationPatches(
    base,
    [first, addPlan({ ...weeklyPlan, id: SECOND, serviceUnit: 'each' })].map(
      parse,
    ),
  );
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  const targets = targetsOf(r.authored as Authored);
  for (const slotId of [ATTACHMENT_SLOT, POSSESSION_SLOT]) {
    const member = {
      ...first,
      binding: 'attachment',
      plan: { id: SECOND, version: '1' },
      source: { kind: 'bookingPossession', slotId },
    } as Authored;
    const second = bindOver(r.authored as Authored, member);
    assert.equal(
      second.status === 'refused' ? second.message : second.status,
      TIME_TWICE,
    );
    assert.throws(
      () => customization.draftRatePlanBinding(targets, choiceOf(member)),
      { message: TIME_TWICE },
    );
  }
});

for (const [kind, occurrence] of [
  ['one-off', feesPlan.components[0]!.occurrence],
  [
    'recurring',
    {
      kind: 'recurring',
      cadence: { kind: 'fixedDays', days: 7 },
      fixedFeeDuringPause: 'continue',
    },
  ],
] as const)
  for (const same of [true, false])
    test(`a second ${kind} fee with ${same ? 'the same component ID is refused' : 'its own component ID is accepted'} (apply and the drafter)`, () => {
      const plan = (id: string, componentId: string) => ({
        ...feesPlan,
        id,
        components: [
          { ...feesPlan.components[0]!, id: componentId, occurrence },
        ],
      });
      const lines = (componentId: string) => [
        { componentId, roleId: 'northstar.ledger:role.other_income' },
      ];
      const component = same ? 'cleaning' : 'insurance';
      const base = customization.applyCustomizationPatches(
        withTimeBindingOnly(),
        [
          parse(addPlan(plan(FEES_PLAN, 'cleaning'))),
          parse(
            bindFeesMember({ ...OPTIONS, fees: { lines: lines('cleaning') } }),
          ),
          parse(addPlan(plan('agreement-fees-2', component))),
        ],
      );
      assert.ok(base.status === 'applied', JSON.stringify(base).slice(0, 400));
      const member = {
        ...bindFeesMember({ ...OPTIONS, fees: { lines: lines(component) } }),
        binding: 'more_fees',
        plan: { id: 'agreement-fees-2', version: '1' },
      } as Authored;
      const targets = targetsOf(base.authored as Authored);
      const r = bindOver(base.authored as Authored, member);
      if (!same) {
        assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
        assert.ok(
          customization.draftRatePlanBinding(targets, choiceOf(member)),
        );
        return;
      }
      const message = `Agreement's fee cleaning is already billed by rate plan ${FEES_PLAN}; a second fee with the same ID would bill it twice. If it is a different fee, give it its own ID in the plan.`;
      assert.equal(
        r.status === 'refused' ? r.message : r.status,
        message,
        'one service and charge component must never be billed under two plans (the same fee twice)',
      );
      assert.throws(
        () => customization.draftRatePlanBinding(targets, choiceOf(member)),
        { message },
      );
    });

test('one binding’s refusal is worded; a lost connection or a pool timeout stays a system error', () => {
  const PLAN = 'agreement-fees';
  const worded = (error: Error) => bindingRefused(error, PLAN) as Error;
  // What pg raises for these carries no code.
  for (const message of [
    'Connection terminated unexpectedly',
    'timeout exceeded when trying to connect',
    'Client has encountered a connection error and is not queryable',
  ]) {
    const failure = new Error(message);
    assert.equal(
      worded(failure),
      failure,
      'a failure must never read as a billing answer',
    );
  }
  for (const [error, why] of [
    [new Error('No published rate table'), 'no price is published for it yet'],
    [
      new Error('Missing effective rate table'),
      'no published price applies on the date it needs one',
    ],
    [
      new Error(
        'Billing requires one identifiable actual engagement in its subject: none has use',
      ),
      'no hand-over is recorded for this record yet, so its time cannot be worked out',
    ],
    [
      new BillingReviewRefusal('billing.invalidServicePeriod', 'x'),
      'its end is not after its start, or its start moved past days already charged',
    ],
  ] as const)
    assert.equal(
      worded(error).message,
      `Nothing was drafted. The charges under rate plan “${PLAN}” cannot be drafted: ${why}.`,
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

test('a record type given by name only: every permission a second binding adds is given by name only too', () => {
  const byName = (a: Authored) =>
    new Map(
      (a.permissions as Authored[]).map((p) => [
        p.permissionId as string,
        p.byNameOnly === true,
      ]),
    );
  const marked = bindOver(withTimeBinding(), {
    kind: 'declarePermissionByName',
    permission: `${NS}:permission.custom_agreement_read`,
    mark: 'byName',
  });
  assert.ok(marked.status === 'applied', JSON.stringify(marked).slice(0, 400));
  const base = marked.authored as Authored;
  const r = bindOver(base, bindFeesMember(OPTIONS));
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  const before = byName(base);
  const after = byName(r.authored as Authored);
  assert.deepEqual(
    [...after].filter(([id]) => !before.has(id)),
    [
      [`${NS}:permission.custom_agreement_fees_billing_quote`, true],
      [`${NS}:permission.custom_agreement_fees_billing_publish`, true],
    ],
    'a second binding opened a by-name-only record type to every role with all permissions',
  );
  // The first binding's grants, and every other permission, keep their mark.
  // (Generate's grant is the invoice type's create, so it follows that type.)
  for (const [id, mark] of before) assert.equal(after.get(id), mark, id);
  for (const suffix of ['quote', 'publish'])
    assert.equal(
      after.get(`${NS}:permission.custom_agreement_billing_${suffix}`),
      true,
      suffix,
    );
});

test('a shared Generate raises the reader floor; two plans of one record type may not have two Generates', () => {
  const authored = billingDraftsAuthored(OPTIONS).authored;
  const def = normalizeApplicationPackage(authored) as never as Authored;
  assert.equal(
    billingReleaseTerms(def.billingPlans).floor,
    BILLING_SHARED_GENERATE_SURFACE_READER,
    'an older reader would draft the first plan only (a charge missed without a word)',
  );
  assert.ok(
    billingReleaseTerms([def.billingPlans[0]]).floor <
      BILLING_SHARED_GENERATE_SURFACE_READER,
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
  assert.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
  const text = render(base, r.authored as Authored);
  for (const sentence of [
    'Bills “Agreement” as “Fees” under rate plan “agreement-fees” version 1',
    'Adds actions “Publish fees prices”, “Override fees price” and “Assign fees price”; “Generate charges” drafts these charges too (drafts “Fee note”: cleaning → posting role',
    '“Agreement” is also billed by rate plan “agreement-weekly”.',
    '“Generate charges” drafts every one of them onto the same “Fee note”: if one cannot be drafted, nothing is.',
    'the next “Generate charges” on an existing “Agreement” also drafts these charges for its earlier dates, even when its other charges are already invoiced.',
    'already billed for those dates under a rate plan that is no longer bound is refused, with all its charges, until that invoice is voided or that rate plan is bound again.',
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
