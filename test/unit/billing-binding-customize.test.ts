/**
 * BILLING-BINDINGS slice 1a: the Customize member bindRatePlan binds a rate
 * plan to an owner-built record type (agreed dates, drafts, recorded IDs).
 * The hand-written fixtures are the byte oracle (design §1, §14):
 * A1 the header binding, A3 the drafts binding, A7 refusals and preview,
 * A8 apply-accepted implies compiled, A9 replay, A14 person confirmation.
 *
 * Agreements, accounts and fee notes are a test case only (rule 17). The two
 * businesses they stand for: rental (an agreement billed by agreed dates)
 * and handyman (a call-out fee drafted onto a fee note).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { popupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  billingDraftsApplication,
  billingDraftsAuthored,
  bindRatePlanMember,
  GENERATE,
  POSSESSION_SLOT,
  POSSESSION_UNIT,
  WEEKLY_PLAN,
  type BillingDraftsOptions,
} from '../helpers/billing-drafts-fixture.js';
import {
  compileOpenItems,
  line,
  note,
  NOTE,
  ACCOUNT,
} from '../helpers/open-item-fixture.js';
import {
  bindPlan,
  compileRoleBinding,
  field,
  headerInterval,
  HEADER_PLAN,
  NS,
  operation,
  patchedFixture,
  ZONE,
  type Authored,
} from '../helpers/role-binding-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const AGREEMENT = `${NS}:entity.custom_agreement`;
const permission = (local: string) => `${NS}:permission.custom_${local}`;
const PRICE_ACTIONS = ['publish', 'override', 'assign'].map((verb) =>
  operation(`agreement_billing_${verb}`),
);
const TAXED_LINES = [
  {
    componentId: 'time',
    roleId: 'northstar.ledger:role.revenue',
    taxCode: { code: 'GST' },
  },
];
/** The three drafts shapes the fixture builds (design A3). */
const DRAFTS: readonly BillingDraftsOptions[] = [
  {},
  {
    waiver: true,
    lines: [{ componentId: 'time' }, { componentId: 'waiver' }],
  },
  { tax: 'receivable', posting: true, lines: TAXED_LINES },
];

const parse = (input: unknown) =>
  customization.CustomizationPatchSchema.parse(input);

/** Apply members over a base package. */
function bind(base: Authored, ...members: unknown[]) {
  return customization.applyCustomizationPatches(base, members.map(parse));
}

/** The header member over the role-binding fixture (no drafts). */
const headerMember = (overrides: Record<string, unknown> = {}) => ({
  kind: 'bindRatePlan',
  schemaVersion: 'v6',
  plan: { id: HEADER_PLAN, version: '1' },
  billedType: AGREEMENT,
  roles: {
    customer: headerInterval.customerFieldId,
    currency: headerInterval.currencyFieldId,
    start: headerInterval.startFieldId,
    end: headerInterval.endFieldId,
    zone: ZONE,
  },
  source: { kind: 'agreedInterval' },
  ...overrides,
});

const sortedBindings = (bindings: readonly { permissionId: string }[]) =>
  canonicalize(
    [...bindings].sort((a, b) =>
      a.permissionId < b.permissionId
        ? -1
        : a.permissionId > b.permissionId
          ? 1
          : 0,
    ),
  );

// ------------------------------------------------------------------ A1

test('bindRatePlan on the agreement equals roleBindingAuthored’s header plan', () => {
  const hand = patchedFixture();
  bindPlan(
    hand.authored,
    hand.bindings,
    HEADER_PLAN,
    'agreement',
    headerInterval,
    undefined,
    'agreedInterval',
  );
  const built = bind(patchedFixture().authored, headerMember());
  assert.ok(built.status === 'applied', JSON.stringify(built));
  // Plans, queries, operations, permissions, requirements, the terms field:
  // the whole package, byte for byte.
  for (const key of new Set([
    ...Object.keys(hand.authored),
    ...Object.keys(built.authored),
  ]))
    assert.equal(
      canonicalize(built.authored[key] ?? null),
      canonicalize(hand.authored[key] ?? null),
      `the member writes ${key} exactly as the fixture`,
    );
  // The evaluator bindings of the two new grants come with every tenant
  // permission (customPermissionBindings).
  assert.equal(
    sortedBindings(built.permissionBindings),
    sortedBindings(hand.bindings),
  );
});

test('A1: the bound header compiles under its dedicated quote grant', () => {
  const built = bind(patchedFixture().authored, headerMember());
  assert.ok(built.status === 'applied', JSON.stringify(built));
  const compiled = compileRoleBinding(built.authored, built.permissionBindings);
  assert.equal(
    compiled.status,
    'compiled',
    `a member-built binding compiles under a dedicated quote grant: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`,
  );
});

