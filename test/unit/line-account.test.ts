import assert from 'node:assert/strict';
import test from 'node:test';

import {
  accountsToOrder,
  lineAccounts,
  type AccountClaim,
  type AccountFacts,
  type AccountSlipLine,
  type LineAccount,
} from '../../packages/canonical-model/src/line-account.js';
import {
  decimalUnits,
  lineStockFigures,
} from '../../packages/canonical-model/src/line-stock.js';
import {
  lineCredits,
  type CreditedClaim,
} from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { linePositionWords } from '../../apps/web/src/line-position.js';
import type { ReturnCreditOffer } from '../../packages/canonical-model/src/return-credit.js';
import { returnedCredits } from '../../packages/canonical-model/src/return-credit.js';

/** QUANTITY-1: the account by hand figures, then over generated histories. */
const line = (more: object = {}) => ({
  lineId: 'L',
  lineNumber: 1,
  itemId: 'kit',
  stocked: true,
  quantity: '10',
  unit: null,
  baseUnit: 'EA',
  ...more,
});
const slip = (
  slipLineId: string,
  quantity: string,
  back = '0',
  more: Partial<AccountSlipLine> = {},
): AccountSlipLine => ({
  slipId: slipLineId,
  slipLineId,
  slipName: slipLineId,
  slipState: 'taken',
  returned: false,
  returnedQuantity: back,
  hostLineId: 'L',
  itemId: 'kit',
  quantity,
  ...more,
});
const bill = (
  slipLineId: string | null,
  quantity: string | null,
  credits: readonly (readonly [string | null, string])[] = [],
): AccountClaim => ({
  billLineId: `bill of ${slipLineId ?? 'all'}`,
  lineId: 'L',
  slipLineId,
  quantity,
  amountMinor: quantity === null ? null : String(Number(quantity) * 500),
  issued: true,
  credits: credits.map(([q, amountMinor], k) => ({
    credit: `CN-${String(k + 1)}`,
    quantity: q,
    amountMinor,
    at: `2026-01-0${String(k + 1)}`,
  })),
});
const account = (facts: Partial<AccountFacts>): LineAccount =>
  lineAccounts({
    lines: [line()],
    slipLines: [],
    claims: [],
    holds: new Map(),
    ...facts,
  })[0]!;
const figures = (a: LineAccount) =>
  Object.fromEntries(
    (
      [
        'asked',
        'taken',
        'putBack',
        'out',
        'toTake',
        'billed',
        'credited',
        'overBilled',
        'kept',
        'toBill',
      ] as const
    ).map((key) => {
      const figure = a[key];
      return [key, figure.quantity === null ? figure.why : figure.quantity];
    }),
  );

test('asked 10, taken 6, put back 1, billed 4: 1 is still to bill', () => {
  assert.deepEqual(
    figures(
      account({
        slipLines: [slip('A', '4'), slip('B', '2', '1')],
        claims: [bill('A', '4')],
      }),
    ),
    {
      asked: '10',
      taken: '6',
      putBack: '1',
      out: '5',
      toTake: '5',
      billed: '4',
      credited: '0',
      overBilled: '0',
      kept: '0',
      toBill: '1',
    },
  );
});

test('goods that came back after their bill are to credit, and hide nothing that is to bill', () => {
  const facts = {
    slipLines: [slip('A', '7', '2'), slip('B', '3')],
    claims: [bill('A', '7')],
  };
  const before = figures(account(facts));
  assert.equal(before.overBilled, '2');
  assert.equal(before.toBill, '3', 'a plain subtraction would say 1');
  const after = figures(
    account({ ...facts, claims: [bill('A', '7', [['2', '1000']])] }),
  );
  assert.deepEqual(
    [after.credited, after.overBilled, after.toBill],
    ['2', '0', '3'],
  );
});

test('a credit without a quantity is money, and settles no goods', () => {
  const a = account({
    slipLines: [slip('A', '7', '2')],
    claims: [bill('A', '7', [[null, '1000']])],
  });
  assert.equal(figures(a).credited, '0', 'money settled goods');
  assert.equal(figures(a).overBilled, '2');
  assert.equal(a.moneyBack, 1000n);
  // The same rule as everywhere (`loweredCredits`): given once, not twice.
  const later = account({
    slipLines: [slip('A', '7', '2')],
    claims: [
      bill('A', '7', [
        [null, '400'],
        ['2', '600'],
      ]),
    ],
  });
  assert.equal(later.moneyBack, 0n);
  assert.deepEqual(
    later.lowered?.map((l) => [l.lowered.stored.credit, l.cents]),
    [['CN-2', 400n]],
  );
});

