/**
 * BILLING-RULES slice 1 without PostgreSQL
 * (`docs/design-notes/BILLING-RULES.md` §3.1, §4.1, §9; A6, A7): the rules
 * stage's arithmetic (C1: compound, round once, half up), the three-valued
 * conditions, the member through Customize (apply-accepted implies compiled,
 * C14), each binder refusal in its plain sentence, the 12-cell fence counted
 * over both members at either apply (C16), the writers named on the
 * approval screen (C17), and the rules digest joining the Bill digest (C5).
 * Work orders, clients and warranties are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  billDeclarationDigest,
  billFenceKeys,
  documentGenerationProblems,
  type DocumentGenerationBillTarget,
} from '../../packages/canonical-model/src/document-generation.js';
import {
  billingRuleSetDigest,
  billingRuleSetsOf,
  ruleSetFieldWriters,
  type BillingRuleSetDeclaration,
} from '../../packages/canonical-model/src/billing-rule-set.js';
import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';
import * as customization from '../../packages/customization/src/index.js';
import { applyBillingRules } from '../../packages/canonical-model/src/billing-rule-stage.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillPosting,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';

type Json = Record<string, unknown>;
const b = DOCGEN_BILL;
const f = b.field;
const NS = 'northstar.app:';

// ------------------------------------------------------------ rules stage

const percentOff = (ruleId: string, value: string, extra: Json = {}) =>
  ({
    kind: 'percentOff',
    ruleId: `${NS}billing_rule.custom_${ruleId}`,
    label: ruleId,
    scope: { kind: 'allLines' },
    rate: { value },
    ...extra,
  }) as const;
const set = (rules: readonly unknown[]): BillingRuleSetDeclaration =>
  ({
    schemaVersion: 'v6',
    sourceEntityId: b.order,
    rules,
  }) as BillingRuleSetDeclaration;
const line = (key: string, cents: bigint, cells: Json = {}) => ({
  key,
  grossCents: cents,
  cell: (fieldId: string) => (cells[fieldId] as string | undefined) ?? null,
});
const noFacts = { header: () => null, customer: () => null };

test('C1: 10% off 600.00 and 72.00 nets 540.00 and 64.80, each step recorded as evidence', () => {
  const out = applyBillingRules(
    set([percentOff('customer', '10')]),
    [line('rent', 60000n), line('waiver', 7200n)],
    noFacts,
  );
  assert.ok(out.ok);
  assert.deepEqual(
    out.lines.map((l) => [l.netCents, l.steps.map((s) => s.cents)]),
    [
      [54000n, ['6000']],
      [6480n, ['720']],
    ],
  );
  assert.equal(out.lines[0]!.steps[0]!.rate, '10');
});

test('C1: several percents compound and round ONCE, half up (never per step)', () => {
  // 10.00 at 15%, 15%, 15%: exact 6.14125 → 6.14; rounding per step gives
  // 8.50 → 7.23 → 6.15.
  const out = applyBillingRules(
    set([percentOff('a', '15'), percentOff('b', '15'), percentOff('c', '15')]),
    [line('l', 1000n)],
    noFacts,
  );
  assert.ok(out.ok);
  assert.equal(out.lines[0]!.netCents, 614n, 'percents rounded per step');
  const steps = out.lines[0]!.steps.map((s) => BigInt(s.cents));
  assert.equal(
    steps.reduce((x, y) => x + y, 0n),
    1000n - 614n,
    'the evidence steps must sum to gross − net',
  );
  // 10% then 5% is 14.5% off, never 15% (owner question 8).
  const two = applyBillingRules(
    set([percentOff('a', '10'), percentOff('b', '5')]),
    [line('l', 100000n)],
    noFacts,
  );
  assert.ok(two.ok);
  assert.equal(two.lines[0]!.netCents, 85500n);
});

test('no charge zeroes a matching line before any percent; omit drops it; a blank condition never matches', () => {
  const warranty = {
    kind: 'noCharge',
    ruleId: `${NS}billing_rule.custom_warranty`,
    label: 'Warranty — no charge',
    scope: { kind: 'allLines' },
    when: { kind: 'checked', operand: { on: 'header', fieldId: 'w' } },
    show: 'zeroLine',
  };
  const rules = set([warranty, percentOff('customer', '10')]);
  const on = (value: string | null) => ({
    header: (id: string) => (id === 'w' ? value : null),
    customer: () => null,
  });
  const yes = applyBillingRules(rules, [line('hose', 8500n)], on('true'));
  assert.ok(yes.ok);
  assert.deepEqual(
    [yes.lines[0]!.netCents, yes.lines[0]!.steps.map((s) => s.kind)],
    [0n, ['noCharge']],
  );
  for (const blank of [null, 'false']) {
    const no = applyBillingRules(rules, [line('hose', 8500n)], on(blank));
    assert.ok(no.ok);
    assert.equal(no.lines[0]!.netCents, 7650n, `Warranty ${String(blank)}`);
  }
  const omit = applyBillingRules(
    set([{ ...warranty, show: 'omit' }]),
    [line('hose', 8500n)],
    on('true'),
  );
  assert.ok(omit.ok);
  assert.equal(omit.lines[0]!.omit, true);
});

test('scopes: a choice scope reaches only its options; a role scope only its roles', () => {
  const rules = set([
    percentOff('labour', '20', {
      scope: { kind: 'choice', fieldId: 'kind', optionIds: ['labour'] },
    }),
  ]);
  const out = applyBillingRules(
    rules,
    [
      line('p', 10000n, { kind: 'parts' }),
      line('l', 10000n, { kind: 'labour' }),
    ],
    noFacts,
  );
  assert.ok(out.ok);
  assert.deepEqual(
    out.lines.map((l) => l.netCents),
    [10000n, 8000n],
  );
  const byRole = applyBillingRules(
    set([percentOff('r', '50', { scope: { kind: 'roles', roleIds: ['x'] } })]),
    [
      { ...line('a', 1000n), roleId: 'x' },
      { ...line('b', 1000n), roleId: 'y' },
    ],
    noFacts,
  );
  assert.ok(byRole.ok);
  assert.deepEqual(
    byRole.lines.map((l) => l.netCents),
    [500n, 1000n],
  );
});

test('a percent field: blank does not apply, 0 records no step, out of range refuses by name', () => {
  const rules = set([
    {
      kind: 'percentOff',
      ruleId: `${NS}billing_rule.custom_d`,
      label: '10% customer discount',
      scope: { kind: 'allLines' },
      rate: { counterpartyFieldId: 'discount' },
    },
  ]);
  const customer = (value: string | null) => ({
    header: () => null,
    customer: (id: string) => (id === 'discount' ? value : null),
  });
  for (const [value, net] of [
    [null, 10000n],
    ['0', 10000n],
    ['0.0000', 10000n],
    ['12.5000', 8750n],
    ['100', 0n],
  ] as const) {
    const out = applyBillingRules(rules, [line('x', 10000n)], customer(value));
    assert.ok(out.ok, String(value));
    assert.equal(out.lines[0]!.netCents, net, String(value));
  }
  for (const value of ['100.01', '-5', '12.34567']) {
    const out = applyBillingRules(rules, [line('x', 10000n)], customer(value));
    assert.ok(!out.ok, value);
    assert.equal(out.code, 'billingRules.percentBlank');
    assert.match(out.refusal, /not a number between 0 and 100/u);
  }
});

// ------------------------------------------------------------ Customize

function apply(member: Json, on: Json) {
  return customization.applyCustomizationPatches(on, [
    customization.preparePatchForRecording(
      customization.CustomizationPatchSchema.parse(member),
    ),
  ]);
}
let base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
for (const member of [
  {
    kind: 'changeSet',
    patches: [...docgenBillTypes().patches, ...docgenBillPosting()],
  },
  {
    kind: 'addField',
    entity: b.order,
    field: { label: 'Warranty', type: 'yesNo' },
  },
  {
    kind: 'addField',
    entity: b.client,
    field: { label: 'Discount', type: 'decimal', scale: 4 },
  },
  {
    kind: 'addField',
    entity: b.client,
    field: { label: 'Credit', type: 'decimal', scale: 6 },
  },
]) {
  const outcome = apply(member, base);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  base = outcome.authored as Json;
}
const noButton = base;
const withButton = (() => {
  const outcome = apply(billWorkOrder(), base);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Json;
})();

const warranty = (on: 'header' | 'line' = 'header') => ({
  kind: 'noCharge',
  label: 'Warranty — no charge',
  scope: { kind: 'allLines' },
  when: {
    kind: 'checked',
    operand: { on, fieldId: f('work_order_warranty') },
  },
});
const discount = {
  kind: 'percentOff',
  label: 'Customer discount',
  scope: { kind: 'allLines' },
  rate: { counterpartyFieldId: f('client_discount') },
};
const rules = (extra: Json = {}, list: unknown[] = [warranty(), discount]) => ({
  kind: 'declareBillingRules',
  schemaVersion: 'v6',
  source: b.order,
  counterparty: b.orderClient,
  rules: list,
  ...extra,
});
const refusal = (member: Json, on: Json = withButton) => {
  const outcome = apply(member, on);
  return outcome.status === 'refused'
    ? `${outcome.code}: ${outcome.message}`
    : outcome.status;
};

test('C14: an applied rule set compiles; replaying the same member replaces it (one set per type)', () => {
  const outcome = apply(rules(), withButton);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  const normalized = normalizeApplicationPackage(
    outcome.authored,
  ) as VersionedNormalizedApplicationPackage;
  const sets = billingRuleSetsOf(normalized);
  assert.equal(sets.length, 1);
  assert.deepEqual(
    sets[0]!.rules.map((r) => r.ruleId),
    [
      `${NS}billing_rule.custom_work_order_warranty_no_charge`,
      `${NS}billing_rule.custom_work_order_customer_discount`,
    ],
  );
  const compiled = compileOpenItems(
    outcome.authored as never,
    outcome.permissionBindings,
  );
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.status === 'compiled' ? null : compiled),
  );
  const again = apply(rules({}, [discount]), outcome.authored as Json);
  assert.ok(again.status === 'applied');
  const replaced = billingRuleSetsOf(
    normalizeApplicationPackage(
      again.authored,
    ) as VersionedNormalizedApplicationPackage,
  );
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0]!.rules.length, 1);
});

test('each binder refusal in its plain sentence', () => {
  const code = 'CUSTOMIZE_BILLING_RULES_INVALID';
  assert.equal(
    refusal(rules(), noButton),
    `${code}: Work order does not bill: add a Bill button first.`,
  );
  assert.equal(
    refusal(rules({ counterparty: undefined })),
    `${code}: Customer discount reads a customer field; choose the link to the customer.`,
  );
  assert.equal(
    refusal(
      rules({}, [
        {
          ...warranty(),
          when: {
            kind: 'checked',
            operand: { on: 'header', fieldId: f('work_order_po_number') },
          },
        },
      ]),
    ),
    `${code}: Warranty — no charge tests PO number as a tick box; choose a yes/no field.`,
  );
  assert.equal(
    refusal(
      rules({}, [
        { ...discount, rate: { counterpartyFieldId: f('client_credit') } },
      ]),
    ),
    `${code}: Credit is not a percent: choose a decimal field with at most 4 places.`,
  );
  assert.equal(
    refusal(rules({}, [{ ...discount, rate: { value: '0' } }])),
    `${code}: A percent must be more than 0 and at most 100.`,
  );
  assert.equal(
    refusal(rules({}, [discount, { ...discount, label: 'customer DISCOUNT' }])),
    `${code}: customer DISCOUNT and another rule have the same name.`,
  );
  assert.equal(
    refusal(
      rules({}, [
        {
          ...discount,
          scope: {
            kind: 'roles',
            roleIds: ['northstar.ledger:role.tax_payable'],
          },
        },
      ]),
    ),
    `${code}: Customer discount names a posting role the invoice does not allow.`,
  );
  assert.equal(
    refusal(rules({ show: { note: f('invoice_lines_item') } })),
    `${code}: Item is already filled by the Bill button; choose another field to show the rule on.`,
  );
});

test('C16 (A7): the 12-cell fence is counted over both members and refused at either apply, never sliced', () => {
  // The Bill button alone holds 4 cells (client, currency, company, PO
  // number). Ten more header fields read by rules pass 12.
  let wide = withButton;
  const extra: string[] = [];
  for (let k = 0; k < 9; k++) {
    const outcome = apply(
      {
        kind: 'addField',
        entity: b.order,
        field: { label: `Flag ${String(k)}`, type: 'yesNo' },
      },
      wide,
    );
    assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
    wide = outcome.authored as Json;
    extra.push(f(`work_order_flag_${String(k)}`));
  }
  const many = rules({}, [
    {
      ...warranty(),
      when: {
        kind: 'all',
        terms: extra.slice(0, 6).map((fieldId) => ({
          kind: 'checked',
          operand: { on: 'header', fieldId },
        })),
      },
    },
    {
      ...discount,
      when: {
        kind: 'all',
        terms: extra.slice(6).map((fieldId) => ({
          kind: 'checked',
          operand: { on: 'header', fieldId },
        })),
      },
    },
  ]);
  // 4 + 9 header fields + 1 customer field = 14.
  assert.match(
    refusal(many, wide),
    /Bill work order reads too many fields to hold an invoice line; at most 12 fields/u,
  );
  // The other order: rules first (no button: refused for that), then a
  // button applied over a rule set that fits alone but not with 4 fence
  // fields is refused at the button's apply.
  const fits = rules({}, [
    {
      ...warranty(),
      when: {
        kind: 'all',
        terms: extra.slice(0, 6).map((fieldId) => ({
          kind: 'checked',
          operand: { on: 'header', fieldId },
        })),
      },
    },
    discount,
  ]);
  // Button with no extra fence field: 3 cells + 6 + 1 = 10, accepted.
  const slim = withoutButtonFence(wide);
  const ruled = apply(fits, slim);
  assert.ok(ruled.status === 'applied', JSON.stringify(ruled));
  // The Bill button's binder counts the rule set too: the same button with 4
  // fence fields over that rule set (3 + 4 + 6 + 1 = 14) is refused by the
  // button's own check, which the compiler runs over every generation.
  const widened = structuredClone(ruled.authored as Json);
  for (const g of widened.documentGenerations as Json[])
    (g.target as Json).fenceFieldIds = [
      f('work_order_po_number'),
      f('work_order_notes'),
      extra[6],
      extra[7],
    ];
  const problems = documentGenerationProblems(
    normalizeApplicationPackage(
      widened,
    ) as VersionedNormalizedApplicationPackage,
  );
  assert.match(
    problems[0]?.message ?? '',
    /Bill work order reads too many fields to hold an invoice line/u,
  );
  // The fence keys are never sliced (A7).
  const target = {
    kind: 'bill',
    documentEntityId: b.invoice,
    counterpartyRelationId: 'c',
    currency: { fieldId: 'cur' },
    lines: { kind: 'relation', relationId: 'r', amountFieldId: 'a' },
    earned: { kind: 'pressDay' },
    fenceFieldIds: ['f1', 'f2', 'f3', 'f4'],
  } as unknown as DocumentGenerationBillTarget;
  assert.equal(billFenceKeys(target, false, false).length, 7);
});

/** The same types with a Bill button that fences no extra header field. */
function withoutButtonFence(on: Json): Json {
  const copy = structuredClone(on);
  for (const g of (copy.documentGenerations as Json[] | undefined) ?? []) {
    const target = g.target as Json;
    delete target.fenceFieldIds;
  }
  return copy;
}

