/**
 * TAKE-QUANTITY-1 and LINE-OWED-1: the arithmetic and the words, without a
 * database. The same functions decide on the server and on the page.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  chosenSlipQuantity,
  lineStockFigures,
  type LineStockSlipLine,
} from '../../packages/canonical-model/src/line-stock.js';
import type { LineStockFigures } from '../../packages/canonical-model/src/line-stock.js';
import { drawnFrom } from '../helpers/record-part-pages.js';
import { takeQuantityProblems } from '../../apps/web/src/take-quantities.js';

const linePosition = (figures: readonly LineStockFigures[]) =>
  drawnFrom('northstar.outstanding:source.taken_and_owed', {
    lineStockPosition: () => Promise.resolve(figures),
  });
const check = (
  typed: string,
  bounds: Partial<Parameters<typeof chosenSlipQuantity>[1]> = {},
) => chosenSlipQuantity(typed, { owed: '7', limit: null, scale: 2, ...bounds });

test('a typed quantity is taken exactly or refused, never shortened', () => {
  assert.deepEqual(check('7'), { quantity: '7' });
  assert.deepEqual(check('6.50'), { quantity: '6.5' });
  assert.deepEqual(check('0.01'), { quantity: '0.01' });
  assert.deepEqual(
    check('8'),
    { problem: 'only 7 is left to take, not 8.' },
    '8 was taken of 7 owed',
  );
  assert.deepEqual(check('7.01'), {
    problem: 'only 7 is left to take, not 7.01.',
  });
  assert.deepEqual(check('1', { owed: '-2' }), {
    problem: 'nothing is left to take from stock.',
  });
  for (const typed of ['', '0', '0.00', '-1', '1,5', ' 1', '1e3', 'NaN', '.5'])
    assert.deepEqual(
      check(typed),
      { problem: 'enter a quantity as a number above zero.' },
      JSON.stringify(typed),
    );
  assert.deepEqual(check('1.005'), { problem: 'enter at most 2 decimals.' });
  assert.deepEqual(check('1.5', { scale: 0 }), {
    problem: 'enter a whole number.',
  });
  // A line's own most per slip binds a typed quantity; a blank one does not.
  assert.deepEqual(
    check('4', { limit: '3' }),
    { problem: 'at most 3 per slip, not 4.' },
    'the per-slip limit was passed',
  );
  assert.deepEqual(check('3', { limit: '3.000' }), { quantity: '3' });
  assert.deepEqual(check('1', { limit: '0' }), {
    problem: 'its quantity per slip must be above zero.',
  });
});

const line = (n: number, more: object = {}) => ({
  lineId: `line-${String(n)}`,
  lineNumber: n,
  itemId: 'item',
  item: 'KIT',
  baseUnit: 'EA',
  lineUnit: null,
  stocked: true,
  direct: false,
  quantity: '10',
  limit: null,
  ...more,
});
const slip = (more: Partial<LineStockSlipLine> = {}): LineStockSlipLine => ({
  slipId: 's1',
  slipName: 'A/1',
  slipState: 'taken',
  returned: false,
  hostLineId: 'line-1',
  itemId: 'item',
  quantity: '7',
  ...more,
});

test('taken counts what came back, owed does not, and a waiting slip is neither', () => {
  const figures = lineStockFigures(
    [
      line(1),
      line(2, { limit: '4' }),
      line(3, { stocked: false }),
      line(4, { itemId: null, item: null }),
      line(5, { quantity: '1' }),
    ],
    [
      slip(),
      slip({ slipId: 's2', returned: true, quantity: '2.5' }),
      slip({ slipId: 's3', slipState: 'waiting', quantity: '3' }),
      slip({ slipId: 's4', hostLineId: 'line-5', quantity: '3' }),
    ],
  );
  assert.deepEqual(
    figures.map((f) => [
      f.lineNumber,
      f.ordered,
      f.taken,
      f.putBack,
      f.owed,
      f.next,
    ]),
    [
      [1, '10', '9.5', '2.5', '3', '3'],
      [2, '10', '0', '0', '10', '4'],
      [5, '1', '3', '0', '-2', '0'],
    ],
  );
});

test('figures name the unit slips count in, and none when the line names another', async () => {
  const units = lineStockFigures(
    [
      line(1),
      line(2, { lineUnit: 'EA' }),
      line(3, { lineUnit: 'BOX' }),
      line(4, { baseUnit: null }),
    ],
    [],
  );
  assert.deepEqual(
    units.map((f) => f.unit),
    ['EA', 'EA', null, null],
  );
  const table = await linePosition([
    {
      takeOperationId: 'take',
      noun: 'parts',
      status: 'ready',
      waiting: null,
      strays: false,
      lines: units,
    },
  ]);
  assert.match(
    table,
    /<th scope="col" role="columnheader">Unit<\/th><th scope="col" role="columnheader">Ordered/u,
  );
  assert.match(
    table,
    /Line 1 · KIT<\/th><td role="cell" data-column-label="Unit">EA<\/td><td role="cell" data-column-label="Ordered">10<\/td>/u,
  );
  assert.match(
    table,
    /Line 3 · KIT<\/th><td role="cell" data-column-label="Unit">—<\/td><td role="cell" data-column-label="Ordered">10<\/td>/u,
  );
});

// BATCH-254: RETURN-PART-1 states what part returns put back; TAKE-QUANTITY-1's
// table counted any return as the whole slip, or not at all.
test('a part put back is counted as that part, and only it is owed again', () => {
  const figures = (more: Partial<LineStockSlipLine>) =>
    lineStockFigures([line(1, { quantity: '7' })], [slip(more)]).map((f) => [
      f.taken,
      f.putBack,
      f.owed,
      f.next,
    ]);
  assert.deepEqual(
    figures({ returnedQuantity: '2' }),
    [['7', '2', '2', '2']],
    '7 taken and 2 back did not read 2 put back and 2 owed',
  );
  assert.deepEqual(figures({ returnedQuantity: '7' }), [['7', '7', '7', '7']]);
  assert.deepEqual(figures({ returnedQuantity: '0' }), [['7', '0', '0', '0']]);
  // A return without lines after a part brought back everything still out.
  assert.deepEqual(figures({ returned: true, returnedQuantity: '2' }), [
    ['7', '7', '7', '7'],
  ]);
});

test('a table that is withheld shows no number, and text is escaped', async () => {
  const base = { takeOperationId: 'take', noun: 'parts' };
  const hidden = await linePosition([{ ...base, status: 'withheld' }]);
  assert.match(hidden, /Not shown to you\./u);
  assert.doesNotMatch(hidden, /\d<|<td/u);
  const shown = await linePosition([
    {
      ...base,
      status: 'ready',
      waiting: '<b>A/2</b>',
      strays: true,
      lines: lineStockFigures(
        [line(1, { quantity: '1', item: '<i>KIT</i>' })],
        [slip({ quantity: '3' })],
      ),
    },
  ]);
  assert.match(shown, /0 \(2 to put back\)/u);
  assert.match(shown, /&lt;b&gt;A\/2&lt;\/b&gt; is waiting/u);
  assert.match(shown, /&lt;i&gt;KIT/u);
  assert.match(shown, /line that was removed or changed its item/u);
  assert.equal(await linePosition([]), '');
  // Billed shows only where it was read; a whole-line bill is not a number.
  assert.doesNotMatch(shown, /Billed/u);
  const [figure] = lineStockFigures([line(1)], []);
  const billed = await linePosition([
    {
      ...base,
      status: 'ready',
      waiting: null,
      strays: false,
      lines: [
        { ...figure!, billed: '7' },
        { ...figure!, lineNumber: 2, billed: null },
      ],
    },
  ]);
  assert.match(billed, /Billed by button<\/th>/u);
  assert.match(
    billed,
    /data-column-label="Still owed">10<\/td><td role="cell" data-column-label="Billed by button">7<\/td>.*data-column-label="Billed by button">Whole line<\/td>/u,
  );
  assert.equal(
    await linePosition([
      { ...base, status: 'ready', waiting: null, strays: false, lines: [] },
    ]),
    '',
  );
});

test('BATCH-257: a lot typed on Take without how many is refused when the line cannot be read, never 1 in silence', async () => {
  const problems = (typed: string) =>
    takeQuantityProblems(
      {
        projections: { operation: { payload: null } },
      } as never,
      // No reader: the line's figures cannot be read at this moment.
      {},
      {
        inputs: [{ inputId: 'take-number.line-1' }],
        rows: true,
        steps: [],
      } as never,
      'company',
      { entityId: 'job', recordId: 'job-1' },
      { 'take-number.line-1': typed },
    );
  assert.equal(
    (await problems('L-8 = 4\nL-9')).get('take-number.line-1'),
    'Say how many of L-9, such as “L-9 = 1”.',
    'a lot without a quantity was taken as 1',
  );
  assert.equal((await problems('L-8 = 4\nL-9 = 2')).size, 0);
});
