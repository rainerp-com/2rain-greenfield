/**
 * PAUSE-RENT-1: what time that did not work takes off, in every way of
 * billing, against amounts worked out by hand. The first day is Monday 4 May
 * 2026, 09:00; `d(2)` is two days later, 09:00. The hires are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { pauseReviewLines } from '../../apps/web/src/booking-pauses.js';
import {
  notChargedWords,
  overBilledByPauseWords,
  pausedChargeWords,
  timeLength,
} from '../../packages/customization/src/pause-words.js';
import { endedStillTooMuch } from '../../packages/postgres-provider/src/billing-credited.js';
import { refuseUnreadPauses } from '../../packages/postgres-provider/src/billing-generate.js';
import { LONG, press, pressAll } from '../helpers/bill-at-cap.js';
import { quoteUnder2025c } from '../helpers/billing-zone-data-label.js';
import {
  at,
  atOnce,
  DAY,
  HOUR,
  review,
  ZONE,
  type Use,
} from '../helpers/rate-start.js';

const start = at('2026-05-04T09:00');
const d = (days: number, hours = 0) => start + days * DAY + hours * HOUR;
const hire = (days: number, use: Partial<Use> = {}): Use => ({
  prices: { day: 30 },
  agreed: start,
  out: start,
  back: d(days),
  ...use,
});
/** Every bill, pressed until nothing more is due a day after the return. */
const bills = (use: Use) =>
  pressAll(use, use.back + DAY).bills.map((cents) => Number(cents) / 100);

for (const [name, use, expected] of [
  // Tuesday 09:00 to Thursday 09:00: 7 - 2 = 5 days, 5 x 30 = 150.
  ['whole days', hire(7, { pauses: [[d(1), d(3)]] }), [150]],
  // 6 hours: 6 days 18 hours are 7 started days, 7 x 30 = 210.
  ['part of a day', hire(7, { pauses: [[d(1), d(1, 6)]] }), [210]],
  // Twice 12 hours: 6 whole days are left, 6 x 30 = 180.
  [
    'two halves of a day',
    hire(7, {
      pauses: [
        [d(1), d(1, 12)],
        [d(4), d(4, 12)],
      ],
    }),
    [180],
  ],
  // Days 5 to 8 over the week's end: 5 x 30 = 150, then (14 - 3) x 30 = 330
  // less 150 = 180.
  [
    'over a change of week',
    hire(14, { schedule: 'days7', pauses: [[d(5), d(8)]] }),
    [150, 180],
  ],
  // 4 May to 10 June, down 30 May to 7 June. To 4 June: 31 days less 5 are 26,
  // 780. In all 37 less 8 are 29, 870, so 90 more.
  [
    'over a change of month',
    hire(37, { schedule: 'month', pauses: [[d(26), d(34)]] }),
    [780, 90],
  ],
  // 56 days, down days 26 to 30: 26 x 30 = 780, then 52 x 30 less that = 780.
  [
    'every 28 days',
    hire(56, { schedule: 'days28', pauses: [[d(26), d(30)]] }),
    [780, 780],
  ],
  // Days 1 to 3 and 2 to 5 overlap: days 1 to 5 are 4 days, 3 x 30 = 90.
  [
    'two that overlap',
    hire(7, {
      pauses: [
        [d(1), d(3)],
        [d(2), d(5)],
      ],
    }),
    [90],
  ],
  // Down all the time: nothing to bill.
  ['the whole hire', hire(7, { pauses: [[d(0), d(7)]] }), []],
  // Several prices, 100/400/1000: 9 days are 1 week and 2 days, 600; without
  // 2 of them 1 week, 400.
  [
    'cheapest of day and week',
    hire(9, { prices: LONG, pauses: [[d(3), d(5)]] }),
    [400],
  ],
] as const)
  test(`the amounts by hand: ${name}`, () => {
    assert.deepEqual(bills(use), expected);
  });

