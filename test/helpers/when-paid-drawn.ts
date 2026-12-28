/**
 * CASH-BASIS-1: drawn books: customers and suppliers whose papers are paid in
 * parts, ahead, late, undone and paid again, voided and written off, with tax,
 * goods, spread lines and journals between them. The same in every run.
 */
import {
  booksOf,
  CLEARING,
  CREDIT,
  INVOICE,
  PAYOUT,
  RECEIPT,
  SUPPLIED,
  type Entry,
  type Goods,
  type Line,
  type Rows,
} from './when-paid-world.js';
import type { ModelRow, Said } from './when-paid-model.js';

function dice(seed: number) {
  let at = seed;
  const next = () => {
    at = (at * 48_271) % 2_147_483_647;
    return at / 2_147_483_647;
  };
  const below = (n: number) => Math.floor(next() * n);
  return {
    below,
    one: <T>(of: readonly T[]) => of[below(of.length)]!,
    chance: (of: number) => next() < of,
  };
}
type Dice = ReturnType<typeof dice>;
const START = Date.UTC(2027, 0, 1);
const dayOf = (n: number) =>
  new Date(START + n * 86_400_000).toISOString().slice(0, 10);

export function drawnBooks(cases: number): {
  readonly rows: Rows;
  readonly said: Said;
  readonly periods: readonly (readonly [string, string])[];
} {
  const b = booksOf();
  const said = new Map<Entry, Record<Goods, readonly ModelRow[]>>();
  for (let n = 1; n <= cases; n += 1) {
    const d = dice(n * 7919);
    (d.chance(0.75) ? settled : journal)(d, b, said, n);
  }
  return {
    rows: b,
    said,
    periods: [
      ['2027-01-01', '2027-12-31'],
      ['2027-01-01', '2027-01-31'],
      ['2027-02-01', '2027-02-28'],
      ['2027-03-10', '2027-04-20'],
      ['2027-05-17', '2027-05-17'],
    ],
  };
}

