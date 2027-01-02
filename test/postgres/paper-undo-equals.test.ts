// postgres-suite: postgres-929 (estimate 400 s)
/**
 * PICK-2: making a paper void, as choices, held against the button as it is. On
 * PostgreSQL, through the gateway that a person presses at.
 * 1. Every way, before the books begin, in the money of the books and in another
 *    one: what the blocks say will stand there is what Void wrote, and a twin
 *    gets the same. What its Issue wrote still stands, and both together come to
 *    nothing on every account.
 * 2. What stands in the way: money on it, a credit of it, its stage, the days of
 *    the books, the bank, the register of assets: both refuse it by the same
 *    code, and no table has one row more. Once that is gone it goes.
 * 3. Papers from a fixed seed, in any stage: the same rows, the same no.
 * 4. Two companies with the same numbers never change each other.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { SaidOfVoid } from '../../packages/canonical-model/src/paper-undo-behavior.js';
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
  unchanged,
  without,
  type Draft,
  type Way,
} from '../helpers/paper-undo-world.js';

const LEFT_OUT = ['sold_loose', 'bought_loose_taxed'];
const bills = BILLS.filter(({ local }) => !LEFT_OUT.includes(local));
const money = MONEY.filter(({ local }) => !local.includes('loose'));
const credits = CREDITS.filter(({ of }) =>
  ['sold_plain', 'bought_split_taxed'].includes(of!),
);
const WAYS = [...bills, ...money];
const booked = bills.filter(({ against }) => against !== 'nothing');
const design = paperUndoDesign(
  [...WAYS, ...credits],
  [
    ...booked.map((way) => [moneyOf(way.direction), way.local] as const),
    ...credits.map((way) => [way.local, way.of!] as const),
  ],
);
const WHY: SaidOfVoid = { reason: 'It was typed twice' };
const IN_NONE = 'booksNotStarted';
const NOT_OPEN = 'openItem.notOpen';
const IN_WORDS = 'SEMANTIC_OPERATION_INPUT_INVALID';
const wayOf = (local: string) => WAYS.find((one) => one.local === local)!;

test(
  'a paper that is made void is the one that the blocks said, to the coin',
  { timeout: 900_000 },
  async (t) => {
    await withConfigWorld(
      'paper-undo',
      design,
      hireRelease(design),
      async (at) => {
        const w = await paperUndoWorld(at, design);
        await w.taxes();
        const today = (await w.booksRead(COMPANY)).today!;
        const pressed = { went: 0, refused: 0 };
        const met = new Map<string, number>();
        /** Written and issued. */
        const issued = async (draft: Draft): Promise<string> => {
          const id = await w.write(draft);
          const { code, said } = await w.pressIssue(
            ...([draft.type, id, draft.company] as const),
          );
          assert.equal(code, null, `${JSON.stringify(draft)}: ${said}`);
          return id;
        };
        /** What a paper left on every account, in both moneys. */
        const left = (id: string) =>
          w.query(
            `SELECT account_id, sum(CASE side WHEN 'D' THEN amount ELSE -amount END)::text AS amount,
                    sum(CASE side WHEN 'D' THEN home_amount ELSE -home_amount END)::text AS home
               FROM platform.ledger_lines JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
              WHERE x.record_id = $1 GROUP BY 1
             HAVING sum(CASE side WHEN 'D' THEN amount ELSE -amount END) <> 0 OR sum(CASE side WHEN 'D' THEN home_amount ELSE -home_amount END) <> 0`,
            id,
          );
        /** Planned by the blocks, and pressed: one answer. */
        const both = async (
          type: string,
          id: string,
          saying: SaidOfVoid | null = WHY,
          company?: string,
        ) => {
          const says = saying ?? undefined;
          const words = `${type} ${JSON.stringify(says)}`;
          const first = await w.standing(type, id, company);
          const plan = await w.planVoid(type, id, says, company);
          const before = plan.code === null ? undefined : await w.everything();
          const done = await w.pressVoid(type, id, says, company);
          assert.equal(
            done.code,
            plan.code,
            `${words}: ${done.said} / ${plan.said}`,
          );
          const since = await w.standing(type, id, company);
          if (before) {
            unchanged(before, await w.everything(), words);
            assert.deepEqual(since, first, words);
            met.set(plan.code!, (met.get(plan.code!) ?? 0) + 1);
            pressed.refused++;
          } else {
            assert.deepEqual(plan.stands, done.stands, words);
            // What its Issue wrote still stands, but for what is open of it.
            assert.deepEqual(
              { ...since, values: without(since.values, 'balance') },
              {
                ...first,
                values: without(first.values, 'balance'),
                stage: `custom_${type}_void`,
              },
              words,
            );
            assert.deepEqual(await left(id), [], words);
            pressed.went++;
          }
          return { plan, done };
        };
        const goes = async (...one: Parameters<typeof both>) => {
          const { plan, done } = await both(...one);
          assert.equal(plan.code, null, `${one[0]}: ${plan.said}`);
          return done.stands!;
        };
        const refuses = async (
          code: string,
          ...one: Parameters<typeof both>
        ) => {
          const { plan } = await both(...one);
          assert.equal(plan.code, code, `${one[0]}: ${plan.said}`);
        };
        const papers = (of: (way: Way) => boolean) => WAYS.filter(of);

        // Issued before the books begin, and still there when they have.
        const old: (readonly [Way, string])[] = [];
        const nothing = (way: Way): Draft =>
          way.money
            ? { ...full(way), amount: '0' }
            : {
                ...full(way),
                lines: [
                  {
                    amount: '0',
                    ...(way.tax ? { code: 'BOTH' } : {}),
                    ...(way.against === 'eachLine'
                      ? { kind: sayOf(way).kinds[0] }
                      : {}),
                  },
                ],
              };
        await t.test('every way, before the books begin', async () => {
          for (const way of WAYS) {
            // No account is there yet that a line could say.
            const draft = {
              ...full(way),
              ...(way.against === 'eachLine'
                ? {
                    lines: full(way).lines!.map((one) => ({
                      ...without(one, 'account'),
                      kind: sayOf(way).kinds[0],
                    })),
                  }
                : {}),
            };
            for (const says of [WHY, null]) {
              const stands = await goes(way.local, await issued(draft), says);
              assert.equal(
                stands.notBooked,
                way.against === 'nothing' ? 'undeclared' : IN_NONE,
              );
              assert.equal(stands.entry, null);
              assert.equal(stands.withdrawn, way.tax);
              assert.deepEqual(
                stands.said,
                says ? { ...WHY, again: 'bill' } : null,
              );
            }
            old.push([way, await issued(draft)]);
            old.push([way, await issued(nothing(way))]);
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

        await t.test('what was issued before they began', async () => {
          let inside = 0;
          for (const [way, id] of old) {
            const { total, tax } = (await w.standing(way.local, id)).values;
            if (way.against !== 'nothing' && way.tax && tax !== '0.00') {
              // Nobody has said in which return that tax would come back.
              inside++;
              await refuses('openItemPost.voidTaxBeforeBooks', way.local, id);
              continue;
            }
            const stands = await goes(way.local, id);
            assert.deepEqual(
              [stands.entry, stands.notBooked],
              [null, way.against === 'nothing' ? 'undeclared' : IN_NONE],
              `${way.local} ${total!}`,
            );
          }
          assert.equal(inside, 4);
          // Its type booked nothing when it was issued, and does now.
          for (const way of booked.filter(({ tax }) => !tax)) {
            const id = await issued(nothing(way));
            await w.trusted(
              ['SET LOCAL session_replication_role = replica', []],
              [
                "UPDATE platform.open_item_post_dispositions SET not_posted = 'undeclared' WHERE record_id = $1",
                [id],
              ],
            );
            await refuses('openItemPost.voidBeforeBooks', way.local, id);
          }
        });
        await t.test('every way, in the money of the books', async () => {
          for (const way of WAYS) {
            const stands = [];
            for (let twin = 0; twin < 2; twin++) {
              const id = await issued(full(way));
              const mine = await goes(way.local, id);
              stands.push({
                ...without(mine, 'number'),
                entry: JSON.stringify(mine.entry).replace(
                  /[\da-f]{8}-[\da-f-]{27}/gu,
                  'a line',
                ),
              });
              // Void is void.
              await refuses(NOT_OPEN, way.local, id);
              assert.equal(mine.entry !== null, way.against !== 'nothing');
            }
            assert.deepEqual(stands[0], stands[1]);
            // One of nothing is settled by itself, and can be made void.
            const none = await goes(way.local, await issued(nothing(way)));
            assert.equal(
              none.notBooked,
              way.against === 'nothing' ? 'undeclared' : 'zeroTotal',
            );
            // One that was never issued cannot.
            await refuses(NOT_OPEN, way.local, await w.write(full(way)));
          }
        });
        await w.dollars([DAY, '1.3725'], [today, '1.4011']);
        await w.account('cash', '1010', COMPANY, 'USD');
        await t.test(
          'in another money, at the worth it was booked',
          async () => {
            for (const way of papers(
              ({ against, tax }) => against !== 'nothing' && !tax,
            )) {
              const { entry } = await goes(
                way.local,
                await issued(full(way, 'USD')),
              );
              assert.deepEqual(
                [entry!.rate, entry!.rateDay, entry!.from, entry!.day],
                ['1.3725', DAY, 'entry', today],
              );
              assert.ok(entry!.lines.every(({ home }) => BigInt(home!) > 0n));
            }
          },
        );
        await t.test('with money on it, until that is taken off', async () => {
          for (const way of booked)
            for (const amount of ['0.01', 'all']) {
              const bill = await issued(full(way));
              const source = moneyOf(way.direction);
              const all = (await w.standing(way.local, bill)).values.total!;
              const paid = await issued({
                ...full(wayOf(source)),
                amount: amount === 'all' ? all : '50',
              });
              const used = await w.use(
                [source, paid],
                [way.local, bill],
                amount === 'all' ? all : amount,
              );
              for (const [type, id] of [
                [way.local, bill],
                [source, paid],
              ] as const)
                await refuses(NOT_OPEN, type, id);
              await w.takeOff([source, paid], way.local, used);
              const { stage, values } = await w.standing(way.local, bill);
              assert.deepEqual(
                [stage, values.balance],
                [`custom_${way.local}_open`, all],
              );
              await goes(way.local, bill);
              await goes(source, paid);
            }
        });
        await t.test('with a credit of it, until that is void', async () => {
          for (const credit of credits) {
            const way = wayOf(credit.of!);
            const bill = await issued(full(way));
            // Its last line; the first one is a thing of the register.
            const line = (await w.linesOf(way.local, bill)).at(-1);
            const back: Draft = {
              ...{ type: credit.local, of: bill, day: DAY },
              lines: [{ amount: '1.05', of: line!.recordId }],
            };
            // A draft of a credit is in the way of nothing.
            const draft = await w.write(back);
            const other = await issued(full(way));
            await goes(way.local, other);
            const first = await issued(back);
            await refuses(IN_WORDS, way.local, bill);
            // It is used on the bill: then that is what is said first.
            const used = await w.use(
              ...([[credit.local, first], [way.local, bill], '0.5'] as const),
            );
            await refuses(NOT_OPEN, way.local, bill);
            await refuses(NOT_OPEN, credit.local, first);
            await w.takeOff([credit.local, first], way.local, used);
            await refuses(IN_WORDS, way.local, bill);
            await goes(credit.local, first);
            await goes(way.local, bill);
            await refuses(NOT_OPEN, credit.local, draft);
          }
        });
        await t.test('the words that are asked', async () => {
          const way = wayOf('sold_plain');
          const id = await issued(full(way));
          for (const reason of ['', '  ', 'x'.repeat(501), 'two\nlines'])
            await refuses('openItem.voidInput', way.local, id, { reason });
          // No button billed it, so nothing of it could be left out.
          for (const one of WAYS) {
            const mine = await issued(full(one));
            await refuses('openItem.voidNothingDue', one.local, mine, {
              ...{ ...WHY, again: 'notBilled' },
            });
            const stands = await goes(one.local, mine, {
              ...{ reason: `  ${'x'.repeat(500)} `, again: 'bill' },
            });
            assert.equal(stands.said?.reason.length, 500);
            await refuses(
              one.direction === 'receivable' && !one.money
                ? NOT_OPEN
                : 'openItem.voidNothingDue',
              ...([one.local, mine, { ...WHY, again: 'notBilled' }] as const),
            );
          }
          await goes(way.local, id);
        });
        await t.test('in books that are closed', async () => {
          const ids = new Map<string, string>();
          for (const way of WAYS) ids.set(way.local, await issued(full(way)));
          await w.closed(today);
          for (const way of WAYS)
            if (way.against === 'nothing')
              await goes(way.local, ids.get(way.local)!);
            else
              await refuses(
                'ledger.closedBooks',
                way.local,
                ids.get(way.local)!,
              );
          // Through yesterday, its own day too: it is taken back today.
          await w.closed(
            new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10),
          );
          for (const way of WAYS)
            if (way.against !== 'nothing') {
              const { entry } = await goes(way.local, ids.get(way.local)!);
              assert.equal(entry!.day, today);
            }
          await w.closed(null);
        });
        await t.test('on accounts that are used no more', async () => {
          for (const way of papers(({ against }) => against !== 'nothing')) {
            const id = await issued(full(way));
            const codes = [
              ...new Set(
                (await w.standing(way.local, id)).entry === null
                  ? []
                  : JSON.stringify(
                      (await w.standing(way.local, id)).entry,
                    ).match(/(?<="account":")\d+/gu)!,
              ),
            ];
            assert.ok(codes.length >= 2);
            for (const code of codes) await w.inUse(code, false);
            await goes(way.local, id);
            for (const code of codes) await w.inUse(code, true);
          }
        });
        await t.test('what the bank and the register hold of it', async () => {
          const some = wayOf('sold_money');
          const id = await issued({ ...full(some), amount: '3' });
          // The one account of the bank in the money of the books.
          await w.inUse('1010', false);
          assert.equal(
            await w.books.deposit(w.driver, id, '3.00'),
            'succeeded',
          );
          await w.inUse('1010', true);
          await refuses('bank.receiptDeposited', some.local, id);
          const banked = wayOf('sold_bank');
          for (const finished of [false, true]) {
            const one = await issued(full(banked));
            await w.books.onStatement(one, finished);
            await refuses(
              finished ? 'bank.entryFinished' : 'bank.entryMatched',
              ...([banked.local, one] as const),
            );
          }
          const kept = wayOf('bought_split');
          const thing = await issued(full(kept));
          await w.capitalized(thing, true);
          await refuses('fixedAsset.sourceCapitalized', kept.local, thing);
          await w.capitalized(thing, false);
          await goes(kept.local, thing);
        });

        const drawn = { went: 0, refused: 0 };
        await t.test('papers from a fixed seed, in any stage', async () => {
          const before = { ...pressed };
          let seed = 90_210;
          const dice = <T>(some: readonly T[]): T => {
            seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
            return some[Math.floor((seed / 2 ** 32) * some.length)]!;
          };
          const coins = () =>
            dice(['0', '0.01', '0.05', '3.33', '9.99', '33.35', '1234.56']);
          for (let n = 0; n < 70; n++) {
            const way = dice(WAYS);
            const dollars = !way.tax && dice([0, 1]);
            const draft = full(way, dollars ? 'USD' : 'CAD');
            const more: Draft = {
              ...draft,
              ...(draft.amount === undefined
                ? {
                    lines: draft.lines!.map((one) => ({
                      ...{ ...one, amount: coins() },
                      ...(way.tax
                        ? { code: dice(['BOTH', 'ONLY-A', 'ONLY-H', 'NONE']) }
                        : {}),
                    })),
                  }
                : { amount: coins() }),
            };
            // What one coin is worth nothing for is issued by nobody.
            const id = await w.write(more);
            const stage = dice(['draft', 'open', 'open', 'paid']);
            if (stage === 'draft') {
              await refuses(NOT_OPEN, way.local, id);
              continue;
            }
            const { code, said } = await w.pressIssue(way.local, id);
            assert.equal(code, null, `${JSON.stringify(more)}: ${said}`);
            const total = (await w.standing(way.local, id)).values.total!;
            let used: (() => Promise<void>) | undefined;
            if (stage === 'paid' && booked.includes(way) && total !== '0.00') {
              const source = moneyOf(way.direction);
              const paid = await issued({
                ...full(wayOf(source), dollars ? 'USD' : 'CAD'),
                amount: '99999',
              });
              const part = dice(['0.01', total]);
              const use = await w.use(
                ...([[source, paid], [way.local, id], part] as const),
              );
              used = () => w.takeOff([source, paid], way.local, use);
            }
            const says = dice<SaidOfVoid | null>([
              WHY,
              null,
              { ...WHY, again: 'bill' },
            ]);
            if (used) {
              await refuses(NOT_OPEN, way.local, id, says);
              if (dice([0, 1, 1])) await used();
              else continue;
            }
            await goes(way.local, id, says);
            if (dice([0, 1])) await refuses(NOT_OPEN, way.local, id);
          }
          drawn.went = pressed.went - before.went;
          drawn.refused = pressed.refused - before.refused;
          assert.ok(drawn.went >= 40, JSON.stringify(drawn));
          assert.ok(drawn.refused >= 25, JSON.stringify(drawn));
        });
        await t.test(
          'two companies with the same numbers: one changes nothing of the other',
          async () => {
            const other = await w.another();
            const rows = (company: string) =>
              w.query(
                `SELECT to_jsonb(x) AS one FROM platform.ledger_entries x WHERE company_id = $1
                 UNION ALL SELECT to_jsonb(b) FROM platform.ledger_balances b WHERE company_id = $1
                 UNION ALL SELECT to_jsonb(v) FROM platform.open_item_voids v WHERE company_id = $1 ORDER BY 1`,
                company,
              );
            await w.begin('2026-02-01', other);
            for (const [kind, code] of CHART)
              if (!code.endsWith('10')) await w.account(kind, code, other);
            for (const way of papers(
              ({ tax, against }) => !tax && against !== 'eachLine',
            )) {
              const theirs = await issued({ ...full(way), company: other });
              const ours = await issued(full(way));
              const mine = await rows(COMPANY);
              const stands = await goes(way.local, theirs, WHY, other);
              assert.match(stands.number, /-0*1$/u);
              assert.deepEqual(await rows(COMPANY), mine);
              const its = await rows(other);
              await goes(way.local, ours);
              assert.deepEqual(await rows(other), its);
            }
            assert.ok((await rows(other)).length > 10);
          },
        );
        await t.test('books whose first day is still to come', async () => {
          const later = await w.another('LATER');
          await w.begin('2031-01-01', later);
          for (const way of papers(({ against }) => against === 'oneKind')) {
            if (way.tax) continue;
            const draft = { ...full(way), company: later };
            const id = await w.write(draft);
            const plan = await w.planIssue(way.local, id, later);
            const done = await w.pressIssue(way.local, id, later);
            assert.deepEqual(plan.stands, done.stands, done.said);
            assert.equal(done.stands!.notBooked, IN_NONE);
            const stands = await goes(way.local, id, WHY, later);
            assert.equal(stands.notBooked, IN_NONE);
          }
        });
        await t.test('the books balance in both moneys', async () => {
          const [sums] = await w.query<Record<'n' | 'off' | 'kept', number>>(
            `SELECT count(*)::int AS n, count(*) FILTER (WHERE d <> 0 OR h <> 0)::int AS off,
                    (SELECT count(*)::int FROM platform.ledger_entries WHERE reason_code = 'openItem.void') AS kept
               FROM (SELECT entry_id, sum(CASE side WHEN 'D' THEN amount ELSE -amount END) AS d, sum(CASE side WHEN 'D' THEN home_amount ELSE -home_amount END) AS h
                       FROM platform.ledger_lines GROUP BY 1) e`,
          );
          assert.ok(sums!.kept >= 90 && sums!.n > 200, JSON.stringify(sums));
          assert.equal(sums!.off, 0);
        });
        await t.test('without a calendar', async () => {
          const ids = new Map<string, string>();
          for (const way of WAYS) ids.set(way.local, await issued(full(way)));
          await w.noCalendar();
          for (const way of WAYS)
            if (way.against === 'nothing')
              await goes(way.local, ids.get(way.local)!);
            else
              await refuses(
                ...(['calendar.undeclared', way.local] as const),
                ids.get(way.local)!,
              );
        });
        t.diagnostic(
          `${JSON.stringify(pressed)}, drawn ${JSON.stringify(drawn)}, by code ${JSON.stringify([...met])}`,
        );
      },
    );
  },
);
