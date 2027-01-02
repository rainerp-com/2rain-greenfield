import pg from 'pg';
import { draftHeadStart } from './draft-head-start.js';
import { scopeIdentitiesFor } from '@north-star/postgres-provider/composed-application-runtime';
import { survivePoolClientErrors } from '@north-star/postgres-provider/pool-client-errors';
import {
  PostgresCustomizationService,
  type DraftOutcome,
} from '@north-star/postgres-provider/customization-service';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import { CAPABILITY_EXECUTOR_FACTORIES } from './erp-capabilities.js';
import {
  assertPilotDatabase,
  check,
  type StaffRealm,
} from './staff-protocol.js';
import type { StaffCustomizeSource } from './staff-customize.js';
import type { SetUpStop } from '../../../packages/postgres-provider/src/setup-stop.js';
import { SETUP_CHECK_TOLD } from './staff-setup-check.js';
import type { readStaffRelease } from './staff-publisher.js';

/** The drafting methods the ERP listener composes (STAFF-DRAFTS-1). */
export interface StaffDrafting {
  readonly draftStaffPreview: PostgresCustomizationService['draftStaffPreview'];
  /** The AI drafter's channel under the same signed-in person's session. */
  readonly draftByAi: (
    input: unknown,
    actor: Parameters<PostgresCustomizationService['draft']>[3],
  ) => Promise<DraftOutcome>;
  readonly requestStaffReview: PostgresCustomizationService['requestStaffReview'];
  /** Review r2 R4: the sentence shown in place of "Send for review". */
  readonly staffReviewWithheld: PostgresCustomizationService['staffReviewWithheld'];
  readonly staffReviewRequestStatus: PostgresCustomizationService['staffReviewRequestStatus'];
  readonly staffReviewRequestLines: PostgresCustomizationService['staffReviewRequestLines'];
  readonly withdrawStaffReview: PostgresCustomizationService['withdrawStaffReview'];
  /** ROAD-SIGNED-1: one step back, asked for as a review is. */
  readonly requestStepBack: PostgresCustomizationService['requestStepBack'];
  readonly staffStepBack: PostgresCustomizationService['staffStepBack'];
  /** ROAD-SIGNED-2: a new version of ours, answered as a review is asked for. */
  readonly upgradeQuestions: (
    actor: Parameters<PostgresCustomizationService['staffUpgradeAnswers']>[0],
  ) => ReturnType<PostgresCustomizationService['upgradeQuestions']>;
  readonly staffUpgradeAnswers: PostgresCustomizationService['staffUpgradeAnswers'];
  readonly sendUpgradeAnswers: PostgresCustomizationService['sendUpgradeAnswers'];
  /** SIGNIN-KINDS-1: what was opened for this customer. */
  readonly staffOpenedKinds: PostgresCustomizationService['staffOpenedKinds'];
  /** BOOKED-STAGES-1: the next consent revision of a contract to sign. */
  readonly nextConsentRevision: PostgresCustomizationService['nextConsentRevision'];
  readonly staffRoleHolderLosses: PostgresCustomizationService['staffRoleHolderLosses'];
  /** ROLE-CHOICES-1: who was not given a role's newer version yet. */
  readonly staffRoleWaiting: PostgresCustomizationService['staffRoleWaiting'];
  /** CUSTOMIZE-OPEN-1: an author opened Customize; see `draftHeadStart`. */
  readonly readyToDraft: (
    actor: Parameters<PostgresCustomizationService['readyToDraft']>[0],
    releaseId: string,
  ) => void;
}

/** Ruling 4: one draft compile at a time in the web process, a short queue. */
export const STAFF_DRAFT_QUEUE_LIMIT = 4;

const BUSY = Object.freeze({
  status: 'refused' as const,
  code: 'CUSTOMIZE_DRAFT_BUSY',
  message: 'Several changes are being previewed right now. Try again shortly.',
});

