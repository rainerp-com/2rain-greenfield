/**
 * RING-1: what a program states, read by the check and by the one contract that
 * forms, files, programs and the assistant share; the proposal for a program
 * that states nothing; and the same ring around a workflow. On made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CodeRingSchema,
  codeQuarrels,
  codeRingProblem,
  isStated,
  neededByCode,
  proposedRing,
  type CodeRing,
} from '../../packages/canonical-model/src/code-ring.js';
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { casesOfValues } from '../../packages/canonical-model/src/config-condition.js';
import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/logic-block.js';
import {
  proposedStates,
  statesWords,
  waitsEnd,
  WorkflowStatesSchema,
  workflowStatesProblem,
} from '../../packages/canonical-model/src/workflow-ring.js';
import {
  logicBlockForm,
  logicBlockFromForm,
  questionedBlock,
  statedProposal,
} from '../../packages/customization/src/logic-block-draft.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { logicBlockReviewLines } from '../../packages/customization/src/logic-block-review.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  applyLogicBlockUses,
  logicBlocksUsedOn,
} from '../../packages/postgres-provider/src/logic-block-binding.js';
import { logicBlockUseIssues } from '../../packages/postgres-provider/src/logic-block-verification.js';
import { baseAuthored } from '../helpers/change-history-fixture.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { flowRelease, flowView } from '../helpers/workflow-flow-world.js';
import {
  check,
  code,
  compare,
  designOf,
  entity,
  field,
  fixed,
  operation,
  own,
  type,
} from '../helpers/config-made-up.js';

const WOOD = field('cask_wood');
const GRADE = field('cask_grade');
const PLACE = field('cask_place');
const cask = (...more: Row[]) =>
  type('Cask', [
    { label: 'Wood', type: 'text' },
    { label: 'Grade', type: 'text' },
    { label: 'Place', type: 'text' },
    ...more,
  ]);
/** A program that reads some boxes and fills one, with its statement. */
const program = (
  logicBlockId: string,
  reads: string[],
  fills: string,
  values: string[] | null,
  more: Row = {},
): Row => ({
  logicBlockId,
  label: `Program ${logicBlockId}`,
  description: 'One box out of others.',
  inputs: reads.map((_, at) => ({
    ...{ key: `in${String(at)}`, label: `In ${String(at)}`, type: 'text' },
  })),
  outputs: [{ key: 'out', label: 'Out', type: 'text' }],
  body: "return { out: 'low' };",
  examples: [
    {
      label: 'any',
      input: Object.fromEntries(reads.map((_, at) => [`in${String(at)}`, 'a'])),
      output: { out: 'low' },
    },
  ],
  uses: [
    {
      entityId: entity('cask'),
      inputs: reads.map((fieldId, at) => ({
        ...{ port: `in${String(at)}`, fieldId },
      })),
      sets: [{ port: 'out', fieldId: fills, when: 'always' }],
      guards: [],
    },
  ],
  ...(values && {
    ring: {
      ...{ reads: [...reads].sort(), needs: [...reads].sort() },
      answers: { out: { kind: 'oneOf', values } },
      ...{ refuses: [], asksYes: false },
    },
  }),
  ...more,
});
const faults = (design: Row) =>
  checkConfig(design).findings.filter(
    ({ answer, entityId }) =>
      answer === 'doesNotHold' && entityId === entity('cask'),
  );

test('a statement is written in the same step, goes through the form unchanged, and a wrong one is refused there', () => {
  const block = program('a', [WOOD], GRADE, ['low']);
  const parsed = LogicBlockDefinitionSchema.parse(block);
  const member = logicBlockFromForm(logicBlockForm(parsed));
  assert.ok(typeof member !== 'string', String(member));
  assert.deepEqual(member.block, parsed);
  const wrong = (ring: Partial<CodeRing>) =>
    LogicBlockDefinitionSchema.safeParse({
      ...block,
      ring: { ...(block.ring as CodeRing), ...ring },
    }).error?.issues[0]?.message ?? 'taken';
  assert.match(wrong({ reads: [] }), /reads “In 0”, and does not state it/u);
  assert.match(
    wrong({ needs: [] }),
    /cannot do without “In 0”, and does not state it/u,
  );
  assert.match(
    wrong({ reads: [GRADE, WOOD].sort() }),
    /states that it reads .*cask_grade, and does not/u,
  );
  assert.match(wrong({ asksYes: true }), /a calculation asks nobody/u);
  assert.match(wrong({ answers: {} }), /does not state what “out” may be/u);
  assert.match(
    wrong({ answers: { out: { kind: 'yesNo' } } }),
    /that it cannot be/u,
  );
  assert.match(
    wrong({
      refuses: [
        {
          ...{ reason: 'x', says: 'No.' },
          helps: { kind: 'change', fieldIds: [WOOD] },
        },
      ],
    }),
    /has no way to say it/u,
  );
  assert.equal(wrong({}), 'taken');
});

