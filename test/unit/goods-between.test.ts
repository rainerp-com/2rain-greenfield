/**
 * TOGETHER-1, slice 2: the plan's figures and the cases of the design review,
 * in whole cents, on facts as the database gives them. What is expected is this
 * file's own arithmetic. North, South and West are invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  creditRest,
  goodsBetween,
  type GoodsAccount,
  type GoodsFacts,
  type GoodsLeft,
  type GoodsMovement,
  type GoodsPaper,
  type GoodsStep,
} from '../../packages/postgres-provider/src/goods-between.js';

const account = (
  account_id: string,
  kind: 'income' | 'expense',
): GoodsAccount => ({
  account_id,
  code: account_id,
  label: account_id,
  group: 'g',
  class: kind,
});
const SALES = account('sales', 'income');
const COST = account('cost', 'expense');
const BOUGHT = account('bought', 'expense');
const [OCT, NOV, DEC] = ['2026-10-10', '2026-11-10', '2026-12-10'];

/** A book of what happened, and the statements it makes together. */
function world() {
  const papers: GoodsPaper[] = [];
  const steps: GoodsStep[] = [];
  /** Result of the books by day, and what stands in stock, as posted. */
  const books: { day: string; result: bigint; stock: bigint }[] = [];
  let at = 0;
  const id = (kind: string) => `${kind}${String((at += 1))}`;
  const post = (day: string, result: number, stock: number) =>
    books.push({ day, result: BigInt(result), stock: BigInt(stock) });
  const moved = (
    one: Partial<GoodsMovement> &
      Pick<GoodsMovement, 'company' | 'quantity' | 'amount' | 'effect'>,
  ) => {
    const step = {
      kind: 'moved' as const,
      item: 'rope',
      movement: id('m'),
      line: id('line'),
      day: OCT,
      reverses: null,
      merged: null,
      made: false,
      against: null,
      into: null,
      ...one,
    };
    steps.push(step);
    return step;
  };
  const buy = (company: string, quantity: number, cents: number, day = OCT) => {
    post(day, 0, cents);
    return moved({
      company,
      quantity: String(quantity),
      amount: String(cents),
      effect: 'receive',
      day,
    });
  };
  const use = (
    company: string,
    quantity: number,
    cents: number,
    day = OCT,
    more: Partial<GoodsMovement> = {},
  ) => {
    post(day, -cents, -cents);
    return moved({
      company,
      quantity: String(-quantity),
      amount: String(-cents),
      effect: 'issue',
      day,
      against: COST,
      ...more,
    });
  };
  /** Sold outside: only its income is new here. */
  const earns = (cents: number, day = OCT) => post(day, cents, 0);
  /** One bills the other for goods, which go into stock there. */
  const sells = (
    [seller, buyer]: readonly [string, string],
    quantity: number,
    [cost, price]: readonly [number, number],
    {
      day = OCT,
      billed = day,
      service = 0,
      put = price,
      sent = day,
    }: {
      sent?: string;
      day?: string;
      billed?: string;
      service?: number;
      put?: number;
    } = {},
  ) => {
    const slip = use(seller, quantity, cost, sent);
    const arrival = buy(buyer, quantity, 0, billed);
    const bill = id('bill');
    const total = String(price + service);
    papers.push({
      invoice: id('invoice'),
      number: `INV-${String(papers.length + 1)}`,
      billNumber: `B-${String(papers.length + 1)}`,
      seller,
      buyer,
      bills: [bill],
      standing: [true, true],
      sold: [{ ...SALES, day, amount: total }],
      bought: [{ ...BOUGHT, day: billed, amount: total }],
      kept: [],
      goods: [
        {
          item: 'rope',
          slip: slip.line,
          quantity: String(quantity),
          amount: String(price),
        },
      ],
      credits: [],
    });
    earns(price + service, day);
    post(billed, -(price + service), 0);
    if (put) {
      steps.push({
        kind: 'added',
        company: buyer,
        item: 'rope',
        movement: arrival.movement,
        bill,
        day: billed,
        share: String(put),
        stocked: String(put),
        from: BOUGHT,
        gone: COST,
      });
      post(billed, put, put);
    }
    return { slip, arrival, paper: papers.at(-1)! };
  };
  /** A credit on the last paper: of a sale, or of a bill in its costs. */
  const credits = (
    side: 'seller' | 'buyer',
    cents: number,
    day = OCT,
    used: number | null = null,
  ) => {
    const paper = papers.at(-1)!;
    const of = side === 'seller' ? SALES : BOUGHT;
    post(day, side === 'seller' ? -cents : cents, 0);
    papers[papers.length - 1] = {
      ...paper,
      credits: [
        ...paper.credits,
        {
          side,
          used: used === null ? null : String(used),
          lines: [{ ...of, day, amount: String(-cents) }],
        },
      ],
    };
  };
  const facts = (): GoodsFacts => ({
    papers,
    steps,
    hidden: [],
  });
  /** Sales, cost, result and stock of all of them as one. */
  const together = (since: string, through: string, of = facts()) => {
    const answer = goodsBetween(of, since, through);
    const out = (kind: string) =>
      answer.out
        .filter(({ account: a }) => a.class === kind)
        .reduce((all, { amount }) => all + amount, 0n);
    const held = answer.held.reduce((all, { amount }) => all + amount, 0n);
    const inTime = books.filter(({ day }) => day >= since && day <= through);
    return {
      answer,
      income: Number(out('income')),
      cost: Number(out('expense')),
      lost: Number(answer.lost),
      result:
        Number(inTime.reduce((all, one) => all + one.result, 0n)) +
        Number(out('income') - out('expense') + answer.lost),
      stock:
        Number(
          books
            .filter(({ day }) => day <= through)
            .reduce((all, one) => all + one.stock, 0n),
        ) - Number(held),
    };
  };
  return {
    papers,
    steps,
    buy,
    use,
    earns,
    sells,
    moved,
    post,
    credits,
    facts,
    together,
  };
}
const TIME = ['2026-01-01', '2026-12-31'] as const;
const PAIR = ['North', 'South'] as const;

