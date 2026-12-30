/**
 * CODE-SCREEN-1: a program that draws a saved view, in the sandbox the
 * calculations run in, and the walls around it. What a picture may be made of
 * is in `test/unit/picture.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isDrawing,
  LogicBlockDefinitionSchema,
  logicBlockShown,
  writePicture,
  type Picture,
} from '../../packages/canonical-model/src/index.js';
import {
  checkLogicBlock,
  evaluateLogicBlock,
  logicBlockCheckIssues,
} from '../../packages/postgres-provider/src/logic-block.js';
import { logicBlockDeclarations } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  DRAFTER_KINDS,
  drafterCatalogLines,
} from '../../packages/customization/src/ai-draft-kinds.js';
import { draftingSystemPrompt } from '../../packages/customization/src/ai-draft.js';
import {
  drawingStart,
  logicBlockForm,
  logicBlockFromForm,
} from '../../packages/customization/src/index.js';
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';
import {
  yardBlock,
  yardBlockSource,
  YARD_ROWS,
} from '../helpers/drawing-fixture.js';
import '../helpers/company-code-here.js';

const input = (rows: readonly unknown[] = YARD_ROWS) => ({
  rows,
  today: '2027-03-10',
});
const drawWith = (body: string, rows?: readonly unknown[]) =>
  evaluateLogicBlock(yardBlock({ body }), input(rows));
const code = (one: Awaited<ReturnType<typeof evaluateLogicBlock>>) =>
  one.status === 'refused' ? one.code : one.values;

test('a yard of four machines: four shapes and four links; three when one is of a company the person may not see', async () => {
  const block = yardBlock();
  assert.ok(isDrawing(block) && !isDrawing(RENTAL_CHARGE));
  const check = await checkLogicBlock(block);
  assert.equal(check.status, 'passed', logicBlockCheckIssues(check).join(' '));
  for (const rows of [YARD_ROWS, YARD_ROWS.slice(0, 3)]) {
    const drawn = await evaluateLogicBlock(block, input(rows));
    assert.equal(drawn.status, 'evaluated');
    if (drawn.status !== 'evaluated') return;
    const { html, links, linksLeftOff } = writePicture(
      drawn.values.yard as Picture,
      new Map(rows.map(({ record, name }) => [record, name])),
      (id) => `/?record=${id}`,
    );
    assert.equal(html.match(/<rect /gu)?.length, rows.length);
    assert.deepEqual(
      links,
      rows.map(({ record }) => record),
    );
    assert.equal(linksLeftOff, 0);
    // The platform says what each record is called, whatever is drawn on it.
    assert.match(html, /<a href="[^"]*m-1" target="_top" title="Loader 1"/u);
    assert.equal(html.includes('Mixer 4'), rows.length === 4);
  }
});

test('an example says what the drawing links to and says; another link or a missing word fails it', async () => {
  for (const yard of [
    { links: ['m-1', 'm-2', 'm-3'], texts: [] },
    { links: ['m-2', 'm-1', 'm-3', 'm-4'], texts: [] },
    { links: ['m-1', 'm-2', 'm-3', 'm-4'], texts: ['Loader 9'] },
  ]) {
    const check = await checkLogicBlock(
      yardBlock({
        examples: [{ label: 'Wrong', input: input(), output: { yard } }],
      }),
    );
    assert.equal(check.status, 'failed', JSON.stringify(yard));
  }
  const shown = logicBlockShown(yardBlock(), input(), {
    yard: { children: [{ tag: 'p', record: 'm-9', children: ['x'] }] },
  });
  assert.deepEqual(shown.yard, {
    links: [],
    texts: ['x'],
    linksLeftOff: 1,
  });
});

test('a drawing draws and does nothing else: no use, no other output, no column it does not name', () => {
  const problem = (over: Partial<Record<string, unknown>>) => {
    const parsed = LogicBlockDefinitionSchema.safeParse(yardBlockSource(over));
    return parsed.success ? null : parsed.error.issues[0]!.message;
  };
  const source = yardBlockSource();
  assert.equal(problem({}), null);
  assert.match(problem({ draws: undefined })!, /which one it draws/u);
  assert.match(
    problem({
      uses: [
        {
          entityId: 'tenant.yard:entity.machine',
          inputs: [],
          sets: [],
          guards: [],
        },
      ],
    })!,
    /either calculates or draws/u,
  );
  assert.match(
    problem({
      outputs: [
        ...source.outputs,
        { key: 'count', label: 'Count', type: 'integer' },
      ],
    })!,
    /one picture and nothing else/u,
  );
  assert.match(
    problem({
      draws: { ...source.draws, columns: source.draws.columns.slice(1) },
    })!,
    /name is not filled/u,
  );
  // A value kept from a person is told apart from an empty one, or needed.
  assert.match(
    problem({
      draws: {
        ...source.draws,
        columns: source.draws.columns.map((one) => ({
          ...one,
          ...(one.port === 'price' && { hidden: 'record' }),
        })),
      },
    })!,
    /a yes-or-no column that is always there/u,
  );
  // Its name stands in sentences of ours and cannot end one.
  for (const label of ['Yard” is approved. “', 'Yard\nApproved'])
    assert.notEqual(problem({ label }), null, label);
  // What was seen while it was made does not travel with a copy.
  assert.match(
    problem({
      body: `${source.body}\n// 3f2b8c1e-5d47-4a90-8b11-2c9d0e7f6a55`,
    }) ?? '',
    /the ID of a record/u,
    'a record of this company would travel with a copy',
  );
  assert.match(
    problem({ draws: { ...source.draws, today: undefined } })!,
    /today is filled by nothing/u,
  );
  // A calculation keeps the rows it had: no empty cell and no picture.
  const parsed = LogicBlockDefinitionSchema.safeParse({
    ...RENTAL_CHARGE,
    outputs: [{ key: 'p', label: 'P', type: 'picture' }],
  });
  assert.equal(parsed.success, false);
});

test('the program is checked against the closed lists: a tag, attribute or style that is not there does not compile', async () => {
  assert.match(
    logicBlockDeclarations(yardBlock()),
    /type Output = \{ yard: Picture; \}/u,
  );
  assert.doesNotMatch(logicBlockDeclarations(RENTAL_CHARGE), /Picture/u);
  for (const part of [
    "{ tag: 'script' }",
    "{ tag: 'div', attributes: { href: 'x' } }",
    "{ tag: 'div', style: { behavior: 'x' } }",
    "{ tag: 'div', html: 'x' }",
  ])
    assert.equal(
      code(await drawWith(`return { yard: { children: [${part}] } };`)),
      'LOGIC_BLOCK_COMPILE_REFUSED',
      part,
    );
});

test('a program that never ends, gives 50 MB or fills its memory is stopped; what it gave is not shown in part', async () => {
  const outcomes = await Promise.all([
    drawWith('while (true) {}'),
    drawWith("return { yard: { children: ['x'.repeat(50 * 1024 * 1024)] } };"),
    drawWith(
      "const all: PictureNode[] = []; for (let i = 0; i < 20000; i++) all.push('x'); return { yard: { children: all } };",
    ),
    drawWith(
      "let deep: PictureNode = 'x'; for (let i = 0; i < 40; i++) deep = { tag: 'g', children: [deep] }; return { yard: { children: [deep] } };",
    ),
  ]);
  assert.equal(code(outcomes[0]), 'LOGIC_BLOCK_LIMIT_EXCEEDED');
  for (const one of outcomes.slice(1)) assert.equal(one.status, 'refused');
  assert.match(
    outcomes[2].status === 'refused' ? outcomes[2].message : '',
    /more than 5000 parts/u,
  );
});

test('five hundred rows are drawn within the limits; one more is refused in words', async () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, at) => ({
      ...YARD_ROWS[at % 4]!,
      record: `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`,
      name: `Machine number ${String(at)}`,
    }));
  const block = yardBlock();
  const drawn = await evaluateLogicBlock(block, input(many(500)));
  assert.equal(drawn.status, 'evaluated', JSON.stringify(code(drawn)));
  const over = await evaluateLogicBlock(block, input(many(501)));
  assert.match(
    over.status === 'refused' ? over.message : '',
    /at most 500 rows/u,
  );
});

test('the drawing a person starts from works as it stands, for any list, up to its last record', async () => {
  const columns = ['Name', 'Where it is | now', 'Day price', 'Day price', '3']
    .map((label, at) => ({
      columnId: `tenant.any:list_column.c${String(at)}`,
      label,
      title: at === 0,
    }))
    .reverse();
  const form = drawingStart(
    { surfaceId: 'tenant.any:surface.any_list', label: 'Größe “x”', columns },
    null,
  );
  const member = logicBlockFromForm(form);
  if (typeof member === 'string') throw new Error(member);
  // What the form shows is what it saves.
  assert.deepEqual(logicBlockFromForm(logicBlockForm(member.block)), member);
  const check = await checkLogicBlock(member.block);
  assert.equal(check.status, 'passed', logicBlockCheckIssues(check).join(' '));
  const keys = (
    member.block.inputs[0] as { columns: { key: string; type: string }[] }
  ).columns;
  const rows = Array.from({ length: 500 }, (_, at) =>
    Object.fromEntries(
      keys.map(({ key, type }) => [
        key,
        key === 'record'
          ? `00000000-0000-4000-8000-${String(at).padStart(12, '0')}`
          : type === 'boolean'
            ? false
            : `A name of ordinary length ${String(at)}`,
      ]),
    ),
  );
  const drawn = await evaluateLogicBlock(member.block, {
    rows,
    today: '2030-01-15',
  });
  assert.equal(drawn.status, 'evaluated', JSON.stringify(code(drawn)));
});

test('the assistant knows of a drawing when it chooses the kind of change, and reads how one is written', () => {
  const line = drafterCatalogLines().find((one) =>
    one.startsWith('- saveLogicBlock:'),
  )!;
  assert.match(line, /a view drawn your own way/u);
  const { guidance, input: schema } = DRAFTER_KINDS.saveLogicBlock;
  assert.match(guidance, /First try the general blocks/u);
  assert.match(guidance, /nothing you can see here/u);
  assert.equal(
    schema.safeParse({ kind: 'saveLogicBlock', block: yardBlockSource() })
      .success,
    true,
  );
  // What a drawing is now goes to the model as its program and columns; what
  // it compiled to, or any row, does not.
  const prompt = draftingSystemPrompt({
    choiceFields: [],
    lists: [],
    recordTypes: [],
    drawings: [{ ...yardBlock(), compiled: { executable: 'THE COMPILED' } }],
  } as never);
  assert.match(prompt, /Drawings of views/u);
  assert.match(prompt, /yard-plan/u);
  assert.doesNotMatch(prompt, /THE COMPILED/u);
});