test('C17 (A6): the approval screen names who can write every field a rule reads', () => {
  const outcome = apply(rules(), withButton);
  assert.ok(outcome.status === 'applied');
  const normalized = normalizeApplicationPackage(
    outcome.authored,
  ) as VersionedNormalizedApplicationPackage;
  const writers = ruleSetFieldWriters(
    normalized,
    billingRuleSetsOf(normalized)[0]!,
  );
  assert.deepEqual(
    writers.map((w) => `${w.fieldLabel} on ${w.entityLabel}`),
    ['Warranty on Work order', 'Discount on Client'],
  );
  // Review item 7: the exact roles. Admin holds every permission; the
  // release's Mechanic/Driver holds one unrelated permission and must not
  // appear.
  assert.deepEqual(
    writers.map((w) => w.roles),
    [['Admin'], ['Admin']],
  );
  const preview = customization.renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(withButton) as never,
    to: normalized as never,
    storage: [],
  }).text;
  for (const words of [
    "Adds billing rules on “Work order”: “Warranty — no charge”: no charge (shown at 0.00); “Customer discount”: the customer's “Discount” off.",
    'No-charge rules apply first, then percents, which compound and are rounded once',
    '“Warranty” on “Work order” sets prices and is written by: Admin.',
    '“Discount” on “Client” sets prices and is written by: Admin.',
  ])
    assert.ok(preview.includes(words), `${words} in: ${preview}`);
});