test('what it may be: a text and a day, as far as they are stated', () => {
  const text = { kind: 'text', most: 3 } as const;
  assert.deepEqual(
    ['abc', 'abcd', '', '  ', 3].map((one) => isStated(text, one)),
    [true, false, false, false, false],
  );
  assert.ok(isStated({ ...text, empty: true }, ''));
  assert.ok(isStated({ kind: 'day' }, '2027-01-01'));
  assert.ok(!isStated({ kind: 'day' }, 5));
});

test('the boxes a program needs: of one in a ring, that runs at every save, and that nobody before it fills in', () => {
  const of = (...blocks: Row[]) => [
    ...neededByCode({ logicBlocks: blocks }).entries(),
  ];
  assert.deepEqual(of(program('a', [WOOD], GRADE, ['low'])), [
    [WOOD, 'Program a'],
  ]);
  assert.deepEqual(of(program('a', [WOOD], GRADE, null)), []);
  // One that runs before it fills the box in; one that runs after it does not.
  const fills = (id: string) => program(id, [PLACE], WOOD, ['elm']);
  assert.deepEqual(of(program('b', [WOOD], GRADE, ['low']), fills('a')), [
    [PLACE, 'Program a'],
  ]);
  assert.deepEqual(
    of(program('a', [WOOD], GRADE, ['low']), fills('b')).map(([id]) => id),
    [WOOD, PLACE],
  );
  // One that only proposes a value for an empty box does not always run.
  const proposes = program('a', [WOOD], GRADE, ['low']);
  ((proposes.uses as Row[])[0]!.sets as Row[])[0]!.when = 'whenEmpty';
  assert.deepEqual(of(proposes), []);
});

test('the check reads the mark: a box that may stay empty without a word is told, a marked one is not', () => {
  const unmarked = (block: Row) => {
    const { types, hints } = checkConfig(designOf([cask(), code(block)]));
    return [
      types.get(entity('cask')),
      hints
        .filter(
          ({ kind, story }) => kind === 'fillIn' && story.includes('“Wood”'),
        )
        .map(({ subject }) => subject),
    ];
  };
  const held = program('a', [WOOD], GRADE, ['low']);
  assert.deepEqual(unmarked(held), ['holds', []]);
  // Only creation can run this default. Editing a blank Grade never does.
  ((held.uses as Row[])[0]!.sets as Row[])[0]!.when = 'whenEmpty';
  assert.deepEqual(unmarked(held), ['holds', [operation('cask_create')]]);
  // And of one that states nothing it is not known what it does.
  assert.equal(unmarked(program('a', [WOOD], GRADE, null))[0], 'notKnown');
});

