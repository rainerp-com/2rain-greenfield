// postgres-suite: postgres-259 (estimate 170 s)
/**
 * RETURN-CREDIT-1, the rules one by one: what is not credited and why, in the
 * words a person reads; a credit freed, lowered, restored or typed by hand;
 * credits given elsewhere; two invoices of one line; cents that do not divide.
 * Every amount is worked out in the comment beside it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  LINES,
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
import { BILL, CREDIT, CREDIT_LINE } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const ns = 'northstar.app:';

test('what came back is credited where it was billed, and never twice', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const kit = await w.item('KIT-2', '500');
      const drafts = async (invoice: string) =>
        (await w.credits()).filter(
          (c) => c.state === 'draft' && c.invoice === invoice,
        );
      const only = async (invoice: string) => {
        const [one, ...more] = await drafts(invoice);
        assert.ok(one && !more.length, 'expected one draft credit');
        return one;
      };
      const says = async (invoice: string) =>
        (await only(invoice)).lines.map((l) => [l.quantity, l.amount]);
      /** Shipped, billed and issued: one line of `quantity` for `amount`. */
      const sold = async (name: string, quantity: string, amount: string) => {
        const order = await w.order(name, [kit, quantity, amount]);
        const slip = await w.ship(order.id);
        const invoice = await w.billed(order.id);
        return { ...order, line: order.lines[0]!, slip, invoice };
      };
      const uses = async () => (await b.applied(CREDIT_LINE)).map((u) => u.id);

      await t.test('nothing billed, or only drafted: no credit', async () => {
        const order = await w.order('Unbilled', [kit, '3', '30']);
        const slip = await w.ship(order.id);
        await w.back(order.id, slip, [[order.lines[0]!, '1']]);
        await w.refusedCredit(
          order.id,
          /Line 1: nothing was billed for 1 that came back, so there is nothing to credit for it\./u,
          'goods that were never billed were credited',
        );
        await w.billed(order.id, false);
        await w.refusedCredit(
          order.id,
          /Line 1: 1 that came back is on an invoice that is still a draft\./u,
          'a draft invoice was credited',
        );
      });

      await t.test('three for ten cents, one at a time', async () => {
        // 0.10 / 3: 0.03, then 0.07 in all, then 0.10 in all.
        const s = await sold('Cents', '3', '0.1');
        for (const amount of ['0.03', '0.04', '0.03']) {
          await w.back(s.id, s.slip, [[s.line, '1']]);
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(await says(s.invoice.id), [['1', amount]]);
          await b.issue(CREDIT, (await only(s.invoice.id)).id);
        }
        assert.equal((await b.header(BILL, s.invoice.id)).balance, '0');
        await w.refusedCredit(s.id, /nothing left to credit/u, 'a cent more');
      });

      await t.test(
        'a voided credit frees its goods; a lowered one the rest',
        async () => {
          // 4 for 100.00, 25.00 each; 3 back are 75.00.
          const s = await sold('Freed', '4', '100');
          await w.back(s.id, s.slip, [[s.line, '3']]);
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(await says(s.invoice.id), [['3', '75']]);
          // The person lowers it to 1 and issues that.
          const draft = await only(s.invoice.id);
          await w.changeCredit(draft.id, { quantity: '1', amount: '25' });
          const before = await uses();
          await b.issue(CREDIT, draft.id);
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(await says(s.invoice.id), [['2', '50']]);
          await w.discard(await only(s.invoice.id));
          // The first is taken back whole: all 3 are to credit again.
          await w.release(draft.id, before);
          await w.voided(CREDIT, draft.id);
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(await says(s.invoice.id), [['3', '75']]);
        },
      );

      await t.test(
        'a removed draft put back is not a second credit',
        async () => {
          const s = await sold('Restored', '4', '100');
          await w.back(s.id, s.slip, [[s.line, '2']]);
          await w.done(w.draftCredit(s.id));
          const first = await only(s.invoice.id);
          await w.discard(first);
          await w.done(w.draftCredit(s.id));
          const second = await only(s.invoice.id);
          await w.restore(first);
          await b.issue(CREDIT, first.id);
          await w.refusedAs(
            second.id,
            /says that 2 of a line came back, and only 0 came back and are not on another credit note\. Lower the quantity and the amount, or empty the quantity/u,
            'the same goods were credited by two drafts',
          );
          // Without a quantity it is money, not goods: a person's own choice.
          await w.changeCredit(second.id, { quantity: null, amount: '10' });
          await b.issue(CREDIT, second.id);
          // 100.00 - 50.00 - 10.00
          assert.equal((await b.header(BILL, s.invoice.id)).balance, '40');
        },
      );

      await t.test(
        'a review shown before another credit is not confirmed',
        async () => {
          const s = await sold('Raced', '4', '100');
          await w.back(s.id, s.slip, [[s.line, '1']]);
          await w.done(w.draftCredit(s.id));
          const draft = await only(s.invoice.id);
          const shown = await w.review(draft.id);
          await b.issue(
            CREDIT,
            await w.credit(s.invoice, [[s.invoice.lines[0]!, '25']]),
          );
          const books = await b.ledger();
          await assert.rejects(
            w.confirm(shown),
            /only 0 came back and are not on another credit note/u,
            'goods credited by hand meanwhile were credited again',
          );
          assert.deepEqual(await b.ledger(), books);
        },
      );

      await t.test(
        'a credit used elsewhere, or on nothing, is named first',
        async () => {
          const other = await w.bill(w.customer, '60');
          const elsewhere = await w.typed('60');
          await w.useTyped(elsewhere.id, other.id, '60');
          const unused = await w.typed('12.5');
          // 7 for 252.00, 2 back: 72.00.
          const s = await sold('Named', '7', '252');
          await w.back(s.id, s.slip, [[s.line, '2']]);
          const shown = await w.preview(s.id);
          assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
          const { summary } = shown as { summary: string };
          const said = (id: { number: string | null }, rest: string) =>
            assert.ok(
              summary.includes(`${id.number!} of CAD ${rest}`),
              `not named: ${rest} in ${summary}`,
            );
          said(
            elsewhere,
            `60.00, ${b.terms.document_date}, was used on ${(await b.header(BILL, other.id)).number!}. It may already be for these goods.`,
          );
          said(
            unused,
            `12.50, ${b.terms.document_date}, is not used yet. It may already be for these goods.`,
          );
          // It warns; it refuses nothing and lowers nothing.
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(await says(s.invoice.id), [['2', '72']]);
          await w.discard(await only(s.invoice.id));
          // 200.00 typed and used on this invoice: 52.00 is left of 252.00.
          const typed = await w.typed('200');
          await w.useTyped(typed.id, s.invoice.id, '200');
          const capped = await w.preview(s.id);
          assert.match(
            (capped as { summary: string }).summary,
            /Only CAD 52\.00 of CB-0*\d+ is left to credit; the goods were billed at CAD 72\.00\./u,
          );
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(await says(s.invoice.id), [['2', '52']]);
          await b.issue(CREDIT, (await only(s.invoice.id)).id);
          assert.equal((await b.header(BILL, s.invoice.id)).balance, '0');
        },
      );

      await t.test(
        'goods that go out again stay on the bill they were on',
        async () => {
          const s = await sold('Again', '7', '252');
          await w.back(s.id, s.slip, [[s.line, '1']], true);
          const shown = await w.preview(s.id);
          assert.match(
            (shown as { summary: string }).summary,
            /Sending them again bills nothing by itself: the line stays billed\. To charge for them, add a new line\./u,
          );
          await w.ship(s.id);
          // The customer has all 7 again, and all 7 are billed.
          await w.refusedCredit(
            s.id,
            /Line 1: 1 that came back was sent again and is with the customer on the same bill, so it is not credited\./u,
            'goods the customer has were credited',
          );
          // And it is true that nothing bills them again by itself.
          await assert.rejects(w.billed(s.id, false), /Nothing new to bill/u);
        },
      );

      await t.test(
        'a line changed after it was billed is left to a person',
        async () => {
          const s = await sold('Changed', '4', '100');
          await w.back(s.id, s.slip, [[s.line, '1']]);
          // Fixture state: this design freezes the lines of an open order;
          // another may let them change.
          await w.tamper(
            `UPDATE ${w.table(`${ns}entity.${LINES}`)}
                SET ${w.column(`${LINES}_requested`)}=9, revision=revision+1
              WHERE record_id=$1`,
            [s.line],
          );
          await w.refusedCredit(
            s.id,
            /Line 1 was changed after CB-0*\d+ billed it, so how many were billed is not known\. Nothing is drafted for it: enter its credit by hand\./u,
            'a price per unit was guessed',
          );
        },
      );

      await t.test(
        'two invoices of one line: the newest first, each up to its own',
        async () => {
          const s = await sold('Two bills', '5', '100');
          await w.back(s.id, s.slip, [[s.line, '5']], true);
          // Fixture state: the first bill's claim is another button's, so the
          // same line can be billed a second time (as slips billed one by one).
          await w.tamper(
            `UPDATE platform.open_item_supplied_lines SET supply_key = 'fixture ' || supply_key WHERE item_id=$1`,
            [s.invoice.id],
          );
          const second = await w.billed(s.id);
          const slip = await w.ship(s.id);
          await w.back(s.id, slip, [[s.line, '2']]);
          // 7 back of 10 billed, 3 with the customer: 5 on the newest for
          // 100.00, 2 on the first for 40.00.
          const shown = await w.preview(s.id);
          assert.match(
            (shown as { summary: string }).summary,
            /makes 2 draft credit notes, one for each invoice\..*Line 1 is on CB-0*\d+ and CB-0*\d+\. The newest is credited first, up to what it billed\./u,
          );
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(
            [await says(second.id), await says(s.invoice.id)],
            [[['5', '100']], [['2', '40']]],
          );
        },
      );

      await t.test(
        'without the right to the invoice: no figure and no draft',
        async () => {
          const s = await sold('Withheld', '2', '50');
          await w.back(s.id, s.slip, [[s.line, '1']]);
          await unseatOwner(
            f.pool,
            f.realm,
            `${ns}permission.${BILL}_lines_read`,
          );
          const said = await w.refusedCredit(
            s.id,
            /You need the right to read the invoice and its amounts to draft a credit\./u,
            'a person without the right was offered a credit',
          );
          assert.doesNotMatch(
            said,
            /CB-|CAD|\d/u,
            'the refusal tells a figure',
          );
        },
      );
    },
    { drafts: true, initial: returnCreditInitial() },
  );
});