test('goods credited and kept by the customer are not billed again', () => {
  const a = figures(
    account({
      slipLines: [slip('A', '7')],
      claims: [bill('A', '7', [['2', '1000']])],
    }),
  );
  assert.deepEqual(
    [a.kept, a.toBill, a.overBilled],
    ['2', '0', '0'],
    'kept goods are to bill again',
  );
});

test('what is not known is said, never 0', () => {
  const whole = figures(
    account({ slipLines: [slip('A', '7')], claims: [bill(null, null)] }),
  );
  for (const key of ['billed', 'credited', 'overBilled', 'kept', 'toBill'])
    assert.equal(whole[key], 'billedWhole', `whole: ${key}`);
  // Nor what was given back, nor what is billed of an item it named before.
  const wholly = account({
    lines: [line({ itemId: 'pump' })],
    slipLines: [slip('A', '7')],
    claims: [bill('A', '7', [[null, '400']]), bill(null, null)],
  });
  assert.equal(wholly.moneyBack, null, 'money of a whole bill is told as 0');
  assert.equal(wholly.lowered, null);
  assert.deepEqual(wholly.apart, { out: '7', billed: null, overBilled: null });
  const hidden = account({
    slipLines: [slip('A', '7')],
    claims: null,
    holds: null,
  });
  for (const key of ['billed', 'credited', 'overBilled', 'kept', 'toBill'])
    assert.equal(figures(hidden)[key], 'notShown', `hidden: ${key}`);
  assert.equal(hidden.booked.quantity, null);
  assert.equal(hidden.moneyBack, null);
  assert.equal(hidden.apart.billed, null);
  assert.equal(figures(hidden).taken, '7');
});

test('two units are never added: 10 BOX less 6 EA is not 4', () => {
  const a = account({
    lines: [line({ unit: 'BOX' })],
    slipLines: [slip('A', '6')],
  });
  assert.deepEqual(a.asked, { quantity: '10', unit: 'BOX', from: 'line' });
  assert.deepEqual(a.taken, { quantity: '6', unit: 'EA', from: 'slips' });
  assert.deepEqual(
    a.toTake,
    { quantity: null, why: 'otherUnit', from: 'slips' },
    'EA were taken off BOX',
  );
  // Before anything was taken nothing is mixed: 10 BOX are asked.
  assert.deepEqual(account({ lines: [line({ unit: 'BOX' })] }).toTake, {
    quantity: '10',
    unit: 'BOX',
    from: 'slips',
  });
  const [order] = accountsToOrder(
    [a],
    new Map([['L', { fromStock: true, orders: [], shelf: null }]]),
    new Map(),
  );
  assert.equal(order!.quantity, null);
});

test('slips of the item the line named before stand apart, bill and all', () => {
  const a = account({
    lines: [line({ itemId: 'pump' })],
    slipLines: [slip('A', '7')],
    claims: [bill('A', '7')],
  });
  assert.deepEqual(a.apart, { out: '7', billed: '7', overBilled: '0' });
  // Come back, they are to credit, and still not this line's.
  assert.equal(
    account({
      lines: [line({ itemId: 'pump' })],
      slipLines: [slip('A', '7', '2')],
      claims: [bill('A', '7')],
    }).apart.overBilled,
    '2',
  );
  assert.deepEqual(
    [figures(a).taken, figures(a).billed, figures(a).overBilled],
    ['0', '0', '0'],
    'goods of another item are counted as this one',
  );
});

test('out comes from the movements where they were read, and says so', () => {
  const read = account({ slipLines: [slip('A', '7', '2', { moved: '5' })] });
  assert.deepEqual(read.out, { quantity: '5', unit: 'EA', from: 'movements' });
  const told = account({ slipLines: [slip('A', '7', '2')] });
  assert.deepEqual(told.out, { quantity: '5', unit: 'EA', from: 'slips' });
});

