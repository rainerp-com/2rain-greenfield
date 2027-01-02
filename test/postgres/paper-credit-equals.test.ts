// postgres-suite: postgres-925 (estimate 380 s)
/**
 * PICK-2: a credit that takes back lines of a paper, as choices, held against its
 * Issue and its Void as they are. On PostgreSQL, through the gateway that a
 * person presses at.
 * 1. Every paper that a credit can take back, whole and in parts, before the
 *    books begin, in their money and in another one, also where it is paid in
 *    part: what the blocks say will stand there is what Issue wrote, and a twin
 *    gets the same. Taken back whole, paper and credits leave nothing anywhere.
 * 2. What stands in the way: both refuse it by the same code, and no table has
 *    one row more.
 * 3. What a void of the credit sets free can be taken back again: all of it, and
 *    not one coin more.
 * 4. Credits from a fixed seed, one after another on the same papers.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { withConfigWorld } from '../helpers/config-world.js';
import {
  BILLS,
  CHART,
  CREDITS,
  DAY,
  full,
  MONEY,
  moneyOf,
  paperUndoDesign,
  paperUndoWorld,
  sayOf,
  without,
  type Draft,
  type Line,
  type Way,
} from '../helpers/paper-undo-world.js';

const bills = BILLS.filter(({ against }) => against !== 'nothing');
const money = MONEY.filter(({ local }) =>
  ['sold_money', 'bought_money'].includes(local),
);
const CLEARED = ['sold_plain', 'bought_plain_taxed'];
const design = paperUndoDesign(
  [...bills, ...money, ...CREDITS],
  [
    ...bills.map((way) => [moneyOf(way.direction), way.local] as const),
    ...CLEARED.map((local) => [`${local}_back`, local] as const),
  ],
);
const LATER = '2026-06-03';
const wayOf = (local: string) =>
  [...bills, ...money].find((one) => one.local === local)!;
const creditOf = (way: Way) => `${way.local}_back`;
/** A bill of these lines, none of them a thing that is kept. */
const billOf = (way: Way, currency = 'CAD', amounts?: readonly string[]) => {
  const draft = full(way, currency);
  const [first] = sayOf(way).kinds;
  return {
    ...draft,
    lines: (amounts ?? draft.lines!.map(({ amount }) => amount!)).map(
      (amount, n): Line => ({
        ...draft.lines![n % 3],
        ...(way.against === 'eachLine' && way.direction === 'payable'
          ? { kind: n % 3 === 1 ? undefined : first }
          : {}),
        amount,
      }),
    ),
  } satisfies Draft;
};

