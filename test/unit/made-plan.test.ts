/**
 * MADE-PLAN-1, part 1: what open orders still need, through every level of the
 * parts lists. Every figure is worked out by hand beside it. The names are test
 * cases only: a metal shop's frames, a rental yard's kits.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MadePlanRefusal,
  planMade,
  type PlanInput,
  type PlanItem,
} from '../../packages/canonical-model/src/made-plan.js';

const item = (itemId: string, more: Partial<PlanItem> = {}): PlanItem => ({
  itemId,
  name: itemId,
  usable: '0',
  onOrder: '0',
  promised: '0',
  drafted: '0',
  leadDays: null,
  uncounted: null,
  ...more,
});
const list = (
  listId: string,
  makes: string | null,
  parts: readonly (readonly [string, string])[],
  more: Partial<PlanInput['lists'][number]> = {},
): PlanInput['lists'][number] => ({
  listId,
  name: `List ${listId}`,
  makes,
  batch: '1',
  isDefault: null,
  lines: parts.map(([itemId, quantity]) => ({
    itemId,
    quantity,
    childId: null,
    inside: true,
  })),
  ...more,
});
const plan = (input: Partial<PlanInput>) => {
  const rows = planMade({
    items: [],
    needs: [],
    makes: [],
    lists: [],
    ...input,
  });
  return new Map(rows.map((r) => [r.itemId, r]));
};
const of = (rows: ReturnType<typeof plan>, id: string) => {
  const r = rows.get(id)!;
  return [r.needed, r.promised, r.onHand, r.onTheWay, r.missing];
};

test('4 units of 3 of part P, 5 on hand and 2 on the way: 5 are missing', () => {
  const items = [
    item('Frame', { promised: '4' }),
    item('P', { usable: '5', onOrder: '2' }),
  ];
  const lists = [list('L', 'Frame', [['P', '3']])];
  const rows = plan({ items, lists });
  assert.deepEqual(of(rows, 'Frame'), ['0', '4', '0', '0', '4']);
  assert.deepEqual(of(rows, 'P'), ['12', '0', '5', '2', '5']);
  assert.equal(rows.get('Frame')!.act, 'make');
  assert.equal(rows.get('P')!.act, 'buy');
  // A draft for the five: nothing is missing any more.
  const drafted = plan({
    items: [items[0]!, { ...items[1]!, drafted: '5' }],
    lists,
  });
  assert.equal(drafted.get('P')!.missing, '0');
  // A draft to make the four, with its own lines: the same twelve, once.
  const making = plan({
    items,
    lists,
    makes: [
      {
        itemId: 'Frame',
        left: '4',
        day: null,
        parts: [{ itemId: 'P', quantity: '12' }],
      },
    ],
  });
  assert.equal(making.get('Frame')!.missing, '0');
  assert.deepEqual(of(making, 'P'), ['12', '0', '5', '2', '5']);
  // Opened, its lines are promised by themselves: still five.
  const opened = plan({
    items: [items[0]!, { ...items[1]!, promised: '12' }],
    lists,
    makes: [{ itemId: 'Frame', left: '4', day: null, parts: 'promised' }],
  });
  assert.deepEqual(of(opened, 'P'), ['0', '12', '5', '2', '5']);
});

test('what stands on the shelf at each level is taken off before the next', () => {
  const rows = plan({
    items: [
      item('Frame', { promised: '4', usable: '1' }),
      item('Sub', { usable: '1' }),
      item('Tube'),
    ],
    lists: [
      list('F', 'Frame', [['Sub', '2']]),
      list('S', 'Sub', [['Tube', '3']]),
    ],
  });
  assert.equal(rows.get('Frame')!.missing, '3');
  assert.equal(rows.get('Sub')!.missing, '5'); // 3 x 2 - 1
  assert.equal(rows.get('Tube')!.missing, '15'); // 5 x 3, not 24
});

test('the latest day counts back through every level', () => {
  const items = [
    item('Frame', { promised: '4', leadDays: 5 }),
    item('Sub', { leadDays: 0 }),
    item('Tube', { leadDays: 10 }),
  ];
  const lists = [
    list('F', 'Frame', [['Sub', '1']]),
    list('S', 'Sub', [['Tube', '1']]),
  ];
  const needs = [
    { itemId: 'Frame', quantity: '3', day: '2027-03-30' },
    { itemId: 'Frame', quantity: '1', day: '2027-04-30' },
  ];
  const rows = plan({ items, lists, needs });
  assert.equal(rows.get('Frame')!.neededBy, '2027-03-30');
  assert.equal(rows.get('Frame')!.latest, '2027-03-25');
  assert.equal(rows.get('Tube')!.neededBy, '2027-03-25');
  assert.equal(rows.get('Tube')!.latest, '2027-03-15');
  assert.equal(rows.get('Tube')!.missing, '4');
  // The first three stand on the shelf: only the April one is missing.
  const later = plan({
    items: [{ ...items[0]!, usable: '3' }, ...items.slice(1)],
    lists,
    needs,
  });
  assert.equal(later.get('Tube')!.latest, '2027-04-15');
  // Nobody said how long a frame takes: no day is made up for its tube.
  const unknown = plan({
    items: [{ ...items[0]!, leadDays: null }, ...items.slice(1)],
    lists,
    needs,
  });
  assert.equal(unknown.get('Frame')!.latest, null);
  assert.equal(unknown.get('Frame')!.noDay, 'noLead');
  assert.equal(unknown.get('Tube')!.neededBy, null);
  assert.equal(unknown.get('Tube')!.latest, null);
  assert.equal(unknown.get('Tube')!.noDay, 'noNeed');
});

test('a part nobody dated is missing too, and its day is said to be unknown', () => {
  const rows = plan({
    items: [item('P', { promised: '7', usable: '2', leadDays: 3 })],
    needs: [{ itemId: 'P', quantity: '3', day: '2027-03-30' }],
  });
  const p = rows.get('P')!;
  // Two cover the dated three first: 1 by the 30th, 4 of which no day is known.
  assert.equal(p.missing, '5');
  assert.equal(p.latest, '2027-03-27');
  assert.equal(p.undated, '4');
});

test('a batch and a list built inside another are multiplied exactly', () => {
  const rows = plan({
    items: [item('Kit', { promised: '1' }), item('Pin')],
    lists: [
      list('K', 'Kit', [], {
        lines: [{ itemId: null, quantity: '1', childId: 'In', inside: true }],
      }),
      // This list makes 3, from 1 pin: a third of a pin each.
      list('In', null, [['Pin', '1']], { batch: '3' }),
    ],
  });
  assert.equal(rows.get('Pin')!.missing, '0.333333334'); // rounded up, once
  const three = plan({
    items: [item('Kit', { promised: '3' }), item('Pin')],
    lists: [
      list('K', 'Kit', [], {
        lines: [{ itemId: null, quantity: '1', childId: 'In', inside: true }],
      }),
      list('In', null, [['Pin', '1']], { batch: '3' }),
    ],
  });
  assert.equal(three.get('Pin')!.missing, '1'); // exactly one, never 0.999
  // Three kits on three days are still one pin.
  const days = plan({
    items: [item('Kit', { promised: '3', leadDays: 1 }), item('Pin')],
    lists: [list('K', 'Kit', [['Pin', '1']], { batch: '3' })],
    needs: ['01', '02', '03'].map((d) => ({
      itemId: 'Kit',
      quantity: '1',
      day: `2027-03-${d}`,
    })),
  });
  assert.equal(days.get('Pin')!.missing, '1');
});

test('two lists for one item, or a unit nobody can count: named, not proposed', () => {
  const rows = plan({
    items: [
      item('Frame', { promised: '4' }),
      item('P', { promised: '1', uncounted: '1 BOX on Job 5' }),
      item('Q'),
    ],
    lists: [list('A', 'Frame', [['Q', '1']]), list('B', 'Frame', [['Q', '2']])],
  });
  assert.deepEqual(rows.get('Frame')!.unclear, {
    kind: 'lists',
    names: ['List A', 'List B'],
  });
  assert.equal(rows.get('Q'), undefined);
  assert.deepEqual(rows.get('P')!.unclear, {
    kind: 'unit',
    line: '1 BOX on Job 5',
  });
  // The one marked as the default is taken.
  const chosen = plan({
    items: [item('Frame', { promised: '4' }), item('Q')],
    lists: [
      list('A', 'Frame', [['Q', '1']], { isDefault: false }),
      list('B', 'Frame', [['Q', '2']], { isDefault: true }),
    ],
  });
  assert.equal(chosen.get('Q')!.missing, '8');
});

test('lists that name each other are refused by name, never walked for ever', () => {
  assert.throws(
    () =>
      plan({
        items: [item('A', { promised: '1' }), item('B')],
        lists: [list('LA', 'A', [['B', '1']]), list('LB', 'B', [['A', '1']])],
      }),
    (e: unknown) => e instanceof MadePlanRefusal && /A.*B.*A/u.test(e.message),
  );
});

test('a line without a number, or an item that is gone, stops the plan by name', () => {
  assert.throws(
    () =>
      plan({
        items: [item('A', { promised: '1' }), item('B')],
        lists: [
          list('LA', 'A', [], {
            lines: [
              { itemId: 'B', quantity: null, childId: null, inside: true },
            ],
          }),
        ],
      }),
    (e: unknown) => e instanceof MadePlanRefusal && /List LA/u.test(e.message),
  );
  assert.throws(
    () =>
      plan({
        items: [item('A', { promised: '1' })],
        lists: [list('LA', 'A', [['Gone', '1']])],
      }),
    MadePlanRefusal,
  );
});

test('300 random shops equal a plan made by simple recursion', () => {
  // A small own generator: the same numbers at every run.
  let seed = 7;
  const next = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  for (let run = 0; run < 300; run += 1) {
    const n = 2 + next(6);
    const names = Array.from({ length: n }, (_, i) => `I${String(i)}`);
    const promised = names.map(() => next(6));
    const usable = names.map(() => next(8));
    // Item i is made only of later ones, so there is no loop.
    const parts = names.map((_, i) =>
      names.slice(i + 1).flatMap((_, k) => {
        const quantity = next(4);
        return quantity ? [[i + 1 + k, quantity] as const] : [];
      }),
    );
    const need = [...promised];
    const missing: number[] = [];
    for (let i = 0; i < n; i += 1) {
      missing[i] = Math.max(0, need[i]! - usable[i]!);
      for (const [k, q] of parts[i]!) need[k] = need[k]! + missing[i]! * q;
    }
    const rows = plan({
      items: names.map((id, i) =>
        item(id, {
          promised: String(promised[i]),
          usable: String(usable[i]),
        }),
      ),
      lists: names.flatMap((id, i) =>
        parts[i]!.length
          ? [
              list(
                `L${id}`,
                id,
                parts[i]!.map(([k, q]) => [names[k]!, String(q)] as const),
              ),
            ]
          : [],
      ),
    });
    names.forEach((id, i) =>
      assert.equal(
        rows.get(id)?.missing ?? '0',
        String(missing[i]),
        `run ${String(run)}, ${id}`,
      ),
    );
  }
});