test('A6: the quote reads exactly one company, so the binding compiles', () => {
  const built = billingDraftsAuthored({ member: true });
  const compiled = compileOpenItems(built.authored, built.bindings);
  assert.equal(
    compiled.status,
    'compiled',
    `a quote spanning companies never compiles: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`,
  );
});

// ------------------------------------------------------------------ A3

test('Generate drafts equal the fee-note fixture', () => {
  for (const options of DRAFTS) {
    const hand = billingDraftsAuthored(options);
    const built = billingDraftsAuthored({ ...options, member: true });
    for (const key of new Set([
      ...Object.keys(hand.authored),
      ...Object.keys(built.authored),
    ]))
      assert.equal(
        canonicalize(built.authored[key] ?? null),
        canonicalize(hand.authored[key] ?? null),
        `${JSON.stringify(options)}: the member writes ${key} exactly as the fixture`,
      );
    assert.equal(sortedBindings(built.bindings), sortedBindings(hand.bindings));
    // Exactly two fields are relaxed: the invoice's name, its line number.
    const before = billingDraftsAuthored({ ...options, unbound: true });
    const presence = (a: Authored) =>
      new Map(
        (a.fields as Authored[]).map((f) => [f.fieldId as string, f.presence]),
      );
    const was = presence(before.authored);
    const relaxed = [...presence(built.authored)]
      .filter(([id, now]) => was.get(id) === 'required' && now === 'optional')
      .map(([id]) => id)
      .sort();
    assert.deepEqual(relaxed, [line('line_number'), note('name')].sort());
    const generate = (built.authored.operations as Authored[]).find(
      (o) => o.operationId === GENERATE,
    )!;
    assert.equal(generate.confirmation, 'humanRequired');
  }
});

test('Generate compiles under its dedicated create grant', () => {
  const built = billingDraftsAuthored({ member: true });
  const compiled = compileOpenItems(built.authored, built.bindings);
  assert.equal(
    compiled.status,
    'compiled',
    `Generate compiles only under its own create grant: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`,
  );
});

// ------------------------------------- charter note 3: a live invoice type

test('binding onto an already-activated invoice type relaxes its Name and Line number in place', () => {
  // The fee note is live (activated without any binding); the successor
  // release binds the plan, which makes its Name and Line number optional.
  // BILLING-BINDINGS-1B (S22): the planner plans each as one relaxNotNull
  // (DROP NOT NULL: stored values kept), no longer a retype refusal.
  const live = parseCompiledApplication(
    billingDraftsApplication({ unbound: true }),
  );
  const bound = billingDraftsAuthored({ member: true });
  const successor = compileOpenItems(
    bound.authored,
    bound.bindings,
    live.application.compiled,
  );
  assert.equal(
    successor.status,
    'compiled',
    JSON.stringify(successor.status === 'compiled' ? null : successor),
  );
  if (successor.status !== 'compiled') return;
  const relaxed = successor.bundle.artifacts.flatMap((artifact) => {
    const text = new TextDecoder().decode(artifact.canonicalBytes);
    if (!text.includes('"relaxNotNull"')) return [];
    const payload = JSON.parse(text) as {
      elements?: { kind: string; fieldId: string | null }[];
    };
    return (payload.elements ?? [])
      .filter((element) => element.kind === 'relaxNotNull')
      .map((element) => element.fieldId);
  });
  assert.deepEqual(relaxed.toSorted(), [
    note('lines_line_number'),
    note('name'),
  ]);
});

// ------------------------------------------------------------------ A14

test('publish, override, assign and Generate are humanRequired', () => {
  const built = billingDraftsAuthored({ member: true });
  for (const operationId of [...PRICE_ACTIONS, GENERATE]) {
    const op = (built.authored.operations as Authored[]).find(
      (o) => o.operationId === operationId,
    );
    assert.equal(op?.confirmation, 'humanRequired', operationId);
    assert.equal(op?.tier, 'o1', operationId);
  }
});

test('the four actions carry the names the preview gives them', () => {
  const built = billingDraftsAuthored({ member: true });
  assert.deepEqual(
    [...PRICE_ACTIONS, GENERATE].map(
      (operationId) =>
        (built.authored.operations as Authored[]).find(
          (o) => o.operationId === operationId,
        )?.label,
    ),
    ['Publish prices', 'Override price', 'Assign price', 'Generate charges'],
  );
});

// --------------------------------------------- the Generate charges button

