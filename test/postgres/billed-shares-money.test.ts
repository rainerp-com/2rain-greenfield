// postgres-suite: postgres-314 (estimate 120 s)
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { creditBench } from '../helpers/staff-credit-lines.js';
import {
  BILL,
  CREDIT,
  PAYMENT_LINE,
  RECEIPT,
} from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';
import { PHASE, PROJECT, sharesInitial } from '../helpers/shares-setup.js';
import { visibleText } from '../helpers/visible-text.js';

// EVERY-LINKED-1, with books: a phase of 10,000.00 with a deposit of 2,000.00
// is billed at 40 %. The page tells the 800.00 to take off apart from what was
// really applied, and what a credit note took back; a bill with money on it is
// not voided, and the shares that are billed stay as they are.
test('a share, its deposit really applied and a part of it credited: the page and the books agree', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, customer } = c;
      const project = await b.create(
        PROJECT,
        { name: 'Hall', currency: 'CAD' },
        { customer },
      );
      const phase = await b.create(
        PHASE,
        {
          line_number: '1',
          phase: 'Frame',
          agreed: '10000',
          deposit: '2000',
        },
        { parent: project },
      );
      const press = async (upTo: string) => {
        const { capabilityResult } = await b.invoke(
          await b.request(`${PROJECT}_customer_bill_generate`, {
            recordId: project,
            expectedRevision: 1,
            shares: [{ lineId: phase, upTo }],
          }),
        );
        const { documentId } = capabilityResult as { documentId: string };
        await b.invoke(
          await b.request(`${BILL}_update`, {
            recordId: documentId,
            expectedRevision: (await b.header(BILL, documentId)).revision,
            patch: {
              [`northstar.app:field.${BILL}_document_date`]:
                b.terms.document_date,
            },
          }),
        );
        return documentId;
      };
      const page = async () => visibleText(await b.page(PROJECT, project));
      const lineOf = async (bill: string) =>
        (
          await f.pool.query<{ id: string }>(
            `SELECT line_id::text AS id FROM platform.open_item_supplied_lines WHERE item_id = $1 AND released_at IS NULL`,
            [bill],
          )
        ).rows[0]!.id;

      const first = await press('40');
      await b.issue(BILL, first);
      const { number, balance } = await b.header(BILL, first);
      assert.equal(balance, '4000');
      assert.deepEqual(await b.net(), { receivable: 400000, revenue: -400000 });
      assert.match(
        await page(),
        new RegExp(
          `${number}: deposit to take off this bill CAD 800\\.00; money really applied to it so far CAD 0\\.00\\.`,
          'u',
        ),
        'the page called a deposit used that nobody applied',
      );

      // ---- 1,000.00 of the bill is credited and nothing is paid: the credit is
      // told as a credit, no cent of the deposit is off, no share comes back
      const note = await c.credit({ id: first }, [
        [await lineOf(first), '1000'],
      ]);
      await b.issue(CREDIT, note);
      assert.equal((await b.header(BILL, first)).balance, '3000');
      const credited = await page();
      assert.match(
        credited,
        /deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 0\.00, and credits of CAD 1,000\.00, which are no deposit\./u,
        'a credit note was told as deposit money',
      );
      assert.match(
        credited,
        /Billed so far 40 %, CAD 4,000\.00 of CAD 10,000\.00\. At most 60 % more, CAD 6,000\.00, is still to bill\./u,
      );
      assert.match(
        credited,
        /CAD 1,000\.00 of it was credited\. A credit gives no share back: to charge that again, add a line for it\./u,
        'the page is silent about a credit',
      );

      // ---- the customer's 2,000.00; 800.00 of it is applied by a person
      const receipt = await b.receive(customer, '2000');
      await b.apply(receipt.id, first, '800');
      assert.equal((await b.header(BILL, first)).balance, '2200');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '1200');
      assert.match(
        await page(),
        /deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 800\.00, and credits of CAD 1,000\.00, which are no deposit\./u,
      );
      assert.deepEqual(await b.net(), {
        receivable: 100000,
        revenue: -300000,
        undeposited_funds: 200000,
      });

      // ---- money stands on it: it is not voided, and its share stays billed
      await assert.rejects(
        c.voided(BILL, first),
        (error: Error) => {
          assert.match(error.message, /openItem\.notOpen/u);
          return true;
        },
        'a bill with a payment on it was voided',
      );
      assert.equal((await b.applied(PAYMENT_LINE)).length, 1);

      // ---- the rest: exactly 6,000.00, with 1,200.00 of the deposit
      const last = await press('100');
      await b.issue(BILL, last);
      assert.equal((await b.header(BILL, last)).balance, '6000');
      await b.apply(receipt.id, last, '1200');
      assert.equal((await b.header(BILL, last)).balance, '4800');
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '0');
      assert.match(await page(), /Nothing is left to bill\./u);
      assert.deepEqual(await b.net(), {
        receivable: 700000,
        revenue: -900000,
        undeposited_funds: 200000,
      });
    },
    { drafts: true, initial: sharesInitial() },
  );
});
