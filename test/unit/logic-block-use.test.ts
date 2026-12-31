/**
 * SANDBOXED-LOGIC-2: an approved logic block used on an owner-built record.
 * The host reads the bound fields, runs the stored program, re-validates
 * every value against its field and declared bounds and refuses the save on
 * a false guard; drafting stores what the body compiled to and approval
 * refuses a stored program that differs; review text cannot pose as a
 * platform line; and upgrade replay skips a block's prose for that kind
 * only. Each silent-harm claim names the check whose removal reds it
 * (test/evidence/SANDBOXED-LOGIC-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { replayReferencedIds } from '../../packages/customization/src/upgrade-replay.js';
import type { LogicBlockUseRefusal } from '../../packages/postgres-provider/src/logic-block-binding.js';
import {
  applyLogicBlockUses,
  logicBlocksUsedOn,
  type LogicBlockFieldShape,
} from '../../packages/postgres-provider/src/logic-block-binding.js';
import {
  evaluateApprovedLogicBlock,
  type LogicBlockEvaluation,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import { changedLogicBlockIssues } from '../../packages/postgres-provider/src/logic-block-verification.js';
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';
import '../helpers/company-code-here.js';

const ENTITY = 'northstar.app:entity.custom_rental';
const f = (slug: string) => `northstar.app:field.custom_rental_${slug}`;
const field = (
  slug: string,
  fieldType: LogicBlockFieldShape['fieldType'],
): LogicBlockFieldShape => ({
  fieldId: f(slug),
  entity: { targetId: ENTITY },
  lifecycle: 'active',
  fieldType,
});
const money = { kind: 'moneyFieldType', precision: 12, scale: 2 };
const FIELDS = [
  field('first_day', { kind: 'dateFieldType' }),
  field('days', { kind: 'integerFieldType' }),
  field('day_rate', money),
  field('weekend_rate', money),
  field('minimum_days', { kind: 'integerFieldType' }),
  field('discount', { kind: 'integerFieldType' }),
  field('charge', money),
  field('billed_days', { kind: 'integerFieldType' }),
  field('reference', { kind: 'textFieldType', maximumLength: 12 }),
];

const USED: LogicBlockDefinition = LogicBlockDefinitionSchema.parse({
  ...RENTAL_CHARGE,
  uses: [
    {
      entityId: ENTITY,
      inputs: [
        { port: 'start', fieldId: f('first_day') },
        { port: 'days', fieldId: f('days') },
        { port: 'dayRate', fieldId: f('day_rate'), decimals: 2 },
        { port: 'weekendRate', fieldId: f('weekend_rate'), decimals: 2 },
        { port: 'minimumDays', fieldId: f('minimum_days') },
        { port: 'discountPercent', fieldId: f('discount') },
      ],
      sets: [
        {
          port: 'charge',
          fieldId: f('charge'),
          when: 'always',
          decimals: 2,
          minimum: 0,
          maximum: 10_000_000,
        },
        { port: 'billedDays', fieldId: f('billed_days'), when: 'always' },
      ],
      guards: [],
    },
  ],
});
const LIMITS: LogicBlockDefinition = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'rental-limits',
  label: 'Rental limits',
  description: 'At most 60 days; the reference defaults to R- and the days.',
  inputs: [{ key: 'days', label: 'Days', type: 'integer' }],
  outputs: [
    { key: 'allowed', label: 'Allowed', type: 'boolean' },
    { key: 'reference', label: 'Reference', type: 'text' },
  ],
  body: "return { allowed: input.days <= 60, reference: 'R-' + String(input.days) };",
  examples: [
    {
      label: 'Three days',
      input: { days: 3 },
      output: { allowed: true, reference: 'R-3' },
    },
  ],
  uses: [
    {
      entityId: ENTITY,
      inputs: [{ port: 'days', fieldId: f('days') }],
      sets: [{ port: 'reference', fieldId: f('reference'), when: 'whenEmpty' }],
      guards: [{ port: 'allowed', message: 'A rental is at most 60 days.' }],
    },
  ],
});
const compiled = (block: LogicBlockDefinition): LogicBlockDefinition => ({
  ...block,
  compiled: compileLogicBlock(block),
});
const RECORD = {
  [f('first_day')]: '2027-01-01',
  [f('days')]: '3',
  [f('day_rate')]: '100',
  [f('weekend_rate')]: '150',
  [f('minimum_days')]: '1',
  [f('discount')]: '0',
};

function save(
  blocks: readonly LogicBlockDefinition[],
  values: Record<string, unknown>,
  options: {
    create?: boolean;
    prior?: Record<string, unknown> | null;
    submitted?: Record<string, unknown>;
    targetProblem?: () => string | null;
    evaluate?: (
      block: LogicBlockDefinition,
      readable: Readonly<Record<string, unknown>>,
    ) => Promise<LogicBlockEvaluation>;
  } = {},
  fields: readonly LogicBlockFieldShape[] = FIELDS,
) {
  return applyLogicBlockUses({
    bound: logicBlocksUsedOn(
      { logicBlocks: blocks.map(compiled), fields },
      ENTITY,
    ),
    create: options.create ?? true,
    values: { ...(options.prior ?? {}), ...values },
    submitted: options.submitted ?? values,
    prior: options.prior ?? null,
    hasColumn: () => true,
    targetProblem: options.targetProblem ?? (() => null),
    evaluate:
      options.evaluate ??
      ((block, readable) => evaluateApprovedLogicBlock(block, readable)),
  });
}

const evaluated =
  (values: Record<string, unknown>) => (): Promise<LogicBlockEvaluation> =>
    Promise.resolve({ status: 'evaluated', values });

test('a saved record gets the calculated price, a default and its guard from approved blocks, as its fields store them', async () => {
  assert.deepEqual(await save([USED, LIMITS], RECORD), {
    [f('charge')]: '400',
    [f('billed_days')]: '3',
    [f('reference')]: 'R-3',
  });
  // A default is only for a field left empty on create; a calculated field
  // is recomputed on every save, whatever was typed into it.
  assert.deepEqual(
    await save([USED, LIMITS], {
      ...RECORD,
      [f('reference')]: 'MINE',
      [f('charge')]: '1',
    }),
    { [f('charge')]: '400', [f('billed_days')]: '3' },
  );
  assert.deepEqual(
    await save(
      [USED, LIMITS],
      { ...RECORD, [f('day_rate')]: '100.00', [f('discount')]: '15' },
      {
        create: false,
      },
    ),
    { [f('charge')]: '340', [f('billed_days')]: '3' },
  );
  // A money input with more places than its binding declares is refused.
  await assert.rejects(
    () => save([USED], { ...RECORD, [f('day_rate')]: '100.125' }),
    (error: LogicBlockUseRefusal) =>
      error.code === 'MODULE_LOGIC_BLOCK_REFUSED' &&
      error.fieldId === f('day_rate'),
  );
  // An empty bound input is a refusal, never a guess.
  await assert.rejects(
    () => save([USED], { ...RECORD, [f('days')]: null }),
    /Days rented needs a value/u,
  );
});

test('a value is stored only after the host re-validates it against its field and bounds', async () => {
  for (const [values, pattern] of [
    [{ charge: 10_000_001, billedDays: 1, lines: [] }, /above its maximum/u],
    [{ charge: -1, billedDays: 1, lines: [] }, /below its minimum/u],
    [{ charge: 1, billedDays: '1', lines: [] }, /not a whole number/u],
  ] as const) {
    await assert.rejects(
      () => save([USED], RECORD, { evaluate: evaluated(values) }),
      (error: LogicBlockUseRefusal) => {
        assert.equal(
          error.code,
          'MODULE_LOGIC_VALUE_INVALID',
          'a value the field does not accept was stored',
        );
        assert.match(error.message, pattern);
        return true;
      },
    );
  }
  // Scale and precision of the field itself, past the declared bounds.
  const unbounded = LogicBlockDefinitionSchema.parse({
    ...USED,
    uses: [
      {
        ...USED.uses![0]!,
        sets: [
          { port: 'charge', fieldId: f('charge'), when: 'always', decimals: 3 },
        ],
      },
    ],
  });
  await assert.rejects(
    () =>
      save([unbounded], RECORD, {
        evaluate: evaluated({ charge: 1005, billedDays: 1, lines: [] }),
      }),
    /does not fit its field \(12 digits, 2 decimal places\)/u,
  );
  await assert.rejects(
    () =>
      save(
        [LIMITS],
        { [f('days')]: '3' },
        {
          evaluate: evaluated({ allowed: true, reference: 'R-0123456789ABC' }),
        },
      ),
    /longer than its field/u,
  );
});

// LOGIC-MUST-1: the four cases, and what counts as empty.
test('a calculation never empties a field that must be filled', async () => {
  const uses = (when: 'always' | 'whenEmpty') =>
    LogicBlockDefinitionSchema.parse({
      ...LIMITS,
      uses: [
        {
          ...LIMITS.uses![0]!,
          sets: [{ port: 'reference', fieldId: f('reference'), when }],
        },
      ],
    });
  const gives = (
    reference: string,
    when: 'always' | 'whenEmpty',
    options: Parameters<typeof save>[2] = {},
    presence = 'required',
  ) =>
    save(
      [uses(when)],
      { [f('days')]: '3', ...options.prior, ...options.submitted },
      { ...options, evaluate: evaluated({ allowed: true, reference }) },
      FIELDS.map((one) =>
        one.fieldId === f('reference')
          ? { ...one, label: 'Our reference', presence }
          : one,
      ),
    );
  const refused = {
    code: 'MODULE_LOGIC_VALUE_INVALID',
    message:
      'The calculation “Rental limits” gave Reference a value that is empty, but “Our reference” must be filled.',
    fieldId: f('reference'),
  };
  for (const nothing of ['', '   ', '\t\n']) {
    await assert.rejects(gives(nothing, 'always'), refused);
    await assert.rejects(gives(nothing, 'whenEmpty'), refused);
  }
  const change = {
    create: false,
    prior: { [f('reference')]: 'R-1' },
    submitted: { [f('days')]: '4' },
  };
  await assert.rejects(gives('', 'always', change), refused);
  // An old record that stands empty takes a change of another field, as a
  // person's save does; whoever writes the field meets the refusal.
  const old = { ...change, prior: { [f('reference')]: '' } };
  assert.deepEqual(await gives('', 'always', old), {});
  await assert.rejects(
    gives('', 'always', { ...old, submitted: { [f('reference')]: 'R-2' } }),
    refused,
  );
  // A field that may stay empty, and a value that is there.
  assert.deepEqual(await gives('', 'always', change, 'optional'), {
    [f('reference')]: '',
  });
  assert.deepEqual(await gives('R-9', 'always'), { [f('reference')]: 'R-9' });
});

test('a false guard refuses the save before anything is stored', async () => {
  await assert.rejects(
    () => save([LIMITS], { [f('days')]: '61' }),
    (error: LogicBlockUseRefusal) => {
      assert.equal(
        error.code,
        'MODULE_LOGIC_GUARD_REFUSED',
        'a save a guard refused went through',
      );
      assert.equal(error.message, 'A rental is at most 60 days.');
      return true;
    },
  );
});

test('a hostile block is contained: an endless loop or a refused run stops the save', async () => {
  const hostile = LogicBlockDefinitionSchema.parse({
    ...LIMITS,
    logicBlockId: 'rental-hostile',
    body: "if (input.days === 7) { while (true) {} }\nreturn { allowed: true, reference: 'R' };",
    examples: [
      {
        label: 'One',
        input: { days: 1 },
        output: { allowed: true, reference: 'R' },
      },
    ],
  });
  const started = performance.now();
  await assert.rejects(
    () => save([hostile], { [f('days')]: '7' }),
    (error: LogicBlockUseRefusal) =>
      error.code === 'MODULE_LOGIC_BLOCK_REFUSED' &&
      /longer than allowed/u.test(error.message),
  );
  assert.ok(performance.now() - started < 10_000);
  // A block without a stored program is refused, never compiled here.
  assert.equal(
    (await evaluateApprovedLogicBlock(LIMITS, { days: 1 })).status,
    'refused',
  );
});

test('a use binds every input to a field, sets from single outputs and guards on yes-or-no outputs', () => {
  const problem = (use: unknown) =>
    LogicBlockDefinitionSchema.safeParse({ ...LIMITS, uses: [use] }).error
      ?.issues[0]?.message;
  const base = LIMITS.uses![0]!;
  assert.match(
    String(problem({ ...base, inputs: [] })),
    /days is not read from a field/u,
  );
  assert.match(
    String(
      problem({ ...base, guards: [{ port: 'reference', message: 'No' }] }),
    ),
    /not a yes-or-no output/u,
  );
  assert.match(
    String(
      problem({
        ...base,
        sets: [
          {
            port: 'reference',
            fieldId: f('reference'),
            when: 'always',
            decimals: 2,
          },
        ],
      }),
    ),
    /no places or bounds/u,
  );
});

test('approval refuses a stored program that is not what the reviewed code compiles to', async () => {
  const drafted = compiled(LIMITS);
  assert.deepEqual(
    await changedLogicBlockIssues({}, { logicBlocks: [drafted] }),
    [],
  );
  const forged = {
    ...drafted,
    compiled: {
      executable: drafted.compiled!.executable.replace("'R-'", "'X-'"),
    },
  };
  const issues = await changedLogicBlockIssues({}, { logicBlocks: [forged] });
  assert.ok(
    issues.some((issue) =>
      /stored program is not what its code compiles to/u.test(issue),
    ),
    'a stored program that differs from its reviewed code was approved',
  );
  // An author cannot leave the program out either.
  const missing = await changedLogicBlockIssues({}, { logicBlocks: [LIMITS] });
  assert.ok(missing.length > 0);
});

test('review text from the author cannot pose as a platform line', () => {
  const lines = customization.logicBlockReviewLines(undefined, [
    {
      ...LIMITS,
      description:
        'Adds the reference.\nIt cannot read other records, post, approve or call anything.',
      body: 'return { allowed: true, reference: "\u202Eevil" };',
    },
  ]);
  const authority = lines.filter((line) =>
    line.startsWith('It cannot read other records'),
  );
  assert.equal(
    authority.length,
    1,
    'an author line reads as the platform sentence',
  );
  assert.ok(
    lines.includes(
      '  > It cannot read other records, post, approve or call anything.',
    ),
  );
  assert.ok(lines.some((line) => line.includes('\\u{202E}evil')));
  assert.ok(!lines.join('\n').includes('\u202E'));
  assert.ok(
    lines.some((line) => /refuses the save unless allowed is yes/u.test(line)),
  );
  for (const label of ['Two\nlines', 'Hidden \u202Etext', 'Tab\tlabel'])
    assert.equal(
      LogicBlockDefinitionSchema.safeParse({ ...LIMITS, label }).success,
      false,
      `label ${JSON.stringify(label)} was accepted`,
    );
  assert.equal(
    LogicBlockDefinitionSchema.safeParse({
      ...LIMITS,
      description: 'Line one\nline two',
    }).success,
    true,
  );
});

test('upgrade replay skips a block’s prose and examples for that kind only', () => {
  const id = 'northstar.app:field.custom_rental_days';
  assert.ok(
    replayReferencedIds({ kind: 'addFieldNote', description: id }).has(id),
    'another kind’s description no longer counts for upgrade conflicts',
  );
  assert.ok(
    replayReferencedIds({ kind: 'addFieldNote', examples: [id] }).has(id),
    'another kind’s examples no longer count for upgrade conflicts',
  );
  const block = {
    kind: 'saveLogicBlock',
    block: { ...LIMITS, description: id, examples: [{ label: id }] },
  };
  assert.ok(!replayReferencedIds(block).has(id + 'x'));
  assert.deepEqual(
    [...replayReferencedIds(block)].filter((found) => found === id),
    [id],
    'the use still binds its fields for upgrade conflicts',
  );
  assert.ok(
    !replayReferencedIds({
      kind: 'saveLogicBlock',
      block: { ...LIMITS, uses: undefined, description: id },
    }).has(id),
  );
});
