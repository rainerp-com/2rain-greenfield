import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';

import { REPORT_READER_POLICY } from '../../runtime/src/declared-report.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  creditParts,
  creditRest,
  goodsBetween,
  type GoodsCredit,
  type GoodsLeft,
  type GoodsOut,
  type GoodsStocked,
} from './goods-between.js';
import { formatMinor, statementPage } from './ledger-statement-read.js';
import { withReportReadSnapshot } from './report-read-snapshot.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

/**
 * INTERCO-REPORT-1: the income statement and the balance sheet of several
 * companies side by side, what is taken out between them, and the sum. The
 * facts come from `platform.ledger_companies_together` (migration 0380): each
 * company's own two statements, the accounts the companies set for each other
 * and the steps between them. This module only adds up, in whole cents.
 *
 * INTERCO-BILL-1: a paper of one company that is linked to a paper of another
 * stands on receivable and payable, not on the pair's accounts. What both still
 * have open is taken out of the two accounts (`linked`), and only where the
 * papers of each company agree with its books and one account holds them.
 * What cannot be read or proved is named as not taken out, never as 0.00.
 *
 * TOGETHER-1: the income and the cost of such papers go out too, and the gain
 * in goods that did not leave the companies yet (`goods-between.ts`, on the
 * facts of `platform.ledger_together_goods`, 0443).
 */
const MOST_COMPANIES = 50;

const minor = z.string().regex(/^-?\d+$/u);
const day = z.iso.date();
const side = z.object({
  company: z.uuid(),
  account_id: z.uuid(),
  code: z.string(),
  label: z.string(),
  group: z.string(),
  class: z.enum(['income', 'expense']),
  amount: minor,
});
const togetherFacts = z.object({
  kind: z.literal('together'),
  from: day,
  through: day,
  readInstant: z.string(),
  companies: z
    .array(
      z.object({
        company: z.uuid(),
        income: statementPage,
        balance: statementPage,
      }),
    )
    .min(2)
    .max(MOST_COMPANIES),
  pairs: z.array(
    z.object({
      company: z.uuid(),
      other: z.uuid(),
      dueFrom: z.uuid(),
      dueTo: z.uuid(),
    }),
  ),
  steps: z.array(
    z.object({
      step: z.uuid(),
      undone: z.boolean(),
      day,
      sides: z.tuple([side, side]),
    }),
  ),
});
export type TogetherFacts = z.infer<typeof togetherFacts>;

// An ID of a movement can be worked out from what it moved: any 128 bits.
const goodsAccount = z.object({
  account_id: z.guid(),
  code: z.string(),
  label: z.string(),
  group: z.string(),
  class: z.enum(['income', 'expense']),
});
const goodsPosted = goodsAccount.extend({ day, amount: minor });
const goodsPaperOf = { seller: z.guid(), buyer: z.guid(), invoice: z.guid() };
const goodsFacts = z.union([
  z.object({ kind: z.literal('narrow') }),
  z.object({
    kind: z.literal('goods'),
    papers: z.array(
      z.object({
        ...goodsPaperOf,
        number: z.string().default(''),
        billNumber: z.string().nullable().default(null),
        bills: z.array(z.guid()),
        standing: z.tuple([z.boolean(), z.boolean()]),
        sold: z.array(goodsPosted),
        bought: z.array(goodsPosted),
        kept: z.array(z.object({ day, amount: minor })),
        goods: z.array(
          z.object({
            item: z.guid(),
            slip: z.guid(),
            quantity: z.string(),
            /** Hundredths, whatever the currency: as the bill keeps them. */
            amount: minor,
          }),
        ),
      }),
    ),
    /** Of an invoice or a bill of these, by the record's ID; without one, a
     * credit that is not all used on papers, for the other company. */
    credits: z.array(
      z.object({
        company: z.guid(),
        paper: z.guid().nullable(),
        other: z.guid().nullable(),
        side: z.enum(['seller', 'buyer']).nullable(),
        /** As the credit's own use says it, in the currency. */
        used: z.string().nullable(),
        lines: z.array(goodsPosted),
      }),
    ),
    unbilled: z.array(
      z.object({
        ...goodsPaperOf,
        number: z.string(),
        amount: z.string(),
        currency: z.string(),
      }),
    ),
    steps: z.array(
      z.discriminatedUnion('kind', [
        z.object({
          kind: z.literal('moved'),
          company: z.guid(),
          item: z.guid(),
          movement: z.guid(),
          line: z.guid(),
          quantity: z.string(),
          amount: minor,
          day,
          effect: z.string(),
          reverses: z.guid().nullable(),
          merged: z.string().nullable(),
          made: z.boolean(),
          against: goodsAccount.nullable(),
          into: z.string().nullable(),
        }),
        z.object({
          kind: z.literal('added'),
          company: z.guid(),
          item: z.guid(),
          movement: z.guid(),
          bill: z.guid().nullable(),
          day,
          share: minor,
          stocked: minor,
          from: goodsAccount.nullable(),
          gone: goodsAccount.nullable(),
        }),
      ]),
    ),
    stock: z.record(
      z.guid(),
      goodsAccount.extend({ class: z.literal('asset') }),
    ),
    hidden: z.array(z.guid()),
  }),
]);
export type TogetherGoodsFacts = Extract<
  z.infer<typeof goodsFacts>,
  { readonly kind: 'goods' }
