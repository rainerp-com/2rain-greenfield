/**
 * HIRE-CORRECT-1, review round 2: what is owed after a correction is one sum
 * that does not know the order. Hundreds of short orders are played over plain
 * documents, and the amount a person reads is compared with a sum written here
 * on its own; whoever then does what is said ends exactly even.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  balanceWords,
  creditWords,
} from '../../packages/canonical-model/src/charge-balance.js';
import { ofEarlierBooking } from '../../packages/canonical-model/src/billing-charge-set.js';
import {
  addedUp,
  chargeBalance,
  handMark,
} from '../../packages/postgres-provider/src/billing-corrected.js';

/** 30.00 for each day. */
const DAY = 3000;
const PLAN = 'Day rate';
interface World {
  /** Days it costs as it is recorded, or agreed, now; 0 when it never was. */
  days: number;
  /** The booking that stands, those taken back before it, and the change of the
   * record from which on its use is its own. */
  booking: number;
  since: number | undefined;
  /** Every change of the record counts on. */
  cursor: number;
  readonly lines: {
    line: string;
    number: string;
    cents: number;
    /** A charge says when it was worked out, a line by hand carries a text. */
    by: { charge: number } | { text: string };
  }[];
  readonly credits: { number: string; lineId: string; cents: number }[];
  /** Credits used on an invoice that name no line. */
  readonly loose: { number: string; on: string; cents: number }[];
}
const began = (): World => ({
  days: 7,
  booking: 1,
  since: undefined,
  cursor: 2,
  lines: [{ line: 'l1', number: 'INV-1', cents: 7 * DAY, by: { charge: 1 } }],
  credits: [],
  loose: [],
});
const total = (rows: readonly { readonly cents: number }[]) =>
  rows.reduce((sum, row) => sum + row.cents, 0);
const amount = (cents: number) => (cents / 100).toFixed(2);
const mark = (booking: number) => handMark(`booking-${String(booking)}`, PLAN);

/** The lines of the booking that stands, or of those before it, found as the
 * page finds them: by the change of the record and by the mark. */
const linesOf = (w: World, earlier: boolean) =>
  w.lines.filter((l) =>
    'charge' in l.by
      ? ofEarlierBooking(
          {
            issued: true,
            released: false,
            fence: { cursor: String(l.by.charge) } as never,
          },
          w.since === undefined ? undefined : String(w.since),
        ) === earlier
      : l.by.text.includes(mark(w.booking)) !== earlier,
  );
const documents = (w: World, earlier: boolean) => {
  const lines = linesOf(w, earlier);
  const has = new Set(lines.map((l) => l.line));
  const on = new Set(lines.map((l) => l.number));
  return {
    lines,
    credits: w.credits.filter((c) => has.has(c.lineId)),
    loose: w.loose.filter((c) => on.has(c.on)),
  };
};
const standingIn = (w: World, earlier: boolean) => {
  const { lines, credits, loose } = documents(w, earlier);
  return {
    ...addedUp(
      lines.map((l) => ({ ...l, cents: String(l.cents) })),
      credits.map((c) => ({ ...c, cents: BigInt(c.cents) })),
      new Set(lines.filter((l) => 'charge' in l.by).map((l) => l.line)),
    ),
    loose: loose.map((c) => ({ ...c, cents: String(c.cents) })),
  };
};

/** The page's words, by the code the page uses. */
const read = async (w: World) => {
  const balance = await chargeBalance(
    {
      currency: 'CAD',
      mark: mark(w.booking),
      goesOn: false,
      exchanged: false,
    },
    standingIn(w, false),
    linesOf(w, false)
      .filter((l) => 'charge' in l.by)
      .map((l) => ({ componentId: 'time', cents: String(l.cents) })),
    () =>
      Promise.resolve({
        cents: String(w.days * DAY),
        parts: { time: String(w.days * DAY) },
      }),
  );
  return { ...asked(balanceWords(balance).words), ...balanceWords(balance) };
};
/** What a person is asked, out of the words. */
const asked = (words: string) => {
  const one = (pattern: RegExp) => pattern.exec(words)?.[1] ?? null;
  return {
    next: one(/next charge bills (?:the other )?CAD (\d+\.\d\d)/u),
    byHand: one(/bill CAD (\d+\.\d\d) by hand/u),
    credit: one(/give a credit for (?:the rest, )?CAD (\d+\.\d\d)/u),
    none: /nothing is left to credit/u.test(words),
  };
};
/** What is asked to be credited: all of it, or, beside a credit that names no
 * line, only the rest of it. */
