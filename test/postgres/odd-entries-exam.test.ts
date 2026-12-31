// postgres-suite: postgres-897 (estimate 120 s)
/**
 * EXPLAIN-1: the rules a company would take first, over the books of the exam
 * (BOOKS-EXAM-1): five months in which two mistakes were planted, and the exam
 * month as it should have been booked. Both mistakes are found, with at most
 * five false alarms in all six months together.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BOOKS_COLUMNS as C } from '../../packages/canonical-model/src/books-sources.js';
import {
  ODD,
  ODD_SOURCE,
} from '../../packages/canonical-model/src/odd-source.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { companyChanges } from '../books-exam/company.js';
import {
  read,
  rightEvents,
  type Books,
  type Month,
} from '../books-exam/month.js';
import { withSeat } from '../books-exam/seat.js';
import { booksAuthored } from '../helpers/monthly-books-designs.js';
import { applied } from '../helpers/books-ask-design.js';
import { oddList } from '../helpers/odd-entries-world.js';

/** The days from the first paper of the exam to today. */
const SINCE = Math.ceil(
  (Date.now() - Date.parse('2026-06-01T00:00Z')) / 86_400_000,
);
const COSTS = [`${C.group}=operating`, `${C.group}=costOfSales`];
const rule = (label: string, more: object) => ({
  kind: 'declareOddRule',
  source: 'northstar.ledger:source.posted_lines',
  label,
  day: C.day,
  figure: C.net,
  ...more,
});
const RULES = [
  rule('Booked twice', {
    how: 'twice',
    by: [C.code, C.party, C.job],
    days: '0',
  }),
  rule('A new account for a supplier', {
    how: 'together',
    first: C.party,
    second: C.code,
    least: '3',
    only: COSTS,
  }),
  rule('A cost on the wrong side', {
    how: 'side',
    by: [C.code],
    least: '5',
    only: COSTS,
  }),
  rule('Round sums', {
    how: 'round',
    round: ['CAD 100 from 500'],
    only: COSTS,
  }),
];

test(
  'EXPLAIN-1: both planted mistakes of the exam, with at most five false alarms',
  { timeout: 900_000 },
  async (t) => {
    const books = read<Books>('test/books-exam/answers/books.json');
    const month = read<Month>('test/books-exam/answers/month-1.json');
    const ruled = applied(booksAuthored(companyChanges() as never), RULES);
    await withSeat(
      'odd-entries-exam',
      books,
      async (seat) => {
        await seat.history();
        const odd = () =>
          seat.w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const found = await seat.w.app.runtime.rowsOfRecord(
                view as unknown as RequestRuntimeView,
                {
                  sourceId: ODD_SOURCE,
                  company: COMPANY,
                  days: SINCE,
                  most: 1_000,
                },
              );
              assert.ok(found, 'the odd entries are not told');
              assert.equal(found.leftOut, false);
              return found.rows.map(({ values }) => ({
                rule: String(values[ODD.rule]).split(':odd.')[1],
                day: values[ODD.day],
                title: values[ODD.title],
                about: values[ODD.about],
                beside: values[ODD.beside],
              }));
            },
          );
        const planted = (rows: Awaited<ReturnType<typeof odd>>) => ({
          twice: rows.filter(
            (one) => one.rule === 'booked_twice' && one.day === '2026-08-31',
          ),
          account: rows.filter(
            (one) =>
              one.rule === 'a_new_account_for_a_supplier' &&
              /FA-715/u.test(String(one.title)),
          ),
        });
        await t.test('in the five months before', async () => {
          const rows = await odd();
          const { twice, account } = planted(rows);
          assert.equal(twice.length, 1, 'the entry booked twice is not found');
          assert.equal(account.length, 1, 'the wrong account is not found');
          assert.match(String(account[0]!.beside), /never with 6400/u);
          assert.ok(rows.length - 2 <= 5, JSON.stringify(rows));
        });
        await t.test('with the exam month after them', async () => {
          await seat.floor(month);
          const right = rightEvents(month, true);
          for (const event of right)
            if ('party' in event && !seat.parties.has(event.party))
              await seat.party(event.party, event.party, `S-${event.party}`);
          await seat.enterAll(right);
          const rows = await odd();
          const { twice, account } = planted(rows);
          assert.equal(twice.length, 1);
          assert.equal(account.length, 1);
          t.diagnostic(
            `false alarms in six months: ${String(rows.length - 2)}`,
          );
          assert.ok(rows.length - 2 <= 5, JSON.stringify(rows));
        });
      },
      undefined,
      [...RULES, oddList(ruled)] as never,
    );
  },
);
