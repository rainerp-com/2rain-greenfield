"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pending = pending;
exports.confirm = confirm;
exports.inviteReviewer = inviteReviewer;
exports.inviteNamedReviewer = inviteNamedReviewer;
exports.assertReviewerApprovals = assertReviewerApprovals;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const staff_browser_sign_in_js_1 = require("./staff-browser-sign-in.js");
const staff_decision_checks_js_1 = require("./staff-decision-checks.js");
async function pending(page, origin) {
    await page.goto(origin + '/decisions');
    const response = page.waitForResponse((res) => res.url() === origin + '/choices');
    await page.getByRole('button', { name: 'Find pending decisions' }).click();
    const result = await response;
    strict_1.default.equal(result.status(), 200);
    const rows = await result.json();
    return rows;
}
async function confirm(page, origin, target) {
    const choices = await pending(page, origin);
    const index = choices
        .filter((row) => row.kind === 'customize')
        .findIndex((row) => row.target === target);
    strict_1.default.ok(index >= 0, 'reviewer cannot find the submitted change');
    await page
        .getByRole('button', { name: /^customize ·/u })
        .nth(index)
        .click();
    strict_1.default.equal(await page.getByLabel('Target IDs').inputValue(), target);
    const review = page.waitForResponse((res) => res.url() === origin + '/review');
    await page.getByRole('button', { name: 'Review terms' }).click();
    const reviewed = await review;
    strict_1.default.equal(reviewed.status(), 200, 'reviewer could not read the terms');
    const { digest } = (await reviewed.json());
    strict_1.default.match(digest, /^[a-f0-9]{64}$/u);
    const terms = page.locator('#terms');
    await terms.getByText(target, { exact: true }).waitFor();
    await terms.getByText('Proposed changes', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Confirm with passkey' }).click();
    // Observe a refusal immediately instead of waiting for a success that
    // cannot arrive. Never print the reference or the response body.
    const done = page.getByRole('status').filter({ hasText: /\S/u });
    const outcome = (await done.textContent()) ?? '';
    strict_1.default.ok(outcome.startsWith('Confirmed. Decision reference '), 'decision confirmation refused');
    const proof = outcome.slice('Confirmed. Decision reference '.length).trim();
    strict_1.default.ok(proof, 'missing decision reference');
    return { proof: proof, digest };
}
// Invite one reviewer per company journey. Only the initial reviewer membership
// and release eligibility are supplied by the operator fixture.
async function inviteReviewer(f, browser, owner, beforeGrant) {
    const { pool, realm, review } = f;
    strict_1.default.ok(review);
    const { tenantId, environmentId, identityOrigin: origin } = realm;
    const name = 'Design reviewer';
    await owner.goto(origin + '/staff');
    await owner.getByLabel('Staff name', { exact: true }).fill(name);
    await owner.getByLabel('Verified recovery contact').fill('attended handoff');
    await owner.getByRole('button', { name: 'Invite staff member' }).click();
    const link = await owner.getByLabel('Enrollment link').inputValue();
    const token = link.split('#invite=')[1];
    strict_1.default.ok(token);
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, page);
    await (0, staff_browser_sign_in_js_1.enroll)(page, f, token);
    await (0, staff_browser_sign_in_js_1.signIn)(page, f);
    const accounts = await pool.query(`SELECT a.principal_id FROM platform.staff_accounts a
      JOIN platform.staff_credentials c USING(tenant_id,environment_id,principal_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.display_name=$3
        AND a.status='active' AND c.revoked_at IS NULL`, [tenantId, environmentId, name]);
    strict_1.default.equal(accounts.rowCount, 1);
    const approver = accounts.rows[0].principal_id;
    const identity = (await context.cookies(origin)).find((c) => c.name === '__Host-identity-session');
    strict_1.default.ok(identity?.secure && identity.httpOnly && identity.value);
    let provisioned = false;
    return async (target, author) => {
        strict_1.default.notEqual(approver, author);
        if (!provisioned) {
            const priorChoices = beforeGrant === 'browser'
                ? await pending(page, origin)
                : await f.identity.choices(identity.value);
            strict_1.default.ok(!priorChoices.some((row) => row.target === target), 'an invitation alone authorized a review');
            await (0, from_blank_debts_js_1.operatorMakesReviewerEligible)(f.debts, async () => {
                await (0, staff_decision_checks_js_1.provisionDecisionMembership)(pool, {
                    tenantId,
                    environmentId,
                    principal: approver,
                    company: null,
                });
                await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [tenantId, approver, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]);
            });
            provisioned = true;
        }
        const { proof, digest } = await confirm(page, origin, target);
        // One browser confirmation per design. Exercise the competing proof and
        // post-approval lookup at the same service boundary as approveSubmittedField.
        const { second, attempt } = await (0, from_blank_debts_js_1.serviceAppliesReviewerDecision)(f.debts, async () => {
            const second = await (0, staff_decision_checks_js_1.issueReviewed)({ identity: f.identity, realm, handle: identity.value }, { tenantId, environmentId, principal: approver, company: null }, 'customize', target, digest);
            const attempt = await (0, staff_decision_checks_js_1.applyCustomizationProofs)(review.verifier, realm, proof, second);
            return { second, attempt };
        });
        const recorded = await pool.query(`SELECT p.proof_id, d.proof_id AS receipt, a.staff_proof_id AS approval,
              a.preparation_id, a.activation_attempt_id
         FROM platform.staff_decision_proofs p
         LEFT JOIN platform.staff_decision_receipts d USING(proof_id)
         LEFT JOIN platform.release_approvals a ON a.staff_proof_id=p.proof_id
        WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.principal_id=$3
          AND p.proof_id IN ($4,$5) AND p.target_ids=ARRAY[$6::uuid]
          AND p.method='webauthn' AND p.assurance='user-verified-passkey'
          AND p.decision_kind='customize' AND p.outcome='approve'
        ORDER BY (p.proof_id=$4) DESC`, [tenantId, environmentId, approver, proof, second, target]);
        strict_1.default.deepEqual(recorded.rows, [
            {
                proof_id: proof,
                receipt: proof,
                approval: proof,
                preparation_id: target,
                activation_attempt_id: attempt,
            },
            {
                proof_id: second,
                receipt: null,
                approval: null,
                preparation_id: null,
                activation_attempt_id: null,
            },
        ], 'only the first proof may approve the selected preparation');
        strict_1.default.ok(!(await f.identity.choices(identity.value)).some((row) => row.target === target), 'approved change remained pending');
        return { approver, attempt, proof };
    };
}
/** The invited person enrols and signs in in their own browser context. */
async function enrolInvited(f, browser, owner, name) {
    const { pool, realm } = f;
    const { tenantId, environmentId, identityOrigin: origin } = realm;
    await owner.goto(origin + '/staff');
    await owner.getByLabel('Staff name', { exact: true }).fill(name);
    await owner.getByLabel('Verified recovery contact').fill('attended handoff');
    await owner.getByRole('button', { name: 'Invite staff member' }).click();
    const link = await owner.getByLabel('Enrollment link').inputValue();
    const token = link.split('#invite=')[1];
    strict_1.default.ok(token);
    const context = await browser.newContext();
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, page);
    await (0, staff_browser_sign_in_js_1.enroll)(page, f, token);
    await (0, staff_browser_sign_in_js_1.signIn)(page, f);
    const accounts = await pool.query(`SELECT a.principal_id FROM platform.staff_accounts a
      JOIN platform.staff_credentials c USING(tenant_id,environment_id,principal_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.display_name=$3
        AND a.status='active' AND c.revoked_at IS NULL`, [tenantId, environmentId, name]);
    strict_1.default.equal(accounts.rowCount, 1);
    return { page, principal: accounts.rows[0].principal_id };
}
/** The signed-in identity session of a browser page, for read-only checks. */
async function identityHandle(page, origin) {
    const cookie = (await page.context().cookies(origin)).find((c) => c.name === '__Host-identity-session');
    strict_1.default.ok(cookie?.secure && cookie.httpOnly && cookie.value);
    return cookie.value;
}
/**
 * OWNER-JOURNEYS-2: the reviewer as the product makes one, with no operator
 * or service step. The signed-in owner invites a second person, who enrols
 * and signs in on their own passkey; the owner names them design reviewer by
 * passkey (decision kind `reviewer`); the deployment's staff worker process
 * applies that decision. Each design is then confirmed by the reviewer in
 * their browser, and the same worker applies the decision, prepares storage
 * and makes the design live; the test only waits for the stored facts.
 */
