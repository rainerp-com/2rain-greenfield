import { comparisonKey } from '../../canonical-model/src/receipt-comparison.js';
import {
  openHousekeeping,
  waitingReversals,
  type OpenHousekeeping,
} from './journal-reversals.js';
import {
  isStaffFieldType,
  isStaffLineValueType,
  STAFF_STOCK_PLANS,
  type StaffLineValueType,
  type StaffLineColumn,
  type StaffStockPlan,
  distinctStaffReferences,
  type StaffLineReference,
  type StaffInvoiceReceipt,
  CREDIT_INVOICE_LINES,
} from '../../canonical-model/src/record-members.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { AssistantSpendingStop } from './assistant-spending.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type {
  PostgresCustomizationService,
  StaffReviewRequestStatus,
  StaffReviewSubmit,
  StaffReviewWithheld,
} from './customization-service.js';
import {
  staffReviewNotSent,
  staffReviewOffer,
  staffSaveWaits,
  submitConfirmed,
} from './staff-refund-draft.js';
import type { Pool, PoolClient } from 'pg';
import {
  parseNormalizedApplicationPackageJson,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  applyCustomizationPatches,
  customizableRecordTypes,
  releaseAuthored,
  draftSettlement,
  draftChargeRecord,
  draftReceiptPayable,
  staffChargeTargets,
  type StaffChargeChoice,
  draftProgressChain,
  draftStockedBooking,
  type StockedBookingChoice,
  staffProgressTargets,
  draftSupplierSettlement,
  savedSupplierSettlement,
  type StarterDefinition,
  type StarterNames,
  type StaffPayableChoice,
  staffSettlementTargets,
  draftLinkedDocument,
  draftRecordAdditions,
  readableAdditionOffers,
  recordAdditionOffers,
  savedRecordAdditions,
  type StaffRecordAdditions,
  proposeLinkedDocument,
  type DraftingModel,
  receiptLineSource,
  linkedDocumentStock,
  hasStockCostInputs,
  takesAtCost,
  staffLineReferenceTargets,
  parseCustomizationPatch,
  customerCreditRefundPreview,
  refundReferenceTargets,
  heldReferenceTargets,
  withoutEngineButtons,
  withoutReturning,
  type CustomizationPatch,
} from '@north-star/customization';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  type ReadSnapshotHandle,
  isStaffRequest,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  STAFF_PART_CLOSED,
  STAFF_PRICE_PART_CLOSED,
} from './staff-review-kinds.js';
import { servingPointersSql } from './verified-release-generation.js';
import { customizeChangeTitleFromPayload } from './change-title.js';
import { starterChanges, staffStarter } from './staff-starter.js';

// The active, verified release an environment author may build on: the
// pointer, fence and content the issued view pins, under the same snapshot.
export const ACTIVE_STAFF_DEFINITION_SQL = `SELECT revision.desired_state
           FROM ${servingPointersSql} AS pointer
           JOIN platform.tenant_releases AS release
             ON release.tenant_id = pointer.tenant_id
            AND release.environment_id = pointer.environment_id
            AND release.release_id = pointer.release_id
           JOIN platform.tenant_release_admissions AS admission
             ON admission.tenant_id = release.tenant_id
            AND admission.environment_id = release.environment_id
            AND admission.release_id = release.release_id
            AND admission.verification_evidence_id = release.verification_evidence_id
           JOIN platform.app_package_revisions AS revision
             ON revision.tenant_id = release.tenant_id
            AND revision.revision_id = release.app_package_revision_id
          WHERE pointer.tenant_id = $1 AND pointer.environment_id = $2
            AND pointer.pointer_id = $3 AND pointer.fence = $4
            AND pointer.release_id = $5 AND release.content_hash = $6
            AND pointer.physical_release_id = pointer.release_id
            AND pointer.physical_fence = pointer.fence
            AND EXISTS (SELECT FROM platform.customization_permission_roles())`;

/**
 * BATCH-250B (OWNER-JOURNEYS-5 review F4): the definition a Customize PAGE is
 * shown from. While the staff worker switches the release, the physical
 * pointer moves before its verification (and a view issued just before the
 * switch meets a pointer read just after), so the authoring read above finds
 * no row and the Builder answered "Page not found". A page then shows the
 * release the issued view itself serves (admitted, read by its id and
 * content), never 404. The Builder's Save reads through this too, and is
 * refused under the release lock while the switch is unverified; the refund
 * and role drafts keep the authoring read (`ACTIVE_STAFF_DEFINITION_SQL`). So
 * nothing is drafted on a base that is being replaced.
 */
export const PINNED_STAFF_DEFINITION_SQL = `SELECT revision.desired_state
           FROM platform.tenant_releases AS release
           JOIN platform.tenant_release_admissions AS admission
             ON admission.tenant_id = release.tenant_id
            AND admission.environment_id = release.environment_id
            AND admission.release_id = release.release_id
            AND admission.verification_evidence_id = release.verification_evidence_id
           JOIN platform.app_package_revisions AS revision
             ON revision.tenant_id = release.tenant_id
            AND revision.revision_id = release.app_package_revision_id
          WHERE release.tenant_id = $1 AND release.environment_id = $2
            AND release.release_id = $3 AND release.content_hash = $4
            AND EXISTS (SELECT FROM platform.customization_permission_roles())`;

async function staffPageDefinition(
  client: Pick<PoolClient, 'query'>,
  context: { tenantId: string; environmentId: string },
  view: RequestRuntimeView,
): Promise<Buffer | null> {
  const { rows } = await client.query<{ desired_state: Buffer }>(
    ACTIVE_STAFF_DEFINITION_SQL,
    [
      context.tenantId,
      context.environmentId,
      view.pointer.pointerId,
      view.pointer.fence,
      view.release.releaseId,
      view.release.contentHash,
    ],
  );
  if (rows.length === 1) return rows[0]!.desired_state;
  const pinned = await client.query<{ desired_state: Buffer }>(
    PINNED_STAFF_DEFINITION_SQL,
    [
      context.tenantId,
      context.environmentId,
      view.release.releaseId,
      view.release.contentHash,
    ],
  );
  return pinned.rows.length === 1 ? pinned.rows[0]!.desired_state : null;
}

/** A saved change as the form that wrote it knows it: with neither the names
 * that came back nor the buttons it brought, which a form knows nothing of. */
export const savedForm = (payload: Buffer): unknown =>
  withoutEngineButtons(
    withoutReturning(
      JSON.parse(payload.toString('utf8')),
    ) as CustomizationPatch,
  );