test('bought for 600.00, sold to South for 1,000.00', async (t) => {
  await t.test('all on its shelf: no sale, no result, stock 600.00', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const { income, cost, result, stock } = w.together(...TIME);
    assert.deepEqual(
      [income, cost, result, stock],
      [-1000_00, -600_00, 0, 600_00],
    );
  });
  await t.test('all sold for 1,300.00: the cost is 600.00', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.use('South', 10, 1000_00);
    w.earns(1300_00);
    const { result, stock, cost } = w.together(...TIME);
    // 600.00 of North and 400.00 of South leave the cost of 1,600.00.
    assert.deepEqual([cost, result, stock], [-1000_00, 700_00, 0]);
  });
  await t.test('half sold for 650.00: cost 300.00, stock 300.00', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.use('South', 5, 500_00);
    w.earns(650_00);
    const { result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock], [350_00, 300_00]);
  });
  await t.test('the last piece takes the last cents', () => {
    const w = world();
    w.buy('North', 3, 5_00);
    w.sells(PAIR, 3, [5_00, 6_00]);
    for (const cents of [2_00, 2_00, 2_00]) w.use('South', 1, cents);
    const { result, stock, answer } = w.together(...TIME);
    assert.deepEqual([result, stock], [-5_00, 0]);
    assert.deepEqual(answer.held, []);
  });
  await t.test(
    'South has the same from elsewhere: its share of the average',
    () => {
      const w = world();
      w.buy('North', 10, 600_00);
      w.buy('South', 10, 800_00);
      w.sells(PAIR, 10, [600_00, 1000_00]);
      w.use('South', 5, 450_00);
      const { result, stock } = w.together(...TIME);
      // 1,400.00 for 20: five cost 350.00.
      assert.deepEqual([result, stock], [-350_00, 1050_00]);
    },
  );
});

