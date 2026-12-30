/**
 * BUY-ENOUGH-1: what is enough of an item, by hand. The names are test cases
 * only: a potter who buys clay and fires tiles.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  besideSizes,
  inSizes,
  NO_SIZES,
  sumLines,
  type ItemEnough,
  type Sizes,
} from '../../packages/canonical-model/src/enough.js';
import {
  planMade,
  type PlanInput,
  type PlanItem,
} from '../../packages/canonical-model/src/made-plan.js';

const TODAY = '2027-03-01';
const sizes = (smallest: string | null, pack: string | null): Sizes => ({
  smallest,
  pack,
  unclear: null,
});
const uses = (
  quantity: string,
  days: number,
  spare: string | null,
): ItemEnough => ({
  spare,
  used: { quantity, days, to: '2027-02-28' },
  today: TODAY,
  sizesOf: () => NO_SIZES,
});
const item = (more: Partial<PlanItem>): PlanItem => ({
  itemId: 'Clay',
  name: 'Clay',
  usable: '0',
  onOrder: '0',
  promised: '0',
  drafted: '0',
  leadDays: 7,
  uncounted: null,
  ...more,
});
const plan = (input: Partial<PlanInput>) =>
  new Map(
    planMade({ items: [], needs: [], makes: [], lists: [], ...input }).map(
      (r) => [r.itemId, r],
    ),
  );
/** 7 days, 3 a day, spare 5, packs of 10, 8 in stock, 10 on day 9. */
const clay = item({
  usable: '8',
  onOrder: '10',
  comes: [{ quantity: '10', day: '2027-03-10' }],
  enough: uses('90', 30, '5'),
  sizes: sizes(null, '10'),
});

test('7 days at 3 a day and 5 spare, 8 there and 10 that come too late: 20', () => {
  const row = plan({ items: [clay] }).get('Clay')!;
  // 21 + 5 - 8 = 18, in packs of 10.
  assert.equal(row.missing, '18');
  assert.equal(row.proposed, '20');
  assert.equal(row.act, 'buy');
  // It is needed on the first day it can be here, so it is ordered today.
  assert.equal(row.latest, TODAY);
  assert.deepEqual(
    sumLines(row.sum!, clay.enough!, clay.sizes!, {
      unit: 'KG',
      proposed: row.proposed,
      made: false,
    }),
    [
      'In stock: 8 KG.',
      'On the way by 2027-03-08: 0 KG.',
      'On the way, but too late to count: 10 KG on 2027-03-10.',
      'Promised by 2027-03-08: 0 KG.',
      'Used until 2027-03-08: 21 KG. 90 KG left stock in the 30 days up to 2027-02-28, 3 KG a day.',
      'The larger of the two counts, never both: 21 KG, what is used.',
      'Spare: 5 KG.',
      '18 KG needed, sold in packs of 10 KG, so 20 KG.',
    ],
  );
});

test('what is used and what is promised are not added: the larger counts', () => {
  const promised = (quantity: string, day: string | null) =>
    plan({
      items: [{ ...clay, promised: quantity }],
      needs: [{ itemId: 'Clay', quantity, day }],
    }).get('Clay')!;
  // 21 + 5 - 8 = 18, whatever of the 21 is promised already.
  assert.deepEqual(
    [promised('12', '2027-03-08').missing, promised('12', null).proposed],
    ['18', '20'],
  );
  // 30 + 5 - 8 = 27.
  const more = promised('30', '2027-03-08');
  assert.deepEqual([more.missing, more.proposed], ['27', '30']);
  assert.match(
    sumLines(more.sum!, clay.enough!, clay.sizes!, {
      unit: 'KG',
      proposed: more.proposed,
      made: false,
    }).join('\n'),
    /Promised by 2027-03-08: 30 KG\.\n[^\n]*21 KG[^\n]*\nThe larger of the two counts, never both: 30 KG, what is promised\./u,
  );
  // Twelve by day 7 and twelve on day 8: use covers 21 of the 24.
  const both = plan({
    items: [{ ...clay, promised: '24' }],
    needs: [
      { itemId: 'Clay', quantity: '12', day: '2027-03-08' },
      { itemId: 'Clay', quantity: '12', day: '2027-03-09' },
    ],
  }).get('Clay')!;
  assert.deepEqual([both.missing, both.sum!.later], ['21', '3']);
});

