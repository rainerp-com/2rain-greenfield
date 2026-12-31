/**
 * SANDBOXED-LOGIC-2 review fixes, host side: an empty optional input gives
 * the block null (owner ruling 1); a value the field already stores is not
 * added to the change (S3); -0 is 0 (S4); a use whose ports cannot meet
 * their fields is refused when it is applied (S5); a field the platform
 * computes, numbers, moves or writes is never a target (S2, owner ruling 2);
 * a block that fails its own examples is not admitted (owner ruling 3); the
 * instruction budget itself stops a loop; and evaluations are capped per
 * tenant. Each silent-harm claim names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LogicBlockDefinitionSchema,
  logicBlockCycleProblems,
  logicBlockSetClassification,
  logicBlockTargetProblem,
  logicBlockUseFieldProblem,
  type LogicBlockCatalogOperation,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { saveLogicBlock } from '../../packages/customization/src/apply/workflow.js';
import {
  applyLogicBlockUses,
  logicBlocksUsedOn,
  type LogicBlockFieldShape,
  type LogicBlockUseRefusal,
} from '../../packages/postgres-provider/src/logic-block-binding.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  evaluateApprovedLogicBlock,
  LogicBlockEvaluationSlots,
  releaseLogicBlockIssues,
  runLogicBlockIsolate,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { stateWriteInvariantRefusal } from '../../packages/postgres-provider/src/module-write-invariants.js';
import '../helpers/company-code-here.js';

const ENTITY = 'northstar.app:entity.custom_rental';
const f = (slug: string) => `northstar.app:field.custom_rental_${slug}`;
const field = (
  slug: string,
  label: string,
  fieldType: LogicBlockFieldShape['fieldType'],
  presence = 'optional',
): LogicBlockFieldShape => ({
  fieldId: f(slug),
  label,
  presence,
  classification: 'internal',
  entity: { targetId: ENTITY },
  lifecycle: 'active',
  fieldType,
});
const money = { kind: 'moneyFieldType', precision: 12, scale: 2 };
const FIELDS = [
  field('days', 'Days', { kind: 'integerFieldType' }),
  field('day_rate', 'Day rate', money),
  field('discount', 'Discount', { kind: 'integerFieldType' }),
  field('charge', 'Charge', money),
  field('first_day', 'First day', { kind: 'dateFieldType' }),
  field('paid', 'Paid', { kind: 'booleanFieldType' }),
];

/** Days x rate, less an optional percentage; empty discount is none. */
const PRICE: LogicBlockDefinition = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'rental-price',
  label: 'Rental price',
  description: 'Days times the day rate, less the discount when one is set.',
  inputs: [
    { key: 'days', label: 'Days', type: 'integer' },
    { key: 'rate', label: 'Day rate (cents)', type: 'integer' },
    { key: 'discount', label: 'Discount %', type: 'integer', optional: true },
  ],
  outputs: [{ key: 'charge', label: 'Charge (cents)', type: 'integer' }],
  body: 'const gross = input.days * input.rate;\nreturn { charge: input.discount === null ? gross : gross - Math.floor((gross * input.discount + 50) / 100) };',
  examples: [
    {
      label: 'No discount set',
      input: { days: 3, rate: 10000, discount: null },
      output: { charge: 30000 },
    },
    {
      label: 'Ten percent',
      input: { days: 3, rate: 10000, discount: 10 },
      output: { charge: 27000 },
    },
  ],
  uses: [
    {
      entityId: ENTITY,
      inputs: [
        { port: 'days', fieldId: f('days') },
        { port: 'rate', fieldId: f('day_rate'), decimals: 2 },
        { port: 'discount', fieldId: f('discount') },
      ],
      sets: [
        { port: 'charge', fieldId: f('charge'), when: 'always', decimals: 2 },
      ],
      guards: [],
    },
  ],
});
const compiled = (block: LogicBlockDefinition): LogicBlockDefinition => ({
  ...block,
  compiled: compileLogicBlock(block),
});

function write(
  block: LogicBlockDefinition,
  values: Record<string, unknown>,
  options: {
    prior?: Record<string, unknown> | null;
    submitted?: Record<string, unknown>;
    targetProblem?: () => string | null;
  } = {},
) {
  const prior = options.prior ?? null;
  return applyLogicBlockUses({
    bound: logicBlocksUsedOn(
      { logicBlocks: [compiled(block)], fields: FIELDS },
      ENTITY,
    ),
    create: prior === null,
    values: { ...(prior ?? {}), ...values },
    submitted: options.submitted ?? values,
    prior,
    hasColumn: () => true,
    targetProblem: options.targetProblem ?? (() => null),
    evaluate: (candidate, readable) =>
      evaluateApprovedLogicBlock(candidate, readable),
  });
}