test('the mark stands in the one contract that forms, files, programs and the assistant read, and a box that a form hides is refused', async () => {
  const made = async (values: string[] | null) => {
    const { compiled } = flowRelease([
      cask(),
      code(program('a', [WOOD], GRADE, values)),
    ]);
    const { application } = parseCompiledApplication(compiled);
    const payload = (await flowView(compiled)).projections.operation.payload;
    return {
      payload,
      design: JSON.parse(
        new TextDecoder().decode(application.normalizedDefinitionBytes),
      ) as Row,
      contract: (local: string) =>
        (
          (payload as unknown as { operations: Row[] }).operations.find(
            ({ operationId }) => operationId === operation(local),
          )!.inputContract as { fields: Row[] }
        ).fields.find(({ fieldId }) => fieldId === WOOD)!,
    };
  };
  const held = await made(['low']);
  for (const local of ['cask_create', 'cask_update'])
    assert.deepEqual(
      [held.contract(local).required, held.contract(local).neededBy],
      [true, 'Program a'],
    );
  const bare = await made(null);
  assert.equal(bare.contract('cask_create').required, false);
  assert.ok(!('neededBy' in bare.contract('cask_create')));

  const issues = (change: (form: Row) => void) => {
    const design = structuredClone(held.design);
    change(
      (design.surfaces as Row[]).find((one) =>
        String(one.surfaceId).endsWith(':surface.custom_cask_form'),
      )!,
    );
    return logicBlockUseIssues(design, held.payload);
  };
  assert.deepEqual(
    issues(() => undefined),
    [],
  );
  const hides = /“Program a” needs “Wood”, and a form leaves it out/u;
  assert.match(issues((form) => (form.form = { omit: [WOOD] }))[0]!, hides);
  assert.match(
    issues(
      (form) => (form.layouts = [{ body: { showWhen: [{ field: WOOD }] } }]),
    )[0]!,
    hides,
  );
});

test('a default supplies Grade on creation, but an old blank record needs an editable Grade', async () => {
  const first = program('a', [PLACE], GRADE, ['low']);
  ((first.uses as Row[])[0]!.sets as Row[])[0]!.when = 'whenEmpty';
  const second = program('b', [GRADE], WOOD, ['low']);
  const made = async (...more: Row[]) => {
    const { compiled } = flowRelease([
      cask(),
      ...more,
      code(first),
      code(second),
    ]);
    const { application } = parseCompiledApplication(compiled);
    const payload = (await flowView(compiled)).projections.operation.payload;
    const design = JSON.parse(
      new TextDecoder().decode(application.normalizedDefinitionBytes),
    ) as Row;
    return { design, payload };
  };
  const { design, payload } = await made();
  const grade = (local: string) =>
    (payload as unknown as { operations: Row[] }).operations
      .filter((op) => op.operationId === operation(local))
      .flatMap((op) => (op.inputContract as { fields: Row[] }).fields)
      .find((box) => box.fieldId === GRADE)!;
  assert.equal(grade('cask_create').required, false);
  assert.equal(grade('cask_update').neededBy, 'Program b');
  assert.equal(grade('cask_update').required, true);
  assert.deepEqual(logicBlockUseIssues(design, payload), []);
  const save = (create: boolean, submitted: Row) =>
    applyLogicBlockUses({
      bound: logicBlocksUsedOn(design as never, entity('cask')),
      create,
      submitted,
      prior: create ? null : { [GRADE]: null },
      values: { [GRADE]: null, ...submitted },
      hasColumn: () => true,
      targetProblem: () => null,
      evaluate: async () => ({ status: 'evaluated', values: { out: 'low' } }),
    });
  assert.deepEqual(await save(true, { [PLACE]: 'here' }), {
    [GRADE]: 'low',
    [WOOD]: 'low',
  });
  await assert.rejects(
    save(false, {}),
    /“Grade” has to be filled in, because “Program b”/u,
  );
  assert.deepEqual(await save(false, { [GRADE]: 'low' }), { [WOOD]: 'low' });
  const hidden = structuredClone(design);
  (hidden.surfaces as Row[]).find((one) =>
    String(one.surfaceId).endsWith(':surface.custom_cask_form'),
  )!.form = { omit: [GRADE] };
  assert.match(
    logicBlockUseIssues(hidden, payload)[0]!,
    /“Program b” needs “Grade”, and a form leaves it out/u,
  );
  const locked = await made({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity('cask'),
    value: { kind: 'createOnly', fieldId: GRADE },
  });
  assert.match(
    logicBlockUseIssues(locked.design, locked.payload)[0]!,
    /“Program b” needs “Grade”, and nothing fills it in/u,
  );
});

test('a stated choice of spaces is empty to a condition and to a later calculation', () => {
  const cases = casesOfValues(
    [
      compare(
        own('cask_grade'),
        'equal',
        fixed({ kind: 'text', value: 'low' }),
      ),
    ],
    () => ({
      empty: false,
      filled: { can: 'no' },
      stated: { kind: 'oneOf', values: ['   '] },
    }),
  );
  assert.deepEqual([...cases.values()], [[{ status: 'absent' }]]);
  const first = program('a', [PLACE], GRADE, ['   ']);
  const second = program('b', [GRADE], WOOD, ['low']);
  assert.equal(
    neededByCode({ logicBlocks: [first, second] }).get(GRADE),
    'Program b',
  );
});

