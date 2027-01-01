/**
 * SETUP-CHECK-1: programs that misbehave on purpose, run in the real isolate.
 * Each is found before approval, or caught at the run. "Before approval" is of
 * two kinds that are kept apart: a PROOF (the check of the design) and a TEST
 * (the program's own examples). R1 to R3 of the reader stand at the end.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  codeRingProblem,
  RING_CATCHES,
  type CodeRing,
} from '../../packages/canonical-model/src/code-ring.js';
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  LogicBlockDefinitionSchema,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/logic-block.js';
import { questionedBlock } from '../../packages/customization/src/logic-block-draft.js';
import {
  askRules,
  readRules,
  rulesOnMove,
} from '../../packages/postgres-provider/src/company-rule-press.js';
import {
  applyLogicBlockUses,
  LogicBlockUseRefusal,
  logicBlocksUsedOn,
} from '../../packages/postgres-provider/src/logic-block-binding.js';
import {
  evaluateApprovedLogicBlock,
  releaseLogicBlockIssues,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { checkLogicBlock } from '../../packages/postgres-provider/src/logic-block.js';
import { verifyLogicBlockInSandbox } from '../../packages/postgres-provider/src/logic-block-verification.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  cleaningRule,
  HIRE,
  HOURS,
  RETURNED,
  RETURNED_OP,
} from '../helpers/company-rule-fixture.js';
import '../helpers/company-code-here.js';
import { customerAChanges } from '../helpers/company-rule-hires.js';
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
  permission,
  type,
  whole,
} from '../helpers/config-made-up.js';

const LITRES = field('cask_litres');
const GRADE = field('cask_grade');
/** Grades a cask, and refuses an empty one with a reason. */
const grading = (body: string, more: Row = {}): Row => ({
  logicBlockId: 'cask-grade',
  label: 'Cask grade',
  description: 'Small or large; an empty cask is refused.',
  inputs: [{ key: 'litres', label: 'Litres', type: 'integer' }],
  outputs: [
    { key: 'grade', label: 'Grade', type: 'text' },
    { key: 'why', label: 'Why not', type: 'text' },
  ],
  body,
  examples: [
    {
      label: 'ten litres',
      input: { litres: 10 },
      output: { grade: 'small', why: '' },
    },
  ],
  uses: [
    {
      entityId: entity('cask'),
      inputs: [{ port: 'litres', fieldId: LITRES }],
      sets: [{ port: 'grade', fieldId: GRADE, when: 'always' }],
      guards: [],
    },
  ],
  ...more,
});
const GOOD =
  "if (input.litres < 1) return { grade: '', why: 'empty' }; return { grade: input.litres > 50 ? 'large' : 'small', why: '' };";
const RING: CodeRing = {
  reads: [LITRES],
  needs: [LITRES],
  asksYes: false,
  answers: { grade: { kind: 'oneOf', values: ['small', 'large'] } },
  reasonPort: 'why',
  refuses: [
    {
      reason: 'empty',
      says: 'An empty cask has no grade. Write how many litres it holds.',
      helps: { kind: 'change', fieldIds: [LITRES] },
    },
  ],
};
const caskType = () =>
  type('Cask', [
    { label: 'Litres', type: 'number', required: true },
    { label: 'Grade', type: 'text', required: true },
  ]);
/** The program with this statement, put there past the form: so a design that
 * was stored could hold a wrong one. */
const stating = (design: Row, ring: CodeRing | null) => {
  if (ring)
    (design.logicBlocks as Row[]).find(
      ({ logicBlockId }) => logicBlockId === 'cask-grade',
    )!.ring = structuredClone(ring);
  return design;
};
const casks = (body = GOOD, ring: CodeRing | null = RING, ...more: unknown[]) =>
  stating(designOf([caskType(), code(grading(body)), ...more]), ring);
const about = (design: Row) =>
  checkConfig(design).findings.filter(
    ({ entityId }) => entityId === entity('cask'),
  );

type Save = Parameters<typeof applyLogicBlockUses>[0];
/** One save of a cask, as the interpreter prepares it. */
const save = (design: Row, values: Row, more: Partial<Save> = {}) =>
  applyLogicBlockUses({
    bound: logicBlocksUsedOn(design as never, entity('cask')),
    create: true,
    values,
    submitted: values,
    prior: null,
    hasColumn: () => true,
    targetProblem: () => null,
    evaluate: (block, readable) => evaluateApprovedLogicBlock(block, readable),
    ...more,
  });