test('an empty optional input gives the block null and its declared answer; an empty required input still refuses', async () => {
  assert.deepEqual(
    await write(PRICE, {
      [f('days')]: '3',
      [f('day_rate')]: '100.00',
      [f('discount')]: null,
    }),
    { [f('charge')]: '300' },
    'an empty optional input refused the save instead of giving null',
  );
  assert.deepEqual(
    await write(PRICE, {
      [f('days')]: '3',
      [f('day_rate')]: '100',
      [f('discount')]: '10',
    }),
    { [f('charge')]: '270' },
  );
  await assert.rejects(
    () =>
      write(PRICE, {
        [f('days')]: null,
        [f('day_rate')]: '100',
        [f('discount')]: '10',
      }),
    (error: LogicBlockUseRefusal) =>
      error.code === 'MODULE_LOGIC_BLOCK_REFUSED' &&
      /Days needs a value/u.test(error.message),
  );
  // The block must say what it gives for an empty optional input.
  const withoutNull = LogicBlockDefinitionSchema.safeParse({
    ...PRICE,
    examples: [PRICE.examples[1]],
  });
  assert.equal(
    withoutNull.success,
    false,
    'an optional input without a null example was accepted',
  );
  assert.match(
    String(withoutNull.error?.issues[0]?.message),
    /discount is optional, so an example must show what the calculation gives when it is empty/u,
    'an optional input without a null example was accepted',
  );
  // Only an input can be optional.
  assert.equal(
    LogicBlockDefinitionSchema.safeParse({
      ...PRICE,
      outputs: [
        { key: 'charge', label: 'Charge', type: 'integer', optional: true },
      ],
    }).success,
    false,
  );
  // The form writes `integer?`, and the reviewer reads what empty means.
  const form = customization.logicBlockForm(PRICE);
  assert.match(form.inputs, /discount \| integer\? \| Discount %/u);
  const round = customization.logicBlockFromForm(form);
  assert.notEqual(typeof round, 'string', String(round));
  assert.equal(
    typeof round !== 'string' &&
      round.block.inputs[2]?.type !== 'rows' &&
      round.block.inputs[2]?.optional,
    true,
  );
  const lines = customization.logicBlockReviewLines(undefined, [PRICE]);
  assert.ok(
    lines.some((line) =>
      line.includes(
        'Discount % (discount, whole number, optional: empty is null)',
      ),
    ),
  );
  assert.ok(
    lines.some((line) =>
      line.includes(
        'Example “No discount set”: days 3, rate 10000, discount null gives charge 30000.',
      ),
    ),
  );
});

test('a value the field already stores is not added to the change', async () => {
  const record = {
    [f('days')]: '3',
    [f('day_rate')]: '100.00',
    [f('discount')]: '0',
  };
  assert.deepEqual(
    await write(
      PRICE,
      { [f('first_day')]: '2027-01-02' },
      { prior: { ...record, [f('charge')]: '300.00' } },
    ),
    {},
    'an unchanged calculated value joined the change',
  );
  // A changed value joins it; so does one the person typed over.
  assert.deepEqual(
    await write(
      PRICE,
      { [f('days')]: '4' },
      { prior: { ...record, [f('charge')]: '300.00' } },
    ),
    { [f('charge')]: '400' },
  );
  assert.deepEqual(
    await write(
      PRICE,
      { [f('charge')]: '1' },
      { prior: { ...record, [f('charge')]: '300.00' } },
    ),
    { [f('charge')]: '300' },
  );
});

test('-0 from a block is stored as 0', async () => {
  assert.deepEqual(
    await runLogicBlockIsolate(
      'function compute(input) { return { charge: -0, other: 0 * -1 }; }',
      '{}',
    ),
    { kind: 'done', output: '{"charge":0,"other":0}' },
    'a block returning -0 was refused',
  );
  const rounding = compiled(
    LogicBlockDefinitionSchema.parse({
      logicBlockId: 'rounding',
      label: 'Rounding',
      description: 'Rounds a small negative to zero.',
      inputs: [{ key: 'tenths', label: 'Tenths', type: 'integer' }],
      outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
      body: 'return { charge: Math.round(input.tenths / 10) };',
      examples: [
        { label: 'Minus 0.4', input: { tenths: -4 }, output: { charge: 0 } },
      ],
    }),
  );
  const evaluated = await evaluateApprovedLogicBlock(rounding, { tenths: -4 });
  assert.equal(evaluated.status, 'evaluated');
  assert.ok(
    evaluated.status === 'evaluated' && Object.is(evaluated.values.charge, 0),
  );
});