test('two programs that want different things of one box are a fault', () => {
  const both = (one: string[], other: string[]) =>
    designOf([
      cask(),
      code(program('a', [WOOD], GRADE, one)),
      code(program('b', [WOOD], GRADE, other)),
    ]);
  const [found] = faults(both(['low'], ['high']));
  assert.equal(found?.block, 'own code');
  assert.match(
    found.story,
    /“Program a” and “Program b” both give “Grade” a value at every save/u,
  );
  // Both always say the one same thing: they want the same.
  assert.deepEqual(faults(both(['low'], ['low'])), []);
  // One may leave empty what the other cannot do without.
  const emptied = (values: string[]) =>
    designOf([
      cask(),
      code(program('a', [WOOD], GRADE, values)),
      code(program('b', [GRADE], PLACE, ['there'])),
    ]);
  assert.match(
    faults(emptied(['low', '']))[0]?.story ?? '',
    /“Program a” may leave “Grade” empty, and “Program b” cannot do without it/u,
  );
  assert.deepEqual(faults(emptied(['low'])), []);
  assert.deepEqual(codeQuarrels(emptied(['low'])), []);
});

test('two fixed amounts agree only at their stored decimal places', () => {
  const amount = (logicBlockId: string, value: number, decimals: number) =>
    LogicBlockDefinitionSchema.parse(
      program(logicBlockId, [WOOD], GRADE, null, {
        outputs: [{ key: 'out', label: 'Out', type: 'integer' }],
        body: `return { out: ${String(value)} };`,
        examples: [
          { label: 'any', input: { in0: 'oak' }, output: { out: value } },
        ],
        uses: [
          {
            entityId: entity('cask'),
            inputs: [{ port: 'in0', fieldId: WOOD }],
            sets: [{ port: 'out', fieldId: GRADE, when: 'always', decimals }],
            guards: [],
          },
        ],
        ring: {
          reads: [WOOD],
          needs: [WOOD],
          refuses: [],
          asksYes: false,
          answers: { out: { kind: 'between', least: value, most: value } },
        },
      }),
    );
  const compare = (whole: number, hundredths: number) =>
    codeQuarrels({
      logicBlocks: [amount('a', whole, 0), amount('b', hundredths, 2)],
    });
  assert.deepEqual(
    compare(100, 100).map(({ kind }) => kind),
    ['both'],
    'two different stored amounts were treated as the same',
  );
  assert.deepEqual(compare(1, 100), []);
  assert.deepEqual(compare(-1, -100), []);
  assert.deepEqual(compare(0, 0), []);
});

test('the answers of two programs are asked together with every check of the record', () => {
  const V6 = { schemaVersion: 'v6' } as const;
  const is = (local: string) =>
    compare(
      own(`cask_${local}`),
      'equal',
      fixed({ kind: 'text', value: 'low' }),
    );
  const pair = (place: string[]) =>
    designOf([
      cask(),
      code(program('a', [WOOD], GRADE, ['low', 'high'])),
      code(program('b', [WOOD], PLACE, place)),
      check('cask', 'pair', {
        ...{ ...V6, kind: 'not' },
        term: {
          ...{ ...V6, kind: 'all' },
          terms: [is('grade'), is('place')],
        },
      }),
    ]);
  assert.match(
    faults(pair(['low', 'high']))[0]?.story ?? '',
    /may answer “low” for “Grade” and “low” for “Place”/u,
  );
  assert.deepEqual(faults(pair(['high'])), []);
});

