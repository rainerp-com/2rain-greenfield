/**
 * PICK-2: issuing a paper, as choices, held against the button as it is. On
 * PostgreSQL, through the gateway that a person presses at.
 * 1. Every way, with the boxes it shows alone, before the books begin, in the
 *    money of the books and in another one: what the blocks say will stand there
 *    is what Issue wrote, to the coin, and a twin gets the same.
 * 2. Each must, and each thing that stands in the way: both refuse it by the same
 *    code, and no table has one row more.
 * 3. Papers from a fixed seed: the same rows, the same no.
 * 4. Pressed again it is refused; two companies with the same numbers never
 *    change each other; every entry balances in both moneys.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { heldBehaviors } from '../../packages/canonical-model/src/act-behavior.js';
import {
  PAPER_ISSUE,
  PAPER_LINE,
} from '../../packages/canonical-model/src/paper-issue-behavior.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  BILLS,
  MONEY,
  paperUndoDesign,
  paperUndoWorld,
  without,
  type Draft,
  type Way,
} from '../helpers/paper-undo-world.js';

const DAY = '2026-06-01';
const WAYS = [...BILLS, ...MONEY];
const design = paperUndoDesign(WAYS);
/** Refused only once somebody has said yes to the figures: the review does not ask
 * it, and the writer of the books does. */
const LATE = new Set(
  ['homeAmountZero', 'currencyKept', 'accountCurrency'].map(
    (one) => `ledger.${one}`,
  ),
);
type Line = NonNullable<Draft['lines']>[number];

/** The accounts of a company: two for each kind that a line chooses from. */
const CHART = [
  ...(['expense 6000', 'expense 6010', 'fixed_asset 1500'] as const),
  ...(['revenue 4000', 'revenue 4010', 'other_income 4500'] as const),
  ...(['payable 2000', 'receivable 1200', 'undeposited_funds 1050'] as const),
  'cash 1000',
].map((one) => one.split(' ') as [string, string]);
const [FIRST, SECOND] = [0, 1] as const;
const sayOf = ({ direction }: Way) =>
  direction === 'payable'
    ? { kinds: ['expense', 'fixed_asset'], code: '6010' }
    : { kinds: ['revenue', 'other_income'], code: '4010' };
/** Every box that this way shows, filled in, and no other. */
const full = (way: Way, currency = 'CAD'): Draft => {
  const { kinds, code } = sayOf(way);
  // Three lines: one says its kind, one its account, one both.
  const says: readonly Line[] =
    way.against === 'eachLine'
      ? [
          { kind: kinds[currency === 'CAD' ? SECOND : FIRST] },
          { account: code },
          { kind: kinds[FIRST], account: code },
        ]
      : [{}, {}, {}];
  const held = heldBehaviors(PAPER_ISSUE, chosenOf(way, 'begun', 'no'));
  const shows = (value: string) =>
    held.boxes.some((one) => one.value === value);
  return {
    ...{ type: way.local, currency },
    ...(shows('day') ? { day: DAY } : {}),
    ...(shows('amount') ? { amount: '12.34' } : {}),
    ...(shows('lines')
      ? {
          lines: ['10.05', '0.33', '7.77'].map((amount, n) => ({
            ...{ amount, ...says[n] },
            ...(way.tax ? { code: ['BOTH', 'ONLY-H', 'NONE'][n]! } : {}),
          })),
        }
      : {}),
  };
};
const chosenOf = (way: Way, books: string, currency: string) => ({
  owed: way.direction === 'payable' ? 'byUs' : 'toUs',
  does: way.money ? 'takesOff' : 'adds',
  figure: way.money ? 'own' : 'lines',
  tax: way.tax ? 'byCode' : 'none',
  against: way.against,
  due: way.due ? 'agreed' : 'notSaid',
  dated: way.against === 'nothing' ? 'no' : 'yes',
  money: way.money === 'cash' ? 'yes' : 'no',
  ...{ books, currency },
});

