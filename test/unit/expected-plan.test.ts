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
import type { BuyingFacts } from '../../packages/canonical-model/src/buying-orders.js';
import {
  madePage,
  type PlanInto,
} from '../../packages/postgres-provider/src/buying-figures.js';

/** A Monday. */
const TODAY = '2027-03-01';
const week = (n: number) => timeAfter(TODAY, 'week', n - 1);
const weekly = (
  all: readonly (readonly [likely: string] | null)[],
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
      real: [ordered],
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
  const { times, more, usedDays } = row.sum!.expected!;
  assert.deepEqual(
    [times.map(({ real, wanted }) => [real, wanted]), more, usedDays],
    [
      [
        ['0', '10'],
        ['14', '0'],
        ['0', '10'],
        ['0', '10'],
      ],
      '30',
      0,
    ],
  );
  const words = sumLines(row.sum!, item({}).enough!, NO_SIZES, {
    unit: 'EA',
    proposed: row.proposed,
    made: false,
  });
  assert.ok(words.includes(`Promised by ${week(4)}: 14 EA.`), words.join('\n'));
  assert.match(
    words.join('\n'),
    /week from 2027-03-08: 10 EA expected, 14 EA really ordered; .*That is 30 EA beside what is promised\./u,
  );
  assert.equal(
    plan({ items: [item({ enough: enough({}) })] }).get('Frame')!.missing,
    '0',
  );
});

test('an order half delivered eats up all of its expected number', () => {
  // Seven of the fourteen went out already and are no longer on the shelf.
  const half = (real: NonNullable<PlanInput['real']>) =>
    plan({
      items: [item({ usable: '18', promised: '7' })],
      needs: [{ ...ordered, quantity: '7' }],
      real,
    }).get('Frame')!.missing;
  assert.equal(half([ordered]), '9');
  // By its open rest alone three would be wanted again.
  assert.equal(half([{ ...ordered, quantity: '7' }]), '12');
});

test('use and expected need are two stretches, then added: 41, not 25', () => {
  // 3 a day; no number for week 1 and 5 ordered in it; 20 expected in week 2,
  // on whose first day goods can be here.
  const five = { itemId: 'Frame', quantity: '5', day: '2027-03-03' };
  const row = plan({
    items: [
      item({
        usable: '0',
        onOrder: '0',
        comes: [],
        promised: '5',
        leadDays: 7,
        enough: enough({
          used: { quantity: '90', days: 30, to: '2027-02-28' },
          expected: weekly([null, ['20']]),
        }),
      }),
    ],
    needs: [five],
    real: [five],
  }).get('Frame')!;
  assert.equal(row.missing, '41');
  assert.equal(row.sum!.expected!.against, '5');
});

test('a month is laid over its days: 10 and 22.5, never more a day', () => {
  // 90 a month, 10 days to arrive, 28 January, so by 7 February.
  const missing = (came: string) => {
    const real = { itemId: 'Frame', quantity: came, day: '2027-01-10' };
    return plan({
      items: [
        item({
          usable: '0',
          onOrder: '0',
          comes: [],
          promised: '0',
          leadDays: 10,
          enough: enough({
            today: '2027-01-28',
            expected: {
              every: 'month',
              everything: false,
              times: [
                { from: '2027-01-01', to: '2027-02-01', likely: '90' },
                { from: '2027-02-01', to: '2027-03-01', likely: '90' },
              ],
            },
          }),
        }),
      ],
      needs: [],
      real: [real],
    }).get('Frame')!;
  };
  assert.equal(missing('80').missing, '32.5');
  assert.deepEqual(
    missing('80').sum!.expected!.times.map(({ wanted }) => wanted),
    ['10', '22.5'],
  );
  // Only 20 came: four days at 90 / 31, and not the seventy that are left.
  assert.equal(missing('20').missing, '34.112903226');
  assert.match(
    sumLines(missing('80').sum!, enough({ today: '2027-01-28' }), NO_SIZES, {
      unit: 'EA',
      proposed: '32.5',
      made: false,
    }).join('\n'),
    /2027-02: 90 EA expected, 0 EA really ordered, the rest laid over its days: 22\.5 EA wanted by 2027-02-07/u,
  );
});

