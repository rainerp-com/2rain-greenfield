/**
 * SANDBOXED-LOGIC-1: a logic block is a pure calculation with its own
 * examples, written in Customize or proposed by the assistant through the
 * same `saveLogicBlock` member. Each silent-harm claim below names the check
 * whose removal reds it (test/evidence/SANDBOXED-LOGIC-1.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalize,
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  checkLogicBlock,
  evaluateLogicBlock,
  logicBlockCheckIssues,
  runLogicBlockIsolate,
  type LogicBlockRun,
} from '../../packages/postgres-provider/src/logic-block.js';
import {
  compileLogicBlock,
  LOGIC_BLOCK_FORBIDDEN_NAMES,
  logicBlockDeclarations,
} from '../../packages/postgres-provider/src/logic-block-compile.js';
import { WORKFLOW_FORBIDDEN_NAMES } from '../../packages/postgres-provider/src/workflow-compile.js';
import { logicBlockEditor } from '../../apps/web/src/customize-screen.js';
import { scriptedDrafter } from '../helpers/drafting-kind-choice.js';
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';
import '../helpers/company-code-here.js';

const scalar = (body: string): LogicBlockDefinition =>
  LogicBlockDefinitionSchema.parse({
    logicBlockId: 'probe',
    label: 'Probe',
    description: 'A test calculation.',
    inputs: [{ key: 'rate', label: 'Rate', type: 'integer' }],
    outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
    body,
    examples: [{ label: 'One', input: { rate: 1 }, output: { charge: 1 } }],
  });

test('a rental charge with weekend rates, a minimum length and a customer discount passes its examples and proposes lines', async () => {
  const check = await checkLogicBlock(RENTAL_CHARGE);
  assert.equal(check.status, 'passed', logicBlockCheckIssues(check).join(' '));
  const evaluated = await evaluateLogicBlock(RENTAL_CHARGE, {
    start: '2027-12-31',
    days: 2,
    dayRate: 100,
    weekendRate: 300,
    minimumDays: 1,
    discountPercent: 0,
  });
  assert.deepEqual(evaluated, {
    status: 'evaluated',
    values: {
      charge: 400,
      billedDays: 2,
      lines: [
        { day: '2027-12-31', amount: 100 },
        { day: '2028-01-01', amount: 300 },
      ],
    },
  });
  // Plain, frozen values: nothing the platform could call or that could change.
  assert.ok(Object.isFrozen(evaluated));
  assert.ok(
    evaluated.status === 'evaluated' &&
      Object.isFrozen((evaluated.values.lines as object[])[0]),
  );
  assert.match(
    logicBlockDeclarations(RENTAL_CHARGE),
    /readonly start: string;/u,
  );
});

test('a block reads only its declared inputs: an undeclared field the caller holds never reaches it', async () => {
  // A dynamic read past the types: only the projection keeps the value out.
  const block = scalar(
    "const peek = (input as unknown as Record<string, number | undefined>)['sec' + 'ret'];\nreturn { charge: peek ?? -1 };",
  );
  const evaluated = await evaluateLogicBlock(block, { rate: 5, secret: 99 });
  assert.deepEqual(
    evaluated,
    { status: 'evaluated', values: { charge: -1 } },
    'the block read a field it did not declare',
  );
  const nested = LogicBlockDefinitionSchema.parse({
    ...RENTAL_CHARGE,
    logicBlockId: 'nested',
    inputs: [
      {
        key: 'rows',
        label: 'Rows',
        type: 'rows',
        columns: [{ key: 'qty', label: 'Qty', type: 'integer' }],
      },
    ],
    outputs: [{ key: 'charge', label: 'Charge', type: 'integer' }],
    body: "return { charge: input.rows.reduce((sum, row) => sum + ((row as unknown as Record<string, number | undefined>)['cost'] ?? 0), 0) };",
    examples: [
      { label: 'One', input: { rows: [{ qty: 1 }] }, output: { charge: 0 } },
    ],
  });
  assert.deepEqual(
    await evaluateLogicBlock(nested, { rows: [{ qty: 2, cost: 40 }] }),
    { status: 'evaluated', values: { charge: 0 } },
    'the block read a column it did not declare',
  );
  const missing = await evaluateLogicBlock(block, {});
  assert.equal(missing.status, 'refused');
  assert.equal(
    missing.status === 'refused' && missing.code,
    'LOGIC_BLOCK_INPUT_INVALID',
  );
});

test('the same inputs must give the same outputs: a differing second run is refused', async () => {
  let call = 0;
  const execute = (): Promise<LogicBlockRun> =>
    Promise.resolve({
      kind: 'done',
      output: canonicalize({ charge: (call += 1) }),
    });
  const evaluated = await evaluateLogicBlock(
    scalar('return { charge: input.rate };'),
    { rate: 1 },
    { execute },
  );
  assert.equal(call, 2, 'the block was not run twice');
  assert.deepEqual(
    evaluated.status === 'refused' ? evaluated.code : evaluated,
    'LOGIC_BLOCK_NONDETERMINISTIC',
    'a non-deterministic result was accepted',
  );
  const check = await checkLogicBlock(
    scalar('return { charge: input.rate };'),
    {
      execute,
    },
  );
  assert.equal(check.status, 'failed');
});

test('the isolate deadline stops an endless loop', async () => {
  const { executable } = compileLogicBlock(scalar('while (true) {}'));
  const started = performance.now();
  const run = await runLogicBlockIsolate(executable, '{"rate":1}', {
    wallMs: 5_000,
  });
  assert.deepEqual(
    run,
    { kind: 'cpu-limit' },
    'the endless loop was not stopped by the isolate deadline',
  );
  assert.ok(performance.now() - started < 4_000);
  const evaluated = await evaluateLogicBlock(scalar('for (;;) {}'), {
    rate: 1,
  });
  assert.equal(
    evaluated.status === 'refused' && evaluated.code,
    'LOGIC_BLOCK_LIMIT_EXCEEDED',
  );
});

test('the watchdog stops a worker whose isolate never answers', async () => {
  const { executable } = compileLogicBlock(scalar('while (true) {}'));
  const started = performance.now();
  const run = await runLogicBlockIsolate(executable, '{"rate":1}', {
    instructionBudget: 1_000_000_000,
    wallMs: 300,
  });
  assert.deepEqual(run, { kind: 'time-limit' });
  assert.ok(performance.now() - started < 5_000);
});

test('the guest holds only pure language globals: no clock, randomness or host handle', async () => {
  // A raw executable, past the compiler: the isolate alone is checked.
  const run = await runLogicBlockIsolate(
    "function compute(input) { return { names: Reflect.ownKeys(globalThis).map(String).sort().join(','), random: typeof Math.random, clock: typeof Date, make: typeof (function () {}).constructor, frozen: Object.isFrozen(input) }; }",
    '{"rate":1}',
  );
  assert.equal(run.kind, 'done');
  const output = JSON.parse(run.kind === 'done' ? run.output : '{}') as Record<
    string,
    unknown
  >;
  assert.deepEqual(output, {
    names:
      'AggregateError,Array,BigInt,Boolean,Error,EvalError,Infinity,Iterator,JSON,Map,Math,NaN,Number,Object,RangeError,ReferenceError,Reflect,RegExp,Set,String,Symbol,SyntaxError,TypeError,URIError,globalThis,isFinite,isNaN,parseFloat,parseInt,undefined',
    random: 'undefined',
    clock: 'undefined',
    make: 'function',
    frozen: true,
  });
  // `make` is Object's constructor through the prototype chain, never Function.
  const escape = await runLogicBlockIsolate(
    'function compute(input) { const F = (function () {}).constructor; return { charge: F === Object ? 1 : 0 }; }',
    '{}',
  );
  assert.deepEqual(escape, { kind: 'done', output: '{"charge":1}' });
  const thrown = await runLogicBlockIsolate(
    'function compute(input) { throw new Error("no"); }',
    '{}',
  );
  assert.deepEqual(thrown, { kind: 'execution-failed' });
  const callable = await runLogicBlockIsolate(
    'function compute(input) { return { f: () => 1 }; }',
    '{}',
  );
  assert.deepEqual(callable, { kind: 'invalid-output' });
});

test('an engine abort and an output over the byte limit come back typed, and a loaded host never refuses a trivial block', async () => {
  // SANDBOXED-LOGIC-2: deep nesting can abort the WASM runtime; the parent
  // sees a typed failure, never a rejected promise.
  const nested = await runLogicBlockIsolate(
    "function compute(input) { return JSON.parse('['.repeat(200000) + ']'.repeat(200000)); }",
    '{}',
  );
  assert.ok(
    nested.kind === 'execution-failed' || nested.kind === 'invalid-output',
    JSON.stringify(nested),
  );
  // Under 64 Ki UTF-16 units but over 64 KiB of UTF-8.
  const wide = await runLogicBlockIsolate(
    "function compute(input) { return { text: '\u20ac'.repeat(30000) }; }",
    '{}',
  );
  assert.deepEqual(wide, { kind: 'invalid-output' });
  // The limit counts guest work, not time: twenty trivial blocks at once
  // (a loaded host) all finish, and a budget of nothing still runs one.
  const busy = await Promise.all(
    Array.from({ length: 20 }, () =>
      runLogicBlockIsolate(
        'function compute(input) { return { a: 1 }; }',
        '{}',
        {
          wallMs: 30_000,
        },
      ),
    ),
  );
  assert.ok(
    busy.every((run) => run.kind === 'done'),
    JSON.stringify(busy),
  );
  assert.equal(
    (
      await runLogicBlockIsolate(
        'function compute(input) { return { a: 1 }; }',
        '{}',
        { instructionBudget: 0 },
      )
    ).kind,
    'done',
  );
});

test('compiling refuses the clock, randomness, globals, I/O, suppression and undeclared inputs', () => {
  for (const name of WORKFLOW_FORBIDDEN_NAMES)
    assert.ok(LOGIC_BLOCK_FORBIDDEN_NAMES.has(name), name);
  for (const body of [
    'return { charge: Date.now() };',
    'return { charge: Math.random() };',
    "return { charge: Math['random']() };",
    'return { charge: (globalThis as never as number) };',
    'return { charge: eval("1") };',
    "return { charge: new Function('return 1')() };",
    'fetch("x"); return { charge: 1 };',
    '// @ts-ignore\nreturn { charge: input.missing };',
    'return { charge: input.missing };',
    'return { charge: "one" };',
    'return { charge: 1 }; }\nfunction other() {',
    "import('x'); return { charge: 1 };",
    'sdk.operation("x", {}); return { charge: 1 };',
  ])
    assert.throws(() => compileLogicBlock(scalar(body)), body);
});

test('a failing example refuses the check and names the example', async () => {
  const wrong = LogicBlockDefinitionSchema.parse({
    ...RENTAL_CHARGE,
    examples: [
      RENTAL_CHARGE.examples[0]!,
      {
        ...RENTAL_CHARGE.examples[1]!,
        output: { ...RENTAL_CHARGE.examples[1]!.output, charge: 7084 },
      },
    ],
  });
  const check = await checkLogicBlock(wrong);
  assert.equal(check.status, 'failed');
  assert.deepEqual(
    check.status === 'failed' && check.examples.map(({ passed }) => passed),
    [true, false],
  );
  assert.match(
    logicBlockCheckIssues(check).join(' '),
    /two-day minimum with 15% off” expected .*7084.* but got .*7083/u,
  );
  const refused = await checkLogicBlock(
    scalar('return { charge: Date.now() };'),
  );
  assert.equal(refused.status, 'refused');
  // An example whose values do not match the declared ports is not a block.
  assert.equal(
    LogicBlockDefinitionSchema.safeParse({
      ...RENTAL_CHARGE,
      examples: [{ label: 'Bad', input: { days: 1.5 }, output: {} }],
    }).success,
    false,
  );
});

test('the assistant and the Customize form propose the same calculation, through the same member', async () => {
  const member = { kind: 'saveLogicBlock', block: RENTAL_CHARGE };
  const drafted = await customization.draftPatchFromRequest(
    scriptedDrafter([
      () => ({
        text: '',
        toolCalls: [
          { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: member },
        ],
      }),
    ]),
    'Calculate rental charges using our weekend rates, a two-day minimum and customer discounts.',
    { choiceFields: [], lists: [], recordTypes: [] },
    { maximumRepairs: 0 },
  );
  assert.ok(drafted.status === 'parsed', JSON.stringify(drafted));
  const form = customization.logicBlockForm(RENTAL_CHARGE);
  const fromForm = customization.logicBlockFromForm(form);
  assert.equal(canonicalize(drafted.patch), canonicalize(fromForm));
  assert.equal(
    canonicalize(customization.CustomizationPatchSchema.parse(member)),
    canonicalize(drafted.patch),
  );
  assert.ok(customization.DRAFTER_KIND_NAMES.includes('saveLogicBlock'));
  assert.ok(!('saveLogicBlock' in customization.DRAFTER_EXCEPTIONS));
  // COMPANY-RULES-1 added `removeCompanyRule`; MOVE-IN-1 took the carry-in off
  // the list: the drafter proposes it like the form does.
  assert.equal(Object.keys(customization.DRAFTER_EXCEPTIONS).length, 6);
  // The owner edits an example in the same form; a bad line is named.
  assert.match(
    String(
      customization.logicBlockFromForm({ ...form, examples: 'Just a label' }),
    ),
    /Example 1/u,
  );
  assert.match(
    String(
      customization.logicBlockFromForm({
        ...form,
        inputs: 'days | number | Days',
      }),
    ),
    /type is one of/u,
  );
});

test('the reviewer reads the description, inputs, outputs, every example and the code', () => {
  const lines = customization.logicBlockReviewLines(undefined, [RENTAL_CHARGE]);
  const text = lines.join('\n');
  assert.match(text, /Adds calculation “Rental charge” \(rental-charge\)\./u);
  assert.match(text, /Saturdays and Sundays at the weekend rate/u);
  assert.match(text, /Reads only: First day \(start, date\);/u);
  assert.match(text, /Proposed lines \(lines, list of Day \(day, date\)/u);
  assert.match(
    text,
    /cannot read other records, post, approve or call anything/u,
  );
  assert.match(
    text,
    /Example “Friday to Sunday, no discount”: .* gives charge 40000/u,
  );
  assert.match(text, /\| const billedDays = Math\.max/u);
  assert.deepEqual(
    customization.logicBlockReviewLines([RENTAL_CHARGE], [RENTAL_CHARGE]),
    [],
  );
  assert.match(
    customization
      .logicBlockReviewLines(
        [RENTAL_CHARGE],
        [{ ...RENTAL_CHARGE, body: 'return x;' }],
      )
      .join('\n'),
    /^Updates calculation/u,
  );
});

test('the Customize editor shows the inputs, outputs, examples and each example result', () => {
  const form = customization.logicBlockForm(RENTAL_CHARGE);
  const html = logicBlockEditor(form, {
    status: 'failed',
    examples: [
      {
        label: 'Friday',
        passed: false,
        expected: { charge: 1 },
        actual: { values: { charge: 2 } },
      },
    ],
  });
  assert.match(html, /name="kind" value="saveLogicBlock"/u);
  assert.match(html, /name="intent" value="check">Run examples/u);
  assert.match(html, /data-example-passed="false"/u);
  assert.match(html, /a failing example cannot be drafted or approved/u);
  assert.match(html, /start \| date \| First day/u);
  assert.match(
    html,
    /lines \| rows \| Proposed lines\n {2}day \| date \| Day/u,
  );
});