/** Papers of one customer or supplier, and what is done with them in turn. */
function settled(
  d: Dice,
  b: ReturnType<typeof booksOf>,
  _: Map<Entry, Record<Goods, readonly ModelRow[]>>,
  n: number,
) {
  let day = d.below(100);
  let minute = 0;
  /** The next moment something is written down: no two are the same. */
  const now = () => {
    day += d.one([0, 0, 0, 1, 3, 17]);
    minute += 1;
    const [hours, minutes] = [8 + Math.floor(minute / 60), minute % 60];
    return `${dayOf(day)}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}.${String(n).padStart(3, '0')}Z`;
  };
  /** Mostly of that day; sometimes earlier, seldom ahead. */
  const dated = () =>
    dayOf(day - d.one([0, 0, 0, 2, 9]) + (d.chance(0.05) ? 4 : 0));
  const selling = d.chance(0.5);
  const cents = () =>
    d.one([1, 7, 100, 3333, 3334, 5000, 12345, 999_999, 40_000_00]);
  const owed = selling ? '1100' : '2000';
  const sign = selling ? 1 : -1;
  const papers = Array.from({ length: 1 + d.below(3) }, () => {
    const at = now();
    const own = Array.from({ length: 1 + d.below(4) }, (): Line => ({
      account: d.one(
        selling
          ? ['4000', '4100', '4000', '2100', '2400', '6900']
          : [
              '6000',
              '6010',
              '1300',
              '1500',
              CLEARING,
              '1200',
              '5000',
              '2200',
              '1400',
              '3000',
            ],
      ),
      amount: sign * cents() * (d.chance(0.15) ? -1 : 1),
    }));
    // A discount never makes a paper that owes the other way round.
    const total = own.reduce((sum, { amount }) => sum + amount, 0) * sign;
    if (total <= 0)
      own.push({
        account: selling ? '4000' : '6000',
        amount: sign * (100 - total),
      });
    const freight = !selling && d.chance(0.2) ? cents() : 0;
    if (freight) own.unshift({ account: '6050', amount: -freight });
    const later = d.chance(0.2) ? 2 + d.below(3) : 0;
    const shares = Array.from({ length: later }, cents);
    const plan = shares.reduce((sum, one) => sum + one, 0);
    // The one line that waits: an account no other line of this paper is on.
    const waits = selling ? '2300' : '1400';
    const kept = plan ? own.filter(({ account }) => account !== waits) : own;
    if (plan) kept.push({ account: waits, amount: sign * plan });
    const whole = kept.reduce((sum, { amount }) => sum + amount, 0);
    const paper = b.paper(
      selling ? INVOICE : SUPPLIED,
      dated(),
      [...kept, { account: owed, amount: -whole }],
      { at },
    );
    if (plan) {
      const to = selling ? '4100' : '6010';
      const ran = d.below(later + 1);
      b.plans.push({
        paper,
        entry: paper.entry,
        waits,
        role: selling ? 'revenue' : 'expense',
        account: d.chance(0.5) || ran === 0 ? to : null,
        lineId: crypto.randomUUID(),
        months: shares.map((amount, i) => ({
          amount,
          to,
          ran:
            i < ran
              ? b.entry(
                  dayOf(day + 30 * (i + 1)),
                  [
                    { account: waits, amount: -sign * amount },
                    { account: to, amount: sign * amount },
                  ],
                  {
                    kind: 'recognition',
                    reason: 'recognition.run',
                    type: 'northstar.ledger:source.recognition_run',
                    record: crypto.randomUUID(),
                  },
                )
              : null,
        })),
      });
    }
    return {
      ...paper,
      left: Math.abs(whole),
      uses: 0,
      freight,
      spread: plan > 0,
    };
  });
  const uses: {
    use: Rows['uses'][number];
    paper: (typeof papers)[number];
    money: { left: number };
  }[] = [];
  const wallet: {
    type: string;
    record: string;
    left: number;
    entry: Entry;
    live: number;
  }[] = [];
  for (let turn = 0; turn < 4 + d.below(8); turn += 1) {
    const paper = d.one(papers);
    const act = d.below(10);
    if (act < 3) {
      const amount = d.one([cents(), Math.max(1, paper.left)]);
      const at = now();
      const fee = amount > 1 && d.chance(0.1) ? 1 : 0;
      const off = selling && d.chance(0.2);
      const made = b.paper(
        off ? CREDIT : selling ? RECEIPT : PAYOUT,
        dated(),
        off
          ? [
              { account: d.one(['6900', '4000']), amount: -amount },
              { account: owed, amount },
            ]
          : [
              { account: owed, amount: sign * amount },
              {
                account: '1010',
                amount: -sign * amount - (selling ? -fee : 0),
              },
              ...(fee && selling ? [{ account: '6100', amount: -fee }] : []),
            ].filter((line) => line.amount !== 0),
        { at },
      );
      if (!off && fee && selling)
        _.set(
          made.entry,
          both([
            {
              day: made.entry.day,
              what: 'cost',
              account: '6100',
              amount: -fee,
            },
          ]),
        );
      wallet.push({ ...made, left: amount, live: 0 });
    }
    const money = wallet.length ? d.one(wallet) : undefined;
    if (act < 8 && money && money.left > 0 && paper.left > 0) {
      const most = Math.min(money.left, paper.left);
      const amount = d.chance(0.5) ? most : 1 + d.below(most);
      const use = b.use(money, paper, amount, now());
      money.left -= amount;
      paper.left -= amount;
      money.live += 1;
      paper.uses += 1;
      uses.push({ use, paper, money });
    } else if (act === 8 && uses.length) {
      const [gone] = uses.splice(d.below(uses.length), 1);
      const { use, paper: of } = gone!;
      const place = b.uses.indexOf(use);
      b.uses[place] = { ...use, undoneAt: now() };
      of.left += use.amount;
      of.uses -= 1;
      const from = wallet.find((one) => one.record === use.source.record)!;
      from.left += use.amount;
      from.live -= 1;
    }
  }
  // Freight that went into goods: all of the line, and now and then back again.
  for (const paper of papers.filter(
    (one) => one.freight > 0 && d.chance(0.7),
  )) {
    now();
    const amount = paper.freight;
    const [gone, kept] = [
      Math.floor(amount / 3),
      amount - Math.floor(amount / 3),
    ];
    const move = (way: 1 | -1, reason: string) =>
      b.entry(
        [dayOf(day), paper.entry.day].sort().at(-1)!,
        [
          { account: '1200', amount: -way * kept },
          { account: '5000', amount: -way * gone },
          { account: '6050', amount: way * amount },
        ].filter((line) => line.amount !== 0),
        {
          kind: 'posting',
          reason,
          type: 'northstar.stock:costAddition',
          record: crypto.randomUUID(),
        },
      );
    const took = move(1, 'stock.costAdded');
    if (gone)
      _.set(took, {
        paid: [],
        sold: [
          { day: took.day, what: 'goods', account: '5000', amount: -gone },
        ],
      });
    let undone: Entry | null = null;
    if (d.chance(0.4)) {
      day += 1 + d.below(20);
      undone = move(-1, 'stock.costUndone');
      if (gone)
        _.set(undone, {
          paid: [],
          sold: [
            { day: undone.day, what: 'goods', account: '5000', amount: gone },
          ],
        });
      if (undone.day === took.day) throw new Error('an undo of the same day');
    }
    b.added.push({ entry: paper.entry, line: 1, amount, took, undone });
  }
  // A paper on which nothing stands is voided, by its own mirror.
  for (const paper of [
    ...papers.filter(
      (one) =>
        one.uses === 0 &&
        !one.spread &&
        !b.added.some((a) => a.entry === one.entry),
    ),
    ...wallet.filter((one) => one.live === 0),
  ])
    if (d.chance(0.4)) {
      const at = now();
      const mirror = b.void(
        paper,
        [dayOf(day), paper.entry.day].sort().at(-1)!,
        at,
      );
      const fee = _.get(paper.entry);
      if (fee)
        _.set(
          mirror,
          both(
            fee.paid.map((row) => ({
              ...row,
              day: mirror.day,
              amount: -row.amount,
            })),
          ),
        );
    }
}
const both = (
  rows: readonly ModelRow[],
): Record<Goods, readonly ModelRow[]> => ({ paid: rows, sold: rows });