// Both panels open inside one page snapshot. Read the author's recent designs
// once. A digest match allows inspection only. Each panel independently
// reconstructs its own change and checks the live reads before showing terms.
export async function savedStaffChanges(
  client: Pick<PoolClient, 'query'>,
  snapshot: ReadSnapshotHandle,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
  release: string,
): Promise<readonly unknown[]> {
  const scope = [
    context.tenantId,
    context.environmentId,
    release,
    context.principalId,
  ];
  return snapshot.memo(
    JSON.stringify(['staff-saved-changes/v1', ...scope]),
    async () => {
      const { rows } = await client.query<{
        payload: Buffer;
        payload_digest: string;
      }>(
        `SELECT saved.payload, saved.payload_digest
                     FROM platform.customization_patches AS saved
                     JOIN platform.tenant_releases AS parent
                       ON parent.tenant_id = saved.tenant_id
                      AND parent.environment_id = saved.environment_id
                      AND parent.release_id = $3
                      AND parent.app_package_revision_id = saved.parent_revision_id
                    WHERE saved.tenant_id = $1 AND saved.environment_id = $2
                      AND saved.authored_by = $4 AND saved.patch_kind = 'changeSet'
                      AND saved.channel IN ('visualBuilder','conversationalAi')
                      AND saved.resulting_release_id <> $3
                    ORDER BY saved.created_at DESC, saved.patch_id
                    LIMIT 8`,
        scope,
      );
      const changes: unknown[] = [];
      for (const row of rows) {
        if (
          createHash('sha256').update(row.payload).digest('hex') !==
          row.payload_digest
        )
          continue;
        try {
          changes.push(savedForm(row.payload));
        } catch {
          continue;
        }
      }
      return changes;
    },
  );
}

/**
 * OWNER-ACTIVATION-2: approved changes the staff worker gave up making live,
 * with the reason, while nothing else has gone live since (the approval still
 * names the live fence). The Customize screen shows them to the owner.
 * HARDEN-1 (review L1): each names its change (the change's label, or "an
 * upgrade") and its attempt id, so two give-ups with the same fixed sentence
 * can be told apart and the owner can quote the attempt to the operator.
 */
/** One entry of the drafting banner's notices (BATCH-248A: the union). */
type StaffBannerNotice =
  | Awaited<ReturnType<typeof activationGiveUps>>[number]
  | Awaited<ReturnType<typeof activationWaits>>[number]
  | Awaited<ReturnType<typeof upgradeStagingRefusals>>[number]
  | Awaited<ReturnType<typeof ownApprovedChanges>>[number]
  | {
      readonly reason: string;
      readonly failures: number;
      readonly request: {
        readonly label: string;
        readonly status:
          StaffReviewRequestStatus['status'] | 'LIVE' | 'NOT_LIVE';
        readonly patchId: string;
      };
    }
  | {
      readonly reason: string;
      readonly failures: number;
      /** GO-LIVE-WAIT-1: the author's request list could not be read. */
      readonly requestsUnread: true;
    };

/**
 * BATCH-250C fix round 2 (review D2): the fixed sentences migration 0219
 * (staff_review_generation_released) records when the worker closes an
 * approved change, as against giving it up after counted refusals.
 */
export const WORKER_CLOSED_REASONS = Object.freeze([
  'Its go-live ended without switching it on, so the staff worker closed it.',
  'Its approval lapsed before it went live, so the staff worker closed it.',
  'Another change went live before it, so the staff worker closed it.',
] as const);

/** How long a closed change is shown once something else has gone live. */
const WORKER_CLOSED_SHOWN_DAYS = 7;

export async function activationGiveUps(
  client: Pick<PoolClient, 'query'>,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
  fence: number,
): Promise<
  readonly {
    reason: string;
    failures: number;
    attempt: string;
    change: string | null;
    closed?: true;
  }[]
> {
  const { rows } = await client.query<{
    reason: string;
    failures: number;
    attempt: string;
    change: string | null;
    closed: boolean;
  }>(
    `SELECT given.reason, given.failures,
            given.activation_attempt_id::text AS attempt,
            -- BATCH-250C (review S5, round 2 D2): closed by the worker
            -- settling it, not after counted refusals; read from the row's
            -- own fixed sentence, never from comparing times.
            given.reason = ANY($4::text[]) AS closed,
            coalesce(nullif(btrim(patch.display_label), ''),
                     CASE WHEN approval.customization_upgrade_id IS NOT NULL
                          THEN 'an upgrade' END) AS change
       FROM platform.staff_activation_give_ups AS given
       JOIN platform.release_approvals AS approval
         ON approval.tenant_id = given.tenant_id
        AND approval.environment_id = given.environment_id
        AND approval.activation_attempt_id = given.activation_attempt_id
       LEFT JOIN platform.release_activation_preparations AS prep
         ON prep.tenant_id = approval.tenant_id
        AND prep.environment_id = approval.environment_id
        AND prep.preparation_id = approval.preparation_id
       LEFT JOIN platform.customization_patches AS patch
         ON patch.tenant_id = prep.tenant_id
        AND patch.environment_id = prep.environment_id
        AND patch.patch_id = prep.staff_review_patch_id
      WHERE given.tenant_id = $1 AND given.environment_id = $2
        -- Round 2, D2: a change closed because another went live first is
        -- by definition behind the live fence, so a closed one is shown for
        -- some days whatever has gone live since.
        AND (approval.expected_fence = $3
          OR (given.reason = ANY($4::text[])
            AND given.recorded_at > clock_timestamp() - make_interval(days => $5)))
      ORDER BY given.recorded_at DESC, given.activation_attempt_id
      LIMIT 4`,
    [
      context.tenantId,
      context.environmentId,
      fence,
      [...WORKER_CLOSED_REASONS],
      WORKER_CLOSED_SHOWN_DAYS,
    ],
  );
  return rows.map(({ reason, failures, attempt, change, closed }) => ({
    reason,
    failures,
    attempt,
    change,
    ...(closed && { closed: true as const }),
  }));
}

/**
 * SOLE-OWNER-APPROVAL-1 (ruling 5, owner question 3): the most recent changes
 * approved by their own author as the sole owner, shown on every drafting
 * screen to everybody who may open it (the approval row's immutable record).
 */
export async function ownApprovedChanges(
  client: Pick<PoolClient, 'query'>,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
): Promise<
  readonly {
    reason: string;
    failures: number;
    ownApproval: { label: string; version?: true };
  }[]
> {
  const { rows } = await client.query<{
    payload: Buffer | null;
    approved: string;
  }>(
    `SELECT patch.payload,
            to_char(approval.decided_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI "UTC"') AS approved
       FROM platform.release_approvals AS approval
       JOIN platform.release_activation_preparations AS prep USING (tenant_id, environment_id, preparation_id)
       LEFT JOIN platform.customization_patches AS patch
         ON patch.tenant_id = prep.tenant_id AND patch.environment_id = prep.environment_id
        AND patch.patch_id = prep.staff_review_patch_id
      WHERE approval.tenant_id = $1 AND approval.environment_id = $2
        AND approval.staff_own_approval IS NOT NULL
        AND (patch.patch_id IS NOT NULL OR approval.customization_upgrade_id IS NOT NULL)
      ORDER BY approval.decided_at DESC, approval.approval_id
      LIMIT 5`,
    [context.tenantId, context.environmentId],
  );
  return rows.map(({ payload, approved }) => ({
    reason: payload
      ? `approved by its own author, the sole owner, on ${approved}; nobody else checked it`
      : `approved on ${approved} by the only person who could approve it then; nobody else checked it with the company's own changes`,
    failures: 0,
    // OWNER-JOURNEYS-5 (ruling 4): the same words as the request line.
    ownApproval: {
      label: payload
        ? customizeChangeTitleFromPayload(payload)
        : 'New version of the application',
      ...(!payload && { version: true as const }),
    },
  }));
}

