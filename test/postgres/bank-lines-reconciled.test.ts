// postgres-suite: postgres-930 (estimate 60 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import { line, RECONCILE, withBankLines } from '../helpers/bank-lines-world.js';

// BANK-LINES-1: a reconciliation points at lines. It freezes its lines, never its days.

test(
  'a reconciliation stands on the lines that came',
  { timeout: 600_000 },
  async (t) => {
    await withBankLines('bank-reconciled', async (w) => {
      const who = await w.person([RECONCILE]);
      const start = (
        company: string,
        account: string,
        more: Readonly<Record<string, unknown>>,
      ) =>
        w.step(who, 'statement', company, {
          bankAccountId: account,
          currency: 'CAD',
          ...more,
        });
      /** Every line of the open reconciliation is matched with an entry of its own, and it is finished. */
      const finish = async (
        company: string,
        account: string,
        other: string,
        reconciliationId: unknown,
      ) => {
        const { rows } = await w.pool.query<{
          n: number;
          day: string;
          amount: string;
        }>(
          "SELECT line_number AS n, to_char(statement_date,'YYYY-MM-DD') AS day, amount FROM platform.bank_statement_lines WHERE reconciliation_id=$1 ORDER BY 1",
          [reconciliationId],
        );
        const match = [];
        for (const { n, day, amount } of rows) {
          const out = Number(amount) < 0;
          const entryId = await w.entry(
            company,
            day,
            out ? other : account,
            out ? account : other,
            Math.abs(Number(amount)),
          );
          match.push({ statementLine: n, entryId, lineNumber: out ? 2 : 1 });
        }
        const named = { bankAccountId: account, currency: 'CAD' };
        if (match.length)
          assert.equal(
            (await w.step(who, 'match', company, { ...named, match })).said,
            'done',
          );
        const review = await w.as(
          who,
          async (client) =>
            (
              await client.query<{
                r: {
                  outstandingItems: number;
                  outstanding: number;
                  reviewToken: string;
                  difference: number;
                };
              }>('SELECT platform.bank_completion_review($1,$2,$3,$4) AS r', [
                company,
                w.at.release,
                w.at.fence,
                JSON.stringify(named),
              ])
            ).rows[0]!.r,
        );
        const done = await w.step(who, 'complete', company, {
          ...named,
          expectedOutstandingCount: review.outstandingItems,
          expectedOutstandingTotal: review.outstanding,
          expectedReview: review.reviewToken,
        });
        return { said: done.said, review };
      };

      await t.test(
        'it takes the lines of its days, and needs no line typed; a late one comes in and the next start asks',
        async () => {
          const { id, account } = await w.company({
            '1000': 'cash',
            '6000': 'expense',
          });
          const [bank, cost] = [account['1000']!, account['6000']!];
          const file = (lines: Parameters<typeof w.came>[0], more = {}) =>
            w.bringIn(who, id, w.came(lines, { bankAccountId: bank, ...more }));
          await file([
            line('2026-05-02', 100000, 'In'),
            line('2026-05-31', -5000, 'Morning'),
          ]);
          const May = {
            periodStart: '2026-05-01',
            periodEnd: '2026-05-31',
            openingBalance: '0',
          };
          assert.equal(
            (await start(id, bank, { ...May, closingBalance: '940.00' })).said,
            'bank.statementDoesNotAddUp: -1000',
          );
          const { said, made } = await start(id, bank, {
            ...May,
            closingBalance: '950.00',
          });
          assert.deepEqual([said, made!.lines], ['done', 2]);
          // What it holds is not taken back, also while it is open.
          const [came] = await w
            .rows<{ row_id: string }>(who, id, 'bank_source_statements')
            .then((all) =>
              all.filter(
                (x) =>
                  (x as unknown as { statement: string }).statement ===
                  'statement.csv',
              ),
            );
          assert.equal(
            (
              await w.step(who, 'statement', id, {
                act: 'takeBack',
                importId: came!.row_id,
                reason: 'x',
              })
            ).said,
            'bank.linesBound: 2',
          );
          assert.equal(
            (await finish(id, bank, cost, made!.reconciliationId)).said,
            'done',
          );
          // That evening 60.00 went out. It comes in, held by none, and is said to be late.
          const late = await file([
            line('2026-05-31', -6000, 'Evening'),
            line('2026-06-03', -100, 'June'),
          ]);
          assert.equal((late.told as unknown as { late: number }).late, 1);
          assert.equal(late.said, 'done');
          const June = {
            periodStart: '2026-06-01',
            periodEnd: '2026-06-30',
            openingBalance: '950.00',
            closingBalance: '889.00',
          };
          assert.equal((await start(id, bank, June)).said, 'bank.lateLines: 1');
          const asked = (await w.review(who, id, {
            start: { bankAccountId: bank, currency: 'CAD', ...June },
          })) as unknown as {
            late: { lineId: string }[];
            lines: number;
            closing: string;
          };
          assert.deepEqual(
            [asked.late.length, asked.lines, asked.closing],
            [1, 1, '95000'],
          );
          assert.equal(
            (await start(id, bank, { ...June, late: [] })).said,
            'bank.statementDoesNotAddUp: -6000',
          );
          assert.equal(
            (await start(id, bank, { ...June, late: [came!.row_id] })).said,
            'bank.lateLineRefused',
          );
          const june = await start(id, bank, {
            ...June,
            late: [asked.late[0]!.lineId],
          });
          assert.deepEqual([june.said, june.made!.lines], ['done', 2]);
          const { rows } = await w.pool.query(
            "SELECT to_char(statement_date,'YYYY-MM-DD') AS day FROM platform.bank_statement_lines WHERE reconciliation_id=$1 ORDER BY line_number",
            [june.made!.reconciliationId],
          );
          // It keeps its true day.
          assert.deepEqual(rows, [
            { day: '2026-05-31' },
            { day: '2026-06-03' },
          ]);
          assert.equal(
            (await finish(id, bank, cost, june.made!.reconciliationId)).said,
            'done',
          );
        },
      );

      await t.test(
        'a line that a reconciliation holds does not change: the file says to undo that first',
        async () => {
          const { id, account } = await w.company({ '1000': 'cash' });
          const bank = account['1000']!;
          const args = (amount: number, more = {}) =>
            w.came([line('2026-05-02', amount, 'Hotel', 'H7')], {
              bankAccountId: bank,
              ...more,
            });
          await w.bringIn(who, id, args(-10000));
          const { made } = await start(id, bank, {
            periodStart: '2026-05-01',
            periodEnd: '2026-05-31',
            openingBalance: '0',
            closingBalance: '-100.00',
          });
          const changed = await w.bringIn(
            who,
            id,
            args(-11000, { says: { changed: 'changed' } }),
          );
          assert.equal(changed.said, 'bank.lineBound');
          // Another line it may be, and then it comes in, held by none.
          assert.equal(
            (
              await w.bringIn(
                who,
                id,
                args(-11000, { says: { changed: 'other' } }),
              )
            ).said,
            'done',
          );
          // Discarded, it lets go of what came by a file, and that line stays.
          const named = {
            bankAccountId: bank,
            currency: 'CAD',
            reason: 'again',
          };
          assert.equal((await w.step(who, 'discard', id, named)).said, 'done');
          assert.equal((await w.standing(who, id)).length, 2);
          const { rows } = await w.pool.query(
            'SELECT held FROM platform.bank_statement_lines WHERE reconciliation_id=$1',
            [made!.reconciliationId],
          );
          assert.deepEqual(rows, [{ held: false }]);
          const again = await start(id, bank, {
            periodStart: '2026-05-01',
            periodEnd: '2026-05-31',
            openingBalance: '0',
            closingBalance: '-210.00',
          });
          assert.equal(again.made!.lines, 2);
        },
      );

      await t.test(
        'what is typed at the start is counted beside what stands, and goes with a discard',
        async () => {
          const { id, account } = await w.company({ '1000': 'cash' });
          const bank = account['1000']!;
          await w.bringIn(
            who,
            id,
            w.came([line('2026-05-02', -500, 'Coffee')], {
              bankAccountId: bank,
            }),
          );
          const { said, made } = await start(id, bank, {
            periodStart: '2026-05-01',
            periodEnd: '2026-05-31',
            openingBalance: '0',
            closingBalance: '-10.00',
            lines: [
              line('2026-05-02', -500, 'coffee'),
              line('2026-05-02', -500, 'Coffee'),
            ],
          });
          assert.deepEqual([said, made!.lines], ['done', 2]);
          await w.step(who, 'discard', id, {
            bankAccountId: bank,
            currency: 'CAD',
            reason: 'again',
          });
          assert.deepEqual(await w.standing(who, id), [
            '2026-05-02 -5.00 Coffee',
          ]);
        },
      );

      await t.test(
        'a discard names the later files that counted its typed lines as here',
        async () => {
          const { id, account } = await w.company({ '1000': 'cash' });
          const bank = account['1000']!;
          const typed = [
            line('2026-05-02', -500, 'Coffee'),
            line('2026-05-09', -700, 'Oil'),
          ];
          const May = {
            periodStart: '2026-05-01',
            periodEnd: '2026-05-31',
            openingBalance: '0',
            closingBalance: '-12.00',
          };
          assert.equal(
            (await start(id, bank, { ...May, lines: typed })).said,
            'done',
          );
          const file = (
            lines: Parameters<typeof w.came>[0],
            fileName: string,
          ) =>
            w.bringIn(
              who,
              id,
              w.came(lines, { bankAccountId: bank, fileName }),
            );
          assert.equal(
            (await file([...typed, line('2026-06-01', -1, 'x')], 'bank.csv'))
              .said,
            'done',
          );
          // Days of none of its lines: nothing of it was counted there.
          assert.equal(
            (await file([line('2026-07-03', -1, 'y')], 'july.csv')).said,
            'done',
          );
          const named = { bankAccountId: bank, currency: 'CAD' };
          const told = await w.review(who, id, { discard: named });
          assert.deepEqual(told, { lines: 2, again: ['bank.csv'] });
          const done = await w.step(who, 'discard', id, {
            ...named,
            reason: 'again',
          });
          assert.deepEqual(done.made!.bringInAgain, ['bank.csv']);
          assert.deepEqual(await w.review(who, id, { discard: named }), {
            refused: 'bank.reconciliationUnavailable',
          });
          // Brought in again, as it says, they are here.
          assert.equal((await w.standing(who, id)).length, 2);
          assert.equal(
            (await file([...typed, line('2026-06-01', -1, 'x')], 'bank.csv'))
              .said,
            'done',
          );
          assert.equal((await w.standing(who, id)).length, 4);
        },
      );

      await t.test(
        'what is owed on a card adds up with its signs, and paying it costs nothing twice',
        async () => {
          const { id, account } = await w.company({
            '1000': 'cash',
            '2100': 'other_current_liability',
            '6000': 'expense',
          });
          const [bank, card, cost] = [
            account['1000']!,
            account['2100']!,
            account['6000']!,
          ];
          await w.step(who, 'statement', id, {
            act: 'nameAccount',
            bankAccountId: card,
            takes: 'yes',
          });
          await w.bringIn(
            who,
            id,
            w.came(
              [
                line('2026-05-04', -231040, 'Tyres'),
                line('2026-05-20', 100000, 'Payment'),
              ],
              {
                bankAccountId: card,
                openingBalance: 0,
                closingBalance: -131040,
              },
            ),
          );
          await w.bringIn(
            who,
            id,
            w.came([line('2026-05-20', -100000, 'Card')], {
              bankAccountId: bank,
            }),
          );
          // Both sides of one entry: the card is owed less, the bank holds less.
          const paid = await w.entry(id, '2026-05-20', card, bank, 100000);
          const bought = await w.entry(id, '2026-05-04', cost, card, 231040);
          const left = async () =>
            (
              await w.rows<{ stands: string; words: string }>(
                who,
                id,
                'bank_source_not_matched',
              )
            )
              .map((x) => `${x.stands} ${x.words.replace(/ \d+$/u, '')}`)
              .sort();
          assert.deepEqual(await left(), [
            'books Journal entry',
            'books Journal entry',
            'books Journal entry',
            'statement Card',
            'statement Payment',
            'statement Tyres',
          ]);
          // 0.00 owed at the start, 1,310.40 at the end.
          const May = {
            periodStart: '2026-05-01',
            periodEnd: '2026-05-31',
            openingBalance: '0',
          };
          const onCard = await start(id, card, {
            ...May,
            closingBalance: '-1310.40',
          });
          assert.equal(onCard.said, 'done');
          const matched = await w.step(who, 'match', id, {
            bankAccountId: card,
            currency: 'CAD',
            match: [
              { statementLine: 1, entryId: bought, lineNumber: 2 },
              { statementLine: 2, entryId: paid, lineNumber: 1 },
            ],
          });
          assert.equal(matched.said, 'done');
          const atBank = await start(id, bank, {
            ...May,
            closingBalance: '-1000.00',
          });
          assert.equal(atBank.said, 'done');
          assert.equal(
            (
              await w.step(who, 'match', id, {
                bankAccountId: bank,
                currency: 'CAD',
                match: [{ statementLine: 1, entryId: paid, lineNumber: 2 }],
              })
            ).said,
            'done',
          );
          assert.deepEqual(await left(), []);
          const { rows } = await w.pool.query(
            'SELECT sum(amount)::text AS cost FROM platform.ledger_lines WHERE company_id=$1 AND account_id=$2',
            [id, cost],
          );
          assert.deepEqual(rows, [{ cost: '231040' }]);
          const [statement] = await w
            .rows<{ row_id: string; closing: string; books: string }>(
              who,
              id,
              'bank_source_statements',
            )
            .then((all) => all.filter(({ closing }) => closing === '-1310.40'));
          assert.equal(statement!.books, '-1310.40');
        },
      );

      await t.test(
        'the fee and the interest of an account that owes are booked from their lines, and what comes back is plus',
        async () => {
          const { id, account } = await w.company({
            '2100': 'other_current_liability',
            '6100': 'bank_fees',
            '6200': 'other_expense',
            '7000': 'other_income',
          });
          const card = account['2100']!;
          await w.step(who, 'statement', id, {
            act: 'nameAccount',
            bankAccountId: card,
            takes: 'yes',
          });
          await w.bringIn(
            who,
            id,
            w.came(
              [
                line('2026-05-30', -1200, 'Yearly fee'),
                line('2026-05-31', -345, 'Interest'),
                line('2026-05-31', 500, 'Money back'),
              ],
              { bankAccountId: card, openingBalance: 0, closingBalance: -1045 },
            ),
          );
          const begun = await start(id, card, {
            periodStart: '2026-05-01',
            periodEnd: '2026-05-31',
            openingBalance: '0',
            closingBalance: '-10.45',
          });
          assert.equal(begun.said, 'done');
          for (const [at, on] of ['6100', '6200', '7000'].entries())
            assert.equal(
              (
                await w.step(who, 'post', id, {
                  bankAccountId: card,
                  currency: 'CAD',
                  statementLine: at + 1,
                  accountId: account[on],
                })
              ).said,
              'done',
            );
          const { rows } = await w.pool.query<{ code: string; net: string }>(
            `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
               FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
              WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`,
            [id],
          );
          assert.deepEqual(
            rows.map(({ code, net }) => `${code} ${net}`),
            ['2100 -1045', '6100 1200', '6200 345', '7000 -500'],
          );
        },
      );

      await t.test(
        '5,000 lines come in at once, and the list reads them fast',
        async (s) => {
          const { id, account } = await w.company({ '1000': 'cash' });
          const lines = Array.from({ length: 5000 }, (_, at) =>
            line(
              `2026-0${String(1 + (at % 6))}-${String(1 + (at % 27)).padStart(2, '0')}`,
              -100 - (at % 900),
              `Shop ${String(at % 40)}`,
            ),
          );
          const args = w.came(lines, { bankAccountId: account['1000'] });
          const time = async <T>(what: string, work: () => Promise<T>) => {
            const from = performance.now();
            const result = await work();
            const took = performance.now() - from;
            s.diagnostic(`${what}: ${String(Math.round(took))} ms`);
            return { result, took };
          };
          const told = await time('review', () => w.review(who, id, args));
          const came = await time('write', () =>
            w.step(who, 'statement', id, {
              ...args,
              act: 'bringIn',
              expectedPlan: told.result!.expectedPlan,
            }),
          );
          assert.equal(came.result.said, 'done');
          const list = await time('list', () =>
            w.rows(who, id, 'bank_source_lines'),
          );
          assert.equal(list.result.length, 5000);
          const left = await time('not matched', () =>
            w.rows(who, id, 'bank_source_not_matched'),
          );
          assert.equal(left.result.length, 5000);
          const again = await time('the same file again', () =>
            w.review(who, id, args),
          );
          assert.deepEqual(Object.keys(again.result!.found!), ['here']);
          const total = lines.reduce((sum, one) => sum + one.amount, 0);
          const started = await time('start on 5,000', () =>
            start(id, account['1000']!, {
              periodStart: '2026-01-01',
              periodEnd: '2026-06-30',
              openingBalance: 0,
              closingBalance: total,
            }),
          );
          assert.equal(started.result.made!.lines, 5000);
          for (const { took } of [told, came, list, left, again])
            assert.ok(took < 10_000, String(took));
        },
      );
    });
  },
);
