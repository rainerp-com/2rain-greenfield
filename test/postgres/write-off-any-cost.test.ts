// postgres-suite: postgres-849 (estimate 110 s)
/**
 * MADE-COST-1, part 5, on PostgreSQL: a harbour keeps what its members never pay
 * on an account of the kind Expense, beside gifts on one of the kind Other
 * expense. One write-off type may name either; no other kind of account is
 * offered or taken, and the books hold exactly what was left.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps } from '../helpers/books-gaps-world.js';
import {
  firstOf,
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  LOST,
  MOORING,
  mooringInvoice,
  mooringPayment,
  neverPaid,
} from '../helpers/write-off-designs.js';

const type = (local: string) => `${NS}:entity.${local}`;

test(
  'a write-off goes to the cost account that is named, Expense or Other expense, and to no other kind',
  { timeout: 700_000 },
  async () => {
    const chain: Json[] = [mooringInvoice()];
    chain.push(mooringPayment(chain));
    chain.push(
      neverPaid(chain, 'northstar.openitem:credit.written_off_any_cost'),
    );
    const off = bookButton(chain, MOORING, 'writeOff', 'This is never paid');
    await withMonthlyBooks(
      'write-off-any-cost',
      [...chain, off.button],
      async (w) => {
        const g = booksGaps(w);
        const account = async (code: string, role: string, label: string) => {
          const id = randomUUID();
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [COMPANY, id, code, `northstar.ledger:role.${role}`, label],
          );
          return id;
        };
        const unpaid = await account('6810', 'expense', 'Members who left');
        const gifts = await account('6960', 'other_expense', 'Gifts');
        const goods = await account('5810', 'cost_of_sales', 'Cost of berths');
        const member = await w.supplier('Member One');
        const bill = async (amount: string) => {
          const recordId = randomUUID();
          const own = (local: string) => `${NS}:field.${MOORING}_${local}`;
          await g.done(`${MOORING}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Berth 7',
              [own('currency')]: 'CAD',
              [own('document_date')]: firstOf(-1),
            },
            relations: { [`${NS}:relation.${MOORING}_customer`]: member },
          });
          await g.done(`${MOORING}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [own('lines_line_number')]: '1',
              [own('lines_item')]: 'Berth',
              [own('lines_amount')]: amount,
            },
            relations: { [`${NS}:relation.${MOORING}_lines_parent`]: recordId },
          });
          await w.issue(MOORING, recordId, undefined, COMPANY);
          return recordId;
        };
        const at = (record: string) => g.at(MOORING, record, off.actionId);
        const asked = (chosen: string) => ({
          reason: 'Gone without a word',
          day: today(),
          account: chosen,
        });
        const [first, second, third] = [
          await bill('60.00'),
          await bill('12.35'),
          await bill('1.00'),
        ];
        const before = await w.books();

        const form = await at(first).open();
        assert.match(form.html, /6810 Members who left/u);
        assert.match(form.html, /6960 Gifts/u);
        assert.doesNotMatch(form.html, /5810 Cost of berths/u);
        for (const [record, chosen] of [
          [first, unpaid],
          [second, gifts],
        ] as const) {
          const review = await at(record).review(asked(chosen));
          assert.equal(review.status, 200, review.text.slice(0, 800));
          const done = await at(record).yes(review, randomUUID());
          assert.match(done.text, /What was left is written off/u);
        }
        const refused = await at(third).review(asked(goods));
        assert.doesNotMatch(refused.text, /What is posted/u);
        assert.match(refused.text, /Choose an account that is in use/u);

        // 73.35 was owed; 60.00 and 12.35 are not any more, and each is a cost.
        assert.deepEqual(await w.books(), {
          ...before,
          1100: '100',
          6810: '6000',
          6960: '1235',
        });
        assert.equal((await w.documents(type(LOST))).length, 2);
      },
    );
  },
);