test('popupOptions offers Generate charges on the billed type’s record page', () => {
  const built = billingDraftsAuthored({ member: true });
  const def = normalizeApplicationPackage(
    built.authored,
  ) as never as Parameters<typeof popupOptions>[0];
  const page = def.surfaces.find(
    (s) => s.surfaceId === `${NS}:surface.custom_agreement_detail`,
  )!;
  const option = popupOptions(def, page).find(
    (o) => o.target.kind === 'operation' && o.target.operationId === GENERATE,
  );
  assert.ok(
    option,
    'Customize offers Generate charges as a button on the Agreement record page',
  );
  assert.equal(option.label, 'Generate charges');
  assert.deepEqual(option.fields, [], 'the person enters nothing');
  // The owner adds the command-bar button with the existing block; it
  // compiles with the binding.
  const button = popupCommand([option], {
    option: popupOptionId(option),
    label: 'Generate charges',
    inputs: [],
  });
  const applied = customization.applyCustomizationPatches(built.authored, [
    customization.CustomizationPatchSchema.parse(button),
  ]);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const compiled = compileOpenItems(
    applied.authored as Authored,
    applied.permissionBindings,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(
      compiled.status === 'compiled' ? null : compiled.diagnostics,
    ),
  );
});

// ------------------------------------------------------------------ A8

test('every accepted binding compiles', () => {
  const unbound = billingDraftsAuthored({ unbound: true });
  const taxed = billingDraftsAuthored({
    unbound: true,
    tax: 'receivable',
    posting: true,
  });
  const candidates: [string, Authored, unknown, 'header' | 'drafts'][] = [
    ['header', patchedFixture().authored, headerMember(), 'header'],
    ...DRAFTS.map(
      (options) =>
        [
          `drafts ${JSON.stringify(options)}`,
          billingDraftsAuthored({ ...options, unbound: true }).authored,
          bindRatePlanMember(options),
          'drafts',
        ] as [string, Authored, unknown, 'drafts'],
    ),
    // A typed customer code is never a party: Generate needs a link.
    [
      'text customer with drafts',
      unbound.authored,
      {
        ...bindRatePlanMember(),
        roles: {
          ...bindRatePlanMember().roles,
          customer: field('agreement_customer_code'),
        },
      },
      'drafts',
    ],
    [
      'text customer, quote only',
      patchedFixture().authored,
      headerMember({
        roles: {
          ...headerMember().roles,
          customer: field('agreement_customer_code'),
        },
      }),
      'header',
    ],
    [
      'taxed invoice without tax codes',
      taxed.authored,
      bindRatePlanMember({ posting: true }),
      'drafts',
    ],
    // Slice 1b: possession on the tracked slot, with and without an
    // early-return rule; on a scheduled slot it is refused (R7).
    [
      'booking possession',
      billingDraftsAuthored({ possession: {}, unbound: true }).authored,
      bindRatePlanMember({ possession: {} }),
      'drafts',
    ],
    [
      'booking possession, agreed end on early return',
      billingDraftsAuthored({ possession: {}, unbound: true }).authored,
      bindRatePlanMember({
        possession: { earlyReturn: { bill: 'agreedEnd' } },
      }),
      'drafts',
    ],
    [
      'booking possession on a scheduled slot',
      billingDraftsAuthored({
        possession: { fulfilment: 'scheduled' },
        unbound: true,
      }).authored,
      bindRatePlanMember({ possession: {} }),
      'drafts',
    ],
  ];
  let accepted = 0;
  for (const [name, base, member, kind] of candidates) {
    const built = bind(base, member);
    if (built.status !== 'applied') continue;
    accepted += 1;
    const compiled =
      kind === 'header'
        ? compileRoleBinding(built.authored, built.permissionBindings)
        : compileOpenItems(built.authored, built.permissionBindings);
    assert.equal(
      compiled.status,
      'compiled',
      `${name}: an accepted binding must compile: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`,
    );
  }
  assert.equal(accepted, 7, 'the seven well-formed bindings are accepted');
});

// ------------------------------------------------------------------ A7

const INVALID = 'CUSTOMIZE_BILLING_BINDING_INVALID';
const unboundBase = () => billingDraftsAuthored({ unbound: true }).authored;
const taxedBase = () =>
  billingDraftsAuthored({ unbound: true, tax: 'receivable' }).authored;
const withField = (base: Authored, entity: string, spec: unknown) => {
  const result = bind(base, { kind: 'addField', entity, field: spec });
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored;
};
const member = (overrides: Record<string, unknown> = {}) => ({
  ...bindRatePlanMember(),
  ...overrides,
});
const roles = (overrides: Record<string, unknown>) => ({
  roles: { ...bindRatePlanMember().roles, ...overrides },
});
const plan2 = {
  kind: 'addRatePlanVersion',
  schemaVersion: 'v6',
  ratePlan: {
    ...(unboundBase().billingPlans as Authored[]).find(
      (p) => p.id === WEEKLY_PLAN,
    ),
    version: '2',
  },
};