test('looking further ahead changes nothing of what is proposed for the thing itself', () => {
  // 5 days to make, 10 on hand, a real order for 10 on day 40, 10 expected on
  // day 21 only for its parts' sake: a part takes 30 days.
  const late = { itemId: 'Frame', quantity: '10', day: '2027-04-10' };
  const far = plan({
    items: [
      item({
        usable: '10',
        onOrder: '0',
        comes: [],
        promised: '10',
        leadDays: 5,
        enough: enough({ expected: weekly([null, null, null, TEN]) }),
      }),
      item({
        itemId: 'Slow',
        name: 'Slow',
        usable: '0',
        onOrder: '0',
        comes: [],
        promised: '0',
        leadDays: 30,
        enough: enough({}),
      }),
      item({
        itemId: 'Quick',
        name: 'Quick',
        usable: '0',
        onOrder: '0',
        comes: [],
        promised: '0',
        leadDays: 2,
        enough: enough({}),
      }),
    ],
    needs: [late],
    real: [late],
    lists: [
      {
        listId: 'L',
        name: 'Frame parts',
        makes: 'Frame',
        batch: null,
        isDefault: null,
        lines: ['Slow', 'Quick'].map((itemId) => ({
          itemId,
          quantity: '1',
          childId: null,
          inside: false,
        })),
      },
    ],
  });
  assert.equal(far.get('Frame')!.missing, '0');
  // Ten more frames must be ready by day 40, so the slow part starts by day 35:
  // that is beyond its thirty days, and far beyond the two of the quick one.
  assert.equal(far.get('Slow')?.missing ?? '0', '0');
  assert.equal(far.get('Quick')?.missing ?? '0', '0');
  assert.match(
    JSON.stringify(far.get('Frame')!.sum!.expected),
    /"ends":"2027-03-29"/u,
  );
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
      real: [],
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
      real: [],
      lists: [list],
    }).get('Frame')!.missing;
  assert.equal(missing(false), '16');
  assert.equal(missing(true), '10');
});

/** A job whose 30 parts were wanted before this week began, and 40 a week are
 * expected; `written`: the week it was written in, null: an older one. */
const overdue = (
  everything: boolean,
  open: boolean,
  written: string | null,
  day: string | null = TODAY,
) => {
  const line = {
    itemId: 'Frame',
    quantity: '30',
    day,
    makes: 'Tray',
    written,
  };
  return plan({
    items: [
      item({
        itemId: 'Tray',
        name: 'Tray',
        usable: '0',
        onOrder: '0',
        comes: [],
        promised: '0',
        leadDays: 7,
        enough: enough({}),
      }),
      item({
        usable: '0',
        onOrder: '0',
        comes: [],
        promised: open ? '30' : '0',
        leadDays: 0,
        enough: enough({ expected: weekly([['40']], everything) }),
      }),
    ],
    needs: open ? [line] : [],
    real: open && everything ? [line] : [],
    makes: [
      {
        itemId: 'Tray',
        left: '1',
        draft: !open,
        day,
        written,
        parts: open
          ? 'promised'
          : [{ itemId: 'Frame', quantity: '30', written }],
      },
    ],
  }).get('Frame')!.missing;
};

test('an old job does not eat the number of a new week: 70, not 40', () => {
  for (const open of [false, true]) {
    assert.equal(overdue(true, open, null), '70');
    // Nor does one that nobody gave a day.
    assert.equal(overdue(true, open, null, null), '70');
  }
});

test('one written this week uses up this week’s number, open as a draft', () => {
  for (const open of [false, true]) {
    assert.equal(overdue(true, open, TODAY), '40');
    assert.equal(overdue(true, open, TODAY, null), '40');
    // What customers order is expected: what a job takes comes on top.
    assert.equal(overdue(false, open, TODAY), '70');
  }
});