>;

const refused = z.union([
  z.object({ kind: z.literal('failed') }),
  z.object({
    kind: z.enum(['booksNotStarted', 'narrow']),
    companies: z.array(z.uuid()),
  }),
  z.object({
    kind: z.literal('currencies'),
    companies: z.array(
      z.object({ company: z.uuid(), currencies: z.array(z.string()) }),
    ),
  }),
]);

/** The amounts of one line: a company each, in the order asked for. */
export interface TogetherAmounts {
  readonly companies: readonly string[];
  readonly between: string;
  readonly together: string;
}
type StatementClass = 'income' | 'expense' | 'asset' | 'liability' | 'equity';
export interface TogetherLine extends TogetherAmounts {
  readonly class: StatementClass;
  readonly code: string;
  readonly label: string;
  /** The one company this account belongs to; null when several share it. */
  readonly only: string | null;
}
/** TOGETHER-1: one account of one company, and what is taken out of it. An
 * account is null for what a company earned and has not closed yet. */
export interface TogetherAccount {
  readonly company: string;
  readonly account: string | null;
  readonly class: StatementClass;
  readonly group: string | null;
  readonly code: string;
  readonly label: string;
  /** As its statement writes it: each class above zero on its own side. */
  readonly amount: string;
  readonly out: string;
}
/** What one company says another owes it, and what the other says. */
export interface TogetherOwed {
  readonly owed: string;
  readonly owing: string;
  readonly saysOwed: string;
  readonly saysOwing: string;
  /** Null when both say the same. */
  readonly difference: string | null;
  /** The first less the second, with its sign: a line of the balance sheet. */
  readonly signed: string;
  /** Whether each side has set an account for it. */
  readonly accounts: readonly [owed: boolean, owing: boolean];
}
/** What linked papers still have open between two companies, for each direction:
 * the seller's invoices, and the buyer's bills made from them. */
export type TogetherLinked = {
  readonly seller: string;
  readonly buyer: string;
  /** Of these, the ones that are not open for the same on both sides. */
  readonly papers?: readonly LinkedPapers[];
} & (
  | {
      /** Null: the papers or books of the two could not be read whole. */
      readonly taken: null;
      readonly why: 'unread';
    }
  | ({
      readonly owedToSeller: string;
      readonly owedByBuyer: string;
      /** Null when both say the same. */
      readonly difference: string | null;
    } & (
      | { readonly taken: string }
      /** The papers do not agree with the books, or stand on several accounts. */
      | { readonly taken: null; readonly why: 'books' | 'accounts' }
    ))
);
/** An invoice and the bill made from it, with what each has open that day; a
 * bill that is not booked, or no more, has no number. */
export interface LinkedPapers {
  readonly invoice: { readonly number: string | null; readonly open: string };
  readonly bill: { readonly number: string | null; readonly open: string };
}
/** The same as it is read; `rows` null: not known. */
export interface LinkedOwed {
  readonly seller: string;
  readonly buyer: string;
  readonly rows:
    | readonly {
        readonly currency: string;
        readonly owedToSeller: string;
        readonly owedByBuyer: string;
        readonly sellerBooks: string | null;
        readonly buyerBooks: string | null;
        readonly papers?: readonly LinkedPapers[];
      }[]
    | null;
}
/** A paper between two of them that is not taken out, and why. */
export interface TogetherLeft {
  readonly seller: string;
  readonly buyer: string;
  readonly number: string;
  readonly billNumber: string | null;
  /** `back`: sent back on both sides, and out on its own day. `unbilled`: an
   * invoice from which no bill was made that stands; `bought`: what of it was
   * credited since. */
  readonly why: GoodsLeft['why'] | 'back' | 'unbilled';
  /** What still stands as income of the one and as cost of the other. */
  readonly sold: string;
  readonly bought: string;
}
/** What one of them has of credits for trade with the other that are used on no
 * invoice, or no bill, the two share, in the time that was read. */
