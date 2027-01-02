// postgres-suite: postgres-920 (estimate 120 s)
/**
 * PICK-2: a paper that is issued with the money it is paid from, in one press, as
 * choices, held against the act as it is. On PostgreSQL, through the review and
 * the yes of a person. Paid back to a customer, held for a record, paid to a
 * supplier ahead, and paid back by a supplier.
 * 1. Every way, a part of the money and then the rest of it: the same rows, the
 *    paper's own entry and that of a gain or a loss among them.
 * 2. Taken off again the money is open as it was; what was held or paid ahead
 *    has to be void before the money is used once more.
 * 3. Each must left out, and each thing that cannot be: the same no, and no row.
 * 4. Presses from a fixed seed. 5. Two companies with the same numbers.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  agrees,
  FIRST,
  held,
  JOINED_WAYS,
  paperMoneyWorld,
  RATES,
  SAID,
  SECOND,
  THIRD,
  WAYS,
  withMoneyDesign,
  type Ends,
} from '../helpers/paper-money-world.js';

type Way = (typeof JOINED_WAYS)[number];
type Draft = { readonly amount?: string; readonly day: string };

test(
  'a paper that the blocks issue with its money stands where the press of today puts it',
  { timeout: 900_000 },
  async (t) => {
    const design = withMoneyDesign();
    await withConfigWorld(
      'paper-money-joined',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperMoneyWorld(at, design);
        const count = { made: 0, entries: 0, refused: 0, drawn: 0 };
        const more = async (ends: Ends, currency: string, draft: Draft) => {
          const [paper] = (await w.draftOf(ends, currency, draft)).papers;
          return { ...ends, papers: [paper!] };
        };
        /** Both twins, one draft after another from the same money. */
        const both = async (
          way: Way,
          currency: string,
          money: { readonly amount: string; readonly day: string },
          drafts: readonly Draft[],
          company = COMPANY,
        ) => {
          let ends = await Promise.all(
            [1, 2].map(async () =>
              w.writeDraft({ way, currency, money, company }, drafts[0]!),
            ),
          );
          const all: Ends[][] = [];
          for (const [n, draft] of drafts.entries()) {
            if (n)
              ends = [
                await more(ends[0]!, currency, draft),
                await more(ends[1]!, currency, draft),
              ];
            const words = JSON.stringify([way, currency, money, draft]);
            const today = await w.todayJoined(ends[0]!, currency);
            const blocks = await w.blocksJoined(ends[1]!, currency);
            if (held(today, blocks, words) === 'refused') {
              count.refused++;
              continue;
            }
            all.push(ends);
            count.made++;
            count.entries += today.stands.entries.length;
          }
          return all;
        };
        const no = async (
          what: string,
          ends: Pick<Ends, 'way' | 'company'>,
          asked: { readonly money?: string; readonly paper: string },
          code: string,
          value: string,
        ) => {
          const before = await w.counted();
          const plan = await w.planJoined(ends, asked);
          assert.ok('refused' in plan, `${what}: the blocks let it go`);
          assert.deepEqual(plan.refused, { code, value }, what);
          const said = await w.pressJoined(ends, asked);
          assert.ok(agrees(said, plan.refused), `${what}: ${said}`);
          assert.deepEqual(await w.counted(), before, what);
          count.refused++;
        };

        await t.test(
          'no books yet: such a paper is always booked',
          async () => {
            for (const way of JOINED_WAYS) {
              const ends = await w.writeDraft(
                { way, money: { amount: '5', day: FIRST } },
                { amount: '5', day: FIRST },
              );
              await no(
                ...([
                  way,
                  ends,
                  { money: ends.money, paper: ends.papers[0]! },
                ] as const),
                ...(['openItem.postingRequired', 'paper'] as const),
              );
            }
          },
        );
        await w.begin(COMPANY, '2026-01-01');
        await t.test(
          'the joined issue obeys the ordinary posting day, and a refusal writes nothing',
          async () => {
            const way = 'wick_back_uses';
            const today = (await w.readBooks(COMPANY)).today;
            const tomorrow = new Date(`${today}T00:00:00Z`);
            tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
            const future = tomorrow.toISOString().slice(0, 10);
            const money = { amount: '9', day: THIRD };
            const ends = await w.writeDraft(
              { way, money },
              { amount: '5', day: future },
            );
            const beforeStart = await more(ends, 'CAD', {
              amount: '5',
              day: '2025-12-31',
            });
            const onClosed = await more(ends, 'CAD', {
              amount: '5',
              day: FIRST,
            });
            const refuseDay = async (
              what: string,
              draft: Ends,
              code: string,
              value = 'day',
            ) => {
              const before = await w.rowsOf(draft.company);
              await no(
                what,
                draft,
                { money: draft.money, paper: draft.papers[0]! },
                code,
                value,
              );
              // Exact rows, not just counts: no changed balance, state, journal
              // line, settlement, or paper revision may survive the refusal.
              assert.deepEqual(await w.rowsOf(draft.company), before, what);
            };
            await refuseDay(
              'after trusted company day',
              ends,
              'openItemPost.forwardDate',
            );
            await refuseDay(
              'before the books start',
              beforeStart,
              'ledger.beforeBooksStart',
            );
            await w.close(COMPANY, FIRST);
            try {
              await refuseDay(
                'on the closed-through day',
                onClosed,
                'ledger.closedBooks',
              );
              await refuseDay(
                'closed day is told before the books start',
                beforeStart,
                'ledger.closedBooks',
              );
            } finally {
              await w.close(COMPANY, null);
            }

            // A chosen first day in the future is not a begun ledger. Use
            // another company so its date does not disturb earlier proofs.
            const company = await w.anotherCompany('FUTURE-BOOKS');
            await w.begin(company, future);
            const waiting = await w.writeDraft(
              { way, money, company },
              { amount: '5', day: today },
            );
            await refuseDay(
              'books have a future start',
              waiting,
              'openItem.postingRequired',
              'paper',
            );
            const futureDraft = await more(waiting, 'CAD', {
              amount: '5',
              day: future,
            });
            await refuseDay(
              'forward document day is told before books have begun',
              futureDraft,
              'openItemPost.forwardDate',
            );
          },
        );
        const money = { amount: '60.05', day: THIRD };
        const drafts = [
          { amount: '33.33', day: SECOND },
          { amount: '26.72', day: FIRST },
        ];
        await t.test('every way, in the money of the books', async () => {
          for (const way of JOINED_WAYS)
            assert.equal((await both(way, 'CAD', money, drafts)).length, 2);
          assert.deepEqual([count.made, count.entries], [8, 8]);
        });
        await w.abroad(COMPANY, RATES);
        const ABROAD = JOINED_WAYS.filter((way) => way !== 'oil_ahead_uses');
        await t.test('every way but one, in another currency', async () => {
          for (const way of ABROAD)
            assert.equal((await both(way, 'USD', money, drafts)).length, 2);
          // Six entries of their own, and five with a difference: a supplier's
          // credit has the rate of its bill, which is that of the second draft.
          assert.deepEqual([count.made, count.entries], [14, 8 + 6 + 5]);
        });
        await t.test(
          'known non-parity: foreign supplier prepayment is planned but the entire press rolls back',
          async () => {
            // Found here, and not put right here. The blocks say what would stand
            // there; the journal takes no second entry beside one of this kind,
            // though there is none where both are worth the same.
            for (const day of [THIRD, FIRST]) {
              const ends = await w.writeDraft(
                { way: 'oil_ahead_uses', currency: 'USD', money },
                { amount: '33.33', day },
              );
              const before = await w.counted();
              const rows = await w.rowsOf(ends.company);
              const plan = await w.planJoined(ends, {
                ...{ money: ends.money, paper: ends.papers[0]! },
              });
              assert.ok('planned' in plan);
              assert.equal(plan.planned.entry === undefined, day === THIRD);
              const { said } = await w.todayJoined(ends, 'USD');
              assert.equal(said, 'P0001: ledger.oneEntryPerTransaction');
              assert.deepEqual(await w.counted(), before);
              assert.deepEqual(await w.rowsOf(ends.company), rows);
            }
          },
        );

        await t.test(
          'taken off again, and used once more when what was held is void',
          async () => {
            for (const [way, currency, bill] of [
              ['wick_back_uses', 'EUR', undefined],
              ['oil_back_uses', 'USD', undefined],
              ['wick_held_uses', 'EUR', 'wick_uses'],
              ['oil_ahead_uses', 'CAD', 'oil_uses'],
            ] as const) {
              const ends = await w.writeDraft(
                { way, currency, money },
                drafts[0]!,
              );
              const fresh = (await w.readPaper(way, 'money', ends.money))!;
              const { said, ids } = await w.todayJoined(ends, currency);
              assert.equal(said, 'succeeded');
              const off = await w.blocksOff(ends, ids);
              assert.equal(off.said, 'succeeded');
              assert.deepEqual(off.planned, off.stands, way);
              const back = (await w.readPaper(way, 'money', ends.money))!;
              assert.deepEqual(
                [back.applied, back.balance, back.stage, back.letGo],
                [fresh.applied, fresh.balance, fresh.stage, fresh.letGo],
              );
              if (!bill) continue;
              const paper = await w.paper(
                ...([WAYS[bill].paper, COMPANY, back.party] as const),
                { day: FIRST, currency, amounts: ['20'] },
              );
              const on = { way: bill, company: COMPANY, papers: [paper] };
              const use = { money: ends.money, uses: [{ paper, amount: '5' }] };
              const plan = await w.planOf(on, use);
              assert.ok('refused' in plan);
              assert.deepEqual(plan.refused, { code: SAID, value: 'money' });
              const before = await w.counted();
              assert.match(
                await w.pressUse(on, use),
                /still booked as held, because its hold is not voided yet/u,
              );
              assert.deepEqual(await w.counted(), before);
              assert.equal(
                await w.act(WAYS[way].paper, 'void', ends.papers[0]!, COMPANY),
                'succeeded',
              );
              const made = await w.blocks({ ...on, money: ends.money }, [
                [0, '5'],
              ]);
              assert.equal(made.said, 'succeeded', made.said);
              assert.deepEqual(made.planned, made.stands);
            }
          },
        );

        await t.test('each must left out, and each thing that cannot be', () =>
          refusals(w, no),
        );

        await t.test('presses from a fixed seed', async () => {
          let seed = 1290;
          const pick = <T>(some: readonly T[]): T => {
            seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
            return some[Math.floor((seed / 2 ** 32) * some.length)]!;
          };
          const sizes = ['0.01', '0.03', '9.99', '33.33', '66.67', '100.01'];
          const days = [FIRST, SECOND, THIRD];
          const before = { ...count };
          for (let n = 0; n < 15; n++) {
            const way = ABROAD[n % ABROAD.length]!;
            await both(
              ...([way, pick(['USD', 'EUR', 'EUR'])] as const),
              { amount: pick(['66.7', '100.01', '133.33']), day: pick(days) },
              [1, 2, 3].map(() => ({ amount: pick(sizes), day: pick(days) })),
            );
          }
          count.drawn = count.made - before.made;
          assert.ok(count.drawn >= 25, JSON.stringify(count));
          assert.ok(count.refused - before.refused >= 4, JSON.stringify(count));
          assert.ok(
            count.entries - before.entries >= 1.5 * count.drawn,
            JSON.stringify(count),
          );
        });

        await t.test('two companies with the same numbers', async () => {
          const other = await w.anotherCompany();
          await w.begin(other, '2026-01-01');
          const way = 'wick_back_uses';
          const [here, there] = [
            await w.writeDraft({ way, money }, drafts[0]!),
            await w.writeDraft({ way, money, company: other }, drafts[0]!),
          ];
          await no(
            'money of another company',
            here,
            { money: there.money, paper: here.papers[0]! },
            'openItem.recordMissing',
            'money',
          );
          const theirs = await w.rowsOf(other);
          const made = await w.blocksJoined(here);
          assert.equal(made.said, 'succeeded');
          assert.deepEqual(made.planned, made.stands);
          assert.deepEqual(await w.rowsOf(other), theirs);
          const ours = await w.rowsOf(COMPANY);
          const again = await w.blocksJoined(there);
          assert.deepEqual(again.planned, again.stands);
          assert.deepEqual(again.stands, made.stands);
          assert.deepEqual(await w.rowsOf(COMPANY), ours);
        });
        assert.deepEqual(await w.unbalanced(), []);
        t.diagnostic(`pressed: ${JSON.stringify(count)}`);
      },
    );
  },
);