/**
 * OWNER-ACTIVATION-3: approved changes the staff worker keeps retrying for a
 * reason that does not clear by itself (a refused login, an unreachable
 * database, a committed switch not yet confirmed), with the plain reason, until
 * the change verifies or is given up. A committed switch is shown whatever the
 * fence; any other only while its approval still names the live fence.
 */
export async function activationWaits(
  client: Pick<PoolClient, 'query'>,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
  fence: number,
): Promise<
  readonly { reason: string; failures: number; waiting: { swapped: boolean } }[]
> {
  const { rows } = await client.query<{
    reason: string;
    passes: number;
    swapped: boolean;
  }>(
    `SELECT wait.reason, wait.passes, wait.swapped
       FROM platform.staff_activation_waits AS wait
       JOIN platform.release_approvals AS approval
         ON approval.tenant_id = wait.tenant_id
        AND approval.environment_id = wait.environment_id
        AND approval.activation_attempt_id = wait.activation_attempt_id
      WHERE wait.tenant_id = $1 AND wait.environment_id = $2
        AND (wait.swapped OR approval.expected_fence = $3)
        AND NOT EXISTS (
          SELECT FROM platform.staff_activation_give_ups AS given
           WHERE given.tenant_id = wait.tenant_id
             AND given.environment_id = wait.environment_id
             AND given.activation_attempt_id = wait.activation_attempt_id)
        AND NOT EXISTS (
          SELECT FROM platform.release_activation_verification_receipts AS receipt
           WHERE receipt.activation_attempt_id = wait.activation_attempt_id
             AND receipt.status = 'SWAPPED_VERIFIED')
      ORDER BY wait.last_waiting_at DESC, wait.activation_attempt_id
      LIMIT 4`,
    [context.tenantId, context.environmentId, fence],
  );
  return rows.map(({ reason, passes, swapped }) => ({
    reason,
    failures: passes,
    waiting: { swapped },
  }));
}

/**
 * OWNER-SEAT-3 (review fix 3): a drafted platform upgrade of the live release
 * the staff worker could not put up for a decision, with the plain sentence
 * it recorded, until it is staged or the live release changes.
 */
export async function upgradeStagingRefusals(
  client: Pick<PoolClient, 'query'>,
  context: ReturnType<typeof trustedContextForRequestRuntimeView>,
  liveReleaseId: string,
): Promise<readonly { reason: string; failures: number; staging: true }[]> {
  const { rows } = await client.query<{ reason: string }>(
    `SELECT refusal.diagnostic->>'message' AS reason
       FROM platform.customization_upgrade_refusals AS refusal
      WHERE refusal.tenant_id = $1 AND refusal.environment_id = $2
        AND refusal.source_release_id = $3 AND NOT refusal.resolved
        AND refusal.diagnostic->>'staging' = 'true'
      ORDER BY refusal.recorded_at DESC
      LIMIT 2`,
    [context.tenantId, context.environmentId, liveReleaseId],
  );
  return rows.map(({ reason }) => ({ reason, failures: 0, staging: true }));
}

/** OWNER-ACTIVATION-3: the owner's go-live setting, as the screen shows it. */
export type StaffActivationSettings = {
  readonly upgrades: 'automatic' | 'hold';
  readonly version: number;
  /** Whether the signed-in person is a staff owner and may change it. */
  readonly owner: boolean;
  readonly housekeeping: {
    readonly open: readonly OpenHousekeeping[];
    readonly waiting: Awaited<ReturnType<typeof waitingReversals>>;
  };
};

/**
 * OWNER-ACTIVATION-3: read, and for a staff owner change, whether a staff-
 * approved upgrade goes live automatically. The setting is stored with the
 * company's tenant and environment by `staff_activation_settings_set`, which
 * itself refuses anyone but a staff owner; the staff worker reads it.
 */
export function staffActivationSettings(pool: Pool) {
  return async (
    view: RequestRuntimeView,
    change?: 'automatic' | 'hold',
  ): Promise<StaffActivationSettings | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    return withTrustedRequestTransaction(pool, context, async (client) => {
      if (change)
        await client.query(
          'SELECT platform.staff_activation_settings_set($1)',
          [change],
        );
      const { rows } = await client.query<{
        upgrades: 'automatic' | 'hold';
        version: string;
        owner: boolean;
      }>(
        `SELECT setting.upgrades, setting.version,
                platform.staff_activation_settings_owner() AS owner
           FROM platform.staff_activation_settings_effective() AS setting`,
      );
      const row = rows[0]!;
      return {
        upgrades: row.upgrades,
        version: Number(row.version),
        owner: row.owner,
        // SIGNIN-CARE-1: what runs here without a press, and what waits.
        housekeeping: {
          open: await openHousekeeping(client),
          waiting: await waitingReversals(client),
        },
      };
    });
  };
}

export type PairedTarget = {
  readonly recordSurfaceId: string;
  readonly builderSurfaceId: string;
  readonly queryId: string;
  readonly entityId: string;
};

// The builder and record surfaces are an active pair over one get query of
// the target record type in one module, and the type is one you can customize.
export function pairedBuilderEntity(
  definition: VersionedNormalizedApplicationPackage,
  target: PairedTarget,
) {
  const paired = definition.surfaces.filter(
    (surface) =>
      surface.lifecycle === 'active' &&
      surface.dataSource.targetId === target.queryId,
  );
  const builder = paired.find(
    (surface) => surface.surfaceId === target.builderSurfaceId,
  );
  const record = paired.find(
    (surface) => surface.surfaceId === target.recordSurfaceId,
  );
  // Module references are on the normalized surfaces, not on the contextual
  // entries in the compiled manifest. Check them here before any preview.
  if (
    builder?.archetype !== 'builder' ||
    record?.surfaceRole !== 'record' ||
    !builder.module ||
    builder.module.targetId !== record.module?.targetId ||
    !definition.queries.some(
      (query) =>
        query.queryId === target.queryId &&
        query.queryType === 'get' &&
        query.sourceEntity.targetId === target.entityId,
    )
  )
    return null;
  const entity = customizableRecordTypes(
    definition as unknown as Parameters<typeof customizableRecordTypes>[0],
  ).find((candidate) => candidate.entityId === target.entityId);
  return entity ?? null;
}

/**
 * STAFF-APPROVAL-MERGE-1 (review M2): the drafting screens' Withdraw button.
 * The session-bound SQL function withdraws only the signed-in author's own
 * undecided request.
 */
export function staffReviewWithdraw(
  withdraw: PostgresCustomizationService['withdrawStaffReview'],
) {
  return async (view: RequestRuntimeView, patchId: string) => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return false;
    return withdraw(patchId, context);
  };
}

/**
 * AI-NEW-RECORD-1: what the assistant answers a signed-in author. A proposal
 * is only the choices of the form "New record with lines"; it carries no
 * change, token or draft, so it cannot be saved without the form's Preview.
 */
export type StaffDocumentProposal =
  | Awaited<ReturnType<typeof proposeLinkedDocument>>
  | { status: 'unavailable' }
  // SIGNIN-KEY-1: the company's spending limit allowed no call.
  | { status: 'noLimit' | 'limitReached' };

/** Boxes of "Add to a record type" that wait for a name of their own. */
const STOCK_BOXES = ['finishedGoods', 'goodsBack', 'direct'] as const;
/** DROP-SHIP-1: the name a deployment opens each of them by. */
const PART_OF = {
  finishedGoods: 'finishedGoods',
  goodsBack: 'goodsBack',
  direct: 'directDelivery',
} as const;