test('billed early at the 28-day price: two days down move the moment by two days', () => {
  // 2 weeks 800, day 15 is 100 more, and on day 16 four hours of 25 cost the
  // last 100: 1000, the 28-day price, from day 15 and 4 hours on. With 2 days
  // down it is from day 17 and 4 hours on.
  const plain = hire(40, { prices: LONG, schedule: 'days28Reached' });
  const down = { ...plain, pauses: [[d(3), d(5)]] as const };
  const cents = (use: Use, asOf: number) => press(use, asOf).cents;
  assert.equal(cents(plain, d(15, 4)), 100_000n);
  assert.equal(cents(down, d(15, 4)), 0n);
  assert.equal(cents(down, d(16, 20)), 0n);
  assert.equal(cents(down, d(17, 4)), 100_000n);
});

test('a pause that goes on counts to now, and is billed on when it ends', () => {
  // Out 21 days, down since day 8. Day 14: 7 x 30 = 210, then day 8 = 30.
  const open = hire(21, { schedule: 'days7', pauses: [[d(8), Infinity]] });
  const at14 = pressAll(open, d(14));
  assert.deepEqual(at14.bills, [21_000n, 3_000n]);
  // It works again on day 16: 21 - 8 = 13 days, 390 less 240 = 150.
  const ended = { ...open, pauses: [[d(8), d(16)]] as const };
  assert.deepEqual(pressAll(ended, d(22), at14.prior).bills, [15_000n]);
});

test('entered after a bill: the next bill is smaller, and at the end a credit is owed', () => {
  // Week 1 is billed at 210. Two days of it were down: 12 x 30 less 210 = 150.
  const plain = hire(14, { schedule: 'days7' });
  const week = pressAll(plain, d(7));
  assert.deepEqual(week.bills, [21_000n]);
  const down = { ...plain, pauses: [[d(2), d(4)]] as const };
  assert.deepEqual(pressAll(down, d(15), week.prior).bills, [15_000n]);
  // Over after one week: 5 x 30 less 210 = -60, which only a credit settles.
  const short = hire(7, { schedule: 'days7', pauses: [[d(2), d(4)]] });
  const last = review(short, d(8), week.prior);
  assert.ok(last.status === 'due');
  assert.equal(last.quote.lines[0]!.differenceCents, '-6000');
});

const iso = (value: number) => new Date(value).toISOString();
const pause = (from: number, to: number | null, more = {}) => ({
  start: iso(from),
  end: to === null ? null : iso(to),
  recordedAt: iso(to ?? from),
  reason: 'serviceInterrupted' as const,
  ...more,
});
const line = (over = {}) => ({
  spans: [[d(0), d(7)]] as const,
  earlier: [],
  corrects: false,
  samePrice: false,
  ...over,
});

test('the words name the time inside the line, and nothing else', () => {
  const said = (
    pauses: readonly ReturnType<typeof pause>[],
    of = line(),
    takenBack: readonly ReturnType<typeof pause>[] = [],
  ) => pausedChargeWords({ pauses, takenBack }, of, ZONE);
  assert.equal(
    said([pause(d(1), d(3))]),
    '2 days not charged: unit down (5 May, 09:00 to 7 May, 09:00).',
  );
  assert.equal(said([pause(d(8), d(9))]), '');
  assert.equal(
    said([pause(d(5), d(9))]),
    '2 days not charged: unit down (9 May, 09:00 to 11 May, 09:00).',
  );
  assert.equal(
    said([pause(d(5), null)]),
    '2 days not charged: unit down (since 9 May, 09:00).',
  );
  assert.equal(
    said([pause(d(1), d(1, 6))], line({ samePrice: true })),
    '6 hours not charged: unit down (5 May, 09:00 to 5 May, 15:00). The price of the time stays the same.',
  );
  assert.equal(
    said([pause(d(1), d(2)), pause(d(3), d(4)), pause(d(5), d(6))]),
    '3 days not charged: unit down (5 May, 09:00 to 6 May, 09:00; 7 May, 09:00 to 8 May, 09:00; 1 more).',
  );
});

