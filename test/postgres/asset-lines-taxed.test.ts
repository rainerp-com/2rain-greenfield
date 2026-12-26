// postgres-suite: postgres-732 (estimate 100 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EXPENSE,
  FIXED_ASSET,
  lineAccountBench,
  lineAccountInitial,
  SUPPLIER_BILL,
} from '../helpers/line-account-world.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { creditBench } from '../helpers/staff-credit-lines.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { supplierTaxes, TAX_A, TAX_H } from '../helpers/supplier-tax-world.js';

// ASSET-LINES-1 with sales tax: invented rates. Tax A 10 % is claimed back,
// tax B 4 % is not, tax H 10 % is by half. What nobody claims back is part of
// what each machine cost, on its own line, to the cent.
test('each machine on a taxed bill carries its own tax, and one is not credited away', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, scope, accounts } = c;
      const w = await lineAccountBench(f, model.permissions, c);
      const taxes = await supplierTaxes(
        f.pool,
        scope as [string, string, string],
      );
      await taxes.account('1300', [TAX_A, TAX_H]);
      /** What each bill line put on the asset account, by the line's place. */
      const byLine = async (bill: { id: string; lines: readonly string[] }) => {
        const { rows } = await f.pool.query<{ line: string; amount: string }>(
          `SELECT l.qualifier AS line,l.amount::text AS amount FROM platform.ledger_entries x
             JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4) AND l.role_id=$5`,
          [...scope, bill.id, FIXED_ASSET],
        );
        assert.equal(
          rows.length,
          bill.lines.filter((id) => rows.some((row) => row.line === id)).length,
          'a journal line names no line of its bill',
        );
        return bill.lines.map(
          (id) => rows.find((row) => row.line === id)?.amount ?? null,
        );
      };

      // ---- 14,400.00 each, tax B on one of them alone
      const loaders = await w.supplied(
        ['14400', FIXED_ASSET, 'BOTH'],
        ['14400', FIXED_ASSET, 'ONLY-A'],
      );
      assert.deepEqual(
        await byLine(loaders),
        ['1497600', '1440000'],
        'the tax nobody claims back is not on the machine that bears it',
      );
      assert.deepEqual(await accounts(loaders.id), [
        '1300 D 288000',
        '1500 D 1440000',
        '1500 D 1497600',
        '2000 C 3225600',
      ]);

      // ---- odd cents: every share is whole and the shares are the cost
      const odd = await w.supplied(
        ['33.33', FIXED_ASSET, 'BOTH'],
        ['33.33', FIXED_ASSET, 'BOTH'],
        ['33.35', FIXED_ASSET, 'ONLY-H'],
        ['10.13', EXPENSE, 'BOTH'],
      );
      const shares = (await byLine(odd)).slice(0, 3).map(Number);
      const legs = (await accounts(odd.id)).map((leg) => leg.split(' '));
      const sum = (side: string) =>
        legs
          .filter(([, at]) => at === side)
          .reduce((all, [, , amount]) => all + Number(amount), 0);
      assert.equal(sum('D'), sum('C'), 'the entry does not balance');
      // 100.01 and what is not claimed of 2 x 33.33 and 33.35: 1.33, 1.33 or
      // 1.34 of tax B (4 %), and half of 3.34 or 3.33 of tax H.
      for (const [at, [least, most]] of (
        [
          [3465, 3468],
          [3465, 3468],
          [3500, 3504],
        ] as const
      ).entries())
        assert.ok(
          shares[at]! >= least && shares[at]! <= most,
          `line ${String(at + 1)} carries ${String(shares[at])}`,
        );

      // ---- a supplier credit for one of the two: refused, nothing moves
      const one = await w.supplierCredit(loaders, [
        [loaders.lines[1]!, '14400'],
      ]);
      const before = await b.net();
      await w.supplierRefused(
        one,
        /booked as a fixed asset\. A credit would lower that account and not the asset/u,
        'a credit took a machine off its account',
      );
      assert.deepEqual(await b.net(), before);

      // ---- void: each machine leaves with its own tax, 0.00 stays
      for (const bill of [loaders, odd]) await c.voided(SUPPLIER_BILL, bill.id);
      assert.deepEqual(await b.net(), {}, 'a void left something behind');
    },
    { drafts: true, initial: lineAccountInitial('taxed') },
  );
});