test('what comes on the last day counts, a day later it does not', () => {
  const on = (day: string | null) =>
    plan({
      items: [{ ...clay, comes: day ? [{ quantity: '10', day }] : [] }],
    }).get('Clay')!.missing;
  assert.equal(on('2027-03-08'), '8');
  assert.equal(on('2027-03-09'), '18');
  // Nobody said when: it counts, as everywhere else.
  assert.equal(on(null), '8');
  // It should have been here already.
  assert.equal(on('2027-02-20'), '8');
});

test('the same for what is made, and its parts are for what is really made', () => {
  const rows = plan({
    items: [
      { ...clay, itemId: 'Tile', name: 'Tile' },
      item({ itemId: 'Glaze', leadDays: 2 }),
    ],
    lists: [
      {
        listId: 'L',
        name: 'Tile',
        makes: 'Tile',
        batch: '1',
        isDefault: null,
        lines: [
          { itemId: 'Glaze', quantity: '2', childId: null, inside: false },
        ],
      },
    ],
  });
  const tile = rows.get('Tile')!;
  assert.deepEqual(
    [tile.act, tile.missing, tile.proposed],
    ['make', '18', '20'],
  );
  // Two for each of twenty, not of eighteen.
  assert.equal(rows.get('Glaze')!.missing, '40');
  // Ten being made and ready on day 9 come too late as well.
  const making = plan({
    items: [{ ...clay, itemId: 'Tile', onOrder: '0', comes: [] }],
    makes: [
      { itemId: 'Tile', left: '10', day: '2027-03-10', parts: 'promised' },
    ],
  }).get('Tile')!;
  assert.deepEqual(
    [making.missing, making.sum!.inTime, making.sum!.late.length],
    ['18', '0', 1],
  );
});

test('what is being made in time counts, and the sum names what it is made on', () => {
  const made = (day: string | null, draft = false) => {
    const row = plan({
      items: [{ ...clay, onOrder: '0', comes: [] }],
      makes: [
        {
          itemId: 'Clay',
          left: '20',
          day,
          draft,
          name: 'Batch 7',
          parts: 'promised',
        },
      ],
    }).get('Clay')!;
    return {
      missing: row.missing,
      said: sumLines(row.sum!, clay.enough!, clay.sizes!, {
        unit: 'KG',
        proposed: row.proposed,
        made: false,
      })[1]!,
    };
  };
  assert.deepEqual(made('2027-03-06'), {
    missing: '0',
    said: 'On the way by 2027-03-08: 20 KG, of it 20 KG being made on “Batch 7”.',
  });
  assert.deepEqual(made('2027-03-10', true), {
    missing: '0',
    said: 'On the way by 2027-03-08: 20 KG, of it 20 KG being made on the draft “Batch 7”.',
  });
  assert.equal(made('2027-03-10').missing, '18');
});

test('a late delivery still covers what is promised after it', () => {
  const need = (day: string | null, quantity = '31') =>
    plan({
      items: [{ ...clay, usable: '26', promised: quantity }],
      needs: [{ itemId: 'Clay', quantity, day }],
    }).get('Clay')!;
  // The shelf is enough until day 7: 21 used and 5 spare. Of the 31 of day 30
  // use covers 21, and the ten of day 9 the rest.
  assert.equal(need('2027-03-30').missing, '0');
  // Wanted before they come: not covered by them.
  assert.equal(need('2027-03-09').missing, '10');
  assert.equal(need(null).missing, '10');
  // More than comes: only the rest, and it is said to be later.
  const more = need('2027-03-30', '35');
  assert.deepEqual(
    [more.missing, more.sum!.missing, more.sum!.later, more.sum!.promised],
    ['4', '0', '4', '0'],
  );
});

