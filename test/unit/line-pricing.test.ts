/**
 * BILLING-RULES-REDO-1: pricing rules on a priced line (line-pricing.ts),
 * declared through the existing Customize member `addDerivedValue`, so the
 * scripted drafter and the manual Customize path record the same change. The
 * pure rules, the binder's refusals, the pinned contract, its reader rung and
 * the approver's preview. The posting reconciliation is in
 * test/postgres/line-pricing-posting.test.ts.
 */
import assert from 'node:assert/strict';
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
  priceLine,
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
  // Never clamped, never guessed: these leave the amount blank.
  assert.equal(price(null, { [p]: '10' }), null);
  assert.equal(price('10', { [p]: '100.01' }), null);
  assert.equal(price('10', { [p]: '-1' }), null);
  assert.equal(price('10', { [a]: '-0.01' }), null);
  assert.equal(price('10', { [a]: '10.01' }), null);
  assert.equal(price('10', { [p]: '50', [a]: '5.01' }), null);
  assert.equal(price('-10', {}), null);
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
    { kind: 'absent' },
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

test('the approver reads every rule, the rounding and that issued documents keep their amounts', () => {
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
    'Documents already issued keep their amounts.',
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