test('a use whose ports cannot meet their fields is refused when it is applied', () => {
  const fieldOf = (id: string) => FIELDS.find(({ fieldId }) => fieldId === id);
  const use = PRICE.uses![0]!;
  assert.equal(logicBlockUseFieldProblem(PRICE, use, fieldOf), null);
  const cases: [unknown, RegExp][] = [
    [
      {
        ...use,
        inputs: [
          ...use.inputs.slice(0, 1),
          { port: 'rate', fieldId: f('day_rate') },
          use.inputs[2],
        ],
      },
      /Day rate \(cents\) reads “Day rate” with 0 decimal places, but the field holds 2/u,
    ],
    [
      {
        ...use,
        inputs: [
          { port: 'days', fieldId: f('first_day') },
          ...use.inputs.slice(1),
        ],
      },
      /Days is a number, but “First day” is not a number field/u,
    ],
    [
      {
        ...use,
        sets: [{ port: 'charge', fieldId: f('paid'), when: 'always' }],
      },
      /Charge \(cents\) is a number, but “Paid” is not a number field/u,
    ],
    [
      {
        ...use,
        sets: [
          { port: 'charge', fieldId: f('charge'), when: 'always', decimals: 3 },
        ],
      },
      /fills “Charge” with 3 decimal places, but the field holds 2/u,
    ],
  ];
  const authored = () => ({
    entities: [{ entityId: ENTITY, label: 'Rental' }],
    fields: FIELDS.map((entry) => ({ ...entry })),
  });
  for (const [candidate, pattern] of cases) {
    const block = LogicBlockDefinitionSchema.parse({
      ...PRICE,
      uses: [candidate],
    });
    assert.match(
      String(logicBlockUseFieldProblem(block, block.uses![0]!, fieldOf)),
      pattern,
    );
    const outcome = saveLogicBlock(authored() as never, {
      kind: 'saveLogicBlock',
      block,
    });
    assert.equal(
      outcome?.status === 'refused' && outcome.code,
      'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
      'a use whose port cannot meet its field was applied',
    );
  }
  assert.equal(
    saveLogicBlock(authored() as never, {
      kind: 'saveLogicBlock',
      block: PRICE,
    }),
    null,
  );
  // A numbered field is refused at apply, by its label.
  const numbered = authored();
  (numbered.fields[3] as Record<string, unknown>).numbering = { prefix: 'R' };
  const refused = saveLogicBlock(numbered as never, {
    kind: 'saveLogicBlock',
    block: PRICE,
  });
  assert.match(
    refused?.status === 'refused' ? refused.message : '',
    /cannot set “Charge”: it is a number the platform assigns/u,
  );
});

const op = (
  kind: string,
  contract: LogicBlockCatalogOperation['inputContract'] = {},
  extra: Record<string, unknown> = {},
): LogicBlockCatalogOperation => ({
  lifecycle: 'active',
  effect: { kind, entity: { targetId: ENTITY }, ...extra },
  inputContract: contract,
});
const writable = (...ids: string[]) =>
  ids.map((fieldId) => ({ fieldId, classification: 'PUBLIC' }));
const CATALOG: LogicBlockCatalogOperation[] = [
  op('createRecordEffect', {
    fields: writable(f('charge'), f('days'), f('opened')),
    assignedFields: [{ fieldId: f('number') }],
    derivedFields: [{ fieldId: f('extended') }],
    resolvedValues: [{ fieldId: f('price') }],
    quantityEntries: [
      {
        baseCodeId: f('base_quantity'),
        evidence: { unit: f('unit') },
      } as never,
    ],
  }),
  op('updateRecordEffect', {
    fields: writable(f('charge'), f('days')),
    createOnlyFieldIds: [f('opened')],
  }),
  // A narrow edit of two other fields does not make Charge unwritable.
  op('updateRecordEffect', { fields: writable(f('note'), f('days')) }),
  op(
    'transitionStateEffect',
    { fields: writable(f('days')) },
    { stateFieldId: f('stage') },
  ),
];

