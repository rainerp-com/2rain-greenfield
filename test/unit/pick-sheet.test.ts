/**
 * PICK-LIST-1, without a database: how what is there is shared over the lines
 * of one shelf, and which lot each line is sent to.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  sharePicks,
  type PickNeed,
} from '../../packages/canonical-model/src/pick-sheet.js';
import {
  decimalUnits,
  unitsDecimal,
} from '../../packages/canonical-model/src/line-stock.js';

const n = decimalUnits;
const need = (
  lineId: string,
  take: string,
  more: Partial<PickNeed> = {},
): PickNeed => ({
  lineId,
  take: n(take),
  held: 0n,
  chosen: [],
  ...more,
});
const said = (
  needs: readonly PickNeed[],
  free: string,
  lots: readonly (readonly [string, string])[] = [],
) => {
  const shared = sharePicks(needs, {
    free: n(free),
    lots: lots.map(([number, left]) => ({
      number,
      left: n(left),
      expires: null,
    })),
  });
  return {
    needed: unitsDecimal(shared.needed),
    there: unitsDecimal(shared.there),
    short: unitsDecimal(shared.short),
    lines: shared.lines.map(({ gets, lots: named }) => [
      unitsDecimal(gets),
      ...named.map(
        ({ number, quantity, chosen }) =>
          `${unitsDecimal(quantity)} ${number}${chosen ? '!' : ''}`,
      ),
    ]),
  };
};

test('PICK-LIST-1: 7 filters needed, 5 there, 2 short: 101 takes 4, 102 takes 1 of 3', () => {
  assert.deepEqual(said([need('101', '4'), need('102', '3')], '5'), {
    needed: '7',
    there: '5',
    short: '2',
    lines: [['4'], ['1']],
  });
});

test('PICK-LIST-1: what is held for a line is its own, also for the younger one', () => {
  // 2 free and 3 held for the second: the first gets 2 of its 4.
  assert.deepEqual(
    said([need('101', '4'), need('102', '3', { held: n('3') })], '2'),
    { needed: '7', there: '5', short: '2', lines: [['2'], ['3']] },
  );
  // Held for more than it takes now: the rest is not there for anybody.
  assert.equal(said([need('101', '1', { held: n('6') })], '0').there, '1');
});

test('PICK-LIST-1: more there than needed is said, less than nothing is none', () => {
  assert.deepEqual(said([need('1', '2')], '20'), {
    needed: '2',
    there: '20',
    short: '0',
    lines: [['2']],
  });
  assert.deepEqual(said([need('1', '2')], '-3'), {
    needed: '2',
    there: '0',
    short: '2',
    lines: [['0']],
  });
});

test('PICK-LIST-1: a lot chosen by hand is served before the older line', () => {
  // The rest of the first could only come from the lot the second one named.
  assert.deepEqual(
    said(
      [
        need('1', '4'),
        need('2', '3', { chosen: [{ number: 'B', quantity: n('3') }] }),
      ],
      '5',
      [
        ['A', '2'],
        ['B', '3'],
      ],
    ),
    {
      needed: '7',
      there: '5',
      short: '2',
      lines: [
        ['2', '2 A'],
        ['3', '3 B!'],
      ],
    },
  );
});

for (const why of ['expired', 'gone'] as const)
  test(`PICK-LIST-1: a chosen lot that is ${why} is served to nobody, and nobody first`, () => {
    // OLD 3 is named on the younger one's slip; NEW 4 is all that is there.
    const shared = sharePicks(
      [
        need('1', '4'),
        need('2', '3', { chosen: [{ number: 'OLD', quantity: n('3') }] }),
      ],
      {
        free: n('4'),
        lots: [{ number: 'NEW', left: n('4'), expires: null }],
        ...(why === 'expired' && {
          unusable: new Map([['OLD', 'expired' as const]]),
        }),
      },
    );
    assert.deepEqual(
      shared.lines.map(({ gets, lots }) => [
        unitsDecimal(gets),
        ...lots.map(
          (lot) =>
            `${unitsDecimal(lot.quantity)} ${lot.number} ${lot.not ?? 'here'}`,
        ),
      ]),
      [
        ['4', '4 NEW here'],
        ['0', `3 OLD ${why}`],
      ],
    );
    assert.equal(unitsDecimal(shared.short), '3');
  });

test('PICK-LIST-1: a lot chosen on a slip stands, and nobody else is sent to it', () => {
  assert.deepEqual(
    said(
      [
        need('1', '4'),
        need('2', '3', { chosen: [{ number: 'X', quantity: n('3') }] }),
      ],
      '9',
      [
        ['X', '5'],
        ['Y', '4'],
      ],
    ).lines,
    [
      ['4', '2 X', '2 Y'],
      ['3', '3 X!'],
    ],
  );
});