const REFUSALS: readonly {
  row: string;
  base: () => Authored;
  members: readonly unknown[];
  code?: string;
  message: string;
}[] = [
  {
    row: 'R1 plan version absent',
    base: unboundBase,
    members: [member({ plan: { id: WEEKLY_PLAN, version: '9' } })],
    message: 'Choose a rate plan version you added.',
  },
  {
    row: 'R2 a tenant-shared record type',
    base: unboundBase,
    members: [member({ billedType: ACCOUNT })],
    message: 'Choose a company-owned record type you built.',
  },
  {
    row: 'R2 a built-in record type',
    base: unboundBase,
    members: [member({ billedType: `${NS}:entity.sales_order` })],
    message: 'Choose a company-owned record type you built.',
  },
  {
    row: 'R3 a record type already billing',
    base: unboundBase,
    members: [
      member(),
      plan2,
      member({ plan: { id: WEEKLY_PLAN, version: '2' }, timing: undefined }),
    ],
    message: `Agreement already bills under rate plan ${WEEKLY_PLAN}. Changing a binding is not available yet.`,
  },
  {
    row: 'R14 timing on a bound plan version',
    base: unboundBase,
    members: [member(), member()],
    message:
      "Timing is part of the plan's price; add a new version of the plan with it.",
  },
  {
    row: 'R4 a typed customer code with drafts',
    base: unboundBase,
    members: [member(roles({ customer: field('agreement_customer_code') }))],
    message:
      'Choose a required customer link to the Account the invoice is addressed to.',
  },
  {
    row: 'R4 an optional customer, quote only',
    base: () => patchedFixture().authored,
    members: [
      headerMember({
        roles: {
          ...headerMember().roles,
          customer: field('agreement_opening_reading'),
        },
      }),
    ],
    message:
      'Choose a required customer link or a required customer text field on Agreement.',
  },
  {
    row: 'R5 a currency that is not a currency field',
    base: unboundBase,
    members: [member(roles({ currency: field('agreement_name') }))],
    message:
      'Choose a currency field and a start and end date-time on Agreement.',
  },
  {
    row: 'R5 an end that is not a date-time',
    base: unboundBase,
    members: [member(roles({ end: field('agreement_name') }))],
    message:
      'Choose a currency field and a start and end date-time on Agreement.',
  },
  {
    row: 'R5 an optional quantity',
    base: unboundBase,
    members: [member(roles({ quantity: field('agreement_opening_reading') }))],
    message: 'Choose a required number field on Agreement for the quantity.',
  },
  {
    row: 'R8 an invoice type that is not a receivable with lines',
    base: unboundBase,
    members: [member({ drafts: { documentType: ACCOUNT } })],
    message: 'Choose an invoice type: a receivable with lines.',
  },
  {
    row: 'R9 a posting role on an invoice without a role field',
    base: unboundBase,
    members: [
      member({
        drafts: {
          documentType: NOTE,
          lines: [
            { componentId: 'time', roleId: 'northstar.ledger:role.revenue' },
          ],
        },
      }),
    ],
    message: 'a posting role needs a line role field on the document type',
  },
  {
    row: 'R10 a tax code on an untaxed invoice',
    base: unboundBase,
    members: [
      member({
        drafts: {
          documentType: NOTE,
          lines: [{ componentId: 'time', taxCode: { code: 'GST' } }],
        },
      }),
    ],
    message: 'a tax code needs a taxed document type',
  },
  {
    row: 'R12 an owner-required field Generate cannot fill',
    base: () =>
      withField(unboundBase(), NOTE, {
        label: 'Reference',
        type: 'text',
        required: true,
      }),
    members: [member()],
    message:
      'Generate cannot fill Reference on Fee note. Charges can be drafted only into an invoice type whose other fields are optional.',
  },
  {
    row: 'R13 a derived ID already used',
    base: () => {
      const base = unboundBase();
      const read = (base.permissions as Authored[]).find(
        (p) => p.permissionId === permission('agreement_read'),
      )!;
      (base.permissions as Authored[]).push({
        ...read,
        permissionId: permission('agreement_billing_quote'),
      });
      return base;
    },
    members: [member()],
    code: 'CUSTOMIZE_DUPLICATE_LABEL',
    message: `Permission ${permission('agreement_billing_quote')} already exists.`,
  },
  {
    row: 'R15 a bound plan its rules refuse',
    base: unboundBase,
    members: [
      member({
        timing: { time: { when: 'arrears', earlyEnd: 'prorateAndRefund' } },
      }),
    ],
    message: `Rate plan ${WEEKLY_PLAN}: An early-end rule applies only to an advance component`,
  },
  {
    row: 'R17 a terms field too short for a rate table',
    base: () =>
      withField(unboundBase(), AGREEMENT, {
        label: 'Billing proposal',
        type: 'text',
      }),
    members: [member()],
    message:
      'Billing proposal on Agreement is too short to hold a rate table; it must allow 4000 characters.',
  },
];

