import { staffMakesLists } from '../../../packages/postgres-provider/src/staff-review-kinds.js';
import { AgentTrail } from '../../../packages/postgres-provider/src/agent-trail.js';
import { formAsksRead } from '../../../packages/postgres-provider/src/form-asks-read.js';
import { appUncheckedRead } from '../../../packages/postgres-provider/src/program-app-did.js';
import { recordOrderedRead } from '../../../packages/postgres-provider/src/record-ordered-read.js';
import type { StaffDrafting } from './staff-drafting.js';
import {
  staffCustomize,
  type OpenReviewKinds,
  type StaffCustomizeSource,
} from './staff-customize.js';
import { readFileSync } from 'node:fs';
import type { StarterDefinition } from '../../../packages/customization/src/starter.js';
import type { ReadyRole } from '../../../packages/customization/src/ready-role.js';
import { madeByPressRead } from '../../../packages/postgres-provider/src/made-by-press.js';
import {
  raisedFromRead,
  recordInvoicedRead,
  storedInvoiceLinks,
} from '../../../packages/postgres-provider/src/record-invoiced-read.js';
import { orderedForRead } from '../../../packages/postgres-provider/src/ordered-for-read.js';
import { kindShortRead } from '../../../packages/postgres-provider/src/kind-short-read.js';
import { bookingPlacesRead } from '../../../packages/postgres-provider/src/booking-places.js';
import { whoHasRead } from '../../../packages/postgres-provider/src/who-has-read.js';
import { recordLinkedFiguresRead } from '../../../packages/postgres-provider/src/record-linked-figures-read.js';
import { bookedStockRead } from '../../../packages/postgres-provider/src/booked-stock-read.js';
import {
  lineStockPositionRead,
  slipStockPositionRead,
} from '../../../packages/postgres-provider/src/line-stock-position-read.js';
import { staffChargeSources } from '../../../packages/postgres-provider/src/staff-charge-sources.js';
import { accountLinkStates } from '../../../packages/postgres-provider/src/account-link-read-model.js';
import {
  staffActivationSettings,
  staffFieldPreview,
  staffReviewWithdraw,
} from '../../../packages/postgres-provider/src/staff-field-preview.js';
import { withoutEngine } from '../../../packages/postgres-provider/src/step-engines.js';
import { tickRun } from '../../../packages/postgres-provider/src/tick-run.js';
import { stockDifferenceRead } from '../../../packages/postgres-provider/src/stock-difference.js';
import { returnCreditRead } from '../../../packages/postgres-provider/src/docgen-credit.js';
import { chargesSoFar } from '../../../packages/postgres-provider/src/charge-so-far.js';
import { priceOfTime } from '../../../packages/postgres-provider/src/price-of-time.js';
import { unbilledLinesRead } from '../../../packages/postgres-provider/src/unbilled-lines-read.js';
import { journalReversalsRead } from '../../../packages/postgres-provider/src/journal-reversals.js';
import {
  companySenderReader,
  documentEmailReader,
} from '../../../packages/postgres-provider/src/document-email.js';
import { documentSendReader } from '../../../packages/postgres-provider/src/document-send.js';
import { openItemVoids } from '../../../packages/postgres-provider/src/open-item-voids.js';
import { stockNumberTraceRead } from '../../../packages/postgres-provider/src/stock-number-trace.js';
import { dailyStockScreens } from '../../../packages/postgres-provider/src/daily-stock-screens.js';
import { STOCK_PARTS_SHOWN } from '../../../packages/postgres-provider/src/lot-expiry-screens.js';
import { stockNumbersRead } from '../../../packages/postgres-provider/src/stock-numbers-read.js';
import { stockTrackingScreens } from '../../../packages/postgres-provider/src/stock-tracking-screens.js';
import { billedBeyondRead } from '../../../packages/postgres-provider/src/billed-arrivals.js';
import { supplierCreditsWaiting } from '../../../packages/postgres-provider/src/supplier-credits-waiting.js';
import { ratePrices } from '../../../packages/postgres-provider/src/rate-prices.js';
import { staffDesignDraft } from '../../../packages/postgres-provider/src/staff-design-draft.js';
import { staffStarterInvite } from '../../../packages/postgres-provider/src/staff-starter.js';
import { staffImportField } from '../../../packages/postgres-provider/src/staff-import-field.js';
import { staffRefundDraft } from '../../../packages/postgres-provider/src/staff-refund-draft.js';
import { bankDepositTaskInputReview } from '../../../packages/postgres-provider/src/bank-deposit-review.js';
import { intercompanyTaskInputReview } from '../../../packages/postgres-provider/src/intercompany-review.js';
import { fixedAssetTaskInputReview } from '../../../packages/postgres-provider/src/fixed-asset-review.js';
import { stockCostTaskInputReview } from '../../../packages/postgres-provider/src/stock-cost-review.js';
import { stockSetupTaskInputReview } from '../../../packages/postgres-provider/src/stock-setup-review.js';
import { supplierReturnReview } from '../../../packages/postgres-provider/src/supplier-return-review.js';
import {
  bankCompletionTaskInputReview,
  bankDiscardTaskInputReview,
  bankMatchTaskInputReview,
  composedTaskInputReview,
} from '../../../packages/postgres-provider/src/bank-completion-review.js';
import { createTaskJournal } from '../../../packages/postgres-provider/src/task-journal.js';
import { goLiveProbe } from '../../../packages/postgres-provider/src/go-live-probe.js';
import { staffRoleDraft } from '../../../packages/postgres-provider/src/staff-role-draft.js';
import { staffApprovalDraft } from '../../../packages/postgres-provider/src/staff-approval-draft.js';
import pg from 'pg';
import { survivePoolClientErrors } from '@north-star/postgres-provider/pool-client-errors';
import { assertZoneDataCurrentAt } from '../../../packages/postgres-provider/src/zone-data-guard.js';
import {
  formFillEndpoint,
  type FormFillServices,
} from './form-fill-services.js';
import { stagedScannerClient } from './staged-scanner-client.js';
import { ObservabilityMetrics } from '../../../packages/observability/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../../packages/platform-runtime/src/index.js';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '../../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  composeServingGateways,
  readVerifiedServing,
  loadServingRelease,
} from '../../../packages/postgres-provider/src/serving-gateways.js';
import { PostgresRequestRuntimeViewService } from '@north-star/postgres-provider/request-runtime-view-service';
import {
  staffRequestEntry,
  withReadSnapshot,
} from '@north-star/postgres-provider/request-context';
import {
  createRequestWorkProbe,
  meterPoolStatements,
} from '@north-star/postgres-provider/request-work-meter';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import { createSurfaceRuntimeServer } from '@north-star/web/app-server';
import { CAPABILITY_EXECUTOR_FACTORIES } from './erp-capabilities.js';
import {
  assertPilotDatabase,
  check,
  cookieValue,
  digest,
  validateRealm,
  type StaffRealm,
} from './staff-protocol.js';
import { erpTransport, sessionCookie } from './staff-erp-transport.js';
import { staffChat } from './staff-chat.js';