test(
  'an issued paper is the one that the blocks said, to the coin',
  { timeout: 900_000 },
  async (t) => {
    await withConfigWorld(
      'paper-issue',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperUndoWorld(at, design);
        const taxes = await w.taxes();
        const pressed = { went: 0, refused: 0 };
        /** Written, planned by the blocks, and pressed: one answer. */
        const both = async (draft: Draft, cashAccount?: string) => {
          const words = JSON.stringify(draft);
          const id = await w.write(draft);
          const ask = [draft.type, id, draft.company, cashAccount] as const;
          const plan = await w.planIssue(...ask);
          const before = plan.code === null ? undefined : await w.everything();
          const done = await w.pressIssue(...ask);
          assert.equal(
            done.code,
            plan.code,
            `${words}: ${done.said} / ${plan.said}`,
          );
          if (before) {
            const after = await w.everything();
            // What is refused behind the yes keeps that it was given, and no more.
            if (LATE.has(plan.code!))
              for (const row of [
                'approval_grants',
                'trust_action_invocations',
              ]) {
                const key = Object.keys(after).find((one) =>
                  one.endsWith(row),
                )!;
                (before as Record<string, number>)[key]! += 1;
              }
            assert.deepEqual(after, before, words);
            pressed.refused++;
          } else {
            assert.deepEqual(plan.stands, done.stands, words);
            pressed.went++;
          }
          return { id, plan, done };
        };
        /** What a twin has too: all but its number and the IDs of its lines. */
        const alike = ({
          done: { stands },
        }: Awaited<ReturnType<typeof both>>) => {
          const ids = new Map<string, string>();
          return JSON.parse(
            JSON.stringify(stands)
              .replace(/"P\d+-\d+"/u, '"its number"')
              .replace(/[\da-f]{8}-[\da-f-]{27}/gu, (one) => {
                ids.set(one, ids.get(one) ?? `line ${String(ids.size + 1)}`);
                return ids.get(one)!;
              }),
          ) as unknown;
        };
        const twins = async (draft: Draft) => {
          const [one, other] = [await both(draft), await both(draft)];
          if (one.done.stands) assert.deepEqual(alike(one), alike(other));
          return one;
        };

        await t.test('every way, before the books begin', async () => {
          for (const way of WAYS) {
            const { done } = await twins(
              // No account is there yet that a line could say.
              way.against === 'eachLine'
                ? {
                    ...full(way),
                    lines: full(way).lines!.map((one) => ({
                      ...without(one, 'account'),
                      kind: sayOf(way).kinds[FIRST],
                    })),
                  }
                : full(way),
            );
            assert.equal(
              done.stands!.notBooked,
              way.against === 'nothing' ? 'undeclared' : 'booksNotStarted',
            );
          }
          assert.equal(pressed.went, WAYS.length * 2);
        });
        await w.begin('2026-01-01');
        const accounts = new Map<string, string>();
        for (const [kind, code] of CHART)
          accounts.set(code, await w.account(kind, code));
        for (const [kind, code] of [
          ['expense', '6000'],
          ['revenue', '4000'],
        ] as const)
          await w.named(kind, accounts.get(code)!);

        await t.test('every way, in the money of the books', async () => {
          for (const way of WAYS) {
            const { done } = await twins(full(way));
            const booked = way.against !== 'nothing';
            assert.equal(done.stands!.entry !== null, booked, way.local);
            assert.equal(done.stands!.taxed !== null, way.tax, way.local);
            assert.equal('due' in done.stands!.values, way.due, way.local);
          }
        });

        await w.dollars(['2026-05-29', '1.3725'], ['2026-03-02', '0.333']);
        await t.test('every way, in another money', async () => {
          let worth = 0;
          for (const way of WAYS) {
            // Tax in another money, and money on an account of the books: no.
            const { plan, done } = await twins(full(way, 'USD'));
            const no =
              way.money === 'cash'
                ? 'ledger.ambiguousRole'
                : way.tax && way.against !== 'nothing'
                  ? 'ledger.currencyTax'
                  : null;
            assert.equal(plan.code, no, way.local);
            if (!no && way.against !== 'nothing') {
              worth++;
              assert.match(JSON.stringify(done.stands), /"rate":"1\.3725"/u);
            }
          }
          assert.equal(worth, 5);
          // An account that takes that money, and one that is chosen of two.
          const dollars = await w.account('cash', '1010', COMPANY, 'USD');
          for (const way of MONEY.filter(({ money }) => money === 'cash')) {
            const { done } = await twins(full(way, 'USD'));
            assert.match(JSON.stringify(done.stands), /"account":"1010"/u);
          }
          await w.account('cash', '1020', COMPANY, 'USD');
          for (const way of MONEY.filter(({ money }) => money === 'cash')) {
            const { plan } = await both(full(way, 'USD'));
            assert.equal(plan.code, 'ledger.ambiguousRole');
            const { done } = await both(full(way, 'USD'), dollars);
            assert.match(JSON.stringify(done.stands), /"account":"1010"/u);
          }
          await w.inUse('1020', false);
        });

        const met = new Map<string, number>();
        const refuses = async (code: string, draft: Draft) => {
          const { plan } = await both(draft);
          assert.equal(plan.code, code, JSON.stringify(draft));
          met.set(code, (met.get(code) ?? 0) + 1);
        };
        const ways = (of: (way: Way) => boolean) => WAYS.filter(of);
        /** The same with its first line otherwise. */
        const first = (draft: Draft, more: Line): Draft => ({
          ...draft,
          lines: draft.lines!.map((one, n) => (n ? one : { ...one, ...more })),
        });
        await t.test('each must left out, by its own code', async () => {
          let left = 0;
          for (const way of WAYS) {
            const chosen = chosenOf(way, 'begun', 'no');
            const draft = full(way);
            for (const { value, said } of heldBehaviors(PAPER_ISSUE, chosen)
              .needs) {
              if (said.atLeast !== undefined) {
                await refuses(said.refusal!, { ...draft, amount: '-0.01' });
                left++;
              } else if (value === 'day') {
                // Two musts of one value: the first that is asked says no.
                const { plan } = await both({ ...draft, day: undefined });
                assert.match(
                  plan.code!,
                  /^(openItem\.dueDateUnknown|tax\.taxPointMissing|openItemPost\.documentDateMissing)$/u,
                );
                met.set(plan.code!, (met.get(plan.code!) ?? 0) + 1);
                left++;
              } else if (value === 'amount' || value === 'lines') {
                await refuses(said.refusal!, {
                  ...draft,
                  ...(value === 'lines'
                    ? { lines: [] }
                    : { amount: undefined }),
                });
                left++;
              } else
                assert.ok(
                  ['account', 'calendar'].includes(value),
                  `${value} is asked and not left out`,
                );
            }
            if (!draft.lines) continue;
            for (const { value, said } of heldBehaviors(PAPER_LINE, chosen)
              .needs) {
              await refuses(
                said.refusal!,
                first(
                  draft,
                  said.atLeast !== undefined
                    ? { amount: '-0.01' }
                    : value === 'kind'
                      ? { kind: undefined, account: undefined }
                      : { [value]: undefined },
                ),
              );
              left++;
            }
          }
          assert.ok(left >= 60, String(left));
        });
        await t.test('what stands in the way, by its own code', async () => {
          const [sold, bought] = ['sold_plain', 'bought_plain'].map((local) =>
            full(WAYS.find((way) => way.local === local)!),
          ) as [Draft, Draft];
          const split = ways(({ against }) => against === 'eachLine');
          const taxed = ways(({ tax }) => tax);
          for (const draft of [sold, bought]) {
            await refuses('openItemPost.forwardDate', {
              ...{ ...draft, day: '2031-01-01' },
            });
            await refuses('ledger.beforeBooksStart', {
              ...{ ...draft, day: '2025-12-31' },
            });
            await refuses('ledger.currencyNotSetUp', {
              ...{ ...draft, currency: 'EUR' },
            });
            // The last rate before it is too old, or there is none.
            await refuses('ledger.rateStale', {
              ...{ ...draft, currency: 'USD', day: '2026-04-01' },
            });
            await refuses('ledger.rateMissing', {
              ...{ ...draft, currency: 'USD', day: '2026-02-01' },
            });
            await refuses('ledger.homeAmountZero', {
              ...{ ...draft, currency: 'USD', day: '2026-03-03' },
              lines: [{ amount: '0.01' }],
            });
          }
          for (const way of split) {
            const draft = full(way);
            const other = way.direction === 'payable' ? '4010' : '6010';
            const [one, two] = sayOf(way).kinds as [string, string];
            await refuses(
              'openItemPost.lineAccountUnknown',
              first(draft, { account: '9999' }),
            );
            await refuses(
              'openItemPost.lineAccountRole',
              first(draft, { kind: undefined, account: other }),
            );
            await refuses(
              'openItemPost.lineAccountKind',
              first(draft, { kind: two, account: sayOf(way).code }),
            );
            await refuses(
              'openItemPost.lineRoleInvalid',
              first(draft, { kind: 'cash' }),
            );
            await w.inUse(sayOf(way).code, false);
            await refuses(
              'openItemPost.lineAccountRetired',
              first(draft, { kind: one, account: sayOf(way).code }),
            );
            await w.inUse(sayOf(way).code, true);
          }
          // What keeps the money of the day it came is in no other money.
          await refuses('ledger.currencyKept', {
            ...full(
              split.find((way) => way.local === 'bought_split')!,
              'USD',
            ),
            lines: [{ amount: '5', kind: 'fixed_asset' }],
          });
          for (const way of taxed) {
            const draft = full(way);
            await refuses(
              'tax.codeUnavailable',
              first(draft, { code: 'NEVER' }),
            );
            await refuses('tax.codeInactive', first(draft, { code: 'OFF' }));
            await refuses(
              'tax.noVersionInForce',
              first(draft, { code: 'LATER' }),
            );
            if (way.direction === 'receivable') {
              await refuses(
                'tax.companyNotRegistered',
                first(draft, { code: 'ONLY-N' }),
              );
              await refuses('tax.selfOnSale', first(draft, { code: 'OURS' }));
            }
          }
          for (const way of ways(({ due }) => due)) {
            await refuses('openItem.dueDateUnknown', {
              ...full(way),
              with: 'both',
            });
            for (const agreed of ['days', 'end'] as const)
              await both({ ...full(way), with: agreed });
            await both({ ...full(way), with: 'both', due: '2026-06-15' });
          }
          // No account of a kind, and two of it with none named.
          for (const [code, draft] of [
            ['1200', sold],
            ['2000', bought],
          ] as const) {
            await w.inUse(code, false);
            await refuses('ledger.unmappedRole', draft);
            await w.inUse(code, true);
          }
          await w.unnamed('revenue');
          await w.unnamed('expense');
          await refuses('ledger.ambiguousRole', sold);
          await refuses('ledger.ambiguousRole', bought);
          for (const way of split)
            await refuses(
              'ledger.ambiguousRole',
              first(full(way), { kind: sayOf(way).kinds[FIRST] }),
            );
          await w.named('revenue', accounts.get('4010')!);
          await w.named('expense', accounts.get('6010')!);
          const { done } = await both(sold);
          assert.match(JSON.stringify(done.stands), /"account":"4010"/u);
          // The account that the map names is switched off since.
          await w.inUse('4010', false);
          await refuses('ledger.accountInactive', sold);
          await w.inUse('4010', true);
          // One that is kept for another company, and one of another money.
          const buys = full(
            WAYS.find(({ local }) => local === 'bought_split')!,
          );
          for (const [kind, code] of [
            ['expense', '6080'],
            ['payable', '2080'],
          ] as const)
            await w.account(kind, code);
          await w.books.keepForOther('6080', '2080');
          await refuses(
            'openItemPost.lineAccountReserved',
            first(buys, { kind: undefined, account: '6080' }),
          );
          await w.inUse('2080', false);
          await w.account('expense', '6090', COMPANY, 'USD');
          await refuses(
            'ledger.accountCurrency',
            first(buys, { kind: undefined, account: '6090' }),
          );
          // The only one of its kind, kept for another company: none, until the
          // map names it.
          const money = full(WAYS.find(({ local }) => local === 'sold_money')!);
          const kept = await w.account('undeposited_funds', '1060');
          await w.trusted(
            ['SET LOCAL session_replication_role = replica', []],
            [
              `UPDATE platform.ledger_intercompany_accounts SET due_from_account_id = $1`,
              [kept],
            ],
          );
          await w.inUse('1050', false);
          await refuses('ledger.unmappedRole', money);
          await w.named('undeposited_funds', kept);
          const taken = await both(money);
          assert.match(JSON.stringify(taken.done.stands), /"account":"1060"/u);
          await w.unnamed('undeposited_funds');
          await w.inUse('1060', false);
          await w.inUse('1050', true);
          await w.closed('2026-06-30');
          await refuses('ledger.closedBooks', sold);
          await refuses('ledger.closedBooks', bought);
          await w.closed(null);
        });
        await t.test(
          'a tax the company owes itself, and a later rate',
          async () => {
            for (const way of ways(
              ({ tax, direction }) => tax && direction === 'payable',
            )) {
              const draft = full(way);
              await twins(first(draft, { code: 'OURS' }));
              await refuses(
                'openItem.lineNegative',
                first(draft, { code: 'OURS', amount: '-1' }),
              );
              await both(first(draft, { code: 'ONLY-N' }));
            }
            // The same code from another day on, at another rate.
            await taxes.code('BOTH', ['tax-a', 'tax-b'], '2026-06-02', {
              'tax-a': '12.5',
            });
            for (const way of ways(({ tax }) => tax))
              for (const day of [DAY, '2026-06-02'])
                await both({ ...full(way), day });
          },
        );

        const drawn = { went: 0, refused: 0 };
        await t.test('papers from a fixed seed', async () => {
          await w.rate(DAY, '1.28905');
          const before = { ...pressed };
          for (const draft of drafts(110)) await both(draft);
          drawn.went = pressed.went - before.went;
          drawn.refused = pressed.refused - before.refused;
          assert.ok(drawn.went >= 60, JSON.stringify(drawn));
          assert.ok(drawn.refused >= 15, JSON.stringify(drawn));
        });
        await t.test('pressed again it is refused', async () => {
          for (const way of WAYS) {
            const { id, done } = await both(full(way));
            const before = await w.everything();
            const again = await w.pressIssue(way.local, id);
            assert.equal(again.code, 'openItem.unavailable', again.said);
            assert.deepEqual(await w.everything(), before);
            assert.deepEqual(await w.standing(way.local, id), done.stands);
          }
        });
        await t.test(
          'two companies with the same numbers: one changes nothing of the other',
          async () => {
            const other = await w.another();
            const rows = (company: string) =>
              w.query(
                `SELECT to_jsonb(x) AS one FROM platform.ledger_entries x WHERE company_id = $1
                 UNION ALL SELECT to_jsonb(b) FROM platform.ledger_balances b WHERE company_id = $1
                 UNION ALL SELECT to_jsonb(n) FROM platform.open_item_issued_numbers n WHERE legal_entity_id = $1 ORDER BY 1`,
                company,
              );
            const mine = await rows(COMPANY);
            await w.begin('2026-02-01', other);
            for (const [kind, code] of CHART)
              if (!code.endsWith('10')) await w.account(kind, code, other);
            for (const way of ways(({ tax }) => !tax)) {
              const draft = { ...full(way), company: other };
              const { done } = await both(
                way.against === 'eachLine'
                  ? {
                      ...draft,
                      lines: draft.lines!.map((one) => ({
                        ...one,
                        ...(one.account
                          ? { account: one.account.replace('10', '00') }
                          : {}),
                      })),
                    }
                  : draft,
              );
              // Its own series begins again at one.
              assert.match(String(done.stands!.values.number), /-0*1$/u);
            }
            assert.deepEqual(await rows(COMPANY), mine);
            const theirs = await rows(other);
            assert.ok(theirs.length > 20, String(theirs.length));
            await both(full(WAYS[2]!));
            assert.deepEqual(await rows(other), theirs);
          },
        );
        await t.test(
          'the books balance in both moneys, without a hole',
          async () => {
            const [sums] = await w.query<{
              n: number;
              off: number;
              home: number;
            }>(
              `SELECT count(*)::int AS n, count(*) FILTER (WHERE d <> c)::int AS off, count(*) FILTER (WHERE hd <> hc)::int AS home
               FROM (SELECT entry_id, coalesce(sum(amount) FILTER (WHERE side='D'),0) AS d, coalesce(sum(amount) FILTER (WHERE side='C'),0) AS c,
                       coalesce(sum(home_amount) FILTER (WHERE side='D'),0) AS hd, coalesce(sum(home_amount) FILTER (WHERE side='C'),0) AS hc
                       FROM platform.ledger_lines GROUP BY 1) e`,
            );
            assert.ok(sums!.n >= 120, String(sums!.n));
            assert.deepEqual([sums!.off, sums!.home], [0, 0]);
            const holes = await w.query(
              `SELECT sequence_id FROM platform.open_item_issued_numbers GROUP BY legal_entity_id, sequence_id HAVING max(value) <> count(*)`,
            );
            assert.deepEqual(holes, []);
          },
        );
        await t.test(
          'without a calendar no paper for the books goes',
          async () => {
            await w.noCalendar();
            for (const way of WAYS) {
              const { plan } = await both(full(way));
              assert.equal(
                plan.code,
                way.against === 'nothing' ? null : 'calendar.undeclared',
              );
            }
          },
        );
        t.diagnostic(
          `${JSON.stringify(pressed)}, drawn ${JSON.stringify(drawn)}, by code ${JSON.stringify([...met])}`,
        );
      },
    );
  },
);

