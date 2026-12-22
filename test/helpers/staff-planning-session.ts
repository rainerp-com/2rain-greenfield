import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { previewPaths } from './staff-builder-preview.js';
import { launchStaffBrowser, ownerPageFor } from './staff-browser-sign-in.js';
import { inviteNamedReviewer, inviteReviewer } from './staff-passkey-review.js';
import {
  createLocation,
  ownerSession,
  transport,
} from './staff-preview-client.js';
import { startStaffWorkerProcess } from './staff-worker-process.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { currentPolicyBindingsFromPermissions } from '../../packages/postgres-provider/src/current-policy.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import type { VersionedNormalizedApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { itemFlowsOf } from '../../packages/canonical-model/src/item-flow.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
export async function planningSession(f: BrowserStaffFixture) {
  return beginPlanning(f, await ownerSession(f));
}

// The owner enrolls and signs in through Chromium. Continue over the existing
// HTTPS transport with that same application session. The preview permission
// and reviewer eligibility still come from the fixture.
export async function passkeyPlanningSession(
  f: BrowserStaffFixture,
  beforeGrant: 'browser' | 'identity' = 'browser',
) {
  assert.ok(f.review);
  const browser = await launchStaffBrowser(f);
  f.review.onClose(() => browser.close());
  const { context, page } = await ownerPageFor(browser, f);
  const cookie = (await context.cookies(f.realm.erpOrigin)).find(
    (entry) => entry.name === '__Host-erp-session',
  );
  assert.ok(cookie?.secure && cookie.httpOnly && cookie.value);
  const approve = await inviteReviewer(f, browser, page, beforeGrant);
  await context.close();
  const session = await beginPlanning(f, cookie.value);
  return { ...session, review: { ...session.review, approve } };
}

/**
 * OWNER-JOURNEYS-2: the from-blank owner, with no operator or service step.
 * The owner enrols and signs in through Chromium on a blank company (no
 * seeded location), creates the first location on its signed-in form, and
 * invites and names the design reviewer (`inviteNamedReviewer`). The
 * deployment's staff worker process runs for the rest of the journey and
 * makes each approved design live.
 */
export async function ownerOnlySession(
  f: BrowserStaffFixture,
  // OWNER-JOURNEYS-4 (review B1): a click-through journey clicks the first
  // location in the owner's own page and returns its record id; otherwise
  // the signed-in form post the test assembles (`createLocation`).
  firstLocation?: (page: Page) => Promise<string>,
) {
  assert.ok(f.review);
  assert.equal(f.locationId, '', 'the fixture seeded a location');
  const worker = startStaffWorkerProcess(f);
  const browser = await launchStaffBrowser(f);
  f.review.onClose(() => browser.close());
  const { context, page } = await ownerPageFor(browser, f);
  const cookie = (await context.cookies(f.realm.erpOrigin)).find(
    (entry) => entry.name === '__Host-erp-session',
  );
  assert.ok(cookie?.secure && cookie.httpOnly && cookie.value);
  f.locationId = firstLocation
    ? await firstLocation(page)
    : await createLocation(f, cookie.value);
  const session = await beginPlanning(f, cookie.value);
  const approve = await inviteNamedReviewer(
    f,
    browser,
    page,
    session.actor.principalId,
    worker,
  );
  // OWNER-JOURNEYS-4: the owner's own signed-in browser page (scripts and
  // styles on, the cookie its sign-in set), for the click-through journeys.
  return {
    ...session,
    worker,
    owner: { browser, context, page },
    review: { ...session.review, approve },
  };
}

// Check the author observed by the workflow independently of the login helper.
// The fixture-only owner session has no registered credential.
export async function assertEnrolledAuthor(
  session: Awaited<ReturnType<typeof planningSession>>,
) {
  const owner = await session.pool.query(
    `SELECT 1 FROM platform.staff_accounts a
         JOIN platform.staff_credentials c USING (tenant_id, environment_id, principal_id)
        WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.principal_id=$3
          AND a.display_name='Pilot owner' AND a.status='active' AND c.revoked_at IS NULL`,
    [session.tenantId, session.environmentId, session.actor.principalId],
  );
  assert.equal(owner.rowCount, 1, 'expected the enrolled owner as author');
}

// ROLE-PUBLISH-SIGNED-1: a planning session over an ERP session the caller
// already signed in (for example the owner's own Chromium session).
export function planningSessionFor(f: BrowserStaffFixture, handle: string) {
  return beginPlanning(f, handle);
}

async function beginPlanning(f: BrowserStaffFixture, handle: string) {
  const { pool, review, realm } = f;
  assert.ok(review);
  // OWNER-SEAT-1 (owner ruling 3): the install seat holds the Customize
  // author grant; no fixture or operator supplies it.
  const author = await pool.query(
    `SELECT FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
       JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
       JOIN platform.staff_accounts a USING (tenant_id,environment_id,principal_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
        AND a.display_name='Pilot owner' AND m.revoked_at IS NULL AND r.revoked_at IS NULL
        AND g.revoked_at IS NULL AND g.permission_id='northstar.runtime:permission.customize_author'`,
    [realm.tenantId, realm.environmentId],
  );
  assert.equal(
    author.rowCount,
    1,
    'the install seat did not give the owner the Customize author grant',
  );
  const visit = transport(f, handle);
  const { builder } = previewPaths(f);
  const { tenantId, environmentId } = realm;
  const actor = await staffRequestEntry(review.runtime, () => ({
    tenantId,
    environmentId,
    digest: digest(handle),
    foreground: false,
  })).enter({});
  const active = async () => {
    const serving = await readVerifiedServing(review.runtime, actor);
    assert.ok(serving);
    const revision = await pool.query(
      `SELECT convert_from(v.desired_state,'UTF8')::jsonb AS definition
       FROM platform.tenant_releases r
       JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
       WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.release_id=$3`,
      [tenantId, environmentId, serving.releaseId],
    );
    assert.equal(revision.rowCount, 1);
    return {
      release: serving.releaseId,
      generation: {
        releaseId: serving.releaseId,
        pointerId: serving.pointerId,
        fence: serving.fence,
      },
      definition: revision.rows[0]
        .definition as VersionedNormalizedApplicationPackage,
      permissions: revision.rows[0].definition.permissions,
      relations: revision.rows[0].definition.relations as {
        sourceEntity: { targetId: string };
        targetEntity: { targetId: string };
        ownership: string;
        required: boolean;
        relationId: string;
      }[],
      flows: itemFlowsOf(revision.rows[0].definition),
    };
  };

  return {
    pool,
    review,
    handle,
    visit,
    builder,
    tenantId,
    environmentId,
    actor,
    active,
    // OWNER-JOURNEYS-4: the journey's scoreboard, where the design helpers
    // record the steps a person does not yet click (absent for older tests).
    debts: f.debts,
  };
}

export function planGrant(
  f: BrowserStaffFixture,
  permissions: Parameters<typeof currentPolicyBindingsFromPermissions>[0],
) {
  const {
    pool,
    realm: { tenantId, environmentId },
  } = f;
  const bindings = currentPolicyBindingsFromPermissions(permissions);
  const grant = async (id: string) => {
    const permission = bindings.find((p) => p.permissionId === id);
    assert.ok(permission, 'missing plan grant ' + id);
    // OWNER-JOURNEYS-2: a from-blank journey writes nothing here. The
    // re-synced seat must already hold the permission; anything else would
    // be the retired operator grant, which fails the journey.
    if (f.debts) {
      if (!(await ownerHoldsNow(pool, { tenantId, environmentId }, permission)))
        f.debts.record('operatorGrantsPublishedPermission');
      return;
    }
    // The seat re-sync normally already holds it; a seat row a test revoked
    // (`unseatOwner`, disclosed fixture state) is restored.
    await ownerHolds(pool, { tenantId, environmentId }, permission);
  };
  return grant;
}

/** The owner seat holds `binding` now (not revoked). Reads only. */
async function ownerHoldsNow(
  pool: BrowserStaffFixture['pool'],
  realm: { tenantId: string; environmentId: string },
  binding: { permissionId: string; resourceId: string },
) {
  const held = await pool.query(
    `SELECT FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner' AND r.revoked_at IS NULL
        AND (g.permission_id,g.resource_id)=($3,$4) AND g.revoked_at IS NULL`,
    [
      realm.tenantId,
      realm.environmentId,
      binding.permissionId,
      binding.resourceId,
    ],
  );
  return held.rowCount === 1;
}

/**
 * OWNER-SEAT-1: makes `binding` held by the owner: a no-op when seated, it
 * restores a row a test revoked, and adds a row the seat does not cover.
 */
export async function ownerHolds(
  pool: BrowserStaffFixture['pool'],
  realm: { tenantId: string; environmentId: string },
  binding: { permissionId: string; resourceId: string },
) {
  await pool.query(
    `INSERT INTO platform.current_policy_permission_grants
       (tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
      WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL
     ON CONFLICT (tenant_id,environment_id,role_id,permission_id)
     DO UPDATE SET revoked_at=NULL WHERE current_policy_permission_grants.revoked_at IS NOT NULL`,
    [
      realm.tenantId,
      realm.environmentId,
      binding.permissionId,
      binding.resourceId,
    ],
  );
  const held = await pool.query(
    `SELECT FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner' AND r.revoked_at IS NULL
        AND (g.permission_id,g.resource_id)=($3,$4) AND g.revoked_at IS NULL`,
    [
      realm.tenantId,
      realm.environmentId,
      binding.permissionId,
      binding.resourceId,
    ],
  );
  assert.equal(
    held.rowCount,
    1,
    'the owner does not hold ' + binding.permissionId,
  );
}