/**
 * STARTER-INSTALL-1: the ready-made apps, as data shipped beside the
 * application (`apps/web/scripts/generate-starters.ts` writes the file).
 */
const STARTERS = JSON.parse(
  readFileSync(
    new URL('../../web/release/starters.json', import.meta.url),
    'utf8',
  ),
) as readonly StarterDefinition[];
/** LOOK-ONLY-1: the roles that are ready to be given, written beside them. */
const READY_ROLES = JSON.parse(
  readFileSync(
    new URL('../../web/release/ready-roles.json', import.meta.url),
    'utf8',
  ),
) as readonly ReadyRole[];

/**
 * HELD-SESSION-2: how long one staff request may wait for a row another
 * request holds. Work that is not waiting is never cut, however long it runs;
 * a wait that is cut rolls its transaction back. Every wait with a bound of
 * its own (a stock posting 15 s, an import 1 s) ends first.
 */
export const STAFF_LOCK_WAIT_MILLISECONDS = 60_000;
export function openStaffRuntimePool(
  connectionString: string,
  lockWaitMilliseconds = STAFF_LOCK_WAIT_MILLISECONDS,
) {
  // Sent as the connection's own default, so the RESET ALL that returns a
  // connection to the pool restores it.
  return meterPoolStatements(
    survivePoolClientErrors(
      new pg.Pool({
        connectionString,
        max: 6,
        lock_timeout: lockWaitMilliseconds,
      }),
    ),
  );
}