test('a field the platform computes, numbers, moves or writes is never a block’s target', async () => {
  const problem = (fieldId: string, when: 'always' | 'whenEmpty' = 'always') =>
    logicBlockTargetProblem(CATALOG, ENTITY, { fieldId, when });
  assert.equal(problem(f('charge')), null);
  assert.equal(
    problem(f('stage')),
    'is the record’s state, which only its moves change',
    'the state field was a target',
  );
  assert.equal(
    problem(f('number')),
    'is a number the platform assigns',
    'an assigned number was a target',
  );
  assert.equal(
    problem(f('extended')),
    'is calculated by the platform from other fields',
    'a derived field was a target',
  );
  assert.equal(
    problem(f('price')),
    'is filled in by the platform (a resolved price or value)',
    'a resolved field was a target',
  );
  assert.equal(
    problem(f('base_quantity')),
    'is written by the platform from a quantity entry',
    'a quantity-entry output was a target',
  );
  assert.equal(
    problem(f('system')),
    'is not a field the record’s create or edit actions write (the platform writes it)',
    'a field no action writes was a target',
  );
  assert.equal(
    problem(f('opened')),
    'can only be set when a record is created, so it can only be a default (when left empty)',
    'a create-only field was recalculated on later writes',
  );
  assert.equal(problem(f('opened'), 'whenEmpty'), null);
  // The write hook refuses by the field's label, before anything is stored.
  await assert.rejects(
    () =>
      write(
        PRICE,
        { [f('days')]: '3', [f('day_rate')]: '100', [f('discount')]: '0' },
        {
          targetProblem: () =>
            'is calculated by the platform from other fields',
        },
      ),
    (error: LogicBlockUseRefusal) => {
      assert.equal(error.code, 'MODULE_LOGIC_BLOCK_REFUSED');
      assert.match(
        error.message,
        /cannot set “Charge”: it is calculated by the platform from other fields/u,
        'the write hook stored a value into a platform-owned field',
      );
      return true;
    },
  );
  // A value a block set is classified as the actions that write its field.
  assert.equal(
    logicBlockSetClassification(CATALOG, undefined, f('charge')),
    'PUBLIC',
  );
  assert.equal(
    logicBlockSetClassification(
      [],
      { fieldId: f('x'), classification: 'public' },
      f('x'),
    ),
    'PUBLIC',
  );
});

test('a block that fails its own examples is not admitted with its release', async () => {
  assert.deepEqual(
    await releaseLogicBlockIssues({ logicBlocks: [compiled(PRICE)] }),
    [],
  );
  const good = compiled(PRICE);
  const forged = {
    ...good,
    compiled: {
      executable: good.compiled!.executable.replace('gross - ', 'gross + '),
    },
  };
  const issues = await releaseLogicBlockIssues({ logicBlocks: [forged] });
  assert.match(
    issues.join(' '),
    /“Rental price”, example “Ten percent”: gave \{"charge":33000\}, expected \{"charge":27000\}/u,
    'a block that fails its own example was admitted',
  );
  assert.equal(
    (await releaseLogicBlockIssues({ logicBlocks: [PRICE] })).length,
    PRICE.examples.length,
    'a block without a stored program was admitted',
  );
});

test('the instruction budget itself stops an endless loop, with the watchdog far away', async () => {
  const { executable } = compileLogicBlock(
    LogicBlockDefinitionSchema.parse({
      ...PRICE,
      uses: undefined,
      body: 'while (true) {}',
      examples: [
        {
          label: 'x',
          input: { days: 1, rate: 1, discount: null },
          output: { charge: 1 },
        },
      ],
    }),
  );
  const run = await runLogicBlockIsolate(
    executable,
    '{"days":1,"rate":1,"discount":null}',
    {
      wallMs: 60_000,
    },
  );
  assert.deepEqual(
    run,
    { kind: 'cpu-limit' },
    'the endless loop ran past the instruction budget',
  );
});

test('trivial blocks under the production watchdog all finish when twenty run at once', async () => {
  const runs = await Promise.all(
    Array.from({ length: 20 }, () =>
      runLogicBlockIsolate(
        'function compute(input) { return { a: 1 }; }',
        '{}',
      ),
    ),
  );
  assert.deepEqual(
    runs.map(({ kind }) => kind),
    Array.from({ length: 20 }, () => 'done'),
  );
});

