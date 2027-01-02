/**
 * PICK-2: money used on an open paper, as choices, held against the act as it is.
 * On PostgreSQL, through the gateway that a person presses at.
 * 1. Every way, with the shown boxes alone, a part first and then the rest: what
 *    the blocks say will stand there is what today's press wrote, and so is what
 *    was pressed after the blocks said it.
 * 2. Each must left out, and each thing that cannot be: both refuse it by the
 *    same code, and no row is written.
 * 3. Presses from a fixed seed, one after another: the same rows, the same no.
 * 4. Two companies with the same numbers: one never changes the other.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { USES_AT_MOST } from '../../packages/canonical-model/src/paper-money-behavior.js';
import { WRITE_OFF_REFUSALS } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld, type Run } from '../helpers/config-world.js';
import {
  ALL_WAYS,
  paperMoneyDesign,
  paperMoneyWorld,
  WAYS,
  type Ends,
  type Press,
  type Source,
  type Uses,
  type Way,
} from '../helpers/paper-money-world.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** The days that have a rate, each with another one. */
const RATES = {
  USD: [
    ['2026-06-01', '1.3527'],
    ['2026-06-03', '1.3655'],
    ['2026-06-05', '1.3412'],
  ],
  EUR: [
    ['2026-06-01', '1.5'],
    ['2026-06-03', '1.61'],
    ['2026-06-05', '1.45'],
  ],
} as const;
const [FIRST, SECOND, THIRD] = ['2026-06-01', '2026-06-03', '2026-06-05'];
type World = Awaited<ReturnType<typeof paperMoneyWorld>>;

/** What a person reads where the engine says it in a sentence of its own. */
const IN_WORDS: Readonly<Record<string, readonly string[]>> = {
  journals: [WRITE_OFF_REFUSALS.right],
  amount: ['only ', ' of what it billed is left to credit'],
};
const agrees = (
  said: string,
  { code, value }: { code: string; value: string },
) =>
  code === SAID
    ? said.startsWith(`${SAID}: `) &&
      (IN_WORDS[value] ?? [value]).every((words) => said.includes(words))
    : said.startsWith(`${code}: `) ||
      said.endsWith(`: ${code}`) ||
      said.includes(`: ${code}: `);

