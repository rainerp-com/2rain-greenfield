/**
 * HIRE-CORRECT-1: what stock is told so that it says of a unit what its booking
 * says of its use, however often a hand-over or return was corrected; and what
 * a person is told to do about the bill, to the cent.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { correctionPriceWords } from '../../apps/web/src/booking-correction-review.js';
import {
  stretchesToCorrect,
  type StockStep,
  type UnitUse,
} from '../../packages/postgres-provider/src/unit-stock-timeline.js';

const at = (hour: number) =>
  new Date(Date.UTC(2026, 11, 1) + hour * 3_600_000).toISOString();
const before = (instant: string) =>
  new Date(Date.parse(instant) - 1).toISOString();
type Told = StockStep & { nth: number };

/** Stock counts by the moment, then in the order written. */
function tell(told: Told[], uses: readonly UnitUse[]): Told[] {
  const all = [...told];
  for (const { phase, from, until } of stretchesToCorrect(told, uses)) {
    all.push({ out: phase === 'out', at: from, nth: all.length });
    if (until) all.push({ out: phase === 'back', at: until, nth: all.length });
  }
  return all.sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.nth - b.nth,
  );
}
/** Never twice away or twice at home, and as the uses say, bar a millisecond. */
function agrees(told: readonly Told[], uses: readonly UnitUse[]) {
  let away = false;
  for (const [i, one] of told.entries()) {
    assert.notEqual(
      one.out,
      away,
      `it is ${away ? 'away' : 'at home'} already`,
    );
    away = one.out;
    const [from, until] = [
      Date.parse(one.at),
      Date.parse(told[i + 1]?.at ?? at(9999)),
    ];
    if (until - from <= 1) continue;
    const middle = (from + until) / 2;
    assert.equal(
      uses.some(
        (use) =>
          Date.parse(use.start) <= middle &&
          (use.end === null || Date.parse(use.end) > middle),
      ),
      away,
      `${one.at} to ${told[i + 1]?.at ?? 'now'}`,
    );
  }
}

test('the first hand-over and return tell what they always told', () => {
  assert.deepEqual(stretchesToCorrect([], [{ start: at(9), end: null }]), [
    { phase: 'out', from: at(9), until: null },
  ]);
  assert.deepEqual(
    stretchesToCorrect(
      [{ out: true, at: at(9) }],
      [{ start: at(9), end: at(17) }],
    ),
    [{ phase: 'back', from: at(17), until: null }],
  );
});

test('another time is the stretch between the two moments, and what never was goes back where it began', () => {
  const out = [{ out: true, at: at(9) }];
  const over = [...out, { out: false, at: at(17) }];
  const cases = [
    [out, [{ start: at(7), end: null }], ['out', at(7), before(at(9))]],
    [out, [{ start: at(11), end: null }], ['back', at(9), at(11)]],
    [over, [{ start: at(9), end: at(15) }], ['back', at(15), before(at(17))]],
    [over, [{ start: at(9), end: at(18) }], ['out', at(17), at(18)]],
    [out, [], ['back', at(9), null]],
    [over, [{ start: at(9), end: null }], ['out', at(17), null]],
  ] as const;
  for (const [steps, uses, [phase, from, until]] of cases)
    assert.deepEqual(stretchesToCorrect(steps, uses), [{ phase, from, until }]);
});

test('a hand-over that is taken back after its time was moved earlier leaves nothing out', () => {
  const steps = [
    { out: true, at: at(8) },
    { out: false, at: before(at(9)) },
    { out: true, at: at(9) },
  ];
  assert.deepEqual(stretchesToCorrect(steps, []), [
    { phase: 'back', from: at(8), until: before(before(at(9))) },
    { phase: 'back', from: at(9), until: null },
  ]);
});

test('any order of hand-overs, returns, other times and take-backs ends with stock and use saying the same', () => {
  let seed = 20261223;
  const pick = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  for (let run = 0; run < 400; run += 1) {
    let told: Told[] = [];
    let use = null as UnitUse | null;
    for (let press = 0; press < 14; press += 1) {
      const hour = pick(48);
      if (!use) use = { start: at(hour), end: null };
      else if (pick(4) === 0)
        use = use.end === null ? null : { ...use, end: null };
      else if (use.end === null)
        use =
          pick(2) && Date.parse(at(hour + 1)) > Date.parse(use.start)
            ? { ...use, end: at(hour + 1) }
            : { ...use, start: at(hour) };
      else if (pick(2) && Date.parse(at(hour)) < Date.parse(use.end))
        use = { ...use, start: at(hour) };
      else if (Date.parse(at(hour + 1)) > Date.parse(use.start))
        use = { ...use, end: at(hour + 1) };
      const uses: UnitUse[] = use ? [use] : [];
      told = tell(told, uses);
      agrees(told, uses);
      assert.deepEqual(
        stretchesToCorrect(told, uses),
        [],
        'said once, there is nothing more to tell',
      );
    }
  }
});

test('the bill, to the cent: what is too much is credited, what was credited and is owed again is billed by hand', () => {
  const say = (
    now: string,
    then: string,
    issued: string,
    credited = '0.00',
    [asked, byHand] = [credited, '0.00'],
  ) =>
    correctionPriceWords(
      {
        status: 'price',
        currency: 'CAD',
        amounts: [now, then],
        byUse: true,
        billed: { issued, credited, asked: asked!, byHand: byHand! },
      },
      null,
    ).join(' ');
  // 7 days issued, 5 days now: 60.00 too much; 20.00 of it credited before.
  assert.match(
    say('210.00', '150.00', '210.00'),
    /That is CAD 60\.00 too much: give a credit for CAD 60\.00\./u,
  );
  assert.match(
    say('210.00', '150.00', '210.00', '20.00'),
    /That is CAD 40\.00 too much: give a credit for CAD 40\.00\./u,
  );
  // It never was, all of it credited; then 5 days of a real hire.
  assert.match(
    say('210.00', '0.00', '210.00', '210.00'),
    /Nothing more is owed/u,
  );
  assert.match(
    say('0.00', '150.00', '210.00', '210.00'),
    /bill CAD 150\.00 by hand\.$/u,
  );
  // 10 days after 7 were issued and credited: 90.00 comes by itself.
  assert.match(
    say('210.00', '300.00', '210.00', '210.00'),
    /bill CAD 210\.00 by hand\. The next charge bills the other CAD 90\.00\./u,
  );
  assert.match(
    say('210.00', '300.00', '210.00'),
    /The next charge bills the difference\./u,
  );
  assert.doesNotMatch(say('210.00', '300.00', '0.00'), /invoiced/u);
  // 50.00 given for another reason is never asked back, alone or beside 60.00
  // that a correction asked for; what was billed by hand is not billed again.
  assert.match(
    say('210.00', '210.00', '210.00', '50.00', ['0.00', '0.00']),
    /Nothing more is owed/u,
  );
  assert.match(
    say('150.00', '210.00', '210.00', '110.00', ['60.00', '0.00']),
    /bill CAD 60\.00 by hand\.$/u,
  );
  assert.match(
    say('0.00', '150.00', '210.00', '210.00', ['210.00', '150.00']),
    /Nothing more is owed/u,
  );
});