test('each figure of the sum adds up to what is missing on that day', () => {
  const row = plan({
    items: [
      {
        ...clay,
        usable: '4',
        onOrder: '13',
        promised: '9',
        drafted: '2',
      },
    ],
    needs: [{ itemId: 'Clay', quantity: '6', day: '2027-03-03' }],
  }).get('Clay')!;
  const { sum } = row;
  // 21 + 5 - 4 - 3 - 2 = 17, for nine are promised: three have no day.
  assert.deepEqual(
    [sum!.inStock, sum!.inTime, sum!.promised, sum!.drafted, sum!.missing],
    ['4', '3', '9', '2', '17'],
  );
  assert.equal(row.proposed, '20');
});

test('too little history and no delivery days are said and count nothing', () => {
  const short: ItemEnough = {
    ...clay.enough!,
    used: { short: true, days: 30, from: '2027-01-30', left: '200' },
  };
  const young = plan({ items: [{ ...clay, enough: short }] }).get('Clay')!;
  // Five spare are there: 8 are.
  assert.equal(young.missing, '0');
  assert.match(
    sumLines(young.sum!, short, NO_SIZES, {
      unit: 'KG',
      proposed: '0',
      made: false,
    }).join('\n'),
    /too little history\. Nothing of it moved before 2027-01-30, and use is counted over 30 days\. 200 KG left stock since, which counts for nothing here\./u,
  );
  const unknown = plan({
    items: [{ ...clay, usable: '1', leadDays: null }],
  }).get('Clay')!;
  // Without a day everything on the way counts: 1 + 10 cover the spare 5.
  assert.equal(unknown.missing, '0');
  assert.match(
    sumLines(unknown.sum!, clay.enough!, NO_SIZES, {
      unit: '',
      proposed: '0',
      made: false,
    }).join('\n'),
    /not known, for nobody said how many days it takes/u,
  );
});

test('an uneven use is never rounded down', () => {
  // 100 in 90 days, 7 days: 7.777..., and 1 is there.
  const row = plan({
    items: [
      item({ usable: '1', enough: uses('100', 90, null), sizes: NO_SIZES }),
    ],
  }).get('Clay')!;
  assert.equal(row.missing, '6.777777778');
  assert.match(
    sumLines(row.sum!, uses('100', 90, null), NO_SIZES, {
      unit: 'KG',
      proposed: row.proposed,
      made: false,
    }).join('\n'),
    /about 1\.112 KG a day/u,
  );
});

test('the smallest order first, then whole packs; nothing stays nothing', () => {
  assert.equal(inSizes('12', sizes(null, '10')), '20');
  assert.equal(inSizes('12', sizes('25', '10')), '30');
  assert.equal(inSizes('12', sizes('25', null)), '25');
  assert.equal(inSizes('40', sizes('25', '10')), '40');
  assert.equal(inSizes('0.5', sizes(null, '0.75')), '0.75');
  assert.equal(inSizes('0', sizes('25', '10')), '0');
  assert.equal(inSizes('12', NO_SIZES), '12');
  assert.equal(
    besideSizes('20', sizes('25', '10'), 'EA'),
    'the smallest order is 25 EA',
  );
  assert.equal(
    besideSizes('12', sizes('25', '10'), ''),
    'the smallest order is 25, and it comes in packs of 10',
  );
  assert.equal(besideSizes('30', sizes('25', '10'), 'EA'), null);
});

test('without it every figure is as it was', () => {
  const before = plan({
    items: [item({ promised: '12', usable: '2', onOrder: '3' })],
  }).get('Clay')!;
  assert.deepEqual(
    [before.missing, before.proposed, before.sum],
    ['7', '7', null],
  );
});