/** Papers from a fixed seed: anything may be empty, odd or nothing at all. */
function drafts(count: number): readonly Draft[] {
  let seed = 7411;
  const dice = <T>(some: readonly T[]): T => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return some[Math.floor((seed / 2 ** 32) * some.length)]!;
  };
  const often = <T>(value: T, times = 30) =>
    dice([...Array<T>(times).fill(value), undefined]);
  const amount = () =>
    dice([
      ...['0', '0.01', '0.05', '0.1', '1', '3.33', '9.99', '10.25', '33.35'],
      ...['100', '1234.56', '99999999.99', '0.15', '7.45', '12.5'],
    ]);
  return Array.from({ length: count }, (_, k) => {
    const way = WAYS[k % WAYS.length]!;
    const booked = way.against !== 'nothing';
    const currency = dice(
      way.tax && booked ? ['CAD', 'CAD', 'CAD', 'USD'] : ['CAD', 'CAD', 'USD'],
    );
    const { kinds, code } = sayOf(way);
    const size = dice([1, 1, 2, 3, 4, 6]);
    const places = Array.from({ length: size }, (_one, n) => n);
    return {
      ...{ type: way.local, currency },
      day: often(dice([DAY, DAY, '2026-06-02', '2026-06-04'])),
      with: dice(['nothing', 'days', 'end'] as const),
      due: way.due ? dice([undefined, undefined, '2026-08-31']) : undefined,
      ...(way.money
        ? { amount: often(amount()) }
        : {
            lines: places.map(() => ({
              amount: often(amount()),
              ...(way.tax
                ? {
                    code: often(
                      dice([
                        ...[
                          'BOTH',
                          'ONLY-A',
                          'ONLY-H',
                          'NONE',
                          'BOTH',
                          'ONLY-H',
                        ],
                        ...(way.direction === 'payable'
                          ? ['ONLY-N', 'OURS']
                          : []),
                      ]),
                    ),
                  }
                : {}),
              ...(way.against === 'eachLine'
                ? dice<Line>([
                    { kind: kinds[FIRST] },
                    { kind: kinds[FIRST], account: code },
                    { account: code },
                    { kind: kinds[currency === 'CAD' ? SECOND : FIRST] },
                    { kind: kinds[SECOND] },
                  ])
                : {}),
            })),
            // The IDs of its lines stand in another order than the lines.
            order: [...places].sort(() => dice([-1, 1])),
          }),
    };
  });
}