/** A save that is refused by the ring, in these words. */
const refused = (run: Promise<unknown>, words: RegExp) =>
  assert.rejects(run, (error: unknown) => {
    assert.ok(error instanceof LogicBlockUseRefusal, String(error));
    assert.equal(error.code, 'MODULE_LOGIC_RING_REFUSED');
    assert.match(error.message, words);
    return true;
  });

const caughtWith = (design: Row, code: string, words: RegExp) =>
  assert.rejects(
    save(design, { [LITRES]: '10' }),
    (error: unknown) =>
      error instanceof LogicBlockUseRefusal &&
      error.code === code &&
      words.test(error.message),
  );

/** Caught at this, nothing is saved, and it says who can take it off. */
const caught = (
  design: Row,
  at: keyof typeof RING_CATCHES,
  more: Partial<Save> = {},
  values: Row = { [LITRES]: '10', [GRADE]: 'typed by hand' },
) =>
  refused(
    save(design, values, more),
    new RegExp(
      `^“Cask grade” ${RING_CATCHES[at]}.*Nothing was saved\\. The owner can mend “Cask grade” or take it off: in Customize`,
      'u',
    ),
  );

test('a program in its ring: the design holds, a stated answer is taken, a stated no says what helps', async () => {
  const design = casks();
  assert.deepEqual(about(design), []);
  assert.equal(checkConfig(design).types.get(entity('cask')), 'holds');
  // Without a ring the same program is "not known", never good.
  assert.equal(
    checkConfig(casks(GOOD, null)).types.get(entity('cask')),
    'notKnown',
  );
  assert.deepEqual(await save(design, { [LITRES]: '80' }), {
    [GRADE]: 'large',
  });
  await assert.rejects(
    save(design, { [LITRES]: '0' }),
    /Write how many litres it holds\.$/u,
  );
});

test('1. always no: its own example fails before approval, and every save is refused', async () => {
  const design = casks("return { grade: '', why: 'empty' };");
  // A test, no proof: the example it states asks for a yes.
  assert.equal((await releaseLogicBlockIssues(design)).length, 1);
  await refused(
    save(design, { [LITRES]: '10' }),
    /^An empty cask has no grade/u,
  );
});

test('2. no, for a reason it never stated', () =>
  caught(
    casks("return { grade: '', why: 'I do not feel like it' };"),
    'reasonNotStated',
  ));

test('accepting its own example still requires a stated answer at draft and release', async () => {
  const onlySmall: CodeRing = {
    ...RING,
    answers: { grade: { kind: 'oneOf', values: ['small'] } },
  };
  const withExample = (litres: number, grade: string, why: string) =>
    code(
      grading(GOOD, {
        ring: onlySmall,
        examples: [
          { label: 'one cask', input: { litres }, output: { grade, why } },
        ],
      }),
    ).block as unknown as LogicBlockDefinition;
  const wrong = withExample(80, 'large', '');
  const draft = await verifyLogicBlockInSandbox(wrong);
  assert.equal(draft.status, 'failed');
  assert.match(
    JSON.stringify(draft.examples[0]!.actual),
    /gave an answer that it does not state/u,
  );
  assert.match(
    (await releaseLogicBlockIssues({ logicBlocks: [wrong] }))[0]!,
    /gave an answer that it does not state/u,
  );
  const validNo = withExample(0, '', 'empty');
  assert.equal((await checkLogicBlock(validNo)).status, 'passed');
  assert.deepEqual(
    await releaseLogicBlockIssues({ logicBlocks: [validNo] }),
    [],
  );
  const questions = questionedBlock(wrong);
  assert.equal(questions.ring, undefined);
  assert.equal(wrong.ring, onlySmall);
  const tried = await checkLogicBlock(questions);
  assert.ok(tried.status !== 'refused');
  assert.deepEqual(tried.examples[0]?.actual, {
    values: { grade: 'large', why: '' },
  });
});

