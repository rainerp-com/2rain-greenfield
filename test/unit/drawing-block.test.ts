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
import { RENTAL_CHARGE } from '../helpers/logic-block-fixture.js';
import {
  yardBlock,
  yardBlockSource,
  YARD_ROWS,
} from '../helpers/drawing-fixture.js';

const input = (rows: readonly unknown[] = YARD_ROWS) => ({
  rows,
  today: '2027-03-10',
  hidden: [],
});
const drawWith = (body: string, rows?: readonly unknown[]) =>
  evaluateLogicBlock(yardBlock({ body }), input(rows));
const code = (one: Awaited<ReturnType<typeof evaluateLogicBlock>>) =>
  one.status === 'refused' ? one.code : one.values;

test('a yard of four machines: four shapes and four links; three for who may not see repairs, and no gap', async () => {
  const block = yardBlock();
  assert.ok(isDrawing(block) && !isDrawing(RENTAL_CHARGE));
  const check = await checkLogicBlock(block);
  assert.equal(check.status, 'passed', logicBlockCheckIssues(check).join(' '));
  for (const rows of [YARD_ROWS, YARD_ROWS.slice(0, 3)]) {
    const drawn = await evaluateLogicBlock(block, input(rows));
    assert.equal(drawn.status, 'evaluated');
    if (drawn.status !== 'evaluated') return;
    const { html, links, dropped } = writePicture(
      drawn.values.yard as Picture,
      new Set(rows.map(({ record }) => record)),
      (id) => `/?record=${id}`,
    );
    assert.equal(html.match(/<rect /gu)?.length, rows.length);
    assert.deepEqual(
      links,
      rows.map(({ record }) => record),
    );
    assert.deepEqual(dropped, []);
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
    yard: { children: [{ tag: 'a', record: 'm-9', children: ['x'] }] },
  });
  assert.deepEqual(shown.yard, {
    links: [],
    texts: ['x'],
    dropped: ['a link to a record that is not in the rows'],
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
  assert.match(
    problem({ draws: { ...source.draws, notShown: undefined } })!,
    /hidden is filled by nothing/u,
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
    /more than 6000 parts/u,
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
