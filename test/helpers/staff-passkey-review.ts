import assert from 'node:assert/strict';
import { randomUUID, type UUID } from 'node:crypto';
import type { Browser, Page } from '@playwright/test';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import {
  operatorMakesReviewerEligible,
  serviceAppliesReviewerDecision,
} from './from-blank-debts.js';
import { enroll, passkeyDevice, signIn } from './staff-browser-sign-in.js';
import type { StaffWorkerProcess } from './staff-worker-process.js';
import {
  applyCustomizationProofs,
  provisionDecisionMembership,
  issueReviewed,
} from './staff-decision-checks.js';

type Review = NonNullable<BrowserStaffFixture['review']>;

export async function pending(page: Page, origin: string) {
  await page.goto(origin + '/decisions');
  const response = page.waitForResponse(
    (res) => res.url() === origin + '/choices',
  );
  await page.getByRole('button', { name: 'Find pending decisions' }).click();
  const result = await response;
  assert.equal(result.status(), 200);
  const rows: { kind: string; target: string }[] = await result.json();
  return rows;
}

export async function confirm(page: Page, origin: string, target: MintedUuid) {
  const choices = await pending(page, origin);
  const index = choices
    .filter((row) => row.kind === 'customize')
    .findIndex((row) => row.target === target);
  assert.ok(index >= 0, 'reviewer cannot find the submitted change');
  await page
    .getByRole('button', { name: /^customize ·/u })
    .nth(index)
    .click();
  assert.equal(await page.getByLabel('Target IDs').inputValue(), target);
  const review = page.waitForResponse(
    (res) => res.url() === origin + '/review',
  );
  await page.getByRole('button', { name: 'Review terms' }).click();
  const reviewed = await review;
  assert.equal(reviewed.status(), 200, 'reviewer could not read the terms');
  const { digest } = (await reviewed.json()) as { digest: string };
  assert.match(digest, /^[a-f0-9]{64}$/u);
  const terms = page.locator('#terms');
  await terms.getByText(target, { exact: true }).waitFor();
  await terms.getByText('Proposed changes', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Confirm with passkey' }).click();
  // Observe a refusal immediately instead of waiting for a success that
  // cannot arrive. Never print the reference or the response body.
  const done = page.getByRole('status').filter({ hasText: /\S/u });
  const outcome = (await done.textContent()) ?? '';
  assert.ok(
    outcome.startsWith('Confirmed. Decision reference '),
    'decision confirmation refused',
  );
  const proof = outcome.slice('Confirmed. Decision reference '.length).trim();
  assert.ok(proof, 'missing decision reference');
  return { proof: proof as MintedUuid, digest };
}

// Invite one reviewer per company journey. Only the initial reviewer membership
// and release eligibility are supplied by the operator fixture.
export async function inviteReviewer(
  f: BrowserStaffFixture,
  browser: Browser,
  owner: Page,
  beforeGrant: 'browser' | 'identity',
): Promise<Review['approve']> {
  const { pool, realm, review } = f;
  assert.ok(review);
  const { tenantId, environmentId, identityOrigin: origin } = realm;
  const name = 'Design reviewer';
  await owner.goto(origin + '/staff');
  await owner.getByLabel('Staff name', { exact: true }).fill(name);
  await owner.getByLabel('Verified recovery contact').fill('attended handoff');
  await owner.getByRole('button', { name: 'Invite staff member' }).click();
  const link = await owner.getByLabel('Enrollment link').inputValue();
  const token = link.split('#invite=')[1];
  assert.ok(token);
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await passkeyDevice(context, page);
  await enroll(page, f, token);
  await signIn(page, f);
  const accounts = await pool.query<{ principal_id: UUID }>(
    `SELECT a.principal_id FROM platform.staff_accounts a
      JOIN platform.staff_credentials c USING(tenant_id,environment_id,principal_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.display_name=$3
        AND a.status='active' AND c.revoked_at IS NULL`,
    [tenantId, environmentId, name],
  );
  assert.equal(accounts.rowCount, 1);
  const approver = accounts.rows[0]!.principal_id;
  const identity = (await context.cookies(origin)).find(
    (c) => c.name === '__Host-identity-session',
  );
  assert.ok(identity?.secure && identity.httpOnly && identity.value);
  let provisioned = false;
  return async (target, author) => {
    assert.notEqual(approver, author);
    if (!provisioned) {
      const priorChoices =
        beforeGrant === 'browser'
          ? await pending(page, origin)
          : await f.identity.choices(identity.value);
      assert.ok(
        !priorChoices.some((row) => row.target === target),
        'an invitation alone authorized a review',
      );
      await operatorMakesReviewerEligible(f.debts, async () => {
        await provisionDecisionMembership(pool, {
          tenantId,
          environmentId,
          principal: approver,
          company: null,
        });
        await pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
          [tenantId, approver, randomUUID(), randomUUID()],
        );
      });
      provisioned = true;
    }
    // BATCH-248B: as in inviteNamedReviewer below, fifteen minutes pass before
    // each reviewer confirmation (one shared loopback allowance of 30).
    await pool.query(
      "UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes' WHERE tenant_id=$1 AND environment_id=$2",
      [tenantId, environmentId],
    );
    const { proof, digest } = await confirm(page, origin, target);
    // One browser confirmation per design. Exercise the competing proof and
    // post-approval lookup at the same service boundary as approveSubmittedField.
    const { second, attempt } = await serviceAppliesReviewerDecision(
      f.debts,
      async () => {
        const second = await issueReviewed(
          { identity: f.identity, realm, handle: identity.value },
          { tenantId, environmentId, principal: approver, company: null },
          'customize',
          target,
          digest,
        );
        const attempt = await applyCustomizationProofs(
          review.verifier,
          realm,
          proof,
          second,
        );
        return { second, attempt };
      },
    );
    const recorded = await pool.query(
      `SELECT p.proof_id, d.proof_id AS receipt, a.staff_proof_id AS approval,
              a.preparation_id, a.activation_attempt_id
         FROM platform.staff_decision_proofs p
         LEFT JOIN platform.staff_decision_receipts d USING(proof_id)
         LEFT JOIN platform.release_approvals a ON a.staff_proof_id=p.proof_id
        WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.principal_id=$3
          AND p.proof_id IN ($4,$5) AND p.target_ids=ARRAY[$6::uuid]
          AND p.method='webauthn' AND p.assurance='user-verified-passkey'
          AND p.decision_kind='customize' AND p.outcome='approve'
        ORDER BY (p.proof_id=$4) DESC`,
      [tenantId, environmentId, approver, proof, second, target],
    );
    assert.deepEqual(
      recorded.rows,
      [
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
      ],
      'only the first proof may approve the selected preparation',
    );
    assert.ok(
      !(await f.identity.choices(identity.value)).some(
        (row) => row.target === target,
      ),
      'approved change remained pending',
    );
    return { approver, attempt, proof };
  };
}

