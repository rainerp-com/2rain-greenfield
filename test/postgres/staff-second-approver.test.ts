// postgres-suite: postgres-294 (estimate 209 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { Browser, Page } from '@playwright/test';
import pg from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  runApprovedActivations,
  runDecisionVerifier,
} from '../../apps/api/src/staff-decisions.js';
import { bootstrapStaff } from '../../apps/api/src/staff-identity.js';
import { openStaffPublisher } from '../../apps/api/src/staff-publisher.js';
import { csrf, type StaffRealm } from '../../apps/api/src/staff-protocol.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  enroll,
  launchStaffBrowser,
  ownerPageFor,
  passkeyDevice,
  signIn,
} from '../helpers/staff-browser-sign-in.js';
import { confirm, pending } from '../helpers/staff-passkey-review.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field, ownerSession } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';

// OWNER-SEAT-2: the owner drafts designs, so the maker check (0092, fed by
// 0163: every author of a patch replayed by an upgrade is a maker) refuses
// the owner as approver of the next platform upgrade, and a design reviewer
// is barred from upgrades (OWNER-SEAT-1). The owner names a second full
// approver by passkey (decision kind `approver`); that person approves the
// upgrade through the real decision path (terms reader, passkey, verifier)
// and the staff worker makes it live. Nothing loosens the maker check.

const ns = 'northstar.app:';
const refused = {
  status: 403,
  body: { message: 'Staff access could not be verified.' },
};

/** A JSON request from the signed-in identity page's own session. */
const caller = (page: Page) => (path: string, body: Record<string, unknown>) =>
  page.evaluate(
    async ({ path, body }) => {
      const res = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: {
          'content-type': 'application/json',
          'x-erp-csrf': document
            .querySelector('meta[name=csrf]')!
            .getAttribute('content')!,
        },
        body: JSON.stringify(body),
      });
      return { status: res.status, body: (await res.json()) as unknown };
    },
    { path, body },
  );

