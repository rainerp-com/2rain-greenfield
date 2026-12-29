/**
 * CASH-BASIS-1: the plain model the database is held against. It walks papers and
 * settlements one after the other, as somebody would on paper, with whole cents
 * in a list for each line; it knows no query and no window. What an account
 * stands for is one small table.
 */
import {
  CREDIT,
  INVOICE,
  PAYOUT,
  RECEIPT,
  SUPPLIED,
  WRITTEN_OFF,
  type Entry,
  type Goods,
  type Rows,
} from './when-paid-world.js';

/** What a paid line on an account is: when paid for, and when sold or used. */
const LINE: Readonly<Record<string, readonly [string, string]>> = {
  '1200': ['goods', 'stock'],
  '1300': ['tax', 'tax'],
  '1400': ['ahead', 'ahead'],
  '1500': ['apart', 'apart'],
  '2100': ['tax', 'tax'],
  '2200': ['earlier', 'earlier'],
  '2250': ['goods', 'stock'],
  '2300': ['ahead', 'ahead'],
  '2400': ['apart', 'apart'],
  '2500': ['apart', 'apart'],
  '3000': ['apart', 'apart'],
  '3900': ['before', 'before'],
  '4000': ['income', 'income'],
  '4100': ['income', 'income'],
  '5000': ['goods', 'stock'],
  '6000': ['cost', 'cost'],
  '6010': ['cost', 'cost'],
  '6050': ['cost', 'cost'],
  '6100': ['cost', 'cost'],
  '6900': ['cost', 'cost'],
};
const PAPERS = [INVOICE, CREDIT, SUPPLIED];
export const MONEY = ['1010', '1020', '1050'];
export const PROFIT = [
  'income',
  'cost',
  'goods',
  'hand',
  'earlier',
  'ahead',
  'moved',
];

export interface ModelRow {
  readonly day: string;
  readonly what: string;
  readonly account: string;
  readonly amount: number;
  /** Without money: written by hand, or the cost of goods as in the books. */
  readonly written?: true;
}
/** What the drawn entries that are no papers come to, said by whoever drew them. */
export type Said = ReadonlyMap<
  Entry,
  Readonly<Record<Goods, readonly ModelRow[]>>
>;

/** How much of the lines up to one of them has counted, in whole cents. */
export const halfUp = (upto: number, settled: number, total: number) => {
  const top = 2n * BigInt(Math.abs(upto)) * BigInt(settled) + BigInt(total);
  const cents = Number(top / (2n * BigInt(total)));
  return upto < 0 ? -cents : cents;
};
const later = (...days: readonly string[]) => [...days].sort().at(-1)!;