test('still to order: lines share what is free, and an unknown one has no answer', () => {
  const lines = ['a', 'b', 'c'].map((lineId, k) =>
    line({
      lineId,
      lineNumber: k + 1,
      quantity: '4',
      unit: k === 2 ? 'BOX' : null,
    }),
  );
  const accounts = lineAccounts({
    lines,
    slipLines: [],
    claims: [],
    holds: new Map([['a', '1']]),
  });
  assert.deepEqual(
    accountsToOrder(
      accounts,
      new Map(
        lines.map((l) => [
          l.lineId,
          { fromStock: true, orders: [], shelf: 'S' },
        ]),
      ),
      new Map([['S', '5']]),
    ).map((f) => f.quantity),
    ['0', '2', null],
  );
});

test('whatever happened: out = billed - credited - overBilled + kept + toBill', () => {
  let state = 7;
  const below = (n: number) => {
    state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 11) >>> 0;
    return ((state ^ (state >>> 13)) >>> 0) % n;
  };
  const units = (
    a: LineAccount,
    key: 'out' | 'billed' | 'credited' | 'overBilled' | 'kept' | 'toBill',
  ) => decimalUnits(a[key].quantity!);
  const met = new Set<string>();
  for (let k = 0; k < 3000; k += 1) {
    const slips = Array.from({ length: 1 + below(4) }, (_, n) => {
      const quantity = 1 + below(9);
      return slip(
        `S${String(n)}`,
        `${String(quantity)}.5`,
        String(below(quantity + 1)),
      );
    });
    const claims = slips.flatMap((s) => {
      if (below(3) === 0) return [];
      const credited = below(4);
      return [
        bill(s.slipLineId, s.quantity, [
          ...(credited
            ? [
                [
                  String(Math.min(credited, Math.floor(Number(s.quantity)))),
                  '100',
                ] as const,
              ]
            : []),
          ...(below(3) === 0 ? [[null, '50'] as const] : []),
        ]),
      ];
    });
    const a = account({ slipLines: slips, claims });
    for (const key of ['overBilled', 'kept', 'toBill'] as const)
      if (units(a, key) > 0n) met.add(key);
    assert.equal(
      units(a, 'out'),
      units(a, 'billed') -
        units(a, 'credited') -
        units(a, 'overBilled') +
        units(a, 'kept') +
        units(a, 'toBill'),
      `the figures do not add up: ${JSON.stringify({ slips, claims })}`,
    );
  }
  assert.equal(met.size, 3, 'each kind of difference was met');
});

test('the credit button proposes exactly what is over-billed', () => {
  let state = 5;
  const below = (n: number) => {
    state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 11) >>> 0;
    return ((state ^ (state >>> 13)) >>> 0) % n;
  };
  const units = (n: number) => decimalUnits(String(n));
  let met = 0;
  for (let k = 0; k < 3000; k += 1) {
    const slips = Array.from({ length: 1 + below(3) }, (_, n) => {
      const taken = 1 + below(6);
      const billed = below(4) > 0;
      return {
        id: `S${String(n)}`,
        taken,
        back: below(taken + 1),
        billed,
        credited: billed && below(3) === 0 ? 1 + below(taken) : 0,
      };
    });
    const a = account({
      slipLines: slips.map((s) => slip(s.id, String(s.taken), String(s.back))),
      claims: slips
        .filter((s) => s.billed)
        .map((s) =>
          bill(
            s.id,
            String(s.taken),
            s.credited ? [[String(s.credited), String(s.credited * 500)]] : [],
          ),
        ),
    });
    const button = returnedCredits(
      {
        returned: units(slips.reduce((n, s) => n + s.back, 0)),
        out: units(slips.reduce((n, s) => n + s.taken - s.back, 0)),
      },
      slips
        .filter((s) => s.billed)
        .map((s) => ({
          lineId: s.id,
          invoiceId: s.id,
          quantity: units(s.taken),
          cents: BigInt(s.taken * 500),
          out: units(s.taken - s.back),
          credits: s.credited
            ? [
                {
                  quantity: units(s.credited),
                  cents: BigInt(s.credited * 500),
                  issued: '2026-01-01',
                },
              ]
            : [],
        })),
    );
    assert.ok(button.status === 'known');
    const due = button.due.reduce((n, one) => n + one.quantity, 0n);
    if (due > 0n) met += 1;
    assert.equal(
      due,
      decimalUnits(a.overBilled.quantity!),
      JSON.stringify(slips),
    );
  }
  assert.ok(met > 500);
});