/** The invited person enrols and signs in in their own browser context. */
async function enrolInvited(
  f: BrowserStaffFixture,
  browser: Browser,
  owner: Page,
  name: string,
) {
  const { pool, realm } = f;
  const { tenantId, environmentId, identityOrigin: origin } = realm;
  await owner.goto(origin + '/staff');
  await owner.getByLabel('Staff name', { exact: true }).fill(name);
  await owner.getByLabel('Verified recovery contact').fill('attended handoff');
  await owner.getByRole('button', { name: 'Invite staff member' }).click();
  const link = await owner.getByLabel('Enrollment link').inputValue();
  const token = link.split('#invite=')[1];
  assert.ok(token);
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await passkeyDevice(context, page);
  await enroll(page, f, token);
  await signIn(page, f);
  const accounts = await pool.query<{ principal_id: UUID }>(
    `SELECT a.principal_id FROM platform.staff_accounts a
      JOIN platform.staff_credentials c USING(tenant_id,environment_id,principal_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.display_name=$3
        AND a.status='active' AND c.revoked_at IS NULL`,
    [tenantId, environmentId, name],
  );
  assert.equal(accounts.rowCount, 1);
  return { page, principal: accounts.rows[0]!.principal_id };
}

/** The signed-in identity session of a browser page, for read-only checks. */
async function identityHandle(page: Page, origin: string) {
  const cookie = (await page.context().cookies(origin)).find(
    (c) => c.name === '__Host-identity-session',
  );
  assert.ok(cookie?.secure && cookie.httpOnly && cookie.value);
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
export async function inviteNamedReviewer(
  f: BrowserStaffFixture,
  browser: Browser,
  owner: Page,
  ownerPrincipal: string,
  worker: StaffWorkerProcess,
): Promise<Review['approve']> {
  const { pool, realm } = f;
  const { tenantId, environmentId, identityOrigin: origin } = realm;
  const { page, principal: approver } = await enrolInvited(
    f,
    browser,
    owner,
    'Design reviewer',
  );
  assert.notEqual(approver, ownerPrincipal, 'the reviewer is the owner');
  const eligible = async (principal: string) =>
    (
      await pool.query<{ eligible: boolean | null }>(
        `SELECT (SELECT eligible FROM platform.release_approver_eligibility_events
                  WHERE tenant_id=$1 AND principal_id=$2
                  ORDER BY policy_version DESC LIMIT 1) AS eligible`,
        [tenantId, principal],
      )
    ).rows[0]!.eligible;
  // Checks below read the identity service directly: every browser here
  // shares one loopback address, and so one allowance of decision requests
  // (30 in 15 minutes); the journey's own requests stay under it.
  const reviewerHandle = await identityHandle(page, origin);
  assert.equal(await eligible(approver), null, 'invited as a reviewer');
  assert.deepEqual(
    await f.identity.choices(reviewerHandle),
    [],
    'an invitation alone offered a decision',
  );
  // The owner names the reviewer on the identity decisions page.
  await owner.goto(origin + '/decisions');
  await owner
    .locator('select[name=kind]')
    .selectOption({ label: 'Name design reviewer · appoint' });
  await owner.locator('textarea[name=targets]').fill(approver);
  await owner.getByRole('button', { name: 'Review terms' }).click();
  await owner.waitForFunction(
    () =>
      !(document.querySelector('button[value=decision]') as HTMLButtonElement)
        .disabled,
  );
  await owner.getByRole('button', { name: 'Confirm with passkey' }).click();
  await owner.getByText(/Confirmed\. Decision reference /u).waitFor();
  await worker.until(
    async () => (await eligible(approver)) === true,
    'the staff worker did not apply the owner naming the reviewer',
  );
  const ownerHandle = await identityHandle(owner, origin);
  let probed = false;
  return async (target, author) => {
    assert.notEqual(approver, author, 'the reviewer is the author');
    if (!probed) {
      // The author, eligible since install, still cannot review their own
      // design.
      await assert.rejects(
        f.identity.review(
          { kind: 'customize', company: null, targets: [target] },
          ownerHandle,
        ),
        /decision requires a separate approver/u,
        'the author reviewed their own design',
      );
      probed = true;
    }
    // BATCH-248B: the journeys now reach this approval at the allowance's
    // edge (from-blank-purchase measured 31 requests), so fifteen minutes pass
    // before each reviewer confirmation. The allowance itself is unchanged.
    await pool.query(
      "UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes' WHERE tenant_id=$1 AND environment_id=$2",
      [tenantId, environmentId],
    );
    const { proof } = await confirm(page, origin, target);
    const live = async () =>
      (
        await pool.query<{ attempt: MintedUuid }>(
          `SELECT a.activation_attempt_id AS attempt
             FROM platform.release_approvals a
             JOIN platform.release_activation_verification_receipts v
               ON v.activation_attempt_id=a.activation_attempt_id AND v.status='SWAPPED_VERIFIED'
            WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.staff_proof_id=$3
              AND a.preparation_id=$4 AND a.approving_human_id=$5`,
          [tenantId, environmentId, proof, target, approver],
        )
      ).rows[0]?.attempt;
    await worker.until(
      async () => Boolean(await live()),
      'the staff worker did not make the approved design live',
    );
    assert.ok(
      !(await f.identity.choices(reviewerHandle)).some(
        (row) => row.target === target,
      ),
      'approved change remained pending',
    );
    return { approver, attempt: (await live())!, proof, live: true };
  };
}

// Read persisted approvals independently of the helper that issued proofs.
// Each design must have its own approval from the same enrolled second person.
export async function assertReviewerApprovals(
  f: BrowserStaffFixture,
  author: string,
  designs: number,
) {
  const { tenantId, environmentId } = f.realm;
  const approvals = await f.pool.query<{
    principal_id: string;
    preparation_id: string;
  }>(
    `SELECT p.principal_id, a.preparation_id
       FROM platform.release_approvals a
       JOIN platform.staff_decision_proofs p ON p.proof_id=a.staff_proof_id
       JOIN platform.staff_accounts u ON (u.tenant_id,u.environment_id,u.principal_id)
         =(p.tenant_id,p.environment_id,p.principal_id)
       JOIN platform.staff_credentials c ON (c.tenant_id,c.environment_id,c.principal_id)
         =(u.tenant_id,u.environment_id,u.principal_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND p.decision_kind='customize'
        AND u.display_name='Design reviewer' AND c.revoked_at IS NULL`,
    [tenantId, environmentId],
  );
  assert.equal(
    approvals.rowCount,
    designs,
    'missing approvals by the enrolled reviewer',
  );
  assert.equal(
    new Set(approvals.rows.map((row) => row.preparation_id)).size,
    designs,
  );
  const signers = new Set(approvals.rows.map((row) => row.principal_id));
  assert.equal(signers.size, 1);
  assert.ok(!signers.has(author));
}
