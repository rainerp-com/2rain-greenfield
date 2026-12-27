/**
 * LINE-TOTALS slice 1 (ADR-0094): the evaluator (the one rounding site), the
 * binder's compile refusals and the compiled contracts and floors. Each
 * refusal names the one check whose removal reds it (rule 8;
 * test/evidence/LINE-TOTALS-s1.expected-red.json lists them).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalize,
  invalidQuantityEntry,
  normalizeApplicationPackage,
  quantityCatalogProblem,
  VersionedAuthoredApplicationPackageSchema,
} from '../../packages/canonical-model/src/index.js';
import { quantityStorageProblem } from '../../packages/compiler/src/quantity-storage.js';
import { releaseVerificationBinding } from '../../packages/postgres-provider/src/release-verification-service.js';
import {
  cut,
  measuredFixture,
  measuredTemplateFixture,
  visit,
} from '../helpers/measured-entry-fixture.js';
import {
  bindLineTotals,
  evaluateDerivedField,
  LINE_TOTALS_OPERATION_READER,
  ROLLUP_QUERY_READER,
  type CompiledDerivedField,
  type DerivedTerm,
} from '../../packages/canonical-model/src/line-totals.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { editorFieldsToSave } from '../../apps/web/src/document-editor.js';
import { withoutBooks } from '../helpers/application-before-stock-count-workflow.js';
import {
  AMOUNT,
  amountDerivation,
  CONTRACT,
  compileRental,
  h,
  l,
  LINES,
  NS,
  PARENT,
  patchedAuthored,
  rateNonNegative as rateRule,
  rentalContractAuthored,
  TOTAL,
  totalRollup,
  variantAuthored,
  type Authored,
} from '../helpers/line-totals-fixture.js';

const f = (fieldId: string): DerivedTerm => ({ kind: 'field', fieldId });
const lit = (value: string): DerivedTerm => ({ kind: 'decimalLiteral', value });
const op = (
  operator: 'add' | 'subtract' | 'multiply',
  left: DerivedTerm,
  right: DerivedTerm,
): DerivedTerm => ({ kind: 'arithmetic', operator, left, right });
const field = (
  expression: DerivedTerm,
  extra: Partial<CompiledDerivedField> = {},
): CompiledDerivedField => ({
  classification: 'INTERNAL',
  fieldId: AMOUNT,
  precision: 18,
  scale: 2,
  rounding: 'halfAwayFromZero',
  expression,
  ...extra,
});
const amountExpression = amountDerivation.expression as DerivedTerm;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rateNonNegative = rateRule as any;

test('LINE-TOTALS-s1 evaluator: 1.5 x 0.33 = 0.495 stores 0.50, rounded half away from zero', () => {
  const outcome = evaluateDerivedField(field(op('multiply', f('a'), f('b'))), {
    a: '1.5',
    b: '0.33',
  });
  assert.deepEqual(
    outcome,
    { kind: 'value', value: '0.5', coefficient: 50n },
    'a half-way amount was not rounded away from zero',
  );
});

test('LINE-TOTALS-s1 evaluator: -0.125 stores -0.13, away from zero on the negative side', () => {
  const outcome = evaluateDerivedField(
    field(op('multiply', f('a'), lit('1'))),
    { a: '-0.125' },
  );
  assert.deepEqual(
    outcome,
    { kind: 'value', value: '-0.13', coefficient: -13n },
    'a negative half-way amount was not rounded away from zero',
  );
});

test('LINE-TOTALS-s1 evaluator: 1 x 10.00 x (1 - 12.5 x 0.01) = 8.75', () => {
  const outcome = evaluateDerivedField(field(amountExpression), {
    [l('days')]: '1',
    [l('daily_rate')]: '10.00',
    [l('discount')]: '12.5',
  });
  assert.equal(
    outcome.kind === 'value' && outcome.value,
    '8.75',
    'the discount term was not subtracted exactly',
  );
});

test('LINE-TOTALS-s1 evaluator: a blank discount is priced by absentAs, and an absent operand makes the amount absent', () => {
  const values = { [l('days')]: '2', [l('daily_rate')]: '10' };
  const priced = evaluateDerivedField(
    field(amountExpression, { absentAs: { [l('discount')]: '0' } }),
    values,
  );
  assert.equal(
    priced.kind === 'value' && priced.value,
    '20',
    'a blank discount was not priced by its absence default',
  );
  assert.deepEqual(evaluateDerivedField(field(amountExpression), values), {
    kind: 'absent',
  });
  assert.deepEqual(
    evaluateDerivedField(
      field(amountExpression, { absentAs: { [l('discount')]: '0' } }),
      { [l('days')]: '2' },
    ),
    { kind: 'absent' },
  );
});

test('LINE-TOTALS-s1 evaluator: an amount whose integer part does not fit the target precision overflows by name', () => {
  assert.deepEqual(
    evaluateDerivedField(field(op('multiply', f('a'), f('b'))), {
      a: '999999999',
      b: '999999999',
    }),
    { kind: 'overflow' },
    'an overflowing amount was not refused',
  );
  assert.equal(
    evaluateDerivedField(field(op('multiply', f('a'), f('b'))), {
      a: '99999999',
      b: '99999999',
    }).kind,
    'value',
  );
});

// ---------------------------------------------------------------------------
// The binder and the compiler
// ---------------------------------------------------------------------------

function bind(authored: Authored) {
  return bindLineTotals(normalizeApplicationPackage(authored));
}
/** The binder refuses with exactly `message`; `reason` is the declared red. */
function refuses(authored: Authored, message: string | RegExp, reason: string) {
  const bound = bind(authored);
  assert.equal(bound.status, 'refused', reason);
  const actual = bound.status === 'refused' ? bound.message : '';
  if (typeof message === 'string') assert.equal(actual, message, reason);
  else assert.match(actual, message, reason);
}
const withDerivation = (authored: Authored, expression: DerivedTerm) => {
  const declaration: Authored = { ...amountDerivation, expression };
  delete declaration.absentAs;
  authored.derivedDecimals = [declaration];
  return authored;
};

