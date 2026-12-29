/**
 * DEMAND-1: what is likely to come, in the one plan. By hand: 25 on hand, 10
 * arrive in week 2, 10 expected each week, 14 really ordered for week 2, three
 * weeks to arrive: 15, 11, 1 left, and 9 short in week 4.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NO_SIZES,
  sumLines,
  type ItemEnough,
} from '../../packages/canonical-model/src/enough.js';
import {
  standingNumbers,
  timeAfter,
  type ExpectedOfItem,
  type KeptNumber,
} from '../../packages/canonical-model/src/expected-need.js';
import {
  planMade,
  type PlanInput,
  type PlanItem,
} from '../../packages/canonical-model/src/made-plan.js';

/** A Monday. */
const TODAY = '2027-03-01';
const week = (n: number) => timeAfter(TODAY, 'week', n - 1);
const weekly = (
  all: readonly (readonly [likely: string, came?: string] | null)[],
  everything = false,
): ExpectedOfItem => ({
  every: 'week',
  everything,
  times: all.flatMap((one, index) =>
    one
      ? [
          {
            from: week(index + 1),
            to: week(index + 2),
            likely: one[0],
            came: one[1] ?? '0',
          },
        ]
      : [],
  ),
});
const TEN = ['10'] as const;
const enough = (more: Partial<ItemEnough>): ItemEnough => ({
  spare: null,
  used: null,
  today: TODAY,
  sizesOf: () => NO_SIZES,
  ...more,
});
const item = (more: Partial<PlanItem>): PlanItem => ({
  itemId: 'Frame',
  name: 'Frame',
  usable: '25',
  onOrder: '10',
  comes: [{ quantity: '10', day: week(2) }],
  promised: '14',
  drafted: '0',
  leadDays: 21,
  uncounted: null,
  enough: enough({ expected: weekly(Array.from({ length: 12 }, () => TEN)) }),
  ...more,
});
const ordered = { itemId: 'Frame', quantity: '14', day: week(2) };
const plan = (input: Partial<PlanInput>) =>
  new Map(
    planMade({
      items: [item({})],
      needs: [ordered],
      makes: [],
      lists: [],
      ...input,
    }).map((r) => [r.itemId, r]),
  );

test('9 short in week 4, order now; not 19, and from orders alone nothing', () => {
  const row = plan({}).get('Frame')!;
  assert.equal(row.missing, '9');
  assert.equal(row.neededBy, week(4));
  assert.equal(row.latest, TODAY);
  assert.deepEqual(row.sum!.expected, {
    times: 4,
    likely: '40',
    more: '30',
    usedDays: 0,
  });
  const words = sumLines(row.sum!, item({}).enough!, NO_SIZES, {
    unit: 'EA',
    proposed: row.proposed,
    made: false,
  });
  assert.ok(words.includes(`Promised by ${week(4)}: 14 EA.`), words.join('\n'));
  assert.ok(
    words.includes(
      `Expected by ${week(4)}: 40 EA in 4 weeks. In each the larger of expected and real counts, never both: 30 EA more than what is real.`,
    ),
    words.join('\n'),
  );
  assert.equal(
    plan({ items: [item({ enough: enough({}) })] }).get('Frame')!.missing,
    '0',
  );
});

test('an order half delivered eats up all of its expected number', () => {
  // The past is read from the orders: 14 stand there for week 2, seven of them
  // went out already and are no longer on the shelf.
  const times = weekly([TEN, ['10', '14'], TEN, TEN]);
  const row = plan({
    items: [
      item({
        usable: '18',
        promised: '7',
        enough: enough({ expected: times }),
      }),
    ],
    needs: [{ ...ordered, quantity: '7', inPast: true }],
  }).get('Frame')!;
  assert.equal(row.missing, '9');
});

test('an order without a day counts in the running week', () => {
  const row = plan({ needs: [] }).get('Frame')!;
  // 14 now, 10 in weeks 2 to 4: 44, as above.
  assert.equal(row.missing, '9');
});