test('the gain travels with the goods', async (t) => {
  await t.test('South sells all of it back: stock 600.00, no cost', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.sells(['South', 'North'], 10, [1000_00, 1000_00]);
    const { result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock], [0, 600_00]);
  });
  await t.test('North had it from West, which paid 500.00', () => {
    const w = world();
    w.buy('West', 10, 500_00);
    w.sells(['West', 'North'], 10, [500_00, 600_00]);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const { result, stock, income } = w.together(...TIME);
    assert.deepEqual([income, result, stock], [-1600_00, 0, 500_00]);
    // Who may not read West has 600.00, and no word of it.
    const two = w.facts();
    const some = goodsBetween(
      {
        ...two,
        papers: two.papers.slice(1),
        steps: two.steps.filter(({ company }) => company !== 'West'),
      },
      ...TIME,
    );
    assert.deepEqual(
      some.held.map(({ amount }) => amount),
      [400_00n],
    );
    assert.deepEqual([some.left, some.lost], [[], 0n]);
  });
  await t.test('moved on to West at cost: still in the goods', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const there = 'mWest';
    w.moved({
      company: 'South',
      quantity: '-10',
      amount: '-100000',
      effect: 'adjustment',
      into: `West ${there}`,
    });
    w.moved({
      company: 'West',
      movement: there,
      quantity: '10',
      amount: '100000',
      effect: 'adjustment',
    });
    const { answer, result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock], [0, 600_00]);
    assert.deepEqual(answer.held, [{ company: 'West', amount: 400_00n }]);
  });
  await t.test('and moved back: all of it is South’s again', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const step = (
      company: string,
      movement: string,
      sign: string,
      reverses: string | null,
      into: string | null,
    ) =>
      w.moved({
        company,
        movement,
        quantity: `${sign}10`,
        amount: `${sign}100000`,
        effect: 'adjustment',
        reverses,
        into,
      });
    step('South', 'out', '-', null, 'West in');
    step('West', 'in', '', null, null);
    step('West', 'in back', '-', 'in', 'South out back');
    step('South', 'out back', '', 'out', null);
    const { answer, result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock, answer.lost], [0, 600_00, 0n]);
    assert.deepEqual(answer.held, [{ company: 'South', amount: 400_00n }]);
  });
  await t.test('made into something else: a line of its own', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.use('South', 10, 1000_00, OCT, { made: true });
    // What it was made into stands in stock for the same 1,000.00: 400.00 too
    // much, and the result says that it has it.
    w.post(OCT, 1000_00, 1000_00);
    const { income, lost, result, stock } = w.together(...TIME);
    assert.deepEqual(
      [income, lost, result, stock],
      [-1000_00, 400_00, 400_00, 1000_00],
    );
  });
  await t.test('a customer brings two of five back', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const sold = w.use('South', 5, 500_00);
    w.post(OCT, 200_00, 200_00);
    w.moved({
      company: 'South',
      quantity: '2',
      amount: '20000',
      effect: 'return',
      line: sold.line,
      reverses: sold.movement,
      against: COST,
    });
    const { result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock], [-180_00, 420_00]);
  });
});

test('the order in which two people type it', async (t) => {
  await t.test('the arrival stands there before the slip', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const late = w.steps.findIndex(
      (one) => one.kind === 'moved' && one.effect === 'issue',
    );
    w.steps.push(...w.steps.splice(late, 1));
    const { result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock], [0, 600_00]);
  });
  await t.test(
    'a circle that no order explains: named, nothing guessed',
    () => {
      const w = world();
      // Each is said to have had the goods from the other first.
      w.sells(PAIR, 10, [600_00, 1000_00]);
      w.sells(['South', 'North'], 10, [1000_00, 1100_00]);
      const sent = (one: GoodsStep) =>
        one.kind === 'moved' && one.effect === 'issue';
      const steps = [
        ...w.steps.filter((one) => !sent(one)),
        ...w.steps.filter(sent),
      ];
      const { out, held, left } = goodsBetween(
        { ...w.facts(), steps },
        ...TIME,
      );
      assert.deepEqual([out, held], [[], []]);
      assert.deepEqual(
        left.map(({ number, why }) => [number, why]),
        [
          ['INV-1', 'untied'],
          ['INV-2', 'untied'],
        ],
      );
    },
  );
});

/** Sold for 1,000.00 what cost 600.00; then four of the ten go back. */
const sentBack = ({
  home = OCT as string | null,
  away = OCT as string | null,
  credited = OCT,
  booked = credited as string | null,
  taken = 400_00,
} = {}) => {
  const w = world();
  w.buy('North', 10, 600_00);
  const { slip, arrival } = w.sells(PAIR, 10, [600_00, 1000_00]);
  // North credits 400.00, and South takes as much off its costs.
  w.credits('seller', 400_00, credited);
  if (booked !== null) w.credits('buyer', taken, booked);
  if (home !== null) {
    w.post(home, 240_00, 240_00);
    w.moved({
      company: 'North',
      quantity: '4',
      amount: '24000',
      effect: 'return',
      line: slip.line,
      reverses: slip.movement,
      against: COST,
      day: home,
    });
  }
  if (away !== null)
    // They leave South at the cents of their arrival, which had none.
    w.moved({
      company: 'South',
      quantity: '-4',
      amount: '0',
      effect: 'receive',
      reverses: arrival.movement,
      day: away,
    });
  return w;
};
const whys = ({ left }: { left: readonly GoodsLeft[] }) =>
  left.map(({ why, sold, bought }) => [why, sold, bought]);

