// postgres-suite: postgres-377 (estimate 270 s)
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import {
  openStaffPublisher,
  readStaffRelease,
} from '../../apps/api/src/staff-publisher.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  STAFF_STORAGE_REVIEWS_OFF,
  type DraftOutcome,
} from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { platformLabelVariant } from '../helpers/customization-upgrade-suite.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';

// STAFF-APPROVAL-MERGE-1 (review B1, orchestrator rulings 1 to 3). Storage a
// worker staged and then abandoned is only marked expired: its column stays,
// and the storage checker refuses every other storage change whose plan does
// not name it. So every refusal that can be known before staging is asked
// before staging, in both paths, through one verifier-only read function
// that runs the inserting functions' own checks (platform.staff_preparation_refusal).
//  1. A storage request whose author signed out before the pass is refused
//     without staging; a different field is then prepared and goes live.
//  2. A platform upgrade that adds storage, drafted while a field waits for a
//     decision, is refused without staging (the competing plan check); the
//     waiting field is approved and goes live.
//  3. The residual STORAGE-RETIRE-1 took over: a refusal that lands only
//     after staging (here the author signs out while the worker stages)
//     still leaves its column; the storage checker accounts for it, so a
//     different field is prepared and goes live, and the raced field drafted
//     again reuses the inert column (BATCH-248A; was STORAGE_REFUSED).
//  4. An ERP set to STAFF_ERP_DRAFTING=no-storage does not
//     send a change that adds storage for review, with a sentence for the
//     author; a staff role is sent.
test('a storage change refused before staging leaves nothing behind; an upgrade never stages beside a waiting field; the post-staging residual is explicit', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const enter = (handle: string) =>
        staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
      let handle = await ownerSession(f);
      let owner = await enter(handle);
      const signOut = async (signedIn: string) => {
        await pool.query(
          'UPDATE platform.staff_sessions SET revoked_at=now() WHERE application_digest=$1',
          [digest(signedIn)],
        );
      };
      const signInAgain = async () => {
        handle = await ownerSession(f);
        owner = await enter(handle);
      };
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const field = (label: string, entity: string): unknown => ({
        kind: 'addField',
        entity: ns + entity,
        field: { type: 'text', label },
        screens: 'record',
      });
      const drafted = async (
        change: unknown,
      ): Promise<Extract<DraftOutcome, { status: 'drafted' }>> => {
        const outcome = await review.drafting.draftStaffPreview(
          change,
          owner,
          await base(),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return outcome as Extract<DraftOutcome, { status: 'drafted' }>;
      };
      const request = async (patch: string) =>
        review.drafting.requestStaffReview(patch, owner, await base());
      const pass = async () =>
        (await review.prepareRequested()).map((outcome) =>
          outcome.status === 'REFUSED' ? outcome.code : outcome.status,
        );
      const requestRow = async (patch: string) =>
        (
          await pool.query<{
            status: string;
            refusal_code: string | null;
            generation_id: string | null;
          }>(
            `SELECT status, refusal_code, generation_id FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`,
            [patch],
          )
        ).rows[0];
      const generationsFor = async (target: string) =>
        (
          await pool.query<{ state: string }>(
            `SELECT state FROM north_star_internal.module_storage_generations
              WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3 ORDER BY created_at`,
            [tenantId, environmentId, target],
          )
        ).rows.map((row) => row.state);
      const preparationFor = async (patch: string) =>
        (
          await pool.query<{ preparation_id: string }>(
            `SELECT p.preparation_id FROM platform.release_activation_preparations p
               JOIN platform.customization_patches k
                 ON (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
              WHERE k.patch_id=$1 AND p.reviewed_diff IS NOT NULL ORDER BY p.created_at DESC LIMIT 1`,
            [patch],
          )
        ).rows[0]?.preparation_id;
      const goesLive = async (patch: string) => {
        const preparation = await preparationFor(patch);
        assert.ok(preparation, 'no review was prepared');
        await review.approve(preparation as never, owner.principalId);
        assert.deepEqual(
          (await review.activations()).map((outcome) => outcome.status),
          ['SWAPPED_VERIFIED'],
          'the approved field did not go live',
        );
      };

      // 1. The author signs out after sending a field for review and before
      // the worker prepares it. Unchanged code (measured in this lane): the
      // worker staged the column, then the inserting function answered
      // SESSION_ENDED; the expired generation's column was surplus for every
      // other plan, and the next field was refused STORAGE_REFUSED
      // (CATALOG_DRIFT). Now the refusal is asked before staging.
      const abandoned = await drafted(
        field('Abandoned dock note', 'entity.location'),
      );
      await request(abandoned.patchId);
      await signOut(handle);
      assert.deepEqual(await pass(), ['SESSION_ENDED']);
      const abandonedRow = await requestRow(abandoned.patchId);
      assert.deepEqual(
        [abandonedRow?.status, abandonedRow?.refusal_code],
        ['REFUSED', 'SESSION_ENDED'],
      );
      assert.equal(
        abandonedRow?.generation_id,
        null,
        'a refusal known before staging was asked only after staging',
      );
      assert.deepEqual(await generationsFor(abandoned.releaseId), []);
      await signInAgain();
      const next = await drafted(field('Next item note', 'entity.item'));
      await request(next.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'a different field was refused after another request was refused',
      );
      await goesLive(next.patchId);

      // 2. A field waits for a decision; a new platform release that adds
      // storage is deployed and its worker drafts and stages the upgrade.
      // Unchanged code (measured in this lane): the upgrade's own storage
      // preparation was refused CATALOG_DRIFT (its plan does not account for
      // the waiting field's prepared columns), nothing was staged, and the
      // owner read that catalog sentence. Now the competing plan check is
      // asked before staging and the owner reads the plain reason; the
      // waiting field is approved and goes live.
      const waiting = await drafted(
        field('Waiting party note', 'entity.party'),
      );
      await request(waiting.patchId);
      assert.deepEqual(await pass(), ['PREPARED']);
      const authored = JSON.parse(
        await readFile('apps/web/release/app.authored.json', 'utf8'),
      ) as Record<string, unknown>;
      const nextRelease = platformLabelVariant(
        'Upgraded stock code',
        false,
        undefined,
        readCompiledRelease('apps/web/release/app.compiled'),
        false,
        true,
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
        compiledApplication: nextRelease.envelope,
        customization: {
          acknowledgement: nextRelease.acknowledgement,
          firstPartyAuthored: nextRelease.authored,
        },
        databaseUrl: review.databaseUrl('postgres'),
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      });
      const upgrade = booted.customizationUpgrade;
      await booted.close();
      assert.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
      const candidate = (
        await pool.query<{ candidate: string }>(
          `SELECT candidate_release_id::text AS candidate FROM platform.customization_upgrades
            WHERE tenant_id=$1 AND environment_id=$2 AND upgrade_id=$3`,
          [tenantId, environmentId, upgrade.upgradeId],
        )
      ).rows[0]!.candidate;
      const staged: { status: string; code?: string }[] = [];
      await review.activations({
        release: {
          authored: nextRelease.authored,
          compiled: nextRelease.envelope,
          acknowledgement: nextRelease.acknowledgement,
        },
        staging: new Map(),
        staged,
      });
      assert.deepEqual(
        staged.map((row) => [row.status, row.code]),
        [['refused', 'CUSTOMIZE_DRAFT_STALE']],
        JSON.stringify(staged),
      );
      assert.deepEqual(
        await generationsFor(candidate),
        [],
        'an upgrade staged its storage beside a waiting field',
      );
      await goesLive(waiting.patchId);

      // 3. STORAGE-RETIRE-1's case (ruling 3). A refusal that can only land
      // after staging: the author signs out while the worker stages. The
      // column stays, and since STORAGE-RETIRE-1 it no longer blocks.
      const raced = await drafted(
        field('Raced location note', 'entity.location'),
      );
      await request(raced.patchId);
      const racedHandle = handle;
      const opened = await openStaffPublisher(
        review.databaseUrl('postgres'),
        realm,
        review.verifier,
        await readStaffRelease(
          'apps/web/release/app.authored.json',
          'apps/web/release/app.compiled',
        ),
        { seams: { afterReviewStorageStaged: () => signOut(racedHandle) } },
      );
      try {
        assert.deepEqual(
          (await opened.publisher.prepareRequestedReviews()).map((outcome) =>
            outcome.status === 'REFUSED' ? outcome.code : outcome.status,
          ),
          ['SESSION_ENDED'],
        );
      } finally {
        await opened.close();
      }
      // The next pass retires the generation; its column stays in the table.
      assert.deepEqual(await pass(), []);
      assert.deepEqual(await generationsFor(raced.releaseId), ['EXPIRED']);
      await signInAgain();
      const blocked = await drafted(field('Blocked item note', 'entity.item'));
      await request(blocked.patchId);
      // BATCH-248A: with STORAGE-RETIRE-1 merged the storage checker accounts
      // for the expired generation's column, so the different field is
      // prepared and goes live; the raced field, drafted again on the new
      // base, reuses its inert column and goes live too.
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'an expired generation’s column still blocks a different storage change (STORAGE-RETIRE-1)',
      );
      await goesLive(blocked.patchId);
      const racedAgain = await drafted(
        field('Raced location note', 'entity.location'),
      );
      await request(racedAgain.patchId);
      assert.deepEqual(
        await pass(),
        ['PREPARED'],
        'the raced field did not reuse its inert column',
      );
      await goesLive(racedAgain.patchId);

      // 4. Orchestrator ruling 4: the ERP drafting service as staff-main
      // opens it with STAFF_ERP_DRAFTING=no-storage (explicit since
      // STORAGE-ON-1; the default sends every change).
      const releaseFiles = await readStaffRelease(
        'apps/web/release/app.authored.json',
        'apps/web/release/app.compiled',
      );
      const noStorage = await openStaffDraftingService(
        review.databaseUrl('north_star_runtime'),
        realm,
        releaseFiles,
        { storageReviews: false },
      );
      try {
        const stored = await drafted(field('Held vendor note', 'entity.party'));
        await assert.rejects(
          noStorage.drafting.requestStaffReview(
            stored.patchId,
            owner,
            await base(),
          ),
          (error: Error & { code?: string }) =>
            error.code === 'CUSTOMIZE_STORAGE_REVIEWS_OFF' &&
            error.message === STAFF_STORAGE_REVIEWS_OFF,
          'a change that adds storage was sent for review with storage reviews off',
        );
        const role = await drafted({
          kind: 'saveStaffRole',
          role: {
            roleKey: 'storage-off-role',
            label: 'storage off role',
            applicationPermissions: [
              ns + 'permission.inventory_transaction_read',
            ],
          },
        });
        assert.equal(
          (
            await noStorage.drafting.requestStaffReview(
              role.patchId,
              owner,
              await base(),
            )
          ).status,
          'requested',
          'a staff role was not sent with storage reviews off',
        );
      } finally {
        await noStorage.close();
      }
    },
    { drafts: true },
  );
});

