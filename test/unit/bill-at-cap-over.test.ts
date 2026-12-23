/**
 * BILL-AT-CAP-1, review round 2, pure: a hire billed above what its time
 * costs after a correction is always said, with the amount; a short hire that
 * comes back before its agreed end is reviewed without an error; and a period
 * whose draft was withdrawn is offered again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { billing, overOf } from '../helpers/bill-at-cap-coverage.js';
import { LONG, whole } from '../helpers/bill-at-cap.js';
import { at, DAY, HOUR, type Use } from '../helpers/rate-start.js';

const agreed = at('2026-05-04T10:00');
const MINUTE = 60_000;
const hire = (more: Partial<Use> = {}): Use => ({
  prices: LONG,
  agreed,
  out: agreed,
  back: Infinity,
  schedule: 'days28Reached',
  ...more,
});
const day = (n: number) => agreed + n * DAY;

test('a standstill recorded after three bills: 1,000.00 too much is said every day, then the hire catches up', () => {
  const on = billing(agreed);
  for (const n of [16, 44, 72]) on.press(hire(), day(n));
  on.issueAll();
  assert.equal(on.live(), 300000);
  on.corrected();
  const still = hire({ pauses: [[day(45), Infinity]] });
  for (const n of [76, 84, 111, 112, 160]) {
    const { bills, over } = on.press(still, day(n));
    assert.deepEqual(bills, []);
    assert.equal(
      over,
      100000,
      `day ${String(n)}: billed too much, and nobody is told`,
    );
  }
  // It goes on after day 160: only the difference is billed, and only then.
  on.corrected();
  const again = hire({ pauses: [[day(45), day(160)]] });
  assert.equal(on.press(again, day(161)).over, 100000);
  const caught = on.press(again, day(160 + 27) + HOUR);
  assert.equal(caught.over, 0);
  assert.deepEqual(caught.bills, []);
  assert.deepEqual(on.press(again, day(160 + 55)).bills, [100000]);
  assert.equal(on.live(), whole({ ...again, back: day(160 + 55) }));
});

test('within the 2 days a correction may reach back: 100.00 too much is said for as long as it lasts', () => {
  const on = billing(agreed);
  on.press(hire(), day(16));
  on.press(hire(), day(43) + 6 * HOUR);
  on.issueAll();
  on.corrected();
  const still = hire({ pauses: [[day(42.5), Infinity]] });
  for (const n of [44.5, 45, 56, 57, 80, 120])
    assert.equal(
      on.press(still, day(n)).over,
      10000,
      `day ${String(n)}: billed too much, and nobody is told`,
    );
});

test('back before the agreed end: too much is said until the end and after it', () => {
  for (const [until, back, cents] of [
    [90, 42, 20000],
    [120, 42, 20000],
  ] as const) {
    const on = billing(agreed);
    on.press(hire(), day(16));
    on.press(hire(), day(44));
    on.issueAll();
    on.corrected();
    const use = hire({
      back: day(back),
      until: { at: day(until), charged: false },
    });
    for (const n of [44.5, 60, 84, 89, until, until + 40]) {
      const { over, set } = on.press(use, day(n));
      assert.equal(over, cents, `day ${String(n)} of ${String(until)}`);
      assert.equal(set.status, 'nothingDue', 'other charges are refused');
    }
  }
});

test('a hand-over taken back after its bill: all of the bill is too much', () => {
  const on = billing(agreed);
  on.press(hire(), day(16));
  on.issueAll();
  on.corrected();
  // In use from day 16 only, and paused since: nothing is charged so far.
  const use = hire({ out: day(16), pauses: [[day(16), Infinity]] });
  assert.equal(overOf(on.ask(use, day(17))), 100000n);
});

test('billed early, back before the agreed end: nothing is due, and nothing goes wrong', () => {
  for (const charged of [true, false]) {
    const on = billing(agreed);
    const use = hire({
      out: agreed + 10 * MINUTE,
      until: { at: day(21), charged },
    });
    assert.deepEqual(on.press(use, day(15.4)).bills, [100000]);
    on.issueAll();
    on.corrected();
    const back = { ...use, back: day(18.4) };
    for (const n of [18.5, 20, 21, 22, 40]) {
      const { bills, over } = on.press(back, day(n));
      assert.deepEqual(bills, []);
      assert.equal(over, 0);
    }
  }
});

test('a draft withdrawn after a correction gives its period back at the next press', () => {
  const on = billing(agreed);
  assert.deepEqual(on.press(hire({ out: day(1) }), day(29.5)).bills, [100000]);
  // The hand-over was 20 hours after the agreed start, not a day.
  on.corrected();
  const use = hire({ out: agreed + 20 * HOUR });
  const { bills } = on.press(use, day(30));
  assert.deepEqual(
    bills,
    [100000],
    'an ended period whose draft was withdrawn waits for the next one',
  );
  assert.deepEqual(
    on.lines().map((l) => [l.periodStart, l.periodEnd].map(Date.parse)),
    [[agreed, day(28)]],
  );
  assert.deepEqual(on.press(use, day(31)).bills, []);
  assert.deepEqual(on.press(use, day(44.5)).bills, [100000]);

  // The same when the first invoice was issued and is voided.
  const other = billing(agreed);
  other.press(hire({ out: day(1) }), day(29.5));
  other.issueAll();
  other.corrected();
  other.press(use, day(30));
  other.voidLast();
  assert.deepEqual(other.press(use, day(30)).bills, [100000]);

  // Within two days back: a pause taken off again.
  const paused = billing(agreed);
  const short = hire({ pauses: [[day(27), day(27.5)]] });
  paused.press(short, day(28.3));
  paused.corrected();
  paused.press(hire(), day(28.4));
  assert.equal(paused.live(), 100000);
});