for (const refusal of REFUSALS)
  test(`refuses ${refusal.row} in plain words`, () => {
    const result = bind(refusal.base(), ...refusal.members);
    assert.ok(result.status === 'refused', JSON.stringify(result));
    assert.equal(result.code, refusal.code ?? INVALID);
    assert.equal(result.message, refusal.message);
    assert.equal(result.patchIndex, refusal.members.length - 1);
  });

test('SALES-TAX-T3A: a charge without a tax code binds onto a taxed invoice', () => {
  const result = bind(taxedBase(), member());
  assert.equal(result.status, 'applied', JSON.stringify(result));
});

test('refuses R16 author-supplied IDs; R18 (slice 1b) now parses booking possession', () => {
  const recorded = customization.preparePatchForRecording(parse(member()));
  assert.ok(recorded.kind === 'bindRatePlan' && recorded.ids);
  assert.equal(recorded.ids.stem, 'agreement');
  assert.equal(
    customization.authoredBindingIdsProblem(recorded),
    'Billing IDs are assigned when the change is saved.',
  );
  assert.equal(
    customization.authoredBindingIdsProblem({
      kind: 'changeSet',
      patches: [plan2, recorded],
    } as never),
    'Billing IDs are assigned when the change is saved.',
  );
  assert.equal(customization.authoredBindingIdsProblem(parse(member())), null);
  // Slice 1b adds the variant: it parses, and an unknown key in it does not.
  const possession = customization.parseCustomizationPatch(
    member({ source: { kind: 'bookingPossession', slotId: POSSESSION_SLOT } }),
  );
  assert.equal(possession.status, 'parsed', JSON.stringify(possession));
  assert.equal(
    customization.parseCustomizationPatch(
      member({
        source: {
          kind: 'bookingPossession',
          slotId: POSSESSION_SLOT,
          quantity: 1,
        },
      }),
    ).status,
    'invalid',
  );
  const recordedPossession = customization.preparePatchForRecording(
    parse(bindRatePlanMember({ possession: {} })),
  );
  assert.ok(recordedPossession.kind === 'bindRatePlan');
  assert.equal(
    recordedPossession.ids?.usageQueryId,
    `${NS}:query.custom_agreement_bookings`,
    'possession records the owner bookings read it bills from',
  );
  // Recording is idempotent and replay never re-derives.
  assert.deepEqual(customization.preparePatchForRecording(recorded), recorded);
});

// ------------------------------------------------------- A4 (slice 1b)

const POSSESSION_BASE = (
  possession: NonNullable<BillingDraftsOptions['possession']> = {},
) => billingDraftsAuthored({ possession, unbound: true }).authored;
const POSSESSION_SOURCE = {
  kind: 'evidenceQuery',
  queryId: `${NS}:query.custom_agreement_bookings`,
  protocol: 'northstar.evidence:protocol.service_use_v1',
  subjectId: POSSESSION_SLOT,
};

test('booking possession binds the tracked slot', () => {
  const built = billingDraftsAuthored({ possession: {} });
  // Everything but the source is what the agreed-dates member writes on the
  // same release: possession changes what is measured, nothing else.
  const interval = bind(POSSESSION_BASE(), {
    ...bindRatePlanMember({ possession: {} }),
    source: { kind: 'agreedInterval' },
  });
  assert.ok(interval.status === 'applied', JSON.stringify(interval));
  const planOf = (a: Authored) =>
    (a.billingPlans as Authored[]).find((p) => p.id === WEEKLY_PLAN)!;
  assert.deepEqual(
    planOf(built.authored).bindings.arrearsSource,
    POSSESSION_SOURCE,
    'the plan bills the tracked slot through the owner bookings read',
  );
  assert.equal(planOf(built.authored).serviceUnit, POSSESSION_UNIT);
  const withoutSource = (a: Authored) => {
    const copy = structuredClone(a);
    delete planOf(copy).bindings.arrearsSource;
    return copy;
  };
  const left = withoutSource(built.authored);
  const right = withoutSource(interval.authored);
  for (const key of new Set([...Object.keys(left), ...Object.keys(right)]))
    assert.equal(
      canonicalize(left[key] ?? null),
      canonicalize(right[key] ?? null),
      `possession writes ${key} exactly as the agreed-dates binding`,
    );
  // The usage read is the slot member's, reading the evidence query.
  const usage = (built.authored.queries as Authored[]).find(
    (q) => q.queryId === POSSESSION_SOURCE.queryId,
  )!;
  assert.equal(
    usage.readModel.queries.owner.targetId,
    `${NS}:query.custom_agreement_get`,
  );
  const compiled = compileOpenItems(built.authored, built.bindings);
  assert.equal(
    compiled.status,
    'compiled',
    `a member-built possession binding compiles: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`,
  );
});

