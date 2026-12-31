// postgres-suite: postgres-259 (estimate 44 s)
/**
 * BATCH-271, a joined test on PostgreSQL: a supplier's bill from the old system
 * (MOVE-IN-1) is paid in a payment run like any other, and the cash flow
 * statement (BOOKS-MONTH-1) shows that payment and nothing of the opening:
 * 450.00 brought in, payable 0.00, bank -450.00, opening balances unchanged.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  BILL_TYPE,
  firstOf,
  NS,
  ticksToPay,
  supplierTypes,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  booksReportUrl,
  cashFlowReport,
} from '../helpers/source-report-designs.js';
import { asDrafted } from '../helpers/as-drafted.js';
import { authoredWith } from '../helpers/change-history-fixture.js';
import { formOf, pastedBills } from '../helpers/move-in-world.js';

const CASH_FLOW = cashFlowReport();

test(
  'an opening supplier bill is paid in a run, and only the payment is cash',
  { timeout: 900_000 },
  () =>
    withMonthlyBooks(
      'batch-271-opening',
      [
        supplierTypes(),
        ticksToPay(),
        CASH_FLOW,
        asDrafted(authoredWith([supplierTypes()]), {
          kind: 'declareOpenItemCarryIn',
          entity: BILL_TYPE,
        }),
      ],
      async (w) => {
        await w.asOwner(
          "SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance','Opening balances',true)",
          [COMPANY],
        );
        await w.supplier('Supplier A');
        const start = firstOf(-8);
        const before = new Date(Date.parse(start) - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const cash = async (from: string, through: string) => {
          const page = await w.visit(
            booksReportUrl(w.app.baseUrl, CASH_FLOW, COMPANY, {
              from,
              through,
            }),
          );
          assert.equal(page.status, 200, page.text.slice(0, 500));
          return page.text;
        };

        const list = `${w.app.baseUrl}/?${new URLSearchParams({
          importFile: `${NS}:surface.custom_office_bill_list`,
          importCompany: COMPANY,
        }).toString()}`;
        const read = await w.visit(
          list,
          pastedBills(
            [['Supplier A', 'OLD-7', before, '', '450.00']],
            '450.00',
          ),
        );
        assert.equal(read.status, 200, read.text.slice(0, 900));
        const entered = await w.visit(list, formOf(read.html));
        assert.match(entered.text, /Added 1 record/u);
        assert.deepEqual(await w.books(), {
          '2000': '-45000',
          '3900': '45000',
        });
        const [bill] = await w.documents(BILL_TYPE);
        assert.equal(bill!.balance, '450');
        assert.doesNotMatch(
          await cash(start, today()),
          /450\.00/u,
          'a bill of the old system moved cash',
        );

        const run = w.listUrl('custom_office_bill');
        const open = await w.visit(run);
        const name = `tick_${bill!.id}`;
        const ticked = new RegExp(
          `name="${name}" type="checkbox" value="([^"]+)"`,
          'u',
        ).exec(open.html);
        assert.ok(ticked, 'an opening bill is not among those to pay');
        const review = await w.visit(run, {
          [name]: ticked[1]!,
          tickButton: 'Pay the ticked bills',
          ask_date: today(),
          ask_account: w.accounts.get(`${COMPANY} 1010`)!,
          tickStep: 'review',
        });
        assert.match(review.text, /1 row, CAD 450\.00/u);
        const paid = await w.visit(run, {
          ...review.fields,
          tickStep: 'press',
        });
        assert.match(paid.text, /Done: 1 row, CAD 450\.00/u);
        assert.deepEqual(
          await w.books(),
          { '1010': '-45000', '2000': '0', '3900': '45000' },
          'the payment of an opening bill is not payable against the bank',
        );
        assert.equal((await w.documents(BILL_TYPE))[0]!.state, 'settled');
        const flow = await cash(firstOf(0), today());
        assert.match(
          flow,
          /Suppliers and costs owed 0\.00 450\.00 -450\.00/u,
          'the payment of an opening bill is not in the cash flow',
        );
        assert.match(flow, /Movement 0\.00 450\.00 -450\.00/u);
      },
    ),
);