export interface TogetherLoose {
  readonly seller: string;
  readonly buyer: string;
  /** Whose credits they are. */
  readonly side: 'seller' | 'buyer';
  readonly amount: string;
}
/** What goods between them still hold of a gain at the end of the last day. */
export interface TogetherGoods {
  readonly held: string;
  /** A gain that could not follow the goods, in the time that was read. */
  readonly lost: string;
  readonly left: readonly TogetherLeft[];
  readonly loose: readonly TogetherLoose[];
  /** Of the balance sheet, whenever it came: what makes its stock too high. */
  readonly standing: {
    readonly lost: readonly {
      readonly company: string;
      readonly amount: string;
    }[];
    readonly stocked: readonly TogetherStocked[];
    readonly twice: readonly TogetherStocked[];
  };
}
export type TogetherStocked = Pick<
  TogetherLeft,
  'seller' | 'buyer' | 'number' | 'billNumber'
> & { readonly amount: string };
/** Between which companies a person reads every paper, by their rights alone. */
export interface ReadsBetween {
  readonly pairs: readonly {
    readonly seller: string;
    readonly invoice: string;
    readonly buyer: string;
    readonly bill: string;
  }[];
  readonly unread: readonly (readonly [seller: string, buyer: string])[];
  /** Kinds of papers that companies billed each other with and of which a type
   * itself can no longer be read as a paper: left out alone. The label of each,
   * only where this person may read both types. */
  readonly gone: readonly string[];
  /** No kind of invoice becomes a bill now, and none did between these: which
   * invoices to look for is not known. */
  readonly noKind: boolean;
  /** Companies in which no cost of goods is a field hidden from them. */
  readonly costed: readonly string[];
}
export interface TogetherStep {
  readonly day: string;
  readonly undone: boolean;
  readonly income: TogetherStepSide;
  readonly cost: TogetherStepSide;
}
export interface TogetherStepSide {
  readonly company: string;
  readonly code: string;
  readonly label: string;
  readonly amount: string;
}
export interface CompaniesTogether {
  readonly kind: 'together';
  readonly from: string;
  readonly through: string;
  readonly readInstant: string;
  readonly companies: readonly string[];
  /** The day each company's books are closed through, in the same order. */
  readonly closedThrough: readonly (string | null)[];
  /** Null when nothing is booked in any of them. */
  readonly currency: string | null;
  readonly income: {
    readonly lines: readonly TogetherLine[];
    readonly income: TogetherAmounts;
    readonly cost: TogetherAmounts;
    readonly result: TogetherAmounts;
  };
  readonly balance: {
    readonly lines: readonly TogetherLine[];
    readonly assets: TogetherAmounts;
    readonly claims: TogetherAmounts;
    /** Assets and what does not match, less liabilities and equity. */
    readonly left: string;
    readonly balanced: boolean;
  };
  readonly owed: readonly TogetherOwed[];
  /** Two chosen companies that set no account for each other at all. */
  readonly unset: readonly (readonly [string, string])[];
  readonly steps: readonly TogetherStep[];
  readonly linked: readonly TogetherLinked[];
  /** Two companies between which this person may not read every paper whole:
   * nothing is out, and nothing more is said of it. */
  readonly unread: ReadsBetween['unread'];
  /** Kinds of linked papers that can no longer be read: nothing of them is out. */
  readonly gone: ReadsBetween['gone'];
  readonly noKind: ReadsBetween['noKind'];
  /** Null: there is too much of it to be read, and nothing of it is out. */
  readonly goods: TogetherGoods | null;
  /** Every account that holds something or that something is taken out of. */
  readonly accounts: readonly TogetherAccount[];
}
export type CompaniesTogetherAnswer =
  | CompaniesTogether
  | z.infer<typeof refused>
  | {
      readonly kind: 'unavailable' | 'badDate' | 'wrongDays' | 'fewer';
    }
  | { readonly kind: 'tooMany'; readonly most: number };
export interface CompaniesTogetherRequest {
  readonly companies: readonly string[];
  readonly from: string;
  readonly through: string;
}
export interface CompaniesTogetherGateway {
  /** Those of `companies` whose statements this person may read. */
  offered(
    view: RequestRuntimeView,
    companies: readonly string[],
  ): Promise<readonly string[]>;
  read(
    view: RequestRuntimeView,
    request: CompaniesTogetherRequest,
  ): Promise<CompaniesTogetherAnswer>;
}