test('one press: what its type and its runs say, as a proposal that holds', () => {
  const block = LogicBlockDefinitionSchema.parse({
    ...program('a', [WOOD], GRADE, null),
    outputs: [
      { key: 'out', label: 'Out', type: 'text' },
      { key: 'size', label: 'Size', type: 'integer' },
      { key: 'ok', label: 'Ok', type: 'boolean' },
    ],
    examples: [
      {
        ...{ label: 'any', input: { in0: 'a' } },
        output: { out: 'low', size: 3, ok: true },
      },
    ],
    uses: [
      {
        entityId: entity('cask'),
        inputs: [{ port: 'in0', fieldId: WOOD }],
        sets: [
          { port: 'out', fieldId: GRADE, when: 'always' },
          {
            ...{ port: 'size', fieldId: field('cask_size'), when: 'always' },
            ...{ minimum: 0, maximum: 40 },
          },
        ],
        guards: [{ port: 'ok', message: 'Not this wood.' }],
      },
    ],
  }) as LogicBlockDefinition;
  const fields = [
    {
      fieldId: GRADE,
      fieldType: { kind: 'textFieldType', maximumLength: 120 },
    },
    { fieldId: field('cask_size'), fieldType: { kind: 'integerFieldType' } },
  ];
  const runs = [{ out: 'low', size: 3, ok: true }];
  const ring = proposedRing(block, fields, runs);
  assert.equal(codeRingProblem(block, ring), null);
  assert.deepEqual(CodeRingSchema.parse(ring), {
    ...{ reads: [WOOD], needs: [WOOD], asksYes: false },
    answers: {
      out: { kind: 'text', most: 120 },
      size: { kind: 'between', least: 0, most: 40 },
      ok: { kind: 'yesNo' },
    },
    refuses: [
      {
        ...{ reason: 'ok', says: 'Not this wood.' },
        helps: { kind: 'change', fieldIds: [WOOD] },
      },
    ],
  });
  // A run that left the box empty widens it; a choice has its own answers.
  assert.deepEqual(
    proposedRing(block, fields, [...runs, { out: '', size: 3, ok: true }])
      .answers.out,
    { kind: 'text', most: 120, empty: true },
  );
  assert.deepEqual(
    proposedRing(
      block,
      [
        {
          fieldId: GRADE,
          fieldType: {
            kind: 'enumFieldType',
            options: [{ optionId: 'low' }, { optionId: 'high' }],
          },
        },
      ],
      runs,
    ).answers.out,
    { kind: 'oneOf', values: ['low', 'high'] },
  );
  const asked = questionedBlock(block);
  assert.ok(asked.examples.length > block.examples.length);
  assert.ok(asked.examples.some(({ input }) => input.in0 === ''));
  const said = statedProposal(block, fields, runs);
  assert.ok(typeof said !== 'string', String(said));
  assert.match(said.gave, /^Out: "low"; Size: 3; Ok: true$/u);
});

test('whoever approves reads the statement; without one the review is what it was', () => {
  const words = (block: Row) =>
    logicBlockReviewLines(undefined, [
      LogicBlockDefinitionSchema.parse(block) as LogicBlockDefinition,
    ]).join('\n');
  const stated = words(program('a', [WOOD], GRADE, ['low', 'high']));
  assert.match(stated, /is held to it at every run/u);
  assert.match(stated, /Out is one of “low”, “high”/u);
  assert.match(stated, /it asks nobody for a yes/u);
  assert.doesNotMatch(
    words(program('a', [WOOD], GRADE, null)),
    /states|statement/u,
  );
});

test('a new version of ours: the statement goes along to the byte, and one that states nothing stays so', () => {
  const ours = structuredClone(baseAuthored()) as Row;
  const [first] = ours.entities as Row[];
  first!.label = `${String(first!.label)} (new)`;
  for (const values of [['low', 'high'], null]) {
    const block = program('a', [WOOD], GRADE, values);
    const chain = [cask(), code(block)].map((one) => {
      const parsed = parseCustomizationPatch(one);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    });
    const [before, after] = [baseAuthored(), ours].map((base) => {
      const made = replayCustomizationPatches(base as never, chain);
      assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 400));
      return made.authored as Row;
    });
    assert.deepEqual(after!.logicBlocks, before!.logicBlocks);
    assert.deepEqual(
      (after!.logicBlocks as Row[])[0]!.ring,
      (block as { ring?: unknown }).ring,
    );
    assert.equal((after!.entities as Row[])[0]!.label, first!.label);
  }
});

// ------------------------------------------------- the ring of a workflow
const MAKE = operation('cask_create');
const make = (values: Row) => ({
  ...{ kind: 'operation', id: MAKE },
  input: { recordId: 'x', values, relations: {} },
});
const DAY = 86_400_000;

