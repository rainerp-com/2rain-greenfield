/**
 * TOGETHER-1, slice 2: what one company of an owner earned from another is no
 * income of the two together. The facts come from
 * `platform.ledger_together_goods` (migration 0443); this module only works
 * out, in whole cents, what leaves which account.
 *
 * One rule. An invoice and the bill made from it go out together: the income of
 * the one, the cost of the other. Where the bill was put into the buyer's stock
 * instead ("Add cost to stock"), what it is above the seller's own cost is a
 * gain that nobody outside has paid yet: it stands in the stock of that item
 * and moves with the goods, by the moving average the books themselves use. A
 * movement whose other side is a cost lowers that cost; one that is a sale to an
 * own company takes its part along; one that ends in neither is told in a line
 * of its own. Nothing is taken out by halves: a paper is taken out whole, or it
 * is named with the reason.
 *
 * A credit is a paper of its own: it goes out where the other side took the
 * same off its bill in the same time, or it is named with both amounts. Goods
 * sent back leave the buyer's book at nothing while what they cost the seller
 * goes home, so that much more of what is left there is a gain.
 */
export interface GoodsAccount {
  readonly account_id: string;
  readonly code: string;
  readonly label: string;
  readonly group: string;
  readonly class: 'income' | 'expense';
}
/** An amount on an income or a cost account, above zero on its own side. */
export interface GoodsPosted extends GoodsAccount {
  readonly day: string;
  readonly amount: string;
}
/** A line of the invoice that bills goods a slip took out of stock. */
export interface GoodsSold {
  readonly item: string;
  /** The line of the slip: what `GoodsMovement.line` says. */
  readonly slip: string;
  readonly quantity: string;
  readonly amount: string;
}
/** A credit of one of the two papers, however it is tied to it. */
export interface GoodsCredit {
  readonly side: 'seller' | 'buyer';
  /** How much of it was used on this paper; null: it names the paper, and
   * counts whole. */
  readonly used: string | null;
  /** What it posted on income and cost accounts through the last day. */
  readonly lines: readonly GoodsPosted[];
}
export interface GoodsPaper {
  readonly invoice: string;
  readonly number: string;
  readonly billNumber: string | null;
  readonly seller: string;
  readonly buyer: string;
  readonly bills: readonly string[];
  /** Whether each stands in the books at the end of the last day. */
  readonly standing: readonly [invoice: boolean, bill: boolean];
  readonly sold: readonly GoodsPosted[];
  readonly bought: readonly GoodsPosted[];
  /** What the bills put on accounts that are no income, no cost and not what is
   * owed for them: something the buyer keeps, or spreads over months. */
  readonly kept: readonly { readonly day: string; readonly amount: string }[];
  readonly goods: readonly GoodsSold[];
  readonly credits: readonly GoodsCredit[];
}
export interface GoodsMovement {
  readonly company: string;
  readonly item: string;
  readonly movement: string;
  readonly line: string;
  readonly quantity: string;
  /** What it moved in the books of the stock, below zero when it left. */
  readonly amount: string;
  readonly day: string;
  readonly effect: string;
  readonly reverses: string | null;
  /** Of a merge of two items: the same on both of its sides. */
  readonly merged: string | null;
  /** What it was used for became goods of its own. */
  readonly made: boolean;
  /** Where the other side of it stands, when that is one income or cost. */
  readonly against: GoodsAccount | null;
  /** Moved at cost to another own company: the movement that brought it in. */
  readonly into: string | null;
}
/** A part of a cost that was added to goods, after they came. */
export interface GoodsAdded {
  readonly company: string;
  readonly item: string;
  readonly movement: string;
  /** The bill it came from, when that is one of a linked paper. */
  readonly bill: string | null;
  readonly day: string;
  readonly share: string;
  readonly stocked: string;
  /** Where the bill had put it, and where the part of goods gone stands. */
  readonly from: GoodsAccount | null;
  readonly gone: GoodsAccount | null;
}
/** Everything in the order it happened, over all the companies. */
export type GoodsStep =
  | ({ readonly kind: 'moved' } & GoodsMovement)
  | ({ readonly kind: 'added' } & GoodsAdded);