test('evaluations are capped per tenant: a full tenant waits, then is refused; another tenant is not held back', async () => {
  const slots = new LogicBlockEvaluationSlots({
    perTenant: 1,
    process: 3,
    waiting: 1,
    waitMs: 200,
  });
  const first = await slots.acquire('a');
  assert.ok(first);
  const waiting = slots.acquire('a');
  assert.equal(
    await slots.acquire('a'),
    null,
    'a third evaluation was queued past the cap',
  );
  const other = await slots.acquire('b');
  assert.ok(other, 'another tenant was held back');
  first();
  const second = await waiting;
  assert.ok(second, 'a waiting evaluation never got its slot');
  assert.equal(slots.active('a'), 1);
  // A waiter past the wait is refused, not queued without bound.
  const late = await slots.acquire('a');
  assert.equal(late, null);
  second();
  other();
  // A full tenant's block is refused as busy, before any isolate starts.
  const busy = new LogicBlockEvaluationSlots({
    perTenant: 1,
    process: 1,
    waiting: 0,
    waitMs: 10,
  });
  const held = await busy.acquire('t');
  const evaluated = await evaluateApprovedLogicBlock(
    compiled(PRICE),
    { days: 1, rate: 1, discount: null },
    { tenant: 't', slots: busy },
  );
  assert.equal(
    evaluated.status === 'refused' && evaluated.code,
    'LOGIC_BLOCK_BUSY',
    'an evaluation ran past its tenant’s cap',
  );
  held!();
  assert.equal(
    (
      await evaluateApprovedLogicBlock(
        compiled(PRICE),
        { days: 1, rate: 1, discount: null },
        { tenant: 't', slots: busy },
      )
    ).status,
    'evaluated',
  );
});

/** Charge = Days x Day rate; Deposit = Charge x 2 (a formula on a formula). */
const FORMULA_CATALOG: LogicBlockCatalogOperation[] = [
  op('createRecordEffect', {
    fields: writable(f('days'), f('day_rate'), f('note')),
    derivedFields: [
      {
        fieldId: f('charge'),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: f('days') },
          right: { kind: 'field', fieldId: f('day_rate') },
        } as never,
      },
      {
        fieldId: f('deposit'),
        expression: {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'field', fieldId: f('charge') },
          right: { kind: 'decimalLiteral', value: '2' },
        } as never,
      },
    ],
    resolvedValues: [
      {
        fieldId: f('price'),
        referenceFieldId: f('item'),
        rows: { quantityFieldId: f('quantity') },
      },
    ],
  }),
  op('updateRecordEffect', {
    fields: writable(f('days'), f('day_rate'), f('note'), f('item')),
  }),
];
const RATE_USE = (inputFieldId: string) =>
  LogicBlockDefinitionSchema.parse({
    logicBlockId: 'tiered-rate',
    label: 'Tiered day rate',
    description: 'From seven days the day rate is 80.00, otherwise 100.00.',
    inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
    outputs: [{ key: 'rate', label: 'Day rate (cents)', type: 'integer' }],
    body: 'return { rate: input.days >= 7 ? 8000 : 10000 };',
    examples: [
      { label: 'Short', input: { days: 3 }, output: { rate: 10000 } },
      { label: 'Long', input: { days: 10 }, output: { rate: 8000 } },
    ],
    uses: [
      {
        entityId: ENTITY,
        inputs: [{ port: 'days', fieldId: inputFieldId }],
        sets: [
          {
            port: 'rate',
            fieldId: f('day_rate'),
            when: 'always',
            decimals: 2,
          },
        ],
        guards: [],
      },
    ],
  });