test('a stated refusal at the first use must also hold at the second', async () => {
  const other = field('drum_litres');
  const guard = { port: 'full', message: 'Fill it.' };
  const block = (both: boolean) =>
    LogicBlockDefinitionSchema.parse(
      code(
        grading("return { grade:'', full:false };", {
          outputs: [
            { key: 'grade', label: 'Grade', type: 'text' },
            { key: 'full', label: 'Full', type: 'boolean' },
          ],
          examples: [
            {
              label: 'empty',
              input: { litres: 0 },
              output: { grade: '', full: false },
            },
          ],
          ring: {
            reads: [LITRES, other].sort(),
            needs: [LITRES, other].sort(),
            answers: { ...RING.answers, full: { kind: 'yesNo' } },
            refuses: [{ ...RING.refuses[0]!, reason: 'full' }],
            asksYes: false,
          },
          uses: ['cask', 'drum'].map((id) => ({
            entityId: entity(id),
            inputs: [{ port: 'litres', fieldId: field(`${id}_litres`) }],
            sets: [
              { port: 'grade', fieldId: field(`${id}_grade`), when: 'always' },
            ],
            guards: both || id === 'cask' ? [guard] : [],
          })),
        }),
      ).block,
    );
  assert.deepEqual(
    await releaseLogicBlockIssues({ logicBlocks: [block(true)] }),
    [],
  );
  assert.match(
    (await releaseLogicBlockIssues({ logicBlocks: [block(false)] }))[0]!,
    /gave an answer that it does not state/u,
  );
});

test('3. an answer outside its list', () =>
  caught(casks("return { grade: 'enormous', why: '' };"), 'outsideItsList'));

test('a refusal output can neither promise a value nor clear a grade', async () => {
  const declares: CodeRing = {
    ...RING,
    answers: { ...RING.answers, why: { kind: 'oneOf', values: ['large'] } },
  };
  for (const [ring, writes] of [
    [RING, true],
    [declares, false],
    [declares, true],
  ] as const) {
    const design = casks(GOOD, ring);
    (design.fields as Row[]).find(
      ({ fieldId }) => fieldId === GRADE,
    )!.presence = 'optional';
    const block = (design.logicBlocks as LogicBlockDefinition[])[0]!;
    if (writes) block.uses![0]!.sets[0]!.port = 'why';
    assert.match(codeRingProblem(block, ring)!, /uses “why” for its reason/u);
    // A release that slipped past admission must stop before the write too.
    await assert.rejects(
      save(
        design,
        { [LITRES]: '10', [GRADE]: 'large' },
        {
          create: false,
          submitted: { [LITRES]: '10' },
          prior: { [GRADE]: 'large' },
        },
      ),
      (error: unknown) =>
        error instanceof LogicBlockUseRefusal &&
        error.code === 'MODULE_LOGIC_RING_REFUSED' &&
        error.message.includes(RING_CATCHES.outsideItsList),
      'the refusal output was accepted as a value on an edit',
    );
  }
});

test('4. it empties a must: also where it states that it may', async () => {
  await caught(casks("return { grade: '', why: '' };"), 'outsideItsList');
  const may: CodeRing = {
    ...RING,
    answers: { grade: { kind: 'oneOf', values: ['small', 'large', ''] } },
  };
  await caughtWith(
    casks("return { grade: '', why: '' };", may),
    'MODULE_LOGIC_VALUE_INVALID',
    /^“Cask grade” left a value empty that has to be filled in, for “Grade”\. Nothing was saved\./u,
  );
});

test('4b. without a ring the host refuses that by itself, since LOGIC-MUST-1', async () => {
  const design = casks("return { grade: '', why: '' };", null);
  await assert.rejects(
    applyLogicBlockUses({
      bound: logicBlocksUsedOn(design as never, entity('cask')),
      create: true,
      values: { [LITRES]: '10' },
      submitted: { [LITRES]: '10' },
      prior: null,
      hasColumn: () => true,
      targetProblem: () => null,
      evaluate: (block, readable) =>
        evaluateApprovedLogicBlock(block, readable),
    }),
    /gave Grade a value that is empty, but “Grade” must be filled/u,
  );
});

test('5. it never ends', () =>
  caught(casks('while (true) { /* never ends */ }'), 'tookTooLong'));