/** One task at a time; at most `limit` waiting; more are refused at once. */
export function oneAtATime(limit: number) {
  let tail: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  return async <T>(task: () => Promise<T>, busy: () => T): Promise<T> => {
    if (waiting >= limit) return busy();
    waiting++;
    const previous = tail;
    let release!: () => void;
    tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      await previous.catch(() => undefined);
      waiting--;
      return await task();
    } finally {
      release();
    }
  };
}

/**
 * STAFF_ERP_DRAFTING, what the ERP's drafting screens send for review. Unset
 * is `on`, every change (STORAGE-ON-1: an owner's field goes live without the
 * hosting company switching anything on). `no-storage` holds back changes that
 * add storage, `off` leaves the drafting screens out. Anything else stops the
 * process at start.
 */
export function staffDraftingSetting(
  value: string | undefined,
): 'no-storage' | 'off' | 'on' {
  if (value === undefined) return 'on';
  check(value === 'on' || value === 'no-storage' || value === 'off');
  return value;
}

/**
 * STAFF-DRAFTS-1 (design option B, step 1; review P1): the ERP process's own
 * drafting service. It receives the runtime login's URL and the release files
 * only: it takes no installer, materializer or module login, so no drafting
 * call can reach one. It never migrates or provisions; the identities are
 * derived from the realm. Its submit asks the staff worker for a review.
 */