test('goods sent back between the two', async (t) => {
  await t.test('on both sides: stock 600.00, and no result', () => {
    const { answer, ...of } = sentBack().together(...TIME);
    // Sales 1,000.00 - 400.00, costs 600.00 - 240.00 of North, -400.00 of South.
    assert.deepEqual(of, {
      income: -600_00,
      cost: -360_00 + 400_00,
      lost: 0,
      result: 0,
      stock: 600_00,
    });
    // 1,000.00 for six that cost North 360.00.
    assert.deepEqual(answer.held, [{ company: 'South', amount: 640_00n }]);
    assert.deepEqual(answer.left, []);
    assert.deepEqual(
      answer.back.map(({ number, sold }) => [number, sold]),
      [['INV-1', 240_00n]],
    );
  });
  await t.test('and the six that are left are sold: they cost 360.00', () => {
    const w = sentBack();
    w.use('South', 6, 1000_00);
    w.earns(900_00);
    const { result, stock, answer } = w.together(...TIME);
    assert.deepEqual([result, stock], [540_00, 240_00]);
    assert.deepEqual(answer.held, []);
  });
  await t.test('two were sold on before: the books and the goods agree', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    const { slip, arrival } = w.sells(PAIR, 10, [600_00, 1000_00]);
    w.use('South', 2, 200_00);
    // Three times two go back.
    for (const n of [1, 2, 3]) {
      w.post(OCT, 120_00, 120_00);
      w.moved({
        company: 'North',
        quantity: '2',
        amount: '12000',
        effect: 'return',
        line: slip.line,
        reverses: slip.movement,
        against: COST,
        movement: `home${String(n)}`,
      });
      w.moved({
        company: 'South',
        quantity: '-2',
        amount: '0',
        effect: 'receive',
        reverses: arrival.movement,
      });
    }
    w.credits('seller', 600_00);
    w.credits('buyer', 600_00);
    const { result, stock } = w.together(...TIME);
    // Two of them cost 120.00; the other eight are here for 480.00.
    assert.deepEqual([result, stock], [-120_00, 480_00]);
  });
  await t.test('North had them from West at a gain: at what West paid', () => {
    const w = world();
    w.buy('West', 10, 500_00);
    w.sells(['West', 'North'], 10, [500_00, 600_00]);
    const { slip, arrival } = w.sells(PAIR, 10, [600_00, 1000_00]);
    w.credits('seller', 400_00);
    w.credits('buyer', 400_00);
    w.post(OCT, 240_00, 240_00);
    w.moved({
      company: 'North',
      quantity: '4',
      amount: '24000',
      effect: 'return',
      line: slip.line,
      reverses: slip.movement,
      against: COST,
    });
    w.moved({
      company: 'South',
      quantity: '-4',
      amount: '0',
      effect: 'receive',
      reverses: arrival.movement,
    });
    const { result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock], [0, 500_00]);
  });
  await t.test('sold in October, sent back in November: each its own', () => {
    const w = sentBack({ home: NOV, away: NOV, credited: NOV });
    const october = w.together('2026-10-01', '2026-10-31');
    assert.deepEqual(
      [october.income, october.cost, october.result, october.stock],
      [-1000_00, -600_00, 0, 600_00],
    );
    const november = w.together('2026-11-01', '2026-11-30');
    // The credit of 400.00 on both sides and the 240.00 that came home.
    assert.deepEqual([november.income, november.cost], [400_00, 640_00]);
    assert.deepEqual([november.result, november.stock], [0, 600_00]);
    assert.deepEqual(november.answer.left, []);
  });
  await t.test('credited in one month, back in the next: both right', () => {
    const w = sentBack({ home: DEC, away: DEC, credited: NOV });
    for (const month of ['11', '12']) {
      const { answer, result, stock } = w.together(
        `2026-${month}-01`,
        `2026-${month}-30`,
      );
      assert.deepEqual([result, stock, whys(answer)], [0, 600_00, []], month);
    }
  });
  await t.test('home in November, gone in December: said with 240.00', () => {
    const w = sentBack({ home: NOV, away: DEC });
    const november = w.together('2026-11-01', '2026-11-30');
    assert.deepEqual([november.result, november.stock], [240_00, 840_00]);
    assert.deepEqual(whys(november.answer), [['returned', 240_00n, 0n]]);
    assert.deepEqual(
      november.answer.standing.twice.map(({ amount }) => amount),
      [240_00n],
    );
    const december = w.together('2026-12-01', '2026-12-31');
    assert.deepEqual([december.result, december.stock], [0, 600_00]);
    assert.deepEqual(december.answer.standing.twice, []);
    assert.equal(w.together(...TIME).result, 0);
  });
  await t.test('gone from South, not at North yet: no 0.00 is said', () => {
    const { answer, result, stock } = sentBack({ home: null }).together(
      ...TIME,
    );
    assert.deepEqual([result, stock], [0, 600_00]);
    assert.deepEqual([answer.left, answer.standing.twice], [[], []]);
  });
  await t.test('on one side only: the sale is out, the return is named', () => {
    const { answer, income, cost, stock, result } = sentBack({
      away: null,
      booked: null,
    }).together(...TIME);
    assert.deepEqual([income, cost], [-1000_00, -600_00]);
    // 240.00 that came home, and what South still says it has.
    assert.equal(stock, 240_00 + 600_00);
    assert.equal(result, -400_00 + 240_00);
    assert.deepEqual(whys(answer), [
      ['credited', 400_00n, 0n],
      ['returned', 240_00n, 0n],
    ]);
  });
  await t.test('what South was credited is not known: 400.00 is said', () => {
    const { answer, result, stock } = sentBack({ booked: null }).together(
      ...TIME,
    );
    assert.deepEqual([result, stock], [-400_00, 600_00]);
    assert.deepEqual(whys(answer), [['credited', 400_00n, 0n]]);
  });
});

