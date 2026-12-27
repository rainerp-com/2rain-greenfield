// postgres-suite: postgres-367 (estimate 323 s)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { sha256Hex } from '../../packages/postgres-provider/src/signature-receipt.js';
import {
  readReceiptBundle,
  readStoredZip,
  writeStoredZip,
} from '../../packages/postgres-provider/src/stored-zip.js';
import {
  CONTRACT,
  CONTRACT_PERMISSIONS,
  publishContractDesign,
} from '../helpers/contract-design.js';
import {
  confirmCustomerAccess,
  customerSigner,
  launchCustomerBrowser,
  verifyAuthenticationResponse,
  type CustomerSigner,
} from '../helpers/customer-signer.js';
import type { CustomerSigning } from '../helpers/customer-signing-services.js';
import { assertDebts, DebtLedger } from '../helpers/from-blank-debts.js';
import { phaseClock } from '../helpers/from-blank-journey.js';
import { assertBrowserOnly } from '../helpers/owner-clicks-journey.js';
import { ownerClicks, type OwnerClicks } from '../helpers/owner-clicks.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  launchStaffBrowser,
  ownerPageFor,
} from '../helpers/staff-browser-sign-in.js';

/** The offline verifier as a recipient runs it; its exit code and words. */
const verifier = (bundle: string, ...args: string[]) =>
  new Promise<{ code: number; words: string }>((resolve) => {
    const child = execFile(
      process.execPath,
      ['scripts/verify-signature-receipt.mjs', bundle, ...args],
      (_error, stdout, stderr) =>
        resolve({ code: child.exitCode ?? -1, words: stdout + stderr }),
    );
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
test('a customer signs an agreement in their own browser on the hosted pages', async (t) => {
  const clock = phaseClock();
  const debts = new DebtLedger();
  const erpRequests: { method: string; path: string }[] = [];
  let clicks: OwnerClicks | undefined;
  let customer: CustomerSigner | undefined;
  let signing: CustomerSigning | undefined;
  try {
    await withStaffBrowser(
      async (f) => {
        const { realm, pool } = f;
        assert.ok(f.signing);
        const hosted = (signing = f.signing);
        const { rows: held } = await pool.query<{ held: number }>(
          `SELECT count(*)::int AS held FROM platform.current_policy_roles r
             JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
             JOIN unnest($3::text[],$4::text[]) AS asked(permission,resource)
               ON (asked.permission,asked.resource)=(g.permission_id,g.resource_id)
            WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND r.revoked_at IS NULL AND g.revoked_at IS NULL`,
          [
            realm.tenantId,
            realm.environmentId,
            CONTRACT_PERMISSIONS.map(([permission]) => permission),
            CONTRACT_PERMISSIONS.map(([, resource]) => resource),
          ],
        );
        assert.equal(
          held[0]!.held,
          CONTRACT_PERMISSIONS.length,
          'the owner does not hold what signing needs',
        );
        clock.mark('installed and started');
        const [staffBrowser, customerBrowser] = await Promise.all([
          launchStaffBrowser(f),
          launchCustomerBrowser(hosted),
        ]);
        f.review!.onClose(() => staffBrowser.close());
        f.review!.onClose(() => customerBrowser.close());
        const { page } = await ownerPageFor(staffBrowser, f);
        const o = (clicks = ownerClicks(
          page,
          realm.erpOrigin,
          realm.identityOrigin,
        ));
        erpRequests.splice(0);
        await o.watch();

        // The owner enters the customer and the agreement.
        await o.home();
        await o.sidebar('Customers and suppliers');
        await o.press('New');
        await o.fill('Number', 'CUS-1');
        await o.fill('Name', 'Morgan Ellison');
        await o.press('Save');
        await o.sidebar(CONTRACT.type);
        await o.press('New');
        await o.fill('Name', 'SA-1042');
        await o.fill('Terms', 'Two visits a year');
        await o.fill(CONTRACT.recipient, 'Morgan Ellison');
        await o.press('Save');
        await o.sidebar(CONTRACT.type);
        await o.open('SA-1042');
        const record = o.record();
        clock.mark('customer and agreement entered');

        // Generate PDF: written by the ERP, inspected by the scanner process.
        await o.reveal('Files');
        await o.generate();
        assert.equal(hosted.inspected.length, 1, 'the PDF was not inspected');
        await o.reload();

        // Two separate handoffs, each confirmed with the owner's passkey.
        await o.press('Enroll contact');
        const enrollment = await confirmCustomerAccess(
          page,
          'Attended enrollment link',
        );
        customer = await customerSigner(customerBrowser, hosted);
        await customer.enroll(enrollment.link);
        clock.mark('customer enrolled');

        await o.home();
        await o.sidebar(CONTRACT.type);
        await o.open('SA-1042');
        const request = (
          await page
            .locator('main a')
            .filter({ hasText: CONTRACT.link + ' · ' })
            .allTextContents()
        ).map((shown) => shown.trim());
        assert.equal(request.length, 1, 'the record offers one version');
        await o.press(request[0]!);
        const invitation = await confirmCustomerAccess(
          page,
          'Customer invitation',
        );
        assert.ok(
          invitation.terms.some((term) => term.includes('Morgan Ellison')),
          'the owner was not shown who is asked: ' +
            JSON.stringify(invitation.terms),
        );

        // The customer reads the very file that was inspected, and the words.
        await customer.open(invitation.link, CONTRACT.link);
        const read = await customer.read();
        assert.equal(read.sha256, hosted.inspected[0]);
        assert.deepEqual(
          { title: read.title, text: read.text },
          CONTRACT.consent,
        );
        assert.deepEqual(customer.takeRefusals(), ['403 /signed']);
        clock.mark('agreement read');

        const outcomes = async () =>
          (
            await pool.query<{ kind: string; record: string }>(
              `SELECT o.kind, s.record_id::text AS record
                 FROM platform.signature_outcomes o
                 JOIN platform.signature_obligations s USING (tenant_id,environment_id,company_id,obligation_id)
                WHERE o.tenant_id=$1 AND o.environment_id=$2`,
              [realm.tenantId, realm.environmentId],
            )
          ).rows;

        // A dismissed prompt sends nothing to sign.
        await customer.dismissNextPrompt();
        await customer.sign('Morgan Ellison');
        assert.deepEqual(customer.takeRefusals(), []);
        // An answer the passkey never gave is refused, and stores nothing.
        const handle = await customer.forgeNextAnswer();
        const forged = await customer.sign('Morgan Ellison');
        assert.deepEqual(
          await outcomes(),
          [],
          'a signature was stored with no passkey answer',
        );
        assert.match(forged.status, /^Your signature was not recorded\./u);
        assert.equal(forged.signed, '');
        assert.deepEqual(customer.takeRefusals(), ['403 /sign', '403 /signed']);
        // The reason: of all the identity service checks, only the signature
        // is wrong. Its library, given the answer as the service stored it,
        // throws for any other fault and here returns "not verified".
        const { rows: answers } = await pool.query<{
          challenge: string;
          credential: string;
          public_key: Buffer;
          sign_count: string;
          backup_eligible: boolean;
          user_handle: Buffer;
          authenticator: Buffer;
          client: Buffer;
          signature: Buffer;
          verified: boolean;
        }>(
          `SELECT c.challenge, c.credential_id AS credential, k.public_key, k.sign_count,
                  k.backup_eligible, a.user_handle, c.authenticator_data AS authenticator,
                  c.client_data_json AS client, c.assertion_signature AS signature,
                  c.verified_at IS NOT NULL AS verified
             FROM platform.contact_ceremonies c
             JOIN platform.contact_credentials k USING (credential_id)
             JOIN platform.contact_accounts a ON a.account_id=k.account_id
            WHERE c.tenant_id=$1 AND c.environment_id=$2
              AND c.purpose='sign' AND c.answered_at IS NOT NULL`,
          [realm.tenantId, realm.environmentId],
        );
        // No assertion below prints a stored value: only yes or no.
        assert.equal(answers.length, 1, 'one signing answer was sent');
        const sent = answers[0]!;
        assert.equal(sent.verified, false, 'the made-up answer was verified');
        assert.ok(
          sent.user_handle.toString('base64url') === handle,
          'the made-up answer names another user',
        );
        const reason = await verifyAuthenticationResponse({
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
        }).then(
          (proof) =>
            sent.backup_eligible !==
            (proof.authenticationInfo.credentialDeviceType === 'multiDevice')
              ? 'another kind of passkey'
              : proof.verified
                ? 'none'
                : 'the signature',
          () => 'something before the signature',
        );
        assert.equal(reason, 'the signature', 'why the answer was refused');
        clock.mark('signing with no passkey answer refused');

        const done = await customer.sign('Morgan Ellison');
        assert.match(
          done.signed,
          /^Signed v1 on \S+ · receipt R-[0-9a-f]{8}$/u,
          'not signed and sealed: ' + JSON.stringify(done),
        );
        assert.deepEqual(await outcomes(), [{ kind: 'signed', record }]);
        clock.mark('signed and sealed');

        // The saved receipt, checked with no network and no database.
        const saved = await customer.bundle();
        assert.equal(saved.name, 'signature-receipt.zip');
        const bytes = await readFile(saved.path);
        const bundle = readReceiptBundle(bytes);
        const receipt = JSON.parse(bundle.receipt.toString('utf8')) as {
          capture: { kind: string; value: string; sha256: string };
          document: { sha256: string };
          record: { recordId: string };
          signer: { displayName: string };
        };
        assert.equal(sha256Hex(bundle.pdf), read.sha256);
        assert.deepEqual(
          [
            receipt.document.sha256,
            receipt.record.recordId,
            receipt.signer.displayName,
            receipt.capture.value,
          ],
          [read.sha256, record, 'Morgan Ellison', 'Morgan Ellison'],
        );
        // READ-LINK-90-1 (owner, 26 December): a typed name and the passkey are
        // enough. Nothing was drawn, and the receipt holds nothing drawn.
        assert.deepEqual(receipt.capture, {
          kind: 'typedName',
          value: 'Morgan Ellison',
          sha256: sha256Hex(Buffer.from('Morgan Ellison')),
        });
        // One changed letter of the signer's name in a well-formed bundle, so
        // that only the seal can tell.
        const entries = readStoredZip(bytes).map((entry) => {
          if (entry.name !== 'receipt.json') return entry;
          const data = Buffer.from(entry.data);
          const where = data.indexOf('"displayName":"Morgan Ellison"');
          assert.ok(where > 0);
          data[where + '"displayName":"'.length] = 'N'.charCodeAt(0);
          return { ...entry, data };
        });
        const changedPath = saved.path + '-changed.zip';
        await writeFile(changedPath, writeStoredZip(entries));
        const [valid, otherRoot, altered] = await Promise.all([
          verifier(saved.path, '--root', hosted.rootKid),
          verifier(saved.path, '--root', '0'.repeat(64)),
          verifier(changedPath, '--root', hosted.rootKid),
        ]);
        assert.equal(valid.code, 0, valid.words);
        assert.match(valid.words, /^valid — .*\nkind: signed\n$/u);
        assert.equal(otherRoot.code, 1, 'another root key was accepted');
        assert.equal(
          otherRoot.words,
          'invalid: the sealing kid does not chain from a trusted root\nkind: signed\n',
        );
        assert.equal(altered.code, 1, 'an altered receipt was accepted');
        assert.equal(
          altered.words,
          'invalid: the seal signature does not verify\nkind: signed\n',
        );
        clock.mark('receipt verified offline');

        // The owner's record says so, and names the root key to check it by.
        await o.home();
        await o.sidebar(CONTRACT.type);
        await o.open('SA-1042');
        const shown = await o.text();
        assert.match(shown, /Signed v1 by Morgan Ellison, /u);
        assert.ok(shown.includes('Root key: ' + hosted.rootKid));

        o.assertClean('for the owner');
        assertBrowserOnly(erpRequests, o.takeRequests(), o.aborted());
        assert.deepEqual(customer.problems, []);
        assert.deepEqual(customer.takeRefusals(), []);
        // Every request the customer origin got came from the customer's page.
        assertBrowserOnly(
          hosted.requests,
          customer.takeRequests(),
          [],
          'customer origin',
        );
      },
      {
        drafts: true,
        blank: true,
        deployed: true,
        debts,
        afterInstall: (installed) => publishContractDesign(debts, installed),
        // DOC-GRANTS-1: the owner's seat got these rights when the design
        // went live, so the fixture gives none.
        signing: [],
        onErpRequest: ({ method, path }) => erpRequests.push({ method, path }),
      },
    );
  } catch (error) {
    t.diagnostic('owner: ' + JSON.stringify(clicks?.trace(), null, 1));
    // The kind of page only: an address can carry a one-time link.
    t.diagnostic(
      'customer at /' +
        (customer ? new URL(customer.page.url()).pathname.split('/')[1]! : ''),
    );
    t.diagnostic('services: ' + String(signing?.output()));
    throw error;
  } finally {
    t.diagnostic('phases (s): ' + JSON.stringify(clock.seconds));
  }
  assertDebts(debts, {
    operatorInstallsTenantWithCompany: 1,
    operatorInvitesFirstOwner: 1,
    servicePublishesSigningDesign: 1,
  });
});
