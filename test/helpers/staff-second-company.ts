// STORAGE-ON-1: a second company in the staff fixture's database, installed
// and run as a deployment runs it: its own realm, its owner's session, the
// staff drafting service on the runtime login and the staff worker's own
// publishing service and passes. Both companies share the managed tables.
import assert from 'node:assert/strict';

import type pg from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  runStaffWorkerPass,
  type ActivationWorker,
} from '../../apps/api/src/staff-decisions.js';
import { openStaffDraftingService } from '../../apps/api/src/staff-drafting.js';
import { bootstrapStaff } from '../../apps/api/src/staff-identity.js';
import { digest, type StaffRealm } from '../../apps/api/src/staff-protocol.js';
import {
  openStaffPublisher,
  readStaffRelease,
} from '../../apps/api/src/staff-publisher.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { approveSubmittedField } from './staff-decision-checks.js';
import { ownerSession } from './staff-preview-client.js';

export type StaffCompanyIds = Pick<StaffRealm, 'environmentId' | 'tenantId'>;

/** The fixture's `afterInstall` step: the installer adds one more company. */
export async function installSecondCompany(installed: {
  compiled: unknown;
  databaseUrl: (user: string) => string;
}): Promise<StaffCompanyIds> {
  const app = await createComposedApplicationRuntime({
    authenticateRequest: async () => null,
    compiledApplication: installed.compiled,
    databaseUrl: installed.databaseUrl('postgres'),
    tenantSlug: 'staff-second',
    migrationsDirectory: 'db/migrations',
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
  });
  try {
    return {
      environmentId: app.identity.environmentId,
      tenantId: app.identity.tenantId,
    };
  } finally {
    await app.close();
  }
}

type Review = NonNullable<BrowserStaffFixture['review']>;

/** One company of the staff deployment as a test drives it: its owner drafts
 *  and sends for review, its worker prepares and makes live. */
export interface StaffCompany {
  readonly realm: StaffRealm;
  /** Drafts a change on the live release and sends it for review. */
  send(change: unknown): Promise<string>;
  /** One worker step over the requested reviews; codes of refusals. */
  pass(): Promise<string[]>;
  row(patch: string): Promise<{
    generation_id: string | null;
    preparation_id: string | null;
    request_id: string;
  }>;
  /** A second person approves the prepared review. */
  approve(patch: string): Promise<string>;
  /** One full worker pass; the go-lives' outcomes. */
  activations(
    worker?: Partial<Pick<ActivationWorker, 'failures' | 'retryLimit'>>,
  ): Promise<string[]>;
}

async function companyOf(
  f: BrowserStaffFixture,
  parts: {
    approve: Review['approve'];
    drafting: Review['drafting'];
    pass: Review['prepareRequested'];
    activations: StaffCompany['activations'];
  },
): Promise<StaffCompany> {
  const review = f.review!;
  const { environmentId, tenantId } = f.realm;
  const handle = await ownerSession(f);
  const owner = await staffRequestEntry(review.runtime, () => ({
    tenantId,
    environmentId,
    digest: digest(handle),
    foreground: false,
  })).enter({});
  const base = async () => {
    const live = await readVerifiedServing(review.runtime, owner);
    assert.ok(live);
    return {
      pointerId: live.pointerId,
      releaseId: live.releaseId,
      fence: live.fence,
    };
  };
  const row: StaffCompany['row'] = async (patch) =>
    (
      await f.pool.query<Awaited<ReturnType<StaffCompany['row']>>>(
        `SELECT request_id, generation_id, preparation_id
           FROM platform.staff_customize_review_requests
          WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`,
        [patch],
      )
    ).rows[0]!;
  return {
    realm: f.realm,
    row,
    send: async (change) => {
      const outcome = await parts.drafting.draftStaffPreview(
        change,
        owner,
        await base(),
      );
      assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
      const { patchId } = outcome as Extract<
        DraftOutcome,
        { status: 'drafted' }
      >;
      await parts.drafting.requestStaffReview(patchId, owner, await base());
      return patchId;
    },
    pass: async () =>
      (await parts.pass()).map((outcome) =>
        outcome.status === 'REFUSED'
          ? (outcome.code ?? 'REFUSED')
          : outcome.status,
      ),
    approve: async (patch) => {
      const { preparation_id: preparation } = await row(patch);
      assert.ok(preparation, 'no review was prepared');
      return (await parts.approve(preparation as never, owner.principalId))
        .attempt as string;
    },
    activations: parts.activations,
  };
}

/** The fixture's own company. */
export function firstCompany(f: BrowserStaffFixture): Promise<StaffCompany> {
  const review = f.review!;
  return companyOf(f, {
    approve: review.approve,
    drafting: review.drafting,
    pass: review.prepareRequested,
    activations: async (worker) =>
      (await review.activations(worker)).map((outcome) => outcome.status),
  });
}

/** The company `installSecondCompany` added; closed with the fixture. */
export async function secondCompany(
  f: BrowserStaffFixture,
  ids: StaffCompanyIds,
  connection: pg.PoolConfig,
): Promise<StaffCompany> {
  const review = f.review!;
  const realm: StaffRealm = { ...f.realm, ...ids };
  await bootstrapStaff(f.pool, realm, {
    name: 'Pilot owner',
    contact: 'attended channel',
  });
  const release = await readStaffRelease(
    'apps/web/release/app.authored.json',
    'apps/web/release/app.compiled',
  );
  const drafts = await openStaffDraftingService(
    review.databaseUrl('north_star_runtime'),
    realm,
    release,
  );
  review.onClose(async () => {
    await drafts.close();
  });
  const published = await openStaffPublisher(
    review.databaseUrl('postgres'),
    realm,
    review.verifier,
    release,
  );
  review.onClose(async () => {
    await published.close();
  });
  const failures: ActivationWorker['failures'] = new Map();
  return companyOf(
    { ...f, realm },
    {
      approve: (target, author) =>
        approveSubmittedField(f.pool, connection, realm, target, author),
      drafting: drafts.drafting,
      pass: () => published.publisher.prepareRequestedReviews(),
      activations: async (worker) =>
        (
          await runStaffWorkerPass(
            {
              verifier: review.verifier,
              publisher: published.publisher,
              failures,
              staging: new Map(),
              ...worker,
            },
            realm,
          )
        ).activations.map((outcome) => outcome.status),
    },
  );
}
