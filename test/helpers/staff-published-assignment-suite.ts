/**
 * CI-SPEED-1: the shared world of ../postgres/staff-published-assignment.test.ts's parts,
 * moved here unchanged when the file was split by top-level test
 * (scripts/split-test-file.mjs). Importing it registers the suite's hooks.
 */
import assert from 'node:assert/strict';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { type BrowserStaffFixture } from './staff-browser-fixture.js';
import { planningSession } from './staff-planning-session.js';
import { createMaterial, field } from './staff-preview-client.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { readFileSync } from 'node:fs';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import { proposeStaffRole } from '../../packages/customization/src/staff-role-selection.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compileCandidateEnvelope } from './composed-application-suite.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// BUILDER-STAFF-ASSIGN-1: the company role assignment path for an
// owner-published stock action, driven by real passkey sign-ins. The only
// staff member who could assign the role is the owner, and a staff owner may
// grant only with a release approver eligibility (0118 staff_membership_
// authority). OWNER-SEAT-1: the attended install step records that licence,
// so no operator supplies it; the owner still cannot assign a role to
// themself (0118's self-assignment refusal).
//
// BUILDER-STAFF-PUBLISHED-GRANT-1: the supported workflow: the owner assigns
// and later removes the published Admin version on the decisions page with a
// passkey, the verifier login applies each proof, and the invited member's
// own signed-in session shows the published stock action available only
// between the verified grant and the verified revocation.
//
// BUILDER-STAFF-ASSIGNED-WRITE-1: an invited member must be able to
// create both kinds of order against existing parties. Opening either
// order must leave physical inventory unchanged. Stock list access is separate
// from reading these two order types and remains an open issue.
// The member receives the published role only through the verified
// assignment above.

export const ns = 'northstar.app:';

/** Publish both directions before choosing the company role version. */
export async function publishStockAction(f: BrowserStaffFixture) {
  const session = await planningSession(f);
  const { pool, review, handle, visit, builder, tenantId, environmentId } =
    session;
  const stock = deriveLineStockIds(ns + 'entity.custom_dispatch_orders_lines');
  const publish = async (settings: Record<string, string>) => {
    const before = await session.active();
    const form = new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: field((await visit(builder)).html, 'previewBase'),
      previewHeaderLink: ns + 'entity.party',
      previewLink: ns + 'entity.item',
      previewLinkLabel: 'Product',
      previewLines: 'Entries',
      previewValue: 'Requested',
      previewType: 'exactDecimal',
      ...settings,
    });
    const proposal = await visit(builder, form);
    assert.equal(proposal.status, 200, 'expected a stock proposal');
    form.set('previewSave', field(proposal.html, 'previewSave'));
    const saved = await visit(builder, form);
    assert.equal(saved.status, 200, 'expected a saved plan');
    form.delete('previewSave');
    const token = field(saved.html, 'previewReview');
    form.set('previewReview', token);
    const sent = await visit(builder, form);
    assert.ok(sent.html.includes('Sent for review'));
    const patch = token.split('.')[0]!;
    const terms = (
      await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
        WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, patch],
      )
    ).rows[0].terms;
    await review!.approve(terms.preparation, session.actor.principalId);
    assert.equal((await review!.activate(patch)).status, 'activated');
    const live = await session.active();
    assert.notEqual(live.release, before.release);
    return live;
  };
  const outbound = await publish({
    previewLabel: 'Dispatch orders',
    previewHeaderLinkLabel: 'Customer',
    previewStock: 'demandAndTakeWithCost',
  });
  assert.deepEqual(
    outbound.flows.map((flow) => flow.settledStockOperationId),
    [stock.takeOperationId],
  );
  const live = await publish({
    previewLabel: 'Source requests',
    previewHeaderLinkLabel: 'Supplier',
    previewStock: 'supply',
    previewColumn1: 'Unit',
    previewFormat1: 'shortCode',
    previewColumn2: 'Unit rate',
    previewFormat2: 'exactDecimal',
    previewColumn3: 'Amount',
    previewFormat3: 'money',
  });
  const supply = live.flows.find(
    (flow) =>
      flow.quantityFieldId ===
      ns + 'field.custom_source_requests_lines_requested',
  );
  assert.ok(supply && supply.direction === 'supply');
  assert.deepEqual(supply.states, [ns + 'state.custom_source_requests_open']);
  assert.deepEqual(
    live.flows,
    [...outbound.flows, supply],
    'publishing supply must keep the demand plan',
  );
  // The owner creates the customer. A company role need not include
  // authority to create a new shared customer for an employee to use one.
  const { create } = await staffStockCommands(f, handle);
  const customer = await create('party', {
    number: 'C-01',
    name: 'Customer A',
  });
  const supplier = await create('party', {
    number: 'S-01',
    name: 'Supplier A',
  });
  const item = await createMaterial(f, handle);
  return {
    stock,
    live,
    owner: session.actor.principalId,
    customer,
    supplier,
    item,
  };
}