test(
  'money used by the blocks stands where the press of today puts it',
  { timeout: 900_000 },
  async (t) => {
    const design = paperMoneyDesign();
    await withConfigWorld(
      'paper-money',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperMoneyWorld(at, design);
        /** Both twins, press after press, and what came of each. */
        const both = async (source: Source, presses: readonly Uses[]) => {
          const [one, other] = [await w.write(source), await w.write(source)];
          const all = [];
          for (const uses of presses) {
            const words = JSON.stringify([source, uses]);
            const today = await w.today(one, uses);
            const blocks = await w.blocks(other, uses);
            if (blocks.refused) {
              assert.ok(
                agrees(today.said, blocks.refused),
                `${today.said} / ${JSON.stringify(blocks.refused)}: ${words}`,
              );
              assert.deepEqual(today.stands.uses, [], words);
              assert.deepEqual(today.stands.entries, [], words);
            } else {
              assert.equal(today.said, 'succeeded', words);
              assert.equal(blocks.said, 'succeeded', words);
              assert.deepEqual(blocks.stands, today.stands, words);
              assert.deepEqual(blocks.planned, blocks.stands, words);
            }
            all.push({ today, blocks });
          }
          return all;
        };
        const pressed = { press: 0, entries: 0 };
        /** A part of it, and then the rest, on one paper and on three. */
        const everyWay = async (currency: string) => {
          const papers = [
            { amounts: ['40.05', '20'], day: FIRST },
            { amounts: ['33.33'], day: SECOND },
            { amounts: ['10'], day: FIRST },
          ];
          const one: readonly Uses[] = [[[0, '20.01']], [[0, '40.04']]];
          const several: readonly Uses[] = [
            [
              [0, '11.11'],
              [1, '20.02'],
            ],
            [
              [2, '10'],
              [1, '13.31'],
              [0, '5.61'],
            ],
          ];
          for (const way of ALL_WAYS)
            for (const [presses, some] of [
              [one, 1],
              [several, 3],
            ] as const)
              for (const { today } of await both(
                {
                  ...{ way, currency, papers: papers.slice(0, some) },
                  money: { amount: '60.05', day: THIRD },
                },
                presses,
              )) {
                pressed.press++;
                pressed.entries += today.stands.entries.length;
              }
        };

        // ------------------------------------------------- before the books begin
        const early: Partial<Record<Way, Ends>> = {};
        await t.test('every way, in no books yet', async () => {
          await everyWay('EUR');
          assert.deepEqual(pressed, { press: 20, entries: 0 });
          for (const way of ['oil_uses', 'wick_uses'] as const)
            early[way] = await w.write({
              way,
              money: { amount: '5', day: FIRST },
              papers: [{ amounts: ['5'], day: FIRST }],
            });
        });
        await w.begin(COMPANY, '2026-01-01');
        await t.test('every way, in the money of the books', async () => {
          await everyWay('CAD');
          assert.deepEqual(pressed, { press: 40, entries: 0 });
        });
        await w.abroad(COMPANY, RATES);
        await t.test(
          'every way, in another currency: what is gained or lost is booked',
          async () => {
            await everyWay('USD');
            assert.equal(pressed.press, 60);
            // A credit takes the rate of its paper: on that one nothing differs.
            assert.equal(pressed.entries, 16);
          },
        );

        // ------------------------------------------------------ what cannot be
        await t.test(
          'what the act writes is known, table by table',
          async () => {
            const ends = await w.write({
              ...{ way: 'wick_uses', currency: 'USD' },
              money: { amount: '90', day: THIRD },
              papers: [{ amounts: ['100'], day: FIRST }],
            });
            const grown = await w.wholeList(() => w.today(ends, [[0, '50']]));
            assert.equal(grown, 12);
          },
        );
        const refused = new Map<string, number>();
        /** Said by both, by this code, and not a row is there that was not. */
        const no = async (
          what: string,
          ends: Pick<Ends, 'way' | 'company'>,
          asked: Press,
          code: string,
          value: string,
          who?: Run,
        ) => {
          const before = await w.counted();
          const said = await w.pressUse(ends, asked, who);
          const plan = await w.planOf(ends, asked, !who);
          assert.ok('refused' in plan, `${what}: the blocks let it go`);
          assert.deepEqual(plan.refused, { code, value }, what);
          assert.ok(agrees(said, plan.refused), `${what}: ${said}`);
          assert.deepEqual(
            [...(await w.counted())].filter(([at, n]) => before.get(at) !== n),
            [],
            `${what}: a row was written`,
          );
          refused.set(code, (refused.get(code) ?? 0) + 1);
        };
        await t.test('each must left out, and each thing that cannot be', () =>
          refusals(w, no, early),
        );

        // ----------------------------------------------------- from a fixed seed
        const drawn = { made: 0, refused: 0, entries: 0, gains: 0, losses: 0 };
        await t.test(
          'presses from a fixed seed: the same rows, the same no',
          async () => {
            for (const { source, presses } of casesOf(28))
              for (const { today, blocks } of await both(source, presses)) {
                if (blocks.refused) {
                  drawn.refused++;
                  continue;
                }
                drawn.made++;
                drawn.entries += today.stands.entries.length;
                const results = JSON.stringify(today.stands.uses);
                drawn.gains += results.split('"result":"7100"').length - 1;
                drawn.losses += results.split('"result":"7200"').length - 1;
              }
            assert.ok(drawn.made >= 45, JSON.stringify(drawn));
            assert.ok(drawn.refused >= 8, JSON.stringify(drawn));
            assert.ok(drawn.gains >= 10, JSON.stringify(drawn));
            assert.ok(drawn.losses >= 10, JSON.stringify(drawn));
          },
        );

        await t.test(
          'a day that is closed: the difference goes to the next one',
          async () => {
            const source: Source = {
              ...{ way: 'oil_uses', currency: 'EUR' },
              money: { amount: '90', day: THIRD },
              papers: [{ amounts: ['100'], day: FIRST }],
            };
            const { today } = await w.readBooks(COMPANY);
            for (const [through, day] of [
              ['2026-06-04', THIRD],
              [THIRD, '2026-06-06'],
              ['2026-06-30', '2026-07-01'],
              [dayFrom(today, -1), today],
            ] as const) {
              const ends = await w.write(source);
              await w.close(COMPANY, through);
              const made = await w.blocks(ends, [[0, '50']]);
              await w.close(COMPANY, null);
              assert.equal(made.said, 'succeeded', `${through}: ${made.said}`);
              assert.deepEqual(made.planned, made.stands, through);
              assert.equal(made.stands.entries[0]!.day, day);
            }
          },
        );

        // -------------------------------------------------------- two companies
        await t.test('two companies with the same numbers', async () => {
          const other = await w.anotherCompany();
          await w.begin(other, '2026-01-01');
          const source: Source = {
            ...{ way: 'wick_uses', money: { amount: '8', day: SECOND } },
            papers: [{ amounts: ['5'], day: FIRST }],
          };
          const here = await w.write(source);
          const there = await w.write({ ...source, company: other });
          await no(
            'a paper of another company',
            here,
            {
              money: here.money,
              uses: [{ paper: there.papers[0]!, amount: '1' }],
            },
            'openItem.companyMismatch',
            'paper',
          );
          const theirs = await w.rowsOf(other);
          const made = await w.blocks(here, [[0, '3']]);
          assert.equal(made.said, 'succeeded');
          assert.deepEqual(made.planned, made.stands);
          assert.deepEqual(await w.rowsOf(other), theirs);
          const ours = await w.rowsOf(COMPANY);
          const again = await w.blocks(there, [[0, '3']]);
          assert.equal(again.said, 'succeeded');
          assert.deepEqual(again.stands, made.stands);
          assert.deepEqual(again.planned, again.stands);
          assert.deepEqual(await w.rowsOf(COMPANY), ours);
        });
        assert.deepEqual(await w.unbalanced(), []);
        t.diagnostic(
          `pressed: ${JSON.stringify(pressed)}, refused: ${JSON.stringify([...refused])}, drawn: ${JSON.stringify(drawn)}`,
        );
      },
    );
  },
);