/** An entry that is no paper, with what it comes to, said here by hand. */
function journal(
  d: Dice,
  b: ReturnType<typeof booksOf>,
  said: Map<Entry, Record<Goods, readonly ModelRow[]>>,
) {
  const day = dayOf(d.below(200));
  const x = 1 + d.below(500_000);
  const y = 1 + d.below(x);
  const l = (...all: readonly (readonly [string, number])[]): Line[] =>
    all.map(([account, amount]) => ({ account, amount }));
  const r = (what: string, account: string, amount: number): ModelRow => ({
    day,
    what,
    account,
    amount,
  });
  const engine = (reason: string) => ({
    kind: 'posting',
    reason,
    type: 'invented.books:entity.slip',
    record: crypto.randomUUID(),
  });
  const [lines, paid, sold, more] = d.one<
    readonly [
      Line[],
      ModelRow[],
      ModelRow[] | null,
      Parameters<typeof b.entry>[2]?,
    ]
  >([
    [l(['6000', -x], ['1010', x]), [r('cost', '6000', -x)], null],
    [l(['1010', -x], ['4000', x]), [r('income', '4000', x)], null],
    [l(['1010', -x], ['1020', x]), [], null],
    [l(['1010', -x], ['2500', x]), [r('apart', '2500', x)], null],
    [l(['1500', -x], ['1010', x]), [r('apart', '1500', -x)], null],
    [
      l(['6000', -x], ['1550', x]),
      [r('hand', '6000', -x)],
      null,
      engine('fixedAsset.depreciation'),
    ],
    [l(['6000', -x], ['2200', x]), [r('by_hand', '6000', -x)], null],
    [l(['2200', -x], ['1010', x]), [r('earlier', '2200', -x)], null],
    [l(['1400', -x], ['1010', x]), [r('ahead', '1400', -x)], null],
    [l(['6010', -x], ['1400', x]), [r('by_hand', '6010', -x)], null],
    [l(['6000', -x - y], ['1010', x], ['2500', y]), [r('mixed', '', -x)], null],
    [
      l(['1010', -x], ['6100', -y], ['4000', x + y]),
      [r('cost', '6100', -y), r('income', '4000', x + y)],
      null,
    ],
    [
      l(['1010', -x - y], ['4000', x], ['2100', y]),
      [r('income', '4000', x), r('tax', '2100', y)],
      null,
    ],
    [l(['1200', -x], [CLEARING, x]), [], null, engine('stock.receipt')],
    [
      l(['5000', -x], ['1200', x]),
      [],
      [r('goods', '5000', -x)],
      engine('stock.shipment'),
    ],
    [l(['5000', -x], ['1200', x]), [], [r('goods', '5000', -x)]],
    [
      l(['1200', -x - y], ['5000', x], ['6000', y]),
      [],
      [r('goods', '5000', x), r('moved', '6000', y)],
      engine('stock.finished'),
    ],
    [
      l(['1200', -x], ['1010', x]),
      [r('goods', '1200', -x)],
      [r('stock', '1200', -x)],
    ],
    [
      l(['6000', -x], ['4000', x]),
      [r('hand', '6000', -x), r('hand', '4000', x)],
      null,
    ],
  ]);
  said.set(b.entry(day, lines, more), { paid, sold: sold ?? paid });
}