test('credits are papers of their own', async (t) => {
  /** Sales to outsiders of 5,000.00, and 1,000.00 of work between the two. */
  const work = () => {
    const w = world();
    w.earns(5000_00);
    w.sells(PAIR, 0.5 as number, [0, 0], { service: 1000_00, put: 0 });
    return w;
  };
  const sales = 5000_00 + 1000_00;
  await t.test('work, all of it credited on both sides', () => {
    const w = work();
    w.credits('seller', 1000_00);
    w.credits('buyer', 1000_00);
    const { answer, income, cost, result } = w.together(...TIME);
    assert.deepEqual(
      [sales - 1000_00 + income, 0 + cost, result],
      [5000_00, 0, 5000_00],
    );
    assert.deepEqual(answer.left, []);
  });
  await t.test('booked by one side only, or for less: both amounts', () => {
    for (const taken of [null, 300_00]) {
      const w = work();
      w.credits('seller', 1000_00);
      if (taken !== null) w.credits('buyer', taken);
      const { answer, income, cost } = w.together(...TIME);
      assert.deepEqual([income, cost], [-1000_00, -1000_00]);
      assert.deepEqual(whys(answer), [
        ['credited', 1000_00n, BigInt(taken ?? 0)],
      ]);
    }
  });
  await t.test('in two months: each says its own, the year has both', () => {
    const w = work();
    w.credits('seller', 1000_00, NOV);
    w.credits('buyer', 1000_00, DEC);
    const said = (from: string, through: string) =>
      whys(w.together(from, through).answer);
    assert.deepEqual(said('2026-10-01', '2026-10-31'), []);
    assert.deepEqual(said('2026-11-01', '2026-11-30'), [
      ['credited', 1000_00n, 0n],
    ]);
    assert.deepEqual(said('2026-12-01', '2026-12-31'), [
      ['credited', 0n, 1000_00n],
    ]);
    assert.deepEqual(said(...TIME), []);
  });
  await t.test('used on another bill too: this paper’s part goes', () => {
    const w = work();
    w.credits('seller', 300_00);
    w.credits('buyer', 500_00, OCT, 300_00);
    const { answer, income, cost } = w.together(...TIME);
    assert.deepEqual([income, cost], [-1000_00 + 300_00, -1000_00 + 300_00]);
    assert.deepEqual(answer.left, []);
  });
  await t.test('a lower price for goods that stay: stock 600.00', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.credits('seller', 100_00);
    w.credits('buyer', 100_00);
    const { result, stock, answer } = w.together(...TIME);
    assert.deepEqual([result, stock, answer.left], [0, 600_00, []]);
  });
});