// STAFF-APPROVAL-MERGE-1 (review r2 R4), one press on a fixture configured as
// `staff erp` with STAFF_ERP_DRAFTING=no-storage. Before the fix
// the field screen offered "Send for review" after a save, and the press
// ended in an error page without the sentence (measured: 403 "Access denied",
// as the record says; the r2 read expected the generic "could not be opened"
// page, which this test also refuses).
// Now the button is not offered for a change that adds storage (the sentence
// stands in its place), and an old or forged press reads the same sentence on
// the normal page. Nothing is sent either way.
test('with storage reviews off by default, a new field is not offered for review and an old press reads why on the normal page', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const handle = await ownerSession(f);
      const visit = transport(f, handle);
      const { builder } = previewPaths(f);
      const field = (html: string, name: string) => {
        const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(
          html,
        )?.[1];
        assert.ok(value, 'the page offers no ' + name);
        return value;
      };
      const save = async (label: string) => {
        const opened = await visit(builder);
        assert.equal(opened.status, 200);
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(opened.html, 'previewBase'),
          previewLabel: label,
        });
        const previewed = await visit(builder, form);
        assert.equal(previewed.status, 200);
        form.set('previewSave', field(previewed.html, 'previewSave'));
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200, 'the field was not saved');
        assert.match(saved.html, /Draft saved for review/u);
        return { form, html: saved.html };
      };
      const requests = async () =>
        Number(
          (
            await f.pool.query<{ n: string }>(
              'SELECT count(*) AS n FROM platform.staff_customize_review_requests',
            )
          ).rows[0]!.n,
        );
      const held = await save('Held dock note');
      assert.doesNotMatch(
        held.html,
        /name="previewReview"|>Send for review</u,
        'a change that adds storage was offered for review with storage reviews off',
      );
      assert.ok(
        held.html.includes('data-review-withheld>' + STAFF_STORAGE_REVIEWS_OFF),
        'the author was not told why the change is not offered for review',
      );
      // An old page (rendered before storage reviews were turned off) still
      // carries a signed review token; its press is refused with the sentence.
      review.offerWithheldReviews = true;
      const old = await save('Old dock note');
      review.offerWithheldReviews = false;
      const press = new URLSearchParams(old.form);
      press.delete('previewSave');
      press.set('previewReview', field(old.html, 'previewReview'));
      const pressed = await visit(builder, press);
      assert.doesNotMatch(
        pressed.html.replace(/<script[\s\S]*?<\/script>/gu, ''),
        /could not be opened/u,
        'an old Send for review press ended in the generic error page',
      );
      assert.equal(pressed.status, 409);
      assert.match(pressed.html, /<h2>Not sent for review<\/h2>/u);
      assert.ok(
        pressed.html.includes('<p>' + STAFF_STORAGE_REVIEWS_OFF + '</p>'),
        'the refused press did not show the storage reviews sentence',
      );
      assert.equal(await requests(), 0, 'a refused press sent a request');
    },
    { drafts: true, storageReviews: false },
  );
});
