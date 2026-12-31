// postgres-suite: postgres-451 (estimate 60 s)
/**
 * BOOKS-READ-1: a report of 500 lines is read whole by the assistant, whatever
 * the size of a page; it answers the question that was asked, for the time and
 * the account that were named, or says in words what it does not know.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { person, type Bag } from '../helpers/books-ask-world.js';
import { toTheEnd } from '../helpers/books-read-world.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const LEDGER = 'northstar.app:query.bookkeeping_gl_detail';
const linesOf = (part: Bag, table: string): Bag[] =>
  (part.rows as Bag[]).filter((one) => one.table === table);

test(
  'a report is whole, and answers what was asked',
  { timeout: 600_000 },
  async (t) => {
    await withResultMarks('books-read-report', 'bill', async (w) => {
      const company = await w.company();
      const other = await w.company();
      const { session, query } = person(w, company);
      const refused = async (queryId: string, input: Bag): Promise<string> => {
        const { content, isError } = await session.call('erp_query', {
          queryId,
          ...input,
        });
        assert.equal(isError, true, JSON.stringify(content));
        return String((content as Bag).error);
      };

      await w.pool.query(
        "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),'1010','northstar.ledger:role.cash',true,'Bank')",
        [...w.scope, company],
      );
      // Ten papers of 50 lines: 49 costs and what the bank paid for them.
      const papers = await Promise.all(
        Array.from({ length: 10 }, (_, at) => {
          const cents = Array.from({ length: 49 }, (_, n) => 100 * at + n + 1);
          const money = (sum: number) => String(sum / 100);
          return w.journal(
            company,
            [
              ...cents.map((one) => ['6000', 'debit', money(one)] as const),
              ['1010', 'credit', money(cents.reduce((a, b) => a + b, 0))],
            ],
            {},
            { date: `2025-${String(at + 1).padStart(2, '0')}-10` },
          );
        }),
      );
      for (const paper of papers) await paper.post();
      const {
        rows: [account],
      } = await w.pool.query<{ account_id: string }>(
        "SELECT account_id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code='1010'",
        [company],
      );
      const all = { from: '2025-01-01', asOf: '2025-12-31' };

      await t.test('each line exactly once', async () => {
        for (const limit of [undefined, 30, 100]) {
          const parts = await toTheEnd(
            (more) => query(LEDGER, { recordId: company, inquiry: all }, more),
            limit,
          );
          const lines = parts.flatMap((part) => linesOf(part, 'Journal lines'));
          assert.equal(lines.length, 500);
          // By the entry and the line of it.
          assert.equal(
            new Set(
              lines.map(
                ({ row }) => `${row['Entry number']}/${row['Line number']}`,
              ),
            ).size,
            500,
          );
          // What has no pages of its own stands there once.
          assert.equal(
            parts.flatMap((part) => linesOf(part, 'Account totals')).length,
            2,
          );
          assert.match(
            String(parts.at(-1)!.given),
            /Journal lines: \d+ to 500 of 500$/u,
          );
          assert.match(
            String(parts[0]!.given),
            /Journal lines: 1 to \d+ of more than 50$/u,
          );
        }
      });

      await t.test('its time and its account', async () => {
        for (const args of [
          { inquiry: { from: '2025-05-01', asOf: '2025-05-31' } },
          // Beside the record, or by the word on the page, or without it.
          { recordId: company, from: '2025-05-01', through: '2025-05-31' },
        ]) {
          const parts = await toTheEnd((more) =>
            query(LEDGER, { ...args, account: account!.account_id }, more),
          );
          const lines = parts.flatMap((part) => linesOf(part, 'Journal lines'));
          assert.deepEqual(
            lines.map(({ row, figures }) => [
              row['Accounting date'],
              row['Account code'],
              figures.Credit,
            ]),
            [
              // 4.01 to 4.49.
              ['2025-05-10', '1010', '208.25 CAD'],
            ],
          );
          assert.equal(parts.length, 1);
          assert.equal(parts[0]!.given, undefined);
        }
      });

      await t.test('what it does not know, it says', async () => {
        const words = await refused(LEDGER, {
          arguments: {
            recordId: company,
            shop: 'North',
            from: '2025-05-01',
          },
        });
        assert.match(
          words,
          /does not know "shop", so nothing is given\. .*"account" \(Account ID, text\).* A right example: \{"queryId":"[^"]+gl_detail","arguments":\{"inquiry"/u,
        );
        assert.match(
          await refused(LEDGER, { arguments: { account: 'Bank' } }),
          /cannot take one of these values/u,
        );
        assert.match(
          await refused(LEDGER, { arguments: { from: '2025-02-31' } }),
          /"from" \(From\): /u,
        );
        assert.match(
          await refused(LEDGER, {
            arguments: { through: '2025-05-31', asOf: '2025-06-30' },
          }),
          /said twice/u,
        );
      });

      await t.test('a mark holds its question and its books', async () => {
        const { nextCursor } = await query(LEDGER, { inquiry: all });
        assert.match(
          await refused(LEDGER, {
            arguments: { ...all, account: account!.account_id },
            cursor: nextCursor,
          }),
          /of another question, or what was given before it has changed/u,
        );
        await (
          await w.journal(
            company,
            [
              ['6000', 'debit', '7'],
              ['1010', 'credit', '7'],
            ],
            {},
            { date: '2025-04-11' },
          )
        ).post();
        assert.match(
          await refused(LEDGER, {
            arguments: { inquiry: all },
            cursor: nextCursor,
          }),
          /of another question, or what was given before it has changed/u,
        );
      });

      await t.test('another company has no part in it', async () => {
        const { content } = await person(w, other).session.call('erp_query', {
          queryId: LEDGER,
          arguments: { recordId: company, inquiry: all },
        });
        assert.doesNotMatch(JSON.stringify(content), /"figures"|\d\.\d\d/u);
      });
    });
  },
);