const dayFrom = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
type No = (
  what: string,
  ends: Pick<Ends, 'way' | 'company'>,
  asked: Press,
  code: string,
  value: string,
  who?: Run,
) => Promise<void>;
async function refusals(
  w: World,
  no: No,
  early: Partial<Record<Way, Ends>>,
): Promise<void> {
  const INVALID = 'openItem.invalidOperation';
  for (const way of ALL_WAYS) {
    const { paper: bill, party } = WAYS[way];
    const ends = await w.write({
      way,
      money: { amount: '9', day: SECOND },
      papers: [
        { amounts: ['10'], day: FIRST },
        { amounts: ['8'], day: FIRST },
      ],
    });
    const { money } = ends;
    const [one, two] = ends.papers as [string, string];
    const on = (
      what: string,
      uses: Press['uses'],
      code: string,
      value: string,
      of: string | undefined = money,
    ) => no(`${way}, ${what}`, ends, { money: of, uses }, code, value);
    // The musts.
    await on('no paper', [{ amount: '1' }], INVALID, 'paper');
    await on('no amount', [{ paper: one }], INVALID, 'amount');
    await on('nothing at all', [], INVALID, 'paper');
    await no(
      `${way}, no money`,
      ends,
      { uses: [{ paper: one, amount: '1' }] },
      'MALFORMED_SEMANTIC_OPERATION_REQUEST',
      'money',
    );
    // Amounts.
    for (const amount of ['-1', 'x', '01', '1.'])
      await on(amount, [{ paper: one, amount }], INVALID, 'amount');
    for (const amount of ['0', '0.00', '0.001', '1.005'])
      await on(
        amount,
        [{ paper: one, amount }],
        'openItem.amountInvalid',
        'amount',
      );
    await on(
      'more than the paper',
      [{ paper: two, amount: '8.01' }],
      'openItem.exceedsBalance',
      'amount',
    );
    await on(
      'more than the money',
      [
        { paper: one, amount: '5' },
        { paper: two, amount: '4.01' },
      ],
      'openItem.exceedsBalance',
      'amount',
    );
    await on(
      'one paper twice',
      [
        { paper: one, amount: '1' },
        { paper: one, amount: '2' },
      ],
      'openItem.duplicateLine',
      'paper',
    );
    await on(
      'too many',
      Array.from({ length: USES_AT_MOST + 1 }, () => ({
        ...{ paper: crypto.randomUUID(), amount: '1' },
      })),
      INVALID,
      'amount',
    );
    // What is not there, or not open.
    const gone = crypto.randomUUID();
    await on(
      'no such paper',
      [{ paper: gone, amount: '1' }],
      'openItem.recordMissing',
      'paper',
    );
    await on(
      'no such money',
      [{ paper: one, amount: '1' }],
      'openItem.recordMissing',
      'money',
      gone,
    );
    const of = await w.party(party, COMPANY);
    const draft = await w.paper(bill, COMPANY, of, {
      ...{ day: FIRST, amounts: ['5'], issue: false },
    });
    await on(
      'a draft',
      [{ paper: draft, amount: '1' }],
      'openItem.targetNotOpen',
      'paper',
    );
    const dead = await w.paper(bill, COMPANY, of, {
      ...{ day: FIRST, amounts: ['5'] },
    });
    assert.equal(await w.act(bill, 'void', dead, COMPANY), 'succeeded');
    await on(
      'one that is void',
      // Of two, the first that is wrong is told, and nothing is used of either.
      [
        { paper: one, amount: '1' },
        { paper: dead, amount: '1' },
      ],
      'openItem.targetNotOpen',
      'paper',
    );
    const dollars = await w.paper(bill, COMPANY, of, {
      ...{ day: FIRST, amounts: ['5'], currency: 'USD' },
    });
    await on(
      'another currency',
      [{ paper: dollars, amount: '1' }],
      'openItem.currencyMismatch',
      'paper',
    );
    w.another();
    const theirs = await w.paper(
      ...([bill, COMPANY, await w.party(party, COMPANY)] as const),
      { day: FIRST, amounts: ['5'] },
    );
    await on(
      'of somebody else',
      [{ paper: theirs, amount: '1' }],
      'openItem.counterpartyMismatch',
      'paper',
    );
    // All of the money used: there is nothing left to give.
    const spent = await w.today(ends, [[0, '9']]);
    assert.equal(spent.said, 'succeeded');
    await on(
      'money that is used up',
      [{ paper: two, amount: '1' }],
      'openItem.sourceNotOpen',
      'money',
    );
    assert.equal((await w.readPaper(way, 'money', money))!.stage, 'settled');
  }
  // In the books on one side alone, whichever it is.
  for (const way of ['oil_uses', 'wick_uses'] as const) {
    const old = early[way]!;
    w.another();
    const of = (await w.readPaper(way, 'money', old.money))!.party;
    const late = await w.paper(WAYS[way].paper, COMPANY, of, {
      ...{ day: FIRST, amounts: ['5'] },
    });
    await no(
      `${way}, one from before the books`,
      old,
      { money: old.money, uses: [{ paper: late, amount: '1' }] },
      'openItemPost.carryInRequired',
      'paper',
    );
  }
  await creditsAndRights(w, no);
}

