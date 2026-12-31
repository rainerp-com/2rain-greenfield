// postgres-suite: postgres-966 (estimate 300 s)
/**
 * UPGRADE-REPAIR-1, slice 1, in the real sign-in: a new version of ours brings
 * storage and waits for a decision. A field that the company adds meanwhile goes
 * first, and then the new version; and the other way round. Only a version that
 * is approved keeps the one place there is for prepared storage.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { upgradeNotice } from '../../apps/web/src/customize-upgrade-answers.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { releaseScopeLockKey } from '../../packages/postgres-provider/src/verification-leftovers.js';
import { ITEM, shippedVersion, withOurs } from '../helpers/shipped-version.js';
import { approveSubmittedField } from '../helpers/staff-decision-checks.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { firstCompany } from '../helpers/staff-second-company.js';

const note = (label: string) => ({
  kind: 'addField',
  entity: ITEM,
  field: { type: 'text', label },
  screens: 'record',
});

test('a field of the company goes before a new version that nobody approved, and the new version after it', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const company = await firstCompany(f);
      const first = await company.send(note('First item note'));
      assert.deepEqual(await company.pass(), ['PREPARED']);
      await company.approve(first);
      assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);

      // Ours adds a field of its own, under the number every version has.
      const ship = async (
        authored: ReturnType<typeof withOurs>,
        before: unknown,
      ) => {
        const made = shippedVersion(authored, { envelope: before });
        const booted = await createComposedApplicationRuntime({
          authenticateRequest: async () => null,
          compiledApplication: made.envelope,
          customization: {
            acknowledgement: made.acknowledgement,
            firstPartyAuthored: made.authored,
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
        assert.ok(drafted?.status === 'drafted', JSON.stringify(drafted));
        return {
          envelope: made.envelope,
          release: {
            authored: made.authored,
            compiled: made.envelope,
            acknowledgement: made.acknowledgement,
          },
        };
      };
      const next = await ship(
        withOurs([{ label: 'Dock note' }], '1.0.0'),
        readCompiledRelease('apps/web/release/app.compiled'),
      );
      const { release } = next;
      const drafting = async (of: typeof release) => {
        const opened = await openStaffDraftingService(
          review.databaseUrl('north_star_runtime'),
          f.realm,
          of,
        );
        review.onClose(() => opened.close());
        return opened;
      };

      // A person at the server that runs the new version.
      const handle = await ownerSession(f);
      const { tenantId, environmentId } = f.realm;
      const person = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const at = await drafting(release);
      const stands = async () =>
        (await at.customize.status(person)).upgradeStands;
      assert.deepEqual(await stands(), { state: 'prepared' });
      const live = async () => {
        const { rows } = await f.pool.query<{ design: string }>(
          'SELECT platform.document_app($1,$2)::text AS design',
          [tenantId, environmentId],
        );
        return ['Shelf note', 'Dock note', 'Gate note', 'Crate note'].filter(
          (label) => rows[0]!.design.includes(`"${label}"`),
        );
      };
      const pass = async (of = release) => {
        const staged: { status: string; preparationId?: string }[] = [];
        const outcomes = await review.activations({
          release: of,
          staging: new Map(),
          staged,
        });
        return { live: outcomes.map(({ status }) => status), staged };
      };
      const approve = (preparation: string | undefined) =>
        approveSubmittedField(
          f.pool,
          {
            host: '127.0.0.1',
            port: Number(new URL(review.databaseUrl('postgres')).port),
            database: 'postgres',
          },
          f.realm,
          preparation as never,
          randomUUID(),
          { upgrade: true },
        );

      // Somebody else holds the release: the worker ends its pass and the next
      // one goes on.
      const holder = await f.pool.connect();
      const key = releaseScopeLockKey(f.realm);
      try {
        await holder.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [
          key,
        ]);
        const held = await pass();
        assert.ok(!held.staged.some(({ status }) => status === 'prepared'));
      } finally {
        await holder.query(
          'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
          [key],
        );
        holder.release();
      }
      const put1 = await pass();
      assert.equal(put1.staged[0]?.status, 'prepared', JSON.stringify(put1));
      assert.deepEqual(await stands(), { state: 'waits' });
      assert.match(
        upgradeNotice(await stands()),
        /finds it under Decisions\. .*who made none of them\.<\/p>/u,
      );

      // The company's own field goes first, and then the new version, which was
      // prepared again on top of it by itself.
      const shelf = await company.send(note('Shelf note'));
      assert.deepEqual(
        await company.pass(),
        ['PREPARED'],
        'a new version that nobody approved held up a change of the company',
      );
      assert.deepEqual(await stands(), { state: 'waits' });
      await company.approve(shelf);
      const second = await pass();
      assert.deepEqual(second.live, ['SWAPPED_VERIFIED']);
      assert.deepEqual(await live(), ['Shelf note']);
      const again = second.staged[0]?.preparationId ? second : await pass();
      assert.equal(again.staged[0]?.status, 'prepared', JSON.stringify(again));
      assert.notEqual(
        again.staged[0].preparationId,
        put1.staged[0]?.preparationId,
      );

      // While an approval of this company is being recorded the worker waits for
      // it, but not for long; the version keeps its place, and the change asks
      // again in the next pass.
      const recording = await f.pool.connect();
      const place = async () =>
        (
          await f.pool.query<{ open: boolean }>(
            'SELECT expires_at>clock_timestamp() AS open FROM north_star_internal.module_storage_generations WHERE preparation_id=$1',
            [again.staged[0]!.preparationId],
          )
        ).rows[0]?.open;
      const late = await company.send(note('Late note'));
      try {
        await recording.query('BEGIN');
        await recording.query(
          `SELECT pg_advisory_xact_lock_shared(hashtextextended('northstar.release-approval-authority:'||$1::text,0))`,
          [tenantId],
        );
        assert.deepEqual(await company.pass(), ['RETRY']);
        assert.equal(await place(), true);
      } finally {
        await recording.query('ROLLBACK');
        recording.release();
      }

      // Once it is approved it keeps its place until it is live.
      await approve(again.staged[0].preparationId);
      assert.deepEqual(await stands(), { state: 'approved', storage: true });
      assert.deepEqual(await company.pass(), ['ANOTHER_REVIEW_PENDING']);
      assert.ok(late);
      const visit = transport(f, handle);
      assert.match(
        (await visit(previewPaths(f).builder)).html,
        /it adds a field or a record type, and something else that does so is under way: another change that waits for a decision, or a new version of the application that is approved\. Only one can be prepared at a time; send it again once that one is decided or live, or after 23 hours/u,
      );
      assert.deepEqual((await pass()).live, ['SWAPPED_VERIFIED']);
      assert.equal(await stands(), undefined);
      assert.deepEqual(await live(), ['Shelf note', 'Dock note']);

      // The other way round, with the version after it: the field is prepared,
      // and then somebody approves the new version, which had stepped aside.
      const later = await ship(
        withOurs([{ label: 'Dock note' }, { label: 'Gate note' }], '1.0.0'),
        next.envelope,
      );
      const newest = await drafting(later.release);
      const put = await pass(later.release);
      assert.equal(put.staged[0]?.status, 'prepared', JSON.stringify(put));
      const send = async (label: string) => {
        const { rows } = await f.pool.query<{
          pointerId: string;
          releaseId: string;
          fence: string;
        }>(
          `SELECT pointer_id::text AS "pointerId", release_id::text AS "releaseId", fence::text
             FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
          [tenantId, environmentId],
        );
        const base = { ...rows[0]!, fence: Number(rows[0]!.fence) } as never;
        const made = await newest.drafting.draftStaffPreview(
          note(label),
          person,
          base,
        );
        assert.ok(made.status === 'drafted', JSON.stringify(made));
        await newest.drafting.requestStaffReview(made.patchId, person, base);
        return made.patchId;
      };
      const asked = async (patch: string) =>
        (
          await f.pool.query<{ status: string }>(
            `SELECT status FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC LIMIT 1`,
            [patch],
          )
        ).rows[0]?.status;
      const early = await send('Crate note');
      await pass(later.release);
      assert.equal(await asked(early), 'PREPARED');
      await approve(put.staged[0].preparationId);
      // It gave its place back before it was approved: nothing waits for it.
      const newestStands = (await newest.customize.status(person))
        .upgradeStands;
      assert.deepEqual(newestStands, { state: 'approved' });
      assert.deepEqual((await pass(later.release)).live, ['SWAPPED_VERIFIED']);
      assert.deepEqual(await live(), ['Shelf note', 'Dock note', 'Gate note']);
      assert.match(
        (await visit(previewPaths(f).builder)).html,
        /Ended before anybody decided it\. Another change went live since it was made, so make it again on the application as it is now\./u,
      );
      const crate = await send('Crate note');
      await pass(later.release);
      assert.equal(await asked(crate), 'PREPARED');
      await company.approve(crate);
      assert.deepEqual((await pass(later.release)).live, ['SWAPPED_VERIFIED']);
      assert.deepEqual(await live(), [
        'Shelf note',
        'Dock note',
        'Gate note',
        'Crate note',
      ]);
    },
    { drafts: true },
  );
});