test('a credit that names no paper: what of it is used on none', () => {
  const line = (day: string, cents: number) => ({
    ...BOUGHT,
    day,
    amount: String(cents),
  });
  const rest = (used: string | null, ...lines: ReturnType<typeof line>[]) =>
    creditRest({ side: 'buyer', used, lines }).map(({ day, value }) => [
      day,
      value,
    ]);
  assert.deepEqual(rest('0', line(NOV, -400_00)), [[NOV, 400_00n]]);
  assert.deepEqual(rest('10000', line(NOV, -400_00)), [[NOV, 300_00n]]);
  assert.deepEqual(rest('40000', line(NOV, -400_00)), []);
  // Booked in November and taken back in December: each month its own.
  assert.deepEqual(rest('0', line(NOV, -400_00), line(DEC, 400_00)), [
    [NOV, 400_00n],
    [DEC, -400_00n],
  ]);
  // A draft posted nothing.
  assert.deepEqual(rest('0'), []);
});

test('all goods go back the ordinary way: the added cost first', async (t) => {
  const undo = (day: string, home = true) => {
    const w = world();
    w.buy('North', 10, 600_00);
    const { slip, arrival, paper } = w.sells(PAIR, 10, [600_00, 1000_00]);
    const added = w.steps.at(-1) as Extract<GoodsStep, { kind: 'added' }>;
    w.steps.push({ ...added, day, share: '-100000', stocked: '-100000' });
    w.post(day, -1000_00, -1000_00);
    if (home) {
      w.moved({
        company: 'South',
        quantity: '-10',
        amount: '0',
        effect: 'receive',
        reverses: arrival.movement,
        day,
      });
      w.post(day, 600_00, 600_00);
      w.moved({
        company: 'North',
        quantity: '10',
        amount: '60000',
        effect: 'return',
        line: slip.line,
        reverses: slip.movement,
        against: COST,
        day,
      });
    }
    return { w, paper };
  };
  await t.test('in one month: nothing is left of it', () => {
    const { w } = undo(OCT);
    w.credits('seller', 1000_00);
    w.credits('buyer', 1000_00);
    const { answer, income, result, stock } = w.together(...TIME);
    assert.deepEqual([income, result, stock], [0, 0, 600_00]);
    assert.deepEqual(answer.left, []);
  });
  await t.test('a month later: both months are right', () => {
    const { w } = undo(NOV);
    w.credits('seller', 1000_00, NOV);
    w.credits('buyer', 1000_00, NOV);
    for (const month of ['10', '11']) {
      const { answer, result, stock } = w.together(
        `2026-${month}-01`,
        `2026-${month}-30`,
      );
      assert.deepEqual([result, stock, answer.left], [0, 600_00, []], month);
    }
  });
  await t.test('both papers voided a month later: 0.00 as well', () => {
    const { w, paper } = undo(NOV);
    w.papers[0] = {
      ...paper,
      standing: [false, false],
      sold: [...paper.sold, { ...SALES, day: NOV, amount: '-100000' }],
      bought: [...paper.bought, { ...BOUGHT, day: NOV, amount: '-100000' }],
    };
    w.post(NOV, -1000_00 + 1000_00, 0);
    const { answer, income, cost, result, stock } = w.together(
      '2026-11-01',
      '2026-11-30',
    );
    assert.deepEqual([income, cost, result], [1000_00, 600_00, 0]);
    assert.deepEqual([stock, answer.left], [600_00, []]);
  });
  await t.test('only the cost is taken out again: then it is a cost', () => {
    const { w } = undo(NOV, false);
    const { answer, result, stock } = w.together('2026-11-01', '2026-11-30');
    assert.deepEqual([result, stock, answer.left], [-600_00, 0, []]);
  });
  await t.test('six stay, and 600.00 is added for them again', () => {
    const w = sentBack();
    const added = w.steps.find((one) => one.kind === 'added')!;
    for (const cents of ['-100000', '60000']) {
      w.steps.push({ ...added, share: cents, stocked: cents });
      w.post(OCT, Number(cents), Number(cents));
    }
    const { answer, result, stock } = w.together(...TIME);
    assert.deepEqual([result, stock, answer.left], [0, 600_00, []]);
  });
});