test('C5: the rules digest joins the Bill digest; without rules it is unchanged', () => {
  const target = (
    normalizeApplicationPackage(withButton) as unknown as {
      documentGenerations: { target: DocumentGenerationBillTarget }[];
    }
  ).documentGenerations[0]!.target;
  const plain = billDeclarationDigest(target);
  assert.equal(billDeclarationDigest(target, null), plain);
  const tenPercent = set([percentOff('d', '10')]);
  const fifteen = set([percentOff('d', '15')]);
  const a = billDeclarationDigest(target, billingRuleSetDigest(tenPercent));
  const b2 = billDeclarationDigest(target, billingRuleSetDigest(fifteen));
  assert.notEqual(a, plain);
  assert.notEqual(a, b2, 'a rule edit must make drafted rows stale');
});

test('C17, fix round 1 item 1 (A6): a Raise button and a gated capability write count as writers; a retired one and an unrelated role do not', () => {
  const outcome = apply(rules(), withButton);
  assert.ok(outcome.status === 'applied');
  const def = structuredClone(
    normalizeApplicationPackage(outcome.authored),
  ) as unknown as {
    operations: Json[];
    documentGenerations?: Json[];
    staffRoles?: Json[];
    relations: { relationId: string }[];
  };
  const update = def.operations.find(
    (o) =>
      (o.effect as Json).kind === 'updateRecordEffect' &&
      ((o.effect as Json).entity as Json).targetId === b.order,
  )!;
  const template = def.operations.find(
    (o) => (o.effect as Json).kind === 'registeredCapabilityEffect',
  )!;
  const capabilityOp = (
    key: string,
    effect: Json,
    lifecycle = 'active',
  ): Json => ({
    ...structuredClone(template),
    operationId: `${NS}operation.custom_${key}`,
    lifecycle,
    permission: {
      ...(template.permission as Json),
      targetId: `${NS}permission.custom_${key}`,
    },
    effect: { ...(template.effect as Json), ...effect },
  });
  // A Raise button whose new record is a Work order (it copies Warranty in),
  // one that raises a Client, a retired Raise of a Work order, and an X30
  // gated write naming the client's Discount.
  const raise = (key: string, entityId: string): Json => ({
    schemaVersion: 'v6',
    operationId: `${NS}operation.custom_${key}`,
    label: key,
    sourceEntityId: b.client,
    target: {
      kind: 'create',
      entityId,
      backLinkRelationId: def.relations[0]!.relationId,
      header: [{ from: f('client_name'), to: f('work_order_warranty') }],
      repeat: 'eachPress',
    },
  });
  def.operations.push(
    capabilityOp('raise_order', {}),
    capabilityOp('raise_client', {}),
    capabilityOp('raise_retired', {}, 'retired'),
    capabilityOp('approve_discount', {
      gatedWrites: [
        {
          bound: 'approvedValue',
          field: { targetId: f('client_discount') },
          kind: 'gatedWrite',
          schemaVersion: 'v6',
        },
      ],
    }),
  );
  def.documentGenerations = [
    ...(def.documentGenerations ?? []),
    raise('raise_order', b.order),
    raise('raise_client', b.client),
    raise('raise_retired', b.order),
  ];
  const role = (label: string, permissions: readonly string[]) => ({
    roleKey: label.toLowerCase(),
    label,
    applicationPermissions: permissions,
    manageStaff: false,
  });
  def.staffRoles = [
    role('Office', [(update.permission as Json).targetId as string]),
    role('Technician', [`${NS}permission.custom_raise_order`]),
    role('Intake', [`${NS}permission.custom_raise_client`]),
    role('Approver', [`${NS}permission.custom_approve_discount`]),
    role('Former', [`${NS}permission.custom_raise_retired`]),
    role('Viewer', []),
  ];
  const normalized = def as unknown as VersionedNormalizedApplicationPackage;
  const writers = ruleSetFieldWriters(
    normalized,
    billingRuleSetsOf(normalized)[0]!,
  );
  assert.deepEqual(
    writers.map((w) => [w.fieldLabel, w.roles]),
    [
      ['Warranty', ['Office', 'Technician']],
      ['Discount', ['Intake', 'Approver']],
    ],
  );
});

test('fix round 1 (review item 4): the rules stage rounds half up, once', () => {
  for (const [gross, percent, net, step] of [
    // 10.05 at 50% is 5.025: half up 5.03 (floor and half-even: 5.02).
    [1005n, '50', 503n, '502'],
    // 0.05 at 10% is 0.045: half up 0.05, a step of 0.00 (others: 0.04).
    [5n, '10', 5n, '0'],
  ] as const) {
    const out = applyBillingRules(
      set([percentOff('half', percent)]),
      [line('x', gross)],
      noFacts,
    );
    assert.ok(out.ok);
    assert.equal(
      out.lines[0]!.netCents,
      net,
      `${String(gross)} at ${percent}%`,
    );
    assert.deepEqual(
      out.lines[0]!.steps.map((s) => s.cents),
      [step],
    );
  }
});