export async function openStaffDraftingService(
  runtimeDatabaseUrl: string,
  realm: StaffRealm,
  release: Awaited<ReturnType<typeof readStaffRelease>>,
  /**
   * STAFF-APPROVAL-MERGE-1 (orchestrator ruling 4): false leaves changes
   * that add storage out of Send for review (`STAFF_ERP_DRAFTING=no-storage`).
   */
  options: {
    readonly storageReviews?: boolean;
    /** GATE-1: whether signed-in people read what does not fit in a set-up. */
    readonly setupCheck?: boolean;
    /** STOP-1: a test alone gives its own; else the switch decides. */
    readonly setUpStop?: SetUpStop | null;
    /** STOP-FIXES-1: the same. */
    readonly smallFixes?: boolean;
  } = {},
): Promise<{
  drafting: StaffDrafting;
  /** SIGNIN-PAGE-1: what the signed-in Customize page reads and drafts by. */
  customize: StaffCustomizeSource;
  close(): Promise<void>;
}> {
  const runtimePool = survivePoolClientErrors(
    new pg.Pool({ connectionString: runtimeDatabaseUrl, max: 3 }),
  );
  try {
    await assertPilotDatabase(runtimePool, 'north_star_runtime', realm);
    const service = new PostgresCustomizationService(
      {
        draftingOnly: true,
        identities: scopeIdentitiesFor(realm.tenantId, realm.environmentId),
        runtimePool,
      },
      {
        acknowledgement: release.acknowledgement,
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        compiledApplication: release.compiled,
        firstPartyAuthored: release.authored,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        ...(options.storageReviews === false && { storageReviewsOff: true }),
        ...(options.setUpStop !== undefined && {
          setUpStop: options.setUpStop,
        }),
        ...(options.smallFixes !== undefined && {
          smallFixes: options.smallFixes,
        }),
      },
    );
    const queue = oneAtATime(STAFF_DRAFT_QUEUE_LIMIT);
    let working = 0;
    const compile: typeof queue = async (task, busy) => {
      working++;
      try {
        return await queue(task, busy);
      } finally {
        working--;
      }
    };
    const headStart = draftHeadStart({
      run: (task) => compile(task, () => undefined),
      idle: () => working === 0,
    });
    const drafting: StaffDrafting = {
      draftStaffPreview: (...args) =>
        compile(
          () => service.draftStaffPreview(...args),
          () => BUSY,
        ),
      draftByAi: (input, actor) =>
        compile(
          () => service.draft(input, 'conversationalAi', undefined, actor),
          () => BUSY,
        ),
      requestStaffReview: (...args) => service.requestStaffReview(...args),
      staffReviewWithheld: (...args) => service.staffReviewWithheld(...args),
      staffReviewRequestStatus: (...args) =>
        service.staffReviewRequestStatus(...args),
      staffReviewRequestLines: (...args) =>
        service.staffReviewRequestLines(...args),
      withdrawStaffReview: (...args) => service.withdrawStaffReview(...args),
      requestStepBack: (...args) => service.requestStepBack(...args),
      staffStepBack: (...args) => service.staffStepBack(...args),
      upgradeQuestions: (actor) => service.upgradeQuestions(actor),
      staffUpgradeAnswers: (...args) => service.staffUpgradeAnswers(...args),
      // It checks what is put in a place as a draft is checked.
      sendUpgradeAnswers: (...args) =>
        compile<Awaited<ReturnType<StaffDrafting['sendUpgradeAnswers']>>>(
          () => service.sendUpgradeAnswers(...args),
          () => BUSY,
        ),
      staffOpenedKinds: (...args) => service.staffOpenedKinds(...args),
      nextConsentRevision: (...args) => service.nextConsentRevision(...args),
      staffRoleHolderLosses: (...args) =>
        service.staffRoleHolderLosses(...args),
      staffRoleWaiting: (...args) => service.staffRoleWaiting(...args),
      readyToDraft: (actor, releaseId) =>
        headStart.start(releaseId, () =>
          service.readyToDraft(actor, releaseId),
        ),
    };
    return {
      drafting: Object.freeze(drafting),
      customize: Object.freeze<StaffCustomizeSource>({
        status: (...args) => service.status(...args),
        targets: (...args) => service.targets(...args),
        today: (...args) => service.today(...args),
        staffOpenedKinds: (...args) => service.staffOpenedKinds(...args),
        // It waits in no queue of ours: nothing is compiled for it.
        ...((options.setupCheck ?? SETUP_CHECK_TOLD) && {
          setupFindings: (...args: Parameters<typeof service.setupFindings>) =>
            service.setupFindings(...args),
          // CURE-1: every fix is compiled, one after another, in the one queue.
          setupCures: (
            ...[patchId, fault, actor, pin, may]: Parameters<
              NonNullable<StaffCustomizeSource['setupCures']>
            >
          ) =>
            service.setupCures(patchId, fault, actor, pin, may, (task) =>
              compile(task, () => null),
            ),
          // STOP-FIXES-1: only with its own switch is a fix looked for unasked.
          ...(service.smallFixes && {
            smallFix: (
              ...[patchId, fault, actor, waitMs, pin, may]: Parameters<
                NonNullable<StaffCustomizeSource['smallFix']>
              >
            ) =>
              service.smallFix(
                patchId,
                fault,
                actor,
                waitMs,
                pin,
                may,
                (task) => compile(task, () => null),
              ),
          }),
          // STOP-1: with its switch on alone.
          ...(service.stopsFaults && {
            versionWaits: (...args: Parameters<typeof service.versionWaits>) =>
              service.versionWaits(...args),
            versionFindings: (
              ...args: Parameters<typeof service.versionFindings>
            ) => service.versionFindings(...args),
          }),
        }),
        reviewChange: (...args) =>
          compile<Awaited<ReturnType<StaffCustomizeSource['reviewChange']>>>(
            () => service.reviewChange(...args),
            () => BUSY,
          ),
        // Only its compile waits in the queue (its scope drafts by
        // `draftByAi`); a model's answer never holds the queue up.
        draftFromRequest: (...args) => service.draftFromRequest(...args),
      }),
      close: async () => {
        headStart.stop();
        await service.stop();
        return runtimePool.end();
      },
    };
  } catch (error) {
    await runtimePool.end().catch(() => undefined);
    throw error;
  }
}