test('a balance sheet holds what came before its time', async (t) => {
  const JANUARY = ['2027-01-01', '2027-01-31'] as const;
  await t.test('billed by hand, and the cost added to stock', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    const { paper } = w.sells(PAIR, 10, [600_00, 1000_00]);
    w.papers[0] = { ...paper, goods: [] };
    const { answer, stock } = w.together(...JANUARY);
    assert.deepEqual([stock, answer.left], [1000_00, []]);
    assert.deepEqual(
      answer.standing.stocked.map(({ number, amount }) => [number, amount]),
      [['INV-1', 1000_00n]],
    );
    // Once all of it is used up as a cost, no stock is too high.
    w.use('South', 10, 1000_00, DEC);
    assert.deepEqual(w.together(...JANUARY).answer.standing.stocked, []);
  });
  /** The first paper was typed by hand; what comes after it is tied. */
  const typedByHand = (w: ReturnType<typeof world>) => {
    w.papers[0] = { ...w.papers[0]!, goods: [] };
    const { answer, stock } = w.together(...JANUARY);
    return {
      stock,
      left: answer.left,
      said: answer.standing.stocked.map(({ number, amount }) => [
        number,
        amount,
      ]),
    };
  };
  await t.test('billed by hand, then all of it sold back: said', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00], { day: DEC });
    w.sells(['South', 'North'], 10, [1000_00, 1000_00], { day: DEC });
    // 600.00 is right.
    assert.deepEqual(typedByHand(w), {
      stock: 1000_00,
      left: [],
      said: [['INV-1', 1000_00n]],
    });
  });
  await t.test('billed by hand, then sold on to West: said', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00], { day: DEC });
    w.sells(['South', 'West'], 10, [1000_00, 1200_00], { day: DEC });
    // 200.00 of South is out; 600.00 is right.
    assert.deepEqual(typedByHand(w), {
      stock: 1000_00,
      left: [],
      said: [['INV-1', 1000_00n]],
    });
  });
  await t.test('made into something else: 400.00, in any time after', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.use('South', 10, 1000_00, OCT, { made: true });
    const { answer, lost } = w.together(...JANUARY);
    assert.equal(lost, 0);
    assert.deepEqual([...answer.standing.lost], [['South', 400_00n]]);
  });
  await t.test('what the goods cost may not be read', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const { answer } = w.together(...JANUARY, {
      ...w.facts(),
      hidden: ['North'],
    });
    assert.deepEqual(
      answer.standing.stocked.map(({ amount }) => amount),
      [1000_00n],
    );
  });
});

test('neither a cost nor goods over there', async (t) => {
  const keeps = (goods: boolean) => {
    const w = world();
    w.buy('North', 10, 600_00);
    const { paper } = w.sells(PAIR, 10, [600_00, 1000_00], { put: 0 });
    // South books it as something it keeps: 1,000.00 of cost is an asset.
    w.post(OCT, 1000_00, 1000_00);
    w.papers[0] = {
      ...paper,
      bought: [],
      kept: [{ day: OCT, amount: '100000' }],
      ...(!goods && { goods: [] }),
    };
    return w.together(...TIME);
  };
  await t.test('goods: sales and cost go, the gain of 400.00 is told', () => {
    const { income, cost, lost, result, stock } = keeps(true);
    assert.deepEqual([income, cost, lost], [-1000_00, -600_00, 400_00]);
    assert.deepEqual([result, stock], [400_00, 1000_00]);
  });
  await t.test('work: the sale goes, and all of it is told', () => {
    const { income, cost, lost, result } = keeps(false);
    assert.deepEqual(
      [income, cost, lost, result],
      [-1000_00, 0, 1000_00, 400_00],
    );
  });
});