const toCredit = (cents: number, loose: number) => ({
  credit: cents - loose > 0 ? amount(cents - loose) : null,
  none: loose > 0 && cents - loose <= 0,
});
/** The sum written on its own: the cost, less all that stands. A charge bills
 * the cost above its own lines; the rest is a person's. */
const plain = (w: World) => {
  const { lines, credits, loose } = documents(w, false);
  const cost = w.days * DAY;
  const charged = total(lines.filter((l) => 'charge' in l.by));
  const stands = total(lines) - total(credits);
  const next = cost > charged ? cost - charged : 0;
  return { next, person: cost - stands - next, loose: total(loose) };
};
const compare = async (w: World, how: string) => {
  const page = await read(w);
  const { next, person, loose } = plain(w);
  const at = `${how}\n${page.words}`;
  const { lines, credits, loose: unnamed } = documents(w, false);
  assert.equal(
    page.next,
    next > 0 && lines.length ? amount(next) : page.next,
    at,
  );
  assert.equal(page.byHand, person > 0 ? amount(person) : null, at);
  assert.deepEqual(
    { credit: page.credit, none: page.none },
    person < 0 ? toCredit(-person, loose) : { credit: null, none: false },
    at,
  );
  assert.equal(
    /Nothing more is owed/u.test(page.words),
    person === 0 && next === 0,
    at,
  );
  // Every document that is counted, and every one that is not, is named.
  for (const { number } of [...lines, ...credits, ...unnamed])
    assert.ok(page.words.includes(number), `${number} is not named: ${at}`);
  // What stands for a booking that was taken back is asked until it is credited.
  const before = documents(w, true);
  const left = total(before.lines) - total(before.credits);
  assert.ok(left >= 0, at);
  if (left > 0) {
    const words = creditWords(BigInt(left), standingIn(w, true), 'CAD');
    const { credit, none } = asked(words);
    assert.deepEqual(
      { credit, none },
      toCredit(left, total(before.loose)),
      `${how}\n${words}`,
    );
    for (const { number } of before.loose)
      assert.ok(words.includes(number), `${number} is not named: ${words}`);
  }
  return { ...page, person };
};
const left = (w: World, line: string) =>
  w.lines.find((l) => l.line === line)!.cents -
  total(w.credits.filter((c) => c.lineId === line));
const bill = (w: World, cents: number, by: 'hand' | 'charge') => {
  const n = String(w.lines.length + 1);
  w.lines.push({
    line: 'l' + n,
    number: 'INV-' + n,
    cents,
    by:
      by === 'charge'
        ? { charge: w.cursor }
        : { text: `Rent ${mark(w.booking)}` },
  });
};
/** A credit on one line, or over several, never above what stands of each. */
const credit = (w: World, cents: number, first?: string, earlier = false) => {
  const number = `CR-${String(new Set(w.credits.map((c) => c.number)).size + 1)}`;
  let rest = cents;
  const order = [...linesOf(w, earlier)].sort(
    (a, b) => Number(b.line === first) - Number(a.line === first),
  );
  for (const { line } of order) {
    const taken = Math.min(rest, left(w, line));
    if (taken > 0) w.credits.push({ number, lineId: line, cents: taken });
    rest -= Math.max(taken, 0);
  }
};

test('credited first and taken back after it: the next hand-over’s 150.00 is owed, as in the other order', async () => {
  const w = began();
  credit(w, 7 * DAY);
  w.days = 0;
  assert.match((await read(w)).words, /Nothing more is owed/u);
  w.days = 5;
  assert.equal((await read(w)).byHand, '150.00');
});

test('credited, billed by hand, and credited again on the first invoice: 60.00 is owed the second time too', async () => {
  const w = began();
  for (const time of ['first', 'second']) {
    w.days = 5;
    assert.equal((await read(w)).credit, '60.00', time);
    credit(w, 6000, 'l1');
    w.days = 7;
    assert.equal((await read(w)).byHand, '60.00', time);
    if (time === 'first') bill(w, 6000, 'hand');
  }
});

test('a credit that names no line is named beside what is too much, and the whole is never asked again beside it', async () => {
  const w = began();
  w.loose.push({ number: 'GW-1', on: 'INV-1', cents: 7 * DAY });
  w.days = 0;
  const { words, credit: whole, none } = await read(w);
  assert.match(
    words,
    /GW-1 CAD 210\.00 was used on INV-1 already and names no line\. If that was for this, nothing is left to credit; if it was for something else, that much is to be credited too\./u,
  );
  assert.deepEqual([whole, none], [null, true]);
  w.loose[0]!.cents = 5000;
  assert.match(
    (await read(w)).words,
    /give a credit for the rest, CAD 160\.00, on INV-1/u,
  );
});

