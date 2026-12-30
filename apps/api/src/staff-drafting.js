import pg from 'pg';
import { draftHeadStart } from './draft-head-start.js';
import { scopeIdentitiesFor } from '@north-star/postgres-provider/composed-application-runtime';
import { survivePoolClientErrors } from '@north-star/postgres-provider/pool-client-errors';
import { PostgresCustomizationService, } from '@north-star/postgres-provider/customization-service';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import { CAPABILITY_EXECUTOR_FACTORIES } from './erp-capabilities.js';
import { assertPilotDatabase, check, } from './staff-protocol.js';
/** Ruling 4: one draft compile at a time in the web process, a short queue. */
export const STAFF_DRAFT_QUEUE_LIMIT = 4;
const BUSY = Object.freeze({
    status: 'refused',
    code: 'CUSTOMIZE_DRAFT_BUSY',
    message: 'Several changes are being previewed right now. Try again shortly.',
});
/** One task at a time; at most `limit` waiting; more are refused at once. */
export function oneAtATime(limit) {
    let tail = Promise.resolve();
    let waiting = 0;
    return async (task, busy) => {
        if (waiting >= limit)
            return busy();
        waiting++;
        const previous = tail;
        let release;
        tail = new Promise((resolve) => {
            release = resolve;
        });
        try {
            await previous.catch(() => undefined);
            waiting--;
            return await task();
        }
        finally {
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
export function staffDraftingSetting(value) {
    if (value === undefined)
        return 'on';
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
export async function openStaffDraftingService(runtimeDatabaseUrl, realm, release, 
/**
 * STAFF-APPROVAL-MERGE-1 (orchestrator ruling 4): false leaves changes
 * that add storage out of Send for review (`STAFF_ERP_DRAFTING=no-storage`).
 */
options = {}) {
    const runtimePool = survivePoolClientErrors(new pg.Pool({ connectionString: runtimeDatabaseUrl, max: 3 }));
    try {
        await assertPilotDatabase(runtimePool, 'north_star_runtime', realm);
        const service = new PostgresCustomizationService({
            draftingOnly: true,
            identities: scopeIdentitiesFor(realm.tenantId, realm.environmentId),
            runtimePool,
        }, {
            acknowledgement: release.acknowledgement,
            capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
            compiledApplication: release.compiled,
            firstPartyAuthored: release.authored,
            providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: INVENTORY_WRITE_INVARIANTS,
            ...(options.storageReviews === false && { storageReviewsOff: true }),
        });
        const queue = oneAtATime(STAFF_DRAFT_QUEUE_LIMIT);
        let working = 0;
        const compile = async (task, busy) => {
            working++;
            try {
                return await queue(task, busy);
            }
            finally {
                working--;
            }
        };
        const headStart = draftHeadStart({
            run: (task) => compile(task, () => undefined),
            idle: () => working === 0,
        });
        const drafting = {
            draftStaffPreview: (...args) => compile(() => service.draftStaffPreview(...args), () => BUSY),
            draftByAi: (input, actor) => compile(() => service.draft(input, 'conversationalAi', undefined, actor), () => BUSY),
            requestStaffReview: (...args) => service.requestStaffReview(...args),
            staffReviewWithheld: (...args) => service.staffReviewWithheld(...args),
            staffReviewRequestStatus: (...args) => service.staffReviewRequestStatus(...args),
            staffReviewRequestLines: (...args) => service.staffReviewRequestLines(...args),
            withdrawStaffReview: (...args) => service.withdrawStaffReview(...args),
            staffOpenedKinds: (...args) => service.staffOpenedKinds(...args),
            nextConsentRevision: (...args) => service.nextConsentRevision(...args),
            staffRoleHolderLosses: (...args) => service.staffRoleHolderLosses(...args),
            staffRoleWaiting: (...args) => service.staffRoleWaiting(...args),
            readyToDraft: (actor, releaseId) => headStart.start(releaseId, () => service.readyToDraft(actor, releaseId)),
        };
        return {
            drafting: Object.freeze(drafting),
            customize: Object.freeze({
                status: (...args) => service.status(...args),
                targets: (...args) => service.targets(...args),
                staffOpenedKinds: (...args) => service.staffOpenedKinds(...args),
                reviewChange: (...args) => compile(() => service.reviewChange(...args), () => BUSY),
                // Only its compile waits in the queue (its scope drafts by
                // `draftByAi`); a model's answer never holds the queue up.
                draftFromRequest: (...args) => service.draftFromRequest(...args),
            }),
            close: () => {
                headStart.stop();
                return runtimePool.end();
            },
        };
    }
    catch (error) {
        await runtimePool.end().catch(() => undefined);
        throw error;
    }
}