export interface GoodsFacts {
  readonly papers: readonly GoodsPaper[];
  readonly steps: readonly GoodsStep[];
  /** Companies of which this person may not read what goods cost. */
  readonly hidden: readonly string[];
}

/** Why a paper, or a part of it, is not taken out. */
export type GoodsWhy =
  /** Its two halves do not come to the same in this time. */
  | 'halves'
  /** Goods whose cost or arrival is not tied to the two papers. */
  | 'untied'
  /** What they cost may not be read. */
  | 'cost'
  /** Goods went back on one side only: the sale is out, what they cost the
   * seller is not. */
  | 'returned'
  /** Credited on one side only, or for another amount. */
  | 'credited';
export interface GoodsLeft {
  readonly seller: string;
  readonly buyer: string;
  readonly number: string;
  readonly billNumber: string | null;
  readonly why: GoodsWhy;
  /** What still stands as income of the one, and as cost of the other. Of
   * `returned` goods: what came home, and what left, at the seller's cost; of a
   * credit what each side took off. */
  readonly sold: bigint;
  readonly bought: bigint;
}
/** `stocked`: a paper whose goods stand in stock with a gain that nobody can work out. */
export interface GoodsStocked {
  readonly seller: string;
  readonly buyer: string;
  readonly number: string;
  readonly billNumber: string | null;
  /** What of the bill was put into stock: the gain is a part of it. Of goods
   * that stand there `twice`: what they cost the seller. */
  readonly amount: bigint;
}
export interface GoodsOut {
  /** What leaves an income or a cost account, by company. */
  readonly out: readonly {
    readonly company: string;
    readonly account: GoodsAccount;
    readonly amount: bigint;
  }[];
  /** The gain still in the stock of a company at the end of the last day. */
  readonly held: readonly {
    readonly company: string;
    readonly amount: bigint;
  }[];
  /** The gain that could not follow the goods, in the time that is read. */
  readonly lost: bigint;
  readonly left: readonly GoodsLeft[];
  /** Sent back or credited on both sides: out as well, on its own day. */
  readonly back: readonly GoodsLeft[];
  /** Of the balance sheet, which holds all that came before its last day: */
  readonly standing: {
    /** the gain that could not follow the goods, by the company it is in; */
    readonly lost: ReadonlyMap<string, bigint>;
    /** papers of any time whose goods are in stock and not taken out; */
    readonly stocked: readonly GoodsStocked[];
    /** goods that came home and have not left the other side: what they cost
     * stands in stock twice. */
    readonly twice: readonly GoodsStocked[];
  };
}

const QUANTUM = 18;
/** "1.5" in units of 10^-18: quantities are compared and divided exactly. */
function units(quantity: string): bigint {
  const found = /^(-?)(\d+)(?:\.(\d{1,18}))?$/u.exec(quantity);
  if (!found) throw new Error(`no quantity: ${quantity}`);
  const [, sign, whole, part = ''] = found;
  return BigInt(sign! + whole! + part.padEnd(QUANTUM, '0'));
}
const sum = (all: readonly bigint[]) => all.reduce((a, b) => a + b, 0n);
const abs = (value: bigint) => (value < 0n ? -value : value);
/** `of` × a ÷ b in whole cents, half up; `b` above zero. */
const share = (of: bigint, a: bigint, b: bigint) =>
  of < 0n ? -share0(-of, a, b) : share0(of, a, b);
const share0 = (of: bigint, a: bigint, b: bigint) =>
  (2n * of * a + b) / (2n * b);

interface Tied {
  readonly paper: GoodsPaper;
  /** What each item was put into stock for. */
  readonly items: ReadonlyMap<string, bigint>;
}
/** Goods of one item of a paper that went back. */
interface Back {
  readonly home: bigint;
  readonly away: bigint;
}
interface Judged {
  readonly tied: Tied | null;
  readonly why: GoodsWhy | null;
  /** What went back of each of its items, when anything did. */
  readonly back: ReadonlyMap<string, Back>;
}
/** The first day there is: a balance sheet holds everything since. */
const EVER = '0001-01-01';