test('a line says what it settles of an earlier bill, and only then', () => {
  const second = {
    spans: [[d(7), d(14)]] as const,
    earlier: [{ spans: [[d(0), d(7)]] as const, suppliedAt: iso(d(7, 1)) }],
    samePrice: false,
  };
  const late = pause(d(2), d(4), { recordedAt: iso(d(8)) });
  const said = (corrects: boolean, p = late) =>
    pausedChargeWords(
      { pauses: [p], takenBack: [] },
      { ...second, corrects },
      ZONE,
    );
  assert.equal(
    said(true),
    '2 days not charged: unit down (6 May, 09:00 to 8 May, 09:00). This was entered or changed after an earlier bill, and is settled here.',
  );
  // The bill before knew it, or took nothing for it: it is not named again.
  assert.equal(said(true, pause(d(2), d(4))), '');
  assert.equal(said(false), '');
  assert.equal(
    pausedChargeWords(
      { pauses: [], takenBack: [late] },
      { ...second, corrects: true },
      ZONE,
    ),
    '2 days charged after all: no longer marked as down (6 May, 09:00 to 8 May, 09:00).',
  );
});

test('a pause inside a bill that was made early is said by the next one, once', () => {
  // Billed on day 17 to day 28; stopped on day 18, on again from day 20.
  const stop = pause(d(18), d(20), { reason: 'operatorRequested' as const });
  const bill = (from: number, to: number, suppliedAt: number) => ({
    spans: [[d(from), d(to)]] as const,
    suppliedAt: iso(d(suppliedAt)),
  });
  const said = (
    from: number,
    to: number,
    ...earlier: ReturnType<typeof bill>[]
  ) =>
    pausedChargeWords(
      { pauses: [stop], takenBack: [] },
      line({ spans: [[d(from), d(to)]], earlier }),
      ZONE,
    );
  const early = bill(0, 28, 17);
  assert.equal(
    said(30, 40, early),
    '2 days not charged: charge stopped (22 May, 09:00 to 24 May, 09:00).',
  );
  assert.equal(said(40, 47, early, bill(30, 40, 40)), '');
  // A bill made after it said it itself.
  assert.equal(said(30, 40, bill(0, 28, 28)), '');
});

test('a day is a day of the wall clock, also when the clocks change', () => {
  // 1 November 2026, 02:00: the night has one hour more.
  const [from, to] = [at('2026-10-31T09:00'), at('2026-11-01T09:00')];
  assert.equal(to - from, 25 * HOUR);
  assert.equal(timeLength([[from, to]], ZONE), '1 day');
  assert.equal(notChargedWords([], ZONE), '');
});

test('hours a meter counts: a pause without a reading at both its ends is refused, never left off the bill', () => {
  // 7 days, 100 h to 180 h, down days 2 to 4: without readings at day 2 and at
  // day 4 the calculation has no hours for the period at all.
  const pending = [{ start: iso(d(0)), end: iso(d(7)) }];
  const refused = (
    readings: readonly number[],
    pauses: readonly (readonly [number, number | null])[] = [[d(2), d(4)]],
    of = pending,
  ) => {
    try {
      refuseUnreadPauses(
        { components: [{ kind: 'meter', streamId: 'hours' }] } as never,
        {
          zone: ZONE,
          pauses: pauses.map(([from, to]) => pause(from, to)),
          meterReadings: readings.map((at) => ({
            streamId: 'hours',
            at: iso(at),
          })),
        } as never,
        of,
      );
      return null;
    } catch (error) {
      return (error as { sentence?: string }).sentence ?? String(error);
    }
  };
  assert.match(
    refused([d(0), d(7)]) ?? '',
    /a reading is needed at 6 May, 09:00 and 8 May, 09:00\. Enter them on this record/u,
  );
  // Only the one that is missing is asked for.
  assert.match(
    refused([d(0), d(2), d(7)]) ?? '',
    /needed at 8 May, 09:00\. Enter it on this record/u,
  );
  assert.equal(refused([d(0), d(2), d(4), d(7)]), null);
  // One that goes on needs the reading at its start; one of another period,
  // or a period whose hours are known, asks for nothing.
  assert.match(
    refused([d(0)], [[d(2), null]]) ?? '',
    /needed at 6 May, 09:00\. Enter it on this record/u,
  );
  assert.equal(refused([d(0), d(7)], [[d(8), d(9)]]), null);
  assert.equal(refused([d(0), d(7)], [[d(2), d(4)]], []), null);
});

