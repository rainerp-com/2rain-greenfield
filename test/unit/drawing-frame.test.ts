/**
 * CODE-SCREEN-1: the frame a drawing stands in, and what is handed to its
 * program: who may ask for it, in which order it is worked out, and what a
 * person reads where a value is kept from them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  answerFrame,
  asksFromOurFrame,
  drawingAddresses,
  drawnRows,
  type FrameRequest,
} from '../../apps/web/src/drawings.js';
import type {
  Drawing,
  DrawingAnswer,
  DrawnRows,
} from '../../packages/runtime/src/drawings.js';
import {
  drawingInput,
  runDrawing,
} from '../../packages/postgres-provider/src/drawing-run.js';
import { checkLogicBlock } from '../../packages/postgres-provider/src/logic-block.js';
import { withCompiledLogicBlock } from '../../packages/postgres-provider/src/logic-block-verification.js';
import { yardBlock, YARD } from '../helpers/drawing-fixture.js';

const column = (columnId: string, field: string, more: object = {}) => ({
  columnId,
  label: field,
  field,
  orderKey: 1,
  priority: 1,
  role: 'value',
  sortable: true,
  ...more,
});
const LIST = {
  columns: [
    column(YARD.name, 'f:name', { role: 'title' }),
    column(YARD.state, 'f:state'),
    column(YARD.price, 'f:price'),
    column(YARD.back, 'f:back'),
  ],
  views: [],
  filters: [],
} as never;
const drawing: Drawing = {
  programId: 'yard-plan',
  label: 'Yard plan',
  digest: 'd1',
  height: { narrow: 'medium', wide: 'large' },
  columns: [
    { columnId: YARD.name, label: 'Name', canBeHidden: false },
    { columnId: YARD.state, label: 'State', canBeHidden: false },
    { columnId: YARD.price, label: 'Day price', canBeHidden: true },
    { columnId: YARD.back, label: 'Back on', canBeHidden: false },
  ],
  changedOn: '2027-03-09',
};
const record = (recordId: string, values: object, more: object = {}) => ({
  recordId,
  archived: false,
  values: {
    'f:name': 'Loader',
    'f:state': 'Free',
    'f:price': '120.5000',
    'f:back': null,
    ...values,
  },
  ...more,
});
const rowsFor = (records: readonly unknown[], shown: unknown = LIST) =>
  drawnRows({
    drawing,
    whole: LIST,
    shown: shown as never,
    records: records as never,
    withoutLabels: new Set(),
    present: (_record, _field, value) => String(value),
  });
const without = (columnId: string) => ({
  ...(LIST as { columns: { columnId: string }[] }),
  columns: (LIST as { columns: { columnId: string }[] }).columns.filter(
    (one) => one.columnId !== columnId,
  ),
});
const TODAY = '2027-03-10';
const passed = async () => {
  const block = yardBlock();
  return withCompiledLogicBlock(block, (await checkLogicBlock(block)) as never);
};

test('only our own page, putting the drawing into its frame, is answered with one', () => {
  const ours = { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' };
  assert.equal(asksFromOurFrame('GET', ours), true);
  for (const [method, headers] of [
    ['POST', ours],
    ['GET', {}],
    ['GET', { ...ours, 'sec-fetch-site': 'cross-site' }],
    ['GET', { ...ours, 'sec-fetch-site': 'same-site' }],
    ['GET', { ...ours, 'sec-fetch-site': 'none' }],
    ['GET', { ...ours, 'sec-fetch-dest': 'document' }],
    ['GET', { 'sec-fetch-dest': 'iframe' }],
  ] as const)
    assert.equal(
      asksFromOurFrame(method, headers),
      false,
      'a drawing for somebody else than our own page',
    );
});

test('a value kept from the person is told apart from an empty one, or the drawing is not made', async () => {
  const block = await passed();
  const input = (rows: ReturnType<typeof rowsFor>) => {
    assert.notEqual(rows, 'notShown');
    return drawingInput(block, { rows: rows as never, today: TODAY })!.rows;
  };
  const plain = { record: 'm-1', name: 'Loader', state: 'Free', back: null };
  assert.deepEqual(input(rowsFor([record('m-1', {})])), [
    { ...plain, price: 12050, priceHidden: false },
  ]);
  assert.deepEqual(input(rowsFor([record('m-1', { 'f:price': null })])), [
    { ...plain, price: null, priceHidden: false },
  ]);
  const hidden = [{ ...plain, price: null, priceHidden: true }];
  // For the whole list, and in one record alone.
  assert.deepEqual(
    input(rowsFor([record('m-1', { 'f:price': null })], without(YARD.price))),
    hidden,
  );
  assert.deepEqual(
    input(
      rowsFor([
        record('m-1', { 'f:price': null }, { withheldFieldIds: ['f:price'] }),
      ]),
    ),
    hidden,
    'a value kept from the person was handed on as empty',
  );
  // The state is needed: without it there is no drawing, only the table.
  assert.equal(
    rowsFor([record('m-1', {})], without(YARD.state)),
    'notShown',
    'drawn without what it needs',
  );
  assert.equal(
    rowsFor([record('m-1', {}, { withheldFieldIds: ['f:state'] })]),
    'notShown',
  );
  // And where one still came through, the program does not run on it.
  assert.equal(
    drawingInput(block, {
      rows: [
        { recordId: 'm-1', name: '', cells: { [YARD.name]: { hidden: true } } },
      ],
      today: TODAY,
    }),
    null,
  );
});

const request = (handed: DrawnRows | null): FrameRequest => ({
  handed,
  line: 'The line.',
  title: 'Yard plan',
  addresses: drawingAddresses(new URLSearchParams({ surface: 's' }), drawing),
  href: (id) => `/?record=${id}`,
});
const handed = (records: readonly unknown[]): DrawnRows => ({
  drawing,
  today: TODAY,
  rows: rowsFor(records) as never,
});
const url = new URL('http://x.local/?surface=s&drawing=frame&program=d1');

test('a place first, then the reading, then the program with nothing open, and the place is given back', async () => {
  const steps: string[] = [];
  let open = 0;
  const answer = await answerFrame(
    {
      draw: () => {
        assert.equal(open, 0, 'the program ran while the reading was open');
        steps.push('draw');
        return Promise.resolve({
          outcome: 'drawn',
          picture: { children: [{ tag: 'p', record: 'm-1', children: ['L'] }] },
        } as DrawingAnswer);
      },
    },
    {
      place: () => {
        assert.equal(open, 0, 'a reading was open while it waited');
        steps.push('place');
        return Promise.resolve(() => steps.push('left'));
      },
      read: async () => {
        open += 1;
        steps.push('read');
        await Promise.resolve();
        open -= 1;
        return request(handed([record('m-1', {})]));
      },
      url,
    },
  );
  assert.deepEqual(steps, ['place', 'read', 'draw', 'left']);
  assert.match(
    answer.html,
    /<div id="drawing"><a class="on" href="\/\?record=m-1" target="_top" title="Loader" aria-label="Loader"><p>L<\/p><\/a><\/div>/u,
  );
  // The frame may run nothing, load nothing and send nothing.
  assert.match(
    answer.policy,
    /^default-src 'none'; style-src 'sha256-[^']+'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-top-navigation-by-user-activation$/u,
    'the frame may do more than show',
  );
  // The platform's line stands above and below it.
  assert.equal(answer.html.split('<p>The line.</p>').length, 3);
});

test('what cannot be drawn says why, with the rows as a table where they were read', async () => {
  const say = (
    outcome: DrawingAnswer,
    read: () => Promise<FrameRequest | undefined> = () =>
      Promise.resolve(request(handed([record('m-1', { 'f:name': '<b>L' })]))),
    place: () => Promise<(() => void) | null> = () =>
      Promise.resolve(() => undefined),
  ) =>
    answerFrame(
      { draw: () => Promise.resolve(outcome) },
      { place, read, url },
    ).then(({ html }) => html);
  const slow = await say({ outcome: 'refused', reason: 'tooLong' });
  assert.match(slow, /took longer than allowed/u);
  assert.match(slow, /href="\/\?surface=s&amp;drawing=table" target="_top"/u);
  assert.match(slow, /<td><a href="\/\?record=m-1" target="_top">&lt;b&gt;L/u);
  const empty = await say({ outcome: 'refused', reason: 'wrong' }, () =>
    Promise.resolve(request(handed([]))),
  );
  assert.match(empty, /nothing you can see in this view/u);
  assert.doesNotMatch(empty, /<table>/u);
  const never = () => Promise.reject(new Error('read without a place'));
  assert.match(
    await say({ outcome: 'refused', reason: 'wrong' }, never, () =>
      Promise.resolve(null),
    ),
    /Try again in a moment/u,
  );
  assert.match(
    await say({ outcome: 'refused', reason: 'wrong' }, () =>
      Promise.resolve(undefined),
    ),
    /cannot be read right now/u,
  );
  assert.match(
    await say({ outcome: 'refused', reason: 'wrong' }, () =>
      Promise.resolve({ ...request(null), refused: 'tooManyRows' }),
    ),
    /more than 500 records/u,
  );
});

test('a program that gives what no drawing holds, or not what was read, shows nothing of it', async () => {
  const block = await passed();
  const rows = rowsFor([record('m-1', {})]) as never;
  assert.equal(
    (await runDrawing(block, { rows, today: TODAY })).outcome,
    'drawn',
  );
  const gives = (output: unknown) =>
    runDrawing(
      block,
      { rows, today: TODAY },
      {
        execute: () =>
          Promise.resolve({ kind: 'done', output: JSON.stringify(output) }),
      },
    );
  for (const yard of [
    { children: [{ tag: 'script' }] },
    { children: [{ tag: 'p', attributes: { onclick: 'x' } }] },
    '<p>',
  ])
    assert.deepEqual(
      await gives({ yard }),
      { outcome: 'refused', reason: 'wrong' },
      'a picture outside the lists was shown',
    );
  // A picture, and more of it than one may be: that is said as it is.
  for (const yard of [
    { children: Array.from({ length: 5_001 }, () => 'x') },
    { children: ['x'.repeat(300 * 1024)] },
  ]) {
    const large = `function compute(){return {yard:${yard.children.length > 1 ? "{children:Array.from({length:5001},()=>'x')}" : "{children:['x'.repeat(300*1024)]}"}}}`;
    assert.deepEqual(
      await runDrawing(
        { ...block, compiled: { executable: large } },
        { rows, today: TODAY },
      ),
      { outcome: 'refused', reason: 'tooMuch' },
    );
  }
  assert.deepEqual(
    await runDrawing(
      {
        ...block,
        compiled: { executable: 'function compute(){while(true){}}' },
      },
      { rows, today: TODAY },
    ),
    { outcome: 'refused', reason: 'tooLong' },
  );
  // An older design without its program draws nothing.
  const bare = { ...block, compiled: undefined } as typeof block;
  assert.deepEqual(await runDrawing(bare, { rows, today: TODAY }), {
    outcome: 'refused',
    reason: 'failed',
  });
});