test('an early-return rule is carried onto the plan and compiles', () => {
  const earlyReturn = {
    bill: 'agreedEnd',
    minimumTerm: { period: 'day', count: 3 },
  } as const;
  const built = billingDraftsAuthored({ possession: { earlyReturn } });
  const plan = (built.authored.billingPlans as Authored[]).find(
    (p) => p.id === WEEKLY_PLAN,
  )!;
  assert.deepEqual(plan.bindings.arrearsSource, {
    ...POSSESSION_SOURCE,
    earlyReturn,
  });
  const compiled = compileOpenItems(built.authored, built.bindings);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(
      compiled.status === 'compiled' ? null : compiled.diagnostics,
    ),
  );
});

const R7 = 'Choose a tracked booking slot that Agreement owns, in each.';
const POSSESSION_REFUSALS: {
  row: string;
  base: () => Authored;
  member: Record<string, unknown>;
  message: string;
}[] = [
  {
    row: 'R6 a quantity field beside possession',
    base: () => POSSESSION_BASE(),
    member: {
      ...bindRatePlanMember({ possession: {} }),
      roles: {
        ...bindRatePlanMember({ possession: {} }).roles,
        quantity: field('agreement_name'),
      },
    },
    message:
      'Booking possession bills the quantity booked; remove the quantity field.',
  },
  {
    row: 'R7 a scheduled slot (no hand-over or return)',
    base: () => POSSESSION_BASE({ fulfilment: 'scheduled' }),
    member: bindRatePlanMember({ possession: {} }),
    message: R7,
  },
  {
    row: 'R7 a slot the type does not own',
    base: () => POSSESSION_BASE(),
    member: {
      ...bindRatePlanMember({ possession: {} }),
      source: {
        kind: 'bookingPossession',
        slotId: `${NS}:slot.custom_agreement_other`,
      },
    },
    message: R7,
  },
  {
    row: 'R7 a slot in another unit than the plan',
    base: () => {
      const base = POSSESSION_BASE();
      (base.billingPlans as Authored[]).find(
        (p) => p.id === WEEKLY_PLAN,
      )!.serviceUnit = 'agreement';
      return base;
    },
    member: bindRatePlanMember({ possession: {} }),
    message: 'Choose a tracked booking slot that Agreement owns, in agreement.',
  },
  {
    row: 'R7 a type with no booking slot',
    base: () => billingDraftsAuthored({ unbound: true }).authored,
    member: bindRatePlanMember({ possession: {} }),
    message: 'Choose a tracked booking slot that Agreement owns, in agreement.',
  },
];

for (const refusal of POSSESSION_REFUSALS)
  test(`refuses ${refusal.row} in plain words`, () => {
    const result = bind(refusal.base(), refusal.member);
    assert.ok(result.status === 'refused', JSON.stringify(result));
    assert.equal(result.code, INVALID);
    assert.equal(result.message, refusal.message);
  });

test('preview says possession bills the hand-over to its return, one booking per record', () => {
  const sentence = (
    possession: NonNullable<BillingDraftsOptions['possession']>,
  ) =>
    customization
      .renderReleaseDiff({
        diff: { changes: [] } as never,
        from: normalizeApplicationPackage(
          POSSESSION_BASE(possession),
        ) as unknown as customization.DiffDefinition,
        to: normalizeApplicationPackage(
          billingDraftsAuthored({ possession }).authored,
        ) as unknown as customization.DiffDefinition,
        storage: [],
      })
      .text.split('\n')
      .find((l) => l.includes('Bills “Agreement”'))!;
  const plain = sentence({});
  assert.match(
    plain,
    /Bills “Agreement” under rate plan “agreement-weekly” version 1, from the hand-over of the booked “Equipment” to its return \(one booking per “Agreement”\), in cycles, from the agreed “Starts at” to “Ends at” \(America\/Edmonton\)\. Reads the customer from “Customer” and the currency from “Currency”\. An early return bills only the time held\./u,
  );
  assert.match(
    sentence({ earlyReturn: { bill: 'agreedEnd' } }),
    /An early return still bills to the agreed end\./u,
  );
  assert.match(
    sentence({
      earlyReturn: {
        bill: 'actualEnd',
        minimumTerm: { period: 'day', count: 2 },
      },
    }),
    /An early return bills to the return and for at least 2 day\(s\)\./u,
  );
});