test('too much for use in a period that is over is a credit, also while the hire goes on', () => {
  const said = (over: Parameters<typeof overBilledByPauseWords>[0]) =>
    overBilledByPauseWords(over);
  const both = { cents: '8000', goesOn: true, ended: '5000' };
  assert.equal(
    said(both),
    'Billed 30.00 more than the time costs so far, because some of it is not charged. The next bills are smaller by it: do not credit it. Billed 50.00 more for use in a period that is over, because some of its time is not charged. No later bill can take it off, so credit it.',
  );
  // Credited in part, in full, and with nothing of the running time left.
  assert.match(
    said(endedStillTooMuch(both, 2_000n)!),
    /Billed 30\.00 more for/u,
  );
  assert.doesNotMatch(said(endedStillTooMuch(both, 5_000n)!), /over, because/u);
  const hours = { ...both, cents: '5000' };
  assert.doesNotMatch(said(hours), /do not credit/u);
  assert.equal(endedStillTooMuch(hours, 5_000n), null);
  // A credit for the running time takes nothing off here: the bills do.
  const time = { cents: '3000', goesOn: true };
  assert.equal(endedStillTooMuch(time, 9_000n)!.cents, '3000');
});

test('a planned stop that is taken back says what stays uncharged if it begins first', () => {
  const of = (now: number) => ({
    slotId: 's',
    bookingId: 'b',
    revision: 1,
    state: 'inUse' as const,
    now: iso(now),
    times: [
      {
        id: 'p',
        revision: 1,
        start: iso(d(5)),
        end: null,
        reason: 'operatorRequested',
      },
    ],
  });
  const lines = (now: number) =>
    pauseReviewLines('goOn', of(now), { from: null, until: null }, ZONE);
  assert.deepEqual(lines(d(5) - 60_000), [
    'The stop planned for 2026-05-09 09:00 is taken back: the charge goes on. If this is confirmed later than that, the time from then until the confirmation is not charged.',
  ]);
  assert.match(lines(d(6)).join(), /1 day not charged\. Time from then on/u);
});

test('a quote made before this packet has the same digests, with and without a pause', () => {
  // Read from the code before the packet: who entered a time, when and why
  // are words beside the figures and never part of them. The result digest
  // holds the machine's zone data version, so it is read under one label.
  for (const [use, input, result] of [
    [
      hire(7),
      '1a126ff900aaf7ea7d7882e8d61aa58951a522aa3fb76ce77b78ce8765c9ff9a',
      '35e06c1047035cc3802487d9931482f4856c58da5925e7bb9c2a533724828faf',
    ],
    [
      hire(9, { prices: { day: 100, week: 400 }, pauses: [[d(3), d(5)]] }),
      'c21003137c91575c6dc2e4f9e15fee55ea390a2aec43e68453b018c54312c94f',
      'f5f3015ec97f0aa14c83261ad69bc232cf15f2085060b062cddf1d549a5aff79',
    ],
  ] as const) {
    const quote = quoteUnder2025c(atOnce(use));
    assert.deepEqual([quote.inputDigest, quote.resultDigest], [input, result]);
  }
});
