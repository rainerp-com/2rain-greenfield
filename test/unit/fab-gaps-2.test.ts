/**
 * FAB-GAPS-2: three generic Customize blocks the fabrication-project audit
 * found missing (docs/execution/audits/FAB-PROJECT-GAPS.md rows 5, 11, 12).
 *
 * - Row 5, DIVIDE: a derived value may divide. Exact decimal division,
 *   rounded once (half away from zero) to the quotient's declared places; a
 *   zero divisor leaves the value empty, never an error or an infinity;
 *   money / money is a number, money / number is money.
 * - Row 11, LINK LATER ON LINES: an optional link on the lines of a line
 *   table the owner built, after publish, by the record-type rule.
 * - Row 12, DECIDE WITHOUT LINES: a customer approve/decline link on a record
 *   with no line table locks the record to its first state, which is the
 *   compiler's real requirement (an approved version cannot change).
 *
 * Silent-harm claims carry expected-red controls
 * (test/evidence/FAB-GAPS-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  bindLineTotals,
  evaluateDerivedField,
  exactOf,
  exactQuotient,
  quotientType,
  canonicalDecimalText,
} from '../../packages/canonical-model/src/line-totals.js';
import {
  declaresDivision,
  DIVISION_OPERATION_READER,
} from '../../packages/canonical-model/src/derived-division.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { customerDecisionRefusal } from '../../packages/compiler/src/documents.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  checkCreateTimeLinks,
  linkableLaterTypes,
  parseCustomizationPatch,
  renderReleaseDiff,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Record<string, unknown>;
type Json = Record<string, unknown>;

const quotient = (left: string, right: string, scale: number) => {
  const result = exactQuotient(exactOf(left)!, exactOf(right)!, scale);
  return result && canonicalDecimalText(result.coefficient, result.scale);
};

// ------------------------------------------------------------- row 5: divide

test('a quotient is exact and rounded once, half away from zero, to its declared places', () => {
  assert.equal(quotient('2', '3', 2), '0.67');
  assert.equal(quotient('100', '3', 2), '33.33');
  assert.equal(quotient('150', '7', 2), '21.43');
  assert.equal(quotient('1', '8', 2), '0.13');
  assert.equal(quotient('-1', '8', 2), '-0.13');
  assert.equal(quotient('1', '-8', 2), '-0.13');
  assert.equal(quotient('-1', '-8', 2), '0.13');
  assert.equal(quotient('0.5', '0.25', 0), '2');
  assert.equal(quotient('7.5', '2.5', 4), '3');
  assert.equal(quotient('0', '9', 2), '0');
  assert.equal(quotient('1', '3', 0), '0');
  assert.equal(quotient('2', '3', 0), '1');
  // Many places, no float anywhere.
  assert.equal(quotient('1', '7', 18), '0.142857142857142857');
  assert.equal(
    quotient('12345678901234567890.12', '0.03', 2),
    '411522630041152263004',
  );
});

test('a zero divisor leaves the value empty, never an error or an infinity', () => {
  assert.equal(quotient('5', '0', 2), null);
  assert.equal(quotient('0', '0', 2), null);
  assert.equal(quotient('5', '0.00', 2), null);
  const field = {
    expression: {
      kind: 'arithmetic',
      operator: 'divide',
      left: { kind: 'field', fieldId: 'a' },
      right: { kind: 'field', fieldId: 'b' },
      scale: 2,
      rounding: 'halfAwayFromZero',
    },
    precision: 12,
    scale: 2,
  } as const;
  // FORMULAS-1: empty, and it says why.
  assert.deepEqual(evaluateDerivedField(field, { a: '5', b: '0' }), {
    kind: 'absent',
    why: 'dividedByNothing',
  });
  assert.deepEqual(evaluateDerivedField(field, { a: '100', b: '3' }), {
    kind: 'value',
    value: '33.33',
    coefficient: 3333n,
  });
  // Nested: (earned / planned at 4 places) x 100, rounded to 2 for the value.
  const percent = {
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { ...field.expression, scale: 4 },
      right: { kind: 'decimalLiteral', value: '100' },
    },
    precision: 12,
    scale: 2,
  } as const;
  assert.equal(
    evaluateDerivedField(percent, { a: '1', b: '3' }).kind === 'value' &&
      (evaluateDerivedField(percent, { a: '1', b: '3' }) as { value: string })
        .value,
    '33.33',
  );
  assert.deepEqual(evaluateDerivedField(percent, { a: '1', b: '0' }), {
    kind: 'absent',
    why: 'dividedByNothing',
  });
});

test('money and units: money / money is a number, money / number is money, a number cannot be divided by money', () => {
  const number = { precision: 12, scale: 2, currency: null, unit: null };
  const cad = { precision: 18, scale: 2, currency: 'stored:cur', unit: null };
  const other = { ...cad, currency: 'stored:other' };
  const hours = { precision: 12, scale: 2, currency: null, unit: 'u:h' };
  const metres = { ...hours, unit: 'u:m' };
  assert.deepEqual(quotientType(cad, cad, 4), {
    precision: 22,
    scale: 4,
    currency: null,
    unit: null,
  });
  assert.equal(
    (quotientType(cad, number, 2) as { currency: string }).currency,
    'stored:cur',
  );
  assert.equal(
    (quotientType(cad, hours, 2) as { currency: string }).currency,
    'stored:cur',
  );
  assert.deepEqual(quotientType(hours, hours, 2), {
    precision: 14,
    scale: 2,
    currency: null,
    unit: null,
  });
  assert.equal(
    (quotientType(hours, number, 2) as { unit: string }).unit,
    'u:h',
  );
  assert.equal(
    quotientType(cad, other, 2),
    'Divide amounts of the same currency, read through the same field.',
  );
  assert.equal(
    quotientType(number, cad, 2),
    'A number or quantity cannot be divided by money.',
  );
  assert.equal(
    quotientType(number, hours, 2),
    'A number cannot be divided by a quantity.',
  );
  assert.equal(
    quotientType(hours, metres, 2),
    'Divide quantities of the same unit.',
  );
});

const derivedTotal = (expression: unknown, scale = 2): unknown => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: `${NS}:entity.custom_job`,
  value: { kind: 'derivedTotal', label: 'Ratio', expression, scale },
});
const jobType = {
  kind: 'addRecordType',
  label: 'Job',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Earned', type: 'decimal', scale: 2, required: true },
    { label: 'Planned', type: 'decimal', scale: 2, required: true },
    { label: 'Ratio stored', type: 'decimal', scale: 2 },
  ],
};
const field = (local: string) => ({
  kind: 'field',
  fieldId: `${NS}:field.custom_job_${local}`,
});
const divide = (scale?: number) => ({
  kind: 'arithmetic',
  operator: 'divide',
  left: field('earned'),
  right: field('planned'),
  ...(scale === undefined ? {} : { scale }),
});
const applyChain = (...members: unknown[]) => {
  const chain = members.map((member) => {
    const parsed = parseCustomizationPatch(member);
    assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return (parsed as { patch: CustomizationPatch }).patch;
  });
  return applyCustomizationPatches(base, chain);
};

test('Customize places a division with its places: the value’s own when it is the whole value, the value’s places plus the power of ten of a literal multiplier inside an expression', () => {
  const whole = applyChain(jobType, derivedTotal(divide()));
  assert.equal(whole.status, 'applied', JSON.stringify(whole));
  const placed = (
    (whole as { authored: Json }).authored.derivedTotals as Json[]
  )[0]!;
  assert.deepEqual(placed.expression, {
    ...divide(2),
    rounding: 'halfAwayFromZero',
  });
  const nested = applyChain(
    jobType,
    derivedTotal({
      kind: 'arithmetic',
      operator: 'multiply',
      left: divide(),
      right: { kind: 'decimalLiteral', value: '100' },
    }),
  );
  const inner = (
    ((nested as { authored: Json }).authored.derivedTotals as Json[])[0]!
      .expression as Json
  ).left as Json;
  assert.equal(inner.scale, 4);
  // Only a division takes places.
  assert.equal(
    parseCustomizationPatch(
      derivedTotal({ ...divide(2), operator: 'multiply' }),
    ).status,
    'invalid',
  );
  // The preview names the rounding and the empty case.
  const diff = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: (applyChain(jobType) as { authored: Json }).authored as never,
    storage: [],
    to: (whole as { authored: Json }).authored as never,
  }).text;
  assert.match(
    diff,
    /“Earned” ÷ “Planned”, rounded half away from zero to 2 decimal places; empty when “Planned” is zero/u,
  );
});

test('a release that divides takes the division rung; one that does not keeps its floor', () => {
  const whole = applyChain(jobType, derivedTotal(divide()));
  const authored = (whole as { authored: Json }).authored;
  assert.equal(declaresDivision(authored), true);
  assert.deepEqual(postingOperationReaderFloors(authored), [
    DIVISION_OPERATION_READER,
  ]);
  assert.ok(DIVISION_OPERATION_READER <= OPERATION_READER_MAXIMUM);
  const plain = applyChain(
    jobType,
    derivedTotal({ ...divide(), operator: 'multiply' }),
  );
  assert.equal(declaresDivision((plain as { authored: Json }).authored), false);
});

// ------------------------------------------------ row 11: link later on lines

test('an optional link on the lines of a line table the owner built is accepted after publish; a required one is refused', () => {
  const published = applyChain({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLineTable',
        entity: `${NS}:entity.custom_job`,
        label: 'Phases',
        fields: [{ label: 'Phase', type: 'text' }],
      },
    ],
  });
  assert.equal(published.status, 'applied');
  const authored = (published as { authored: Json }).authored;
  const lines = `${NS}:entity.custom_job_lines`;
  assert.ok(linkableLaterTypes(authored).has(lines));
  const link = (required: boolean) =>
    parseCustomizationPatch({
      kind: 'addLink',
      entity: lines,
      label: 'Foreman',
      target: `${NS}:entity.party`,
      required,
    }) as { patch: CustomizationPatch };
  assert.equal(
    checkCreateTimeLinks(link(false).patch, [], linkableLaterTypes(authored)),
    null,
  );
  assert.equal(
    checkCreateTimeLinks(link(true).patch, [], linkableLaterTypes(authored))
      ?.missingCapability,
    'a required link on a published record type',
  );
  // Built-in record types stay refused.
  assert.equal(
    checkCreateTimeLinks(
      parseCustomizationPatch({
        kind: 'addLink',
        entity: `${NS}:entity.party`,
        label: 'Foreman',
        target: `${NS}:entity.party`,
      }).status === 'parsed'
        ? (
            parseCustomizationPatch({
              kind: 'addLink',
              entity: `${NS}:entity.party`,
              label: 'Foreman',
              target: `${NS}:entity.party`,
            }) as { patch: CustomizationPatch }
          ).patch
        : (assert.fail('parse') as never),
      [],
      linkableLaterTypes(authored),
    )?.missingCapability,
    'links on a published record type',
  );
});

// ------------------------------------------- row 12: decide on a lineless record

const quote = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Estimate',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: `${NS}:entity.custom_estimate`,
      label: 'Customer',
      target: `${NS}:entity.party`,
      required: true,
      recipientScope: 'tenantShared',
    },
    {
      kind: 'declareLifecycle',
      entity: `${NS}:entity.custom_estimate`,
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Sent' },
        { label: 'Accepted' },
        { label: 'Declined' },
      ],
      transitions: [
        { label: 'Send', from: 'Draft', to: 'Sent' },
        { label: 'Accept', from: 'Sent', to: 'Accepted' },
        { label: 'Decline', from: 'Sent', to: 'Declined' },
        { label: 'Reopen', from: 'Sent', to: 'Draft' },
      ],
    },
  ],
};
const decide = (approve: string, decline: string) => ({
  kind: 'declareCustomerLink',
  schemaVersion: 'northstar.customer-link/v1',
  definitionId: `${NS}:customer_link.custom_estimate_decide`,
  label: 'Estimate',
  entityId: `${NS}:entity.custom_estimate`,
  contactRelationId: `${NS}:relation.custom_estimate_customer`,
  maximumLifetimeHours: 24,
  purpose: {
    kind: 'decide',
    templateId: `${NS}:template.custom_estimate`,
    revisionId: `${NS}:revision.custom_estimate_1`,
    disclosedFieldIds: [`${NS}:field.custom_estimate_name`],
    includeCompanyName: true,
    approveOperationId: `${NS}:operation.custom_estimate_action_${approve}`,
    declineOperationId: `${NS}:operation.custom_estimate_action_${decline}`,
  },
});

test('a decide link on a record with no line table locks the record to its first state, as the compiler requires', () => {
  const before = applyChain(quote);
  const definition = (before as { authored: Json }).authored;
  const update = (authored: Json) =>
    (authored.operations as Json[]).find(
      (o) => o.operationId === `${NS}:operation.custom_estimate_update`,
    )!;
  // Without the link the record is editable in every state, and the
  // compiler's rule refuses a decision on it.
  assert.equal(update(definition).precondition, undefined);
  const normalized = (authored: Json) =>
    normalizeApplicationPackage(authored) as unknown as Parameters<
      typeof customerDecisionRefusal
    >[0];
  const ops = [
    `${NS}:operation.custom_estimate_action_accept`,
    `${NS}:operation.custom_estimate_action_decline`,
  ] as const;
  assert.match(
    String(
      customerDecisionRefusal(
        normalized(definition),
        `${NS}:entity.custom_estimate`,
        ops,
      ),
    ),
    /A customer decision needs two different ordinary moves/u,
  );
  const after = applyChain(quote, decide('accept', 'decline'));
  assert.equal(after.status, 'applied', JSON.stringify(after));
  const locked = (after as { authored: Json }).authored;
  assert.equal(
    ((update(locked).precondition as Json).value as Json).value,
    `${NS}:state.custom_estimate_draft`,
  );
  assert.equal(
    customerDecisionRefusal(
      normalized(locked),
      `${NS}:entity.custom_estimate`,
      ops,
    ),
    null,
  );
});

test('a decision that returns the record to its first state is refused in a plain sentence', () => {
  const refused = applyChain(quote, decide('accept', 'reopen'));
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { message: string }).message,
    'A customer decision locks the record once decided, so it can be changed only while “Draft”. Choose moves that leave “Draft” for another state; “Reopen” returns to it.',
  );
});

// ------------------------------------------------------------ screen forms

test('the "Divide one value by another" form drafts a derived total, as a percent too, and refuses in sentences', () => {
  const decimal = (currency: string | null) => ({
    kind: 'decimal' as const,
    precision: 18,
    scale: 2,
    currency,
    unit: null,
  });
  const target = {
    entityId: `${NS}:entity.custom_project`,
    label: 'Project',
    operationIds: [],
    fields: [
      {
        fieldId: `${NS}:field.custom_project_price`,
        label: 'Price',
        valueType: decimal('stored:currency'),
      },
      {
        fieldId: `${NS}:field.custom_project_percent`,
        label: 'Percent',
        valueType: decimal(null),
      },
    ],
    totals: [
      {
        fieldId: `${NS}:field.custom_project_earned_hours`,
        label: 'Earned hours',
        valueType: decimal(null),
      },
      {
        fieldId: `${NS}:field.custom_project_planned_hours`,
        label: 'Planned hours',
        valueType: decimal(null),
      },
    ],
  };
  const form = (overrides: Record<string, string>) =>
    patchFromForm(
      {
        action: 'draft',
        kind: 'addRatio',
        entity: target.entityId,
        label: 'Percent done',
        numerator: `${NS}:field.custom_project_earned_hours`,
        denominator: `${NS}:field.custom_project_planned_hours`,
        places: '1',
        ...overrides,
      },
      target,
    );
  const percent = form({ percent: 'on' });
  assert.deepEqual(percent, {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: target.entityId,
    value: {
      kind: 'derivedTotal',
      label: 'Percent done',
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: {
          kind: 'arithmetic',
          operator: 'divide',
          left: { kind: 'value', label: 'Earned hours' },
          right: { kind: 'value', label: 'Planned hours' },
          scale: 3,
        },
        right: { kind: 'decimalLiteral', value: '100' },
      },
      scale: 1,
    },
  });
  assert.equal(parseCustomizationPatch(percent).status, 'parsed');
  assert.throws(
    () =>
      form({
        numerator: `${NS}:field.custom_project_percent`,
        denominator: `${NS}:field.custom_project_price`,
      }),
    /A number or quantity cannot be divided by money\./u,
  );
  assert.throws(
    () =>
      form({
        numerator: `${NS}:field.custom_project_price`,
        denominator: `${NS}:field.custom_project_percent`,
        percent: 'on',
      }),
    /A percent divides like by like/u,
  );
  assert.throws(() => form({ places: '9' }), /from 0 to 6 decimal places/u);
});

test('the "Add a link" form drafts an optional link on a record type or its lines', () => {
  assert.deepEqual(
    patchFromForm({
      action: 'draft',
      kind: 'addLink',
      entity: `${NS}:entity.custom_job_lines`,
      label: ' Foreman ',
      target: `${NS}:entity.party`,
    }),
    {
      kind: 'addLink',
      entity: `${NS}:entity.custom_job_lines`,
      label: 'Foreman',
      target: `${NS}:entity.party`,
    },
  );
});

// ------------------------------------------------------------ fix round 1

const EARNED = '4937.99';
const PLANNED = '40000';
const percentOf = (expression: unknown, scale: number): string | null => {
  const outcome = evaluateDerivedField(
    { expression, precision: 12, scale } as never,
    { a: EARNED, b: PLANNED },
  );
  return outcome.kind === 'value' ? String(outcome.value) : null;
};
const ab = (scale?: number) => ({
  kind: 'arithmetic',
  operator: 'divide',
  left: { kind: 'field', fieldId: 'a' },
  right: { kind: 'field', fieldId: 'b' },
  ...(scale === undefined ? {} : { scale }),
});
const times100 = (inner: unknown) => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left: inner,
  right: { kind: 'decimalLiteral', value: '100' },
});
const placedExpression = (applied: unknown) =>
  (
    ((applied as { authored: Json }).authored.derivedTotals as Json[])[0]!
      .expression as Json
  ).left as Json;

test('earned / planned x 100 at 2 places is 12.34 on the hand, drafter and form paths (6 places first would give 12.35)', () => {
  // Control: the old nested default, six places, rounds twice.
  assert.equal(percentOf(times100(ab(6)), 2), '12.35');
  // Hand path: scale omitted on the nested division.
  const hand = applyChain(jobType, derivedTotal(times100(divide())));
  assert.equal(hand.status, 'applied', JSON.stringify(hand));
  const handInner = placedExpression(hand);
  assert.equal(handInner.scale, 4);
  assert.equal(
    percentOf(times100({ ...ab(), scale: handInner.scale }), 2),
    '12.34',
  );
  // Drafter path: the drafter's JSON, parsed first, then placed.
  const drafted = applyChain(
    jobType,
    JSON.parse(JSON.stringify(derivedTotal(times100(divide())))),
  );
  assert.equal(placedExpression(drafted).scale, 4);
  // A bigger multiplier keeps its power of ten.
  const thousand = applyChain(
    jobType,
    derivedTotal({
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'decimalLiteral', value: '1000' },
      right: divide(),
    }),
  );
  assert.equal(
    (
      (
        ((thousand as { authored: Json }).authored.derivedTotals as Json[])[0]!
          .expression as Json
      ).right as Json
    ).scale,
    5,
  );
  // Form path: 2 places as a percent keeps 4 places in the quotient.
  const target = {
    entityId: `${NS}:entity.custom_job`,
    label: 'Job',
    operationIds: [],
    fields: ['earned', 'planned'].map((local) => ({
      fieldId: `${NS}:field.custom_job_${local}`,
      label: local,
      valueType: {
        kind: 'decimal' as const,
        precision: 18,
        scale: 2,
        currency: null,
        unit: null,
      },
    })),
  };
  const formPatch = patchFromForm(
    {
      action: 'draft',
      kind: 'addRatio',
      entity: target.entityId,
      label: 'Percent done',
      numerator: `${NS}:field.custom_job_earned`,
      denominator: `${NS}:field.custom_job_planned`,
      places: '2',
      percent: 'on',
    },
    target,
  );
  const formApplied = applyChain(jobType, formPatch);
  assert.equal(formApplied.status, 'applied', JSON.stringify(formApplied));
  const formInner = placedExpression(formApplied);
  assert.equal(formInner.scale, handInner.scale);
  assert.equal(
    percentOf(times100({ ...ab(), scale: formInner.scale }), 2),
    '12.34',
  );
});

test('the binder refuses a nested quotient that would round twice, in a plain sentence', () => {
  const bound = (scale: number | undefined) => {
    const applied = applyChain(jobType, {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: `${NS}:entity.custom_job`,
      value: {
        kind: 'derived',
        fieldId: `${NS}:field.custom_job_ratio_stored`,
        expression: times100(scale === undefined ? divide() : divide(scale)),
      },
    });
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    return bindLineTotals(
      normalizeApplicationPackage(
        (applied as { authored: Json }).authored,
      ) as never,
    );
  };
  assert.equal(
    bound(undefined).status,
    'bound',
    JSON.stringify(bound(undefined)),
  );
  assert.equal(bound(4).status, 'bound');
  const refused = bound(6);
  assert.equal(refused.status, 'refused');
  assert.match(
    (refused as { message: string }).message,
    /A division is rounded once: a division inside a larger expression keeps no more than 4 decimal places here/u,
  );
});

test('the preview says a decided record can then be changed only in its first state', () => {
  const before = applyChain(quote);
  const after = applyChain(quote, decide('accept', 'decline'));
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: (before as { authored: Json }).authored as never,
    storage: [],
    to: (after as { authored: Json }).authored as never,
  }).text;
  assert.match(text, /Estimate can then be changed only while Draft\./u);
});

test('the "Divide one value by another" form offers money whose currency is a stored field, and derived totals', () => {
  const money = (currency: string) => ({
    kind: 'decimal' as const,
    precision: 18,
    scale: 2,
    currency,
    unit: null,
  });
  const entityId = `${NS}:entity.custom_project`;
  const target = {
    entityId,
    label: 'Project',
    operationIds: [],
    fields: [],
    ratioOperands: [
      {
        fieldId: `${NS}:field.custom_project_contract_price`,
        label: 'Contract price',
        valueType: money('stored:currency'),
        total: false,
      },
      {
        fieldId: `${NS}:field.custom_project_budget`,
        label: 'Budget',
        valueType: money('stored:currency'),
        total: true,
      },
      {
        fieldId: `${NS}:field.custom_project_other`,
        label: 'Other',
        valueType: money('stored:other'),
        total: false,
      },
    ],
  };
  const form = (numerator: string, denominator: string, extra = {}) =>
    patchFromForm(
      {
        action: 'draft',
        kind: 'addRatio',
        entity: entityId,
        label: 'Margin',
        numerator: `${NS}:field.custom_project_${numerator}`,
        denominator: `${NS}:field.custom_project_${denominator}`,
        places: '2',
        ...extra,
      },
      target,
    ) as { value: { expression: Json } };
  // Same currency binding: money / money is a number, and may be a percent.
  const percent = form('contract_price', 'budget', { percent: 'on' });
  assert.deepEqual((percent.value.expression.left as Json).right, {
    kind: 'value',
    label: 'Budget',
  });
  assert.equal(parseCustomizationPatch(percent).status, 'parsed');
  // Different currency bindings are refused in a sentence.
  assert.throws(
    () => form('contract_price', 'other'),
    /Divide amounts of the same currency, read through the same field\./u,
  );
});