export async function createPilotApplication(options: {
  realm: StaffRealm;
  queryPolicyNarrowing?: NonNullable<
    Parameters<typeof composeServingGateways>[5]['queryPolicyNarrowing']
  >;
  runtimeDatabaseUrl: string;
  approvalDatabaseUrl?: string;
  /** TASKS-SURVIVE-2: `'issue'` (needs the approval login) writes rendered grants as rows. */
  confirmationGrantRows?: 'accept' | 'issue';
  /**
   * STAFF-DRAFTS-1: draft capability only, on this listener's own runtime
   * login (`openStaffDraftingService`). The ERP listener has no release
   * administration credentials; submitting asks the staff worker for a review.
   */
  drafting?: StaffDrafting;
  /**
   * AI-NEW-RECORD-1: the model behind "Describe a new record with lines" on
   * the signed-in Builder. Absent (the default), the Builder does not offer it.
   */
  assistantModel?: Parameters<typeof staffFieldPreview>[3];
  /**
   * SIGNIN-PAGE-1: the Customize page for signed-in authors, beside
   * `drafting`. Absent (the default), `/?customize` is not served.
   * With `describe` it also offers "Describe a change": the counted model of
   * `openStaffAssistant('change')`, given the signed-in person per request.
   */
  customize?: StaffCustomizeSource & {
    readonly describe?: Parameters<typeof staffFieldPreview>[3];
    /** Which kinds are open; absent, `openReviewKinds`. */
    readonly openKinds?: (
      person: TrustedRequestContext,
    ) => Promise<OpenReviewKinds>;
  };
  /** SIGNIN-KEY-1 (A2): the chat's counted model. Absent (the default), no chat. */
  chat?: Parameters<typeof staffChat>[3];
  identityCa?: Buffer;
  contactEntry?: boolean;
  /** Pinned receipt root kids (NORTHSTAR_RECEIPT_ROOT_KIDS); none, nothing verifies. */
  receiptRootKids?: readonly string[];
  scanner?: { socketPath: string; policyRevision: string };
  /** FILL-FROM-FILE-2: absent (every deployment today), no form draws the button. */
  formFill?: FormFillServices;
  rateKey: Buffer;
  trustedIngress?: readonly string[];
  localDemoIdentity?: boolean;
}) {
  check(!options.localDemoIdentity);
  validateRealm(options.realm);
  // TIME-ZONE-DATA-1 (R1): the staff ERP resolves typed times and writes them;
  // refuse, with one plain sentence, before any pool opens when Node's or the
  // runtime database's zone data differs from the recorded rules.
  await assertZoneDataCurrentAt(options.runtimeDatabaseUrl);
  const r = options.realm;
  const pool = openStaffRuntimePool(options.runtimeDatabaseUrl);
  const evidence = meterPoolStatements(
    survivePoolClientErrors(
      new pg.Pool({ connectionString: options.runtimeDatabaseUrl, max: 2 }),
    ),
  );
  const approvalPool = options.approvalDatabaseUrl
    ? // TASKS-SURVIVE-2: one grant row insert per rendered review besides the attestations.
      survivePoolClientErrors(
        new pg.Pool({ connectionString: options.approvalDatabaseUrl, max: 4 }),
      )
    : undefined;
  const scanner =
    options.scanner &&
    stagedScannerClient(
      options.scanner.socketPath,
      options.scanner.policyRevision,
    );
  let beforeClose = () => {};
  const close = () => {
    beforeClose();
    return Promise.all([pool.end(), evidence.end(), approvalPool?.end()]);
  };
  try {
    await assertPilotDatabase(pool, 'north_star_runtime', r);
    if (approvalPool)
      await assertPilotDatabase(approvalPool, 'north_star_approval_issuer', r);
    const service = await new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId: r.tenantId,
      environmentId: r.environmentId,
      principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
    })).enter({});
    const pointer = await readVerifiedServing(pool, service);
    check(pointer);
    const serving = await loadServingRelease(pool, service, pointer.releaseId);
    const {
      companyCivilDays,
      queryGateway,
      operationGateway,
      operationMediation,
      policy,
      documents,
      recordTemplates,
      recordApprovals,
      viewer,
      timeClock,
      openAccounts,
      dueAgain,
      outsideDoors,
      erasing,
      outsideRecords,
      heldRoles,
      ownResult,
      recordChanges,
      recordStays,
      recordTrees,
      linkChanges,
      recordCodes,
      readyBefore,
      listFiles,
      fileImports,
      askedShort,
      pressTold,
      recordMerges,
      engines,
      stepButtons,
      figuresOfRecord,
      engineQuestions,
      rowsOfRecord,
    } = composeServingGateways(
      pool,
      evidence,
      service,
      serving,
      new ObservabilityMetrics(),
      {
        ...(approvalPool ? { approvalPool } : {}),
        ...(options.confirmationGrantRows
          ? { confirmationGrantRows: options.confirmationGrantRows }
          : {}),
        ...(options.queryPolicyNarrowing !== undefined
          ? { queryPolicyNarrowing: options.queryPolicyNarrowing }
          : {}),
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      },
      { scanner },
    );
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(
      staffRequestEntry(pool, (request) => {
        const handle = cookieValue(request.headers?.cookie, sessionCookie);
        return handle
          ? {
              tenantId: r.tenantId,
              environmentId: r.environmentId,
              digest: digest(handle),
              foreground:
                request.headers?.['sec-fetch-user'] === '?1' ||
                (request.headers?.['sec-fetch-site'] === 'same-origin' &&
                  ['task', '1'].includes(
                    String(request.headers?.['x-rain-fragment']),
                  )),
            }
          : null;
      }),
      new PostgresRequestRuntimeViewService(pool),
      policy,
    );
    // SIGNIN-KEY-1 (A2): the chat, only where the deployment switched it on.
    const chat =
      options.chat &&
      staffChat(
        r,
        pool,
        {
          agentTrail: new AgentTrail(pool),
          entry,
          operationGateway,
          operationMediation,
          queryGateway,
          readyBefore,
        },
        options.chat,
      );
    if (chat) beforeClose = () => chat.close();
    const server = createSurfaceRuntimeServer(
      entry,
      {
        companyCivilDays,
        chargeSources: staffChargeSources(pool, queryGateway),
        // STAFF-PICKERS-1: "Linked to" beside each contact offered by name.
        accountLinkStates: (view, entityId, ids) =>
          accountLinkStates(pool, view, entityId, ids),
        lineStockPosition: lineStockPositionRead(queryGateway, pool),
        slipStockPosition: slipStockPositionRead(queryGateway),
        stockDifferences: stockDifferenceRead(pool, queryGateway),
        // RETURN-CREDIT-1: billed goods that came back, to a person who may
        // press the button and read the invoices.
        returnCredit: returnCreditRead(
          pool,
          queryGateway,
          async (view, operationId, company) =>
            (await operationGateway.previewTaskEligibility(
              view as never,
              [operationId],
              company,
            )) === 'eligible',
        ),
        // REPAIR-EDGES-1: the stored link of a bill, read both ways.
        recordInvoiced: recordInvoicedRead(
          queryGateway,
          storedInvoiceLinks(pool),
        ),
        // SMALL-GAPS-271: ordered for a record and not billed yet.
        recordOrdered: recordOrderedRead(queryGateway),
        appUnchecked: appUncheckedRead(pool),
        formAsks: formAsksRead(pool),
        raisedFrom: raisedFromRead(queryGateway, storedInvoiceLinks(pool)),
        madeByPress: madeByPressRead(pool),
        // SIGNIN-CARE-1: a posted journal's reversal, confirmed by a person.
        journalReversals: journalReversalsRead(pool),
        // BILL-LINES-STAGE-1: said before a move that ends the billing.
        unbilledLines: unbilledLinesRead(pool, queryGateway),
        // PART-FOR-JOB-1: ordered for a record, and what an order is for.
        orderedFor: orderedForRead(queryGateway, pool),
        // MOVE-IN-1: open bills brought in at the start day.
        // HAS-NOW-1: who has this record now, and what it still has.
        whoHas: whoHasRead(pool, queryGateway),
        // KIND-COUNT-1: bookings by kind that can no longer be served.
        kindShort: kindShortRead(pool, queryGateway),
        bookingPlaces: bookingPlacesRead(pool, queryGateway),
        // COST-MANY-1: linked records' own figures beside this record's.
        linkedFigures: recordLinkedFiguresRead(
          queryGateway,
          recordInvoicedRead(queryGateway, storedInvoiceLinks(pool)),
        ),
        bookedStock: bookedStockRead(queryGateway),
        creditsWaiting: supplierCreditsWaiting(pool, queryGateway),
        billedBeyond: billedBeyondRead(pool, queryGateway),
        activationSettings: staffActivationSettings(pool),
        // LOT-SERIAL-2: the owner's lot and serial switch, and the item note.
        stockTracking: stockTrackingScreens(pool),
        // SHOP-STOCK-1: nothing until `staff open-kinds` opens it by name.
        dailyStock: dailyStockScreens(pool, queryGateway) as never,
        stockNumbers: {
          ...stockNumbersRead(pool, queryGateway),
          trace: stockNumberTraceRead(pool, queryGateway),
        },
        // RENTAL-FORMS-1: the price form of a record a rate plan bills.
        ratePrices: ratePrices(pool),
        // RUNNING-CHARGE-2: what each billed record has been charged so far.
        chargesSoFar: chargesSoFar(pool, queryGateway),
        // OUTSIDE-1: what its agreed time comes to before it is out.
        priceOfTime: priceOfTime(pool, queryGateway),
        // MARK-SENT-1: who sent an issued document, how, to whom and when.
        documentSends: documentSendReader(pool, queryGateway),
        // MONEY-ASKS-1: what a void said, and what it makes due again.
        itemVoids: openItemVoids(pool, queryGateway),
        // SEND-MAIL-1: the emails of a document and what became of each.
        documentEmails: {
          read: documentEmailReader(pool, queryGateway),
          senderOf: companySenderReader(pool),
        },
        // STAFF-APPROVAL-MERGE-1 (review M2): Withdraw on the status line.
        ...(options.drafting && {
          withdrawReview: staffReviewWithdraw(
            options.drafting.withdrawStaffReview,
          ),
        }),
        // STARTER-INSTALL-1: Today's link, only where a change can be drafted.
        ...(options.drafting && {
          starterInvite: staffStarterInvite(pool, STARTERS),
        }),
        ...(options.customize &&
          options.drafting && {
            customizePage: true as const,
            listsAreMade: staffMakesLists(),
          }),
        fieldPreview: staffFieldPreview(
          pool,
          queryGateway,
          options.drafting
            ? {
                key: options.rateKey,
                write: options.drafting.draftStaffPreview,
                submit: options.drafting.requestStaffReview,
                // Review r2 R4: shown in place of "Send for review".
                withheld: options.drafting.staffReviewWithheld,
                // STAFF-APPROVAL-MERGE-1: the author's request status line.
                requests: options.drafting.staffReviewRequestLines,
                ready: options.drafting.readyToDraft,
                openedKinds: options.drafting.staffOpenedKinds,
                // STARTER-INSTALL-1: the ready-made apps, as data.
                starters: STARTERS,
              }
            : undefined,
          // Offered only where the form it fills in can be saved.
          options.drafting && options.assistantModel,
        ),
        // BUILDER-REFUND-SCREEN-1: the customer credit refund draft, only
        // where the staff draft writer is composed. Its token label differs.
        ...(options.drafting && {
          refundDraft: staffRefundDraft(pool, queryGateway, {
            key: options.rateKey,
            write: options.drafting.draftStaffPreview,
            submit: options.drafting.requestStaffReview,
            withheld: options.drafting.staffReviewWithheld,
            openedKinds: options.drafting.staffOpenedKinds,
          }),
        }),
        // RENTAL-FORMS-1: a record with a booked period and a price rule,
        // same writer, reviewed and approved as every other design.
        ...(options.drafting && {
          designDraft: staffDesignDraft(pool, queryGateway, {
            key: options.rateKey,
            write: options.drafting.draftStaffPreview,
            submit: options.drafting.requestStaffReview,
            withheld: options.drafting.staffReviewWithheld,
            consentRevision: options.drafting.nextConsentRevision,
            openedKinds: options.drafting.staffOpenedKinds,
          }),
        }),
        // ROLE-PUBLISH-SIGNED-1: the staff role composer, same writer. Review
        // fix S1: it is composed only with the holder count, so its preview
        // never says nobody loses anything without having counted.
        ...(options.drafting && {
          roleDraft: staffRoleDraft(pool, queryGateway, {
            key: options.rateKey,
            write: options.drafting.draftStaffPreview,
            submit: options.drafting.requestStaffReview,
            withheld: options.drafting.staffReviewWithheld,
            losses: options.drafting.staffRoleHolderLosses,
            readyRoles: READY_ROLES,
            waiting: options.drafting.staffRoleWaiting,
            openedKinds: options.drafting.staffOpenedKinds,
          }),
        }),
        // APPROVAL-FORM-1: the approval of a move, same draft writer.
        ...(options.drafting && {
          approvalDraft: staffApprovalDraft(pool, queryGateway, {
            key: options.rateKey,
            holders: options.drafting.staffRoleHolderLosses,
            write: options.drafting.draftStaffPreview,
            submit: options.drafting.requestStaffReview,
            withheld: options.drafting.staffReviewWithheld,
            openedKinds: options.drafting.staffOpenedKinds,
          }),
        }),
        receiptRootKids: options.receiptRootKids ?? [],
        ...(options.contactEntry
          ? { contactStaffOrigin: r.identityOrigin }
          : {}),
        queryGateway,
        operationGateway,
        operationMediation,
        recordTemplates,
        recordApprovals,
        // STOCK-ACCOUNT-SETUP-1: the stock setup Task's review step;
        // ACCOUNTING-WIRING-1: the bank Complete Task's (F2).
        taskInputReview: composedTaskInputReview(
          stockSetupTaskInputReview(pool),
          bankCompletionTaskInputReview(pool),
          bankMatchTaskInputReview(pool),
          bankDiscardTaskInputReview(pool),
          bankDepositTaskInputReview(pool),
          intercompanyTaskInputReview(pool),
          // FIXED-ASSETS-WIRING-1: every fixed-asset Task's review.
          fixedAssetTaskInputReview(pool),
          // FREIGHT-COST-1: a bill's cost added to stock, and its undo.
          stockCostTaskInputReview(pool),
          supplierReturnReview(pool, queryGateway),
        ),
        // TASKS-SURVIVE-3 (B2): a confirmed Task survives a restart for a
        // signed-in person too; the journal runs on the ERP's own login.
        taskJournal: createTaskJournal(pool),
        // The starter's name on an unfinished Task (and the viewer value).
        viewer: viewer as never,
        // OWNER-REPAIR-1: the signed-in person's own clock, as in the local
        // demo: it says who is clocked in, so Clock in and out are offered.
        timeClock: timeClock as never,
        openAccounts: openAccounts as never,
        dueAgain: dueAgain as never,
        outsideDoors,
        erasing,
        outsideRecords: outsideRecords as never,
        heldRoles: heldRoles as never,
        ownResult: ownResult as never,
        recordChanges: recordChanges as never,
        recordStays: recordStays as never,
        recordTrees,
        linkChanges,
        recordCodes: recordCodes as never,
        readyBefore: readyBefore as never,
        listFiles,
        // IMPORT-FILE-1: a missing column goes through the Builder's own draft
        // and review, for whoever may propose changes.
        fileImport: fileImports(
          options.rateKey,
          options.drafting &&
            staffImportField(pool, {
              key: options.rateKey,
              write: options.drafting.draftStaffPreview,
              submit: options.drafting.requestStaffReview,
              withheld: options.drafting.staffReviewWithheld,
            }),
        ),
        askedShort,
        pressTold,
        recordMerges: recordMerges as never,
        stepButtons,
        // TICK-ACT-1: only a design that was installed has such a button here: a
        // signed-in owner may not draft one yet (STAFF_PARTS_CLOSED).
        // Paying several bills has not had its own review for the sign-in.
        tickRun: tickRun(
          pool,
          operationGateway,
          operationMediation,
          withoutEngine(engines, 'settle'),
        ),
        figuresOfRecord,
        engineQuestions,
        rowsOfRecord,
        ...(documents ? { documents } : {}),
      },
      null,
      options.customize && options.drafting
        ? staffCustomize(
            pool,
            queryGateway,
            options.drafting,
            options.customize,
            {
              key: options.rateKey,
              failed: goLiveProbe(pool, service),
              ...(options.customize.openKinds && {
                openKinds: options.customize.openKinds,
              }),
              ...(options.customize.describe && {
                describe: options.customize.describe,
              }),
            },
          )
        : undefined,
      {
        ...(documents ? { documents } : {}),
        ...(chat && { live: [chat.mount] }),
        ...(options.formFill
          ? {
              formFill: formFillEndpoint(
                { entry, operationGateway, operationMediation, queryGateway },
                options.formFill,
              ),
            }
          : {}),
        staffTransport: erpTransport(
          r,
          pool,
          options.rateKey,
          options.trustedIngress,
          options.identityCa,
          chat?.signedOut,
        ),
        readSnapshot: (work, opts) =>
          withReadSnapshot(pool, work, { ...opts, opening: STOCK_PARTS_SHOWN }),
        requestWork: createRequestWorkProbe(),
        pageFailed: goLiveProbe(pool, service),
      },
    );
    return { server, close };
  } catch (error) {
    await close();
    throw error;
  }
}
