// postgres-suite: postgres-264 (estimate 386 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  confirmCustomerAccess,
  goToCustomerAccess,
  customerSigner,
  launchCustomerBrowser,
} from '../helpers/customer-signer.js';
import { assertBrowserOnly } from '../helpers/owner-clicks-journey.js';
import {
  AGREEMENT,
  assertRefusals,
  BOOKING,
  clickCustomer,
  clickMove,
  clickQuote,
  CUSTOMER,
  JOURNEY_LIMIT,
  VISIT,
  VISIT_SIGNED_DESIGN,
  visitClicks,
  visitCompany,
} from '../helpers/owner-clicks-contract.js';

// BOOKED-STAGES-1, signing: from a blank company to a signed contract, by the
// owner alone and one customer, who reads and signs in a second browser that
// reaches no staff page. The form is clicked with its document and no stock.
//
// Every refusal is read on a page: nothing can be booked or contracted on a
// quote; what was approved is changed only by going back to Quote, and an
// edit begun before the approval is refused; Contract is refused before the
// signature. What is done by a fixture: test/helpers/owner-clicks-contract.ts.
test(
  'an owner alone takes one record from quote to a contract the customer signed',
  JOURNEY_LIMIT,
  async (t) => {
    await visitCompany(
      t,
      {
        designs: [VISIT_SIGNED_DESIGN],
        signing: true,
        // Contract unsigned.
        refused: { owner: 1 },
        // The late edit.
        overtaken: { tab: 1 },
      },
      async ({ f, o, page, mark, tab }) => {
        assert.ok(f.signing);
        const hosted = f.signing;
        await clickCustomer(o);
        const { approve, open, stands, visitOn, withheld } = visitClicks(o);
        const visit = await clickQuote(o);
        await withheld('Quote', [...BOOKING, 'Contract', 'Close']);

        // An edit begun on the quote in another tab, saved once approved.
        const other = await tab();
        await visitOn(other);
        await other.press('Edit');
        await other.fill('Agreed price', '10.00');
        await approve('Alone here; price checked');
        await other.press('Save');
        assert.match(
          await other.text(),
          /^Update: not done You did “Approve” on this record .* Your own press did nothing\. /u,
          'the approved amounts were edited',
        );
        await withheld('Approved', [...BOOKING, 'Close', 'Edit']);
        assert.match(await o.text(), /Agreed price 40\.00 CAD/u);

        // ---- The price was wrong: back to Quote, changed, approved again.
        await o.press('Revise');
        await o.press('Confirm Revise');
        await withheld('Quote', ['Contract']);
        await o.press('Edit');
        await o.fill('Agreed price', '45.00');
        await o.press('Save');
        await approve('New price checked');
        await withheld('Approved', ['Edit']);
        assert.match(await o.text(), /Agreed price 45\.00 CAD/u);
        mark('quoted and approved');

        // ---- Contract is refused before the signature, in words.
        await o.press('Contract');
        await o.press('Confirm Contract');
        assert.match(
          await o.text(),
          /Contract waits for the customer's signature on this version\./u,
          'contracted with no signature',
        );
        await stands('Approved');

        // ---- The document, the customer's passkey and the invitation.
        // Opened afresh: a reload of the refused page would send it again.
        await open();
        await o.reveal('Files');
        await o.generate();
        assert.equal(hosted.inspected.length, 1, 'the PDF was not inspected');
        await o.reload();
        await goToCustomerAccess(o, 'Enroll contact');
        const enrollment = await confirmCustomerAccess(
          page,
          'Attended enrollment link',
        );
        const customerBrowser = await launchCustomerBrowser(hosted);
        f.review!.onClose(
          () => customerBrowser.close(),
          'the customer’s browser',
        );
        const customer = await customerSigner(customerBrowser, hosted);
        await customer.enroll(enrollment.link);
        await open();
        assert.ok(
          (await goToCustomerAccess(o, 'Ask to sign')).includes(
            `Send for signature · ${AGREEMENT.title} ${VISIT}.pdf`,
          ),
        );
        const invitation = await confirmCustomerAccess(
          page,
          'Customer invitation',
        );
        assert.ok(
          invitation.terms.some((term) => term.includes(CUSTOMER)),
          'the owner was not shown who is asked',
        );
        await customer.open(invitation.link, 'Send for signature');
        const read = await customer.read();
        assert.equal(read.sha256, hosted.inspected[0]);
        assert.deepEqual(
          { title: read.title, text: read.text },
          AGREEMENT.consent,
        );
        const done = await customer.sign(CUSTOMER);
        assert.match(
          done.signed,
          /^Signed v1 on \S+ · receipt R-[0-9a-f]{8}$/u,
        );
        mark('document sent and signed');

        // ---- Contract works now, and nothing that was signed is edited.
        await open();
        assert.match(await o.text(), /Signed v1 by Customer A, /u);
        await clickMove(o, 'Contract');
        assertRefusals(o, 1, 'the owner, up to Contract');
        await withheld('Contracted', ['Edit', 'Revise', 'Hand over Tool']);
        assert.match(await o.text(), /Agreed price 45\.00 CAD/u);
        await clickMove(o, 'Close');
        await open();
        assert.match(await o.text(), /\bClosed\b/u);
        for (const name of ['Edit', 'Revise', 'Change the contract'])
          assert.ok(!(await o.offers(name)), `Closed offers ${name}`);
        mark('contracted and closed');

        const { rows: signatures } = await f.pool.query(
          `SELECT o.kind, s.record_id::text AS record, o.digest
             FROM platform.signature_outcomes o
             JOIN platform.signature_obligations s USING (tenant_id,environment_id,company_id,obligation_id)
            WHERE o.tenant_id=$1 AND o.environment_id=$2`,
          [f.realm.tenantId, f.realm.environmentId],
        );
        assert.deepEqual(signatures, [
          { kind: 'signed', record: visit, digest: read.sha256 },
        ]);
        assert.deepEqual(customer.problems, []);
        assertBrowserOnly(
          hosted.requests,
          customer.takeRequests(),
          [],
          'customer origin',
        );
      },
    );
  },
);