async function refusals(
  w: Awaited<ReturnType<typeof paperMoneyWorld>>,
  no: (
    what: string,
    ends: Pick<Ends, 'way' | 'company'>,
    asked: { readonly money?: string; readonly paper: string },
    code: string,
    value: string,
  ) => Promise<void>,
): Promise<void> {
  const money = { amount: '9', day: FIRST };
  for (const way of JOINED_WAYS) {
    const ends = await w.writeDraft(
      { way, money },
      { amount: '5', day: FIRST },
    );
    const paper = ends.papers[0]!;
    const on = (what: string, of: string | undefined, draft: string) =>
      [
        `${way}, ${what}`,
        ends,
        { ...(of === undefined ? {} : { money: of }), paper: draft },
      ] as const;
    const draft = async (amount: string | undefined, currency = 'CAD') =>
      (
        await w.draftOf(ends, currency, {
          ...{ day: FIRST, ...(amount === undefined ? {} : { amount }) },
        })
      ).papers[0]!;
    await no(
      ...on('no money', undefined, paper),
      ...(['openItem.unavailable', 'money'] as const),
    );
    await no(
      ...on('no such money', randomUUID(), paper),
      ...(['openItem.recordMissing', 'money'] as const),
    );
    await no(
      ...on('no amount', ends.money, await draft(undefined)),
      ...(['openItem.amountMissing', 'amount'] as const),
    );
    await no(
      ...on('below nothing', ends.money, await draft('-1')),
      ...(['openItem.amountNegative', 'amount'] as const),
    );
    await no(
      ...on('nothing', ends.money, await draft('0')),
      ...(['openItem.amountInvalid', 'amount'] as const),
    );
    await no(
      ...on('more than the money', ends.money, await draft('9.01')),
      ...(['openItem.exceedsBalance', 'amount'] as const),
    );
    await no(
      ...on('another currency', ends.money, await draft('5', 'EUR')),
      ...(['openItem.currencyMismatch', 'paper'] as const),
    );
    w.another();
    const theirs = await w.writeDraft(
      { way, money },
      { amount: '5', day: FIRST },
    );
    await no(
      ...on('money of somebody else', theirs.money, paper),
      ...(['openItem.counterpartyMismatch', 'paper'] as const),
    );
    assert.equal((await w.todayJoined(ends)).said, 'succeeded');
    await no(
      ...on('issued already', ends.money, paper),
      ...(['openItem.unavailable', 'paper'] as const),
    );
    const all = await draft('4');
    assert.equal(
      (await w.todayJoined({ ...ends, papers: [all] })).said,
      'succeeded',
    );
    await no(
      ...on('money that is used up', ends.money, await draft('1')),
      ...(['openItem.sourceNotOpen', 'money'] as const),
    );
  }
}