// Same permission predicate as staff_propose_customization. The switch checks
// eligibility only. On opening the Builder, match the active, verified revision
// in the same snapshot as the record, never a revision supplied by the page.
export function staffFieldPreview(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts?: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit?: StaffReviewSubmit;
    /** Review r2 R4: the sentence shown in place of "Send for review". */
    readonly withheld?: StaffReviewWithheld;
    /**
     * STAFF-APPROVAL-MERGE-1 (ruling 4): the author's own review requests,
     * shown on every drafting screen (field, refund and role share it).
     */
    readonly requests?: PostgresCustomizationService['staffReviewRequestLines'];
    /** CUSTOMIZE-OPEN-1: told once this author's plain opening is worked out. */
    readonly ready?: (
      actor: ReturnType<typeof trustedContextForRequestRuntimeView>,
      releaseId: string,
    ) => void;
    /** SIGNIN-KINDS-1: what was opened for this customer; absent: nothing. */
    readonly openedKinds?: PostgresCustomizationService['staffOpenedKinds'];
    /** STARTER-INSTALL-1: ready-made apps, as data (composition root). */
    readonly starters?: readonly StarterDefinition[];
  },
  /**
   * AI-NEW-RECORD-1: the drafting model, when the deployment has one. It reads
   * the person's sentence and the names of the record types they may link to;
   * never a record.
   */
  assistant?: (
    actor: ReturnType<typeof trustedContextForRequestRuntimeView>,
  ) => Promise<DraftingModel>,
) {
  return async (
    view: RequestRuntimeView,
    requested?: {
      readonly recordSurfaceId: string;
      readonly builderSurfaceId: string;
      readonly queryId: string;
      readonly entityId: string;
      readonly label?: string;
      /**
       * STARTER-INSTALL-1: a starter's step and the names a person gave it.
       * Every other choice is the starter's own, made below from its data.
       */
      readonly starter?: { readonly step: string } & StarterNames;
      readonly previewBase?: string;
      /** SIGNIN-KEY-1: the assistant filled in the form this came from. */
      readonly assisted?: true;
      readonly fieldType?: StaffLineValueType;
      readonly chain?: { readonly target: string; readonly nextLabel: string };
      readonly charge?: StaffChargeChoice;
      /** UNIT-STOCK-2: two new record types, their booking and its stock. */
      readonly booking?: StockedBookingChoice;
      readonly payable?: StaffPayableChoice;
      /** BUILDER-EXISTING-1: boxes added to a type that exists already. */
      readonly additions?: StaffRecordAdditions;
      readonly receipt?: {
        readonly target: string;
        readonly prefix: string;
        readonly applicationLabel: string;
        /** OWNER-PURCHASE-2: a credit note against this account. */
        readonly creditRole?: string;
        readonly goesTo?: 'bank';
      };
      readonly document?: {
        readonly columns?: readonly StaffLineColumn[];
        readonly headerReference?: StaffLineReference;
        readonly reference?: StaffLineReference;
        readonly stock?: true | 'withCost' | StaffStockPlan;
        readonly progressLabel?: string;
        readonly progressRateLabel?: string;
        readonly progressBaseUnit?: true;
        readonly stockLimitLabel?: string;
        readonly enteredUnits?: true;
        readonly openApproval?: true;
        readonly partReturns?: true;
        readonly recordCost?: true;
        readonly timeEntries?: true;
        readonly invoice?: {
          readonly label: string;
          readonly amountLabel: string;
          readonly prefix: string;
          readonly receipt?: StaffInvoiceReceipt;
        };
        readonly linesLabel: string;
        readonly valueLabel: string;
      };
    },
  ) => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    const source = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        if (!requested) {
          const result = await client.query(
            'SELECT 1 WHERE EXISTS (SELECT FROM platform.customization_permission_roles())',
          );
          return result.rowCount === 1 ? { status: 'eligible' as const } : null;
        }
        const definition = await staffPageDefinition(client, context, view);
        if (!definition) return null;
        // BATCH-248A: HARDEN-1's named give-ups, the waits and staging
        // refusals, STAFF-APPROVAL-MERGE-1's request lines and (BATCH-248B)
        // SOLE-OWNER-APPROVAL-1's own-approved changes share a list.
        const givenUp: StaffBannerNotice[] = [
          ...(await activationGiveUps(client, context, view.pointer.fence)),
          ...(await activationWaits(client, context, view.pointer.fence)),
          ...(await upgradeStagingRefusals(
            client,
            context,
            view.release.releaseId,
          )),
          ...(await ownApprovedChanges(client, context)),
        ];
        return {
          givenUp,
          definition,
          policyEpoch: snapshot.policyVersion,
          // Read for a plain open and for a starter's own request only.
          starterChanges:
            drafts?.submit &&
            drafts.starters?.length &&
            (requested.label === undefined || requested.starter)
              ? await starterChanges(client, context)
              : undefined,
          saved:
            drafts && requested.label === undefined
              ? await savedStaffChanges(
                  client,
                  snapshot,
                  context,
                  view.release.releaseId,
                )
              : [],
        };
      },
    );
    if (!source || source.status === 'eligible') return source;
    const lines =
      requested && drafts?.requests && drafts.submit
        ? await drafts.requests(context)
        : [];
    const requestLines = lines ?? [];
    if (requestLines.length)
      source.givenUp.push(
        ...requestLines.map((line) => ({
          reason: line.sentence,
          failures: 0,
          request: {
            label: line.label,
            status: line.status,
            patchId: line.patchId,
          },
        })),
      );
    // GO-LIVE-WAIT-1: a failed read is said, never shown as an empty list.
    if (lines === null)
      source.givenUp.push({
        reason: 'Your review requests could not be read just now.',
        failures: 0,
        requestsUnread: true,
      });
    if (requested) {
      const definition = parseNormalizedApplicationPackageJson(
        source.definition,
      );
      const entity = pairedBuilderEntity(definition, requested);
      if (!entity) return null;
      const entityLabel = entity.label;
      const authored = releaseAuthored(definition);
      const offered = drafts?.starters?.find(
        (one) =>
          `${definition.package.namespace}:entity.${one.on}` ===
          entity.entityId,
      );
      const starter =
        offered && source.starterChanges
          ? await staffStarter(
              pool,
              context,
              definition,
              offered,
              source.starterChanges,
              requestLines,
            )
          : undefined;
      // Checked again on every preview, save and send. The step's choices
      // then meet the same checks as a person's own below.
      const { starter: step, ...plain } = requested;
      const made = step && starter?.request(step);
      const starterRefusal =
        step && (!made || 'refusal' in made)
          ? (made?.refusal ?? 'This starter app is not offered here.')
          : undefined;
      const target: typeof plain =
        made && !('refusal' in made) ? { ...plain, ...made } : plain;
      // Complete the joined SQL read before invoking the query gateway.
      // It joins this same page snapshot separately for each live grant.
      // A new type is environment-wide; a company-only grant is insufficient.
      const referenceChoices: StaffLineReference[] = [];
      for (const choice of staffLineReferenceTargets(authored)) {
        let eligible = true;
        for (const id of choice.queries) {
          if (
            (await queries.previewEligibility(view, id, null)) !== 'eligible'
          ) {
            eligible = false;
            break;
          }
        }
        if (eligible)
          referenceChoices.push({ target: choice.target, label: choice.label });
      }
      const receiptChoices = staffSettlementTargets(
        definition,
        referenceChoices,
      ).map(
        ({
          target,
          label,
          partyLabel,
          direction,
          stock,
          recognized,
          goods,
          lineCredit,
        }) => ({
          target,
          label,
          customerLabel: partyLabel,
          direction,
          stock,
          ...(recognized && { recognized: true as const }),
          ...(goods && { goods: true as const }),
          ...(lineCredit?.chosen && { choosesAccount: true as const }),
          // BATCH-276: money parts of their own, until a ruling names them.
          ...(lineCredit &&
            (direction === 'payable' || lineCredit.chosen) && {
              lineCreditClosed: `Line by line, ${label} cannot be credited here. ${STAFF_PRICE_PART_CLOSED}`,
            }),
          ...(lineCredit?.taxed && { taxed: true as const }),
        }),
      );
      const chargeChoices: {
        comparisons?: { target: string; label: string; account: string }[];
        suppliers?: string[];
        product?: string;
        target: string;
        label: string;
        orderLabel: string;
      }[] = [];
      for (const pick of staffChargeTargets(definition, referenceChoices)) {
        let visible = true;
        for (const id of pick.queries) {
          if (
            (await queries.previewEligibility(view, id, null)) !== 'eligible'
          ) {
            visible = false;
            break;
          }
        }
        if (visible)
          chargeChoices.push({
            ...(pick.product && { product: pick.product }),
            ...(pick.suppliers.length && { suppliers: pick.suppliers }),
            ...(pick.comparisons.length && { comparisons: pick.comparisons }),
            target: pick.target,
            label: pick.label,
            orderLabel: pick.orderLabel,
          });
      }
      const chainChoices: {
        target: string;
        label: string;
        sourceLabel: string;
      }[] = [];
      // Header access alone does not authorize the two sets of lines.
      for (const pick of staffProgressTargets(authored, referenceChoices)) {
        let visible = true;
        for (const query of pick.queries) {
          if (
            (await queries.previewEligibility(view, query, null)) !== 'eligible'
          ) {
            visible = false;
            break;
          }
        }
        if (visible)
          chainChoices.push({
            target: pick.target,
            label: pick.label,
            sourceLabel: pick.sourceLabel,
          });
      }
      // Its records link to an item and to two places the author may read.
      const bookingOffered = ['item', 'location'].every((family) =>
        referenceChoices.some((c) => c.target.endsWith(`:entity.${family}`)),
      );
      // BUILDER-EXISTING-1: what the record types the owner built do not have
      // yet: all this author can open on a plain open, the chosen one after.
      // An invoice goes to a customer type this author can read, or to none.
      let additionOffers = distinctStaffReferences(referenceChoices)
        .filter(
          (c) =>
            target.label === undefined || c.target === target.additions?.target,
        )
        .flatMap((c) => {
          const offer = readableAdditionOffers(
            recordAdditionOffers(authored, c.target),
            referenceChoices,
          );
          return offer ? [offer] : [];
        });
      // BATCH-267: a part that nobody opened here is not offered, in words.
      if (
        additionOffers.some((o) =>
          STOCK_BOXES.some((box) => o[box]?.state === 'offered'),
        )
      ) {
        const opened = await drafts?.openedKinds?.(context);
        const closed = {
          state: 'unavailable' as const,
          why: STAFF_PART_CLOSED,
          choices: [],
        };
        additionOffers = additionOffers.map((offer) => ({
          ...offer,
          ...Object.fromEntries(
            STOCK_BOXES.filter(
              (box) =>
                offer[box]?.state === 'offered' && !opened?.has(PART_OF[box]),
            ).map((box) => [box, closed]),
          ),
        }));
      }
      const addable = ({ target: type, boxes }: StaffRecordAdditions) => {
        const offer = additionOffers.find((o) => o.entityId === type);
        return (
          !!offer &&
          (boxes.invoice === undefined ||
            offer.invoice.choices.some(
              (c) =>
                c.amount === boxes.invoice?.amount &&
                c.customer === boxes.invoice.customer,
            )) &&
          (boxes.orderedOn === undefined ||
            !!offer.orderedOn?.choices.some(
              (c) => c.recordType === boxes.orderedOn?.recordType,
            )) &&
          (boxes.direct === undefined ||
            !!offer.direct?.choices.some(
              (c) => c.address === boxes.direct?.address,
            )) &&
          STOCK_BOXES.every(
            (box) =>
              boxes[box] === undefined || offer[box]?.state === 'offered',
          )
        );
      };
      const choices = {
        ...(bookingOffered && { bookingOffered: true as const }),
        ...(additionOffers.length && { additionOffers }),
        ...(source.givenUp.length && { activationGiveUps: source.givenUp }),
        referenceChoices,
        ...(chargeChoices.length && { chargeChoices }),
        ...(chainChoices.length && { chainChoices }),
        ...(referenceChoices.length && { payableChoices: referenceChoices }),
        ...(receiptChoices.length && { receiptChoices }),
        ...(starter && { starter: starter.view }),
      };
      if (starterRefusal !== undefined)
        return {
          status: 'invalid' as const,
          entityLabel,
          ...choices,
          starterRefusal,
        };
      if (target.label === undefined) {
        drafts?.ready?.(context, view.release.releaseId);
        const ready = {
          status: 'ready' as const,
          entityLabel,
          ...choices,
          // Called after the page's reads are finished: no database work, and
          // no snapshot held while the model answers. The page then runs the
          // ordinary preview on the answer, with this person's live reads.
          ...(assistant && {
            async propose(request: string): Promise<StaffDocumentProposal> {
              try {
                return await proposeLinkedDocument(
                  await assistant(context),
                  request,
                  {
                    definition: definition as unknown as Readonly<
                      Record<string, unknown>
                    >,
                    parent: { target: entity.entityId, label: entityLabel },
                    readable: referenceChoices,
                  },
                );
              } catch (error) {
                if (
                  error instanceof AssistantSpendingStop &&
                  error.reason !== 'chatClosed'
                )
                  return { status: error.reason };
                // The provider's own error may quote its request: not shown.
                process.stderr.write('STAFF_ASSISTANT_UNAVAILABLE\n');
                return { status: 'unavailable' };
              }
            },
          }),
        };
        if (
          !source.saved.length ||
          (await queries.previewEligibility(view, target.queryId, null)) !==
            'eligible'
        )
          return ready;
        const suppliers = distinctStaffReferences(referenceChoices);
        for (const patch of source.saved) {
          const savedPayable = savedSupplierSettlement(authored, patch);
          if (
            savedPayable &&
            suppliers.some((c) => c.target === savedPayable.target)
          )
            return { ...ready, savedPayable };
          // BUILDER-EXISTING-1: an unsent proposal (the drafter's included)
          // fills the form. Only its choices cross; nothing is offered to
          // save or send before this author previews it.
          const savedAdditions = additionOffers.length
            ? savedRecordAdditions(authored, patch)
            : undefined;
          if (savedAdditions && addable(savedAdditions))
            return { ...ready, savedAdditions };
        }
        return ready;
      }
      const fieldType =
        target.fieldType === undefined ? 'text' : target.fieldType;
      const reference = target.document?.reference;
      const headerReference = target.document?.headerReference;
      // The generated line picker needs its own live list and get grants.
      // Seeing one location in the contextual builder is insufficient.
      const locationReadable = referenceChoices.some(
        (choice) => choice.target === entity.entityId,
      );
      // A header read never grants access to the individual source lines.
      const origin =
        locationReadable &&
        headerReference &&
        reference &&
        referenceChoices.some((c) => c.target === headerReference.target) &&
        (receiptLineSource(authored, headerReference.target) ??
          receiptLineSource(authored, headerReference.target, true));
      let originReadable = !!origin;
      if (origin)
        for (const id of origin.queries) {
          if (
            (await queries.previewEligibility(view, id, null)) !== 'eligible'
          ) {
            originReadable = false;
            break;
          }
        }
      if (target.document?.stock === 'receiveAgainstLines' && !originReadable)
        return { status: 'invalid' as const, entityLabel, ...choices };
      if (target.document?.stock === 'receiveAgainstSupply' && !originReadable)
        return { status: 'invalid' as const, entityLabel, ...choices };
      if (
        target.document?.stock === 'receiveAgainstSupplyWithCost' &&
        !originReadable
      )
        return { status: 'invalid' as const, entityLabel, ...choices };
      if (
        ['receive', 'receiveWithCost'].includes(
          String(target.document?.stock),
        ) &&
        !locationReadable
      )
        return { status: 'invalid' as const, entityLabel, ...choices };
      if (
        !isStaffLineValueType(fieldType) ||
        (target.additions !== undefined &&
          (!target.additions ||
            !addable(target.additions) ||
            target.charge !== undefined ||
            target.booking !== undefined ||
            target.chain !== undefined ||
            target.document !== undefined ||
            target.receipt !== undefined ||
            target.payable !== undefined ||
            fieldType !== 'text' ||
            target.label !== additionOffers[0]?.label)) ||
        (target.charge !== undefined &&
          (!target.charge ||
            target.chain !== undefined ||
            target.document !== undefined ||
            target.receipt !== undefined ||
            target.payable !== undefined ||
            fieldType !== 'text' ||
            !chargeChoices.some(
              (c) =>
                c.target === target.charge?.target &&
                (target.charge.comparison === undefined ||
                  (!!target.charge.prefix &&
                    c.comparisons?.some(
                      (o) =>
                        o.account === target.charge?.account &&
                        !!target.charge.comparison &&
                        o.target === comparisonKey(target.charge.comparison),
                    ))) &&
                (target.charge.prefix === undefined ||
                  (!!target.charge.product &&
                    c.suppliers?.includes(target.charge.account))) &&
                (target.charge.product === undefined ||
                  c.product === target.charge.product),
            ) ||
            !distinctStaffReferences(referenceChoices).some(
              (c) => c.target === target.charge?.account,
            ))) ||
        (target.booking !== undefined &&
          (!target.booking ||
            !bookingOffered ||
            target.charge !== undefined ||
            target.chain !== undefined ||
            target.payable !== undefined ||
            target.receipt !== undefined ||
            target.document !== undefined ||
            fieldType !== 'text')) ||
        (target.chain !== undefined &&
          (!target.chain ||
            target.payable !== undefined ||
            target.receipt !== undefined ||
            target.document !== undefined ||
            fieldType !== 'text' ||
            !chainChoices.some((c) => c.target === target.chain?.target))) ||
        (target.payable !== undefined &&
          (!target.payable ||
            target.receipt !== undefined ||
            target.document !== undefined ||
            fieldType !== 'text' ||
            !referenceChoices.some(
              (c) => c.target === target.payable?.target,
            ))) ||
        (target.receipt !== undefined &&
          (!target.receipt ||
            target.document !== undefined ||
            fieldType !== 'text' ||
            !receiptChoices.some(
              (c) =>
                c.target === target.receipt?.target &&
                (target.receipt?.creditRole !== CREDIT_INVOICE_LINES ||
                  !c.lineCreditClosed),
            ))) ||
        (!target.document && !isStaffFieldType(fieldType)) ||
        (headerReference !== undefined &&
          !referenceChoices.some(
            (choice) => choice.target === headerReference.target,
          )) ||
        (reference !== undefined &&
          !referenceChoices.some(
            (choice) => choice.target === reference.target,
          ))
      )
        return { status: 'invalid' as const, entityLabel, ...choices };
      const parsed = parseCustomizationPatch(
        target.additions
          ? draftRecordAdditions(
              authored,
              target.additions.target,
              target.additions.boxes,
            )
          : target.charge
            ? target.charge.prefix !== undefined
              ? draftReceiptPayable(authored, target.label.trim(), {
                  ...target.charge,
                  prefix: target.charge.prefix,
                  product: target.charge.product ?? '',
                })
              : draftChargeRecord(authored, target.label.trim(), target.charge)
            : target.booking
              ? draftStockedBooking(
                  authored,
                  target.label.trim(),
                  target.booking,
                )
              : target.chain
                ? draftProgressChain(
                    authored,
                    target.label.trim(),
                    target.chain,
                  )
                : target.payable
                  ? draftSupplierSettlement(
                      authored,
                      target.label.trim(),
                      target.payable,
                    )
                  : target.receipt
                    ? draftSettlement(
                        authored,
                        target.label.trim(),
                        target.receipt,
                      )
                    : target.document
                      ? draftLinkedDocument(
                          authored,
                          entity.entityId,
                          target.label.trim(),
                          fieldType,
                          {
                            ...(target.document.columns && {
                              columns: target.document.columns,
                            }),
                            ...(headerReference && { headerReference }),
                            ...(reference && { reference }),
                            ...(target.document.invoice !== undefined && {
                              invoice: target.document.invoice,
                            }),
                            ...(target.document.stockLimitLabel !==
                              undefined && {
                              stockLimitLabel: target.document.stockLimitLabel,
                            }),
                            ...(target.document.progressBaseUnit !==
                              undefined && {
                              progressBaseUnit:
                                target.document.progressBaseUnit,
                            }),
                            ...(target.document.enteredUnits !== undefined && {
                              enteredUnits: target.document.enteredUnits,
                            }),
                            ...(target.document.openApproval !== undefined && {
                              openApproval: target.document.openApproval,
                            }),
                            ...(target.document.partReturns !== undefined && {
                              partReturns: target.document.partReturns,
                            }),
                            ...(target.document.recordCost !== undefined && {
                              recordCost: target.document.recordCost,
                            }),
                            ...(target.document.timeEntries !== undefined && {
                              timeEntries: target.document.timeEntries,
                            }),
                            ...(target.document.progressRateLabel !==
                              undefined && {
                              progressRateLabel:
                                target.document.progressRateLabel,
                            }),
                            ...(target.document.progressLabel !== undefined && {
                              progressLabel: target.document.progressLabel,
                            }),
                            ...(target.document.stock !== undefined && {
                              stock: target.document.stock,
                            }),
                            linesLabel: target.document.linesLabel.trim(),
                            valueLabel: target.document.valueLabel.trim(),
                          },
                        )
                      : {
                          kind: 'addField',
                          entity: entity.entityId,
                          field: {
                            type: fieldType,
                            label: target.label.trim(),
                          },
                          screens: 'record',
                        },
      );
      if (parsed.status !== 'parsed')
        return { status: 'invalid' as const, entityLabel, ...choices };
      const applied = applyCustomizationPatches(
        authored,
        [parsed.patch],
        undefined,
        true,
      );
      if (applied.status !== 'applied')
        return { status: 'invalid' as const, entityLabel, ...choices };
      const stockAvailable =
        reference &&
        (target.document?.stock ||
          linkedDocumentStock(applied.authored, parsed.patch));
      const canValue = stockAvailable && hasStockCostInputs(authored);
      // Planning changes two existing lists. Check each complete change
      // against the release, including the lifecycle, flow limit and labels.
      const plans =
        stockAvailable && target.document
          ? STAFF_STOCK_PLANS.filter((plan) => {
              if (plan === 'receive' && !locationReadable) return false;
              if (plan === 'receiveWithCost' && !(locationReadable && canValue))
                return false;
              if (plan === 'receiveAgainstLines' && !originReadable)
                return false;
              if (plan === 'receiveAgainstSupply' && !originReadable)
                return false;
              if (
                plan === 'receiveAgainstSupplyWithCost' &&
                (!originReadable || !canValue)
              )
                return false;
              if (
                plan === 'demandAndTakeWithCost' &&
                !(canValue && takesAtCost(authored))
              )
                return false;
              if (target.document?.stock === plan) return true;
              const candidate = parseCustomizationPatch(
                draftLinkedDocument(
                  authored,
                  entity.entityId,
                  target.label!.trim(),
                  fieldType,
                  { ...target.document!, stock: plan },
                ),
              );
              return (
                candidate.status === 'parsed' &&
                applyCustomizationPatches(
                  authored,
                  [candidate.patch],
                  undefined,
                  true,
                ).status === 'applied'
              );
            })
          : [];
      const preview = {
        status: 'preview' as const,
        ...(headerReference && { headerReferenceAvailable: true as const }),
        ...(target.document?.invoice && { invoiceAvailable: true as const }),
        ...(target.document?.stockLimitLabel && {
          stockLimitAvailable: true as const,
        }),
        ...(target.document?.progressBaseUnit && {
          progressBaseUnitAvailable: true as const,
        }),
        ...(target.document?.enteredUnits && {
          enteredUnitsAvailable: true as const,
        }),
        ...(target.document?.openApproval && {
          openApprovalAvailable: true as const,
        }),
        ...(target.document?.partReturns && {
          partReturnsAvailable: true as const,
        }),
        ...(target.document?.timeEntries && {
          timeEntriesAvailable: true as const,
        }),
        ...(target.document?.stock === 'demandAndTakeWithCost' && {
          recordCostAvailable: true as const,
        }),
        ...(target.document?.progressRateLabel && {
          progressRateAvailable: true as const,
        }),
        ...(target.document?.progressLabel && {
          progressAvailable: true as const,
        }),
        ...(plans.length > 0 && { plans }),
        ...(stockAvailable && {
          stockAvailable: true as const,
          ...(canValue && {
            // COST-HOME-1: nothing brings goods in at a cost yet.
            ...(!takesAtCost(authored) && { costSourceMissing: true as const }),
            stockCostAvailable: true as const,
          }),
        }),
        ...choices,
        ...(target.charge && {
          chargeAvailable: true as const,
          charge: target.charge,
        }),
        ...(target.booking && {
          bookingAvailable: true as const,
          booking: target.booking,
        }),
        ...(target.chain && {
          chainAvailable: true as const,
          chain: target.chain,
        }),
        ...(target.payable && {
          payableAvailable: true as const,
          payable: target.payable,
        }),
        ...(target.receipt && {
          receiptAvailable: true as const,
          receipt: target.receipt,
        }),
        ...(target.document && { document: target.document }),
        ...(target.additions && {
          additionsAvailable: true as const,
          additions: target.additions,
        }),
        fieldType,
        entityLabel,
        label: target.label.trim(),
      };
      if (!drafts || !target.previewBase) return preview;

      // A separate form submits the reviewed label and type. Authenticate the exact
      // server-built change and the record/read generation across replicas.
      // The token grants no permission. Every POST repeats the authorized read
      // and the proposal service checks the live staff session and grant.
      const generation = {
        ...((headerReference ||
          reference ||
          target.receipt ||
          target.charge ||
          target.booking ||
          target.chain ||
          target.payable) && {
          policyEpoch: source.policyEpoch,
        }),
        ...(target.additions && { policyEpoch: source.policyEpoch }),
        pointerId: view.pointer.pointerId,
        releaseId: view.release.releaseId,
        fence: view.pointer.fence,
      };
      const digest = createHmac('sha256', drafts.key)
        .update('northstar.staff-field-preview/v1\0')
        .update(
          JSON.stringify([
            context.tenantId,
            context.environmentId,
            context.principalId,
            generation,
            target.previewBase,
            parsed.patch,
          ]),
        )
        .digest();
      // Saving and submitting are two different decisions. Only an actual
      // saved patch gets a submission token. A caller cannot change its ID,
      // the reviewed field, principal, release, or record on the second POST.
      const submit = drafts.submit;
      const signature = (patchId: string) =>
        createHmac('sha256', drafts.key)
          .update('northstar.staff-field-review/v1\0')
          .update(digest)
          .update(patchId)
          .digest();
      return {
        ...preview,
        draft: {
          token: digest.toString('hex'),
          async save(supplied: string) {
            if (!/^[a-f0-9]{64}$/u.test(supplied)) return 'refused' as const;
            if (!timingSafeEqual(Buffer.from(supplied, 'hex'), digest))
              return 'stale' as const;
            let outcome: Awaited<ReturnType<typeof drafts.write>>;
            try {
              outcome = await drafts.write(parsed.patch, context, {
                ...generation,
                ...(target.assisted && { assistantHelped: true as const }),
              });
            } catch (error) {
              // BATCH-250: a save pressed while a change is going live is
              // refused under the release lock. Nothing was saved, and it is
              // no permission matter: the page shows the service's sentence.
              // GO-LIVE-WAIT-1: so is one that waited 10 s for that lock.
              const waits = submit && staffSaveWaits(error);
              if (waits) return waits;
              throw error;
            }
            if (outcome.status === 'drafted') {
              const status = outcome.reused
                ? ('reused' as const)
                : ('saved' as const);
              if (!submit) return status;
              return staffReviewOffer(
                status,
                outcome.patchId,
                context,
                drafts.withheld,
                () =>
                  outcome.patchId +
                  '.' +
                  signature(outcome.patchId).toString('hex'),
              );
            }
            // FIELD-ID-CHOICE-1 (review F4): the one plain sentence is shown
            // on the page; nothing was saved.
            if (submit && outcome.code === 'CUSTOMIZE_LABEL_KEY_TWO_STEPS')
              return Object.freeze({
                status: 'notSent' as const,
                message: outcome.message,
              });
            return outcome.code === 'CUSTOMIZE_DRAFT_STALE'
              ? ('stale' as const)
              : ('refused' as const);
          },
          ...(submit && {
            async submit(supplied: string) {
              const parts =
                /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(
                  supplied,
                );
              if (!parts) return 'refused' as const;
              const patchId = parts[1]!;
              if (
                !timingSafeEqual(
                  Buffer.from(parts[2]!, 'hex'),
                  signature(patchId),
                )
              )
                return 'stale' as const;
              try {
                // BUILDER-SUPPLIER-CONFIRM-1: only a supplier settlement,
                // and only now that this request's review token verified
                // for this patch, confirms the change it rebuilt; the
                // service proves it is the saved patch byte for byte. A
                // field, charge, chain, receipt or document never does.
                if (target.payable)
                  await submitConfirmed(
                    submit,
                    patchId,
                    context,
                    generation,
                    parsed.patch,
                  );
                // BUILDER-EXISTING-1: additions too, so a proposal the
                // drafter saved can be sent once this author previewed it.
                else if (target.additions)
                  await submitConfirmed(
                    submit,
                    patchId,
                    context,
                    generation,
                    parsed.patch,
                  );
                else await submit(patchId, context, generation);
                return 'submitted' as const;
              } catch (error) {
                if (
                  error instanceof Error &&
                  'code' in error &&
                  error.code === 'CUSTOMIZE_DRAFT_STALE'
                )
                  return 'stale' as const;
                const notSent = staffReviewNotSent(error);
                if (notSent) return notSent;
                throw error;
              }
            },
          }),
        },
      };
    }
    return null;
  };
}

