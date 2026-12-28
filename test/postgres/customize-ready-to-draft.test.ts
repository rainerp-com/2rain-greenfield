// postgres-suite: postgres-549 (estimate 246 s)
/**
 * BATCH-257 (CUSTOMIZE-OPEN-1, review note 7): the head start of a save, in
 * the real drafting service on the runtime login, against real go-lives made
 * by the staff worker. What was compiled is read from the step store.
 * WRITTEN-AT-APPLY-1: the live changes are never compiled again, so a head
 * start compiles nothing and a save its own change alone, on any server.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { createSandboxStepCache } from '../../packages/customization/src/index.js';
import { scopeIdentitiesFor } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  PostgresCustomizationService,
  type DraftOutcome,
} from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const field = (label: string): unknown => ({
  kind: 'addField',
  entity: 'northstar.app:entity.location',
  field: { type: 'text', label },
  screens: 'record',
});

test('a save compiles its own change only, after any number of go-lives, and the head start writes nothing', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { tenantId, environmentId } = f.realm;
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const authoredPath = 'apps/web/release/app.authored.json';
      const authored = JSON.parse(
        await readFile(authoredPath, 'utf8'),
      ) as Record<string, unknown>;
      /** The ERP's drafting service with a store this test can read. */
      const service = () => {
        const steps = createSandboxStepCache();
        const drafting = new PostgresCustomizationService(
          {
            draftingOnly: true,
            identities: scopeIdentitiesFor(tenantId, environmentId),
            runtimePool: review.runtime,
          },
          {
            acknowledgement: readUnboundPermissionAcknowledgementFor(
              authoredPath,
              'northstar.app:package.application',
            ),
            capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: readCompiledRelease(
              'apps/web/release/app.compiled',
            ),
            firstPartyAuthored: authored,
            providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
            stepCache: steps,
            writeInvariants: INVENTORY_WRITE_INVARIANTS,
          },
        );
        return { drafting, steps };
      };
      const live = async () => {
        const serving = await readVerifiedServing(review.runtime, owner);
        assert.ok(serving);
        const { pointerId, releaseId, fence } = serving;
        return { pointerId, releaseId, fence };
      };
      const save = async (
        writer: Pick<PostgresCustomizationService, 'draftStaffPreview'>,
        label: string,
      ) => {
        const outcome = await writer.draftStaffPreview(
          field(label),
          owner,
          await live(),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return outcome as Extract<DraftOutcome, { status: 'drafted' }>;
      };
      /** Drafted, reviewed and made live by the worker, up to the last step. */
      const approved = async (label: string) => {
        const { patchId } = await save(review.drafting, label);
        await review.drafting.requestStaffReview(patchId, owner, await live());
        assert.deepEqual(
          (await review.prepareRequested()).map(({ status }) => status),
          ['PREPARED'],
        );
        const { rows } = await f.pool.query<{ preparation_id: string }>(
          'SELECT preparation_id FROM platform.staff_customize_review_requests WHERE patch_id=$1',
          [patchId],
        );
        await review.approve(
          rows[0]!.preparation_id as never,
          owner.principalId,
        );
      };
      const goLive = async () =>
        assert.deepEqual(
          (await review.activations()).map(({ status }) => status),
          ['SWAPPED_VERIFIED'],
        );
      /** Every table's rows, and its newest row version (`xmin` is new for
       * each one written). A read may lock a row; that changes neither. */
      const written = async () =>
        (
          await f.pool.query<{ name: string; state: string }>(
            `SELECT c.oid::regclass::text AS name, query_to_xml(format(
                 'SELECT count(*) AS n, max(xmin::text::bigint) AS x FROM %s', c.oid::regclass), false, true, '')::text AS state
               FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE c.relkind = 'r' AND n.nspname IN ('platform','north_star_internal','north_star_module')
              ORDER BY 1`,
          )
        ).rows;

      await approved('Dock note');
      await goLive();
      const first = (await live()).releaseId;

      const one = service();
      const before = await written();
      // Without a staff session: nothing is read.
      await one.drafting.readyToDraft({ ...owner }, first);
      await one.drafting.readyToDraft(owner, first);
      assert.equal(one.steps.size, 0, 'a live change was compiled again');
      assert.ok(before.length > 300);
      assert.deepEqual(await written(), before, 'the head start wrote');

      // A go-live between the opening and the start, and one in its middle.
      await approved('Yard note');
      const across = service();
      const running = across.drafting.readyToDraft(owner, first);
      await goLive();
      await running;
      const second = (await live()).releaseId;
      assert.notEqual(second, first);
      // The one that ran across the go-live is no obstacle to the next.
      await across.drafting.readyToDraft(owner, second);
      assert.equal(across.steps.size, 0);
      // Two live changes, and a server that has kept nothing.
      await save(across.drafting, 'Gate note');
      assert.equal(across.steps.size, 1, 'a save compiled a live change again');
    },
    { drafts: true },
  );
});