test('a workflow fills in and waits for what it states, and for nothing else', () => {
  const states = WorkflowStatesSchema.parse({
    fills: [{ act: MAKE, always: [WOOD], perhaps: [GRADE] }],
    waits: [
      { for: 'answer', atMostDays: 3 },
      { for: 'time', atMostDays: 3 },
    ],
  });
  const said = (call: unknown) => workflowStatesProblem(states, call);
  assert.equal(said(make({ [WOOD]: 'oak' })), null);
  assert.equal(said(make({ [WOOD]: 'oak', [GRADE]: 'low' })), null);
  assert.match(
    said(make({ [WOOD]: 'oak', [PLACE]: 'here' })) ?? '',
    /fills in .*cask_place .* does not state it/u,
  );
  for (const values of [{}, { [WOOD]: '' }, { [WOOD]: null }])
    assert.match(
      said(make(values)) ?? '',
      /always fills in .*cask_wood .* leaves it empty/u,
    );
  assert.equal(said({ kind: 'now' }), null);
  assert.equal(said({ kind: 'sleep', milliseconds: 3 * DAY }), null);
  assert.match(
    said({ kind: 'sleep', milliseconds: 4 * DAY }) ?? '',
    /longer than the 3 days/u,
  );
  const waits = (...branches: unknown[]) => said({ kind: 'waitFor', branches });
  assert.equal(waits({ ticket: 0 }, { milliseconds: DAY }), null);
  // An answer alone may never come, and it states that it goes on after three.
  assert.match(waits({ ticket: 0 }) ?? '', /longer than the 3 days/u);
  assert.match(waits({ day: '2027-01-02' }) ?? '', /waits for a day/u);
  assert.ok(waitsEnd(states));
  assert.ok(!waitsEnd({ fills: [], waits: [{ for: 'answer' }] }));
});

test('what a workflow states is proposed out of its own examples, and its examples pass it', () => {
  const runs = [
    [
      make({ [WOOD]: 'oak', [GRADE]: 'low' }),
      { kind: 'sleep', milliseconds: 2 * DAY },
    ],
    [make({ [WOOD]: 'elm' }), { kind: 'waitFor', branches: [{ ticket: 0 }] }],
  ];
  const states = WorkflowStatesSchema.parse(proposedStates(runs));
  assert.deepEqual(states, {
    fills: [{ act: MAKE, always: [WOOD], perhaps: [GRADE] }],
    waits: [{ for: 'answer' }, { for: 'time', atMostDays: 2 }],
  });
  for (const call of runs.flat())
    assert.equal(workflowStatesProblem(states, call), null);
  // One call that fills in nothing: then no field is filled in every time.
  const bare = [make({ [WOOD]: 'oak' }), make({})];
  const loose = WorkflowStatesSchema.parse(proposedStates([bare]));
  assert.deepEqual(loose.fills, [{ act: MAKE, always: [], perhaps: [WOOD] }]);
  for (const call of bare)
    assert.equal(workflowStatesProblem(loose, call), null);
});

test('an answer that a day of the calendar ends is stated as just that, and never as so many days', () => {
  const answerOr = (...more: unknown[]) => ({
    ...{ kind: 'waitFor', branches: [{ ticket: 0 }, ...more] },
  });
  const byDay = answerOr({ day: '2027-06-01' });
  const states = WorkflowStatesSchema.parse(proposedStates([[byDay]]));
  assert.deepEqual(states.waits, [
    { for: 'answer', untilDay: true },
    { for: 'day' },
  ]);
  assert.equal(workflowStatesProblem(states, byDay), null);
  assert.ok(waitsEnd(states));
  assert.match(
    statesWords(states, String),
    /waits for an answer, until a day it names; a day\./u,
  );
  assert.match(
    workflowStatesProblem(states, answerOr()) ?? '',
    /without the day it states/u,
  );
  // So many days are so many days: a day in June is none of them.
  const days = WorkflowStatesSchema.parse({
    fills: [],
    waits: [{ for: 'answer', atMostDays: 5 }, { for: 'day' }],
  });
  assert.match(
    workflowStatesProblem(days, byDay) ?? '',
    /longer than the 5 days/u,
  );
  const both = [byDay, answerOr({ milliseconds: 2 * DAY })];
  const mixed = WorkflowStatesSchema.parse(proposedStates([both]));
  assert.deepEqual(mixed.waits[0], {
    ...{ for: 'answer', atMostDays: 2, untilDay: true },
  });
  for (const call of both)
    assert.equal(workflowStatesProblem(mixed, call), null);
});