/** Credits against what was billed, the right to write off, retired accounts. */
async function creditsAndRights(w: World, no: No): Promise<void> {
  const OVER = ['amount', SAID] as const;
  // A credit of 6 that names the first paper counts there whole, unused.
  for (const way of ['oil_credits_uses', 'wick_credits_uses'] as const) {
    const papers = [
      { amounts: ['10'], day: FIRST },
      { amounts: ['10'], day: FIRST },
    ];
    const first = await w.write({
      ...{ way, papers, money: { amount: '6', day: FIRST } },
    });
    const second = await w.write({
      ...{ way, papers, money: { amount: '9', day: FIRST } },
    });
    const other = { ...second, papers: first.papers };
    await no(
      `${way}, more than is left of what was billed`,
      second,
      {
        money: second.money,
        uses: [{ paper: first.papers[0]!, amount: '4.01' }],
      },
      OVER[1],
      OVER[0],
    );
    // To the cent it goes, and its own credit is used there all the same.
    for (const [ends, uses] of [
      [other, [[0, '4']]],
      [first, [[0, '6']]],
      [other, [[1, '5']]],
    ] as const) {
      const made = await w.blocks(ends, uses);
      assert.equal(made.said, 'succeeded', JSON.stringify(uses));
      assert.deepEqual(made.planned, made.stands);
    }
  }
  const lost = await w.write({
    ...{ way: 'wick_lost_uses', money: { amount: '5', day: FIRST } },
    papers: [{ amounts: ['5'], day: FIRST }],
  });
  await no(
    'somebody who may post no journal',
    lost,
    { money: lost.money, uses: [{ paper: lost.papers[0]!, amount: '5' }] },
    SAID,
    'journals',
    await w.noJournals(),
  );
  // Only the account that the difference goes to has to be in use.
  for (const [day, used, spare] of [
    [SECOND, '7100', '7200'],
    [THIRD, '7200', '7100'],
  ] as const) {
    const ends = await w.write({
      ...{ way: 'wick_uses', currency: 'USD', money: { amount: '90', day } },
      papers: [{ amounts: ['100'], day: FIRST }],
    });
    const uses = [{ paper: ends.papers[0]!, amount: '50' }];
    await w.inUse(COMPANY, used, false);
    await no(
      `account ${used} is no longer in use`,
      ends,
      { money: ends.money, uses },
      'ledger.accountInactive',
      'accounts',
    );
    await w.inUse(COMPANY, used, true);
    await w.inUse(COMPANY, spare, false);
    const made = await w.blocks(ends, [[0, '50']]);
    await w.inUse(COMPANY, spare, true);
    assert.equal(made.said, 'succeeded');
    assert.deepEqual(made.planned, made.stands);
  }
}