const CLASSES: readonly StatementClass[] = [
  'income',
  'expense',
  'asset',
  'liability',
  'equity',
];
interface Sum {
  readonly companies: bigint[];
  between: bigint;
}
type Counted = Sum & {
  readonly class: StatementClass;
  readonly code: string;
  readonly label: string;
  readonly held: Set<number>;
};
type Held = Omit<TogetherAccount, 'amount' | 'out'> & {
  readonly line: Counted;
  readonly amount: bigint;
  out: bigint;
};
const total = (sum: Sum) =>
  sum.companies.reduce((all, one) => all + one, sum.between);

/** "314.0000" in whole cents of the report's currency; null when it has more. */
const minorOf = (amount: string, unit: number): bigint | null => {
  const found = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount);
  if (!found) return null;
  const [, sign, whole, part = ''] = found;
  if (/[^0]/u.test(part.slice(unit))) return null;
  return BigInt(sign! + whole! + part.slice(0, unit).padEnd(unit, '0'));
};
const PAPER_ACCOUNTS = {
  receivable: 'northstar.ledger:role.receivable',
  payable: 'northstar.ledger:role.payable',
} as const;

/** Add the companies up. Every amount of the answer is formatted here. */
export function addTogether(
  facts: TogetherFacts,
  linkedOwed: readonly LinkedOwed[] = [],
  goods: TogetherGoodsFacts | null = null,
  unread: ReadsBetween['unread'] = [],
  gone: ReadsBetween['gone'] = [],
  noKind: ReadsBetween['noKind'] = false,
): CompaniesTogether {
  const ids = facts.companies.map(({ company }) => company);
  const at = new Map(ids.map((id, n) => [id, n]));
  const pages = facts.companies.flatMap((c) => [c.income, c.balance]);
  const unit = pages
    .flatMap((page) => page.rows)
    .find((row) => row.current !== '0');
  const money = (value: bigint) =>
    formatMinor(value.toString(), unit?.minor_unit ?? 2);
  const nothing = (): Sum => ({ companies: ids.map(() => 0n), between: 0n });
  const lines = new Map<string, Counted>();
  /**
   * One line for several companies only where code, name and kind are the same.
   * "Earnings not yet closed" is no account and has no kind: one for all.
   */
  const lineOf = (row: {
    readonly class: StatementClass;
    readonly group: string | null;
    readonly code: string;
    readonly label: string;
  }) => {
    const key = JSON.stringify([row.class, row.group, row.code, row.label]);
    const line = lines.get(key) ?? {
      class: row.class,
      code: row.code,
      label: row.label,
      held: new Set<number>(),
      ...nothing(),
    };
    lines.set(key, line);
    return line;
  };
  /** What each company's account holds, and the line it stands in. */
  const accounts = new Map<string, Held>();
  const heldBy = (
    company: string,
    row: Parameters<typeof lineOf>[0] & { readonly account_id: string | null },
    amount: bigint,
  ): Held => {
    // What is not closed yet is no account: its name tells it apart.
    const key = `${company} ${row.account_id ?? JSON.stringify([row.class, row.label])}`;
    const known = accounts.get(key);
    if (known) return known;
    const { class: kind, group, code, label, account_id: account } = row;
    const held = {
      ...{ company, account, class: kind, group, code, label },
      ...{ line: lineOf(row), amount, out: 0n },
    };
    accounts.set(key, held);
    return held;
  };
  /** Takes an amount off one account, and so off the line it stands in. */
  const takeOff = (held: Held, amount: bigint) => {
    held.out -= amount;
    held.line.between -= amount;
  };
  for (const [n, { income, balance }] of facts.companies.entries())
    for (const row of [...income.rows, ...balance.rows]) {
      const amount = BigInt(row.current);
      if (amount === 0n) continue;
      const { line } = heldBy(ids[n]!, row, amount);
      line.companies[n]! += amount;
      line.held.add(n);
    }

  // What two of them owe each other, each direction by itself: the account of
  // the one that is owed, and the account of the one that owes.
  const owed: TogetherOwed[] = [];
  const unset: (readonly [string, string])[] = [];
  let unmatched = 0n;
  const pairOf = (company: string, other: string) =>
    facts.pairs.find((p) => p.company === company && p.other === other);
  const takeOut = (company: string, account: string | undefined) => {
    const held = account && accounts.get(`${company} ${account}`);
    if (!held) return 0n;
    takeOff(held, held.amount);
    return held.amount;
  };
  for (const one of ids)
    for (const other of ids) {
      if (one === other) continue;
      const [mine, theirs] = [pairOf(one, other), pairOf(other, one)];
      if (!mine && !theirs) {
        if (at.get(one)! < at.get(other)!) unset.push([one, other]);
        continue;
      }
      const saysOwed = takeOut(one, mine?.dueFrom);
      const saysOwing = takeOut(other, theirs?.dueTo);
      if (saysOwed === 0n && saysOwing === 0n) continue;
      const signed = saysOwed - saysOwing;
      unmatched += signed;
      owed.push({
        owed: one,
        owing: other,
        saysOwed: money(saysOwed),
        saysOwing: money(saysOwing),
        difference: signed ? money(signed < 0n ? -signed : signed) : null,
        signed: money(signed),
        accounts: [!!mine, !!theirs],
      });
    }

  // What an invoice of one and the bill of the other still have open: the
  // smaller of the two leaves the receivable and the payable account.
  const paperAccount = (company: string, kind: keyof typeof PAPER_ACCOUNTS) => {
    const rows = facts.companies
      .find((one) => one.company === company)!
      .balance.rows.filter(
        (row) => row.group === PAPER_ACCOUNTS[kind] && row.current !== '0',
      );
    const [only, ...more] = rows;
    return {
      total: rows.reduce((all, row) => all + BigInt(row.current), 0n),
      held:
        only?.account_id && !more.length
          ? accounts.get(`${company} ${only.account_id}`)!
          : null,
    };
  };
  /** As the currency writes it; more places than it has are shown, not hidden. */
  const inCents = (amount: string) => {
    const found = minorOf(amount, unit?.minor_unit ?? 2);
    return found === null ? amount : money(found);
  };
  const linked = linkedOwed.flatMap(
    ({ seller, buyer, rows }): TogetherLinked[] => {
      if (!rows) return [{ seller, buyer, taken: null, why: 'unread' }];
      return rows.flatMap((row): TogetherLinked[] => {
        const between = {
          seller,
          buyer,
          ...(row.papers?.length && {
            papers: row.papers.map(({ invoice, bill }) => ({
              invoice: { ...invoice, open: inCents(invoice.open) },
              bill: { ...bill, open: inCents(bill.open) },
            })),
          }),
        };
        const cents = (amount: string) =>
          minorOf(amount, unit?.minor_unit ?? 2);
        const [to, by] = [cents(row.owedToSeller), cents(row.owedByBuyer)];
        if (to === 0n && by === 0n && !row.papers?.length) return [];
        if (to === null || by === null || row.currency !== unit?.currency_code)
          return [{ ...between, taken: null, why: 'unread' }];
        const said = {
          ...between,
          owedToSeller: money(to),
          owedByBuyer: money(by),
          difference: to === by ? null : money(to > by ? to - by : by - to),
        };
        const taken = to < by ? to : by;
        // Open on one side only: nothing stands twice.
        if (taken === 0n) return [{ ...said, taken: money(0n) }];
        const mine = paperAccount(seller, 'receivable');
        const theirs = paperAccount(buyer, 'payable');
        if (
          row.sellerBooks === null ||
          row.buyerBooks === null ||
          cents(row.sellerBooks) !== mine.total ||
          cents(row.buyerBooks) !== theirs.total
        )
          return [{ ...said, taken: null, why: 'books' }];
        if (!mine.held || !theirs.held)
          return [{ ...said, taken: null, why: 'accounts' }];
        takeOff(mine.held, taken);
        takeOff(theirs.held, taken);
        return [{ ...said, taken: money(taken) }];
      });
    },
  );

  // An income of one that is a cost of the other counts twice: both go.
  const steps = facts.steps.map(({ day: on, undone, sides }): TogetherStep => {
    for (const taken of sides) {
      const held = heldBy(taken.company, taken, 0n);
      takeOff(held, BigInt(taken.amount));
      held.line.held.add(at.get(taken.company)!);
    }
    const shown = (kind: 'income' | 'expense'): TogetherStepSide => {
      const { company, code, label, amount } = sides.find(
        (s) => s.class === kind,
      )!;
      return { company, code, label, amount: money(BigInt(amount)) };
    };
    return { day: on, undone, income: shown('income'), cost: shown('expense') };
  });

  // What one earned from the other, and the gain in goods that are still here.
  const creditsOf = Map.groupBy(
    goods?.credits ?? [],
    ({ company, paper }) => `${company} ${paper}`,
  );
  const creditOf = (
    credited: 'seller' | 'buyer',
    { used, lines }: Pick<GoodsCredit, 'used' | 'lines'>,
  ): GoodsCredit => ({
    side: credited,
    // One that is finer than a cent is told as not the same, never rounded.
    used: used && (minorOf(used, unit?.minor_unit ?? 2)?.toString() ?? '0'),
    lines,
  });
  const creditsOn = (
    credited: 'seller' | 'buyer',
    company: string,
    paper: string,
  ): GoodsCredit[] =>
    (creditsOf.get(`${company} ${paper}`) ?? []).map((one) =>
      creditOf(credited, one),
    );
  /** Credits used on no paper the two share, by whose they are and for whom. */
  const loose = new Map<
    string,
    Omit<TogetherLoose, 'amount'> & { sum: bigint }
  >();
  for (const { company, other, side: whose, ...credit } of goods?.credits ??
    []) {
    if (other === null || whose === null) continue;
    const [seller, buyer] =
      whose === 'seller' ? [company, other] : [other, company];
    const key = `${seller} ${buyer} ${whose}`;
    const known = loose.get(key) ?? { seller, buyer, side: whose, sum: 0n };
    for (const { day: on, value } of creditRest(creditOf(whose, credit)))
      if (on >= facts.from && on <= facts.through) known.sum += value;
    loose.set(key, known);
  }
  const between =
    goods &&
    goodsBetween(
      {
        ...goods,
        papers: goods.papers.map((paper) => ({
          ...paper,
          goods: paper.goods.map((one) => ({
            ...one,
            amount: ofHundredths(one.amount, unit?.minor_unit ?? 2),
          })),
          credits: [
            ...creditsOn('seller', paper.seller, paper.invoice),
            ...paper.bills.flatMap((bill) =>
              creditsOn('buyer', paper.buyer, bill),
            ),
          ],
        })),
      },
      facts.from,
      facts.through,
    );
  for (const { company, account, amount } of between?.out ?? []) {
    const held = heldBy(company, account, 0n);
    takeOff(held, -amount);
    held.line.held.add(at.get(company)!);
  }
  const inGoods = (between?.held ?? []).reduce(
    (all, one) => all + one.amount,
    0n,
  );
  for (const { company, amount } of between?.held ?? []) {
    const held = heldBy(company, goods!.stock[company]!, 0n);
    takeOff(held, amount);
    held.line.held.add(at.get(company)!);
  }

  const amounts = (sum: Sum): TogetherAmounts => ({
    companies: sum.companies.map(money),
    between: money(sum.between),
    together: money(total(sum)),
  });
  const addUp = (signOf: (kind: StatementClass) => bigint) => {
    const sum = nothing();
    for (const line of lines.values()) {
      const sign = signOf(line.class);
      for (const [n, amount] of line.companies.entries())
        sum.companies[n]! += sign * amount;
      sum.between += sign * line.between;
    }
    return sum;
  };
  const only = (...kinds: StatementClass[]) =>
    addUp((kind) => (kinds.includes(kind) ? 1n : 0n));
  const shown = (kinds: readonly StatementClass[]) =>
    [...lines.values()]
      .filter(
        (line) =>
          kinds.includes(line.class) &&
          (line.between !== 0n || line.companies.some((a) => a !== 0n)),
      )
      .sort(
        (a, b) =>
          CLASSES.indexOf(a.class) - CLASSES.indexOf(b.class) ||
          // An account without a code is "Earnings not yet closed": the last.
          Number(a.code === '') - Number(b.code === '') ||
          (a.code < b.code ? -1 : a.code > b.code ? 1 : 0) ||
          (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
      )
      .map((line): TogetherLine => ({
        class: line.class,
        code: line.code,
        label: line.label,
        only: line.held.size === 1 ? ids[[...line.held][0]!]! : null,
        ...amounts(line),
      }));
  const [assets, claims] = [only('asset'), only('liability', 'equity')];
  // The gain still in the goods is no one's yet: equity is lower by it.
  const left = total(assets) + unmatched - (total(claims) - inGoods);
  return {
    kind: 'together',
    from: facts.from,
    through: facts.through,
    readInstant: facts.readInstant,
    companies: ids,
    closedThrough: facts.companies.map(
      ({ income }) => income.meta.closedThrough,
    ),
    currency: unit?.currency_code ?? null,
    income: {
      lines: shown(['income', 'expense']),
      income: amounts(only('income')),
      cost: amounts(only('expense')),
      result: amounts(
        addUp((kind) =>
          kind === 'income' ? 1n : kind === 'expense' ? -1n : 0n,
        ),
      ),
    },
    balance: {
      lines: shown(['asset', 'liability', 'equity']),
      assets: amounts(assets),
      claims: amounts(claims),
      left: money(left),
      balanced:
        left === 0n &&
        assets.companies.every((amount, n) => amount === claims.companies[n]),
    },
    owed,
    unset,
    steps,
    linked,
    unread,
    gone,
    noKind,
    goods: between && {
      held: money(inGoods),
      lost: money(between.lost),
      left: [
        ...leftOf(between, money),
        ...goods.unbilled.map(({ seller, buyer, number, amount, invoice }) => ({
          ...{ seller, buyer, number, billNumber: null },
          why: 'unbilled' as const,
          sold: inCents(amount),
          bought: money(
            creditsOn('seller', seller, invoice)
              .flatMap(creditParts)
              .reduce((all, { value }) => all + value, 0n),
          ),
        })),
      ],
      loose: [...loose.values()].flatMap(({ sum, ...one }) =>
        sum === 0n ? [] : [{ ...one, amount: money(sum) }],
      ),
      standing: {
        lost: [...between.standing.lost]
          .filter(([, amount]) => amount !== 0n)
          .map(([company, amount]) => ({ company, amount: money(amount) })),
        stocked: between.standing.stocked.map(stockedOf(money)),
        twice: between.standing.twice.map(stockedOf(money)),
      },
    },
    accounts: [...accounts.values()]
      .filter(({ amount, out }) => amount !== 0n || out !== 0n)
      .map(
        ({ company, account, class: kind, group, code, label, ...held }) => ({
          ...{ company, account, class: kind, group, code, label },
          amount: money(held.amount),
          out: money(held.out),
        }),
      ),
  };
}

const stockedOf =
  (money: (value: bigint) => string) =>
  ({ seller, buyer, number, billNumber, amount }: GoodsStocked) => ({
    ...{ seller, buyer, number, billNumber },
    amount: money(amount),
  });
/** Hundredths in the currency's own cents. */
const ofHundredths = (amount: string, unit: number) =>
  ((BigInt(amount) * 10n ** BigInt(unit)) / 100n).toString();
const leftOf = (
  { left, back }: GoodsOut,
  money: (value: bigint) => string,
): TogetherLeft[] =>
  [...left, ...back.map((one) => ({ ...one, why: 'back' as const }))].map(
    (one) => ({ ...one, sold: money(one.sold), bought: money(one.bought) }),
  );

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/u.test(value) &&
  new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) === value;