test('6. another answer the second time', async () => {
  // The isolate has no clock and no chance; a stand-in for one that would.
  let runs = 0;
  const design = casks();
  await caught(design, 'twoAnswers', {
    evaluate: (block, readable) =>
      evaluateApprovedLogicBlock(block, readable, {
        execute: async () => ({
          kind: 'done',
          output: JSON.stringify({
            grade: (runs += 1) % 2 ? 'small' : 'large',
            why: '',
          }),
        }),
      }),
  });
  // One that asks for chance is refused when it is drafted.
  assert.throws(
    () =>
      casks(
        "return { grade: Math.random() > 0.5 ? 'small' : 'large', why: '' };",
      ),
    /may not: random/u,
  );
});

test('7. it asks for a field that was taken off: found before approval, and caught', async () => {
  const design = structuredClone(casks());
  (design.fields as Row[]).find((one) => one.fieldId === LITRES)!.lifecycle =
    'retired';
  const [found] = about(design).filter(({ block }) => block === 'own code');
  assert.equal(found?.question, 'what');
  await assert.rejects(
    save(design, { [LITRES]: '10' }),
    /uses a field this record does not have/u,
  );
});

test('8. no, until something is done that nobody can do: found before approval', () => {
  const ring = (actId: string): CodeRing => ({
    ...RING,
    refuses: [{ ...RING.refuses[0]!, helps: { kind: 'act', actId } }],
  });
  const helped = casks(GOOD, ring(operation('cooper_create')), type('Cooper'));
  assert.deepEqual(about(helped), []);
  // To make the first cask, change a cask first: it waits for itself.
  assert.ok(
    about(casks(GOOD, ring(operation('cask_update')))).some(
      ({ question }) => question === 'order',
    ),
  );
  const design = structuredClone(helped);
  (design.permissions as Row[]).find(
    (one) => one.permissionId === permission('cooper_create'),
  )!.lifecycle = 'retired';
  // The root is told once, at the act nobody can do; what waits for it is not
  // good either.
  const report = checkConfig(design);
  assert.ok(
    report.findings.some(
      ({ subject, question }) =>
        subject === operation('cooper_create') && question === 'who',
    ),
  );
  assert.ok(report.waiting.get(entity('cask'))?.includes('New Cask'));
  assert.equal(report.types.get(entity('cask')), 'doesNotHold');
  assert.ok(
    about(casks(GOOD, ring(operation('cask_wave_a_flag')))).some(
      ({ block, question }) => block === 'own code' && question === 'what',
    ),
  );
});

test('9. what it says helps cannot help, for it reads no such field: found before approval', () => {
  const ring: CodeRing = {
    ...RING,
    refuses: [
      {
        ...RING.refuses[0]!,
        helps: { kind: 'change', fieldIds: [field('cask_name')] },
      },
    ],
  };
  const block = grading(GOOD) as unknown as LogicBlockDefinition;
  assert.equal(codeRingProblem(block, RING), null);
  assert.match(codeRingProblem(block, ring)!, /would stay the same/u);
  assert.ok(
    about(casks(GOOD, ring)).some(({ question }) => question === 'what'),
  );
});

test('10. an answer it states can never pass a check of the design: found before approval', () => {
  const found = about(
    casks(
      GOOD,
      RING,
      check(
        'cask',
        'never_large',
        compare(
          own('cask_grade'),
          'notEqual',
          fixed({ kind: 'text', value: 'large' }),
        ),
      ),
    ),
  );
  assert.ok(
    found.some(
      ({ block, story }) =>
        block === 'own code' && story.includes('may answer “large”'),
    ),
    JSON.stringify(found),
  );
});

test('11. it breaks, or gives what it never declared', async () => {
  await caught(casks("throw new Error('no');"), 'failed');
  await caught(
    casks("return { grade: 'small', why: '', price: 1 } as never;"),
    'otherShape',
  );
});