test('what is missing without a day is made once: the job is due when it can be ready', () => {
  // 21 used and 5 spare; 30 wanted now, 40 on day 40; 26 there: 9 and 40.
  const crate = item({
    usable: '26',
    promised: '70',
    enough: uses('90', 30, '5'),
  });
  const of = (more: Partial<PlanInput>, day = '2027-04-10') =>
    plan({
      items: [crate],
      needs: [
        { itemId: 'Clay', quantity: '30', day: null },
        { itemId: 'Clay', quantity: '40', day },
      ],
      ...more,
    }).get('Clay')!;
  const first = of({});
  assert.deepEqual(
    [first.missing, first.undated, first.neededBy, first.due],
    ['49', '9', '2027-04-10', '2027-03-08'],
  );
  // Opened with the day it was given, it covers both.
  const opened = (day: string | null) =>
    of({
      makes: [{ itemId: 'Clay', left: '49', day, parts: 'promised' }],
    }).missing;
  assert.equal(opened(first.due), '0');
  assert.equal(opened(first.neededBy), '9');
  // The same for goods that are bought: they come on their own first day.
  const bought = {
    ...crate,
    onOrder: '49',
    comes: [{ quantity: '49', day: '2027-03-08' }],
  };
  assert.equal(of({ items: [bought] }).missing, '0');
  // Wanted before it can be ready: that day stays, late as it is.
  assert.equal(of({}, '2027-03-03').due, '2027-03-03');
  // All of it has a day, or nobody said how long it takes: as before.
  const dated = plan({
    items: [{ ...crate, promised: '40' }],
    needs: [{ itemId: 'Clay', quantity: '40', day: '2027-04-10' }],
  }).get('Clay')!;
  assert.deepEqual([dated.missing, dated.due], ['19', '2027-04-10']);
  const slow = of({ items: [{ ...crate, leadDays: null }] });
  assert.equal(slow.due, '2027-04-10');
});

test('a minimum counts in the plan too, by what will really be there', () => {
  const kept = (more: Partial<PlanItem>, input: Partial<PlanInput> = {}) =>
    plan({
      items: [
        item({
          itemId: 'Tile',
          usable: '5',
          level: { minimum: '50', upTo: null, projected: '5' },
          ...more,
        }),
        item({ itemId: 'Glaze', leadDays: 2 }),
      ],
      ...input,
    });
  const lists = [
    {
      listId: 'L',
      name: 'Tile',
      makes: 'Tile',
      batch: '1',
      isDefault: null,
      lines: [{ itemId: 'Glaze', quantity: '2', childId: null, inside: false }],
    },
  ];
  // By itself, with a spare that is there, and on a draft in part.
  const alone = kept({}, { lists });
  assert.deepEqual(
    [alone.get('Tile')!.missing, alone.get('Tile')!.level],
    ['45', '45'],
  );
  assert.equal(alone.get('Glaze')!.missing, '90');
  const enough = uses('0', 30, '5');
  const spare = kept({ enough, drafted: '10' }).get('Tile')!;
  assert.deepEqual(
    [spare.missing, spare.sum!.missing, spare.due],
    ['35', '0', '2027-03-08'],
  );
  // What is being made is there; at its minimum it is due, as the worklist says.
  const making = (left: string) =>
    kept(
      { level: { minimum: '50', upTo: '80', projected: '5' } },
      {
        makes: [{ itemId: 'Tile', left, day: '2027-03-06', parts: 'promised' }],
      },
    ).get('Tile')!.missing;
  assert.deepEqual([making('45'), making('46')], ['30', '0']);
  // Use and a spare ask for more: that counts, and the two are not added.
  const more = kept({ enough: uses('900', 30, '5') }).get('Tile')!;
  assert.deepEqual([more.missing, more.level], ['210', null]);
  // Work and services have no minimum, and no minimum asks for nothing.
  assert.equal(kept({ stocked: false }).get('Tile'), undefined);
  assert.equal(
    kept({ level: { minimum: null, upTo: '80', projected: '5' } }).get('Tile'),
    undefined,
  );
});