export function goodsBetween(
  facts: GoodsFacts,
  since: string,
  through: string,
): GoodsOut {
  // Each time at least one paper more is set aside, so this ends.
  const aside = new Set<GoodsPaper>();
  for (;;) {
    const answer = worked(facts, since, through, aside);
    if (answer instanceof Set) {
      for (const paper of answer) aside.add(paper);
      continue;
    }
    const all = worked(facts, EVER, through, aside);
    // The same goods in the same order: no other circle can be found.
    if (all instanceof Set) throw new Error('goods wait for goods');
    const { out, held, lost, left, back, stocked, twice } = answer;
    const standing = { lost: all.lostIn, stocked, twice };
    return { out, held, lost, left, back, standing };
  }
}
type Worked = Omit<GoodsOut, 'standing'> & {
  readonly lostIn: ReadonlyMap<string, bigint>;
  readonly stocked: readonly GoodsStocked[];
  readonly twice: readonly GoodsStocked[];
};

/** What a line does to the result: an income raises it, a cost lowers it. */
const effectOf = (one: GoodsPosted) =>
  one.class === 'income' ? BigInt(one.amount) : -BigInt(one.amount);
/** What a credit took off its paper, day by day; `line` null where it cannot
 * be told on which account this part of it stands. */
export function creditParts(credit: GoodsCredit): readonly {
  readonly day: string;
  readonly value: bigint;
  readonly line: GoodsPosted | null;
}[] {
  const { side, used, lines } = credit;
  const sign = side === 'seller' ? -1n : 1n;
  const whole = sign * sum(lines.map(effectOf));
  if (used === null || BigInt(used) >= whole)
    return lines.map((line) => ({
      day: line.day,
      value: sign * effectOf(line),
      line,
    }));
  // Used on several papers: this one's part, where it stands on one account.
  const [only, ...more] = lines;
  const amount = (BigInt(only!.amount) < 0n ? '-' : '') + used;
  return [
    {
      day: only!.day,
      value: BigInt(used),
      line: more.length ? null : { ...only!, amount },
    },
  ];
}

/** What of a credit that names no paper is used on none that the two companies
 * share, day by day; `used` is what is used of it on those. */
export function creditRest({ side, used, lines }: GoodsCredit): readonly {
  readonly day: string;
  readonly value: bigint;
}[] {
  if (!lines.length) return [];
  const whole = creditParts({ side, used: null, lines });
  const spent = BigInt(used ?? '0');
  if (spent === 0n) return whole;
  const rest = sum(whole.map(({ value }) => value)) - spent;
  return rest > 0n ? [{ day: lines[0]!.day, value: rest }] : [];
}

/** The answer, or the papers whose goods went round in a circle that no order
 * of the books explains: those are named, and it is worked out without them. */