test('12. it says no and leaves the place for its reason empty', async () => {
  const block = grading("return { grade: 'small', why: '', ok: false };", {
    outputs: [
      ...(grading(GOOD).outputs as Row[]),
      { key: 'ok', label: 'Ok', type: 'boolean' },
    ],
    examples: [],
    uses: [
      {
        ...(grading(GOOD).uses as Row[])[0]!,
        guards: [{ port: 'ok', message: 'Not this one.' }],
      },
    ],
  });
  const design = stating(designOf([caskType(), code(block)]), {
    ...RING,
    answers: { ...RING.answers, ok: { kind: 'yesNo' } },
  });
  await caught(design, 'noWithoutReason');
});

// ------------------------------------------------- R1 to R3 of the reader
/** A cask with two answers of one program, and these checks. */
const twoAnswers = (
  answers: CodeRing['answers'],
  outputs: Row[],
  fields: Row[],
  ...checks: unknown[]
) =>
  stating(
    designOf([
      type('Cask', [
        { label: 'Litres', type: 'number', required: true },
        ...fields,
      ]),
      code(
        grading(
          `return ${JSON.stringify(Object.fromEntries(outputs.map(({ key, type: kind }) => [key, kind === 'integer' ? 3 : 'low'])))} as never;`,
          {
            outputs,
            examples: [],
            uses: [
              {
                entityId: entity('cask'),
                inputs: [{ port: 'litres', fieldId: LITRES }],
                sets: outputs.map(({ key }) => ({
                  port: key,
                  fieldId: field(`cask_${String(key)}`),
                  when: 'always',
                })),
                guards: [],
              },
            ],
          },
        ),
      ),
      ...checks,
    ]),
    { ...RING, reasonPort: undefined, answers, refuses: [] },
  );
const is = (local: string, value: string) =>
  compare(own(`cask_${local}`), 'equal', fixed({ kind: 'text', value }));
const V6 = { schemaVersion: 'v6' } as const;

test('R1. two stated answers that never go together are told before approval', () => {
  const both = (values: string[]) =>
    about(
      twoAnswers(
        {
          grade: { kind: 'oneOf', values },
          place: { kind: 'oneOf', values: ['low', 'high'] },
        },
        [
          { key: 'grade', label: 'Grade', type: 'text' },
          { key: 'place', label: 'Place', type: 'text' },
        ],
        [
          { label: 'Grade', type: 'text' },
          { label: 'Place', type: 'text' },
        ],
        check('cask', 'pair', {
          ...{ ...V6, kind: 'not' },
          term: {
            ...{ ...V6, kind: 'all' },
            terms: [is('grade', 'low'), is('place', 'low')],
          },
        }),
      ),
    ).filter(({ answer }) => answer === 'doesNotHold');
  const [found] = both(['low', 'high']);
  assert.equal(found?.block, 'own code');
  assert.match(
    found.story,
    /may answer “low” for “Grade” and “low” for “Place”/u,
  );
  assert.deepEqual(both(['high']), []);
});

test('R2. a stated range is asked, and not a list alone', () => {
  const range = (least: number, most: number, text = 'length') =>
    about(
      twoAnswers(
        { [text]: { kind: 'between', least, most } },
        [{ key: text, label: 'Length', type: 'integer' }],
        [{ label: 'Length', type: 'number' }],
        check(
          'cask',
          'long',
          compare(own('cask_length'), 'greaterThan', whole(9)),
        ),
      ),
    ).filter(({ answer }) => answer === 'doesNotHold');
  assert.equal(range(0, 5)[0]?.question, 'what');
  assert.match(range(5, 20)[0]!.story, /may answer “[5-9]”/u);
  assert.deepEqual(range(10, 20), []);
});

test('R3. a program that breaks is taken off: the record can still be made, or that is told', () => {
  const design = casks();
  assert.deepEqual(about(design), []);
  // The same must without a box: with the program off nobody can give it.
  const hidden = structuredClone(design) as Row;
  const form = (hidden.surfaces as Row[]).find((one) =>
    String(one.surfaceId).endsWith(':surface.custom_cask_form'),
  )!;
  form.form = {
    kind: 'surfaceForm',
    ...V6,
    ...(form.form as Row | undefined),
    omit: [GRADE],
  };
  const [found] = about(hidden);
  assert.deepEqual(
    [found?.question, found?.block, found?.of],
    ['where', 'own code', GRADE],
  );
  assert.match(found!.story, /takes it off/u);
  assert.equal(checkConfig(hidden).types.get(entity('cask')), 'doesNotHold');
});