// ------------------------------------------------------------------ preview

const tip = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled'),
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  'apps/web/release/app.authored.json',
  'northstar.app:package.application',
);

test('preview names the actions, the two relaxed fields, when each charge bills and the roles with all permissions', async () => {
  const base = billingDraftsAuthored({ unbound: true }).authored;
  // This release has staff roles: Admin holds all permissions, the other
  // role a list, which Customize cannot extend yet.
  assert.ok(Array.isArray(base.staffRoles) && base.staffRoles.length > 1);
  const candidate = await customization.compileInSandbox({
    acknowledgement,
    base,
    chain: [
      parse(
        member({
          drafts: { documentType: NOTE },
          timing: { time: { when: 'advance', earlyEnd: 'keepPaidPeriod' } },
        }),
      ),
    ],
    tip: customization.serializeRelease(tip),
  });
  assert.ok(
    candidate.status === 'compiled',
    JSON.stringify(candidate.status === 'compiled' ? null : candidate),
  );
  const sentence = candidate.steps
    .at(-1)!
    .rendered.lines.find((l) => l.startsWith('Bills “Agreement”'));
  assert.equal(
    sentence,
    `Bills “Agreement” under rate plan “${WEEKLY_PLAN}” version 1, from the agreed “Starts at” to “Ends at” (America/Edmonton).` +
      ' Reads the customer from “Customer” and the currency from “Currency”.' +
      ' Adds actions “Publish prices”, “Override price”, “Assign price” and “Generate charges” (drafts “Fee note”).' +
      ' Makes “Name” on Fee note and “Line number” on its lines optional so charges can be drafted.' +
      ' Once this is live and priced, “Generate charges” on an existing “Agreement” drafts these charges for its earlier dates too.' +
      ' An existing “Agreement” already billed for those dates under a rate plan that is no longer bound is refused, with all its charges, until that invoice is voided or that rate plan is bound again.' +
      ' “time” bills in advance; an early end keeps the paid period.' +
      ' Who can use them: “Admin” (all permissions). Other roles cannot be given them yet.' +
      ' A person confirms each of these actions, also when the assistant proposes it.',
    'the preview names exactly who can use the new actions',
  );
});

test('preview says when each charge bills: arrears when unstated, refund on early end', () => {
  const from = normalizeApplicationPackage(
    billingDraftsAuthored({ unbound: true }).authored,
  ) as unknown as customization.DiffDefinition;
  // Wording only: the timing is set on the normalized definition, past the
  // authoring rules (giving time back needs its button to compile).
  const render = (timing?: Authored) => {
    const authored = billingDraftsAuthored({ member: true }).authored;
    const plan = (authored.billingPlans as Authored[]).find(
      (p) => p.id === WEEKLY_PLAN,
    )!;
    delete plan.components[0].timing;
    delete plan.bindings.arrearsSource;
    const to = structuredClone(
      normalizeApplicationPackage(authored),
    ) as unknown as Authored;
    if (timing) {
      const normalized = (to.billingPlans as Authored[]).find(
        (p) => p.id === WEEKLY_PLAN,
      )!;
      normalized.components[0].timing = timing;
    }
    return customization.renderReleaseDiff({
      diff: { changes: [] } as never,
      from,
      to: to as unknown as customization.DiffDefinition,
      storage: [],
    }).text;
  };
  assert.match(render(), /“time” bills in arrears\./u);
  assert.match(
    render({ when: 'advance', earlyEnd: 'prorateAndRefund' }),
    /“time” bills in advance; an early end gives back what was not used: /u,
  );
});

test('preview lists each drafted charge with its posting role and tax code', () => {
  const to = normalizeApplicationPackage(
    billingDraftsAuthored({ member: true, ...DRAFTS[2] }).authored,
  ) as unknown as customization.DiffDefinition;
  const from = normalizeApplicationPackage(
    billingDraftsAuthored({ unbound: true, ...DRAFTS[2] }).authored,
  ) as unknown as customization.DiffDefinition;
  const text = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from,
    to,
    storage: [],
  }).text;
  assert.match(
    text,
    /\(drafts “Fee note”: time → posting role Revenue, tax GST\)/u,
  );
});

// ------------------------------------------------------------------ A9