test(
  'a credit that takes lines back is the one that the blocks said, to the coin',
  { timeout: 900_000 },
  async (t) => {
    await withConfigWorld(
      'paper-credit',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperUndoWorld(at, design);
        await w.taxes();
        const pressed = { went: 0, refused: 0, void: 0 };
        const met = new Map<string, number>();
        const both = async (draft: Draft) => {
          const words = JSON.stringify(draft);
          const id = await w.write(draft);
          const plan = await w.planIssue(draft.type, id, draft.company);
          const before = plan.code === null ? undefined : await w.everything();
          const done = await w.pressIssue(draft.type, id, draft.company);
          assert.equal(
            done.code,
            plan.code,
            `${words}: ${done.said} / ${plan.said}`,
          );
          if (before) {
            assert.deepEqual(await w.everything(), before, words);
            met.set(plan.code!, (met.get(plan.code!) ?? 0) + 1);
            pressed.refused++;
          } else {
            assert.deepEqual(plan.stands, done.stands, words);
            pressed.went++;
          }
          return { id, plan, done };
        };
        const issued = async (draft: Draft) => {
          const { id, done } = await both(draft);
          assert.equal(
            done.code,
            null,
            `${JSON.stringify(draft)}: ${done.said}`,
          );
          return id;
        };
        const refuses = async (code: string, draft: Draft) => {
          const { plan } = await both(draft);
          assert.equal(
            plan.code,
            code,
            `${JSON.stringify(draft)} ${plan.said}`,
          );
        };
        /** What is said first where a line has no more left: of a bill of a
         * supplier, that its tax has none. */
        const over = ({ tax, direction }: Way) =>
          tax && direction === 'payable'
            ? 'supplierCredit.taxOverBill'
            : 'openItemPost.creditOverLine';
        /** Takes back so much of each line; absent: of that line nothing. */
        const back = async (
          way: Way,
          bill: string,
          amounts: readonly (string | undefined)[],
          more: Partial<Draft> = {},
        ): Promise<Draft> => {
          const lines = await w.linesOf(way.local, bill);
          return {
            ...{ type: creditOf(way), of: bill, day: DAY },
            lines: amounts.flatMap((amount, n) =>
              amount === undefined ? [] : [{ amount, of: lines[n]!.recordId }],
            ),
            ...more,
          };
        };
        const whole = async (way: Way, bill: string, more?: Partial<Draft>) =>
          back(
            way,
            bill,
            (await w.linesOf(way.local, bill)).map(({ values }) =>
              String(values[w.termsOf(way.local).lines!.amount]).replace(
                /\.?0+$/u,
                '',
              ),
            ),
            more,
          );
        /** What these papers left on every account, in both moneys. */
        const left = (...ids: readonly string[]) =>
          w.query(
            `SELECT account_code AS code, sum(CASE side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS amount,
                    sum(CASE side WHEN 'D' THEN home_amount ELSE -home_amount END)::text AS home
               FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
               JOIN platform.ledger_accounts a USING (tenant_id, environment_id, account_id)
              WHERE x.record_id = ANY ($1) GROUP BY 1
             HAVING sum(CASE side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0 OR sum(CASE side WHEN 'D' THEN home_amount ELSE -home_amount END) <> 0`,
            ids,
          );
        /** In another money each part is worth a share of its own, to the coin: so
         * many parts can leave so many coins of the books, and no more. */
        const nothing = async (words: string, ...ids: readonly string[]) => {
          const all = await left(...ids);
          for (const { amount, home } of all) {
            assert.equal(amount, '0', words);
            const size = Math.abs(Number(home));
            assert.ok(size < ids.length, `${words} ${String(home)}`);
            coinsLeft = Math.max(coinsLeft, size);
          }
        };
        let coinsLeft = 0;
        const voided = async (type: string, id: string) => {
          const plan = await w.planVoid(type, id, { reason: 'Not so' });
          const done = await w.pressVoid(type, id, { reason: 'Not so' });
          assert.equal(done.code, null, done.said);
          assert.deepEqual(plan.stands, done.stands, type);
          pressed.void++;
          return plan.free!;
        };

        const old: (readonly [Way, string])[] = [];
        await t.test('before the books begin', async () => {
          for (const way of bills) {
            const draft = billOf(way);
            // No account is there yet that a line could say.
            const bill = await issued({
              ...draft,
              lines: draft.lines.map((line) => ({
                ...without(line, 'account'),
                ...(way.against === 'eachLine'
                  ? { kind: sayOf(way).kinds[0] }
                  : {}),
              })),
            });
            const one = await both(await back(way, bill, ['1.05', '0.33']));
            assert.equal(one.done.stands!.notBooked, 'booksNotStarted');
            await both(await back(way, bill, ['8', undefined, '7.77']));
            old.push([way, bill]);
          }
        });
        await w.begin('2026-01-01');
        for (const [kind, code] of CHART) await w.account(kind, code);
        const nameds = async (...codes: readonly [string, string]) => {
          for (const [n, kind] of (['expense', 'revenue'] as const).entries()) {
            await w.unnamed(kind);
            const [found] = await w.query<{ id: string }>(
              'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id = $1 AND account_code = $2',
              ...[COMPANY, codes[n]!],
            );
            await w.named(kind, found!.id);
          }
        };
        await nameds('6000', '4000');
        await t.test('of a paper from before they began', async () => {
          for (const [way, bill] of old)
            await refuses(
              'openItemPost.creditInvoiceNotPosted',
              await back(way, bill, ['0.01']),
            );
        });

        const wholly = async (currency: string) => {
          for (const way of bills) {
            if (way.tax && currency !== 'CAD') continue;
            // Whole at once, twice.
            for (let twin = 0; twin < 2; twin++) {
              const bill = await issued(billOf(way, currency));
              const credit = await issued(await whole(way, bill, { currency }));
              assert.deepEqual(await left(bill, credit), [], way.local);
              await refuses(
                over(way),
                await back(way, bill, ['0.01'], { currency }),
              );
            }
            // In parts, each at the accounts of its paper, whatever is named now.
            const bill = await issued(billOf(way, currency));
            await nameds('6010', '4010');
            const parts = [];
            for (const amounts of [
              ['3.33', '0.01'],
              ['3.33', undefined, '7.76'],
              ['3.38', '0.32', '0.01'],
              ['0.01'],
            ])
              parts.push(
                await issued(
                  await back(way, bill, amounts, { currency, day: LATER }),
                ),
              );
            await nameds('6000', '4000');
            if (currency === 'CAD')
              assert.deepEqual(await left(bill, ...parts), [], way.local);
            else await nothing(way.local, bill, ...parts);
          }
        };
        await t.test('whole and in parts, in the money of the books', () =>
          wholly('CAD'),
        );
        await w.dollars(['2026-05-29', '1.3725']);
        await w.rate(LATER, '1.0333');
        await t.test('and in another money', () => wholly('USD'));

        await t.test('of a paper that is paid in part, or whole', async () => {
          for (const way of bills)
            for (const currency of way.tax ? ['CAD'] : ['CAD', 'USD']) {
              if (currency === 'USD' && way.direction === 'payable') continue;
              for (const pays of ['5', 'all']) {
                const bill = await issued(billOf(way, currency));
                const total = (await w.standing(way.local, bill)).values.total!;
                const source = moneyOf(way.direction);
                const paid = await issued({
                  ...full(wayOf(source), currency),
                  ...{ amount: '500', day: LATER },
                });
                await w.use(
                  [source, paid],
                  [way.local, bill],
                  pays === 'all' ? total : pays,
                );
                const draft = await back(way, bill, ['10.05', '0.1'], {
                  currency,
                });
                await issued(draft);
                await refuses(over(way), draft);
                await issued(
                  await back(way, bill, [undefined, '0.23', '7.77'], {
                    currency,
                  }),
                );
              }
            }
        });
        await t.test('what stands in the way, by its own code', async () => {
          for (const way of bills) {
            const bill = await issued(billOf(way));
            const other = await issued(billOf(way));
            const of = (...[amounts, more]: [string[], Partial<Draft>?]) =>
              back(way, bill, amounts, more);
            const [line] = await w.linesOf(way.local, bill);
            const [foreign] = await w.linesOf(way.local, other);
            const refused: readonly (readonly [string, Draft])[] = [
              [
                'openItemPost.creditPartyDiffers',
                await of(['1'], { with: 'days' }),
              ],
              [
                way.tax
                  ? 'tax.creditedDocumentUnavailable'
                  : 'openItemPost.creditCurrencyDiffers',
                await of(['1'], { currency: 'USD' }),
              ],
              [
                'openItemPost.creditBeforeInvoice',
                await of(['1'], { day: '2026-05-31' }),
              ],
              [
                'openItemPost.creditBeforeInvoice',
                await of(['1'], { day: undefined }),
              ],
              [
                'openItemPost.forwardDate',
                await of(['1'], { day: '2031-01-01' }),
              ],
              ['openItemPost.creditAmountMissing', await of(['0'])],
              [over(way), await of(['10.06'])],
              [
                over(way),
                await of([], {
                  lines: ['10', '0.06'].map((amount) => ({
                    ...{ amount, of: line!.recordId },
                  })),
                }),
              ],
              [
                way.tax
                  ? 'tax.creditedDocumentUnavailable'
                  : 'openItemPost.creditLineOfAnotherInvoice',
                await of([], {
                  lines: [{ amount: '1', of: foreign!.recordId }],
                }),
              ],
              [
                'openItem.lineAmountMissing',
                { ...(await of([])), lines: [{ of: line!.recordId }] },
              ],
              ['openItem.lineNegative', await of(['-1'])],
              ['openItem.noLines', await of([])],
            ];
            for (const [code, draft] of refused) await refuses(code, draft);
            // Its paper is a draft, and then it is void.
            const draft = await w.write(billOf(way));
            await refuses(
              'openItemPost.creditInvoiceUnavailable',
              await back(way, draft, ['1']),
            );
            await voided(way.local, other);
            await refuses(
              // Tax that nobody claims back is a part of its cost: of a bill
              // that is void the sentence is another one.
              way.tax && way.direction === 'payable'
                ? 'openItemPost.creditInvoiceAccounts'
                : 'openItemPost.creditInvoiceUnavailable',
              await back(way, other, ['1']),
            );
            // An account of it is used no more.
            const owed = way.direction === 'payable' ? '2000' : '1200';
            await w.inUse(owed, false);
            await refuses('openItemPost.creditAccountRetired', await of(['1']));
            await w.inUse(owed, true);
            await w.closed('2026-06-30');
            await refuses('ledger.closedBooks', await of(['1']));
            await w.closed(null);
            await issued(await of(['1']));
          }
          // It goes to the accounts of its paper, and is refused all the same
          // while nobody says which of two accounts is the one of its kind now.
          const plain = wayOf('sold_plain');
          const once = await issued(billOf(plain));
          await w.unnamed('revenue');
          await refuses('ledger.ambiguousRole', await back(plain, once, ['1']));
          await nameds('6000', '4010');
          const { done } = await both(await back(plain, once, ['1']));
          assert.match(JSON.stringify(done.stands), /"account":"4000"/u);
          await nameds('6000', '4000');
          // What is kept as a thing is not lowered by a credit.
          for (const local of ['bought_split', 'bought_split_taxed']) {
            const way = wayOf(local);
            const bill = await issued({
              ...billOf(way),
              lines: billOf(way).lines.map((line) => ({
                ...without(line, 'account'),
                kind: 'fixed_asset',
              })),
            });
            await refuses(
              'openItemPost.creditAssetLine',
              await back(way, bill, ['1']),
            );
          }
        });
        await t.test(
          'credits that are used on another paper count',
          async () => {
            for (const local of CLEARED) {
              const way = wayOf(local);
              const [one, two] = [
                await issued(billOf(way)),
                await issued(billOf(way)),
              ];
              const credit = await issued(await whole(way, one));
              const total = (await w.standing(way.local, two)).values.total!;
              await w.use([creditOf(way), credit], [local, two], total);
              await refuses(
                'openItemPost.creditOverInvoice',
                await back(way, two, ['0.01']),
              );
            }
          },
        );
        await t.test('a void gives the room back, and no more', async () => {
          for (const way of bills) {
            const bill = await issued(billOf(way));
            const first = await issued(await back(way, bill, ['4', '0.33']));
            const second = await issued(
              await back(way, bill, ['5', undefined, '7.77']),
            );
            const { room } = await voided(creditOf(way), first);
            assert.deepEqual(
              room!.lines.map((one) => one.left),
              ['5.05', '0.33', '0.00'],
            );
            await refuses(over(way), await back(way, bill, ['5.06']));
            const third = await issued(await back(way, bill, ['5.05', '0.33']));
            assert.deepEqual(
              await left(bill, first, second, third),
              [],
              way.local,
            );
            // All of them void, and then the paper itself.
            await voided(creditOf(way), third);
            await voided(creditOf(way), second);
            await voided(way.local, bill);
            assert.deepEqual(await left(bill), []);
          }
        });

        const drawn = { went: 0, refused: 0 };
        await t.test('credits from a fixed seed', async () => {
          const before = { ...pressed };
          let seed = 4_417;
          const dice = <T>(some: readonly T[]): T => {
            seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
            return some[Math.floor((seed / 2 ** 32) * some.length)]!;
          };
          const coins = () =>
            dice([
              '0.01',
              '0.05',
              '0.07',
              '1',
              '3.33',
              '9.99',
              '33.35',
              '0.15',
            ]);
          for (let n = 0; n < 26; n++) {
            const way = dice(bills);
            const currency = way.tax ? 'CAD' : dice(['CAD', 'USD']);
            const draft = billOf(way, currency, [coins(), coins(), coins()]);
            const bill = await issued({
              ...draft,
              lines: draft.lines.map((line) => ({
                ...line,
                ...(way.tax
                  ? {
                      code: dice([
                        ...['BOTH', 'BOTH', 'ONLY-A', 'ONLY-H', 'NONE'],
                        ...(way.direction === 'payable'
                          ? ['ONLY-N', 'OURS']
                          : []),
                      ]),
                    }
                  : {}),
              })),
            });
            const stands: string[] = [];
            for (let k = 0; k < dice([2, 3, 5]); k++) {
              const amounts = draft.lines.map(({ amount }) =>
                dice([undefined, amount!, '0.01', '0.02', '0.5', '3']),
              );
              if (!amounts.some(Boolean)) continue;
              const one = await both(
                await back(way, bill, amounts, {
                  ...{ currency, day: dice([DAY, LATER]) },
                }),
              );
              if (one.done.stands) stands.push(one.id);
              if (stands.length && dice([0, 0, 1]))
                await voided(creditOf(way), stands.pop()!);
            }
            // The rest of it, line by line: then nothing of it is left.
            const last = await w.takenBackRead(
              ...([creditOf(way), COMPANY, bill, COMPANY] as const),
            );
            const rest = w
              .roomOf(way.local, last)
              .lines.map(({ left: one }) =>
                one === '0.00' ? undefined : one.replace(/\.?0+$/u, ''),
              );
            if (rest.some(Boolean))
              stands.push(
                await issued(await back(way, bill, rest, { currency })),
              );
            if (currency === 'CAD')
              assert.deepEqual(
                await left(bill, ...stands),
                [],
                JSON.stringify(draft),
              );
            else await nothing(JSON.stringify(draft), bill, ...stands);
          }
          drawn.went = pressed.went - before.went;
          drawn.refused = pressed.refused - before.refused;
          assert.ok(drawn.went >= 50, JSON.stringify(drawn));
          assert.ok(drawn.refused >= 10, JSON.stringify(drawn));
        });
        await t.test(
          'two companies with the same numbers: one changes nothing of the other',
          async () => {
            const other = await w.another();
            const rows = (company: string) =>
              w.query(
                `SELECT to_jsonb(x) AS one FROM platform.ledger_entries x WHERE company_id = $1
                 UNION ALL SELECT to_jsonb(b) FROM platform.ledger_balances b WHERE company_id = $1 ORDER BY 1`,
                company,
              );
            await w.begin('2026-02-01', other);
            for (const [kind, code] of CHART)
              if (!code.endsWith('10')) await w.account(kind, code, other);
            for (const way of bills.filter(
              ({ tax, against }) => !tax && against === 'oneKind',
            )) {
              const more = { company: other };
              const theirs = await issued({ ...billOf(way), ...more });
              const ours = await issued(billOf(way));
              const mine = await rows(COMPANY);
              const credit = await both(await whole(way, theirs, more));
              assert.match(String(credit.done.stands!.values.number), /-0*1$/u);
              assert.deepEqual(await rows(COMPANY), mine);
              const its = await rows(other);
              await issued(await whole(way, ours));
              assert.deepEqual(await rows(other), its);
            }
          },
        );
        await t.test('the books balance in both moneys', async () => {
          const [sums] = await w.query<Record<'n' | 'off', number>>(
            `SELECT count(*)::int AS n, count(*) FILTER (WHERE d <> 0 OR h <> 0)::int AS off
               FROM (SELECT entry_id, sum(CASE side WHEN 'D' THEN amount ELSE -amount END) AS d, sum(CASE side WHEN 'D' THEN home_amount ELSE -home_amount END) AS h
                       FROM platform.ledger_lines GROUP BY 1) e`,
          );
          assert.ok(sums!.n > 200, JSON.stringify(sums));
          assert.equal(sums!.off, 0);
        });
        t.diagnostic(
          `${JSON.stringify(pressed)}, drawn ${JSON.stringify(drawn)}, coins left ${String(coinsLeft)}, by code ${JSON.stringify([...met])}`,
        );
      },
    );
  },
);
