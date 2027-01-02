// postgres-suite: postgres-409 (estimate 222 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { unseatOwner } from '../helpers/staff-books-start.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { billInitial, creditBench } from '../helpers/staff-credit-lines.js';
import { BILL, CREDIT, REFUND, TYPED } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

// CREDIT-PART-1, review B1: a credit note with typed lines and a credit of
// invoice lines count together. In either order, all credits of an invoice
// take at most what it billed, and the review names what is already there.
test('typed and line credits together never take more than the invoice billed, in either order', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const model = await session.active();
      const c = await creditBench(f, session, model.permissions);
      const { b, customer } = c;
      const words = async (id: string) => (await c.review(id)).review.summary;
      const lines = (
        invoice: { lines: readonly string[] },
        ...amounts: string[]
      ) => amounts.map((amount, at) => [invoice.lines[at]!, amount] as const);

      // ---- a typed credit used on nothing warns and is not counted
      const first = await c.bill(customer, '35', '65');
      const whole = await c.typed('100');
      const again = await c.credit(first, lines(first, '35', '65'));
      assert.match(
        await words(again),
        /also has credit not used on any invoice: GC-0*1 \(CAD 100\.00\)\. If it was given for this invoice, do not credit the same amount again\./u,
        'an unused credit of the customer was not named',
      );

      // ---- 100 typed and used, then 100 by line: refused
      await c.useTyped(whole.id, first.id, '100');
      assert.equal((await b.header(BILL, first.id)).balance, '0');
      await c.refusedAs(
        again,
        /only CAD 0(?:\.00)? is left to credit, and this credit takes 100\.00/u,
        'an invoice credited by a typed credit was credited again',
      );

      // ---- 40 typed, then 60 by line: allowed, and not one cent more
      const second = await c.bill(customer, '35', '65');
      const part = await c.typed('40');
      await c.useTyped(part.id, second.id, '40');
      await c.refusedAs(
        await c.credit(second, lines(second, '35', '25.01')),
        /only CAD 60\.00 is left to credit, and this credit takes 60\.01/u,
        'one cent more than was billed was credited by line',
      );
      const rest = await c.credit(second, lines(second, '35', '25'));
      await b.issue(CREDIT, rest, (shown) => {
        assert.match(
          shown,
          /Credits already taken off this invoice: GC-0*2 \(CAD 40\.00\)\./u,
          'the review did not name the typed credit',
        );
        assert.doesNotMatch(shown, /not used on any invoice/u);
        assert.match(shown, /owes by CAD 60\.00, from CAD 60\.00\./u);
        assert.match(shown, /The credited lines stay billed/u);
      });
      assert.equal((await b.header(BILL, second.id)).balance, '0');

      // ---- 60 by line, then 40 typed: allowed, and not one cent more
      const third = await c.bill(customer, '35', '65');
      const uses = (await b.applied('custom_use_bill_credit')).map((u) => u.id);
      const lined = await c.credit(third, lines(third, '35', '25'));
      await b.issue(CREDIT, lined);
      await c.release(lined, uses);
      assert.equal((await b.header(BILL, third.id)).balance, '100');
      const late = await c.typed('50');
      const books = await b.ledger();
      await assert.rejects(
        c.useTyped(late.id, third.id, '40.01'),
        /only CAD 40\.00 of what it billed is left to credit, and this would use 40\.01/u,
        'a typed credit took more than the line credits left',
      );
      assert.equal((await b.header(BILL, third.id)).balance, '100');
      await c.useTyped(late.id, third.id, '40');
      assert.equal((await b.header(BILL, third.id)).balance, '60');
      await assert.rejects(
        c.useTyped(late.id, third.id, '0.01'),
        /only CAD 0(?:\.00)? of what it billed is left/u,
      );
      assert.deepEqual(await b.ledger(), books, 'a use of a credit posted');

      // ---- a typed credit used between the review and the confirmation
      const fourth = await c.bill(customer, '35', '65');
      const open = await c.review(await c.credit(fourth, lines(fourth, '35')));
      const between = await c.typed('20');
      await c.useTyped(between.id, fourth.id, '20');
      const before = await b.ledger();
      await assert.rejects(
        c.confirm(open),
        /openItemPost\.previewChanged/u,
        'a credit was confirmed on a review that missed an earlier credit',
      );
      assert.deepEqual(await b.ledger(), before);

      // ---- a typed credit paid back is on no invoice, and is named as paid back
      const { other, scope } = c;
      const payBack = async (
        credit: { id: string; number: string | null },
        amount: string,
        left: string,
      ) =>
        b.use(
          REFUND,
          await b.draftUse(REFUND, other, amount),
          credit.id,
          `Apply CAD ${amount}.00 from ${credit.number!}. Available CAD ${left}.00.`,
        );
      const settled = await c.bill(other, '35', '65');
      await c.paid(settled.id, '100', other);
      const yesterday = new Date(b.terms.document_date + 'T00:00:00Z');
      yesterday.setUTCDate(yesterday.getUTCDate() - 1);
      const early = await c.typed(
        '7',
        other,
        yesterday.toISOString().slice(0, 10),
      );
      const withdrawn = await c.typed('11', other);
      await c.voided(TYPED, withdrawn.id);
      const goodwill = await c.typed('100', other);
      await payBack(goodwill, '100', '100');
      assert.equal((await b.header(TYPED, goodwill.id)).balance, '0');
      const twice = await c.credit(settled, lines(settled, '35', '65'), {
        party: other,
      });
      const told = await words(twice);
      assert.ok(
        told.includes(
          `not used on any invoice: ${goodwill.number!} (CAD 100.00, paid back)`,
        ),
        'a credit already paid back was not named',
      );
      // BATCH-256: a business that bills later can give the credit first, so
      // one dated before the invoice is named while some of it is left to use.
      assert.ok(
        told.includes(`, ${early.number!} (CAD 7.00).`),
        'a live credit dated before the invoice was not named',
      );
      assert.ok(!told.includes(withdrawn.number!), 'a void credit was named');
      await payBack(early, '7', '7');
      assert.ok(
        !(await words(twice)).includes(early.number!),
        'an older credit with nothing left to use was named',
      );

      // ---- 100 typed: 40 used on another invoice, 60 free, then 25 paid back
      const elsewhere = await c.bill(other, '50');
      const split = await c.typed('100', other);
      await c.useTyped(split.id, elsewhere.id, '40');
      assert.ok(
        (await words(twice)).includes(`${split.number!} (CAD 60.00)`),
        'the free part of a partly used credit was not named',
      );
      await payBack(split, '25', '60');
      const both = `${split.number!} (CAD 60.00, of which CAD 25.00 paid back)`;
      assert.ok(
        (await words(twice)).includes(both),
        'a part paid back was not said',
      );

      // ---- before the books start the review still names earlier credits
      // The draft is another kind of credit with the same ID as the
      // earlier one. The review must still mention the earlier use of 40.
      const atStart = await c.credit(elsewhere, lines(elsewhere, '1'), {
        party: other,
        recordId: split.id,
      });
      const {
        rows: [start],
      } = await f.pool.query<{ day: string }>(
        `SELECT books_start::text AS day FROM platform.ledger_companies
          WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`,
        scope,
      );
      const booksStart = (day: string | null) =>
        c.tamper(
          `UPDATE platform.ledger_companies SET books_start=$4
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`,
          [...scope, day],
        );
      await booksStart(null);
      const unposted = await words(atStart);
      await booksStart(start!.day);
      assert.doesNotMatch(unposted, /books|account|journal/iu);
      assert.ok(
        unposted.includes(
          `already taken off this invoice: ${split.number!} (CAD 40.00).`,
        ),
        'an earlier credit was not named before the books start',
      );

      // ---- the page names it first, and suggests no refund as if none was made
      await b.issue(CREDIT, twice, (shown) => {
        const named = shown.indexOf(
          `${goodwill.number!} (CAD 100.00, paid back)`,
        );
        const refund = shown.indexOf('refund it');
        assert.ok(named >= 0 && named < refund, 'a refund was suggested first');
        assert.match(
          shown,
          /The invoice owes nothing now, so the whole credit stays the customer’s\. Before you refund it or use it on another invoice, check the other credit named above/u,
          'a refund was suggested as if nothing had gone back',
        );
      });

      // ---- a credit this person may not read is said without its details
      const fifth = await c.credit(fourth, lines(fourth, '35'));
      assert.match(await words(fifth), /GC-0*4 \(CAD 20\.00\)/u);
      await unseatOwner(
        f.pool,
        f.realm,
        'northstar.app:permission.' + TYPED + '_read',
      );
      const hidden = await words(fifth);
      assert.match(
        hidden,
        /taken off this invoice: 1 credit not shown here\./u,
      );
      assert.doesNotMatch(hidden, /GC-/u, 'an unreadable credit was named');
      await booksStart(null);
      const beforeBooks = await words(atStart);
      await booksStart(start!.day);
      assert.match(
        beforeBooks,
        /taken off this invoice: 1 credit not shown here\./u,
      );
      assert.doesNotMatch(
        beforeBooks,
        /GC-|CAD 40\.00/u,
        'a restricted review disclosed the other credit',
      );
    },
    {
      drafts: true,
      initial: billInitial(
        'payment',
        'typedCredit',
        'lineCredit',
        'typedRefund',
      ),
    },
  );
});
