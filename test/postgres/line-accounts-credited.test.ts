// postgres-suite: postgres-651 (estimate 170 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  EXPENSE,
  lineAccountBench,
  OTHER_INCOME,
  REVENUE,
  SUPPLIER_BILL,
  SUPPLIER_CREDIT,
} from '../helpers/line-account-world.js';
import { saidInitial, USUAL } from '../helpers/said-account-design.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { creditBench } from '../helpers/staff-credit-lines.js';
import { BILL, CREDIT, TYPED } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import {
  supplierTaxes,
  TAX_A,
  TAX_B,
  TAX_H,
} from '../helpers/supplier-tax-world.js';

const NS = 'northstar.app:';

// BILL-ACCOUNT-1: a customer's invoice with 4000 Work and 4010 Hire, both of the
// kind Revenue, and a supplier's bill with 6000 and 6050 Rent. Invented rates:
// tax A 10 %, tax B 4 %, tax H 10 % of which half is claimed back.
test('a credit goes back to the account its line said, with tax and after a new number', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, accounts, credit, customer, scope } = c;
      const w = await lineAccountBench(f, model.permissions, c);
      const taxes = await supplierTaxes(
        f.pool,
        scope as [string, string, string],
      );
      await taxes.account('2100', [TAX_A], 'tax_payable');
      await taxes.account('2110', [TAX_B], 'tax_payable');
      await taxes.account('1300', [TAX_A, TAX_H]);
      await w.account('4010', REVENUE, 'Hire');
      await w.account('6050', EXPENSE, 'Rent');
      const draft = async (
        type: string,
        party: string,
        rows: readonly (readonly [
          amount: string,
          role: string,
          code?: string,
          account?: string,
        ])[],
      ) => {
        const id = await b.create(
          type,
          { name: 'Said', ...b.terms },
          { [party]: customer },
        );
        const lines: string[] = [];
        for (const [at, [amount, role, code, account]] of rows.entries())
          lines.push(
            await c.line(type, id, amount, {}, at + 1, {
              ...(role && { posting_role: role }),
              ...(code && { tax_code: code }),
              ...(account && { account_number: account }),
            }),
          );
        return { id, lines };
      };
      const renumber = (from: string, to: string) =>
        f.pool.query(
          'UPDATE platform.ledger_accounts SET account_code=$5 WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)',
          [...scope, from, to],
        );
      const swap = async () => {
        await renumber('4000', 'x');
        await renumber('4010', '4000');
        await renumber('x', '4010');
      };

      // ---- an invoice of three accounts, one of them the only one of its kind
      const bill = await draft(BILL, 'customer', [
        ['30', REVENUE, 'BOTH', '4000'],
        ['15', REVENUE, 'ONLY-A', '4010'],
        ['20', OTHER_INCOME, 'ONLY-A'],
      ]);
      await b.issue(BILL, bill.id);
      assert.deepEqual(await accounts(bill.id), [
        '1100 D 7270',
        '2100 C 650',
        '2110 C 120',
        '4000 C 3000',
        '4010 C 1500',
        '4500 C 2000',
      ]);
      const [work, hire, hall] = bill.lines as [string, string, string];

      // ---- the two accounts swap their numbers: the account stays the same
      await swap();
      const part = await credit(bill, [[hire, '5']]);
      await b.issue(CREDIT, part);
      assert.deepEqual(
        await accounts(part),
        ['1100 C 550', '2100 D 50', '4000 D 500'],
        'a credit followed the number and not the account',
      );
      await swap();

      // ---- switched off since: only what goes back there waits, by its name
      const active = (code: string, to: boolean) =>
        f.pool.query(
          'UPDATE platform.ledger_accounts SET active=$5 WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)',
          [...scope, code, to],
        );
      await active('4010', false);
      await c.refusedAs(
        await credit(bill, [[hire, '1']]),
        /booked on account 4010 Hire, which is no longer in use/u,
        'a credit went to an account that is switched off',
      );
      const half = await credit(bill, [[work, '10']]);
      await b.issue(CREDIT, half);
      assert.deepEqual(await accounts(half), [
        '1100 C 1140',
        '2100 D 100',
        '2110 D 40',
        '4000 D 1000',
      ]);
      await active('4010', true);
      const rest = await credit(bill, [
        [work, '20'],
        [hire, '10'],
        [hall, '20'],
      ]);
      await b.issue(CREDIT, rest);
      assert.deepEqual(await accounts(rest), [
        '1100 C 5580',
        '2100 D 500',
        '2110 D 80',
        '4000 D 2000',
        '4010 D 1000',
        '4500 D 2000',
      ]);
      assert.equal((await b.header(BILL, bill.id)).balance, '0');
      assert.deepEqual(await b.net(), {}, 'the books are not as before');

      // ---- SMALL-CURES-1: lines that said only their account, no kind: booked
      // as the kind of that account, and credited there.
      const unkind = await draft(BILL, 'customer', [
        ['30', '', 'ONLY-A', '4010'],
        ['20', '', 'ONLY-A', '4500'],
      ]);
      await b.issue(BILL, unkind.id);
      assert.deepEqual(await accounts(unkind.id), [
        '1100 D 5500',
        '2100 C 500',
        '4010 C 3000',
        '4500 C 2000',
      ]);
      const partly = await credit(unkind, [[unkind.lines[0]!, '10']]);
      await b.issue(CREDIT, partly);
      assert.deepEqual(
        await accounts(partly),
        ['1100 C 1100', '2100 D 100', '4010 D 1000'],
        'a line without a kind was credited elsewhere than it was booked',
      );
      const others = await credit(unkind, [
        [unkind.lines[0]!, '20'],
        [unkind.lines[1]!, '20'],
      ]);
      await b.issue(CREDIT, others);
      assert.deepEqual(await b.net(), {}, 'the books are not as before');

      // ---- a typed credit says its account too
      const typed = await b.create(
        TYPED,
        { name: 'Goodwill', ...b.terms },
        { customer },
      );
      await c.line(TYPED, typed, '4', {}, 1, { account_number: '4010' });
      await b.issue(TYPED, typed);
      assert.deepEqual(await accounts(typed), ['1100 C 400', '4010 D 400']);

      // ---- a supplier's bill: tax nobody claims back stays with its line
      const cost = await draft(SUPPLIER_BILL, 'supplier', [
        ['850', EXPENSE, 'ONLY-H', '6050'],
        ['120', EXPENSE, 'ONLY-A', '6000'],
      ]);
      await b.issue(SUPPLIER_BILL, cost.id);
      assert.deepEqual(
        await accounts(cost.id),
        [
          '1300 D 1200',
          '1300 D 4250',
          '2000 C 106700',
          '6000 D 12000',
          '6050 D 89250',
        ],
        'tax nobody claims back did not go with its line',
      );
      const clean = await draft(SUPPLIER_BILL, 'supplier', [
        ['850', EXPENSE, 'ONLY-A', '6050'],
        ['120', EXPENSE, 'ONLY-A', '6000'],
      ]);
      await b.issue(SUPPLIER_BILL, clean.id);
      const less = await w.supplierCredit(clean, [[clean.lines[0]!, '50']]);
      await b.issue(SUPPLIER_CREDIT, less);
      assert.deepEqual(await accounts(less), [
        '1300 C 500',
        '2000 D 5500',
        '6050 C 5000',
      ]);

      // TAX-IN-COST-1: of a tax claimed by half the credit gives back the
      // claimed half on its account and the other half on the line's own.
      const both = await w.supplierCredit(cost, [
        [cost.lines[0]!, '50'],
        [cost.lines[1]!, '20'],
      ]);
      await b.issue(SUPPLIER_CREDIT, both);
      assert.deepEqual(
        await accounts(both),
        [
          '1300 C 200',
          '1300 C 250',
          '2000 D 7700',
          '6000 C 2000',
          '6050 C 5250',
        ],
        'a credit gave back another tax than was claimed',
      );

      // ---- the usual account of a supplier fills the line in
      await f.pool.query(
        `UPDATE north_star_module.${USUAL.table} SET ${USUAL.column}='6050' WHERE record_id=$1`,
        [customer],
      );
      const usual = await draft(SUPPLIER_BILL, 'supplier', [
        ['850', EXPENSE, 'ONLY-A'],
        ['120', EXPENSE, 'ONLY-A', '6000'],
      ]);
      await b.issue(SUPPLIER_BILL, usual.id);
      assert.deepEqual(
        await accounts(usual.id),
        ['1300 D 9700', '2000 C 106700', '6000 D 12000', '6050 D 85000'],
        'the usual account of the supplier was not filled in',
      );

      // ---- the page asks at the line, before Issue, and Issue says it too
      const open = await draft(BILL, 'customer', [
        ['30', REVENUE, 'ONLY-A'],
        ['15', REVENUE, 'ONLY-A', '4010'],
      ]);
      const path =
        '/?' +
        new URLSearchParams({
          surface: `${NS}surface.${BILL}_detail`,
          record: open.id,
          [`${NS}parameter.${BILL}_get_legal_entity_scope`]: f.company,
        });
      const SAID =
        'Line 1 says no account, and this company has more than one of the kind “Revenue”: 4000 Sales, 4010 Hire. Choose one in “Account number” on that line; until then it is not issued.';
      const page = await session.visit(path);
      assert.equal(page.status, 200);
      assert.ok(
        page.html.includes(
          `<h2>Choose the account first</h2><div data-known="northstar.journals:source.accounts_to_choose"><p data-known-row="asked">${SAID}</p>`,
        ),
        'the draft did not ask for the account before Issue',
      );
      const form = await session.visit(
        path.replace(`${BILL}_detail`, `${BILL}_form`),
      );
      assert.equal(form.status, 200);
      assert.deepEqual(
        [...form.html.matchAll(/data-line-account-asked>([^<]*)</gu)].map(
          ([, words]) => words,
        ),
        ['Choose the account. This line can go to 4000 Sales, 4010 Hire.'],
        'the form did not ask for the account at its line',
      );
      for (const offered of ['4000 Sales (Revenue)', '4010 Hire (Revenue)'])
        assert.match(
          form.html,
          new RegExp(
            `<option value="${offered.slice(0, 4)}"[^>]*>${offered.replace(/[()]/gu, String.raw`\$&`)}<`,
            'u',
          ),
        );
      const pressed = await session.visit(
        path,
        new URLSearchParams({
          _csrf: csrf(session.handle),
          operationId: `${NS}operation.${BILL}_action_issue`,
          recordId: open.id,
          expectedRevision: String((await b.header(BILL, open.id)).revision),
        }),
      );
      assert.ok(pressed.html.includes(SAID), 'Issue did not name the line');
    },
    { drafts: true, initial: saidInitial() },
  );
});