/**
 * BUILDER-REFUND-STAFF-1: the signed-in preview of a customer credit refund.
 * The caller passes the active release's definition, read in the same
 * snapshot as `staffFieldPreview` reads it, and the actor's issued view.
 * A record type counts as readable only when the actor is eligible for
 * every list and get query of its picker now (the same rule as the
 * reference choices above); the refund needs both the credit and its
 * customer to be readable. The helper grants nothing and saves nothing:
 * saving goes through the existing draft and staff review, which replays
 * the refund against the parent (`matchesCustomerCreditRefund`).
 */
export async function staffRefundPreview(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  view: RequestRuntimeView,
  definition: VersionedNormalizedApplicationPackage,
  request?: unknown,
  /** DEPOSIT-HOLD-1: also read which records the money may be held for. */
  holds = false,
  /** BILL-CONTROL-1: and money paid to a supplier, where that is open. */
  supplierMoney = false,
) {
  const authored = releaseAuthored(definition);
  const credits = await readableRefundReferences(queries, view, authored);
  const held =
    holds && credits.length
      ? await readableRefundReferences(
          queries,
          view,
          authored,
          heldReferenceTargets(authored).filter(
            ({ target }) => !credits.some((c) => c.target === target),
          ),
        )
      : [];
  const readable = [...credits, ...held];
  return customerCreditRefundPreview(
    authored,
    readable,
    request,
    supplierMoney,
  );
}

