// postgres-suite: postgres-591 (estimate 90 s)
/**
 * CUSTOMER-TERMS-1 on PostgreSQL, the side we owe: a supplier's bill is due
 * after the days agreed with that supplier, else the company's. The list of
 * bills to pay and "Who we owe" read the bill's own date, and an old bill
 * brought in keeps the date it came with.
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
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { asDrafted } from '../helpers/as-drafted.js';
import { authoredWith } from '../helpers/change-history-fixture.js';
import { formOf, pastedBills } from '../helpers/move-in-world.js';

const plus = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
/** As a list writes a day. */
const shownDay = (day: string) =>
  new Date(day).toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    year: 'numeric',
  });

test('a supplier’s bill is due after his days', { timeout: 900_000 }, () =>
  withMonthlyBooks(
    'customer-terms-supplier',
    [
      supplierTypes(),
      ticksToPay(),
      { kind: 'declareDueTerms', entity: BILL_TYPE, companyDays: '30' },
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
      const due = async (id: string) =>
        (await w.world.read('custom_office_bill', id)).values[
          `${NS}:field.custom_office_bill_due_date`
        ];
      const days = async (id: string, count: number) => {
        const done = await w.world.invoke('party_update', {
          recordId: id,
          expectedRevision: (await w.world.read('party', id)).revision,
          patch: { [`${NS}:field.custom_party_days_to_pay`]: String(count) },
        } as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const day = firstOf(-2);
      const steel = await w.supplier('Steel');
      const paper = await w.supplier('Paper');
      await days(steel, 14);
      const first = await w.bill(steel, 'Plates', '100', day);
      const second = await w.bill(paper, 'Rolls', '50', day);
      assert.equal(await due(first), plus(day, 14));
      assert.equal(await due(second), plus(day, 30));
      // Agreed anew: what is issued stays, the next one follows.
      await days(steel, 60);
      assert.equal(await due(first), plus(day, 14));
      assert.equal(
        await due(await w.bill(steel, 'Bars', '25', day)),
        plus(day, 60),
      );

      const open = await w.visit(w.listUrl('custom_office_bill'));
      for (const shown of [plus(day, 14), plus(day, 30), plus(day, 60)])
        assert.ok(
          open.text.includes(shownDay(shown)),
          open.text.slice(0, 1200),
        );
      const owed = await w.visit(
        `${w.app.baseUrl}/?openAccounts=payable&company=${COMPANY}&account=${steel}`,
      );
      // 100.00 and 25.00 stand in different ages, by their own dates.
      assert.match(owed.text, /We owe Paper .*50\.00.* Steel .*100\.00/u);
      assert.doesNotMatch(owed.text, /Steel 0\.00 0\.00 0\.00 125\.00/u);

      // Brought in from the old system: its own date, not ours.
      const list = `${w.app.baseUrl}/?${new URLSearchParams({
        importFile: `${NS}:surface.custom_office_bill_list`,
        importCompany: COMPANY,
      }).toString()}`;
      const old = plus(firstOf(-8), -20);
      const read = await w.visit(
        list,
        pastedBills([['Steel', 'OLD-1', old, plus(old, 3), '7.00']], '7.00'),
      );
      const entered = await w.visit(list, formOf(read.html));
      assert.match(entered.text, /Added 1 record/u, read.text.slice(0, 900));
      const { rows } = await w.pool.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM ${w.table(BILL_TYPE).name}
          WHERE ${w.table(BILL_TYPE).column(`${NS}:field.custom_office_bill_due_date`)} = $1`,
        [plus(old, 3)],
      );
      assert.equal(rows[0]!.n, '1');
    },
  ),
);