test('LINE-TOTALS-s1 binder: the rental fixture binds a derived amount, an on-read total and a create-only currency', () => {
  const bound = bind(rentalContractAuthored());
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  assert.deepEqual(
    bound.binding.derived.get(LINES)?.map(({ fieldId }) => fieldId),
    [AMOUNT],
  );
  assert.deepEqual(bound.binding.rollups.get(CONTRACT), [
    {
      fieldId: TOTAL,
      lineEntityId: LINES,
      relationId: `${NS}:relation.custom_rental_contract_lines_parent`,
      aggregandFieldId: AMOUNT,
      precision: 22,
      scale: 2,
      lineQueryId: `${NS}:query.custom_rental_contract_lines_list`,
    },
  ]);
  assert.deepEqual(bound.binding.createOnly.get(CONTRACT), [h('currency')]);
});

test('LINE-TOTALS-s1 binder: money times money refuses', () => {
  refuses(
    withDerivation(
      rentalContractAuthored(),
      op('multiply', f(l('daily_rate')), f(l('daily_rate'))),
    ),
    'Money cannot be multiplied by money.',
    'money times money was admitted',
  );
});

const quantities = [
  { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
  { label: 'Crew hours', type: 'quantity', scale: 2, unit: 'h' },
  {
    label: 'List price',
    type: 'money',
    currency: { kind: 'fixed', code: 'USD' },
  },
];
const variant = () => {
  const authored = variantAuthored(quantities);
  const injected = rentalContractAuthored();
  for (const key of ['createOnlyFields', 'rollups', 'formulaRules'])
    authored[key] = injected[key];
  return authored;
};

test('LINE-TOTALS-s1 binder: a quantity with a unit times a quantity with a unit refuses', () => {
  refuses(
    withDerivation(
      variant(),
      op('multiply', f(l('hours')), f(l('crew_hours'))),
    ),
    'A quantity cannot be multiplied by a quantity.',
    'a quantity times a quantity was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a quantity with a unit times a header-currency rate is admitted (currency x unit)', () => {
  const bound = bind(
    withDerivation(
      variant(),
      op('multiply', f(l('hours')), f(l('daily_rate'))),
    ),
  );
  assert.equal(bound.status, 'bound', JSON.stringify(bound));
});

test('LINE-TOTALS-s1 binder: a fixed-USD price under a header-currency amount refuses', () => {
  refuses(
    withDerivation(variant(), op('multiply', f(l('days')), f(l('list_price')))),
    'The derivation and its target read their currency through the same field.',
    'a fixed-currency price was admitted under a header-currency amount',
  );
});

test('LINE-TOTALS-s1 binder: an operand that is a total refuses (X12 admits another derived value of the row)', () => {
  refuses(
    withDerivation(
      rentalContractAuthored(),
      op('multiply', f(TOTAL), f(l('daily_rate'))),
    ),
    'A stored derived value cannot read a total; compute it as a derived total of the record instead.',
    'a total operand was admitted',
  );
});

const FROZEN =
  'The currency field this value reads must be declared create-only and required.';

test('LINE-TOTALS-s1 binder: a header currency that is not create-only refuses', () => {
  refuses(
    rentalContractAuthored({ createOnly: false }),
    FROZEN,
    'a currency that is not create-only was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a header currency that is not required refuses', () => {
  const optional = rentalContractAuthored();
  optional.fields.find(
    (entry: { fieldId: string }) => entry.fieldId === h('currency'),
  ).presence = 'optional';
  refuses(optional, FROZEN, 'an optional currency was admitted');
});

test('LINE-TOTALS-s1 binder: a total over amounts in a currency other than its header refuses', () => {
  const lineCurrency = variantAuthored([
    { label: 'Line currency', type: 'currency', required: true },
    {
      label: 'Charge',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Line currency' },
    },
  ]);
  const injected = rentalContractAuthored();
  for (const key of ['createOnlyFields', 'derivedDecimals', 'formulaRules'])
    lineCurrency[key] = injected[key];
  lineCurrency.fields.find(
    (entry: { fieldId: string }) => entry.fieldId === l('charge'),
  ).presence = 'required';
  lineCurrency.rollups = [
    { ...totalRollup(1_000), aggregandFieldId: l('charge') },
  ];
  refuses(
    lineCurrency,
    "A total's amounts read their currency from a field of the totalled record, through the totalled relation.",
    'a total over amounts in another currency was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a required derived target refuses', () => {
  const required = rentalContractAuthored();
  required.fields.find(
    (entry: { fieldId: string }) => entry.fieldId === AMOUNT,
  ).presence = 'required';
  refuses(
    required,
    'A derived value is optional: it is absent while an operand is absent.',
    'a required derived target was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a derivation nested deeper than four levels refuses', () => {
  const deep = op(
    'multiply',
    op(
      'multiply',
      op('multiply', op('multiply', f(l('days')), lit('1')), lit('1')),
      lit('1'),
    ),
    f(l('daily_rate')),
  );
  refuses(
    withDerivation(rentalContractAuthored(), deep),
    'Nest a derivation at most four levels deep.',
    'a derivation deeper than four levels was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a validation watching a derived value refuses', () => {
  const watched = rentalContractAuthored();
  watched.formulaRules = [
    ...watched.formulaRules,
    {
      ...rateNonNegative,
      ruleId: `${NS}:validation.custom_rental_contract_lines_amount_nonnegative`,
      fieldAnchors: [AMOUNT],
      predicate: {
        ...rateNonNegative.predicate,
        left: { ...rateNonNegative.predicate.left, fieldId: AMOUNT },
      },
    },
  ];
  refuses(
    watched,
    'Validate the operands of a derived value, not the derived value.',
    'a validation watching a derived value was admitted',
  );
});

test("LINE-TOTALS-s1 binder: a stored total refuses with slice 1's not-yet diagnostic", () => {
  const stored = rentalContractAuthored();
  stored.rollups = [{ ...totalRollup(1_000), materialize: 'stored' }];
  refuses(
    stored,
    /^A stored total is not available yet/u,
    'a stored total was admitted in slice 1',
  );
});

test('LINE-TOTALS-s1 binder: a total whose record and lines differ in company ownership refuses', () => {
  const mixed = rentalContractAuthored();
  mixed.entities.find(
    (entry: { entityId: string }) => entry.entityId === LINES,
  ).companyOwnership = 'tenantShared';
  refuses(
    mixed,
    'A record and the lines it totals have the same company ownership.',
    'a total over lines of another company ownership was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a total wider than 38 digits refuses', () => {
  const wide = rentalContractAuthored();
  wide.fields.find(
    (entry: { fieldId: string }) => entry.fieldId === AMOUNT,
  ).fieldType.precision = 36;
  refuses(
    wide,
    'A total holds at most 38 digits: lower the line maximum or the amount precision.',
    'a total wider than 38 digits was admitted',
  );
});

test('LINE-TOTALS-s1 binder: create-only is refused on a numbered field, a derived value and a total', () => {
  const declare = (
    fieldId: string,
    entityId: string,
    message: string,
    reason: string,
  ) => {
    const authored = rentalContractAuthored();
    authored.createOnlyFields = [
      ...authored.createOnlyFields,
      { schemaVersion: 'v6', fieldId, entityId },
    ];
    refuses(authored, message, reason);
  };
  declare(
    `${NS}:field.sales_order_number`,
    `${NS}:entity.sales_order`,
    'A document number is assigned by the server, so it is not a create-only input.',
    'create-only was admitted on a numbered field',
  );
  declare(
    AMOUNT,
    LINES,
    'A derived value is written by the server, so it is not a create-only input.',
    'create-only was admitted on a derived value',
  );
  declare(
    TOTAL,
    CONTRACT,
    'A total is not a create-only field.',
    'create-only was admitted on a total',
  );
});

// ---------------------------------------------------------------------------
// The compiled contracts, floors and byte identity
// ---------------------------------------------------------------------------

type Compiled = Extract<
  ReturnType<typeof compileRental>,
  { status: 'compiled' }
>;
function compiled(authored: Authored): Compiled {
  const result = compileRental(authored);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? null : result.diagnostics),
  );
  return result;
}
function family(release: Compiled, familyId: string) {
  const reference = release.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  )!;
  return reference;
}
function payload(
  release: Compiled,
  familyId: string,
): {
  operations?: {
    operationId: string;
    inputContract?: Record<string, unknown>;
  }[];
  queries?: { queryId: string; rollups?: unknown }[];
} {
  const reference = family(release, familyId);
  const decode = (hash: string) =>
    JSON.parse(
      new TextDecoder().decode(
        release.bundle.artifacts.find((a) => a.contentHash === hash)!
          .canonicalBytes,
      ),
    ) as Record<string, unknown>;
  const manifest = decode(reference.artifactRoot);
  const chunks =
    (manifest.chunks as { contentHash: string }[] | undefined) ?? [];
  if (!chunks.length) return manifest;
  const parts = chunks.map(({ contentHash }) => decode(contentHash));
  return {
    operations: parts.flatMap((part) => (part.operations as never[]) ?? []),
    queries: parts.flatMap((part) => (part.queries as never[]) ?? []),
  };
}
const contractOf = (release: Compiled, local: string) =>
  payload(release, PROJECTION_FAMILY_IDS.operationCatalog).operations!.find(
    ({ operationId }) =>
      operationId === `${NS}:operation.custom_rental_contract_${local}`,
  )!.inputContract!;

test('LINE-TOTALS-s1 compiler: the line contracts strip and name the derived amount, the header update names its create-only currency, and the get carries the total', () => {
  const release = compiled(withoutBooks(rentalContractAuthored()));
  for (const local of ['lines_create', 'lines_update']) {
    const contract = contractOf(release, local);
    assert.ok(
      !(contract.writableFieldIds as string[]).includes(AMOUNT),
      `the ${local} contract offers the derived amount`,
    );
    assert.deepEqual(
      (contract.derivedFields as { fieldId: string }[]).map((d) => d.fieldId),
      [AMOUNT],
    );
  }
  const update = contractOf(release, 'update');
  assert.ok(
    !(update.writableFieldIds as string[]).includes(h('currency')),
    'the header update offers the create-only currency',
  );
  assert.deepEqual(update.createOnlyFieldIds, [h('currency')]);
  assert.ok(
    (contractOf(release, 'create').writableFieldIds as string[]).includes(
      h('currency'),
    ),
  );
  for (const local of [
    'lines_create',
    'lines_update',
    'lines_archive',
    'lines_restore',
  ])
    assert.deepEqual(contractOf(release, local).totalledRelations, [
      {
        maximumLines: 1_000,
        relationId: `${NS}:relation.custom_rental_contract_lines_parent`,
      },
    ]);
  const get = payload(
    release,
    PROJECTION_FAMILY_IDS.queryCatalog,
  ).queries!.find(
    ({ queryId }) => queryId === `${NS}:query.custom_rental_contract_get`,
  )!;
  assert.equal((get.rollups as { fieldId: string }[])[0]!.fieldId, TOTAL);
  assert.equal(
    family(release, PROJECTION_FAMILY_IDS.operationCatalog)
      .requiredRuntimeCapability.minimumVersion,
    LINE_TOTALS_OPERATION_READER,
  );
  assert.equal(
    family(release, PROJECTION_FAMILY_IDS.queryCatalog)
      .requiredRuntimeCapability.minimumVersion,
    ROLLUP_QUERY_READER,
  );
});

test('LINE-TOTALS-s1 compiler: a release without the keys emits none of them, and one rollup changes the operation and query chunks', () => {
  const plain = compiled(patchedAuthored());
  const operations = payload(plain, PROJECTION_FAMILY_IDS.operationCatalog);
  for (const operation of operations.operations!)
    for (const key of [
      'derivedFields',
      'createOnlyFieldIds',
      'totalledRelations',
    ])
      assert.ok(!(key in (operation.inputContract ?? {})), key);
  assert.ok(
    payload(plain, PROJECTION_FAMILY_IDS.queryCatalog).queries!.every(
      (query) => !('rollups' in query),
    ),
  );
  assert.ok(
    family(plain, PROJECTION_FAMILY_IDS.operationCatalog)
      .requiredRuntimeCapability.minimumVersion < LINE_TOTALS_OPERATION_READER,
  );
  // With one rollup added (and the derivation and currency it needs), the
  // byte-identity checks can see the change.
  const declaring = compiled(rentalContractAuthored({ validations: false }));
  for (const familyId of [
    PROJECTION_FAMILY_IDS.operationCatalog,
    PROJECTION_FAMILY_IDS.queryCatalog,
  ])
    assert.notEqual(
      family(declaring, familyId).artifactRoot,
      family(plain, familyId).artifactRoot,
      `${familyId} did not change`,
    );
});

test('LINE-TOTALS-s1 compiler: money compared with zero alone raises the operation floor; a non-zero bound still refuses', () => {
  const zeroOnly = patchedAuthored();
  zeroOnly.formulaRules = [...(zeroOnly.formulaRules ?? []), rateNonNegative];
  assert.equal(
    family(compiled(zeroOnly), PROJECTION_FAMILY_IDS.operationCatalog)
      .requiredRuntimeCapability.minimumVersion,
    LINE_TOTALS_OPERATION_READER,
  );
  const nonZero = patchedAuthored();
  nonZero.formulaRules = [
    ...(nonZero.formulaRules ?? []),
    {
      ...rateNonNegative,
      predicate: {
        ...rateNonNegative.predicate,
        right: {
          ...rateNonNegative.predicate.right,
          scalar: { ...rateNonNegative.predicate.right.scalar, value: '1' },
        },
      },
    },
  ];
  assert.throws(
    () => compileRental(nonZero),
    /CANON_VALIDATION_BINDING_UNSUPPORTED/u,
    'a non-zero bound on stored-currency money was admitted',
  );
});

// ---------------------------------------------------------------------------
// The document editor's save (ADR-0094 Contract 3)
// ---------------------------------------------------------------------------

/** The operation binding the editor reads, from a compiled input contract. */
function editorOperation(contract: Record<string, unknown>) {
  const fields = contract.fields as { fieldId: string; writable: boolean }[];
  const writable = contract.writableFieldIds as string[];
  return {
    inputFields: fields.filter(
      (field) => field.writable && writable.includes(field.fieldId),
    ),
    ...(contract.derivedFields
      ? { derivedFields: contract.derivedFields as { fieldId: string }[] }
      : {}),
    ...(contract.createOnlyFieldIds
      ? { createOnlyFieldIds: contract.createOnlyFieldIds as string[] }
      : {}),
  };
}
const ids = (fields: readonly { fieldId: string }[]) =>
  fields.map(({ fieldId }) => fieldId);

test('LINE-TOTALS-s1 editor: a saved document saves with its create-only currency frozen and never sent', () => {
  const release = compiled(rentalContractAuthored());
  const header = [{ fieldId: h('name') }, { fieldId: h('currency') }];
  const update = editorOperation(contractOf(release, 'update'));
  assert.deepEqual(
    ids(editorFieldsToSave(header, update, true)),
    [h('name')],
    'a saved document with a create-only currency could not be saved',
  );
  // On create the currency is offered and sent.
  assert.deepEqual(
    ids(
      editorFieldsToSave(
        header,
        editorOperation(contractOf(release, 'create')),
        false,
      ),
    ),
    [h('name'), h('currency')],
  );
});

test('LINE-TOTALS-s1 editor: a derived line amount is shown, never sent', () => {
  const release = compiled(rentalContractAuthored());
  const lineFields = [
    'line_number',
    'item',
    'days',
    'daily_rate',
    'discount',
    'amount',
  ].map((local) => ({ fieldId: l(local) }));
  for (const [local, saved] of [
    ['lines_create', false],
    ['lines_update', true],
  ] as const)
    assert.ok(
      !ids(
        editorFieldsToSave(
          lineFields,
          editorOperation(contractOf(release, local)),
          saved,
        ),
      ).includes(AMOUNT),
      `the editor sent the derived amount on ${local}`,
    );
});

test('LINE-TOTALS-s1 editor: a field missing from the update contract WITHOUT the marker still throws (fail-closed)', () => {
  const release = compiled(rentalContractAuthored());
  const header = [{ fieldId: h('name') }, { fieldId: h('currency') }];
  const unmarked = editorOperation(contractOf(release, 'update'));
  delete (unmarked as { createOnlyFieldIds?: string[] }).createOnlyFieldIds;
  assert.throws(
    () => editorFieldsToSave(header, unmarked, true),
    /Editor field unavailable/u,
    'an unmarked missing field was silently skipped',
  );
});

test('LINE-TOTALS-s1 binder: a totalled relation that a record template fills refuses a maximum below the template bound', () => {
  // A record template creates up to 100 members plus 100 entered lines; its
  // content is tenant data, so the compiler refuses on that bound.
  const normalized = structuredClone(
    normalizeApplicationPackage(rentalContractAuthored({ maximumLines: 199 })),
  ) as unknown as Authored;
  normalized.surfaces = [
    ...normalized.surfaces,
    {
      surfaceId: `${NS}:surface.custom_rental_contract_template_probe`,
      lifecycle: 'active',
      recordTemplateBinding: { body: { parentRelationId: PARENT } },
    },
  ];
  const bound = bindLineTotals(normalized as never);
  assert.equal(
    bound.status === 'refused' && bound.message,
    'A record template can create up to 200 lines, more than this line maximum.',
    'a template larger than the line maximum was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a derivation whose unit differs from its target refuses', () => {
  const units = variantAuthored([
    { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
    { label: 'Billed hours', type: 'quantity', scale: 2, unit: 'h' },
  ]);
  const injected = rentalContractAuthored();
  for (const key of ['createOnlyFields', 'formulaRules'])
    units[key] = injected[key];
  units.derivedDecimals = [
    {
      schemaVersion: 'v6',
      fieldId: l('billed_hours'),
      entityId: LINES,
      expression: op('multiply', f(l('days')), lit('8')),
      rounding: 'halfAwayFromZero',
    },
  ];
  refuses(
    units,
    'The derivation and its target have the same unit.',
    'a unitless derivation was admitted into a quantity with a unit',
  );
});

test('LINE-TOTALS-s1 binder: an absence default must name an operand of its derivation', () => {
  const stray = rentalContractAuthored();
  stray.derivedDecimals = [
    {
      ...amountDerivation,
      absentAs: [{ fieldId: l('item'), value: '0' }],
    },
  ];
  refuses(
    stray,
    'An absence default names one operand of this derivation once.',
    'an absence default on a non-operand was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a total sums a derived value or a required decimal, never an optional one', () => {
  const optional = rentalContractAuthored();
  optional.rollups = [
    { ...totalRollup(1_000), aggregandFieldId: l('daily_rate') },
  ];
  refuses(
    optional,
    'A total sums a derived value or a required stored decimal of its lines.',
    'a total over an optional stored amount was admitted',
  );
});

test('LINE-TOTALS-s1 binder: totals over one relation declare one maximum', () => {
  const two = rentalContractAuthored();
  two.rollups = [
    totalRollup(1_000),
    { ...totalRollup(500), fieldId: h('total_again'), label: 'Total again' },
  ];
  refuses(
    two,
    'Every total over one relation declares the same line maximum.',
    'two maxima on one relation were admitted',
  );
});

test('LINE-TOTALS-s1 binder: a total is authorized only by an unfiltered lines list query', () => {
  const listId = `${NS}:query.custom_rental_contract_lines_list`;
  const filterLines = (queries: { queryId: string; filter: unknown }[]) => {
    const list = queries.find((query) => query.queryId === listId)!;
    list.filter = {
      ...(list.filter as Record<string, unknown>),
      value: false,
    };
    return list;
  };
  const filtered = structuredClone(
    normalizeApplicationPackage(rentalContractAuthored()),
  ) as unknown as Authored;
  filterLines(filtered.queries);
  const refused = bindLineTotals(filtered as never);
  assert.equal(
    refused.status === 'refused' && refused.message,
    'A total is read under an unfiltered list query of its lines, so it never sums a line that query hides.',
    'a total under a filtered lines query was admitted',
  );
  // A filtered list ahead of an unfiltered one: the total binds the
  // unfiltered one, never the first.
  const both = structuredClone(
    normalizeApplicationPackage(rentalContractAuthored()),
  ) as unknown as Authored;
  const unfiltered = structuredClone(
    both.queries.find((query: { queryId: string }) => query.queryId === listId),
  );
  unfiltered.queryId = `${listId}_all`;
  filterLines(both.queries);
  both.queries.push(unfiltered);
  const bound = bindLineTotals(both as never);
  assert.ok(bound.status === 'bound', JSON.stringify(bound));
  assert.equal(
    bound.binding.rollups.get(CONTRACT)?.[0]?.lineQueryId,
    `${listId}_all`,
    'a total under a filtered lines query was admitted',
  );
});

test('LINE-TOTALS-s1 binder: a total needs the lines list query and a direct get to read it', () => {
  const noList = structuredClone(
    normalizeApplicationPackage(rentalContractAuthored()),
  ) as unknown as Authored;
  noList.queries = noList.queries.filter(
    (query: { queryId: string }) =>
      query.queryId !== `${NS}:query.custom_rental_contract_lines_list`,
  );
  const listless = bindLineTotals(noList as never);
  assert.equal(
    listless.status === 'refused' && listless.message,
    "A total is read under its lines' list query, which selects the summed field.",
    'a total with no lines list query was admitted',
  );
  const noGet = structuredClone(
    normalizeApplicationPackage(rentalContractAuthored()),
  ) as unknown as Authored;
  noGet.queries = noGet.queries.filter(
    (query: { queryId: string }) =>
      query.queryId !== `${NS}:query.custom_rental_contract_get`,
  );
  const getless = bindLineTotals(noGet as never);
  assert.equal(
    getless.status === 'refused' && getless.message,
    'A total is read by an active direct get of its record type.',
    'a total with no direct get was admitted',
  );
});

test('LINE-TOTALS-s1 binder: duplicate declarations and a total reusing a field ID refuse', () => {
  const twice = rentalContractAuthored();
  twice.derivedDecimals = [amountDerivation, amountDerivation];
  refuses(twice, 'Derive a field once.', 'a field derived twice was admitted');
  const doubled = rentalContractAuthored();
  doubled.createOnlyFields = [
    ...doubled.createOnlyFields,
    ...doubled.createOnlyFields,
  ];
  refuses(
    doubled,
    'Declare a field create-only once.',
    'a field declared create-only twice was admitted',
  );
  const reused = rentalContractAuthored();
  reused.rollups = [{ ...totalRollup(1_000), fieldId: h('name') }];
  refuses(
    reused,
    'A total has its own field ID, used by nothing else.',
    "a total reusing a stored field's ID was admitted",
  );
});

test('Two independently named record groups compile executed coupled witnesses', () => {
  const { authored, bindings } = measuredFixture();
  const definition = VersionedAuthoredApplicationPackageSchema.parse({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  assert.equal(definition.languageVersion, 'v6');
  const normalized = normalizeApplicationPackage(definition);
  assert.equal(invalidQuantityEntry(normalized), undefined);
  const priced = structuredClone(normalized);
  const fixed = structuredClone(cut);
  delete fixed.owner;
  delete fixed.conversion.ownerRelationId;
  fixed.fixed = {
    unitId: priced.capabilityRequirements[0]!.capabilityId,
    code: 'L',
  };
  Object.assign(priced, { quantityEntries: [fixed] });
  assert.equal(invalidQuantityEntry(priced), undefined);
  const tieredPrice = structuredClone(priced);
  const rule = authored.resolvedValues?.[0];
  assert.ok(rule);
  Object.assign(tieredPrice, {
    resolvedValues: [
      {
        ...rule,
        tiers: {
          ...rule.tiers,
          rows: { ...rule.tiers.rows, quantityFieldId: fixed.fieldId },
        },
      },
    ],
  });
  assert.equal(invalidQuantityEntry(tieredPrice), fixed.fieldId);
  const price = priced.fields.find(
    (f) => f.entity.targetId === cut.entityId && f.fieldId.endsWith('_name'),
  )!;
  Object.assign(price, {
    fieldType: {
      schemaVersion: 'v6',
      kind: 'moneyFieldType',
      precision: 38,
      scale: 2,
      currencyCode: 'CAD',
    },
  });
  Object.assign(priced, {
    derivedDecimals: [
      {
        fieldId: price.fieldId,
        expression: { kind: 'field', fieldId: cut.fieldId },
      },
    ],
  });
  assert.equal(
    invalidQuantityEntry(priced),
    cut.fieldId,
    'a fixed-unit entry fed an amount with no saved price basis',
  );
  const history = measuredFixture(true);
  const before = compileRental(history.authored, history.bindings);
  assert.ok(before.status === 'compiled', JSON.stringify(before.diagnostics));
  assert.equal(
    releaseVerificationBinding(before).plan.scenarios.some(
      (s) => s.kind === 'coupledRecord',
    ),
    false,
  );
  const result = compileRental(authored, bindings, before);
  assert.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
  const payloads = result.bundle.artifacts
    .filter((a) => a.artifactKind === 'projectionChunk')
    .map((a) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)));
  const plan = payloads.find((p) => p.kind === 'verificationPlanPayload');
  const subjects = plan.scenarios
    .filter((s: { kind: string }) => s.kind === 'coupledRecord')
    .map((s: { subjectId: string }) => s.subjectId)
    .sort();
  assert.deepEqual(
    subjects,
    [cut.fieldId, visit.fieldId].sort(),
    'a bound record type lost its executable witness',
  );
  const operations = payloads.find((p) => p.kind === 'operationCatalogPayload');
  const queries = payloads.find((p) => p.kind === 'queryCatalogPayload');
  const storage = payloads.find((p) => p.kind === 'storageTargetPayload');
  assert.equal(quantityCatalogProblem(normalized, operations, queries), false);
  assert.equal(quantityStorageProblem(normalized, storage), false);
  assert.doesNotThrow(() => releaseVerificationBinding(result));
  const forged = structuredClone(queries);
  forged.queries.find(
    (q: { queryId: string }) => q.queryId === cut.conversion.queryId,
  ).permissionId = forged.queries.find(
    (q: { queryId: string }) => q.queryId === cut.unit.queryId,
  ).permissionId;
  assert.equal(
    quantityCatalogProblem(normalized, operations, forged),
    true,
    'a substituted catalogue grant was admitted',
  );
  const shared = structuredClone(storage);
  delete shared.entities.find(
    (e: { entityId: string }) => e.entityId === cut.conversion.entityId,
  ).legalEntity;
  assert.equal(
    quantityStorageProblem(normalized, shared),
    true,
    'company-owned rules lost their storage scope',
  );
  const missing = structuredClone(result);
  const artifact = missing.bundle.artifacts.find(
    (a) =>
      a.artifactKind === 'projectionChunk' &&
      JSON.parse(new TextDecoder().decode(a.canonicalBytes)).kind ===
        'verificationPlanPayload',
  )!;
  const stripped = {
    ...plan,
    scenarios: plan.scenarios.filter(
      (s: { subjectId: string }) => s.subjectId !== cut.fieldId,
    ),
  };
  Object.assign(artifact, {
    canonicalBytes: new TextEncoder().encode(canonicalize(stripped)),
  });
  assert.throws(
    () => releaseVerificationBinding(missing),
    { code: 'VERIFICATION_FIXTURE_MISSING' },
    'a missing witness was admitted',
  );

  Reflect.deleteProperty(missing, 'normalizedDefinitionBytes');
  assert.throws(
    () => releaseVerificationBinding(missing),
    { code: 'VERIFICATION_FIXTURE_MISSING' },
    'a coupled operation lost both its witness and source',
  );
});

test('A measured template line may take its declared base from its document', () => {
  const { authored, bindings } = measuredTemplateFixture();
  const result = compileRental(authored, bindings);
  assert.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
  assert.ok(
    releaseVerificationBinding(result).plan.scenarios.some(
      (s) => s.kind === 'coupledRecord',
    ),
  );
});