test('a test is no proof: examples, inputs at the bounds, and what only the ring still catches', async () => {
  // Every whole number the field takes ends somewhere: draw there.
  const drawn = [0, 1, -1, 999_999_999, -999_999_999];
  const wrongAt = async (body: string) => {
    const design = casks(body);
    const [{ block }] = logicBlocksUsedOn(
      design as never,
      entity('cask'),
    ) as unknown as [{ block: LogicBlockDefinition }];
    const byExample = (await releaseLogicBlockIssues(design)).length > 0;
    let byDrawing = false;
    for (const litres of drawn)
      byDrawing ||=
        (await evaluateApprovedLogicBlock(block, { litres })).status !==
        'evaluated';
    return { design, byExample, byDrawing };
  };
  const loops = (when: string) =>
    `if (${when}) { while (true) { /* never ends */ } } ${GOOD}`;
  const large = await wrongAt(loops('input.litres > 90000'));
  assert.deepEqual([large.byExample, large.byDrawing], [false, true]);
  const one = await wrongAt(loops('input.litres === 4711'));
  assert.deepEqual([one.byExample, one.byDrawing], [false, false]);
  await caught(one.design, 'tookTooLong', {}, { [LITRES]: '4711' });
});

test('a required text of an action refuses blank spaces before asking for a step', () => {
  const block = cleaningRule({
    block: {
      inputs: [{ key: 'wood', label: 'Wood', type: 'text' }],
      body: 'return { service: true, charge: false };',
      examples: [
        {
          label: 'oak',
          input: { wood: 'oak' },
          output: { service: true, charge: false },
        },
      ],
      ring: {
        reads: [GRADE],
        needs: [GRADE],
        asksYes: true,
        refuses: [],
        answers: { service: { kind: 'yesNo' }, charge: { kind: 'yesNo' } },
      },
    },
    use: { inputs: [{ port: 'wood', fieldId: GRADE }] },
  }).block as unknown as LogicBlockDefinition;
  const rule = {
    block,
    use: block.uses![0]!,
    fields: new Map([
      [
        GRADE,
        {
          fieldId: GRADE,
          label: 'Grade',
          entity: { targetId: HIRE },
          fieldType: { kind: 'textFieldType' },
        },
      ],
    ]),
  };
  const read = (grade: string) =>
    readRules([rule], { revision: 1, values: { [GRADE]: grade } });
  assert.throws(() => read('   '), /needs a value\. Nothing was done/u);
  assert.deepEqual(read('oak').reads[0]!.read.readable, { wood: 'oak' });
});

test('a rule of an action: what fails is gone on without today, and a yes that can never be done is found', async () => {
  const pressed = (body: string) => {
    const block = cleaningRule({ block: { body } });
    return code(block.block);
  };
  const bodies = {
    'never ends': 'while (true) { /* never ends */ }',
    breaks: "throw new Error('no');",
    'answers otherwise': 'return { service: 1, charge: true } as never;',
  };
  const base = customerAChanges();
  for (const [name, body] of Object.entries(bodies)) {
    const design = designOf([...base, pressed(body)]);
    const rules = rulesOnMove(design as never, HIRE, RETURNED);
    const asked = await askRules(
      readRules(rules, { revision: 1, values: { [HOURS]: '251' } }),
      { tenant: 'ring' },
    );
    assert.equal(asked.failed, true, name);
    assert.ok(
      Object.values(asked.answers).every((yes) => !yes),
      name,
    );
  }
  const design = structuredClone(
    designOf([
      ...base,
      cleaningRuleWith('return { service: true, charge: false };'),
    ]),
  );
  const ofRule = () =>
    checkConfig(design).findings.filter(
      ({ block, subject, of }) =>
        block === 'own code' &&
        subject === RETURNED_OP &&
        of === 'cleaning-rule',
    );
  assert.deepEqual(ofRule(), []);
  (design.operations as Row[]).find((one) =>
    String(one.operationId).endsWith(
      ':operation.custom_loader_action_needs_service',
    ),
  )!.lifecycle = 'retired';
  assert.equal(ofRule().length, 1);
});
const cleaningRuleWith = (body: string) =>
  code(cleaningRule({ block: { body } }).block);