async function inviteNamedReviewer(f, browser, owner, ownerPrincipal, worker) {
    const { pool, realm } = f;
    const { tenantId, environmentId, identityOrigin: origin } = realm;
    const { page, principal: approver } = await enrolInvited(f, browser, owner, 'Design reviewer');
    strict_1.default.notEqual(approver, ownerPrincipal, 'the reviewer is the owner');
    const eligible = async (principal) => (await pool.query(`SELECT (SELECT eligible FROM platform.release_approver_eligibility_events
                  WHERE tenant_id=$1 AND principal_id=$2
                  ORDER BY policy_version DESC LIMIT 1) AS eligible`, [tenantId, principal])).rows[0].eligible;
    // Checks below read the identity service directly: every browser here
    // shares one loopback address, and so one allowance of decision requests
    // (30 in 15 minutes); the journey's own requests stay under it.
    const reviewerHandle = await identityHandle(page, origin);
    strict_1.default.equal(await eligible(approver), null, 'invited as a reviewer');
    strict_1.default.deepEqual(await f.identity.choices(reviewerHandle), [], 'an invitation alone offered a decision');
    // The owner names the reviewer on the identity decisions page.
    await owner.goto(origin + '/decisions');
    await owner
        .locator('select[name=kind]')
        .selectOption({ label: 'Name design reviewer · appoint' });
    // OWNER-JOURNEYS-4: the reviewer's id comes from the storage read above.
    f.debts?.record('reviewerIdReadFromStorage');
    await owner.locator('textarea[name=targets]').fill(approver);
    await owner.getByRole('button', { name: 'Review terms' }).click();
    await owner.waitForFunction(() => !document.querySelector('button[value=decision]')
        .disabled);
    await owner.getByRole('button', { name: 'Confirm with passkey' }).click();
    await owner.getByText(/Confirmed\. Decision reference /u).waitFor();
    await worker.until(async () => (await eligible(approver)) === true, 'the staff worker did not apply the owner naming the reviewer');
    const ownerHandle = await identityHandle(owner, origin);
    let probed = false;
    return async (target, author) => {
        strict_1.default.notEqual(approver, author, 'the reviewer is the author');
        if (!probed) {
            // The author, eligible since install, still cannot review their own
            // design.
            await strict_1.default.rejects(f.identity.review({ kind: 'customize', company: null, targets: [target] }, ownerHandle), /decision requires a separate approver/u, 'the author reviewed their own design');
            probed = true;
        }
        // OWNER-JOURNEYS-4: `target` is the preparation id the caller read from
        // storage; the reviewer presses the pending row that carries it.
        f.debts?.record('designChosenByStoredId');
        const { proof } = await confirm(page, origin, target);
        const live = async () => (await pool.query(`SELECT a.activation_attempt_id AS attempt
             FROM platform.release_approvals a
             JOIN platform.release_activation_verification_receipts v
               ON v.activation_attempt_id=a.activation_attempt_id AND v.status='SWAPPED_VERIFIED'
            WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.staff_proof_id=$3
              AND a.preparation_id=$4 AND a.approving_human_id=$5`, [tenantId, environmentId, proof, target, approver])).rows[0]?.attempt;
        await worker.until(async () => Boolean(await live()), 'the staff worker did not make the approved design live');
        strict_1.default.ok(!(await f.identity.choices(reviewerHandle)).some((row) => row.target === target), 'approved change remained pending');
        return { approver, attempt: (await live()), proof, live: true };
    };
}
// Read persisted approvals independently of the helper that issued proofs.
// Each design must have its own approval from the same enrolled second person.
async function assertReviewerApprovals(f, author, designs) {
    const { tenantId, environmentId } = f.realm;
    const approvals = await f.pool.query(`SELECT p.principal_id, a.preparation_id
       FROM platform.release_approvals a
       JOIN platform.staff_decision_proofs p ON p.proof_id=a.staff_proof_id
       JOIN platform.staff_accounts u ON (u.tenant_id,u.environment_id,u.principal_id)
         =(p.tenant_id,p.environment_id,p.principal_id)
       JOIN platform.staff_credentials c ON (c.tenant_id,c.environment_id,c.principal_id)
         =(u.tenant_id,u.environment_id,u.principal_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND p.decision_kind='customize'
        AND u.display_name='Design reviewer' AND c.revoked_at IS NULL`, [tenantId, environmentId]);
    strict_1.default.equal(approvals.rowCount, designs, 'missing approvals by the enrolled reviewer');
    strict_1.default.equal(new Set(approvals.rows.map((row) => row.preparation_id)).size, designs);
    const signers = new Set(approvals.rows.map((row) => row.principal_id));
    strict_1.default.equal(signers.size, 1);
    strict_1.default.ok(!signers.has(author));
}