test('the check reads what a workflow states that it fills in', async () => {
  const withRun = (states?: { waits: unknown[] }, block?: Row) => {
    const design = designOf([
      cask({ label: 'Cooper', type: 'text', required: true }),
      type('Order'),
      ...(block ? [code(block)] : []),
    ]);
    design.workflows = [
      {
        ...{ schemaVersion: 'v6', workflowId: 'makes-casks' },
        bodyDigest: 'a'.repeat(64),
        trigger: {
          ...{ kind: 'recordCreated', triggerVersion: 'v1' },
          recordTypeId: entity('order'),
        },
        grants: {
          ...{ operations: [MAKE], queries: [] },
          ...(states ? { states } : {}),
        },
      },
    ];
    const findings = checkConfig(design).findings.filter(
      ({ subject }) => subject === 'makes-casks',
    );
    // The values and choices in the body remain unknown, even after the
    // workflow states every box. Check that separately from each operation.
    const body = findings.filter(({ block }) => block === 'workflow run');
    assert.deepEqual(
      body.map(({ answer }) => answer),
      ['notKnown'],
    );
    if (states) {
      assert.match(body[0]!.story, /which values it puts into a new record/u);
      assert.doesNotMatch(body[0]!.story, /in no declaration/u);
      assert.equal(
        body[0]!.story.includes('business calendar'),
        states.waits.length > 0,
      );
    } else assert.match(body[0]!.story, /in no declaration/u);
    return findings.filter(({ block }) => block !== 'workflow run');
  };
  const name = field('cask_name');
  const cooper = field('cask_cooper');
  const fills = (always: string[], perhaps: string[] = []) => ({
    ...{ fills: [{ act: MAKE, always: [...always].sort(), perhaps }] },
    waits: [],
  });
  assert.match(
    withRun()[0]?.story ?? '',
    /What it puts in stands in its own code/u,
  );
  assert.deepEqual(withRun(fills([name, cooper])), []);
  assert.deepEqual(
    withRun({ ...fills([name, cooper]), waits: [{ for: 'day' }] }),
    [],
  );
  const [never] = withRun(fills([name]));
  assert.equal(never?.answer, 'doesNotHold');
  assert.match(never.story, /needs “Cooper”, and states that it never fills/u);
  assert.equal(withRun(fills([name], [cooper]))[0]?.answer, 'notKnown');

  // This program reads Wood only to supply a missing Grade. Ask the same
  // save that a workflow uses, with and without the stated Grade.
  const block = program('default', [WOOD], GRADE, ['low']);
  ((block.uses as Row[])[0]!.sets as Row[])[0]!.when = 'whenEmpty';
  const bound = logicBlocksUsedOn(
    designOf([cask(), code(block)]) as never,
    entity('cask'),
  );
  const save = (submitted: Row) =>
    applyLogicBlockUses({
      bound,
      create: true,
      submitted,
      prior: null,
      values: submitted,
      hasColumn: () => true,
      targetProblem: () => null,
      evaluate: async () =>
        assert.fail('the default should be skipped or missing its input'),
    });
  assert.deepEqual(await save({ [GRADE]: 'given' }), {});
  await assert.rejects(save({}), /Wood/u);
  assert.deepEqual(
    withRun(fills([name, cooper, GRADE]), block),
    [],
    'a supplied grade was said to need the default',
  );
  const [possible] = withRun(fills([name, cooper], [GRADE]), block);
  assert.equal(possible?.answer, 'notKnown');
  assert.match(possible.story, /may need “Wood”/u);
  const [required] = withRun(fills([name, cooper]), block);
  assert.equal(required?.answer, 'doesNotHold');
  assert.match(required.story, /needs “Wood”/u);
  const [independent] = withRun(fills([name, GRADE]), block);
  assert.equal(independent?.answer, 'doesNotHold');
  assert.match(independent.story, /needs “Cooper”/u);
});
