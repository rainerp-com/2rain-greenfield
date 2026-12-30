"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-367 (estimate 323 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const signature_receipt_js_1 = require("../../packages/postgres-provider/src/signature-receipt.js");
const stored_zip_js_1 = require("../../packages/postgres-provider/src/stored-zip.js");
const contract_design_js_1 = require("../helpers/contract-design.js");
const customer_signer_js_1 = require("../helpers/customer-signer.js");
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
/** The offline verifier as a recipient runs it; its exit code and words. */
const verifier = (bundle, ...args) => new Promise((resolve) => {
    const child = (0, node_child_process_1.execFile)(process.execPath, ['scripts/verify-signature-receipt.mjs', bundle, ...args], (_error, stdout, stderr) => resolve({ code: child.exitCode ?? -1, words: stdout + stderr }));
});
// SIGN-HOSTED-PROOF-1. A customer signs on the hosted pages. The staff ERP,
// identity, customer (`contact`), scanner and sealer services run as a
// deployment runs them, each its own process on its own database login. The
// owner, signed in, enters a customer and an agreement, generates its PDF
// (through the scanner process), and hands over an enrollment link and a
// signature request, each confirmed with the owner's passkey. The customer, in
// a separate browser that reaches only the customer origin, makes a passkey,
// opens the invitation, reads the agreement, types a name and signs. Then the
// saved receipt is checked with the offline verifier, as a stranger would.
// One named debt: the design is published by the installer's service. The
// owner holds the document and signing permissions by that design going live
// (DOC-GRANTS-1); owner-clicks-contract clicks the design as well.
(0, node_test_1.default)('a customer signs an agreement in their own browser on the hosted pages', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const erpRequests = [];
    let clicks;
    let customer;
    let signing;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm, pool } = f;
            strict_1.default.ok(f.signing);
            const hosted = (signing = f.signing);
            const { rows: held } = await pool.query(`SELECT count(*)::int AS held FROM platform.current_policy_roles r
             JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
             JOIN unnest($3::text[],$4::text[]) AS asked(permission,resource)
               ON (asked.permission,asked.resource)=(g.permission_id,g.resource_id)
            WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND r.revoked_at IS NULL AND g.revoked_at IS NULL`, [
                realm.tenantId,
                realm.environmentId,
                contract_design_js_1.CONTRACT_PERMISSIONS.map(([permission]) => permission),
                contract_design_js_1.CONTRACT_PERMISSIONS.map(([, resource]) => resource),
            ]);
            strict_1.default.equal(held[0].held, contract_design_js_1.CONTRACT_PERMISSIONS.length, 'the owner does not hold what signing needs');
            clock.mark('installed and started');
            const [staffBrowser, customerBrowser] = await Promise.all([
                (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f),
                (0, customer_signer_js_1.launchCustomerBrowser)(hosted),
            ]);
            f.review.onClose(() => staffBrowser.close());
            f.review.onClose(() => customerBrowser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(staffBrowser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            erpRequests.splice(0);
            await o.watch();
            // The owner enters the customer and the agreement.
            await o.home();
            await o.sidebar('Customers and suppliers');
            await o.press('New');
            await o.fill('Number', 'CUS-1');
            await o.fill('Name', 'Morgan Ellison');
            await o.press('Save');
            await o.sidebar(contract_design_js_1.CONTRACT.type);
            await o.press('New');
            await o.fill('Name', 'SA-1042');
            await o.fill('Terms', 'Two visits a year');
            await o.fill(contract_design_js_1.CONTRACT.recipient, 'Morgan Ellison');
            await o.press('Save');
            await o.sidebar(contract_design_js_1.CONTRACT.type);
            await o.open('SA-1042');
            const record = o.record();
            clock.mark('customer and agreement entered');
            // Generate PDF: written by the ERP, inspected by the scanner process.
            await o.reveal('Files');
            await o.generate();
            strict_1.default.equal(hosted.inspected.length, 1, 'the PDF was not inspected');
            await o.reload();
            // Two separate handoffs, each confirmed with the owner's passkey.
            await (0, customer_signer_js_1.goToCustomerAccess)(o, 'Enroll contact');
            const enrollment = await (0, customer_signer_js_1.confirmCustomerAccess)(page, 'Attended enrollment link');
            customer = await (0, customer_signer_js_1.customerSigner)(customerBrowser, hosted);
            await customer.enroll(enrollment.link);
            clock.mark('customer enrolled');
            await o.home();
            await o.sidebar(contract_design_js_1.CONTRACT.type);
            await o.open('SA-1042');
            // One paper to ask it for: it is not asked which one.
            strict_1.default.ok((await (0, customer_signer_js_1.goToCustomerAccess)(o, 'Ask to sign')).includes(contract_design_js_1.CONTRACT.link + ' · '));
            const invitation = await (0, customer_signer_js_1.confirmCustomerAccess)(page, 'Customer invitation');
            strict_1.default.ok(invitation.terms.some((term) => term.includes('Morgan Ellison')), 'the owner was not shown who is asked: ' +
                JSON.stringify(invitation.terms));
            // The customer reads the very file that was inspected, and the words.
            await customer.open(invitation.link, contract_design_js_1.CONTRACT.link);
            const read = await customer.read();
            strict_1.default.equal(read.sha256, hosted.inspected[0]);
            strict_1.default.deepEqual({ title: read.title, text: read.text }, contract_design_js_1.CONTRACT.consent);
            strict_1.default.deepEqual(customer.takeRefusals(), ['403 /signed']);
            clock.mark('agreement read');
            const outcomes = async () => (await pool.query(`SELECT o.kind, s.record_id::text AS record
                 FROM platform.signature_outcomes o
                 JOIN platform.signature_obligations s USING (tenant_id,environment_id,company_id,obligation_id)
                WHERE o.tenant_id=$1 AND o.environment_id=$2`, [realm.tenantId, realm.environmentId])).rows;
            // A dismissed prompt sends nothing to sign.
            await customer.dismissNextPrompt();
            await customer.sign('Morgan Ellison');
            strict_1.default.deepEqual(customer.takeRefusals(), []);
            // An answer the passkey never gave is refused, and stores nothing.
            const handle = await customer.forgeNextAnswer();
            const forged = await customer.sign('Morgan Ellison');
            strict_1.default.deepEqual(await outcomes(), [], 'a signature was stored with no passkey answer');
            strict_1.default.match(forged.status, /^Your signature was not recorded\./u);
            strict_1.default.equal(forged.signed, '');
            strict_1.default.deepEqual(customer.takeRefusals(), ['403 /sign', '403 /signed']);
            // The reason: of all the identity service checks, only the signature
            // is wrong. Its library, given the answer as the service stored it,
            // throws for any other fault and here returns "not verified".
            const { rows: answers } = await pool.query(`SELECT c.challenge, c.credential_id AS credential, k.public_key, k.sign_count,
                  k.backup_eligible, a.user_handle, c.authenticator_data AS authenticator,
                  c.client_data_json AS client, c.assertion_signature AS signature,
                  c.verified_at IS NOT NULL AS verified
             FROM platform.contact_ceremonies c
             JOIN platform.contact_credentials k USING (credential_id)
             JOIN platform.contact_accounts a ON a.account_id=k.account_id
            WHERE c.tenant_id=$1 AND c.environment_id=$2
              AND c.purpose='sign' AND c.answered_at IS NOT NULL`, [realm.tenantId, realm.environmentId]);
            // No assertion below prints a stored value: only yes or no.
            strict_1.default.equal(answers.length, 1, 'one signing answer was sent');
            const sent = answers[0];
            strict_1.default.equal(sent.verified, false, 'the made-up answer was verified');
            strict_1.default.ok(sent.user_handle.toString('base64url') === handle, 'the made-up answer names another user');
            const reason = await (0, customer_signer_js_1.verifyAuthenticationResponse)({
                expectedRPID: 'customer.test',
                expectedOrigin: hosted.origin,
                expectedChallenge: sent.challenge,
                requireUserVerification: true,
                response: {
                    id: sent.credential,
                    rawId: sent.credential,
                    type: 'public-key',
                    response: {
                        authenticatorData: sent.authenticator.toString('base64url'),
                        clientDataJSON: sent.client.toString('base64url'),
                        signature: sent.signature.toString('base64url'),
                        userHandle: handle,
                    },
                    clientExtensionResults: {},
                },
                credential: {
                    id: sent.credential,
                    publicKey: new Uint8Array(sent.public_key),
                    counter: Number(sent.sign_count),
                },
            }).then((proof) => sent.backup_eligible !==
                (proof.authenticationInfo.credentialDeviceType === 'multiDevice')
                ? 'another kind of passkey'
                : proof.verified
                    ? 'none'
                    : 'the signature', () => 'something before the signature');
            strict_1.default.equal(reason, 'the signature', 'why the answer was refused');
            clock.mark('signing with no passkey answer refused');
            const done = await customer.sign('Morgan Ellison');
            strict_1.default.match(done.signed, /^Signed v1 on \S+ · receipt R-[0-9a-f]{8}$/u, 'not signed and sealed: ' + JSON.stringify(done));
            strict_1.default.deepEqual(await outcomes(), [{ kind: 'signed', record }]);
            clock.mark('signed and sealed');
            // The saved receipt, checked with no network and no database.
            const saved = await customer.bundle();
            strict_1.default.equal(saved.name, 'signature-receipt.zip');
            const bytes = await (0, promises_1.readFile)(saved.path);
            const bundle = (0, stored_zip_js_1.readReceiptBundle)(bytes);
            const receipt = JSON.parse(bundle.receipt.toString('utf8'));
            strict_1.default.equal((0, signature_receipt_js_1.sha256Hex)(bundle.pdf), read.sha256);
            strict_1.default.deepEqual([
                receipt.document.sha256,
                receipt.record.recordId,
                receipt.signer.displayName,
                receipt.capture.value,
            ], [read.sha256, record, 'Morgan Ellison', 'Morgan Ellison']);
            // READ-LINK-90-1 (owner, 26 December): a typed name and the passkey are
            // enough. Nothing was drawn, and the receipt holds nothing drawn.
            strict_1.default.deepEqual(receipt.capture, {
                kind: 'typedName',
                value: 'Morgan Ellison',
                sha256: (0, signature_receipt_js_1.sha256Hex)(Buffer.from('Morgan Ellison')),
            });
            // One changed letter of the signer's name in a well-formed bundle, so
            // that only the seal can tell.
            const entries = (0, stored_zip_js_1.readStoredZip)(bytes).map((entry) => {
                if (entry.name !== 'receipt.json')
                    return entry;
                const data = Buffer.from(entry.data);
                const where = data.indexOf('"displayName":"Morgan Ellison"');
                strict_1.default.ok(where > 0);
                data[where + '"displayName":"'.length] = 'N'.charCodeAt(0);
                return { ...entry, data };
            });
            const changedPath = saved.path + '-changed.zip';
            await (0, promises_1.writeFile)(changedPath, (0, stored_zip_js_1.writeStoredZip)(entries));
            const [valid, otherRoot, altered] = await Promise.all([
                verifier(saved.path, '--root', hosted.rootKid),
                verifier(saved.path, '--root', '0'.repeat(64)),
                verifier(changedPath, '--root', hosted.rootKid),
            ]);
            strict_1.default.equal(valid.code, 0, valid.words);
            strict_1.default.match(valid.words, /^valid — .*\nkind: signed\n$/u);
            strict_1.default.equal(otherRoot.code, 1, 'another root key was accepted');
            strict_1.default.equal(otherRoot.words, 'invalid: the sealing kid does not chain from a trusted root\nkind: signed\n');
            strict_1.default.equal(altered.code, 1, 'an altered receipt was accepted');
            strict_1.default.equal(altered.words, 'invalid: the seal signature does not verify\nkind: signed\n');
            clock.mark('receipt verified offline');
            // The owner's record says so, and names the root key to check it by.
            await o.home();
            await o.sidebar(contract_design_js_1.CONTRACT.type);
            await o.open('SA-1042');
            const shown = await o.text();
            strict_1.default.match(shown, /Signed v1 by Morgan Ellison, /u);
            strict_1.default.ok(shown.includes('Root key: ' + hosted.rootKid));
            o.assertClean('for the owner');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(erpRequests, o.takeRequests(), o.aborted());
            strict_1.default.deepEqual(customer.problems, []);
            strict_1.default.deepEqual(customer.takeRefusals(), []);
            // Every request the customer origin got came from the customer's page.
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(hosted.requests, customer.takeRequests(), [], 'customer origin');
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            afterInstall: (installed) => (0, contract_design_js_1.publishContractDesign)(debts, installed),
            // DOC-GRANTS-1: the owner's seat got these rights when the design
            // went live, so the fixture gives none.
            signing: [],
            onErpRequest: ({ method, path }) => erpRequests.push({ method, path }),
        });
    }
    catch (error) {
        t.diagnostic('owner: ' + JSON.stringify(clicks?.trace(), null, 1));
        // The kind of page only: an address can carry a one-time link.
        t.diagnostic('customer at /' +
            (customer ? new URL(customer.page.url()).pathname.split('/')[1] : ''));
        t.diagnostic('services: ' + String(signing?.output()));
        throw error;
    }
    finally {
        t.diagnostic('phases (s): ' + JSON.stringify(clock.seconds));
    }
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
        servicePublishesSigningDesign: 1,
    });
});