// BUILDER-ROLE-CATALOG-PROOF-1: a staff role made by proposeStaffRole, not the
// Admin role. The test installs a release whose staff roles are exactly the
// proposal, through the existing test-only installation paths
// (compileCandidateEnvelope runs the release compiler on the edited authored
// definition; withStaffBrowser's `initial` installs that envelope). This is
// NOT a product path: no reviewed Customize change adds a staff role yet.
// The first grantor is the same disclosed test-only operator setup as above.
// Everything else is the supported signed-in workflow: the owner assigns the
// proposed role version on the decisions page with a passkey, the verifier
// login applies the proof, and only the member's own session shows its effect.
export const selectedRole = {
  roleKey: 'stock-count-desk',
  label: 'Stock count desk',
  permissionIds: [
    ns + 'permission.inventory_transaction_create',
    ns + 'permission.inventory_transaction_read',
  ],
};

export async function proposedRoleRelease() {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const compiled = readCompiledRelease(
    'apps/web/release/app.compiled',
  ) as unknown;
  const released = parseNormalizedApplicationPackageJson(
    parseCompiledApplication(compiled).application.normalizedDefinitionBytes,
  );
  const proposal = proposeStaffRole(released, selectedRole);
  assert.equal(proposal.status, 'proposed', JSON.stringify(proposal));
  if (proposal.status !== 'proposed') throw new Error('unreachable');
  assert.deepEqual(proposal.role, {
    roleKey: selectedRole.roleKey,
    label: selectedRole.label,
    applicationPermissions: [...selectedRole.permissionIds].sort(),
    manageStaff: false,
  });
  // The authored and normalized role lists share one shape.
  const candidate = {
    ...authored,
    staffRoles: structuredClone(proposal.staffRoles),
  };
  return {
    authored: candidate,
    compiled: await compileCandidateEnvelope(compiled, candidate, false),
    proposal,
  };
}

// ROLE-PUBLISH-SIGNED-1: the signed-in owner composes a company staff role in
// the Builder from permissions the published definition declares, as an
// ordinary reviewed Customize change: preview, save, send for review, a
// different person's passkey approval, and the existing activation. The owner
// then assigns it with the existing passkey flow; the employee can do exactly
// the two selected things, in the assigned company only, until revocation.
//
// Disclosed test-only operator setup (another packet owns first grants in a
// blank company): the owner's Customize author grant (grantPreview, inside
// planningSessionFor), the reviewer's decision membership and approver
// eligibility (inviteReviewer), and the owner's approver eligibility, which a
// staff owner needs to grant a role (staff-published-assignment.test.ts).
// Activation after approval is the same service call every Customize change
// uses today.

export const roleTransaction = ns + 'entity.inventory_transaction';
export const roleCreate = ns + 'permission.inventory_transaction_create';
export const roleRead = ns + 'permission.inventory_transaction_read';
export const roleUpdate = ns + 'permission.inventory_transaction_update';
export const roleArchive = ns + 'permission.inventory_transaction_archive';
export const roleLabel = 'Stock count desk';