function worked(
  facts: GoodsFacts,
  since: string,
  through: string,
  aside: ReadonlySet<GoodsPaper>,
): Worked | Set<GoodsPaper> {
  const within = (day: string) => day >= since && day <= through;
  const steps = facts.steps.filter(({ day }) => day <= through);
  const moves = steps.filter((one) => one.kind === 'moved');
  const added = steps.filter((one) => one.kind === 'added');
  const bySlip = Map.groupBy(moves, (m) => `${m.company} ${m.line}`);
  const byMovement = new Map(
    moves.map((m) => [`${m.company} ${m.movement}`, m]),
  );
  const at = new Map(steps.map((one, n) => [one, n]));
  const returns = Map.groupBy(moves, (m) => `${m.company} ${m.reverses}`);
  const back = (m: GoodsMovement) =>
    sum(
      (returns.get(`${m.company} ${m.movement}`) ?? []).map((r) =>
        abs(units(r.quantity)),
      ),
    );
  const billOf = new Map(
    facts.papers.flatMap((paper) =>
      paper.bills.map((bill) => [bill, paper] as const),
    ),
  );
  const movesOf = Map.groupBy(moves, (m) => `${m.company} ${m.item}`);
  const addedTo = Map.groupBy(added, (a) => `${a.company} ${a.item}`);
  const putBy = Map.groupBy(
    added.filter((a) => a.bill !== null && billOf.has(a.bill)),
    (a) => billOf.get(a.bill!)!,
  );

  /** Whether the goods of a paper are tied on both sides, and for how much;
   * `before` a day: as it was then, whatever was undone or voided since. */
  const judge = (paper: GoodsPaper, before?: string): Judged => {
    const none = (why: GoodsWhy | null): Judged => ({
      tied: null,
      why,
      back: new Map(),
    });
    const put = (putBy.get(paper) ?? []).filter(
      ({ day }) => before === undefined || day < before,
    );
    const byItem = Map.groupBy(put, (a) => a.item);
    const totals = new Map(
      [...byItem].map(([item, all]) => [
        item,
        sum(all.map((a) => BigInt(a.share))),
      ]),
    );
    // Nothing of the bill is in stock: it is a cost there, like any other.
    if ([...totals.values()].every((amount) => amount === 0n))
      return none(null);
    if (before === undefined && !paper.standing.every(Boolean))
      return none('halves');
    if (aside.has(paper)) return none('untied');
    if (
      facts.hidden.includes(paper.seller) ||
      facts.hidden.includes(paper.buyer)
    )
      return none('cost');
    const items = new Map<string, bigint>();
    const went = new Map<string, Back>();
    const several = [...totals.values()].filter((one) => one !== 0n).length > 1;
    for (const [item, stocked] of totals) {
      if (stocked === 0n) continue;
      const lines = paper.goods.filter((one) => one.item === item);
      const slips = lines.flatMap(
        (one) => bySlip.get(`${paper.seller} ${one.slip}`) ?? [],
      );
      const taken = slips.filter((m) => m.reverses === null);
      if (
        !lines.length ||
        lines.some((one) => !bySlip.has(`${paper.seller} ${one.slip}`)) ||
        sum(lines.map((one) => units(one.quantity))) !==
          -sum(taken.map((m) => units(m.quantity))) ||
        // Each of them to one cost.
        taken.some((m) => m.item !== item || !m.against) ||
        // A cost that came to them later is not in what they are said to have cost.
        (addedTo.get(`${paper.seller} ${item}`) ?? []).some(
          (a) =>
            a.share !== a.stocked && taken.some((m) => at.get(a)! > at.get(m)!),
        ) ||
        byItem.get(item)!.some((a) => !a.from)
      )
        return none('untied');
      const billed = sum(lines.map((one) => BigInt(one.amount)));
      const home = sum(taken.map(back));
      const arrivals = new Set(
        byItem.get(item)!.map((a) => `${a.company} ${a.movement}`),
      );
      const away = sum(
        [...arrivals].flatMap((id) => {
          const arrival = byMovement.get(id);
          return arrival ? [back(arrival)] : [];
        }),
      );
      // Added again after a part went back: for what was left of the bill.
      const less =
        !several && home > 0n && home === away
          ? sum(
              paper.credits
                .filter(({ side }) => side === 'seller')
                .flatMap(creditParts)
                .filter(({ day }) => day <= through)
                .map(({ value }) => value),
            )
          : 0n;
      if (stocked !== billed && stocked !== billed - less)
        return none('untied');
      if (home || away) went.set(item, { home, away });
      items.set(item, stocked);
    }
    return { tied: { paper, items }, why: null, back: went };
  };
  const judged = new Map(facts.papers.map((paper) => [paper, judge(paper)]));
  /** Slips whose goods an own company bought: their gain travels on. */
  const sales = new Map<string, GoodsPaper>();
  for (const [paper, { tied }] of judged)
    if (tied)
      for (const { item, slip } of paper.goods)
        if (tied.items.has(item)) sales.set(`${paper.seller} ${slip}`, paper);

  const out = new Map<
    string,
    { company: string; account: GoodsAccount; amount: bigint }
  >();
  const take = (company: string, account: GoodsAccount, amount: bigint) => {
    if (amount === 0n) return;
    const key = `${company} ${account.account_id}`;
    const known = out.get(key) ?? { company, account, amount: 0n };
    known.amount += amount;
    out.set(key, known);
  };
  let lost = 0n;
  const lostIn = new Map<string, bigint>();
  const loses = (company: string, amount: bigint) => {
    lost += amount;
    if (amount !== 0n)
      lostIn.set(company, (lostIn.get(company) ?? 0n) + amount);
  };

  /** Its other side is an own company: the gain is still in the goods. */
  const travels = ({ company, line, into }: GoodsMovement) =>
    into !== null || sales.has(`${company} ${line}`);

  // The gain, item by item, as the goods move.
  interface Pool {
    quantity: bigint;
    gain: bigint;
  }
  const pools = new Map<string, Pool>();
  const poolOf = (company: string, item: string) => {
    const key = `${company} ${item}`;
    const known = pools.get(key) ?? { quantity: 0n, gain: 0n };
    pools.set(key, known);
    return known;
  };
  /** What a movement out carried, and what of it came back since. */
  const carried = new Map<string, { gain: bigint; back: bigint; of: bigint }>();
  /** What came along with goods moved at cost, to leave when they go back. */
  const given = new Map<string, bigint>();
  /** Arrivals of a paper whose goods went back on both sides alike. */
  const sentBack = new Map<string, GoodsPaper>();
  for (const [paper, { tied, back: gone }] of judged)
    for (const { company, item, movement } of putBy.get(paper) ?? []) {
      const one = tied && gone.get(item);
      if (one && one.home === one.away)
        sentBack.set(`${company} ${movement}`, paper);
    }
  /** Of goods sent back: how many of an item of a paper left so far. */
  const sentOff = new Map<string, bigint>();
  const waiting = new Map<string, bigint>();
  /** The gain leaves the goods: a cost is lower by it, or nobody can say. */
  const ends = (
    company: string,
    { made, against }: Pick<GoodsMovement, 'made' | 'against'>,
    day: string,
    gain: bigint,
  ) => {
    if (gain === 0n || !within(day)) return;
    if (against?.class === 'expense' && !made) take(company, against, -gain);
    else loses(company, gain);
  };
  const passed = new Set<string>();
  const comes = new Set(
    // What takes a move back goes the way of every return.
    moves.flatMap(({ into, reverses }) =>
      into === null || reverses !== null ? [] : [into],
    ),
  );
  const slipsOf = (paper: GoodsPaper, item: string) =>
    paper.goods
      .filter((one) => one.item === item)
      .flatMap((one) => bySlip.get(`${paper.seller} ${one.slip}`) ?? []);
  /** What the goods of an item that came home cost the two together: what the
   * seller took back in, less what of it an own company had earned. */
  const homeCost = (paper: GoodsPaper, item: string) =>
    sum(
      slipsOf(paper, item).map((m) => {
        if (m.reverses !== null) return BigInt(m.amount);
        const one = carried.get(`${m.company} ${m.movement}`);
        return one ? -share(one.gain, back(m), one.of) : 0n;
      }),
    );
  /** Goods of another company come first: how they stood there is needed. */
  const paperOf = (step: GoodsStep) => {
    const paper =
      step.kind === 'moved'
        ? step.reverses === null
          ? undefined
          : sentBack.get(`${step.company} ${step.reverses}`)
        : step.bill === null
          ? undefined
          : billOf.get(step.bill);
    return paper && judged.get(paper)?.tied?.items.has(step.item)
      ? paper
      : undefined;
  };
  const waits = (step: GoodsStep) => {
    if (
      step.kind === 'moved' &&
      comes.has(`${step.company} ${step.movement}`) &&
      !given.has(`${step.company} ${step.movement}`)
    )
      return true;
    const paper = paperOf(step);
    return (
      !!paper &&
      slipsOf(paper, step.item).some(
        (m) => m.reverses === null && !passed.has(`${m.company} ${m.movement}`),
      )
    );
  };
  const happens = (step: GoodsStep) => {
    const { company } = step;
    const pool = poolOf(company, step.item);
    if (step.kind === 'added') {
      const paper = step.bill === null ? undefined : billOf.get(step.bill);
      const put = paper && judged.get(paper)?.tied?.items.get(step.item);
      if (!paper || !put) return;
      // What the seller paid an own company for them is no cost of the two.
      const slips = slipsOf(paper, step.item);
      const inside = sum(
        slips.flatMap((m) => {
          const one = carried.get(`${m.company} ${m.movement}`);
          return one ? [one.gain] : [];
        }),
      );
      const whole = -sum(
        slips.filter((m) => m.reverses === null).map((m) => BigInt(m.amount)),
      );
      const gain = share(put - (whole - inside), abs(BigInt(step.share)), put);
      const signed = BigInt(step.share) < 0n ? -gain : gain;
      const stays =
        BigInt(step.share) === 0n
          ? 0n
          : share(signed, abs(BigInt(step.stocked)), abs(BigInt(step.share)));
      pool.gain += stays;
      ends(
        company,
        { made: false, against: step.gone },
        step.day,
        signed - stays,
      );
      return;
    }
    const quantity = units(step.quantity);
    const id = `${company} ${step.movement}`;
    if (step.effect === 'mergeIn' || waiting.has(id)) {
      const key = step.effect === 'mergeIn' ? `${company} ${step.merged}` : id;
      pool.gain += waiting.get(key) ?? 0n;
      waiting.delete(key);
    } else if (step.reverses !== null) {
      const origin = `${company} ${step.reverses}`;
      const went = carried.get(origin);
      const arrival = byMovement.get(origin);
      if (went) {
        // Back in stock: it brings its own part, the last piece the rest.
        const before = share(went.gain, went.back, went.of);
        went.back += abs(quantity);
        const part = share(went.gain, went.back, went.of) - before;
        pool.gain += part;
        if (!travels(byMovement.get(origin)!))
          ends(company, byMovement.get(origin)!, step.day, -part);
      } else if (quantity < 0n && arrival && given.has(origin)) {
        pool.gain -= share(
          given.get(origin)!,
          abs(quantity),
          abs(units(arrival.quantity)),
        );
      } else if (quantity < 0n && sentBack.has(origin)) {
        // They leave at the cents of their arrival, and the added cost stays on
        // the rest: what they cost the seller went home, and is no cost of the
        // rest. Not when only one side says so: then it did not come home yet.
        const paper = sentBack.get(origin)!;
        const { away } = judged.get(paper)!.back.get(step.item)!;
        const key = `${paper.invoice} ${step.item}`;
        const before = sentOff.get(key) ?? 0n;
        const after = before + abs(quantity);
        sentOff.set(key, after);
        const cost = homeCost(paper, step.item);
        pool.gain += share(cost, after, away) - share(cost, before, away);
      }
    } else if (quantity < 0n) {
      const part =
        pool.quantity + quantity <= 0n
          ? pool.gain
          : share(pool.gain, -quantity, pool.quantity);
      pool.gain -= part;
      if (step.effect === 'mergeOut')
        waiting.set(`${company} ${step.merged}`, part);
      else {
        carried.set(id, { gain: part, back: 0n, of: -quantity });
        if (step.into !== null) {
          waiting.set(step.into, part);
          given.set(step.into, part);
        }
        if (!travels(step)) ends(company, step, step.day, part);
      }
    }
    pool.quantity += quantity;
    // None left, and a rest of the gain: no goods are there to hold it.
    if (pool.quantity === 0n && pool.gain !== 0n) {
      if (within(step.day)) loses(company, pool.gain);
      pool.gain = 0n;
    }
    passed.add(id);
  };
  // Every company's book in its own order. Two books are typed by two people:
  // the arrival may stand there before the slip that sent the goods.
  const books = [...Map.groupBy(steps, ({ company }) => company).values()].map(
    (all) => ({ all, next: 0 }),
  );
  for (let going = true; going;) {
    going = false;
    for (const book of books)
      while (book.next < book.all.length && !waits(book.all[book.next]!)) {
        happens(book.all[book.next]!);
        book.next += 1;
        going = true;
      }
  }
  const stuck = books.flatMap(({ all, next }) => all.slice(next, next + 1));
  if (stuck.length) {
    const circle = new Set(
      stuck.flatMap((one) => {
        const paper = paperOf(one);
        return paper ? [paper] : [];
      }),
    );
    // Only moves at cost wait for one another: no book can say that.
    if (!circle.size) throw new Error('goods wait for goods');
    return circle;
  }

  /** Whether goods of a paper can still be in stock, there or at an own company:
   * not once all of the item was used up as a cost. */
  const inStock = (paper: GoodsPaper) =>
    [
      ...new Set((putBy.get(paper) ?? []).map((a) => `${a.company} ${a.item}`)),
    ].some((key) => {
      const all = movesOf.get(key) ?? [];
      return (
        !all.length ||
        sum(all.map((m) => units(m.quantity))) !== 0n ||
        all.some(
          (m) =>
            m.quantity.startsWith('-') &&
            m.reverses === null &&
            // Goods sold on to an own company stand there now.
            (m.made || m.against?.class !== 'expense' || travels(m)),
        )
      );
    });

  /** Whether its goods were tied to it before this time, and in it their cost
   * was taken out of stock again while all of them were there. */
  const undone = (paper: GoodsPaper) => {
    const put = putBy.get(paper) ?? [];
    const now = put.filter(({ day }) => within(day));
    const of = (all: readonly GoodsPosted[]) =>
      sum(
        all
          .filter(({ day }) => within(day))
          .map(({ amount }) => BigInt(amount)),
      );
    return (
      now.length > 0 &&
      now.every((a) => BigInt(a.share) < 0n) &&
      put.every((a) => a.share === a.stocked) &&
      of(paper.sold) === of(paper.bought) &&
      !paper.kept.length &&
      [paper.sold, paper.bought].every((all) => all[0] && all[0].day < since) &&
      paper.goods.every((one) =>
        (bySlip.get(`${paper.seller} ${one.slip}`) ?? []).every(
          (m) => m.reverses !== null || m.day < since,
        ),
      ) &&
      judge(paper, since).tied !== null
    );
  };

  // Then the papers themselves, whole or not at all.
  const left: GoodsLeft[] = [];
  const returned: GoodsLeft[] = [];
  const stocked: GoodsStocked[] = [];
  const twice: GoodsStocked[] = [];
  for (const [paper, { tied, why, back: gone }] of judged) {
    const [sold, bought] = [paper.sold, paper.bought].map((all) =>
      all.filter(({ day }) => within(day)),
    ) as [GoodsPosted[], GoodsPosted[]];
    const put = (putBy.get(paper) ?? []).filter(({ day }) => within(day));
    const income = sum(sold.map(({ amount }) => BigInt(amount)));
    const cost =
      sum(bought.map(({ amount }) => BigInt(amount))) -
      sum(put.map((one) => BigInt(one.share)));
    const { seller, buyer, number, billNumber } = paper;
    const named = { seller, buyer, number, billNumber };
    const leave = (reason: GoodsWhy) => {
      if (income !== 0n || cost !== 0n)
        left.push({ ...named, why: reason, sold: income, bought: cost });
    };
    /** Neither a cost nor goods: it is too high there, and nobody can say it
     * better than in the line of the result for just that. */
    const kept = sum(
      paper.kept
        .filter(({ day }) => within(day))
        .map(({ amount }) => BigInt(amount)),
    );
    const takeWhole = () => {
      for (const one of sold) take(seller, one, -BigInt(one.amount));
      for (const one of bought) take(buyer, one, -BigInt(one.amount));
      for (const one of put)
        if (one.from) take(buyer, one.from, BigInt(one.share));
      loses(buyer, kept);
    };
    const costOf = (all: readonly GoodsMovement[]) => {
      for (const m of all)
        take(
          seller,
          m.reverses === null
            ? m.against!
            : byMovement.get(`${seller} ${m.reverses}`)!.against!,
          BigInt(m.amount),
        );
    };
    const slipsOfAll = paper.goods
      .filter(({ item }) => !tied || tied.items.has(item))
      .flatMap((one) => bySlip.get(`${seller} ${one.slip}`) ?? []);
    const went = slipsOfAll.filter(({ reverses }) => reverses === null);
    const came = slipsOfAll.filter(({ reverses }) => reverses !== null);
    // A credit goes out by itself, on its own day, whatever becomes of the rest.
    const parts = paper.credits
      .map((credit) => ({
        company: credit.side === 'seller' ? seller : buyer,
        side: credit.side,
        parts: creditParts(credit).filter(({ day }) => within(day)),
      }))
      .filter((one) => one.parts.length);
    const [took, gave] = (['buyer', 'seller'] as const).map((side) =>
      sum(
        parts
          .filter((one) => one.side === side)
          .flatMap((one) => one.parts.map(({ value }) => value)),
      ),
    ) as [bigint, bigint];
    if (
      gave === took &&
      parts.every((one) => one.parts.every(({ line }) => line))
    ) {
      for (const one of parts)
        for (const { line } of one.parts)
          take(one.company, line!, -BigInt(line!.amount));
    } else if (gave !== 0n || took !== 0n)
      left.push({ ...named, why: 'credited', sold: gave, bought: took });

    if (!tied) {
      // Of any time: a balance sheet holds what came before it.
      const amount = sum(
        (putBy.get(paper) ?? []).map((a) => BigInt(a.stocked)),
      );
      if (why !== null && amount !== 0n && inStock(paper))
        stocked.push({ ...named, amount });
      if (why !== null) leave(why);
      else if (undone(paper)) {
        // It was out while the goods were in stock; now it is a cost like any
        // other, and so is what the goods had cost the seller.
        takeWhole();
        for (const m of went) take(seller, m.against!, -BigInt(m.amount));
      } else if (income !== cost + kept) leave('halves');
      else {
        takeWhole();
        // Goods the buyer keeps as something else: what they cost is known, so
        // only the gain on them is what could not be taken out.
        if (
          kept > 0n &&
          !cost &&
          !came.length &&
          went.length &&
          went.every((m) => m.against && within(m.day)) &&
          sum(paper.goods.map(({ amount }) => BigInt(amount))) === income
        ) {
          costOf(went);
          loses(buyer, sum(went.map((m) => BigInt(m.amount))));
        }
      }
      continue;
    }
    // What came back has days of its own, and is taken out on those.
    for (const [item, { home, away }] of gone) {
      const homes = slipsOf(paper, item).filter((m) => m.reverses !== null);
      const cost = (all: readonly GoodsMovement[]) =>
        sum(all.map((m) => abs(BigInt(m.amount))));
      const now = homes.filter(({ day }) => within(day));
      if (home === away) {
        costOf(now);
        if (now.length)
          returned.push({
            ...named,
            why: 'returned',
            sold: cost(now),
            bought: 0n,
          });
        continue;
      }
      if (home) twice.push({ ...named, amount: cost(homes) });
      // Gone from the one and not at the other yet: no cost is too low by it.
      if (cost(now) !== 0n)
        left.push({ ...named, why: 'returned', sold: cost(now), bought: 0n });
    }
    const days = [
      ...paper.sold,
      ...paper.bought,
      ...paper.kept,
      ...(putBy.get(paper) ?? []),
      ...went,
    ].map(({ day }) => day);
    // Two halves in two times: each time has what it has, and it is said.
    if (!days.every(within)) {
      if (days.some(within)) leave('halves');
      continue;
    }
    // What is billed besides the goods has to be a cost there.
    if (income - sum([...tied.items.values()]) !== cost + kept) {
      leave('halves');
      continue;
    }
    takeWhole();
    costOf(went);
  }
  const held = new Map<string, bigint>();
  for (const [key, { gain }] of pools) {
    const company = key.split(' ')[0]!;
    held.set(company, (held.get(company) ?? 0n) + gain);
  }
  return {
    lostIn,
    stocked,
    twice,
    out: [...out.values()].filter(({ amount }) => amount !== 0n),
    held: [...held].flatMap(([company, amount]) =>
      amount === 0n ? [] : [{ company, amount }],
    ),
    lost,
    left,
    back: returned,
  };
}