test('FINDING: 6 EA were taken, then the line was changed to 10 BOX', () => {
  const box = {
    ...line({ unit: 'BOX' }),
    item: 'Kit',
    lineUnit: 'BOX',
    limit: null,
  };
  const slipLines = [slip('A', '6')];
  // The page and Take say 4: a number of no unit. Not switched here.
  assert.equal(lineStockFigures([box], slipLines)[0]!.owed, '4');
  assert.equal(
    account({ lines: [box], slipLines }).toTake.quantity,
    null,
    'EA were taken off BOX',
  );
});

test('each credit is named once, beside the item its bill is of', () => {
  let state = 9;
  const below = (n: number) => {
    state = (Math.imul(state ^ (state >>> 15), 2_246_822_519) + 11) >>> 0;
    return ((state ^ (state >>> 13)) >>> 0) % n;
  };
  const words = (
    claims: readonly (CreditedClaim & { before: boolean })[],
    offers: readonly ReturnCreditOffer[] = [],
  ) => {
    const numbers = new Map(
      claims.flatMap((c) =>
        c.credits.map((one) => [one.credit, one.credit] as const),
      ),
    );
    const of = (before: boolean) => claims.filter((c) => c.before === before);
    const told = (before: boolean) =>
      lineCredits(of(before), claims, true, numbers);
    const [now, then] = [told(false), told(true)];
    const sum = (all: typeof claims, each: (c: CreditedClaim) => number) =>
      String(all.reduce((n, c) => n + each(c), 0));
    const over = (c: CreditedClaim) =>
      Math.max(0, Number(c.quantity) - Number(c.out));
    return linePositionWords(
      {
        takeOperationId: 'take',
        noun: 'goods',
        status: 'ready',
        waiting: null,
        strays: false,
        lines: [
          {
            lineId: 'L',
            lineNumber: 1,
            item: 'Filter',
            unit: 'EA',
            ordered: '10',
            taken: sum(of(false), (c) => Number(c.claimed)),
            putBack: sum(of(false), (c) => Number(c.claimed) - Number(c.out)),
            owed: '0',
            next: '0',
            limit: null,
            billed: sum(of(false), (c) => Number(c.quantity)),
            toBill: '0',
            overBilled: sum(of(false), over),
            ...(now && { credit: now }),
            ...(then && {
              apart: {
                billed: sum(of(true), (c) => Number(c.quantity)),
                overBilled: sum(of(true), over),
                others: false,
                credit: then,
              },
            }),
          },
        ],
      },
      offers,
    )!.notes;
  };
  // Beside the credit button too: nothing is left on the bill of the pumps.
  const given = { quantity: null, amountMinor: '3500', at: '2026-01-01' };
  const pumps = {
    id: 'INV-1',
    before: true,
    claimed: '7',
    quantity: '7',
    amount_minor: '3500',
    credited: '0',
    credits: [{ credit: 'CN-1', ...given }],
    out: '5',
  };
  const button = {
    takeOperationId: 'take',
    operationId: 'credit',
    label: 'Credit returns',
    entityId: 'order',
    recordId: 'O-1',
    recordName: 'O-1',
    offered: true,
    notes: [],
  };
  assert.deepEqual(
    words([pumps], [button]).flatMap((n) =>
      n.includes('CN-1') ? [n.slice(0, n.indexOf(':'))] : [],
    ),
    ['Line 1 · the item it named before'],
  );
  let both = 0;
  for (let k = 0; k < 3000; k += 1) {
    const claims = Array.from({ length: 1 + below(3) }, (_, n) => {
      const claimed = 1 + below(8);
      const credits = Array.from({ length: below(3) }, (_, c) => ({
        credit: `CN-${String(n)}${String(c)}`,
        quantity: null,
        amountMinor: String(50 * (1 + below(6))),
        at: `2026-01-0${String(1 + below(9))}`,
      }));
      return {
        id: `bill ${String(n)}`,
        before: below(2) === 0,
        claimed: String(claimed),
        quantity: String(claimed),
        amount_minor: String(claimed * 500),
        credited: '0',
        credits,
        out: String(below(claimed + 1)),
      };
    });
    const notes = words(claims);
    if (new Set(claims.map((c) => c.before)).size === 2) both += 1;
    for (const claim of claims)
      for (const { credit } of claim.credits) {
        const at = notes.filter((n) => n.includes(`${credit} took back`));
        assert.equal(at.length, 1, `${credit}: ${notes.join('\n')}`);
        assert.equal(
          at[0]!.startsWith('Line 1 · the item it named before:'),
          claim.before,
          `a credit is named beside an item it does not bill: ${at[0]!}`,
        );
      }
  }
  assert.ok(both > 500);
});
