/**
 * HIRE-CORRECT-1, review round 2: what is owed after a correction is one sum
 * that does not know the order. Hundreds of short orders are played over plain
 * documents, and the amount a person reads is compared with a sum written here
 * on its own; whoever then does what is said ends exactly even.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { balanceWords } from '../../packages/canonical-model/src/charge-balance.js';
import {
  addedUp,
  chargeBalance,
} from '../../packages/postgres-provider/src/billing-corrected.js';

/** 30.00 for each day. */
const DAY = 3000;
interface World {
  /** Days it was out as it is recorded now; 0 when it never was. */
  days: number;
  readonly lines: { line: string; number: string; cents: number; by: string }[];
  readonly credits: { number: string; lineId: string; cents: number }[];
}
const began = (): World => ({
  days: 7,
  lines: [{ line: 'l1', number: 'INV-1', cents: 7 * DAY, by: 'charge' }],
  credits: [],
});
const total = (rows: readonly { readonly cents: number }[]) =>
  rows.reduce((sum, row) => sum + row.cents, 0);
const amount = (cents: number) => (cents / 100).toFixed(2);

/** The page's words, by the code the page uses. */
const read = async (w: World) => {
  const own = new Set(
    w.lines.filter((l) => l.by === 'charge').map((l) => l.line),
  );
  const balance = await chargeBalance(
    { currency: 'CAD', mark: 'ABCD1234', goesOn: false, exchanged: false },
    {
      ...addedUp(
        w.lines.map((l) => ({ ...l, cents: String(l.cents) })),
        w.credits.map((c) => ({ ...c, cents: BigInt(c.cents) })),
        own,
      ),
      loose: [],
    },
    w.lines
      .filter((l) => l.by === 'charge')
      .map((l) => ({ componentId: 'time', cents: String(l.cents) })),
    () =>
      Promise.resolve({
        cents: String(w.days * DAY),
        parts: { time: String(w.days * DAY) },
      }),
  );
  const said = balanceWords(balance);
  const one = (pattern: RegExp) => pattern.exec(said.words)?.[1] ?? null;
  return {
    ...said,
    next: one(/next charge bills (?:the other )?CAD (\d+\.\d\d)/u),
    byHand: one(/bill CAD (\d+\.\d\d) by hand/u),
    credit: one(/give a credit for CAD (\d+\.\d\d)/u),
    on: /give a credit for CAD \d+\.\d\d on ([^.]+)\./u.exec(said.words)?.[1],
  };
};
/** The sum written on its own: the cost, less all that stands. A charge bills
 * the cost above its own lines; the rest is a person's. */
const plain = (w: World) => {
  const cost = w.days * DAY;
  const charged = total(w.lines.filter((l) => l.by === 'charge'));
  const stands = total(w.lines) - total(w.credits);
  const next = cost > charged ? cost - charged : 0;
  return { next, person: cost - stands - next };
};
const compare = async (w: World, how: string) => {
  const page = await read(w);
  const { next, person } = plain(w);
  const at = `${how}\n${page.words}`;
  assert.equal(page.next, next > 0 ? amount(next) : null, at);
  assert.equal(page.byHand, person > 0 ? amount(person) : null, at);
  assert.equal(page.credit, person < 0 ? amount(-person) : null, at);
  assert.equal(
    /Nothing more is owed/u.test(page.words),
    person === 0 && next === 0,
    at,
  );
  // Every document that is counted is named.
  for (const { number } of [...w.lines, ...w.credits])
    assert.ok(page.words.includes(number), `${number} is not named: ${at}`);
  return { ...page, person, left: next };
};
const left = (w: World, line: string) =>
  w.lines.find((l) => l.line === line)!.cents -
  total(w.credits.filter((c) => c.lineId === line));
const bill = (w: World, cents: number, by: string) => {
  const n = String(w.lines.length + 1);
  w.lines.push({ line: 'l' + n, number: 'INV-' + n, cents, by });
};
/** A credit on one line, or over several, never above what stands of each. */
const credit = (w: World, cents: number, first?: string) => {
  const number = `CR-${String(new Set(w.credits.map((c) => c.number)).size + 1)}`;
  let rest = cents;
  const order = [...w.lines].sort(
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
  for (const _ of [1, 2]) {
    void _;
    w.days = 5;
    const { credit: asked } = await read(w);
    assert.equal(asked, '60.00');
    credit(w, 6000, 'l1');
    w.days = 7;
    assert.equal((await read(w)).byHand, '60.00');
    if (w.lines.length === 1) bill(w, 6000, 'hand');
  }
});

test('any order of corrections, credits, bills by hand and charges says the plain sum, and done as said it ends even', async () => {
  let seed = 20261224;
  const pick = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  const kinds = new Map<string, number>();
  for (let run = 0; run < 600; run += 1) {
    const w = began();
    const played: string[] = [];
    for (let step = 0; step < 6; step += 1) {
      const press = pick(7);
      if (press === 0 && w.days) w.days += 1 + pick(4);
      else if (press === 1 && w.days > 1) w.days -= 1 + pick(w.days - 1);
      else if (press === 2) w.days = 0;
      else if (press === 3 && !w.days) w.days = 1 + pick(10);
      else if (press === 4) {
        const stands = total(w.lines) - total(w.credits);
        if (stands > 0)
          credit(w, 1 + pick(stands), w.lines[pick(w.lines.length)]!.line);
      } else if (press === 5) bill(w, (1 + pick(5)) * 1000, 'hand');
      else if (press === 6) {
        const { next } = plain(w);
        if (next) bill(w, next, 'charge');
      }
      played.push(`${String(press)}:${String(w.days)}`);
      const { kind } = await compare(w, played.join(' '));
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    }
    // What is said is done: the charge first, then the person.
    const { next } = plain(w);
    if (next) bill(w, next, 'charge');
    const { person } = await compare(w, played.join(' '));
    if (person > 0) bill(w, person, 'hand');
    if (person < 0) credit(w, -person);
    const end = await compare(w, `${played.join(' ')} done`);
    assert.equal(end.kind, 'even');
    assert.equal(total(w.lines) - total(w.credits), w.days * DAY);
  }
  for (const kind of ['owed', 'tooMuch', 'even'])
    assert.ok((kinds.get(kind) ?? 0) > 200, `${kind} was hardly met`);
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