export function createCompaniesTogetherGateway({
  pool,
  linkedOwed,
  readBetween,
}: {
  readonly pool: Pool;
  /** Asked before any paper is read: who is kept to a part of them, or from a
   * field of them, learns nothing of a single one. */
  readonly readBetween: (
    view: RequestRuntimeView,
    companies: readonly string[],
    /** The kinds of papers that are linked between them, declared or not. */
    links: ReadsBetween['pairs'],
  ) => Promise<ReadsBetween>;
  /** What linked papers of these two still have open at the end of a day. */
  readonly linkedOwed: (
    view: RequestRuntimeView,
    seller: string,
    buyer: string,
    day: string,
  ) => Promise<LinkedOwed['rows']>;
}): CompaniesTogetherGateway {
  const accessOf = (view: RequestRuntimeView) => [
    view.release.releaseId,
    view.pointer.fence,
    view.entryPolicyVersion,
  ];
  const allowed = async (
    client: PoolClient,
    view: RequestRuntimeView,
    companies: readonly string[],
  ) =>
    (
      await client.query<{ ids: string[] }>(
        'SELECT platform.ledger_together_companies($1::uuid[],$2,$3,$4)::text[] AS ids',
        [companies, ...accessOf(view)],
      )
    ).rows[0]!.ids;
  const read = async (
    view: RequestRuntimeView,
    request: CompaniesTogetherRequest,
  ): Promise<CompaniesTogetherAnswer> => {
    const { from, through } = request;
    const companies = [...new Set(request.companies)];
    if (!companies.every((id) => UUID.test(id))) return { kind: 'unavailable' };
    if (companies.length < 2) return { kind: 'fewer' };
    if (companies.length > MOST_COMPANIES)
      return { kind: 'tooMany', most: MOST_COMPANIES };
    if (!isDay(from) || !isDay(through)) return { kind: 'badDate' };
    if (from > through) return { kind: 'wrongDays' };
    const context = trustedContextForRequestRuntimeView(view);
    const limit = (client: PoolClient) =>
      client.query("SELECT set_config('statement_timeout',$1,true)", [
        String(REPORT_READER_POLICY.statementMs),
      ]);
    const tooLong = (error: unknown) =>
      (error as { code?: string }).code === '57014';
    // What was billed with a kind that was taken off since is read on. When it
    // is not known in time which kinds there are, nothing is taken out.
    const links = await withReportReadSnapshot(
      pool,
      context,
      async (client) => {
        await limit(client);
        return (
          await client.query<{ links: ReadsBetween['pairs'] | null }>(
            `SELECT platform.ledger_together_goods($1::uuid[],$2,$3,$4,NULL,NULL,NULL)->'links' AS links`,
            [companies, ...accessOf(view)],
          )
        ).rows[0]?.links;
      },
    ).catch((error: unknown) => {
      if (tooLong(error)) return null;
      throw error;
    });
    const reads = await readBetween(view, companies, links ?? []);
    const [raw, sold] = await withReportReadSnapshot(
      pool,
      context,
      async (client) => {
        await limit(client);
        const ask = async (sql: string, values: readonly unknown[]) =>
          (
            await client.query<{ answer: unknown }>(sql, [
              companies,
              ...accessOf(view),
              ...values,
            ])
          ).rows[0]?.answer;
        /** The books are read by now: too much between them takes nothing of
         * the statement away, and is said. */
        const goodsOrTooMany = async (run: () => Promise<unknown>) => {
          await client.query('SAVEPOINT goods');
          try {
            return await run();
          } catch (error) {
            if (!tooLong(error)) throw error;
            await client.query('ROLLBACK TO SAVEPOINT goods');
            return { kind: 'narrow' };
          }
        };
        const books = await ask(
          'SELECT platform.ledger_companies_together($1::uuid[],$2,$3,$4,$5,$6) AS answer',
          [from, through],
        );
        return [
          books,
          // In the same snapshot, so that a posting in between is in neither.
          refused.safeParse(books).success || books === null
            ? null
            : !links
              ? { kind: 'narrow' }
              : await goodsOrTooMany(() =>
                  ask(
                    'SELECT platform.ledger_together_goods($1::uuid[],$2,$3,$4,$5,$6::jsonb,$7::uuid[]) AS answer',
                    [through, JSON.stringify(reads.pairs), reads.costed],
                  ),
                ),
        ];
      },
    );
    if (raw === null) return { kind: 'unavailable' };
    const said = refused.safeParse(raw);
    const facts = said.success ? null : togetherFacts.safeParse(raw);
    if (facts && !facts.success) return { kind: 'failed' };
    const goods = facts ? goodsFacts.safeParse(sold) : null;
    if (goods && !goods.success) return { kind: 'failed' };
    const between = goods?.data.kind === 'goods' ? goods.data : null;
    const linked: LinkedOwed[] = [];
    if (facts) {
      const hidden = new Set(reads.unread.map((pair) => pair.join(' ')));
      const end = performance.now() + REPORT_READER_POLICY.deadlineMs;
      for (const seller of companies)
        for (const buyer of companies) {
          if (seller === buyer) continue;
          // Never a report of which a part was not asked for.
          if (performance.now() > end) return { kind: 'narrow', companies: [] };
          linked.push({
            seller,
            buyer,
            rows: hidden.has(`${seller} ${buyer}`)
              ? null
              : await linkedOwed(view, seller, buyer, through),
          });
        }
    }
    // Nothing is shown to a person whose right ended while it was read, in any
    // of the companies; a refusal that names one is no exception.
    const still = await withTrustedRequestTransaction(pool, context, (client) =>
      allowed(client, view, companies),
    );
    if (still.length !== companies.length) return { kind: 'unavailable' };
    return said.success
      ? said.data
      : addTogether(
          facts!.data,
          linked,
          between,
          reads.unread,
          reads.gone,
          reads.noKind,
        );
  };
  return {
    async offered(view, companies) {
      if (companies.length < 2) return [];
      return withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => allowed(client, view, companies),
      );
    },
    async read(view, request) {
      try {
        return await read(view, request);
      } catch (error) {
        return error instanceof Error &&
          'code' in error &&
          error.code === '57014'
          ? { kind: 'narrow', companies: [] }
          : { kind: 'failed' };
      }
    },
  };
}