test('the owner names a second approver, who approves a platform upgrade the owner and the design reviewer may not; removal and other companies give nothing', async () => {
  await withStaffBrowser(
    async (f) => {
      const { realm: r, pool, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = r;
      const latest = async (principal: string, tenant = tenantId) =>
        (
          await pool.query<{
            eligible: boolean;
            changed_by: string;
            kind: string | null;
            outcome: string | null;
          }>(
            `SELECT e.eligible, e.changed_by::text, p.decision_kind AS kind, p.outcome
               FROM platform.release_approver_eligibility_events e
               LEFT JOIN platform.staff_decision_proofs p
                 ON p.proof_id=e.authority_event_id AND p.tenant_id=e.tenant_id
              WHERE e.tenant_id=$1 AND e.principal_id=$2
              ORDER BY e.policy_version DESC LIMIT 1`,
            [tenant, principal],
          )
        ).rows[0] ?? null;
      const kindAuthority = (
        principal: string,
        kind: string,
        ids: string[],
        scope: { tenantId: string; environmentId: string } = r,
      ) =>
        pool
          .query(
            `SELECT north_star_internal.staff_check_kind_authority(k,$1,$2,$3,NULL,k.outcomes[1],$5::uuid[])
               FROM platform.staff_decision_kinds k WHERE k.kind=$4`,
            [scope.tenantId, scope.environmentId, principal, kind, ids],
          )
          .then(
            () => 'allowed',
            (error: Error) => error.message,
          );
      /** The registered terms reader of a `customize` decision. */
      const customizeTerms = (principal: string, preparation: string) =>
        pool
          .query(
            `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)`,
            [tenantId, environmentId, principal, preparation],
          )
          .then(
            () => 'offered',
            (error: Error) => error.message,
          );
      /** The registered terms reader of an `approver` decision. */
      const approverTerms = (
        scope: { tenantId: string; environmentId: string },
        owner: string,
        outcome: 'appoint' | 'remove',
        target: string,
      ) =>
        pool
          .query<{ terms: unknown }>(
            `SELECT north_star_internal.staff_reviewer_target($1,$2,$3,NULL,'approver',$4,$5) AS terms`,
            [scope.tenantId, scope.environmentId, owner, outcome, target],
          )
          .then(({ rows }) => rows[0]!.terms);

      // A second company (tenant) with its own installed owner.
      const other: StaffRealm = {
        ...r,
        tenantId: randomUUID(),
        environmentId: randomUUID(),
      };
      await pool.query(
        'INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)',
        [other.tenantId],
      );
      await pool.query(
        'INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)',
        [other.tenantId, other.environmentId],
      );
      await bootstrapStaff(pool, other, {
        name: 'Other owner',
        contact: 'attended channel',
      });
      const otherOwner = (
        await pool.query<{ principal_id: string }>(
          `SELECT principal_id::text FROM platform.staff_accounts
            WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Other owner'`,
          [other.tenantId, other.environmentId],
        )
      ).rows[0]!.principal_id;

      const browser = await launchStaffBrowser(f);
      const verifier = new pg.Pool({
        ...pool.options,
        user: 'north_star_activation_verifier',
      });
      try {
        const { page: ownerPage } = await ownerPageFor(browser, f);
        const { invoke } = await staffStockCommands(f, await ownerSession(f));
        const locationId = randomUUID();
        await invoke('location_create', {
          recordId: locationId,
          relations: {},
          values: {
            [ns + 'field.location_code']: 'NORTH',
            [ns + 'field.location_name']: 'North depot',
            [ns + 'field.location_type']: ns + 'option.warehouse',
          },
        });
        f.locationId = locationId;
        const session = await planningSession(f);
        const owner = session.actor.principalId;

        // 1. The owner invites two people, who enroll on their own devices.
        const invite = async (name: string, browser: Browser) => {
          await ownerPage.goto(r.identityOrigin + '/staff');
          await ownerPage.getByLabel('Staff name', { exact: true }).fill(name);
          await ownerPage
            .getByLabel('Verified recovery contact')
            .fill('attended handoff');
          await ownerPage
            .getByRole('button', { name: 'Invite staff member' })
            .click();
          const link = ownerPage.getByLabel('Enrollment link');
          await link.waitFor();
          const token = (await link.inputValue()).split('#invite=')[1]!;
          const context = await browser.newContext();
          const page = await context.newPage();
          page.setDefaultTimeout(15000);
          await passkeyDevice(context, page);
          await enroll(page, f, token);
          await signIn(page, f);
          const principal = (
            await pool.query<{ principal_id: string }>(
              `SELECT principal_id::text FROM platform.staff_accounts
                WHERE tenant_id=$1 AND environment_id=$2 AND display_name=$3 AND status='active'`,
              [tenantId, environmentId, name],
            )
          ).rows[0]!.principal_id;
          assert.ok(principal);
          return { page, principal };
        };
        const { page: reviewerPage, principal: reviewer } = await invite(
          'Design reviewer',
          browser,
        );
        const { page: approverPage, principal: approver } = await invite(
          'Second approver',
          browser,
        );

        const decide = async (choose: () => Promise<void>) => {
          await ownerPage.goto(r.identityOrigin + '/decisions');
          await choose();
          await ownerPage.getByRole('button', { name: 'Review terms' }).click();
          await ownerPage.waitForFunction(
            () =>
              !(
                document.querySelector(
                  'button[value=decision]',
                ) as HTMLButtonElement
              ).disabled,
          );
          await ownerPage
            .getByRole('button', { name: 'Confirm with passkey' })
            .click();
          const confirmed = ownerPage.getByText(
            /Confirmed\. Decision reference /u,
          );
          await confirmed.waitFor();
          return (await confirmed.textContent())!
            .split('Decision reference ')[1]!
            .trim();
        };
        const verify = async (proof: string) => {
          const results = await runDecisionVerifier(verifier, r);
          assert.deepEqual(
            results
              .filter((row) => 'proof' in row && row.proof === proof)
              .map((row) => row.status),
            ['recorded'],
            'the verifier did not record the signed decision',
          );
        };
        const name = (kind: string, outcome: string, target: string) =>
          decide(async () => {
            await ownerPage
              .locator('select[name=kind]')
              .selectOption({ label: kind + ' · ' + outcome });
            await ownerPage.locator('textarea[name=targets]').fill(target);
          });

        // 2. The owner names a design reviewer and a second approver, each
        // by passkey on the decisions screen. The terms say what each unlocks.
        await verify(await name('Name design reviewer', 'appoint', reviewer));
        const ownerCall = caller(ownerPage);
        await ownerPage.goto(r.identityOrigin + '/decisions');
        assert.deepEqual(
          await ownerCall('/review', {
            kind: 'approver',
            outcome: 'appoint',
            company: null,
            targets: [owner],
          }),
          refused,
          'the owner reviewed naming themself approver',
        );
        const offered = await ownerCall('/review', {
          kind: 'approver',
          outcome: 'appoint',
          company: null,
          targets: [approver],
        });
        assert.equal(offered.status, 200);
        assert.match(
          JSON.stringify(offered.body),
          /an upgrade to a new platform release[^"]*only when another person made it/u,
        );
        const appointed = await name(
          'Name second approver',
          'appoint',
          approver,
        );
        assert.equal((await latest(approver))?.eligible ?? null, null);
        await verify(appointed);
        // The audit row: the eligibility event names the owner and the
        // owner's passkey decision; it is a full approver, not design only.
        assert.deepEqual(await latest(approver), {
          eligible: true,
          changed_by: owner,
          kind: 'approver',
          outcome: 'appoint',
        });
        assert.deepEqual(
          (
            await pool.query<{ only: boolean }>(
              'SELECT north_star_internal.staff_design_review_only($1,$2) AS only',
              [tenantId, approver],
            )
          ).rows[0],
          { only: false },
        );

        // A non-owner, even a full approver, names nobody.
        await approverPage.goto(r.identityOrigin + '/decisions');
        assert.deepEqual(
          await caller(approverPage)('/review', {
            kind: 'approver',
            outcome: 'appoint',
            company: null,
            targets: [reviewer],
          }),
          refused,
          'a non-owner reviewed naming an approver',
        );

        // 3. The owner drafts a design and sends it for review; the second
        // approver approves it and the staff worker makes it live.
        const { visit, builder, handle } = session;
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
          previewLabel: 'Dispatch orders',
          previewHeaderLinkLabel: 'Customer',
          previewStock: 'demandAndTakeWithCost',
        });
        const proposal = await visit(builder, form);
        assert.equal(proposal.status, 200, 'expected a stock proposal');
        form.set('previewSave', field(proposal.html, 'previewSave'));
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200, 'expected a saved plan');
        form.delete('previewSave');
        const reviewToken = field(saved.html, 'previewReview');
        form.set('previewReview', reviewToken);
        assert.ok(
          (await visit(builder, form)).html.includes('Sent for review'),
        );
        const patch = reviewToken.split('.')[0]!;
        const designPrep = (
          await pool.query<{ preparation_id: MintedUuid }>(
            `SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
            [tenantId, environmentId, patch],
          )
        ).rows[0]!.preparation_id;
        assert.equal(
          await customizeTerms(owner, designPrep),
          'decision requires a separate approver',
          'the owner may approve their own design',
        );
        // BATCH-248B: since SOLE-OWNER-APPROVAL-1 the journey to here spends
        // the identity server's per-address allowance (30 requests a window;
        // every browser here shares one address), so fifteen minutes pass
        // first, as before the upgrade below. The allowance is unchanged.
        await pool.query(
          "UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes' WHERE tenant_id=$1 AND environment_id=$2",
          [tenantId, environmentId],
        );
        const { proof: designApproval } = await confirm(
          approverPage,
          r.identityOrigin,
          designPrep,
        );
        await verify(designApproval);
        assert.deepEqual(
          (await review.activations()).map((row) => row.status),
          ['SWAPPED_VERIFIED'],
          'the approved design did not go live',
        );
        const designed = await session.active();
        assert.notEqual(designed.release, before.release);

        // 4. A platform upgrade arrives: the new platform release boots
        // (which drafts the replay of the owner's patch onto it) and is
        // staged for an independent decision.
        const authored = JSON.parse(
          await readFile('apps/web/release/app.authored.json', 'utf8'),
        ) as Record<string, unknown>;
        const compiled: unknown = readCompiledRelease(
          'apps/web/release/app.compiled',
        );
        // STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M2): the new platform
        // release carries a higher package version; older or newer is judged
        // by it.
        const next = platformLabelVariant(
          'Upgraded stock code',
          false,
          undefined,
          compiled,
          false,
          false,
          {
            ...authored,
            package: {
              ...(authored.package as Record<string, unknown>),
              version: '1.0.1',
            },
          },
        );
        const booted = await createComposedApplicationRuntime({
          authenticateRequest: async () => null,
          compiledApplication: next.envelope,
          customization: {
            acknowledgement: next.acknowledgement,
            firstPartyAuthored: next.authored,
          },
          databaseUrl: review.databaseUrl('postgres'),
          tenantSlug: 'staff-browser',
          migrationsDirectory: 'db/migrations',
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        const drafted = booted.customizationUpgrade;
        await booted.close();
        assert.equal(drafted?.status, 'drafted', JSON.stringify(drafted));
        assert.ok(drafted?.status === 'drafted');
        // OWNER-SEAT-3: the staff worker of the new release stages it (the
        // upgrade changes no storage: the no-storage branch).
        const release = {
          authored: next.authored,
          compiled: next.envelope,
          acknowledgement: next.acknowledgement,
        };
        // STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review I1): pilot mode, and
        // the runtime login cannot insert a preparation or its receipt; the
        // worker stages the upgrade through the verifier-only inserter.
        assert.deepEqual(
          (
            await pool.query<Record<string, unknown>>(
              `SELECT (SELECT mode FROM north_star_internal.staff_store_mode) AS mode,
                 has_table_privilege('north_star_runtime','platform.release_activation_preparations','INSERT') AS prepares,
                 has_table_privilege('north_star_runtime','platform.transition_preparation_receipts','INSERT') AS receipts,
                 has_function_privilege('north_star_runtime','platform.staff_insert_upgrade_preparation(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS runtime_stages,
                 has_function_privilege('north_star_activation_verifier','platform.staff_insert_upgrade_preparation(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS verifier_stages`,
            )
          ).rows[0],
          {
            mode: 'pilot',
            prepares: false,
            receipts: false,
            runtime_stages: false,
            verifier_stages: true,
          },
          'the runtime login can still put an upgrade in front of reviewers',
        );
        assert.deepEqual(await review.activations({ release }), []);
        // A second pass stages nothing new (same upgrade, pointer and fence):
        // it reports the one staged decision as found, never a refusal (review
        // r2 R3: what the pass reports is what the owner reads; measured, the
        // honest pass reports that one preparation, not an empty list).
        const secondPass: { status?: string; preparationId?: string }[] = [];
        assert.deepEqual(
          await review.activations({ release, staged: secondPass }),
          [],
        );
        assert.deepEqual(
          secondPass.map((each) => each.status),
          ['prepared'],
          'the second pass did not find the one staged decision of this upgrade',
        );
        const staged = (
          await pool.query<{ preparation_id: MintedUuid }>(
            `SELECT p.preparation_id FROM platform.release_activation_preparations p
               JOIN platform.customization_upgrades u
                 ON (u.tenant_id,u.environment_id,u.source_release_id,u.candidate_release_id)
                  =(p.tenant_id,p.environment_id,p.expected_release_id,p.target_release_id)
              WHERE u.tenant_id=$1 AND u.environment_id=$2 AND u.upgrade_id=$3`,
            [tenantId, environmentId, drafted.upgradeId],
          )
        ).rows.map((row) => row.preparation_id);
        assert.equal(
          staged.length,
          1,
          'the worker did not stage the upgrade once',
        );
        const upgradePrep = staged[0]!;
        assert.equal(
          secondPass[0]!.preparationId,
          upgradePrep,
          'the second pass did not find the one staged decision of this upgrade',
        );
        // The upgrade replays the owner's patch: its terms name the owner as
        // an author, and the runtime (not a person) as the release's maker.
        const { rows: upgradeTerms } = await pool.query<{
          authors: string[];
          upgrade: string | null;
        }>(
          `SELECT ARRAY(SELECT patch->>'author' FROM jsonb_array_elements(coalesce(NULLIF(x->'patches','null'),'[]')) patch) AS authors,
                  x->>'upgrade' AS upgrade
             FROM north_star_internal.staff_release_terms($1,$2,$3,'customize') x`,
          [tenantId, environmentId, upgradePrep],
        );
        assert.deepEqual(
          upgradeTerms,
          [{ authors: [owner], upgrade: drafted.upgradeId }],
          'the upgrade terms do not name the author of the replayed patch',
        );

        // Fifteen minutes pass: the identity server's per-address allowance
        // (30 requests a window; every browser here shares one address).
        await pool.query(
          "UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes' WHERE tenant_id=$1 AND environment_id=$2",
          [tenantId, environmentId],
        );

        // 5. The owner is refused by name (the maker check: they authored a
        // replayed patch), at the terms reader and on the screen.
        assert.equal(
          await customizeTerms(owner, upgradePrep),
          'decision requires a separate approver',
          'the owner may approve an upgrade replaying their own patch',
        );
        await ownerPage.goto(r.identityOrigin + '/decisions');
        assert.deepEqual(
          await ownerCall('/review', {
            kind: 'customize',
            outcome: 'approve',
            company: null,
            targets: [upgradePrep],
          }),
          {
            status: 409,
            body: {
              message:
                'Not approved: someone else can now approve changes, so this change waits for them to approve it on Decisions.',
            },
          },
          'the owner reviewed an upgrade replaying their own patch',
        );
        // The design reviewer is refused by name (design review only).
        assert.equal(
          await kindAuthority(reviewer, 'customize', [upgradePrep]),
          'decision authority refused',
          'a design reviewer may decide a platform upgrade',
        );
        await reviewerPage.goto(r.identityOrigin + '/decisions');
        assert.deepEqual(
          await caller(reviewerPage)('/review', {
            kind: 'customize',
            outcome: 'approve',
            company: null,
            targets: [upgradePrep],
          }),
          refused,
          'a design reviewer reviewed a platform upgrade',
        );

        // The maker check binds the second approver too: an appointed
        // approver who authored a patch of the chain is refused. One
        // rolled-back transaction adds a copy of the owner's patch, authored
        // by the approver, to the upgrade's candidate release.
        const authoredBar = await pool.connect();
        try {
          await authoredBar.query('BEGIN');
          await authoredBar.query(
            'SET LOCAL session_replication_role = replica',
          );
          await authoredBar.query(
            `INSERT INTO platform.customization_patches
             SELECT (jsonb_populate_record(NULL::platform.customization_patches, to_jsonb(k) || jsonb_build_object(
                       'patch_id', gen_random_uuid(), 'authored_by', $3::uuid,
                       'parent_revision_id', gen_random_uuid(),
                       'resulting_release_id', p.target_release_id))).*
               FROM platform.customization_patches k
               JOIN platform.release_activation_preparations p
                 ON (p.tenant_id,p.environment_id,p.preparation_id)=(k.tenant_id,k.environment_id,$4)
              WHERE (k.tenant_id,k.environment_id,k.patch_id)=($1,$2,$5)`,
            [tenantId, environmentId, approver, upgradePrep, patch],
          );
          await authoredBar.query(
            'SET LOCAL session_replication_role = origin',
          );
          assert.equal(
            await authoredBar
              .query(
                `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)`,
                [tenantId, environmentId, approver, upgradePrep],
              )
              .then(
                () => 'offered',
                (error: Error) => error.message,
              ),
            'decision requires a separate approver',
            'an appointed approver approved a chain holding their own patch',
          );
        } finally {
          await authoredBar.query('ROLLBACK');
          authoredBar.release();
        }

        // 6. The second approver approves the upgrade through the decision
        // screen; the staff worker of the new platform release makes it live.
        assert.equal(await customizeTerms(approver, upgradePrep), 'offered');
        assert.ok(
          (await pending(approverPage, r.identityOrigin)).some(
            (row) => row.kind === 'customize' && row.target === upgradePrep,
          ),
        );
        const { proof: upgradeApproval } = await confirm(
          approverPage,
          r.identityOrigin,
          upgradePrep,
        );
        await verify(upgradeApproval);
        assert.deepEqual(
          (
            await pool.query<{ upgrade: string; approver: string }>(
              `SELECT customization_upgrade_id::text AS upgrade, approving_human_id::text AS approver
                 FROM platform.release_approvals
                WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`,
              [tenantId, environmentId, upgradePrep],
            )
          ).rows,
          [{ upgrade: drafted.upgradeId, approver }],
        );
        const worker = await openStaffPublisher(
          review.databaseUrl('postgres'),
          r,
          verifier,
          {
            authored: next.authored,
            compiled: next.envelope,
            acknowledgement: next.acknowledgement,
          },
        );
        try {
          assert.deepEqual(
            (
              await runApprovedActivations(
                {
                  verifier,
                  publisher: worker.publisher,
                  failures: new Map(),
                },
                r,
              )
            ).map((row) => row.status),
            ['SWAPPED_VERIFIED'],
            'the approved upgrade did not go live',
          );
        } finally {
          await worker.close();
        }
        const upgraded = await session.active();
        const candidate = (
          await pool.query<{ target: string }>(
            `SELECT target_release_id::text AS target FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`,
            [tenantId, environmentId, upgradePrep],
          )
        ).rows[0]!.target;
        assert.equal(upgraded.release, candidate, 'the upgrade is live');

        // OWNER-SEAT-3 review fix 6: the older release starts again after the
        // upgrade went live (a rollback of the deployment, or a straggler). It
        // drafts the replay back onto its own base (nothing here changes
        // storage, so the downgrade drafts), and its staff worker never
        // stages that downgrade for a decision.
        const older = await createComposedApplicationRuntime({
          authenticateRequest: async () => null,
          compiledApplication: compiled,
          customization: {
            acknowledgement: readUnboundPermissionAcknowledgementFor(
              'apps/web/release/app.authored.json',
              (authored as { package: { packageId: string } }).package
                .packageId,
            ),
            firstPartyAuthored: authored,
          },
          databaseUrl: review.databaseUrl('postgres'),
          tenantSlug: 'staff-browser',
          migrationsDirectory: 'db/migrations',
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        const downgrade = older.customizationUpgrade;
        await older.close();
        assert.equal(
          downgrade?.status,
          'drafted',
          'the older release did not draft the downgrade: ' +
            JSON.stringify(downgrade),
        );
        const allPreparations = async () =>
          (
            await pool.query<{ n: number }>(
              'SELECT count(*)::integer AS n FROM platform.release_activation_preparations WHERE tenant_id=$1 AND environment_id=$2',
              [tenantId, environmentId],
            )
          ).rows[0]!.n;
        const preparedBefore = await allPreparations();
        const olderStaged: { code?: string }[] = [];
        assert.deepEqual(await review.activations({ staged: olderStaged }), []);
        assert.equal(
          await allPreparations(),
          preparedBefore,
          'an older release worker staged a downgrade',
        );
        assert.deepEqual(
          olderStaged.map((row) => row.code),
          ['CUSTOMIZE_UPGRADE_DOWNGRADE'],
          'the older release worker did not refuse the downgrade: ' +
            JSON.stringify(olderStaged),
        );
        // M2: the refused downgrade is recorded for the owner's Customize page.
        assert.equal(
          (
            await pool.query<{ n: number }>(
              `SELECT count(*)::integer AS n FROM platform.customization_upgrade_refusals
                WHERE tenant_id=$1 AND environment_id=$2 AND NOT resolved
                  AND diagnostic->>'staging'='true' AND diagnostic->>'code'='CUSTOMIZE_UPGRADE_DOWNGRADE'`,
              [tenantId, environmentId],
            )
          ).rows[0]!.n,
          1,
          'a refused downgrade is not shown on Customize',
        );

        // 7. Another company: its owner cannot name this company's person,
        // and this company's appointment gives that person nothing there.
        assert.equal(
          await approverTerms(other, otherOwner, 'appoint', approver),
          null,
          'an owner of another company named this company person',
        );
        assert.equal(await latest(approver, other.tenantId), null);
        assert.equal(
          await kindAuthority(approver, 'customize', [upgradePrep], other),
          'decision authority refused',
          'an approver of one company decided in another',
        );

        // 8. The owner removes the second approver by passkey; they are
        // refused from then on.
        await verify(await name('Name second approver', 'remove', approver));
        assert.deepEqual(
          await latest(approver),
          {
            eligible: false,
            changed_by: owner,
            kind: 'approver',
            outcome: 'remove',
          },
          'the removed approver is still eligible',
        );
        for (const kind of ['customize', 'release'])
          assert.equal(
            await kindAuthority(approver, kind, [upgradePrep]),
            'decision authority refused',
            'a removed approver passed ' + kind + ' authority',
          );
      } finally {
        await verifier.end();
        await browser.close();
      }
    },
    { drafts: true, blank: true },
  );
});
