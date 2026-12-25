/** MADE-PLAN-1, part 2: the plan of a record's cost beside what it cost. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  costPlanWords,
  type CostPlanStanding,
} from '../../packages/canonical-model/src/cost-plan.js';

type Available = Extract<CostPlanStanding, { status: 'available' }>;
const cad = (minor: string) => ({ currency: 'CAD', scale: 2, minor });
const standing = (more: Partial<Available> = {}): Available => ({
  status: 'available',
  names: { p: 'P · Tube', q: 'Q · Plate', r: 'R · Bolt' },
  plan: {
    keptAt: '2027-03-02T10:00:00Z',
    lines: [
      {
        item: 'p',
        quantity: '12',
        unit: '2',
        from: 'standard',
        ...cad('2400'),
      },
      { item: 'q', quantity: '4', unit: '5', from: 'average', ...cad('2000') },
    ],
  },
  parts: [
    { item: 'p', quantity: '13', ...cad('2600') },
    { item: 'q', quantity: '4', ...cad('2200') },
  ],
  other: [cad('1000')],
  notCounted: [],
  ...more,
});

test('44.00 planned, 58.00 so far: 14.00 more, line by line', () => {
  const { rows } = costPlanWords(standing());
  assert.deepEqual(rows, [
    ['P · Tube', '12', 'CAD 24.00', '13', 'CAD 26.00', 'CAD 2.00 more'],
    ['Q · Plate', '4', 'CAD 20.00', '4', 'CAD 22.00', 'CAD 2.00 more'],
    [
      'Supplier bills and later costs',
      '—',
      'Not planned',
      '—',
      'CAD 10.00',
      'CAD 10.00 more',
    ],
    ['Total CAD', '', 'CAD 44.00', '', 'CAD 58.00', 'CAD 14.00 more'],
  ]);
});

test('a part nobody took yet costs nothing so far; one nobody planned is more', () => {
  const { rows } = costPlanWords(
    standing({
      parts: [{ item: 'r', quantity: '2', ...cad('150') }],
      other: [],
    }),
  );
  assert.deepEqual(rows[0]!.slice(3), ['0', 'CAD 0.00', 'CAD 24.00 less']);
  assert.deepEqual(rows[2], [
    'R · Bolt',
    '0',
    'Not planned',
    '2',
    'CAD 1.50',
    'CAD 1.50 more',
  ]);
  assert.equal(rows.at(-1)!.at(-1), 'CAD 42.50 less');
});

test('without a cost of one item the plan has no total, and says which', () => {
  const some = standing();
  const { rows, notes } = costPlanWords({
    ...some,
    plan: {
      ...some.plan!,
      lines: [some.plan!.lines[0]!, { item: 'q', quantity: '4' }],
    },
  });
  assert.equal(rows[1]![2], 'Not known');
  assert.deepEqual(rows.at(-1)!.slice(2), ['—', '', 'CAD 58.00', '—']);
  assert.ok(notes.some((n) => /No cost was known then for Q · Plate/u.test(n)));
});

test('a cost that is not in the books yet makes no total either', () => {
  const { rows, notes } = costPlanWords(
    standing({
      parts: [
        { item: 'p', quantity: '13', currency: null, scale: null, minor: null },
      ],
      other: [],
    }),
  );
  assert.equal(rows[0]![4], 'Not in the books yet');
  assert.equal(rows.at(-1)![4], '—');
  assert.ok(notes.some((n) => /P · Tube is not in the books yet/u.test(n)));
});

test('two currencies are never added up', () => {
  const { rows } = costPlanWords(
    standing({ other: [{ currency: 'USD', scale: 2, minor: '1000' }] }),
  );
  assert.deepEqual(
    rows.slice(-2).map((r) => [r[0], r[4]]),
    [
      ['Total CAD', 'CAD 48.00'],
      ['Total USD', 'USD 10.00'],
    ],
  );
});

test('who may not see costs, and a record without a plan, are told so', () => {
  assert.deepEqual(costPlanWords({ status: 'withheld' }), {
    rows: [],
    notes: [
      'What it was planned to cost and what it cost is not shown to you.',
    ],
  });
  const { rows, notes } = costPlanWords(standing({ plan: null }));
  assert.match(notes[0]!, /No plan was kept/u);
  assert.deepEqual(rows.at(-1)!.slice(2), ['—', '', 'CAD 58.00', '—']);
  assert.ok(notes.some((n) => /Hours and overhead are in neither/u.test(n)));
});