test('a calculation may set a field a formula reads, but never read a value calculated from a calculation’s own result', () => {
  // Review N1 (orchestrator ruling): Day rate feeds the platform's Charge
  // formula; a block may set it (the write re-derives Charge after it).
  assert.equal(
    logicBlockTargetProblem(FORMULA_CATALOG, ENTITY, {
      fieldId: f('day_rate'),
      when: 'always',
    }),
    null,
  );
  const fieldOf = (id: string) =>
    [...FIELDS, field('deposit', 'Deposit', money)].find(
      (candidate) => candidate.fieldId === id,
    );
  const uses = (block: LogicBlockDefinition) =>
    (block.uses ?? []).map((use) => ({ block, use }));
  assert.deepEqual(
    logicBlockCycleProblems(
      FORMULA_CATALOG,
      uses(RATE_USE(f('days'))),
      fieldOf,
    ),
    [],
  );
  // Reading Charge (or Deposit, through two formulas) while setting Day rate
  // would read the value before it is re-derived: refused, by label.
  for (const [read, label] of [
    [f('charge'), '“Charge”'],
    [f('deposit'), '“Deposit”'],
  ] as const) {
    const problems = logicBlockCycleProblems(
      FORMULA_CATALOG,
      uses(RATE_USE(read)),
      fieldOf,
    );
    assert.equal(
      problems.length,
      1,
      'a calculation reading a value calculated from its own result was accepted',
    );
    assert.match(
      problems[0]!,
      new RegExp(
        `^“Tiered day rate” reads ${label}, which the platform calculates from “Day rate”, a field “Tiered day rate” sets`,
        'u',
      ),
    );
  }
  // Across two calculations on the same record type, too.
  const reader = LogicBlockDefinitionSchema.parse({
    ...PRICE,
    logicBlockId: 'charge-reader',
    label: 'Charge reader',
    uses: [
      {
        entityId: ENTITY,
        inputs: [
          { port: 'days', fieldId: f('days') },
          { port: 'rate', fieldId: f('charge'), decimals: 2 },
          { port: 'discount', fieldId: f('discount') },
        ],
        sets: [{ port: 'charge', fieldId: f('paid_days'), when: 'always' }],
        guards: [],
      },
    ],
  });
  assert.equal(
    logicBlockCycleProblems(
      FORMULA_CATALOG,
      [...uses(RATE_USE(f('days'))), ...uses(reader)],
      fieldOf,
    ).length,
    1,
  );
});

test('a field a price lookup reads, or one an approved-change amendment does not write, is never a target', () => {
  assert.equal(
    logicBlockTargetProblem(FORMULA_CATALOG, ENTITY, {
      fieldId: f('item'),
      when: 'always',
    }),
    'is read by the platform’s price or value lookup, which runs before a calculation; set the looked-up field’s inputs another way',
    'a field the price lookup reads was a target',
  );
  // Review L1: an edit under change approval is applied by its amendment
  // writer, which declares Days only.
  const approved: LogicBlockCatalogOperation[] = [
    op('createRecordEffect', { fields: writable(f('days'), f('day_rate')) }),
    {
      ...op('updateRecordEffect', {
        fields: writable(f('days'), f('day_rate')),
      }),
      changeApproval: { writer: { fieldIds: [f('days')] } },
    },
  ];
  assert.equal(
    logicBlockTargetProblem(approved, ENTITY, {
      fieldId: f('day_rate'),
      when: 'always',
    }),
    'is not one of the fields its approved-change amendment writes; declare it in what the amendment writes first',
    'a calculation set a field the amendment writer does not declare',
  );
  assert.equal(
    logicBlockTargetProblem(approved, ENTITY, {
      fieldId: f('days'),
      when: 'always',
    }),
    null,
  );
});

test('the reviewer is told stored records keep their values until next written', () => {
  const lines = customization.logicBlockReviewLines(undefined, [PRICE]);
  assert.ok(
    lines.some((line) =>
      /records already stored keep their values until each is next written\.$/u.test(
        line,
      ),
    ),
    'the review does not say stored records are not recalculated',
  );
});

test('a locked-state edit of another field passes the state’s frozen-field check', async () => {
  // Review S3 (announce item): Charge is frozen in the Closed state. An edit
  // of Discount that leaves Charge unchanged adds nothing to the change, so
  // the state's invariant does not refuse it; an edit that changes Charge is
  // refused by the same invariant.
  const stage = f('stage');
  const invariants = [
    {
      entityId: ENTITY,
      stateFieldId: stage,
      guardedStateId: 'closed',
      appliesToRecordsWithFieldId: f('charge'),
      frozenFields: [{ fieldId: f('charge'), refusal: 'Charge is frozen.' }],
    },
  ];
  const prior = {
    [f('days')]: '3',
    [f('day_rate')]: '100.00',
    [f('discount')]: null,
    [f('charge')]: '300.00',
    [stage]: 'closed',
  };
  const note = { [f('discount')]: '0' };
  const added = await write(PRICE, note, { prior, submitted: note });
  assert.deepEqual(added, {});
  assert.equal(
    stateWriteInvariantRefusal(invariants, prior, { ...note, ...added }),
    null,
    'a locked-state edit of another field was refused',
  );
  const longer = { [f('days')]: '4' };
  const changed = await write(PRICE, longer, { prior, submitted: longer });
  assert.equal(
    stateWriteInvariantRefusal(invariants, prior, { ...longer, ...changed }),
    'Charge is frozen.',
  );
});