test('made from 3 lengths each, 20 on hand: 7 to buy', () => {
  const list = {
    listId: 'L',
    name: 'Frame parts',
    makes: 'Frame',
    batch: null,
    isDefault: null,
    lines: [{ itemId: 'Length', quantity: '3', childId: null, inside: false }],
  };
  const length = (leadDays: number | null) =>
    item({
      itemId: 'Length',
      name: 'Length',
      usable: '20',
      onOrder: '0',
      comes: [],
      promised: '0',
      leadDays,
      enough: enough({}),
    });
  const rows = plan({ items: [item({}), length(0)], lists: [list] });
  assert.deepEqual(
    [rows.get('Frame')!.act, rows.get('Frame')!.missing],
    ['make', '9'],
  );
  assert.equal(rows.get('Length')!.missing, '7');
  // Lengths that take a week themselves: the ten frames of week 5 start in a
  // week, so their thirty lengths are ordered now; the frames are not.
  const longer = plan({ items: [item({}), length(7)], lists: [list] });
  assert.equal(longer.get('Frame')!.missing, '9');
  assert.equal(longer.get('Length')!.missing, '37');
});

test('past use counts only for the days no expected number covers', () => {
  const used = { quantity: '60', days: 30, to: '2027-02-28' };
  const of = (expected: ExpectedOfItem | undefined) =>
    plan({
      items: [
        item({
          usable: '0',
          onOrder: '0',
          comes: [],
          promised: '0',
          enough: enough({ used, expected }),
        }),
      ],
      needs: [],
    }).get('Frame')!;
  // 2 a day for 21 days.
  assert.equal(of(undefined).missing, '42');
  // Four numbers cover them all: 40, not 82.
  assert.equal(of(weekly([TEN, TEN, TEN, TEN])).missing, '40');
  // The third week has none: 7 days at 2, and 10 in weeks 1, 2 and 4.
  const gap = of(weekly([TEN, TEN, null, TEN]));
  assert.equal(gap.missing, '44');
  assert.equal(gap.sum!.expected!.usedDays, 7);
  // A person who keeps 0 says "none".
  assert.equal(of(weekly([['0'], ['0'], ['0'], ['0']]))?.missing ?? '0', '0');
});

test('needs of made parts come on top, unless the past holds them too', () => {
  const list = {
    listId: 'L',
    name: 'Tray parts',
    makes: 'Tray',
    batch: null,
    isDefault: null,
    lines: [{ itemId: 'Frame', quantity: '1', childId: null, inside: false }],
  };
  const missing = (everything: boolean) =>
    plan({
      items: [
        item({
          itemId: 'Tray',
          name: 'Tray',
          usable: '0',
          onOrder: '0',
          comes: [],
          promised: '6',
          leadDays: 0,
          enough: enough({}),
        }),
        item({
          usable: '0',
          onOrder: '0',
          comes: [],
          promised: '0',
          leadDays: 0,
          enough: enough({ expected: weekly([TEN], everything) }),
        }),
      ],
      needs: [{ itemId: 'Tray', quantity: '6', day: null }],
      lists: [list],
    }).get('Frame')!.missing;
  assert.equal(missing(false), '16');
  assert.equal(missing(true), '10');
});

test('without delivery days only the running week counts', () => {
  const row = plan({
    items: [
      item({
        usable: '0',
        onOrder: '0',
        comes: [],
        promised: '0',
        leadDays: null,
      }),
    ],
    needs: [],
  }).get('Frame')!;
  assert.equal(row.missing, '10');
});

test('a person’s number stands above a calculated one, up to its last day', () => {
  const number = (more: Partial<KeptNumber>): KeptNumber => ({
    recordId: 'a',
    day: week(1),
    likely: '10',
    method: 'Average of the last year',
    made: '2027-02-01T00:00:00Z',
    ...more,
  });
  const starts = [1, 2, 3, 4].map(week);
  const likely = (all: readonly KeptNumber[]) => {
    const found = standingNumbers(all, 'week', starts);
    return starts.map((start) => found.get(start)?.number.likely ?? null);
  };
  const person = number({
    recordId: 'p',
    likely: '50',
    method: null,
    until: week(3),
  });
  const newer = number({
    recordId: 'n',
    day: week(2),
    likely: '12',
    made: '2027-02-20T00:00:00Z',
  });
  assert.deepEqual(likely([number({}), newer, person]), [
    '50',
    '50',
    '50',
    null,
  ]);
  // Without a last day it counts in its own week only.
  assert.deepEqual(likely([newer, { ...person, until: null }]), [
    '50',
    '12',
    null,
    null,
  ]);
  // The newest calculated one counts; the old one is still there.
  assert.deepEqual(likely([number({ day: week(2) }), newer]), [
    null,
    '12',
    null,
    null,
  ]);
  const two = standingNumbers(
    [person, { ...person, recordId: 'q', likely: '60', made: '2027-02-25' }],
    'week',
    starts,
  ).get(week(1))!;
  assert.deepEqual([two.number.likely, two.others], ['60', 1]);
});