export function model(rows: Rows, said: Said, goods: Goods): ModelRow[] {
  const told: ModelRow[] = [];
  const at = goods === 'paid' ? 0 : 1;
  const issued = new Map(
    rows.entries
      .filter(({ reason }) =>
        ['openItem.issue', 'openItem.carryIn'].includes(String(reason)),
      )
      .map((one) => [one.record!, one]),
  );
  const hasMoney = (one: Entry) =>
    one.lines.some(({ account }) => MONEY.includes(account));
  for (const entry of rows.entries) {
    told.push(...(said.get(entry)?.[goods] ?? []));
    if (!entry.reason?.startsWith('openItem.')) continue;
    for (const { account, amount } of entry.lines)
      if (hasMoney(entry)) {
        if (['1100', '2000'].includes(account))
          told.push({ day: entry.day, what: 'unmatched', account, amount });
      } else if (goods === 'sold' && account === '5000')
        // A price difference on a bill: a cost of that day, as in the books.
        told.push({
          day: entry.day,
          what: 'goods',
          account,
          amount,
          written: true,
        });
  }
  // The pages of a notebook: one for each line of each paper.
  const pages = new Map(
    [...issued.values()]
      .filter((one) => PAPERS.includes(one.type!) && !hasMoney(one))
      .map((entry) => {
        const lines = entry.lines.flatMap((line, i) => {
          if (['1100', '2000'].includes(line.account)) return [];
          const plans = rows.plans
            .filter((p) => p.entry === entry && p.waits === line.account)
            .sort((a, b) => (a.lineId < b.lineId ? -1 : 1));
          if (plans.length)
            return plans.map((plan) => ({
              what: plan.role === 'revenue' ? 'income' : 'cost',
              account: plan.account ?? plan.months[0]!.to,
              amount:
                Math.sign(line.amount) *
                plan.months.reduce((sum, month) => sum + month.amount, 0),
              counted: 0,
              paid: [] as ModelRow[],
              moves: [] as Rows['added'],
            }));
          return [
            {
              what: LINE[line.account]![at]!,
              account: line.account,
              amount: line.amount,
              counted: 0,
              paid: [] as ModelRow[],
              moves:
                goods === 'sold'
                  ? rows.added.filter(
                      (a) => a.entry === entry && a.line === i + 1,
                    )
                  : [],
            },
          ];
        });
        const page = { entry, lines, settled: 0 };
        return [entry.record!, page] as const;
      }),
  );
  // What is written off was never counted, and is not counted now.
  const acts = rows.uses
    .filter(({ source }) => source.type !== WRITTEN_OFF)
    .flatMap((use) => {
      const ends = [use.source, use.target].map(({ record }) =>
        issued.get(record)!,
      );
      const money = ends.filter(hasMoney);
      const posted = later(
        ...(money.length ? money : ends).map((one) => one.at.slice(0, 10)),
      );
      const papers = later(...ends.map((one) => one.day));
      const pressed = use.at.slice(0, 10);
      const day = posted === pressed ? papers : later(pressed, papers);
      return [
        { use, day, at: use.at, change: use.amount },
        ...(use.undoneAt === null
          ? []
          : [
              {
                use,
                day: later(day, use.undoneAt.slice(0, 10)),
                at: use.undoneAt,
                change: -use.amount,
              },
            ]),
      ];
    })
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  for (const { use, day, change } of acts)
    for (const { record } of [use.source, use.target]) {
      const entry = issued.get(record)!;
      const page = pages.get(record);
      if (!page) {
        const owed = entry.lines.find(({ account }) =>
          ['1100', '2000'].includes(account),
        )!;
        told.push({
          day,
          what: 'unmatched',
          account: owed.account,
          amount: -Math.sign(owed.amount) * change,
        });
        continue;
      }
      page.settled += change;
      const total = Math.abs(page.lines.reduce((sum, l) => sum + l.amount, 0));
      let upto = 0;
      let before = 0;
      for (const line of page.lines) {
        upto += line.amount;
        const now = halfUp(upto, page.settled, total);
        const counted = now - before;
        before = now;
        line.paid.push({
          day,
          what: line.what,
          account: line.account,
          amount: counted - line.counted,
        });
        line.counted = counted;
      }
    }
  for (const { entry, lines } of pages.values())
    for (const line of lines) {
      const whole = Math.abs(line.amount);
      if (!line.moves.length) {
        told.push(...line.paid);
        continue;
      }
      // One part of a bill went into goods: the drawn cases move a whole line.
      const [{ amount, took, undone }] = line.moves as [Rows['added'][number]];
      if (amount !== whole) throw new Error(`${entry.day}: move a whole line`);
      let counted = 0;
      const days = [
        ...new Set([
          ...line.paid.map(({ day }) => day),
          took.day,
          ...(undone ? [undone.day] : []),
        ]),
      ].sort();
      for (const day of days) {
        const isGoods = day >= took.day && !(undone && day >= undone.day);
        const { account } = line;
        if (day === took.day)
          told.push(
            { day, what: line.what, account, amount: -counted },
            { day, what: 'stock', account, amount: counted },
          );
        if (day === undone?.day)
          told.push(
            { day, what: 'stock', account, amount: -counted },
            { day, what: line.what, account, amount: counted },
          );
        for (const row of line.paid.filter((one) => one.day === day)) {
          told.push({ ...row, what: isGoods ? 'stock' : row.what });
          counted += row.amount;
        }
      }
    }
  return told.filter(({ amount }) => amount !== 0);
}
void PAYOUT;
void RECEIPT;