test('a part without a number of its own keeps its day: 37 rods, not 7', () => {
  // As the lists read them: nobody says what is enough, only what is expected.
  const stock = (itemId: string, usable: string, promised = '0') => ({
    itemId,
    sku: itemId,
    name: itemId,
    unit: 'EA',
    usable,
    onOrder: itemId === 'Frame' ? '10' : '0',
    promised,
    projected: usable,
    minimum: null,
    upTo: null,
    stocked: true,
  });
  const fact = (leadTimeDays: number, expected?: ExpectedOfItem): BuyingFacts =>
    ({
      drafted: '0',
      drafts: [],
      uncounted: [],
      openInOther: [],
      onOrderMore: '0',
      suppliers: [],
      preferredSupplierId: null,
      leadTimeDays,
      mark: '',
      enough: enough({ expected }),
      comes: expected ? [{ quantity: '10', day: week(2) }] : [],
    }) as unknown as BuyingFacts;
  const page = madePage(
    new Map([
      ['Frame', stock('Frame', '25', '14')],
      ['Rod', stock('Rod', '20')],
    ]),
    new Map([
      ['Frame', fact(21, weekly(Array.from({ length: 12 }, () => TEN)))],
      ['Rod', fact(7)],
    ]),
    {
      needs: [ordered],
      makes: [],
      lists: [
        {
          listId: 'L',
          name: 'Frame parts',
          makes: 'Frame',
          batch: null,
          isDefault: null,
          lines: [
            { itemId: 'Rod', quantity: '3', childId: null, inside: false },
          ],
        },
      ],
      unsaid: false,
      uncounted: new Map(),
      promisedMore: new Map(),
    },
    { partPlaces: 9, quantityPlaces: 9 } as PlanInto,
    true,
    { real: [ordered], uncounted: new Map(), written: new Map() },
  );
  assert.ok('rows' in page, JSON.stringify(page));
  assert.equal(page.rows.get('Frame')!.plan.missing, '9');
  assert.equal(page.rows.get('Rod')!.plan.missing, '37');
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
    real: [],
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
  // A last day holds for a calculated one too: the same number for weeks on end.
  assert.deepEqual(likely([number({ until: week(2) })]), [
    '10',
    '10',
    null,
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
  assert.deepEqual(
    [two.number.likely, two.others.map(({ likely }) => likely)],
    ['60', ['50']],
  );
});

test('a part in two thousand things over a year is added up by day', () => {
  const things = Array.from({ length: 2_000 }, (_, n) => `Thing ${String(n)}`);
  const times = weekly(Array.from({ length: 52 }, () => TEN));
  const started = performance.now();
  const rows = plan({
    items: [
      ...things.map((itemId) =>
        item({
          itemId,
          name: itemId,
          usable: '0',
          onOrder: '0',
          comes: [],
          promised: '0',
          leadDays: 0,
          enough: enough({ expected: times }),
        }),
      ),
      item({
        itemId: 'Part',
        name: 'Part',
        usable: '0',
        onOrder: '0',
        comes: [],
        promised: '0',
        leadDays: 357,
        enough: enough({}),
      }),
    ],
    needs: [],
    real: [],
    lists: things.map((makes) => ({
      listId: makes,
      name: makes,
      makes,
      batch: null,
      isDefault: null,
      lines: [{ itemId: 'Part', quantity: '1', childId: null, inside: false }],
    })),
  });
  const took = performance.now() - started;
  // 51 weeks begin by the day a part ordered now is here, and the running one.
  assert.equal(rows.get('Part')!.missing, String(2_000 * 52 * 10));
  assert.ok(took < 15_000, `it took ${String(took)} ms`);
  console.log(`2,000 things by 52 weeks into one part: ${took.toFixed(0)} ms`);
});