/**
 * BANK-RECONCILIATION-1 (review R2): the record types a staff author may link
 * a receipt to, by the rule the Customize form's choices above use: every
 * reference target of the authored release whose read queries the author is
 * eligible for. The AI drafter's customer receipt selection reads it
 * (DraftingOptions.receiptReadable).
 */
export async function readableLineReferences(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  view: RequestRuntimeView,
  authored: unknown,
) {
  const readable: StaffLineReference[] = [];
  for (const choice of staffLineReferenceTargets(authored)) {
    const verdicts: string[] = [];
    for (const query of choice.queries)
      verdicts.push(await queries.previewEligibility(view, query, null));
    if (verdicts.every((verdict) => verdict === 'eligible'))
      readable.push({ target: choice.target, label: choice.label });
  }
  return readable;
}

export async function readableRefundReferences(
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  view: RequestRuntimeView,
  authored: unknown,
  /** BUILDER-SUPPLIER-CONFIRM-1: other reference targets, by the same rule. */
  targets: readonly {
    readonly target: string;
    readonly label: string;
    readonly queries: readonly string[];
  }[] = refundReferenceTargets(authored),
) {
  const readable: StaffLineReference[] = [];
  for (const choice of targets) {
    let eligible = choice.queries.length > 0;
    for (const id of choice.queries)
      if ((await queries.previewEligibility(view, id, null)) !== 'eligible') {
        eligible = false;
        break;
      }
    if (eligible) readable.push({ target: choice.target, label: choice.label });
  }
  return readable;
}

