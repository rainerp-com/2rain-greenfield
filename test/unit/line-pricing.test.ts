/**
 * BILLING-RULES-REDO-1: pricing rules on a priced line (line-pricing.ts),
 * declared through the existing Customize member `addDerivedValue`, so the
 * scripted drafter and the manual Customize path record the same change. The
 * pure rules, the binder's refusals, the pinned contract, its reader rung and
 * the approver's preview. The posting reconciliation is in
 * test/postgres/line-pricing-posting.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  evaluateDerivedField,
  normalizeApplicationPackage,
  parseCompiledDerivedFields,
} from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import {
  declaresLinePricing,
  LINE_PRICING_OPERATION_READER,
  PRICED_LINES_NOT_SUPPLIED,
  priceLine,
  PRICING_INVALID,
  roundHalfEven,
} from '../../packages/canonical-model/src/line-pricing.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customizationTargets,
  customPermissionBindings,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  renderReleaseDiff,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';
import {
  change,
  entity,
  field,
  pricedAuthored,
  pricedDocument,
  pricingChange,
} from '../helpers/line-pricing-fixture.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import {
  billingDraftsAuthored,
  bindRatePlanMember,
} from '../helpers/billing-drafts-fixture.js';
import { NOTE_LINES } from '../helpers/open-item-fixture.js';
import {
  DOCGEN_BILL,
  billWorkOrder,
  docgenBillPosting,
  docgenBillTypes,
} from '../helpers/docgen-fixture.js';

const exact = (text: string) => {
  const [whole = '', fraction = ''] = text.replace('-', '').split('.');
  const sign = text.startsWith('-') ? '-' : '';
  return {
    coefficient: BigInt(`${sign}${whole}${fraction}`),
    scale: fraction.length,
  };
};
const LINES = entity('priced_bill_lines');
const line = (name: string) => field(`priced_bill_lines_${name}`);
const RULES = {
  noChargeFieldId: line('no_charge'),
  percentOffFieldId: line('percent_off'),
  amountOffFieldId: line('amount_off'),
};

test('half to even, once, at the target scale', () => {
  const cases: [string, number, bigint][] = [
    ['0.125', 2, 12n],
    ['0.135', 2, 14n],
    ['0.1251', 2, 13n],
    ['5.125', 2, 512n],
    ['5.135', 2, 514n],
    ['-0.125', 2, -12n],
    ['-0.135', 2, -14n],
    ['2.5', 0, 2n],
    ['3.5', 0, 4n],
    ['1.2', 2, 120n],
  ];
  for (const [text, scale, expected] of cases)
    assert.equal(roundHalfEven(exact(text), scale), expected, text);
});

test('the rules: no charge first, then percent, then amount off, from the exact gross', () => {
  const price = (
    gross: string | null,
    inputs: Record<string, string | boolean | null>,
  ) => {
    const outcome = priceLine(
      gross === null ? null : exact(gross),
      RULES,
      (id) => {
        const value = inputs[id];
        return typeof value === 'string' ? exact(value) : null;
      },
      (id) => inputs[id] === true,
      2,
    );
    return outcome.kind === 'value' ? outcome.coefficient : null;
  };
  const p = RULES.percentOffFieldId;
  const a = RULES.amountOffFieldId;
  const n = RULES.noChargeFieldId;
  assert.equal(price('59.97', { [p]: '12.5' }), 5247n);
  assert.equal(price('80.00', { [a]: '5.5' }), 7450n);
  assert.equal(price('10.25', { [p]: '50' }), 512n, 'half to even');
  assert.equal(price('10.00', { [p]: '10', [a]: '0.25' }), 875n);
  // The gross is never rounded first: 0.125 is one tie, rounded once.
  assert.equal(price('0.125', {}), 12n);
  assert.equal(price('0.12345', { [p]: '0' }), 12n);
  // No charge wins over everything, and over a blank gross.
  assert.equal(price('100', { [n]: true, [p]: '10' }), 0n);
  assert.equal(price(null, { [n]: true }), 0n);
  assert.equal(price('100', { [n]: false }), 10000n);
  // Blank rule fields apply no discount.
  assert.equal(price('19.99', { [p]: null, [a]: null }), 1999n);
  assert.equal(price('19.99', { [p]: '100' }), 0n);
  assert.equal(price('5', { [a]: '5' }), 0n);
  // Never clamped, never guessed: these price nothing (refused on save).
  assert.equal(price(null, { [p]: '10' }), null);
  assert.equal(price('10', { [p]: '100.01' }), null);
  assert.equal(price('10', { [p]: '-1' }), null);
  assert.equal(price('10', { [a]: '-0.01' }), null);
  assert.equal(price('10', { [a]: '10.01' }), null);
  assert.equal(price('10', { [p]: '50', [a]: '5.01' }), null);
  // Fix lane: a credit line keeps its sign; the discounts reduce its size
  // and the rounding is symmetric.
  assert.equal(price('-10', {}), -1000n);
  assert.equal(price('-10', { [p]: '10', [a]: '1' }), -800n);
  assert.equal(price('-10.25', { [p]: '50' }), -512n, 'symmetric half even');
  assert.equal(price('-10.35', { [p]: '50' }), -518n, 'symmetric half even');
  assert.equal(price('-10', { [n]: true }), 0n);
  assert.equal(price('-10', { [a]: '10.01' }), null);
});

test('fix lane: invalid rule inputs are refused with a plain reason, blank inputs are not', () => {
  const outcome = (
    gross: string | null,
    inputs: Record<string, string | null>,
  ) =>
    priceLine(
      gross === null ? null : exact(gross),
      RULES,
      (id) => {
        const value = inputs[id];
        return typeof value === 'string' ? exact(value) : null;
      },
      () => false,
      2,
    );
  const p = RULES.percentOffFieldId;
  const a = RULES.amountOffFieldId;
  for (const [gross, inputs, reason] of [
    ['10', { [p]: '150' }, PRICING_INVALID.percent],
    [null, { [p]: '-1' }, PRICING_INVALID.percent],
    ['10', { [a]: '-1' }, PRICING_INVALID.amountOff],
    ['10', { [p]: '50', [a]: '5.01' }, PRICING_INVALID.larger],
    ['-10', { [a]: '10.01' }, PRICING_INVALID.larger],
  ] as const)
    assert.deepEqual(
      outcome(gross, inputs),
      { kind: 'invalid', reason },
      `${String(gross)} ${JSON.stringify(inputs)}`,
    );
  // A blank gross with valid rules is simply blank (nothing to price yet).
  assert.deepEqual(outcome(null, { [p]: '10' }), { kind: 'absent' });
});

test('fix lane: a gross that divides is carried exactly and rounded once', () => {
  const divided = {
    expression: {
      kind: 'arithmetic' as const,
      operator: 'divide' as const,
      left: { kind: 'field' as const, fieldId: line('unit_price') },
      right: { kind: 'field' as const, fieldId: line('quantity') },
      scale: 2,
    },
    precision: 18,
    scale: 2,
  };
  const values = {
    [line('unit_price')]: '100.05',
    [line('quantity')]: '2',
    [line('percent_off')]: '50',
  };
  // 100.05 / 2 = 50.025, 50% off = 25.0125 -> 25.01 (exact, rounded once);
  // a pre-rounded quotient (50.03) would store 25.02.
  assert.deepEqual(
    evaluateDerivedField({ ...divided, pricing: RULES }, values),
    { kind: 'value', value: '25.01', coefficient: 2501n },
  );
  // 10 / 3 = 3.333..., 10% off = 3.0000... -> 3; a third of 0.25 with 50%
  // off is 0.041666... -> 0.04; a tie only from the exact value: 0.25 / 2 =
  // 0.125 -> 0.12 (half even), never 0.13 from a pre-rounded 0.13.
  for (const [price, quantity, percent, expected] of [
    ['10', '3', '10', '3'],
    ['0.25', '3', '50', '0.04'],
    ['0.25', '2', '0', '0.12'],
    ['-100.05', '2', '50', '-25.01'],
  ] as const)
    assert.equal(
      (
        evaluateDerivedField(
          { ...divided, pricing: RULES },
          {
            [line('unit_price')]: price,
            [line('quantity')]: quantity,
            [line('percent_off')]: percent,
          },
        ) as { value?: string }
      ).value,
      expected,
      `${price} / ${quantity} at ${percent}%`,
    );
  // A zero divisor leaves the amount blank, as without pricing.
  assert.deepEqual(
    evaluateDerivedField(
      { ...divided, pricing: RULES },
      { ...values, [line('quantity')]: '0' },
    ),
    { kind: 'absent' },
  );
  // Without pricing the quotient keeps its own declared rounding.
  assert.deepEqual(evaluateDerivedField(divided, values), {
    kind: 'value',
    value: '50.03',
    coefficient: 5003n,
  });
});

test('fix lane: a supplier that writes amounts directly refuses a priced line type', () => {
  const NS = 'northstar.app:';
  const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
  };
  const apply = (on: unknown, members: unknown[]) =>
    applyCustomizationPatches(
      on as never,
      members.map((member) => change(member)),
      undefined,
      true,
    );
  // A bill generation (X5 Bill) onto an invoice whose lines are priced.
  let types = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as unknown;
  const typed = apply(types, [
    {
      kind: 'changeSet',
      patches: [...docgenBillTypes().patches, ...docgenBillPosting()],
    },
  ]);
  assert.ok(typed.status === 'applied', JSON.stringify(typed));
  types = typed.authored;
  const invoiceLine = (local: string) =>
    `${NS}field.custom_invoice_lines_${local}`;
  const priced = apply(types, [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addField',
          entity: DOCGEN_BILL.invoiceLines,
          field: { label: 'List amount', ...money },
        },
        {
          kind: 'addField',
          entity: DOCGEN_BILL.invoiceLines,
          field: { label: 'No charge', type: 'yesNo' },
        },
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: DOCGEN_BILL.invoiceLines,
          value: {
            kind: 'derived',
            fieldId: invoiceLine('amount'),
            expression: { kind: 'field', fieldId: invoiceLine('list_amount') },
            pricing: { noChargeFieldId: invoiceLine('no_charge') },
          },
        },
      ],
    },
  ]);
  assert.ok(priced.status === 'applied', JSON.stringify(priced));
  assert.ok(apply(types, [billWorkOrder()]).status === 'applied');
  const refused = apply(priced.authored, [billWorkOrder()]);
  assert.ok(
    refused.status === 'refused' &&
      'message' in refused &&
      String(refused.message) ===
        `Invoice: ${PRICED_LINES_NOT_SUPPLIED}`,
    JSON.stringify(refused),
  );
  // A billing plan's drafted charges onto a priced line type: refused by
  // Customize (the compiler's billing draft binder refuses the same).
  const base = billingDraftsAuthored({ unbound: true }).authored;
  const noteLine = (local: string) =>
    `${NOTE_LINES.replace('entity.', 'field.')}_${local}`;
  const pricedNote = apply(base, [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addField',
          entity: NOTE_LINES,
          field: { label: 'List amount', ...money },
        },
        {
          kind: 'addField',
          entity: NOTE_LINES,
          field: { label: 'No charge', type: 'yesNo' },
        },
        {
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: NOTE_LINES,
          value: {
            kind: 'derived',
            fieldId: noteLine('amount'),
            expression: { kind: 'field', fieldId: noteLine('list_amount') },
            pricing: { noChargeFieldId: noteLine('no_charge') },
          },
        },
      ],
    },
  ]);
  assert.ok(pricedNote.status === 'applied', JSON.stringify(pricedNote));
  const bindPlan = (on: unknown) =>
    applyCustomizationPatches(on as never, [
      CustomizationPatchSchema.parse(bindRatePlanMember()),
    ]);
  assert.equal(bindPlan(base).status, 'applied');
  assert.deepEqual(bindPlan(pricedNote.authored), {
    status: 'refused',
    code: 'CUSTOMIZE_BILLING_BINDING_INVALID',
    message: PRICED_LINES_NOT_SUPPLIED,
    patchIndex: 0,
  });
});

test('the member places a priced line that binds, pins and floors exactly', () => {
  const authored = pricedAuthored(['priced_bill']);
  const declared = (authored.derivedDecimals as Record<string, unknown>[])[0]!;
  assert.equal(declared.rounding, 'halfEven');
  assert.deepEqual(declared.pricing, RULES);
  const bound = bindLineTotals(normalizeApplicationPackage(authored));
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  const pinned = bound.binding.derived.get(LINES)!;
  assert.equal(pinned.length, 1);
  assert.equal(pinned[0]!.rounding, 'halfEven');
  assert.equal(pinned[0]!.scale, 2);
  assert.deepEqual(pinned[0]!.pricing, {
    amountOffFieldId: RULES.amountOffFieldId,
    noChargeFieldId: RULES.noChargeFieldId,
    percentOffFieldId: RULES.percentOffFieldId,
  });
  // The pinned contract reads back exactly, and evaluates on a row.
  const reread = parseCompiledDerivedFields(JSON.parse(JSON.stringify(pinned)));
  assert.ok(reread);
  assert.deepEqual(
    evaluateDerivedField(reread[0]!, {
      [line('quantity')]: '1',
      [line('unit_price')]: '10.25',
      [line('percent_off')]: '50',
      [line('amount_off')]: null,
      [line('no_charge')]: false,
    }),
    { kind: 'value', value: '5.12', coefficient: 512n },
  );
  assert.deepEqual(
    evaluateDerivedField(reread[0]!, {
      [line('quantity')]: '1',
      [line('unit_price')]: '10.25',
      [line('percent_off')]: '101',
    }),
    { kind: 'pricingInvalid', reason: PRICING_INVALID.percent },
  );
  // A pinned pricing member with the wrong rounding, an unknown key or no
  // rule is malformed, and so is half to even without pricing.
  const raw = JSON.parse(JSON.stringify(pinned)) as Record<string, unknown>[];
  for (const broken of [
    [{ ...raw[0], rounding: 'halfAwayFromZero' }],
    [{ ...raw[0], pricing: { ...RULES, extra: RULES.amountOffFieldId } }],
    [{ ...raw[0], pricing: {} }],
    [{ ...raw[0], pricing: undefined }],
  ])
    assert.equal(
      parseCompiledDerivedFields(JSON.parse(JSON.stringify(broken))),
      null,
      JSON.stringify(broken),
    );
  // The release takes the pricing rung, which this runtime reads.
  assert.ok(declaresLinePricing(authored));
  assert.ok(
    Math.max(...postingOperationReaderFloors(authored, 0)) >=
      LINE_PRICING_OPERATION_READER,
  );
  assert.ok(OPERATION_READER_MAXIMUM >= LINE_PRICING_OPERATION_READER);
  const compiled = compileRental(authored, customPermissionBindings(authored));
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
});

test('the binder refuses a priced line it could not keep exact, by name', () => {
  const setup = [
    change({ kind: 'changeSet', patches: pricedDocument('priced_bill') }),
  ];
  const refusal = (
    pricing: Record<string, string>,
    target = line('amount'),
  ) => {
    const patch = pricingChange('priced_bill', pricing) as Record<
      string,
      unknown
    >;
    (patch.value as Record<string, unknown>).fieldId = target;
    const result = applyCustomizationPatches(
      firstPartyAuthored,
      [...setup, change(patch)],
      undefined,
      true,
    );
    if (result.status !== 'applied')
      return 'message' in result ? String(result.message) : 'not applied';
    const bound = bindLineTotals(normalizeApplicationPackage(result.authored));
    return bound.status === 'refused' ? bound.message : 'bound';
  };
  assert.equal(
    refusal({ noChargeFieldId: line('item') }),
    'No charge reads a yes/no field of the line.',
  );
  assert.equal(
    refusal({ percentOffFieldId: line('amount_off') }),
    'Percent off reads a plain number field of the line (no currency or unit).',
  );
  assert.equal(
    refusal({ amountOffFieldId: line('percent_off') }),
    'Amount off reads a money field of the line in the same currency as the amount it prices.',
  );
  assert.equal(
    refusal({ percentOffFieldId: line('amount') }),
    'Each pricing rule reads its own field, other than the amount it prices.',
  );
  assert.equal(
    refusal({}),
    'Choose at least one pricing rule: no charge, percent off or amount off.',
  );
  // Half to even belongs to a priced line only, and a priced line to it.
  const authored = pricedAuthored(['priced_bill']);
  for (const [mutate, message] of [
    [
      (d: Record<string, unknown>) => (d.rounding = 'halfAwayFromZero'),
      'A priced line is rounded half to even.',
    ],
    [
      (d: Record<string, unknown>) => delete d.pricing,
      'Only a priced line is rounded half to even.',
    ],
  ] as const) {
    const copy = structuredClone(authored);
    mutate((copy.derivedDecimals as Record<string, unknown>[])[0]!);
    const bound = bindLineTotals(normalizeApplicationPackage(copy));
    assert.ok(bound.status === 'refused' && bound.message === message, message);
  }
});

test('the approver reads every rule, the rounding, the refusals and that saved documents keep their amounts', () => {
  const before = applyCustomizationPatches(
    firstPartyAuthored,
    [change({ kind: 'changeSet', patches: pricedDocument('priced_bill') })],
    undefined,
    true,
  );
  assert.ok(before.status === 'applied');
  const diff = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: before.authored as never,
    storage: [],
    to: pricedAuthored(['priced_bill']) as never,
  });
  const text = JSON.stringify(diff);
  for (const phrase of [
    'Prices “Amount”',
    '0 when “No charge” is ticked',
    'less the percent in “Percent off” (0 to 100)',
    'less the amount in “Amount off”',
    'rounded once half to even to the currency',
    'a credit line (a negative amount) keeps its sign',
    'A percent outside 0 to 100, a negative amount off or a discount larger than the line is refused when the line is saved.',
    'they cannot be added or changed while lines of this type exist, so every document already saved, issued or posted keeps its amounts.',
  ])
    assert.ok(text.includes(phrase), `the preview does not say ${phrase}`);
});

test('a scripted drafter records the same priced-line change as Customize', async () => {
  const setup = applyCustomizationPatches(
    firstPartyAuthored,
    [change({ kind: 'changeSet', patches: pricedDocument('priced_bill') })],
    undefined,
    true,
  );
  assert.ok(setup.status === 'applied');
  const manual = pricingChange('priced_bill');
  let index = 0;
  const seen: string[] = [];
  const model: DraftingModel = {
    modelId: 'scripted',
    next(request) {
      seen.push(request.system + JSON.stringify(request.tools));
      if (choosesKinds(request))
        return Promise.resolve(kindChoice([manual]) as never);
      index += 1;
      return Promise.resolve({
        text: '',
        toolCalls:
          index === 1
            ? [{ id: 'call-1', input: manual, name: DRAFT_CUSTOMIZATION_TOOL }]
            : [],
      });
    },
  };
  const result = await draftPatchFromRequest(
    model,
    'On priced bill lines, compute the amount as quantity times unit price, nothing when No charge is ticked, less Percent off, then less Amount off.',
    customizationTargets(normalizeApplicationPackage(setup.authored)),
  );
  assert.ok(result.status === 'parsed', JSON.stringify(result));
  assert.ok(
    seen.some((text) => text.includes('percentOffFieldId')),
    'the drafter is not offered the pricing member',
  );
  assert.deepEqual(result.patch, CustomizationPatchSchema.parse(manual));
  const drafted = applyCustomizationPatches(setup.authored, [result.patch]);
  const typed = applyCustomizationPatches(setup.authored, [
    CustomizationPatchSchema.parse(manual),
  ]);
  assert.ok(drafted.status === 'applied' && typed.status === 'applied');
  assert.deepEqual(drafted.authored, typed.authored);
});
