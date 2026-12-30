"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-264 (estimate 386 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const customer_signer_js_1 = require("../helpers/customer-signer.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_contract_js_1 = require("../helpers/owner-clicks-contract.js");
// BOOKED-STAGES-1, signing: from a blank company to a signed contract, by the
// owner alone and one customer, who reads and signs in a second browser that
// reaches no staff page. The form is clicked with its document and no stock.
//
// Every refusal is read on a page: nothing can be booked or contracted on a
// quote; what was approved is changed only by going back to Quote, and an
// edit begun before the approval is refused; Contract is refused before the
// signature. What is done by a fixture: test/helpers/owner-clicks-contract.ts.
(0, node_test_1.default)('an owner alone takes one record from quote to a contract the customer signed', owner_clicks_contract_js_1.JOURNEY_LIMIT, async (t) => {
    await (0, owner_clicks_contract_js_1.visitCompany)(t, {
        designs: [owner_clicks_contract_js_1.VISIT_SIGNED_DESIGN],
        signing: true,
        // Contract unsigned.
        refused: { owner: 1 },
        // The late edit.
        overtaken: { tab: 1 },
    }, async ({ f, o, page, mark, tab }) => {
        strict_1.default.ok(f.signing);
        const hosted = f.signing;
        await (0, owner_clicks_contract_js_1.clickCustomer)(o);
        const { approve, open, stands, visitOn, withheld } = (0, owner_clicks_contract_js_1.visitClicks)(o);
        const visit = await (0, owner_clicks_contract_js_1.clickQuote)(o);
        await withheld('Quote', [...owner_clicks_contract_js_1.BOOKING, 'Contract', 'Close']);
        // An edit begun on the quote in another tab, saved once approved.
        const other = await tab();
        await visitOn(other);
        await other.press('Edit');
        await other.fill('Agreed price', '10.00');
        await approve('Alone here; price checked');
        await other.press('Save');
        strict_1.default.match(await other.text(), /^Update: not done You did “Approve” on this record .* Your own press did nothing\. /u, 'the approved amounts were edited');
        await withheld('Approved', [...owner_clicks_contract_js_1.BOOKING, 'Close', 'Edit']);
        strict_1.default.match(await o.text(), /Agreed price 40\.00 CAD/u);
        // ---- The price was wrong: back to Quote, changed, approved again.
        await o.press('Revise');
        await o.press('Confirm Revise');
        await withheld('Quote', ['Contract']);
        await o.press('Edit');
        await o.fill('Agreed price', '45.00');
        await o.press('Save');
        await approve('New price checked');
        await withheld('Approved', ['Edit']);
        strict_1.default.match(await o.text(), /Agreed price 45\.00 CAD/u);
        mark('quoted and approved');
        // ---- Contract is refused before the signature, in words.
        await o.press('Contract');
        await o.press('Confirm Contract');
        strict_1.default.match(await o.text(), /Contract waits for the customer's signature on this version\./u, 'contracted with no signature');
        await stands('Approved');
        // ---- The document, the customer's passkey and the invitation.
        // Opened afresh: a reload of the refused page would send it again.
        await open();
        await o.reveal('Files');
        await o.generate();
        strict_1.default.equal(hosted.inspected.length, 1, 'the PDF was not inspected');
        await o.reload();
        await (0, customer_signer_js_1.goToCustomerAccess)(o, 'Enroll contact');
        const enrollment = await (0, customer_signer_js_1.confirmCustomerAccess)(page, 'Attended enrollment link');
        const customerBrowser = await (0, customer_signer_js_1.launchCustomerBrowser)(hosted);
        f.review.onClose(() => customerBrowser.close(), 'the customer’s browser');
        const customer = await (0, customer_signer_js_1.customerSigner)(customerBrowser, hosted);
        await customer.enroll(enrollment.link);
        await open();
        strict_1.default.ok((await (0, customer_signer_js_1.goToCustomerAccess)(o, 'Ask to sign')).includes(`Send for signature · ${owner_clicks_contract_js_1.AGREEMENT.title} ${owner_clicks_contract_js_1.VISIT}.pdf`));
        const invitation = await (0, customer_signer_js_1.confirmCustomerAccess)(page, 'Customer invitation');
        strict_1.default.ok(invitation.terms.some((term) => term.includes(owner_clicks_contract_js_1.CUSTOMER)), 'the owner was not shown who is asked');
        await customer.open(invitation.link, 'Send for signature');
        const read = await customer.read();
        strict_1.default.equal(read.sha256, hosted.inspected[0]);
        strict_1.default.deepEqual({ title: read.title, text: read.text }, owner_clicks_contract_js_1.AGREEMENT.consent);
        const done = await customer.sign(owner_clicks_contract_js_1.CUSTOMER);
        strict_1.default.match(done.signed, /^Signed v1 on \S+ · receipt R-[0-9a-f]{8}$/u);
        mark('document sent and signed');
        // ---- Contract works now, and nothing that was signed is edited.
        await open();
        strict_1.default.match(await o.text(), /Signed v1 by Customer A, /u);
        await (0, owner_clicks_contract_js_1.clickMove)(o, 'Contract');
        (0, owner_clicks_contract_js_1.assertRefusals)(o, 1, 'the owner, up to Contract');
        await withheld('Contracted', ['Edit', 'Revise', 'Hand over Tool']);
        strict_1.default.match(await o.text(), /Agreed price 45\.00 CAD/u);
        await (0, owner_clicks_contract_js_1.clickMove)(o, 'Close');
        await open();
        strict_1.default.match(await o.text(), /\bClosed\b/u);
        for (const name of ['Edit', 'Revise', 'Change the contract'])
            strict_1.default.ok(!(await o.offers(name)), `Closed offers ${name}`);
        mark('contracted and closed');
        const { rows: signatures } = await f.pool.query(`SELECT o.kind, s.record_id::text AS record, o.digest
             FROM platform.signature_outcomes o
             JOIN platform.signature_obligations s USING (tenant_id,environment_id,company_id,obligation_id)
            WHERE o.tenant_id=$1 AND o.environment_id=$2`, [f.realm.tenantId, f.realm.environmentId]);
        strict_1.default.deepEqual(signatures, [
            { kind: 'signed', record: visit, digest: read.sha256 },
        ]);
        strict_1.default.deepEqual(customer.problems, []);
        (0, owner_clicks_journey_js_1.assertBrowserOnly)(hosted.requests, customer.takeRequests(), [], 'customer origin');
    });
});