/**
 * What staff see of a refund preview: the offered credits by label, and the
 * refund's names, the credit it draws on and the cash it pays out. Never
 * the customization change, the definition or record type IDs beyond the
 * credit a form posts back.
 */
export function staffRefundDisplay(
  result: Awaited<ReturnType<typeof staffRefundPreview>>,
  entityLabel: string,
) {
  const choices = result.choices.map((choice) => ({
    credit: choice.credit,
    label: choice.label,
    customerLabel: choice.customerLabel,
    ...(choice.supplier && { supplier: choice.supplier }),
  }));
  // DEPOSIT-HOLD-1: named only when there is one, so a refund-only page is
  // unchanged.
  const held = result.heldTargets.length
    ? {
        heldTargets: result.heldTargets.map(({ target, label }) => ({
          target,
          label,
        })),
      }
    : {};
  if (result.status !== 'preview')
    return { status: result.status, entityLabel, choices, ...held };
  const { refund } = result;
  return {
    status: 'preview' as const,
    entityLabel,
    choices,
    ...held,
    refund: {
      label: refund.label,
      applicationLabel: refund.applicationLabel,
      prefix: refund.prefix,
      credit: refund.credit,
      creditLabel: refund.creditLabel,
      customerLabel: refund.customerLabel,
      debitRoleId: refund.issue.debitRoleId,
      creditRoleId: refund.issue.creditRoleId,
      ...(refund.heldFor === undefined
        ? {}
        : { heldFor: refund.heldFor, heldForLabel: refund.heldForLabel }),
      ...(refund.supplier && { supplier: refund.supplier }),
      ...(refund.standsOn && { standsOn: refund.standsOn }),
    },
  };
}

/**
 * BUILDER-REFUND-ACTIVE-1: the signed-in, read-only refund preview. It takes
 * the actor's issued view, the paired builder and record target the Builder
 * already names, and the refund input. The definition is the active,
 * verified release the view pins, read under the same author predicate as
 * `staffFieldPreview`; the pair must be an active builder and record over
 * one get query of the target type; the credit and its customer must be
 * readable now. It returns display fields only, and saves, submits and
 * applies nothing.
 */
export function staffRefundActivePreview(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    refund?: unknown,
  ) => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    const bytes = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        const { rows } = await client.query<{ desired_state: Buffer }>(
          ACTIVE_STAFF_DEFINITION_SQL,
          [
            context.tenantId,
            context.environmentId,
            view.pointer.pointerId,
            view.pointer.fence,
            view.release.releaseId,
            view.release.contentHash,
          ],
        );
        return rows.length === 1 ? rows[0]!.desired_state : null;
      },
    );
    if (!bytes) return null;
    const definition = parseNormalizedApplicationPackageJson(bytes);
    const entity = target ? pairedBuilderEntity(definition, target) : null;
    if (entity === null) return null;
    return staffRefundDisplay(
      await staffRefundPreview(queries, view, definition, refund),
      entity.label,
    );
  };
}
