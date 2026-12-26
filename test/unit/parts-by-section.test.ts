import assert from 'node:assert/strict';
import test from 'node:test';

import {
  marginColumns,
  marginWords,
  partsForWords,
} from '../../apps/web/src/record-invoiced.js';
import {
  LINE_COST_OPERATION_READER,
  hasLineCostFor,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  costPlanHosts,
  costPlanSentences,
} from '../../packages/customization/src/apply/declare-cost-plan.js';
import { SECTION_STEPS } from '../helpers/parts-by-section.js';
import { JOB, SECTION } from '../helpers/proof2-make-build.js';
import { entity } from '../helpers/proof-names.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const withIt = composeSteps(SECTION_STEPS).authored as Row;
const without = composeSteps(SECTION_STEPS.slice(0, -1)).authored as Row;
const hostOf = (authored: Row) =>
  costPlanHosts(authored).find((one) => one.entityId === entity(JOB))!;

test('the form lists the one way a line can say its section, once', () => {
  assert.deepEqual(
    hostOf(without).countsFor.map((one) => one.label),
    ['“For section” of the line, of the same Projects'],
  );
  assert.deepEqual(hostOf(withIt).countsFor, []);
  assert.equal(
    hostOf(withIt).chosen,
    '“For section” of the line, of the same Projects',
  );
  assert.equal(hasLineCostFor(without), false);
  assert.equal(hasLineCostFor(withIt), true);
  assert.equal(LINE_COST_OPERATION_READER, 240);
});

test('what a line names collects costs from then on; nothing else changes', () => {
  const kinds = (authored: Row) =>
    (authored.costObjects as Row[]).map((one) => String(one.entityId));
  assert.ok(!kinds(without).includes(entity(SECTION)));
  assert.deepEqual(kinds(withIt), [...kinds(without), entity(SECTION)]);
  const rest = ({
    costObjects: _costs,
    operations: _operations,
    ...others
  }: Row) => {
    void [_costs, _operations];
    return others;
  };
  assert.deepEqual(rest(withIt), rest(without));
});

test('the approver reads that nothing is posted, and nothing more later', () => {
  const [counts, stays, ...more] = costPlanSentences(without, withIt);
  assert.match(counts!, /count for what the line names: “For section”/u);
  assert.match(stays!, /nothing is posted for this, and no closed month/u);
  assert.deepEqual(more, []);
  assert.deepEqual(costPlanSentences(withIt, withIt), []);
});

const posted = {
  status: 'available',
  cutover: '2026-01-01',
  months: [],
  totals: [
    {
      currency: 'CAD',
      revenue: '0.00',
      parts: '0.00',
      otherCost: '0.00',
      cost: '0.00',
      margin: '0.00',
    },
  ],
} as never;
const own = (amount: string, waiting = 0) =>
  ({
    status: 'available',
    own: true,
    kind: 'Sections',
    waiting,
    parts: [],
    totals: [{ currency: 'CAD', amount }],
    months: [{ month: '2026-05', currency: 'CAD', amount }],
    beside: [],
    moves: [],
  }) as const;
const billed = {
  status: 'ready',
  totals: [
    {
      currency: 'CAD',
      invoiced: '600.00',
      draft: '0.00',
      credited: '0.00',
      booked: '0.00',
    },
  ],
} as never;

test('the margin of a section holds its own parts: 600.00 less 21.75 is 578.25', () => {
  const parts = {
    posted,
    labour: undefined,
    invoiced: billed,
    partsFor: own('21.75'),
  };
  assert.deepEqual(marginColumns(parts), [
    'Currency',
    'Billed',
    'Posted cost',
    'Parts of its lines',
    'All cost',
    'Margin',
  ]);
  assert.deepEqual(marginWords(parts).rows, [
    ['CAD', '600.00', '0.00', '21.75', '21.75', '578.25'],
  ]);
});

test('no margin while a part waits for the books or is not shown', () => {
  const rest = { posted, labour: undefined, invoiced: billed };
  assert.deepEqual(marginWords({ ...rest, partsFor: own('21.75', 1) }), {
    rows: [],
    notes: [
      'The margin is not shown, because the cost of 1 part for this record waits to be posted.',
    ],
  });
  assert.deepEqual(
    marginWords({ ...rest, partsFor: { status: 'withheld' } }).rows,
    [],
  );
});

test('a record whose lines name sections keeps its own margin; the rows add up', () => {
  const partsFor = {
    status: 'available',
    own: false,
    kind: 'Sections',
    waiting: 0,
    parts: [
      { record: 'a', name: 'Frame', currency: 'CAD', amount: '21.75' },
      { record: 'b', name: null, currency: 'CAD', amount: '7.25' },
      { record: null, name: null, currency: 'CAD', amount: '1.00' },
    ],
    totals: [{ currency: 'CAD', amount: '30.00' }],
    beside: [
      { what: 'other', currency: 'CAD', amount: '98.00' },
      { what: 'finished', currency: 'CAD', amount: '-128.00' },
    ],
    moves: [],
    months: [],
  } as const;
  assert.deepEqual(partsForWords(partsFor)!.rows, [
    ['Frame', 'CAD', '21.75'],
    ['Not shown', 'CAD', '7.25'],
    ['No Sections named', 'CAD', '1.00'],
    ['Not from a line: bills, journals and the rest', 'CAD', '98.00'],
    ['Gone into finished goods', 'CAD', '-128.00'],
    ['Together', 'CAD', '0.00'],
  ]);
  assert.deepEqual(
    marginWords({ posted, labour: undefined, invoiced: billed, partsFor }).rows,
    [['CAD', '600.00', '0.00', '0.00', '600.00']],
  );
  assert.equal(partsForWords(undefined), null);
});

test('a section says when a line came or went, and that hours are not in it', () => {
  const { notes } = partsForWords({
    ...own('7.25'),
    moves: [{ day: '2026-06-03', currency: 'CAD', amount: '-21.75' }],
  })!;
  assert.ok(
    notes.includes(
      'On 2026-06-03 a line went to another record and took CAD 21.75 along. What was billed before does not change.',
    ),
  );
  assert.ok(notes.some((note) => note.startsWith('Time clocked on lines')));
});