/** Years of a busy company: each year 10,000 payments on 12,000 lines of bills
 * and invoices, most of them paid in parts and over the end of a month. */
export function busyBooks(
  years: number,
  first = 2024,
  payments = 10_000,
): Rows {
  const b = booksOf();
  const papers = (payments * 2) / 5;
  for (let year = 0; year < years; year += 1)
    for (let n = 0; n < papers; n += 1) {
      const selling = n % 2 === 0;
      const sign = selling ? 1 : -1;
      const owed = selling ? '1100' : '2000';
      const day = (add: number) =>
        new Date(
          Date.UTC(first + year, 0, 1 + Math.floor((n * 330) / papers) + add),
        )
          .toISOString()
          .slice(0, 10);
      const own = [10_000 + n, 3_333, 667].map((amount, i) => ({
        account: (selling
          ? ['4000', '4100', '2100']
          : ['6000', CLEARING, '1300'])[i]!,
        amount: sign * amount,
      }));
      const whole = own.reduce((sum, { amount }) => sum + amount, 0);
      const paper = b.paper(selling ? INVOICE : SUPPLIED, day(0), [
        ...own,
        { account: owed, amount: -whole },
      ]);
      const parts = n % 2 === Math.floor(n / 2) % 2 ? 3 : 2;
      let left = Math.abs(whole);
      for (let part = 1; part <= parts; part += 1) {
        const amount =
          part === parts ? left : Math.floor(Math.abs(whole) / parts);
        left -= amount;
        const on = day(part * 11);
        const money = b.paper(selling ? RECEIPT : PAYOUT, on, [
          { account: owed, amount: sign * amount },
          { account: '1010', amount: -sign * amount },
        ]);
        b.use(money, paper, amount, `${on}T12:0${String(part)}:00Z`);
      }
    }
  return b;
}