test('any order of corrections, dates, credits, bills by hand, charges and a second booking says the plain sum, and done as said it ends even', async () => {
  let seed = 20261224;
  const pick = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const met = new Map<string, number>();
  const count = (what: string) => met.set(what, (met.get(what) ?? 0) + 1);
  for (let run = 0; run < 600; run += 1) {
    const w = began();
    const played: string[] = [];
    const does: readonly (readonly [string, () => boolean])[] = [
      // Longer and shorter: the time of a hand-over or return, or the dates.
      ['longer', () => !!w.days && !!(w.days += 1 + pick(4))],
      ['shorter', () => w.days > 1 && !!(w.days -= 1 + pick(w.days - 1))],
      [
        'never',
        () => {
          w.days = 0;
          return true;
        },
      ],
      ['out again', () => !w.days && !!(w.days = 1 + pick(10))],
      [
        'credit',
        () => {
          const own = linesOf(w, false);
          const stands = own.reduce((sum, l) => sum + left(w, l.line), 0);
          if (stands <= 0) return false;
          credit(w, 1 + pick(stands), own[pick(own.length)]!.line);
          return true;
        },
      ],
      [
        'credit without a line',
        () => {
          const on = w.lines[pick(w.lines.length)]!;
          w.loose.push({
            number: `GW-${String(w.loose.length + 1)}`,
            on: on.number,
            cents: 1 + pick(on.cents),
          });
          return true;
        },
      ],
      [
        'by hand',
        () => {
          bill(w, (1 + pick(5)) * 1000, 'hand');
          return true;
        },
      ],
      [
        'charge',
        () => {
          const { next } = plain(w);
          if (next) bill(w, next, 'charge');
          return next > 0;
        },
      ],
      [
        'booked again',
        () => {
          if (w.days || w.booking > 2) return false;
          w.booking += 1;
          w.since = w.cursor;
          w.days = 1 + pick(10);
          return true;
        },
      ],
    ];
    for (let step = 0; step < 6; step += 1) {
      const [name, play] = does[pick(does.length)]!;
      if (play()) {
        played.push(`${name} ${String(w.days)}`);
        count(name);
      }
      w.cursor += 1;
      count((await compare(w, played.join(', '))).kind);
    }
    // What is said is done: the charge first, then the person.
    const { next } = plain(w);
    if (next) bill(w, next, 'charge');
    const { person } = await compare(w, played.join(', '));
    if (person > 0) bill(w, person, 'hand');
    if (person < 0) credit(w, -person);
    const before = documents(w, true);
    credit(w, total(before.lines) - total(before.credits), undefined, true);
    const end = await compare(w, `${played.join(', ')}, done`);
    assert.equal(end.kind, 'even');
    assert.equal(total(w.lines) - total(w.credits), w.days * DAY);
  }
  for (const [what, times] of met)
    assert.ok(times > 40, `${what} was hardly met: ${String(times)}`);
  assert.equal(met.size, 12, [...met.keys()].join());
});

test('what cannot be known is said, with every number, and never that nothing is owed', async () => {
  const standing = {
    issued: '21000',
    byHand: '0',
    credits: [{ number: 'CR-1', cents: '6000' }],
    invoices: [{ number: 'INV-1', cents: '15000' }],
    loose: [{ number: 'GW-1', cents: '5000' }],
  };
  const told = { currency: 'CAD', mark: 'ABCD1234', goesOn: false };
  const price = () =>
    Promise.resolve({ cents: '15000', parts: { time: '15000' } });
  const lines = [{ componentId: 'time', cents: '21000' }];
  const swapped = balanceWords(
    await chargeBalance({ ...told, exchanged: true }, standing, lines, price),
  );
  assert.equal(swapped.kind, 'unknown');
  for (const words of [
    'INV-1',
    'CR-1 CAD 60.00',
    'GW-1 CAD 50.00',
    'exchanged',
  ])
    assert.ok(swapped.words.includes(words), swapped.words);
  assert.doesNotMatch(swapped.words, /Nothing more is owed/u);
  const failed = balanceWords(
    await chargeBalance({ ...told, exchanged: false }, standing, lines, () =>
      Promise.reject(new Error('no price')),
    ),
  );
  assert.equal(failed.kind, 'unknown');
  // A credit that names no line is named and not counted.
  const even = balanceWords(
    await chargeBalance({ ...told, exchanged: false }, standing, lines, price),
  );
  assert.match(
    even.words,
    /Nothing more is owed\. Not counted.*GW-1 CAD 50\.00/u,
  );
});