/** Papers and presses from a fixed seed: amounts at the edge of a cent, parts,
 * the whole, a cent too much and nothing, on one paper or several. */
function casesOf(
  count: number,
): readonly { readonly source: Source; readonly presses: readonly Uses[] }[] {
  let seed = 451;
  const dice = <T>(some: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return some[Math.floor((seed / 2 ** 32) * some.length)]!;
  };
  const SIZES = [
    '0.01',
    '0.02',
    '0.03',
    '1',
    '33.33',
    '66.67',
    '100',
    '999.99',
  ];
  const words = (cents: bigint) => {
    const text = String(cents).padStart(3, '0');
    return (
      `${text.slice(0, -2)}.${text.slice(-2)}`.replace(/\.?0+$/u, '') || '0'
    );
  };
  const centsOf = (amount: string) => {
    const [whole, back = ''] = amount.split('.');
    return BigInt(whole! + back.padEnd(2, '0'));
  };
  const days = [FIRST!, SECOND!, THIRD!];
  return Array.from({ length: count }, (_, k) => {
    const way = ALL_WAYS[k % ALL_WAYS.length]!;
    const papers = Array.from({ length: dice([1, 2, 3]) }, (_one, n) => ({
      amounts: Array.from({ length: dice([1, 2]) }, () => dice(SIZES)),
      // A credit is not dated before the paper that it is for.
      day: n ? dice(days) : FIRST!,
    }));
    const whole = papers.map(({ amounts }) =>
      amounts.reduce((sum, one) => sum + centsOf(one), 0n),
    );
    const most = whole[0]!;
    const amount =
      WAYS[way].from === 'credit'
        ? dice([most, most, (most + 1n) / 2n])
        : dice([
            most,
            centsOf(dice(SIZES)),
            most + 1n,
            whole.reduce((a, b) => a + b),
          ]);
    const left = [...whole];
    let money = amount;
    const presses = Array.from({ length: dice([2, 3, 4]) }).flatMap(() => {
      // Once all is used there is little left to learn.
      const over = money === 0n || left.every((one) => one === 0n);
      if (over && dice([true, true, true, true, false])) return [];
      let rest = money;
      const uses = papers.flatMap((_one, n): Uses => {
        const open = left[n]! < rest ? left[n]! : rest;
        if (papers.length > 1 && (open === 0n || dice([true, false, false])))
          return [];
        const part = dice([
          ...[open, open, open / 2n, open / 2n, (open + 2n) / 3n],
          ...[(open + 2n) / 3n, open / 7n + 1n, 1n, (open * 5n + 4n) / 8n],
          ...[(open * 5n + 4n) / 8n, dice([0n, 1n]), dice([open + 1n, open])],
        ]);
        rest -= part < rest ? part : rest;
        return [[n, words(part)]];
      });
      const some = uses.length ? uses : ([[0, '0.01']] as const);
      const all = some.map(([n, one]) => [n, centsOf(one)] as const);
      // What the next press is drawn from, if this one goes.
      if (
        all.every(([n, one]) => one > 0n && one <= left[n]!) &&
        all.reduce((sum, [, one]) => sum + one, 0n) <= money
      )
        for (const [n, one] of all) {
          left[n] = left[n]! - one;
          money -= one;
        }
      return [some];
    });
    return {
      source: {
        ...{ way, papers, currency: dice(['USD', 'USD', 'EUR', 'EUR', 'CAD']) },
        money: { amount: words(amount), day: dice(days) },
      },
      presses,
    };
  });
}
