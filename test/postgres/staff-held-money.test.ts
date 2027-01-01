// postgres-suite: postgres-137 (estimate 485 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { mergeRead } from '../helpers/staff-document-stock.js';
import { publishCustomerCredit } from '../helpers/staff-customer-credit.js';
import {
  heldMoneyBench,
  HOLD,
  HOLD_LINE,
  ORDER,
  publishCreditUse,
  RECEIPT,
  REFUND,
  BILL,
} from '../helpers/staff-held-money.js';
import {
  passkeyPlanningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';

// DEPOSIT-HOLD-1: CAD 300 received from a customer is held for one record,
// then released: CAD 80.05 pays part of that customer's invoice, CAD 119.95
// is returned in cash and CAD 100 is held again. After every step the
// liability account equals what the records hold, and income moves only with
// the invoice. Issue, release and void go through the signed-in pages, each
// sent twice; the refusals are sent to the engine directly.
test('money held for a record is owed back, used in parts, and never lost or doubled', async () => {
  await withStaffBrowser(
    async (f) => {
      const { session } = await publishCustomerCredit(
        f,
        passkeyPlanningSession,
      );
      await publishCreditUse(session, {
        label: 'Held money',
        application: 'Hold allocation',
        prefix: 'HM',
        heldFor: ORDER,
      });
      const model = await publishCreditUse(session, {
        label: 'Customer refund',
        application: 'Refund application',
        prefix: 'RF',
      });
      const b = await heldMoneyBench(f, session, model.permissions);
      const ns = 'northstar.app:';
      const grant = planGrant(f, model.permissions);
      for (const id of ['party', ORDER])
        for (const action of ['archive', 'update'])
          await grant(ns + 'permission.' + id + '_' + action);
      const customer = await b.create('party', { number: 'C-01', name: 'A' });
      const other = await b.create('party', { number: 'C-02', name: 'B' });
      const order = await b.create(
        ORDER,
        { name: 'Order 1', currency: 'CAD' },
        { location: f.locationId, customer },
      );

      // ---- take
      const receipt = await b.receive(customer, '300');
      const theirs = await b.receive(other, '500');
      const received = { receivable: -80000, undeposited_funds: 80000 };
      assert.deepEqual(await b.net(), received);
      const over = await b.draftUse(HOLD, customer, '300.01', order);
      await assert.rejects(
        b.review(HOLD, over, receipt.id),
        /openItem\.exceedsBalance/u,
        'more was held than received',
      );
      const draft = await b.draftUse(HOLD, customer, '300', order);
      await assert.rejects(
        b.review(HOLD, draft, theirs.id),
        /openItem\.counterpartyMismatch/u,
        "another customer's money was held",
      );
      assert.deepEqual(await b.net(), received, 'a refusal posted');
      const held = await b.use(
        HOLD,
        draft,
        receipt.id,
        'Apply CAD 300.00 from ' +
          String(receipt.number) +
          '. Available CAD 300.00. Remaining CAD 0.00.',
      );
      assert.match(held.number!, /^HM-0*1$/u);
      assert.deepEqual(
        await b.net(),
        {
          other_current_liability: -30000,
          receivable: -50000,
          undeposited_funds: 80000,
        },
        'held money was not booked as owed back',
      );
      assert.equal(await b.agree(), 30000);
      // The record says what it still holds before anyone closes it.
      const page = () =>
        b
          .page(ORDER, order)
          .then(
            (html) =>
              /<section[^>]*aria-label="Held money">([\s\S]*?)<\/section>/u.exec(
                html,
              )?.[1],
          );
      assert.match(
        (await page()) ?? '',
        /CAD 300\.00 still held for this record and owed back[\s\S]*before you close or cancel/u,
        'the record hides the money it holds',
      );
      // MERGE-RECORDS-1: the hold is stored settled with nothing open, and
      // the money is still owed. Neither the customer nor the record it is
      // held for is merged away meanwhile.
      const second = await b.create(
        ORDER,
        { name: 'Order 2', currency: 'CAD' },
        { location: f.locationId, customer },
      );
      const heldInTheWay = async (type: string, one: string, keep: string) => {
        const seen = await mergeRead(f, session.handle, {
          entityId: type,
          duplicateId: one,
          keepId: keep,
        });
        // Both are read, whether something stands in the way or not.
        assert.ok(seen.kind !== 'refused', JSON.stringify(seen));
        return JSON.stringify(seen).includes(held.id);
      };
      const [party, orders] = [ns + 'entity.party', ns + 'entity.' + ORDER];
      assert.ok(
        await heldInTheWay(party, customer, other),
        'a customer whose money is held merged away',
      );
      assert.ok(
        await heldInTheWay(orders, order, second),
        'the record money is held for merged away',
      );
      // The receipt keeps its ordinary invoice form beside held money.
      assert.match(
        await b.page(RECEIPT, receipt.id),
        /Show applied amounts[\s\S]*Show held amounts/u,
      );

      // Held money cannot be used while it is held.
      const invoice = await b.bill(customer, '80.05');
      await assert.rejects(
        b.apply(receipt.id, invoice.id, '0.01'),
        /openItem\.sourceNotOpen/u,
        'held money paid an invoice',
      );
      const early = await b.draftUse(REFUND, customer, '0.01');
      await assert.rejects(
        b.review(REFUND, early, receipt.id),
        /openItem\.sourceNotOpen/u,
        'held money was returned while held',
      );
      await assert.rejects(
        async () =>
          b.invoke(
            await b.request(HOLD + '_action_void', {
              recordId: held.id,
              expectedRevision: held.revision,
              arguments: {},
            }),
          ),
        /openItem\.notOpen/u,
        'a funded hold was voided',
      );
      assert.equal(await b.agree(), 30000);

      // ---- release: the amount goes back to the credit, then the hold ends
      const [line] = await b.applied(HOLD_LINE);
      await b.release(receipt.id, line!.id);
      assert.equal((await b.header(RECEIPT, receipt.id)).balance, '300');
      // Released, not voided: the books still owe this money back, so the
      // receipt cannot fund anything else until the hold is voided.
      const notVoided = /booked as held[\s\S]*Void that hold first/u;
      const twice = await b.draftUse(HOLD, customer, '300', order);
      await assert.rejects(
        b.review(HOLD, twice, receipt.id),
        notVoided,
        'the same money was held twice',
      );
      const unowed = await b.draftUse(REFUND, customer, '300');
      await assert.rejects(
        b.review(REFUND, unowed, receipt.id),
        notVoided,
        'money still booked as held was paid back',
      );
      await assert.rejects(
        b.apply(receipt.id, invoice.id, '80.05'),
        notVoided,
        'money still booked as held paid an invoice',
      );
      assert.equal(await b.agree(), 30000, 'a refused use moved the books');
      // The record says so on its own line, never as money still held.
      const between = (await page()) ?? '';
      assert.match(
        between,
        /CAD 300\.00 was released but is still booked as held\.[\s\S]*Void the hold/u,
      );
      assert.doesNotMatch(between, /still held for this record/u);
      const otherRefund = await b.draftUse(REFUND, other, '0.01');
      const elsewhere = await b.copiesElsewhere([
        { type: HOLD, id: held.id },
        {
          type: HOLD_LINE,
          id: line!.id,
          released: { from: receipt.id, to: theirs.id },
        },
      ]);
      await elsewhere(async () => {
        // Here this hold is still open. Only the other company's archived
        // line connects it to a receipt with the second customer's ID.
        await assert.doesNotReject(
          async () =>
            assert.ok((await b.review(REFUND, otherRefund, theirs.id)).grant),
          'an archived line from another company blocked a review',
        );
        assert.equal(await b.agree(), 30000);
      });
      // A void identifies the company from a unique source. Restore the open
      // copy afterwards to test the receipt here without changing that rule.
      await b.voidHold(held.id);
      await elsewhere(async () => {
        await assert.doesNotReject(
          async () =>
            assert.ok((await b.review(REFUND, unowed, receipt.id)).grant),
          'an open hold from another company blocked a review',
        );
        assert.equal((await b.header(RECEIPT, receipt.id)).balance, '300');
        assert.equal((await b.header(RECEIPT, theirs.id)).balance, '500');
      });
      assert.equal(await b.agree(), 0);
      assert.equal(
        (await b.header(HOLD, held.id)).state,
        ns + 'state.' + HOLD + '_void',
      );

      assert.match(
        (await page()) ?? '',
        /Nothing is held for this record now/u,
      );

      // The money went back to the customer's credit: that hold is history
      // (the refused drafts above still stand in the way).
      assert.equal(await heldInTheWay(party, customer, other), false);
      assert.equal(await heldInTheWay(orders, order, second), false);

      // ---- apply part, return part, hold the rest again
      await b.apply(receipt.id, invoice.id, '80.05');
      assert.equal((await b.header(BILL, invoice.id)).balance, '0');
      const back = await b.draftUse(REFUND, customer, '119.95');
      await b.use(
        REFUND,
        back,
        receipt.id,
        'Apply CAD 119.95 from ' +
          String(receipt.number) +
          '. Available CAD 219.95. Remaining CAD 100.00.',
      );
      const tooMuch = await b.draftUse(HOLD, customer, '100.01', order);
      await assert.rejects(
        b.review(HOLD, tooMuch, receipt.id),
        /openItem\.exceedsBalance/u,
        'money already used was held again',
      );
      const rest = await b.draftUse(HOLD, customer, '100', order);
      await b.use(
        HOLD,
        rest,
        receipt.id,
        'Apply CAD 100.00 from ' +
          String(receipt.number) +
          '. Available CAD 100.00. Remaining CAD 0.00.',
      );
      assert.equal(await b.agree(), 10000);
      assert.deepEqual(await b.net(), {
        cash: -11995,
        other_current_liability: -10000,
        receivable: -50000,
        revenue: -8005,
        undeposited_funds: 80000,
      });
      assert.match((await page()) ?? '', /CAD 100\.00 still held/u);
      // Partly used, partly held: the receipt still explains every cent.
      const mixed = await b.page(RECEIPT, receipt.id, 'applied');
      assert.match(mixed, /<td>CB-0*1<\/td><td>CAD 80\.05<\/td>/u);
      // Nothing of the receipt is left over, and the neighbour never moved.
      const spent = await b.header(RECEIPT, receipt.id);
      assert.deepEqual([spent.applied, spent.balance], ['300', '0']);
      assert.deepEqual(await b.header(RECEIPT, theirs.id), theirs);

      // ---- the one liability account, once set aside for another company, is
      // no longer picked by itself; chosen in the account map, it is used.
      const aside = await b.setAside('2350');
      const later = await b.draftUse(HOLD, other, '10', order);
      await assert.rejects(
        b.review(HOLD, later, theirs.id),
        /ledger\.unmappedRole: northstar\.ledger:role\.other_current_liability/u,
        'held money was booked to an intercompany account nobody chose',
      );
      await aside.choose();
      const { review } = await b.review(HOLD, later, theirs.id);
      assert.match(
        JSON.stringify(review.rows),
        /2350 Money held for customers/u,
      );
    },
    { drafts: true },
  );
});