test('the cost is added after a part was sold: 160.00 of 400.00 is gone', () => {
  const w = world();
  w.buy('North', 10, 600_00);
  w.sells(PAIR, 10, [600_00, 1000_00]);
  const added = w.steps.pop() as Extract<GoodsStep, { kind: 'added' }>;
  // Four leave at nothing; then the 1,000.00 comes: 400.00 of it is a cost.
  w.use('South', 4, 0);
  w.steps.push({ ...added, stocked: '60000' });
  w.post(OCT, -400_00, -400_00);
  const { answer, result, stock } = w.together(...TIME);
  assert.deepEqual(answer.held, [{ company: 'South', amount: 240_00n }]);
  assert.deepEqual([result, stock], [-240_00, 360_00]);
});

test('earlier times', async (t) => {
  await t.test('sold in October, sold on in November', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.use('South', 10, 1000_00, NOV);
    w.earns(1300_00, NOV);
    const october = w.together('2026-10-01', '2026-10-31');
    assert.deepEqual([october.result, october.stock], [0, 600_00]);
    const november = w.together('2026-11-01', '2026-11-30');
    assert.deepEqual(
      [november.income, november.cost, november.result, november.stock],
      [0, -400_00, 700_00, 0],
    );
    assert.deepEqual(november.answer.left, []);
  });
  await t.test('a gain that left in October is no news in November', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    w.use('South', 5, 500_00);
    const november = w.together('2026-11-01', '2026-11-30');
    assert.deepEqual([november.result, november.stock], [0, 300_00]);
  });
  await t.test('sent in October, billed in November: both are said', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00], { sent: OCT, day: NOV });
    const { answer, stock } = w.together('2026-11-01', '2026-11-30');
    assert.deepEqual(answer.out, []);
    assert.deepEqual(
      answer.left.map(({ why, sold }) => [why, sold]),
      [['halves', 1000_00n]],
    );
    assert.equal(stock, 600_00);
    assert.equal(w.together(...TIME).result, 0);
  });
  await t.test('billed in October, in the books of South in November', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00], { billed: NOV });
    const october = w.together('2026-10-01', '2026-10-31', {
      ...w.facts(),
      papers: w.papers.map((one) => ({ ...one, standing: [true, false] })),
    });
    assert.deepEqual(october.answer.out, []);
    assert.deepEqual(
      october.answer.left.map(({ why, sold, bought }) => [why, sold, bought]),
      [['halves', 1000_00n, 0n]],
    );
    // The stock is right on its last day; the year has it all.
    const november = w.together('2026-11-01', '2026-11-30');
    assert.deepEqual(
      [november.answer.out, november.result, november.stock],
      [[], 0, 600_00],
    );
    const year = w.together(...TIME);
    assert.deepEqual([year.result, year.stock], [0, 600_00]);
  });
});

test('nothing is taken out by halves', async (t) => {
  await t.test('work, no goods: income and cost, and the result stays', () => {
    const w = world();
    w.sells(PAIR, 0.5 as number, [0, 0], { service: 300_00 });
    const { income, cost, result } = w.together(...TIME);
    assert.deepEqual([income, cost, result], [-300_00, -300_00, 0]);
  });
  await t.test('goods and work on one invoice', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00], { service: 50_00 });
    const { income, cost, result, stock } = w.together(...TIME);
    assert.deepEqual(
      [income, cost, result, stock],
      [-1050_00, -650_00, 0, 600_00],
    );
  });
  await t.test('only a part was put into stock: named, nothing out', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00], { put: 700_00 });
    const { answer } = w.together(...TIME);
    assert.deepEqual([answer.out, answer.held], [[], []]);
    assert.deepEqual(
      answer.left.map(({ why, sold, bought }) => [why, sold, bought]),
      [['untied', 1000_00n, 300_00n]],
    );
  });
  await t.test('a slip that nobody can find, or a cost not to be read', () => {
    const w = world();
    w.buy('North', 10, 600_00);
    w.sells(PAIR, 10, [600_00, 1000_00]);
    const all = w.facts();
    const [paper] = all.papers;
    const why = (of: GoodsFacts) => {
      const { out, held, left } = goodsBetween(of, ...TIME);
      assert.deepEqual([out, held], [[], []]);
      return left.map((one) => one.why);
    };
    assert.deepEqual(why({ ...all, papers: [{ ...paper!, goods: [] }] }), [
      'untied',
    ]);
    assert.deepEqual(why({ ...all, hidden: ['North'] }), ['cost']);
  });
});