function replay(target: Authored, source: Authored, change: unknown) {
  const chain = [parse(change)];
  return customization.compileCustomizationCandidate({
    acknowledgement,
    base: target,
    chain,
    parent: tip,
    upgradeReplay: true,
    origins: [{ patchId: '1', differentBase: true, parent: source }],
  });
}

test('bindRatePlan replays verbatim; retired type is RETIRED_TARGET; taken ID is ID_COLLISION', async () => {
  const source = billingDraftsAuthored({ unbound: true }).authored;
  // A member recorded under an earlier stem rule replays with its recorded
  // IDs: replay never re-derives them.
  const derived = customization.deriveBindingIds(
    parse(member()) as customization.BindRatePlan,
    'agreement_v0',
  );
  const recorded = {
    ...member(),
    ids: { ...derived, termsFieldId: field('agreement_billing_proposal') },
  };
  const compatible = await customization.compileInSandbox({
    acknowledgement,
    base: structuredClone(source),
    chain: [parse(recorded)],
    origins: [{ patchId: '1', differentBase: true, parent: source }],
    tip: customization.serializeRelease(tip),
    upgradeBaseRoot: tip.compiled.releaseRoot,
  });
  assert.ok(
    compatible.status === 'compiled',
    JSON.stringify(compatible.status === 'compiled' ? null : compatible),
  );
  const replayed = JSON.parse(
    new TextDecoder().decode(
      customization.parseSerializedRelease(compatible.steps.at(-1)!.release)
        .normalizedDefinitionBytes,
    ),
  ) as Authored;
  const operations = new Set(
    (replayed.operations as Authored[]).map((o) => o.operationId as string),
  );
  for (const operationId of [
    derived.publishOperationId,
    derived.generateOperationId!,
  ])
    assert.ok(
      operations.has(operationId),
      `replays verbatim: ${operationId} is the recorded ID`,
    );
  // The record Task and its step replay under the recorded Generate ID too.
  const taskId = derived.generateOperationId!.replace(
    ':operation.',
    ':action.',
  );
  const stepId = derived.generateOperationId!.replace(':operation.', ':step.');
  const replayedText = JSON.stringify(replayed);
  assert.ok(replayedText.includes(JSON.stringify(taskId)), `Task ${taskId}`);
  assert.ok(replayedText.includes(JSON.stringify(stepId)), `step ${stepId}`);
  assert.ok(
    !replayedText.includes(GENERATE.replace(':operation.', ':action.')),
    'replay never re-derives the Task ID',
  );
  assert.ok(!operations.has(GENERATE), 'replay never re-derives the IDs');

  const retired = structuredClone(source);
  (retired.entities as Authored[]).find(
    (e) => e.entityId === AGREEMENT,
  )!.lifecycle = 'retired';
  const gone = replay(retired, source, recorded);
  assert.ok(gone.status === 'replayConflict', JSON.stringify(gone));
  assert.ok(
    gone.findings.some(
      (f) => f.code === 'RETIRED_TARGET' && f.subject === AGREEMENT,
    ),
    JSON.stringify(gone.findings),
  );

  const taken = structuredClone(source);
  const read = (taken.permissions as Authored[]).find(
    (p) => p.permissionId === permission('agreement_read'),
  )!;
  (taken.permissions as Authored[]).push({
    ...read,
    permissionId: derived.quotePermissionId,
  });
  const collision = replay(taken, source, recorded);
  assert.ok(collision.status === 'replayConflict', JSON.stringify(collision));
  assert.ok(
    collision.findings.some(
      (f) =>
        f.code === 'ID_COLLISION' && f.subject === derived.quotePermissionId,
    ),
    JSON.stringify(collision.findings),
  );
});

// ---------------------------------------------- the owner's example change

test('the example change a person drafts in Customize binds and compiles', () => {
  // apps/api/scripts/examples/service-billing.json: a service order billed
  // per day onto an invoice, one change set (`corepack pnpm customize draft`).
  const change = JSON.parse(
    readFileSync('apps/api/scripts/examples/service-billing.json', 'utf8'),
  ) as unknown;
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Authored;
  delete base.staffRoles;
  const recorded = customization.preparePatchForRecording(parse(change));
  const built = customization.applyCustomizationPatches(base, [recorded]);
  assert.ok(built.status === 'applied', JSON.stringify(built));
  const compiled = compileRoleBinding(built.authored, built.permissionBindings);
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(
      compiled.status === 'compiled' ? null : compiled.diagnostics,
    ),
  );
  const generate = (built.authored.operations as Authored[]).find(
    (o) =>
      o.operationId === `${NS}:operation.custom_service_order_billing_generate`,
  );
  assert.equal(generate?.confirmation, 'humanRequired');
});
