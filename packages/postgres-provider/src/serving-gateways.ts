import { ISSUED_BEFORE_SOURCE } from '../../canonical-model/src/books-start-source.js';
import {
  engineSourceIndex,
  type EngineSourceIndex,
} from '../../canonical-model/src/engine-sources.js';
import type { LogicBlockOptions } from './logic-block-runtime.js';
import { restsAsker } from '../../runtime/src/engine-rests.js';
import { createCompaniesTogetherGateway } from './companies-together.js';
import { answerTogetherOf } from './together-source-read.js';
import { answerCompanyQueriesOf } from './company-query-source.js';
import {
  companyQueriesOf,
  companyQueryDesign,
  type CompanyQueryDesign,
} from './company-query-read.js';
import { customerDisclosePermission } from '../../canonical-model/src/document-template-schema.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import {
  fieldsHiddenFromRoles,
  ownedLinkTarget,
  roleReadsOfView,
} from '../../runtime/src/role-reads.js';
import {
  fieldsWithheldFrom,
  guardedFieldIds,
} from '../../runtime/src/agreed-prices.js';
import { statementIssuePermission } from '../../canonical-model/src/customer-statement.js';
import { postsWhatItMakes } from '../../canonical-model/src/linked-step.js';
import { postgresConfirmationGrantStore } from './confirmation-grant-store.js';
import type { CompanyCivilDays } from '../../runtime/src/civil-date.js';
import { companySenderReader } from './document-email.js';
import { mailboxEngines, type OutlookAppName } from './mailbox-acts.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { STATED_TOTAL_CAPABILITY } from '../../canonical-model/src/stated-total.js';
import { recordImportPermission } from '../../canonical-model/src/record-import.js';
import {
  type RecordApprovalGateway,
  proposedValues,
  withoutHiddenValues,
  withoutWithheldValues,
  type RecordApprovalRequest,
} from '../../runtime/src/record-approvals.js';
import {
  approvalBindings,
  PostgresMoveApprovalService,
} from './move-approval-service.js';
import { reportReadRegistration } from './ledger-report-read-model.js';
import { readCostObjectProfitAndLoss } from './ledger-cost-object-read.js';
import { readDocumentStockFacts } from './document-stock-cost-inputs.js';
import {
  bindOpenItemDetail,
  openItemDetailQueryId,
} from '../../canonical-model/src/open-item-detail.js';
import {
  PostgresRecordTemplateLibrary,
  templatePermissionBindings,
} from './record-template-library.js';
import { MAP_VIEWPORT_READ_BINDING } from './current-policy.js';
import { TAX_CATALOG_BINDINGS } from './tax-catalog.js';
import type { ReportLimits } from '../../runtime/src/declared-report.js';
import {
  REPORT_EXPORT_PERMISSION,
  reportColumnPermission,
  reportQueryId,
} from '../../canonical-model/src/declared-report.js';
import {
  BOOKING_AVAILABILITY_CAPABILITY,
  PROGRESS_REMAINING_CAPABILITY,
  BOOKING_USAGE_CAPABILITY,
  TIME_ENTRIES_READ_CAPABILITY,
  WORK_LOG_READ_CAPABILITY,
} from '@north-star/canonical-model';
import { tellingApprovedAmount } from './approved-amount.js';
import { namingBookedNumber } from './booked-number-refusal.js';
import { namingPartnerCode } from './partner-code-refusal.js';
import { bookingOwnerUsageReadModel } from './booking-owner-usage.js';
import { createViewerGateway } from './work-log.js';
import { programAppEngines } from './program-app-acts.js';
import { appUndoEngine } from './program-app-did.js';
import { standingActs } from '../../canonical-model/src/standing-acts.js';
import type { StandingYesHost } from './standing-yes.js';
import { standingYesEngines } from './standing-yes-engines.js';
import type { SignableActs } from './standing-yes-terms.js';
import { createWorkflowAnswers } from './workflow-answers.js';
import { answerAskEngine, personAsks } from './person-asks.js';
import { sendEngine } from './send-step.js';
import { whereProgramsAre } from './programs-here.js';
import { workflowEngines } from './workflow-acts.js';
import {
  serveWorkflowClocks,
  workflowClockEngines,
} from './workflow-clock-acts.js';
import { createWorkflowClocks } from './workflow-clocks.js';
import { mayReadEngine, mayReadRestsWhole } from './workflow-engine-reads.js';
import { workflowReadsThen } from './workflow-read-then.js';
import { createTimeClockGateway, timeEntriesReadModel } from './time-clock.js';
import {
  createOpenAccountsGateway,
  type OpenAccountsRelease,
} from './open-accounts.js';
import { createDueAgainGateway } from './due-again-read.js';
import { createHeldRolesGateway } from './held-roles-read.js';
import { createOwnResultGateway } from './own-result-read.js';
import { createErasingGateway } from './erasing.js';
import { createOutsideDoorsGateway } from './outside-door.js';
import { createOutsideRecordsGateway } from './outside-records-read.js';
import './engine-readers.js';
import './workflow-source-reads.js';
import './agent-trail-read.js';
import { AgentTrail } from './agent-trail.js';
import { takeActBackEngine } from './agent-trail-action.js';
import { sayRightEngine } from './odd-right-action.js';
import './links-again-read.js';
import './booking-free-read.js';
import './time-price-question-read.js';
import './outside-doors-read.js';
import { engineQuestionsGateway } from './engine-questions.js';
import './erasing-read.js';
import './row-paper-source-read.js';
import './find-read.js';
import './file-text-place.js';
import './other-names-found.js';
import './notice-read.js';
import './files-source-read.js';
import './approval-read.js';
import './ready-to-bill-read.js';
import { buyingNeeds } from './buying-needs.js';
import { spareEngine } from './expected-misses.js';
import { expectedEngine } from './expected-needs.js';
import { takeOverEngine } from './expected-plans.js';
import { buyingOrders } from './buying-orders.js';
import './prepared-source-read.js';
import './work-log-source-read.js';
import './asked-short-read.js';
import { askedShortKeeper, type AskedShortKeeper } from './asked-short.js';
import { hearingShort } from '../../runtime/src/asked-short.js';
import { insideRecordWrite } from './record-writer-transaction.js';
import { noBillYetEngines } from './no-bill-yet-action.js';
import './no-bill-yet-read.js';
import './repeat-months-read.js';
import { figuresOfRecord } from './engine-figure-read.js';
import { createSourceListReader } from './engine-source-list.js';
import { recordChangesRead } from './record-changes-read.js';
import { recordStaysRead } from './record-tree-stays-read.js';
import { recordTreeLevels } from './record-tree-level.js';
import {
  carryInEngine,
  issueEngine,
  moveEngine,
} from './open-item-step-engines.js';
import { createRecordCodesGateway } from './record-codes.js';
import type { ReadyBeforeGateway } from '../../runtime/src/ready-before-press.js';
import { createReadyBeforeGateway, readListsWith } from './ready-before.js';
import type { RecordCodesGateway } from '../../runtime/src/record-codes.js';
import { recordCodeEngines } from './record-code-actions.js';
import { PostgresRowPapers } from './row-papers.js';
import { openLabelsEngine } from './open-labels.js';
import {
  countLineEngine,
  goToEngine,
  openCameraEngine,
} from './opening-acts.js';
import { recordFileImport } from './record-file-import.js';
import type { PaperService } from '../../runtime/src/file-lines.js';
import { paperService } from './paper-service.js';
import { recordWithLines } from './record-with-lines.js';
import { createListFiles } from './list-files.js';
import type { RecordFileImportGateway } from '../../runtime/src/record-file-import.js';
import type { RecordWithLinesGateway } from '../../runtime/src/record-with-lines.js';
import { createPressTold } from './press-told.js';
import { chargesSoFar } from './charge-so-far.js';
import { lineCostMoveEngine } from './line-cost-move.js';
import { customerAccessEngine } from './customer-access-action.js';
import { documentMarkEngine } from './document-mark-action.js';
import { documentSendReader } from './document-send.js';
import { clockInNamedEngine } from './clock-named-action.js';
import { lotEngine, lotSetupEngines } from './lot-expiry-action.js';
import { goodsOddEngines } from './goods-odd-action.js';
import { stockHoldEngines } from './stock-hold-action.js';
import { dailyStockScreens } from './daily-stock-screens.js';
import { pickSourceEngine } from './pick-source-action.js';
import { fillLinesEngine } from './line-fill-action.js';
import { copyRecordEngine } from './record-copy-action.js';
import { changeLinkEngine } from './link-change-action.js';
import { placePlanEngines } from './place-plan-engines.js';
import { fillAskedLink } from './link-change.js';
import { createLinkChangeGateway } from './link-change-gateway.js';
import { companyMoveEngines } from './company-move-step.js';
import { createCompanyMoveGateway } from './company-moves.js';
import { olderPapers, olderRights } from './older-papers.js';
import { olderPapersEngine } from './older-papers-step.js';
import { ownEquipmentEngines } from './own-equipment-step.js';
import { stockCorrectEngines } from './stock-correct-step.js';
import { ownCompanyBillEngines } from './own-company-bill-step.js';
import { ownCompanyBills as createOwnCompanyBills } from './own-company-bills.js';
import { mergeDuplicateEngine } from './record-merge-action.js';
import { createRecordMergeGateway } from './record-merge.js';
import { prepareDueEngine } from './prepare-due-action.js';
import { emailEngine } from './send-paper.js';
import { payWholeEngine } from './pay-whole-step.js';
import { settleRows, settling } from './settle-rows.js';
import {
  createStepButtonGateway,
  formReceipts,
  stepEngines,
  type StepFiles,
} from './step-engines.js';
import {
  WORKFLOW_CLOCK_PART,
  WORKFLOW_OPEN_SOURCE,
} from '../../canonical-model/src/workflow-sources.js';
import { approvalAnswerEngines } from './approval-answers.js';
import { forgetChoiceEngine } from './choice-forget.js';
import {
  firstGuess,
  LONGEST_WAIT_MS,
  type FirstGuess,
  type GuessModel,
} from './first-guess.js';
import {
  APPROVAL_SOURCES,
  APPROVALS_PROVIDER,
} from '../../canonical-model/src/approval-source.js';
import { typePartId } from '../../canonical-model/src/engine-listed-types.js';
import type { RestsAsker } from '../../runtime/src/engine-rests.js';
import { giveNumbersEngine } from './give-numbers-action.js';
import { wearEngine } from './wear-step.js';
import { writeOffEngine } from './write-off-step.js';
import { moneyMoveEngine } from './money-move-step.js';
import { companyActEngines } from './company-act-step.js';
import type { FileLists } from './file-import-lists.js';
import { createReadySetGateway, type FilePages } from './ready-set-run.js';
import { bankMatching } from './match-steps.js';
import { outsideRowsEngines } from './outside-rows-acts.js';
import { onlinePaymentBooking } from './online-payment-book.js';
import { onlinePaymentEngines } from './online-payment-steps.js';
import { onlinePayoutEngine } from './online-payout-step.js';
import { PAYMENT_SERVICES, type PaymentServices } from './payment-worker.js';
import { paperEngines } from './paper-steps.js';
import { bankLineHost } from './row-hosts.js';
import { bankBeside } from './row-bank-beside.js';
import { rowMakeEngines, typeLabel } from './row-make.js';
import type { RowRuleTrial } from '../../runtime/src/row-rule-trial.js';
import { rowRuleTrial } from './row-rule-trial.js';
import { statementEngines } from './statement-steps.js';
import { assistantActs, assistantStands } from './assistant-acts.js';
import { preparedOffers } from '../../canonical-model/src/prepared-acts.js';
import { preparedActGateway } from './prepared-act-gateway.js';
import { journalRepeatEngine } from './journal-repeat-step.js';
import { repeatingJournals } from './repeating-journals.js';
import { postJournalEngine } from './journal-post-step.js';
import { oldBooksEngine } from './old-books-step.js';
import { openingBalancesEngine } from './opening-balances-step.js';
import { putAccountEngine } from './account-put-step.js';
import { taxReturnEngines } from './tax-return-step.js';
import { turnBackEngine } from './journal-turn-back.js';
import { AgentLimitsOfPerson } from './agent-limits.js';
import {
  ownMoneyOf,
  type OwnMoney,
} from '../../canonical-model/src/approval-amount.js';
import {
  amountLabel,
  ORDER_TOTAL_LABEL,
} from '../../customization/src/move-approval-draft.js';
import { aiLimitEngines } from './ai-limits-action.js';
import { calendarEngine, CalendarOfOwner } from './calendar-action.js';
import { bulkJobEngines } from './bulk-jobs-action.js';
import { type BulkJobs, BulkJobsOfCompany } from './bulk-jobs.js';
import { gatheredCostEngines } from './gathered-cost-step.js';
import { ledgerFileEngine } from './ledger-file-action.js';
import { ledgerFileRead } from './ledger-file-read.js';
import { timeCorrectionEngine } from './time-correction-action.js';
import { timeRuleEngines } from './time-rule-actions.js';
import { workLogReadModel } from './work-log.js';
import { progressRemainingReadModel } from './progress-remaining.js';
import { bookingAvailabilityReadModel } from './booking-availability.js';
import { PostgresAddresses } from './address-geocodes.js';
import { BILLING_QUOTE_CAPABILITY } from '../../canonical-model/src/billing.js';
import { billingQuoteReadModel } from './billing-quote.js';
import {
  LedgerDocumentBrandResolver,
  companyNameFieldId,
} from './document-company-brand.js';
import type {
  DocumentScanner,
  StagedDocumentScanner,
} from './document-content.js';
import {
  PostgresDocumentGateway,
  documentPaperBindings,
  documentPermissionBindings,
  documentSendBindings,
} from './document-attachments.js';
import type { DocumentFieldAuthority } from './document-template-sources.js';
import { PostgresDocumentPublication } from './document-publication.js';
import type pg from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import type { SharedPressList } from '../../canonical-model/src/role-choices.js';
import { releaseReportOffers } from '../../canonical-model/src/release-report-offers.js';
import type { ReportCatalogSource } from '../../canonical-model/src/declared-report.js';
import {
  parseNormalizedApplicationPackageJson,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  SUPPORTED_STORAGE_TARGET_PAYLOAD_VERSIONS,
  type StorageTargetPayloadV1,
  PROJECTION_FAMILY_IDS,
  type CompileSuccess,
  type ReleaseManifestEnvelope,
} from '@north-star/compiler';
import type { ObservabilityMetrics } from '@north-star/observability';
import { monotonicMilliseconds } from '@north-star/observability';
import type { MintedUuid } from '@north-star/platform-runtime';
import {
  ruleByActor,
  whoActs,
  type TrustedRequestContext,
} from '@north-star/runtime';
import {
  type RequestRuntimeView,
  RequestRuntimeViewRefusalError,
  SUPPORTED_RUNTIME_CAPABILITIES,
  trustedContextForRequestRuntimeView,
  unsupportedRuntimeCapability,
} from '@north-star/runtime/request-runtime-view';
import {
  SemanticOperationGateway,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
  recordsPostByStep,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  SemanticQueryGateway,
  type QueryPolicyNarrowingGateway,
  type RegisteredQueryLatencyInstrumentation,
  type SemanticQueryReadModelExecutor,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  capabilityMediationAuthority,
  createRegisteredCapabilityExecutors,
  registeredCapabilityIdsFromOperationCatalog,
  type PinnedCapabilityProjection,
  type PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
  PostgresModuleRuntimeInterpreter,
  type ModuleProviderErrorMapping,
} from './module-runtime-interpreter.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';
import {
  ADDRESS_CONNECTOR_CONFIGURE_BINDING,
  PostgresCurrentPolicyGateway,
  PostgresSemanticQueryDenialRecorder,
  currentPolicyBindingsFromPermissions,
} from './current-policy.js';
import { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';
import type { ResolvedActorAttribution } from '../../platform-runtime/src/trust/contracts.js';
import { PostgresImmutableReleaseRepository } from './release-repository.js';
import {
  detachedFromReadSnapshot,
  withManyReads,
  withoutPageSnapshot,
  withoutReadSnapshot,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import { servingPointersSql } from './verified-release-generation.js';
import { VALUATION_CAPABILITY_ID } from '../../domain/src/inventory/valuation.js';
import {
  inventoryValuationReadModel,
  commercialReadModelWithStoredCost,
} from './inventory-valuation-read-model.js';
import { FULFILLMENT_CAPABILITY_ID } from './fulfillment.js';
import { withOwnCredit } from './own-credit-read.js';
import { withAccountLinkState } from './account-link-read-model.js';
import { COMMERCIAL_CAPABILITY_ID } from '../../domain/src/retired-order-bindings.js';
import { fulfillmentReadModel } from './fulfillment-read-model.js';
import { unheldAtPlace } from './stock-numbers-read.js';
import { receivingReadModel } from './receiving-read-model.js';
import { inventoryCountReadModel } from './inventory-count-read-model.js';
import { askedPaper, type PaperServices } from './asked-paper.js';
import { INVENTORY_POSTING_CAPABILITY_ID } from './inventory-posting-service.js';
import { RECEIVING_CAPABILITY_ID } from './goods-receipt.js';

/** The ID of no record, for a new line that names no record it belongs to. */
const NO_RECORD = '00000000-0000-0000-0000-000000000000';
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function composeServingGateways(
  runtimePool: pg.Pool,
  evidencePool: pg.Pool,
  runtimeContext: TrustedRequestContext,
  serving: ServingRelease,
  metrics: ObservabilityMetrics,
  options: {
    readonly providerErrorMappings: readonly ModuleProviderErrorMapping[];
    readonly writeInvariants: readonly ModuleWriteInvariantProvider[];
    readonly capabilityOperationExecutorFactories?: readonly PostgresCapabilityOperationExecutorFactory[];
    readonly approvalPool?: pg.Pool;
    readonly localDemoIdentity?: true;
    /** The pages of "Records from a file" of a release, as their lists offer
     * them (`fileImportPages`). */
    readonly filePages?: FilePages;
    readonly monotonicMilliseconds?: () => number;
    readonly reportLimits?: Partial<Omit<ReportLimits, 'deadlineMs'>>;
    readonly reportClock?: () => Date;
    /**
     * G13 fix round 2 (B3): the read ingress's query policy narrowing. The
     * query gateway hands it to the interpreter, so a rule's read of a total
     * and the get's withholding decide from this one source. Fix round 4:
     * left out, the narrowing stays UNSTATED and a rule's read of a total is
     * unreadable (fail closed); `'none'` is stated only by a deployment whose
     * configuration says it narrows nothing.
     */
    readonly queryPolicyNarrowing?: QueryPolicyNarrowingGateway | 'none';
    /**
     * TASKS-SURVIVE-2 (ruling 13): every server accepts stored (`g2.`)
     * confirmation grants. `'issue'` (S2b, a later deploy) also writes the
     * grants a page renders as rows; it needs the approval issuer pool.
     * Default `'accept'`: rendered grants stay process HMAC tokens.
     */
    readonly confirmationGrantRows?: 'accept' | 'issue';
    /** ROLE-SHARED-2: what a role's tick may write of records every company
     * shares. A test names a type of its own with it, in the database as well;
     * production never passes it and has the contacts' list, and nothing else. */
    readonly sharedPressList?: SharedPressList;
    /** BANK-LINES-1: what reads and scans a paper given to a button. */
    readonly paperServices?: PaperServices;
    /** DOOR-1: a host with no standing identity of its own reads a release as
     * the request that needs it. Absent: as `runtimeContext`. */
    readonly loadRelease?: (releaseId: MintedUuid) => Promise<ServingRelease>;
    /** DOOR-1: a host whose login may run no engine. A list is then its stored
     * records alone; the host says which columns are not there. */
    readonly storedValuesOnly?: true;
    /** MAIL-1: the app registered at Microsoft. A test hands one in; production
     * never does, so Outlook is closed. */
    readonly outlookApp?: OutlookAppName;
    /** PAY-ONLINE-1: the services payments are taken at; none ships. */
    readonly paymentServices?: PaymentServices;
  },
  documentOptions?: {
    scanner?: DocumentScanner | StagedDocumentScanner | undefined;
    scannerPool?: pg.Pool | undefined;
  },
) {
  const actorIssuer = actingIssuer();
  if (options.confirmationGrantRows === 'issue' && !options.approvalPool)
    throw new Error(
      'issuing confirmation grant rows needs the approval issuer login',
    );
  const operationMediation = capabilityMediationAuthority(
    options.capabilityOperationExecutorFactories ?? [],
    {
      store: postgresConfirmationGrantStore(runtimePool, options.approvalPool),
      issue: options.confirmationGrantRows === 'issue',
    },
  );
  const interpreter: PostgresModuleRuntimeInterpreter =
    new PostgresModuleRuntimeInterpreter(
      runtimePool,
      actorIssuer,
      options.providerErrorMappings,
      undefined,
      undefined,
      {
        capabilityFactories: options.capabilityOperationExecutorFactories ?? [],
        ...(options.reportLimits && { reportLimits: options.reportLimits }),
        ...(options.reportClock && { reportClock: options.reportClock }),
        recordFactReader: async (
          client,
          storage,
          query,
          record,
          company,
          release,
          catalog,
        ) => {
          const withStock = await readDocumentStockFacts(
            client,
            storage,
            query,
            record,
            company,
            release,
            catalog,
          );
          return readCostObjectProfitAndLoss(
            client,
            query,
            withStock,
            company,
            release,
            catalog,
          );
        },
        validationReadPolicy: async (releaseId) =>
          (await servingFor(releaseId)).policy,
        writeInvariants: options.writeInvariants,
        // LINKED-STEP S1 (A2): the serving interpreter only.
        ...(options.approvalPool && {
          linkedSteps: {
            verify:
              operationMediation.assertConfirmationGrant.bind(
                operationMediation,
              ),
            reviewedInput:
              operationMediation.reviewedInput.bind(operationMediation),
            approvalPool: options.approvalPool,
            stockRelease: async (releaseId) => {
              const release = await servingFor(releaseId);
              return {
                storage: release.storageTarget,
                storageTargetContentHash: release.storageTargetHash,
              };
            },
          },
        }),
      },
    );
  // CHANGE-ACT: a link that an action asks for.
  Object.assign(interpreter, { fillAskedLink });
  // G13 fix round 4 (B3): this composition is the interpreter's read ingress.
  // It states only the narrowing its configuration gives: never "none" by
  // default, so a composition given none (the terminal agent beside a server
  // that narrows) leaves it unstated and a rule's read of a total fails closed.
  const narrowing =
    options.queryPolicyNarrowing === 'none'
      ? undefined
      : options.queryPolicyNarrowing;
  if (options.queryPolicyNarrowing !== undefined)
    interpreter.observeQueryPolicyNarrowing(narrowing ?? null);
  const documentPublication = new PostgresDocumentPublication();
  const denialRecorder = new PostgresSemanticQueryDenialRecorder(
    runtimePool,
    actorIssuer,
    evidencePool,
  );
  // ADR-0032 §2 admits a loading treatment only above a *measured* threshold,
  // so the read ingress is composed with its measurement rather than gaining
  // one later: an uninstrumented composition would make the ladder an
  // assertion again.
  const latency = composedRegisteredQueryLatencyInstrumentation(
    metrics,
    options.monotonicMilliseconds,
  );
  const comparisonReaders = new Map(
    (options.capabilityOperationExecutorFactories ?? []).flatMap(
      ({ statedTotalPreview }) =>
        statedTotalPreview
          ? [[statedTotalPreview.entity, statedTotalPreview.read] as const]
          : [],
    ),
  );
  const engineModels = {
    [PROGRESS_REMAINING_CAPABILITY]: progressRemainingReadModel(runtimePool),
    [reportReadRegistration.capabilityId]:
      reportReadRegistration.create(runtimePool),
    [BOOKING_USAGE_CAPABILITY]: bookingOwnerUsageReadModel(runtimePool),
    // TIME-CLOCK: the Time list of one record.
    [TIME_ENTRIES_READ_CAPABILITY]: timeEntriesReadModel(runtimePool),
    // WORK-LOG: the work log of one record.
    [WORK_LOG_READ_CAPABILITY]: workLogReadModel(runtimePool),
    [BOOKING_AVAILABILITY_CAPABILITY]:
      bookingAvailabilityReadModel(runtimePool),
    [BILLING_QUOTE_CAPABILITY]: billingQuoteReadModel(runtimePool),
    [FULFILLMENT_CAPABILITY_ID]: fulfillmentReadModel(
      unheldAtPlace(runtimePool),
    ),
    [STATED_TOTAL_CAPABILITY]: (
      request: Parameters<SemanticQueryReadModelExecutor>[0],
    ) => {
      const read = comparisonReaders.get(
        request.definition.sourceEntityId.split(':entity.')[1] ?? '',
      );
      if (!read) throw new Error('No stated-total preview for this document');
      return read(request);
    },
    [COMMERCIAL_CAPABILITY_ID]: withAccountLinkState(
      runtimePool,
      commercialReadModelWithStoredCost(runtimePool),
    ),
    [VALUATION_CAPABILITY_ID]: inventoryValuationReadModel(runtimePool),
    // A receipt's lines with what each can still reverse (ORDER-PARITY).
    [RECEIVING_CAPABILITY_ID]: receivingReadModel,
    [INVENTORY_POSTING_CAPABILITY_ID]: inventoryCountReadModel,
  };
  const readModels: typeof engineModels = options.storedValuesOnly
    ? (Object.fromEntries(
        Object.keys(engineModels).map((capability) => [
          capability,
          ({ result }: Parameters<SemanticQueryReadModelExecutor>[0]) =>
            Promise.resolve(result),
        ]),
      ) as unknown as typeof engineModels)
    : engineModels;
  // Release-scoped state -- the policy bindings of a release's permissions
  // and the capability executors pinned to its id, root and projections --
  // is built per release and chosen per request by the release the request's
  // view was issued against. An activation by another process (the
  // customize command, the Customize screen) is served by the next request
  // without a restart (CUSTOMIZE).
  const policyFor = (release: ServingRelease) => {
    const bindings = releasePolicyBindings(
      release.normalizedDefinitionBytes,
      documentOptions !== undefined,
    );
    const recordTypes = bindings.flatMap(({ action, resourceId }) =>
      action === 'attach' ? [{ entityId: resourceId }] : [],
    );
    return new PostgresCurrentPolicyGateway(
      runtimePool,
      [
        ...bindings,
        // ROLE-PDF-1: bound here alone, so that nothing gives it but the tick.
        ...documentPaperBindings(recordTypes),
        // ROLE-SEND-1: the same.
        ...documentSendBindings(recordTypes),
        ADDRESS_CONNECTOR_CONFIGURE_BINDING,
        // TAX-2: the tax catalog's fixed platform permissions (0072).
        ...TAX_CATALOG_BINDINGS,
      ],
      parsePinnedOperationCatalog(
        release.projection(PROJECTION_FAMILY_IDS.operationCatalog).payload,
      ),
      undefined,
      options.sharedPressList,
    );
  };
  const bootPolicy = policyFor(serving);
  // The runtime's one read ingress: a capability executor's read-back goes
  // through it like every other read, routed by its view's release.
  const routed: { queryGateway?: SemanticQueryGateway } = {};
  const buildServing = (
    release: ServingRelease,
    policy: PostgresCurrentPolicyGateway = policyFor(release),
  ): ReleaseServing => {
    let openItems: OpenAccountsRelease | undefined;
    const openAccounts = () =>
      (openItems ??= {
        definition: parseNormalizedApplicationPackageJson(
          release.normalizedDefinitionBytes,
        ),
        storage: release.projection(PROJECTION_FAMILY_IDS.storageTarget)
          .payload as unknown as StorageTargetPayloadV1,
      });
    let reportSources: EngineSourceIndex | undefined;
    const queryGateway = new SemanticQueryGateway(
      policy,
      interpreter,
      undefined,
      narrowing,
      latency,
      denialRecorder,
      {
        ...readModels,
        // PRICES-HOME-1: the company's own types on the customer's page.
        [COMMERCIAL_CAPABILITY_ID]: withOwnCredit(
          runtimePool,
          policy,
          openAccounts,
          readModels[COMMERCIAL_CAPABILITY_ID],
        ),
      },
      () => (reportSources ??= engineSourceIndex(openAccounts().definition)),
    );
    const capabilityExecutors = createRegisteredCapabilityExecutors(
      options.capabilityOperationExecutorFactories ?? [],
      // The parsed catalog also holds what is derived from it (MARK-SENT-1).
      registeredCapabilityIdsFromOperationCatalog({
        operations: parsePinnedOperationCatalog(
          release.projection(PROJECTION_FAMILY_IDS.operationCatalog).payload,
        ),
      }),
      Object.freeze({
        actorIssuer,
        currentInstant: () => new Date().toISOString(),
        pool: runtimePool,
        verifyConfirmation:
          operationMediation.assertConfirmationGrant.bind(operationMediation),
        ...(options.approvalPool ? { approvalPool: options.approvalPool } : {}),
        projection: release.projection,
        queryGateway: routed.queryGateway ?? queryGateway,
        policy,
        unfilteredQueries: options.queryPolicyNarrowing === 'none',
        releaseContentHash: release.releaseRoot,
        releaseId: release.releaseId,
        raisedCreate: interpreter.executeRaisedCreate.bind(interpreter),
      }),
    );
    let queries: CompanyQueryDesign | undefined;
    let acts: ReturnType<typeof assistantStands> | undefined;
    let preparing: ReturnType<typeof preparedOffers> | undefined;
    let signable: SignableActs | undefined;
    const money = new Map<string, readonly NamedOwnMoney[]>();
    return Object.freeze({
      /** CODE-READ-1: walked once for a release, when somebody first asks. */
      companyQueries: () =>
        (queries ??= companyQueryDesign(openAccounts().definition)),
      /** SAY-ENTRY-1: the same, for the acts the assistant may do. */
      assistantStands: () =>
        (acts ??= assistantStands(openAccounts().definition)),
      /** STANDING-YES-1: and those a workflow may prepare. */
      preparedOffers: () =>
        (preparing ??= preparedOffers(openAccounts().definition)),
      /** STANDING-YES-1: what an owner may sign for, and on what each right is. */
      standingActs: () =>
        (signable ??= {
          acts: standingActs(openAccounts().definition),
          resources: new Map(
            releasePolicyBindings(release.normalizedDefinitionBytes, false).map(
              ({ permissionId, resourceId }) => [permissionId, resourceId],
            ),
          ),
        }),
      /** AI-BASE-1: worked out for a type once, when somebody first asks. */
      ownMoney: (entityId: string): readonly NamedOwnMoney[] => {
        const known = money.get(entityId);
        if (known) return known;
        const { definition } = openAccounts();
        const found = ownMoneyOf(definition as never, entityId).map((one) => ({
          ...one,
          label:
            one.amount.kind === 'orderTotal'
              ? ORDER_TOTAL_LABEL
              : amountLabel(definition, one.id),
        }));
        money.set(entityId, found);
        return found;
      },
      operationGateway: new SemanticOperationGateway(
        policy,
        interpreter,
        operationMediation,
        undefined,
        documentOptions
          ? [...capabilityExecutors, documentPublication]
          : capabilityExecutors,
        options.sharedPressList,
      ),
      policy,
      queryGateway,
      openItems: openAccounts,
      storageTargetHash: release.projection(PROJECTION_FAMILY_IDS.storageTarget)
        .contentHash,
      storageTarget: release.projection(PROJECTION_FAMILY_IDS.storageTarget)
        .payload as unknown as StorageTargetPayloadV1,
      documentFields: documentOptions
        ? new Map(
            parseNormalizedApplicationPackageJson(
              release.normalizedDefinitionBytes,
            ).fields.flatMap((field) =>
              field.lifecycle === 'active'
                ? [
                    [
                      field.fieldId,
                      {
                        classification: field.classification,
                        fieldKind: field.fieldType.kind,
                        ...(field.presence === 'required' && {
                          required: true as const,
                        }),
                        ...(field.fieldType.kind === 'moneyFieldType' && {
                          currencyCode: field.fieldType.currencyCode,
                        }),
                      },
                    ] as const,
                  ]
                : [],
            ),
          )
        : null,
      storage: (() => {
        if (!documentOptions) return null;
        const payload = release.projection(
          PROJECTION_FAMILY_IDS.storageTarget,
        ).payload;
        return typeof payload === 'object' &&
          payload !== null &&
          'schemaVersion' in payload &&
          SUPPORTED_STORAGE_TARGET_PAYLOAD_VERSIONS.some(
            (version) => version === payload.schemaVersion,
          )
          ? (payload as unknown as StorageTargetPayloadV1)
          : null;
      })(),
    });
  };
  const servingFor = releaseServingRoute(
    (releaseId) =>
      options.loadRelease
        ? options.loadRelease(releaseId as MintedUuid)
        : loadServingRelease(
            runtimePool,
            runtimeContext,
            releaseId as MintedUuid,
          ),
    (release) => buildServing(release),
  );
  const policy = bootPolicy;
  const queryGateway = new ReleaseRoutingQueryGateway(servingFor, policy);
  routed.queryGateway = queryGateway;
  servingFor.publish(serving.releaseId, buildServing(serving, bootPolicy));
  // ASKED-SHORT-1: what a press asked for and was not to be had.
  const askedShort = askedShortKeeper(runtimePool, () => queryGateway);
  const operationGateway = new ReleaseRoutingOperationGateway(
    servingFor,
    policy,
    operationMediation,
    askedShort,
  );
  operationGateway.guessesFrom(firstGuess({ operationGateway, queryGateway }));
  const approvals = new PostgresMoveApprovalService(
    runtimePool,
    queryGateway,
    policy,
    (view, entityId, recordId) =>
      operationGateway.mayTouchRecord(
        view as Parameters<typeof operationGateway.mayTouchRecord>[0],
        entityId,
        recordId,
      ),
  );
  /**
   * A request as this person may read it. LOOKUP-KEEP-1: a proposed value of a
   * field the record's own page withholds from them is withheld here as well,
   * by the same question; one that cannot be answered withholds it.
   */
  const asRead = (
    view: RequestRuntimeView,
    requests: readonly RecordApprovalRequest[],
  ) =>
    Promise.all(
      requests.map(withoutHiddenValues).map(async (request) => {
        const named = Object.keys(proposedValues(request));
        if (!named.length) return request;
        // READ-SCOPE-1: judged in the company of the record.
        const companies = request.companyId ? [request.companyId] : [];
        const [withheld, hidden] = await Promise.all([
          fieldsWithheldFrom(policy, view, named, undefined, companies),
          fieldsHiddenFromRoles(policy, view, named, companies),
        ]).catch(() => [guardedFieldIds(view), named] as const);
        const kept = named.filter((id) => hidden.includes(id));
        return {
          ...withoutWithheldValues(request, withheld),
          ...(kept.length ? { hiddenFromRole: kept } : {}),
        };
      }),
    );
  /**
   * LOOSE-ENDS-271: whether a record that is still to be made would be one
   * this person may see, where their role sees only its own: it names them in
   * the same link, stands in a place of theirs where that passes down, or, for
   * a line, belongs to a record of theirs.
   */
  const makesOwn = async (
    view: RequestRuntimeView,
    entityId: string,
    companyId: string | null | undefined,
    input: Readonly<Record<string, unknown>>,
  ): Promise<boolean> => {
    const mine = roleReadsOfView(view).filter(
      (one) => one.entityId === entityId && one.own,
    );
    if (!mine.length) return true;
    const links = isRecord(input.relations) ? input.relations : {};
    for (const parent of new Set(
      mine.flatMap(({ own }) => own!.parentRelationId ?? []),
    )) {
      const target = ownedLinkTarget(view, parent);
      const id = links[parent];
      if (
        !target ||
        !(await operationGateway.mayTouchRecord(
          view as Parameters<typeof operationGateway.mayTouchRecord>[0],
          target,
          typeof id === 'string' ? id : NO_RECORD,
        ))
      )
        return false;
    }
    const read = pinnedRecordReadQuery(view, entityId);
    if (!read) return false;
    const start = await queryGateway.previewOwnStart(
      view as Parameters<typeof queryGateway.previewOwnStart>[0],
      read.queryId,
      companyId ? [companyId] : [],
    );
    if (!start) return true;
    if (start.recordId === null) return false;
    for (const rule of start.rules) {
      if (rule.relationId && links[rule.relationId] === start.recordId)
        continue;
      let theirs = false;
      for (const { relationId, from } of rule.tree?.links ?? []) {
        const place = from === entityId ? links[relationId] : undefined;
        theirs ||=
          typeof place === 'string' &&
          (await operationGateway.placeIsOwn(
            view as Parameters<typeof operationGateway.placeIsOwn>[0],
            rule,
            relationId,
            place,
          ));
      }
      if (!theirs) return false;
    }
    return true;
  };
  const recordApprovals: RecordApprovalGateway = {
    async submit(view, operationId, input, companyId, describe) {
      const context = trustedContextForRequestRuntimeView(view);
      if (isRecord(input.patch))
        return approvals.proposeChange(view, context, {
          operationId,
          ...(companyId ? { companyId } : {}),
          input: input as Parameters<
            typeof approvals.proposeChange
          >[2]['input'],
        });
      const asked = {
        ...(input as Omit<
          Parameters<typeof approvals.request>[2],
          'operationId'
        >),
        operationId,
        ...(companyId ? { companyId } : {}),
      };
      // STEPS-2: a list that posts is approved with its figures. They come from
      // the server's own rehearsal under the asker's rights, never from what
      // was sent; a list that cannot be done now is not asked for either.
      const definition = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((operation) => operation.operationId === operationId);
      const figures =
        definition?.effect.kind === 'transitionStateEffect' &&
        postsWhatItMakes(definition.effect.linkedSteps)
          ? (
              await operationGateway.prepareMoveReview(
                view as Parameters<
                  typeof operationGateway.prepareMoveReview
                >[0],
                operationMediation.issueInvocation(
                  view as Parameters<
                    typeof operationGateway.prepareMoveReview
                  >[0],
                  'UI',
                ),
                operationId,
                asked.recordId,
                companyId ?? '',
                undefined,
                describe,
              )
            ).asks
          : undefined;
      return approvals.request(view, context, asked, figures);
    },
    stepsNeeded: (view, operationId, recordId, companyId) =>
      approvals.stepsNeeded(view, trustedContextForRequestRuntimeView(view), {
        operationId,
        recordId,
        ...(companyId ? { companyId } : {}),
      }),
    stepsOf: (view, operationId, recordId, companyId) =>
      approvals.stepsOf(view, trustedContextForRequestRuntimeView(view), {
        operationId,
        recordId,
        ...(companyId ? { companyId } : {}),
      }),
    linesOver: (view, operationId, recordId, companyId) =>
      approvals.linesOver(view, trustedContextForRequestRuntimeView(view), {
        operationId,
        recordId,
        ...(companyId ? { companyId } : {}),
      }),
    // LABOUR-COST-1 (owner ruling 5): a list shown to a person never carries
    // the staged values of a record that person may not read.
    async worklist(view, except, only) {
      return asRead(
        view,
        await approvals.worklist(
          view,
          trustedContextForRequestRuntimeView(view),
          null,
          except,
          only,
        ),
      );
    },
    takenBack: async (view, record) =>
      approvals.takenBack(
        view,
        trustedContextForRequestRuntimeView(view),
        record,
        (await servingFor(view.release.releaseId)).storageTarget,
      ),
    async history(view, record) {
      return asRead(
        view,
        await approvals.worklist(
          view,
          trustedContextForRequestRuntimeView(view),
          record,
        ),
      );
    },
    async readStep(view, { operationId, companyId, input }) {
      const effect = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((operation) => operation.operationId === operationId)?.effect;
      if (!isRecord(input)) return { input };
      if (
        effect &&
        'entity' in effect &&
        effect.kind !== 'createRecordEffect' &&
        typeof input.recordId === 'string' &&
        !(await operationGateway.mayTouchRecord(
          view as Parameters<typeof operationGateway.mayTouchRecord>[0],
          effect.entity.targetId,
          input.recordId,
        ))
      )
        return null;
      // LOOSE-ENDS-271: one that is still to be made is asked whose it will be.
      if (
        effect &&
        'entity' in effect &&
        effect.kind === 'createRecordEffect' &&
        !(await makesOwn(view, effect.entity.targetId, companyId, input))
      )
        return null;
      const held = new Set<string>();
      const read: Record<string, unknown> = { ...input };
      // The values stand under `patch`, `values` or `arguments`, or bare.
      for (const [key, values] of [['', input], ...Object.entries(input)]) {
        if (!isRecord(values)) continue;
        const named = Object.keys(values);
        const hidden = await fieldsWithheldFrom(
          policy,
          view,
          named,
          undefined,
          companyId ? [companyId] : [],
        ).catch(() => guardedFieldIds(view));
        const kept = named.filter((id) => !hidden.has(id));
        if (kept.length === named.length) continue;
        named.filter((id) => hidden.has(id)).forEach((id) => held.add(id));
        if (key === '')
          named.filter((id) => hidden.has(id)).forEach((id) => delete read[id]);
        else
          read[key as string] = Object.fromEntries(
            kept.map((id) => [id, values[id]]),
          );
      }
      return {
        input: read,
        ...(held.size ? { withheldFieldIds: [...held] } : {}),
      };
    },
    async decide(view, approvalId, decision, reason) {
      const context = trustedContextForRequestRuntimeView(view);
      // However many wait for them, one is read.
      const [item] = await approvals.worklist(
        view,
        context,
        null,
        undefined,
        approvalId,
      );
      if (!item) return 'notDecidable';
      // BATCH-250A (review M2, ruling): approving what you may not read
      // defeats the approval. Closed code, for changes and moves alike,
      // before anything is applied as the approver.
      if (decision === 'APPROVED' && item.valuesHidden)
        return item.readRefused === 'policy'
          ? 'readRequired'
          : item.readRefused === 'undeclared'
            ? 'readUndeclared'
            : 'readUnavailable';
      // LOOKUP-KEEP-1: nor what the card says is not shown to them.
      if (
        decision === 'APPROVED' &&
        (await asRead(view, [item])).some((read) => read.withheldFieldIds)
      )
        return 'valueHidden';
      if (item.kind === 'change' && decision === 'APPROVED') {
        const confirmed =
          parsePinnedOperationCatalog(view.projections.operation.payload).find(
            (operation) => operation.operationId === item.operationId,
          )?.confirmation === 'humanRequired';
        const applied = await approvals.applyChange(
          view,
          context,
          { ...item, reason },
          (operationId, input, key) =>
            operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: key,
                confirmationGrant: confirmed
                  ? operationMediation.issueOrdinaryGrant(
                      view,
                      operationId,
                      input,
                    )
                  : null,
              },
              operationMediation.issueInvocation(view, 'UI'),
            ),
        );
        return applied.outcome;
      }
      if (decision === 'APPROVED' && item.amountHidden)
        return item.amountUnread === 'otherForm'
          ? 'stale'
          : item.amountUnread === 'missing'
            ? 'amountMissing'
            : item.amountUnread
              ? 'amountUnavailable'
              : 'amountReadRequired';
      if (decision === 'APPROVED' && item.viewerDecidedBefore)
        return 'sameDecider';
      return approvals.decide(view, context, {
        ...item,
        decision,
        reason,
        ...(item.kind === 'move' && item.input
          ? { arguments: item.input }
          : {}),
      });
    },
  };
  const addresses = new PostgresAddresses(
    runtimePool,
    queryGateway,
    servingFor,
    options.localDemoIdentity === true,
  );
  const documents = documentOptions
    ? new PostgresDocumentGateway(
        runtimePool,
        queryGateway,
        servingFor,
        documentOptions.scanner,
        documentOptions.scannerPool,
        documentPublication,
        operationGateway,
        operationMediation,
        new LedgerDocumentBrandResolver(queryGateway),
        // Made further down: asked only when a paper is made.
        { codesOf: (...asked) => recordCodes.codesOf(...asked) },
        new PostgresRowPapers(
          runtimePool,
          queryGateway,
          servingFor,
          new LedgerDocumentBrandResolver(queryGateway),
          actorIssuer,
        ),
      )
    : null;
  const companyCivilDays = (
    view: RequestRuntimeView,
    company: string,
    instant: Date,
    offsets: readonly number[],
  ): Promise<CompanyCivilDays> =>
    withTrustedRequestRead(
      runtimePool,
      trustedContextForRequestRuntimeView(view),
      (client, snapshot) => {
        const read = () =>
          readCompanyCivilDays(client, company, instant, offsets);
        return snapshot ? read() : withModuleRuntimeRole(client, read);
      },
      MODULE_RUNTIME_READ_ROLE,
    );
  /** A page's queries live as long as its view: one person, one request. */
  const queryPages = new WeakMap<object, ReturnType<typeof companyQueriesOf>>();
  // The composition's word: the local demo holds no customer's login.
  const companyCodeHere = options.localDemoIdentity === true;
  /**
   * CODE-READ-1: the company's own queries, for one request of one person. What
   * a page asks through it is read and run once, and ends with the request.
   */
  const companyQueries = async (
    view: Parameters<typeof companyQueriesOf>[0]['view'],
    /** Test seam: replaces one isolated run. */
    options: LogicBlockOptions = {},
  ) => {
    const known = options.execute ? undefined : queryPages.get(view);
    if (known) return known;
    const serving = await servingFor(view.release.releaseId);
    const page = companyQueriesOf({
      ...options,
      pool: runtimePool,
      view,
      gateway: queryGateway,
      design: serving.companyQueries(),
      ask: (company) =>
        restsAsker(
          { gateway: queryGateway, policy: serving.policy },
          view,
          company,
        ),
      storage: () => serving.storageTarget,
      here: companyCodeHere,
    });
    if (!options.execute) queryPages.set(view, page);
    return page;
  };
  answerCompanyQueriesOf(queryGateway, companyQueries as never);
  /** AI-BASE-1: the amounts of money of a type that a limit of the AI may go by. */
  const ownMoney = async (view: RequestRuntimeView) =>
    (await servingFor(view.release.releaseId)).ownMoney;
  // TIME-CLOCK (A1): the person's own clock. Its own entry point beside the
  // operation gateway, not a skip of the gateway's authorization.
  const timeClock = createTimeClockGateway({
    pool: runtimePool,
    actorIssuer,
    policy: async (view) => (await servingFor(view.release.releaseId)).policy,
    queryGateway,
  });
  const viewer = createViewerGateway(runtimePool);
  const openAccounts = createOpenAccountsGateway({
    pool: runtimePool,
    queryGateway,
    release: async (releaseId) => (await servingFor(releaseId)).openItems(),
  });
  const dueAgain = createDueAgainGateway({
    pool: runtimePool,
    queryGateway,
    storage: async (releaseId) => (await servingFor(releaseId)).storage,
  });
  /** Whether a person may do each of these acts there: what an engine tells of
   * them is told to nobody else. */
  const mayDo: NonNullable<RestsAsker['mayDo']> = async (
    view,
    operationIds,
    company,
  ) => {
    for (const one of operationIds)
      if (
        (await operationGateway.previewTaskEligibility(
          view,
          [one],
          company,
        )) !== 'eligible'
      )
        return false;
    return true;
  };
  // ADOPT-1: what the list of older papers rests on, asked for its act too.
  const askWithActs = async (view: RequestRuntimeView, company: string) =>
    restsAsker(
      {
        gateway: queryGateway,
        policy: (await servingFor(view.release.releaseId)).policy,
        mayDo,
      },
      view,
      company,
    );
  // SMART-LIST-1: lists whose rows an engine gives.
  const sourceLists = createSourceListReader({
    pool: runtimePool,
    queryGateway,
    mayDo,
    policy: async (view) => (await servingFor(view.release.releaseId)).policy,
    storage: async (releaseId) => (await servingFor(releaseId)).storage,
    // Whoever is no person (an AI employee, work with nobody present, an app)
    // is asked live at every read.
    together: (view, rights, remaining) => {
      const context = trustedContextForRequestRuntimeView(view);
      return whoActs(context).kind === 'person'
        ? withManyReads(runtimePool, rights, remaining)
        : rights();
    },
    // Built below; a page asks only once all of this stands.
    acts: (kind) => engines.of(kind),
    beside: {
      [WORKFLOW_OPEN_SOURCE]: async (view, company, partIds) => ({
        untold: 0,
        elsewhere:
          (await workflowAnswers.open(view)).rows.filter(
            (one) =>
              one.company !== company ||
              !partIds.includes(
                one.record?.recordTypeId ?? WORKFLOW_CLOCK_PART,
              ),
          ).length +
          (
            await personAsks(runtimePool, view)
              .waiting()
              .then(({ questions, messages }) => [
                ...questions.rows,
                ...messages.rows,
              ])
          ).filter((one) => one.company !== company).length,
      }),
      [ISSUED_BEFORE_SOURCE]: async (view, company) => {
        const rights = await olderRights(
          view,
          await askWithActs(view, company),
        );
        return {
          untold: rights
            ? (await olderPapers(runtimePool, view, company, rights.mayRead))
                .unseen
            : 0,
          elsewhere: 0,
        };
      },
      // The same worklist and right as the record's page asks.
      [APPROVAL_SOURCES.waiting]: (view, company, partIds) =>
        approvals.outsideList(view, trustedContextForRequestRuntimeView(view), {
          company,
          types: [
            ...new Set(
              approvalBindings(view).map(({ record_type }) => record_type),
            ),
          ].filter((type) =>
            partIds.includes(typePartId(APPROVALS_PROVIDER, type)),
          ),
        }),
    },
  });
  // OUTSIDE-1: what a view of “Show outside” shows, for staff who look at it.
  const outsideRecords = createOutsideRecordsGateway({
    pool: runtimePool,
    queryGateway,
    policy: async (view) => (await servingFor(view.release.releaseId)).policy,
    storage: async (releaseId) => (await servingFor(releaseId)).storage,
  });
  const outsideDoors = createOutsideDoorsGateway(runtimePool);
  const erasing = createErasingGateway(runtimePool);
  queryGateway.listSourcesWith(sourceLists);
  const readyBefore: ReadyBeforeGateway = createReadyBeforeGateway(runtimePool);
  // CLOSE-LIST-1: a press asks the same lists, on its own connection.
  readListsWith(runtimePool, {
    queryGateway,
    mayDo,
    policy: async (view) => (await servingFor(view.release.releaseId)).policy,
    // Not `storage`: that is there only where files are set up, and a press asks
    // everywhere.
    storage: async (releaseId) => (await servingFor(releaseId)).storageTarget,
  });
  // RECORD-PARTS-1: what engines work out about one record, for its page.
  const figuresRead = figuresOfRecord({
    pool: runtimePool,
    queryGateway,
    mayDo,
    policy: async (view) => (await servingFor(view.release.releaseId)).policy,
    storage: async (releaseId) => (await servingFor(releaseId)).storage,
  });
  // OUTSIDE-1-B1: “Try it”, on a page of the company's own.
  const engineQuestions = engineQuestionsGateway({
    pool: runtimePool,
    queryGateway,
    mayDo,
    policy: async (view) => (await servingFor(view.release.releaseId)).policy,
  });
  // FIRST-PAGE-1: which roles a person holds.
  const heldRoles = createHeldRolesGateway(runtimePool);
  const ownResult = createOwnResultGateway(runtimePool, queryGateway);
  // HISTORY-1: who changed what on a record, where its type asks for it.
  const recordChanges = recordChangesRead({
    pool: runtimePool,
    queryGateway,
    storage: async (releaseId) => (await servingFor(releaseId)).storage,
  });
  // RECORD-TREE-4: what stood in a record and where it stood, by its trees.
  const recordStays = recordStaysRead({
    pool: runtimePool,
    queryGateway,
    storage: async (releaseId) => (await servingFor(releaseId)).storage,
  });
  // RECORD-TREE-3: what stands under a record, a level at a time.
  const recordTrees = recordTreeLevels({
    pool: runtimePool,
    queryGateway,
    policy,
    storage: async (releaseId) => (await servingFor(releaseId)).storageTarget,
  });
  // SCAN-1: which record a barcode, a QR code or a tag belongs to.
  const recordCodes: RecordCodesGateway = createRecordCodesGateway({
    pool: runtimePool,
    queries: queryGateway,
    operations: operationGateway,
  });
  // IMPORT-FILE-1: a list takes a file of records. The key binds what a person
  // was shown to what they confirm; each host has its own.
  /** BOOKS-START-1: its lists, once jobs are open here. */
  let fileLists: FileLists | null = null;
  let filesOfButtons: StepFiles | null = null;
  const fileImports = (
    key: Buffer,
    field?: RecordFileImportGateway['field'],
    /** EXCEL-IN-1: where jobs are open. */
    jobs?: BulkJobs | null,
  ): RecordFileImportGateway => {
    const gateway = recordFileImport(
      runtimePool,
      operationGateway,
      queryGateway,
      operationMediation,
      policy,
      {
        key,
        engines,
        ...(field && { field }),
        ...(jobs && { jobs: { bulk: jobs, withLines } }),
        // Not `storage`: that is there only where files are set up.
        storage: async (releaseId) =>
          (await servingFor(releaseId)).storageTarget,
      },
    );
    fileLists ??= gateway.lists;
    if (gateway.jobs) filesOfButtons = gateway.jobs;
    return gateway;
  };
  // LINES-AT-ONCE-1: a record with its lines from given values, in one press.
  const withLines: RecordWithLinesGateway = recordWithLines(
    runtimePool,
    operationGateway,
    queryGateway,
    operationMediation,
    randomBytes(32),
  );
  // LOST-UNIT-2: who was faster, and which roles may.
  const pressTold = createPressTold({
    pool: runtimePool,
    queryGateway,
    storage: async (releaseId) => (await servingFor(releaseId)).storage,
  });
  // MERGE-RECORDS-1: the duplicate's own archive, with where it leads.
  const recordMerges = createRecordMergeGateway({
    pool: runtimePool,
    operationGateway,
    mediation: operationMediation,
    queryGateway,
    release: async (releaseId) => (await servingFor(releaseId)).openItems(),
    actorIssuer,
    approvalPool: options.approvalPool,
    storageHash: async (releaseId) =>
      (await servingFor(releaseId)).storageTargetHash,
    charges: chargesSoFar(runtimePool, queryGateway),
  });
  // INTERCO-STOCK-1: goods go from one of your own companies to another.
  const stockActs: Parameters<typeof createCompanyMoveGateway>[0] = {
    pool: runtimePool,
    operationGateway,
    mediation: operationMediation,
    queryGateway,
    storage: async (releaseId) => {
      const serving = await servingFor(releaseId);
      return {
        target: serving.storageTarget,
        contentHash: serving.storageTargetHash,
      };
    },
    actorIssuer,
    approvalPool: options.approvalPool,
  };
  const companyMoves = createCompanyMoveGateway(stockActs);
  // LINK-SET-LATER S3: a link of a saved record goes to another one.
  const linkChanges = createLinkChangeGateway({
    pool: runtimePool,
    operationGateway,
    mediation: operationMediation,
    queryGateway,
    // Not `storage`: that is there only where files are set up, and the page
    // would offer a change it then always refuses (ONE-SHOP-ROLE-1).
    storage: async (releaseId) => (await servingFor(releaseId)).storageTarget,
  });
  // INTERCO-BILL-1: an invoice to one of your own companies becomes its bill.
  const ownCompanyBills = createOwnCompanyBills(
    runtimePool,
    policy,
    queryGateway,
    operationGateway,
    operationMediation,
  );
  // TOGETHER-1: the statements of several companies, for whatever lists them.
  const companiesTogether = createCompaniesTogetherGateway({
    pool: runtimePool,
    readBetween: (view, companies, links) =>
      ownCompanyBills.readBetween(view, companies, links),
    linkedOwed: (view, seller, buyer, ...days) =>
      ownCompanyBills.owedOnDay(view, openAccounts, seller, buyer, ...days),
  });
  answerTogetherOf(runtimePool, companiesTogether);
  // CODE-FLOW-1: a person answers what a company's own workflow proposes.
  const restsAskerOf = async (releaseId: string) => ({
    gateway: queryGateway,
    policy: (await servingFor(releaseId)).policy,
  });
  const preparedActs = preparedActGateway({
    offers: async (releaseId) => (await servingFor(releaseId)).preparedOffers(),
    engines: () => engines,
    operationGateway,
  });
  const workflowAnswers = createWorkflowAnswers({
    engineActs: preparedActs,
    pool: runtimePool,
    operations: operationGateway,
    mediation: operationMediation,
    queries: queryGateway,
    mayReadEngine: async (view, id, company) =>
      mayReadEngine(
        await restsAskerOf(view.release.releaseId),
        view,
        id,
        company,
      ),
    mayReadThen: workflowReadsThen(runtimePool, (view) =>
      restsAskerOf(view.release.releaseId),
    ),
    readStep: async (view, step) =>
      (await recordApprovals.readStep!(view as never, step)) ?? null,
  });
  const workflowClocks = serveWorkflowClocks(
    runtimePool,
    createWorkflowClocks(runtimePool),
  );
  // BUTTON-ACTS-1: every engine whose acts a company may put behind a button of
  // its own; the catalogue says what each is, this list only hands it over.
  const receipts = formReceipts(runtimePool);
  // BANK-LINES-1: where a file of a button is held: with the jobs of files, so it
  // is open where they are.
  const heldFiles = (): StepFiles | null => filesOfButtons;
  // Named, for the types this package gives out.
  const papers: PaperService = paperService(
    runtimePool,
    queryGateway,
    withLines,
  );
  const paper = options.paperServices
    ? askedPaper(options.paperServices)
    : null;
  const ledgerFiles = ledgerFileRead(runtimePool, queryGateway);
  const acting = { operationGateway, mediation: operationMediation, receipts };
  const expiringLots = dailyStockScreens(runtimePool, queryGateway);
  const marking = {
    ...acting,
    companyCivilDays,
    queryGateway,
    sends: documentSendReader(runtimePool, queryGateway),
  };
  const emailing = {
    ...acting,
    pool: runtimePool,
    queryGateway,
    documents,
    senderOf: companySenderReader(runtimePool),
  };
  const codeEngines = recordCodeEngines({ codes: recordCodes, queryGateway });
  const matching = bankMatching({
    ...acting,
    pool: runtimePool,
    queryGateway,
    policy,
  });
  const repeats = repeatingJournals(
    runtimePool,
    policy,
    queryGateway,
    operationGateway,
    operationMediation,
  );
  const rowMaking = rowMakeEngines({
    ...acting,
    pool: runtimePool,
    queryGateway,
    rowsOf: sourceLists.rowsOfRecord,
    hosts: [
      bankLineHost({
        ...acting,
        pool: runtimePool,
        beside: bankBeside({
          pool: runtimePool,
          policy,
          queryGateway,
          typeLabel,
        }),
      }),
    ],
    reverses: () => engines.of('turnBack'),
    limitsNow: (view, company) =>
      new AgentLimitsOfPerson(
        runtimePool,
        trustedContextForRequestRuntimeView(view),
        company,
      ).list(),
  });
  const engines = stepEngines(
    [
      ...approvalAnswerEngines({
        pool: runtimePool,
        approvals: recordApprovals,
        queryGateway,
        operationGateway,
        landing: (view, documents) =>
          recordMerges.landing(view as never, documents),
      }),
      ...whereProgramsAre(workflowAnswers.here, [
        ...workflowEngines(workflowAnswers, preparedActs),
        ...workflowClockEngines(workflowClocks),
      ]),
      answerAskEngine(runtimePool, queryGateway),
      // AI-SEND-1: the local demo only, as the list the messages stand in.
      ...(options.localDemoIdentity
        ? [sendEngine({ pool: runtimePool, queryGateway, actorIssuer })]
        : []),
      ...programAppEngines({ pool: runtimePool }),
      ...standingYesEngines({
        pool: runtimePool,
        stands: (view, act, company) =>
          operationGateway.actStands(view as never, act, company),
        signable: async (releaseId) =>
          (await servingFor(releaseId)).standingActs(),
      }),
      appUndoEngine({ ...acting, pool: runtimePool, queryGateway }),
      lineCostMoveEngine({ ...acting, pool: runtimePool, queryGateway }),
      mergeDuplicateEngine({ merges: recordMerges, queryGateway, receipts }),
      lotEngine('dateLot', { lots: expiringLots, queryGateway }),
      lotEngine('allowExpiredLot', { lots: expiringLots, queryGateway }),
      ...lotSetupEngines({ lots: expiringLots, queryGateway }),
      pickSourceEngine({ stock: expiringLots }),
      ...stockHoldEngines({ pool: runtimePool, queryGateway }),
      ...goodsOddEngines({ ...acting, pool: runtimePool, queryGateway }),
      customerAccessEngine(documents),
      documentMarkEngine('markSent', marking),
      documentMarkEngine('takeBackSent', marking),
      clockInNamedEngine({ ...acting, queryGateway }),
      fillLinesEngine({
        ...acting,
        queryGateway,
        storage: async (releaseId) =>
          (await servingFor(releaseId)).storageTarget,
      }),
      copyRecordEngine({
        operationGateway,
        queryGateway,
        records: withLines,
        readTogether: (work) => withManyReads(runtimePool, work),
      }),
      changeLinkEngine({
        ...acting,
        pool: runtimePool,
        links: linkChanges,
        queryGateway,
        storage: async (releaseId) =>
          (await servingFor(releaseId)).storageTarget,
      }),
      ...placePlanEngines({
        ...acting,
        pool: runtimePool,
        links: linkChanges,
        queryGateway,
        mayRead: async (view, rests, company) =>
          mayReadRestsWhole(
            await restsAskerOf(view.release.releaseId),
            view,
            [rests],
            company,
          ),
      }),
      timeCorrectionEngine('correct', { ...acting, queryGateway }),
      timeCorrectionEngine('remove', { ...acting, queryGateway }),
      ...timeRuleEngines({
        ...acting,
        pool: runtimePool,
        policy,
        queryGateway,
      }),
      giveNumbersEngine({
        ...acting,
        pool: runtimePool,
        policy,
        release: async (releaseId) => (await servingFor(releaseId)).openItems(),
      }),
      ...companyMoveEngines({ moves: companyMoves, queryGateway }),
      ...ownEquipmentEngines(stockActs),
      ...stockCorrectEngines({ ...stockActs, operationGateway, receipts }),
      // ADOPT-1: the local demo only; closed in the real sign-in until it is agreed.
      ...(options.localDemoIdentity
        ? [
            olderPapersEngine({
              pool: runtimePool,
              queryGateway,
              actorIssuer,
              approvalPool: options.approvalPool,
              ask: askWithActs,
            }),
          ]
        : []),
      ...ownCompanyBillEngines({ bills: ownCompanyBills, queryGateway }),
      ...noBillYetEngines({
        ...acting,
        pool: runtimePool,
        policy,
        queryGateway,
      }),
      ...codeEngines,
      forgetChoiceEngine({
        pool: runtimePool,
        queryGateway,
        operationGateway,
        ask: async (view, company) =>
          restsAsker(
            {
              gateway: queryGateway,
              policy: (await servingFor(view.release.releaseId)).policy,
            },
            view,
            company,
          ),
        storage: async (releaseId) =>
          (await servingFor(releaseId)).storageTarget,
      }),
      goToEngine(runtimePool, queryGateway),
      countLineEngine(queryGateway, recordCodes),
      openCameraEngine,
      openLabelsEngine({
        codes: recordCodes,
        documents,
        // A row is called alike, whatever is done with it.
        called: codeEngines.find(({ kind }) => kind === 'makeCode')!.called!,
      }),
      prepareDueEngine(
        runtimePool,
        queryGateway,
        operationGateway,
        operationMediation,
      ),
      emailEngine('emailPaper', emailing),
      emailEngine('sendReminder', emailing),
      ...mailboxEngines({
        pool: runtimePool,
        queryGateway,
        ...(options.outlookApp && { outlook: options.outlookApp }),
      }),
      ...buyingNeeds(
        runtimePool,
        buyingOrders(
          runtimePool,
          queryGateway,
          operationGateway,
          operationMediation,
        ),
        queryGateway,
        operationGateway,
      ).engines(),
      ...[expectedEngine, spareEngine, takeOverEngine].map((engine) =>
        engine(runtimePool, queryGateway, operationGateway, operationMediation),
      ),
      settleRows(
        runtimePool,
        policy,
        queryGateway,
        operationGateway,
        operationMediation,
      ),
      payWholeEngine({
        ...acting,
        pool: runtimePool,
        settles: settling(
          runtimePool,
          policy,
          queryGateway,
          operationGateway,
          operationMediation,
        ),
      }),
      // IMPORT-BOOKS-1: what may follow on a record a row made.
      carryInEngine({
        ...acting,
        pool: runtimePool,
        openAccounts,
        queryGateway,
      }),
      issueEngine({ ...acting, pool: runtimePool }),
      ledgerFileEngine({ files: ledgerFiles, queryGateway }),
      calendarEngine(
        (view, companyId) =>
          new CalendarOfOwner(
            runtimePool,
            trustedContextForRequestRuntimeView(view),
            companyId,
          ),
      ),
      // AI-BASE-1: the local demo only, as the runs they are about.
      ...(options.localDemoIdentity
        ? aiLimitEngines(
            (view, companyId) =>
              new AgentLimitsOfPerson(
                runtimePool,
                trustedContextForRequestRuntimeView(view),
                companyId,
              ),
            async (view) => (await servingFor(view.release.releaseId)).ownMoney,
          )
        : []),
      // BULK-1: where the jobs are.
      ...(options.localDemoIdentity
        ? bulkJobEngines((view, companyId) => {
            const person = trustedContextForRequestRuntimeView(view);
            const jobs = new BulkJobsOfCompany(runtimePool, person, companyId);
            return {
              list: () => jobs.list(),
              stop: (jobId) => jobs.stop(jobId),
              mayChange: () =>
                new AgentLimitsOfPerson(
                  runtimePool,
                  person,
                  companyId,
                ).mayChange(),
            };
          })
        : []),
      moveEngine({ ...acting, pool: runtimePool }),
      turnBackEngine({ ...acting, pool: runtimePool, queryGateway }),
      postJournalEngine({ ...acting, pool: runtimePool }),
      openingBalancesEngine({ ...acting, pool: runtimePool }),
      oldBooksEngine({ ...acting, pool: runtimePool }),
      putAccountEngine({ ...acting, pool: runtimePool, queryGateway }),
      // BOOKS-PROOF-1: an act of the assistant, by the step that takes it back.
      takeActBackEngine({
        ...acting,
        trail: new AgentTrail(runtimePool),
        queryGateway,
        engineOf: (kind) => engines.of(kind),
      }),
      journalRepeatEngine({ repeats, pool: runtimePool, actorIssuer }),
      // EXPLAIN-1: a row of the odd entries that is right.
      sayRightEngine({ ...acting, rowsOfSource: sourceLists.rowsOfRecord }),
      moneyMoveEngine({ ...acting, pool: runtimePool, queryGateway }),
      ...companyActEngines({
        ...acting,
        pool: runtimePool,
        queryGateway,
        rowsOfRecord: sourceLists.rowsOfRecord,
        readyBefore,
      }),
      ...matching.engines,
      ...paperEngines({ operationGateway, pool: runtimePool, queryGateway }),
      ...outsideRowsEngines({ pool: runtimePool }),
      ...onlinePaymentEngines({
        pool: runtimePool,
        queryGateway,
        services: options.paymentServices ?? PAYMENT_SERVICES,
        companyCivilDays,
      }),
      ...onlinePaymentBooking({ ...acting, pool: runtimePool, queryGateway }),
      onlinePayoutEngine({ ...acting, pool: runtimePool, queryGateway }),
      ...rowMaking.engines,
      ...statementEngines({
        ...acting,
        pool: runtimePool,
        queryGateway,
        files: heldFiles,
        papers: paper !== null,
      }),
      writeOffEngine({ ...acting, pool: runtimePool, queryGateway }),
      wearEngine({ ...acting, pool: runtimePool, queryGateway }),
      ...taxReturnEngines({ ...acting, pool: runtimePool, queryGateway }),
      ...gatheredCostEngines({ ...acting, pool: runtimePool }),
    ],
    (view, kind, company) =>
      operationGateway.actStands(view as never, kind, company),
  );
  const stepButtons = createStepButtonGateway({
    receipts,
    operationGateway,
    queryGateway,
    engines,
    rowsOfRecord: sourceLists.rowsOfRecord,
    files: heldFiles,
    paper,
  });
  // BOOKS-START-1: ready-made sets that ask and act.
  const readySets = createReadySetGateway({
    pool: runtimePool,
    engines,
    queryGateway,
    rowsOfSource: sourceLists.rowsOfRecord,
    anyOfSource: sourceLists.anyOf,
    lists: () => fileLists,
    ...(options.filePages && { filePages: options.filePages }),
    definition: async (releaseId) =>
      (await servingFor(releaseId)).openItems()
        .definition as VersionedNormalizedApplicationPackage,
  });
  return {
    readySets,
    workflowAnswers,
    // STANDING-YES-1: the same pool, so that an act and its yes are one transaction.
    standingYesHost: {
      pool: runtimePool,
      operationGateway,
      operationMediation,
      policy: new PostgresCurrentPolicyGateway(runtimePool, []),
      prepared: preparedActs,
      signable: async (releaseId: string) =>
        (await servingFor(releaseId)).standingActs(),
    } satisfies StandingYesHost,
    repeats,
    // SAY-ENTRY-1: the local demo only, until its own opening is agreed.
    assistantActs: options.localDemoIdentity
      ? assistantActs({
          stands: async (releaseId) =>
            (await servingFor(releaseId)).assistantStands(),
          engines,
          receipts,
          operationGateway,
        })
      : undefined,
    companyCivilDays,
    companyQueries,
    ownMoney,
    policy,
    timeClock,
    viewer,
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
    recordCodes,
    readyBefore,
    fileImports,
    recordWithLines: withLines,
    listFiles: createListFiles(runtimePool, operationGateway, {
      queries: queryGateway,
      policy,
      storage: async (releaseId) => (await servingFor(releaseId)).storageTarget,
    }),
    askedShort,
    papers,
    pressTold,
    recordMerges,
    companyMoves,
    linkChanges,
    ownCompanyBills,
    companiesTogether,
    engines,
    ledgerFiles,
    stepButtons,
    // BANK-MATCH-1: called by nobody; what may start it waits for the owner.
    matchItself: matching.itself,
    bookRowsItself: rowMaking.itself,
    figuresOfRecord: figuresRead,
    engineQuestions,
    rowsOfRecord: sourceLists.rowsOfRecord,
    // BANK-RULES-1: what a rule would have done, before anybody agrees to it.
    ruleTrial: rowRuleTrial({
      pool: runtimePool,
      rowsOf: sourceLists.rowsOfRecord,
    }) satisfies RowRuleTrial,
    operationGateway,
    queryGateway,
    recordApprovals,
    operationMediation,
    addresses,
    recordTemplates: new PostgresRecordTemplateLibrary(runtimePool),
    documents,
  };
}
/** One release as the serving runtime needs it, from the lineage or the database. */
export interface ServingRelease {
  readonly normalizedDefinitionBytes: Uint8Array;
  readonly projection: (familyId: string) => PinnedCapabilityProjection;
  readonly releaseManifest: ReleaseManifestEnvelope;
  readonly releaseId: MintedUuid;
  readonly releaseRoot: string;
}

/** AI-BASE-1: with what the pages call it. */
export type NamedOwnMoney = OwnMoney & { readonly label: string };

interface ReleaseServing {
  readonly documentFields: ReadonlyMap<string, DocumentFieldAuthority> | null;
  readonly storage: StorageTargetPayloadV1 | null;
  readonly openItems: () => OpenAccountsRelease;
  readonly companyQueries: () => CompanyQueryDesign;
  readonly assistantStands: () => ReturnType<typeof assistantStands>;
  readonly preparedOffers: () => ReturnType<typeof preparedOffers>;
  readonly standingActs: () => SignableActs;
  readonly ownMoney: (entityId: string) => readonly NamedOwnMoney[];
  readonly storageTargetHash: string;
  /** DELIVER-UNIT-1: the plan as stored, which the stock kernel compares. */
  readonly storageTarget: StorageTargetPayloadV1;
  readonly operationGateway: SemanticOperationGateway;
  readonly policy: PostgresCurrentPolicyGateway;
  readonly queryGateway: SemanticQueryGateway;
}

// The request-view registry covers request projections. Whole releases also
// carry these platform projections, whose declared capabilities are at v1.
const servingRuntimeCapabilities = {
  ...SUPPORTED_RUNTIME_CAPABILITIES,
  [PROJECTION_FAMILY_IDS.policyReferences]: {
    capabilityId: 'northstar.runtime:capability.policy-references',
    maximumSupportedVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.reporting]: {
    capabilityId: 'northstar.runtime:capability.reporting-projection',
    maximumSupportedVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.storageTarget]: {
    capabilityId: 'northstar.runtime:capability.storage-target',
    maximumSupportedVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.storageTransition]: {
    capabilityId: 'northstar.runtime:capability.storage-transition',
    maximumSupportedVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.verificationPlan]: {
    capabilityId: 'northstar.runtime:capability.verification-plan',
    maximumSupportedVersion: 1,
  },
};

export class UnsupportedReleaseRuntimeCapabilityError extends RequestRuntimeViewRefusalError {
  constructor(releaseId: MintedUuid, reason: string) {
    super('UNSUPPORTED_RUNTIME_CAPABILITY');
    this.message = `release ${releaseId}: ${reason}`;
  }
}

export function assertServingRuntimeCapabilities(
  releaseId: MintedUuid,
  manifest: Pick<ReleaseManifestEnvelope, 'projections'>,
): void {
  for (const { familyId, requiredRuntimeCapability } of manifest.projections) {
    const unsupported = unsupportedRuntimeCapability(
      familyId,
      requiredRuntimeCapability,
      servingRuntimeCapabilities,
    );
    if (unsupported !== null) {
      throw new UnsupportedReleaseRuntimeCapabilityError(
        releaseId,
        unsupported,
      );
    }
  }
}

/** A registered release read back from its immutable rows. */
export async function loadServingRelease(
  pool: pg.Pool,
  context: TrustedRequestContext,
  releaseId: MintedUuid,
): Promise<ServingRelease> {
  const repository = new PostgresImmutableReleaseRepository(pool);
  const persisted = await repository.getTenantRelease(context, releaseId);
  if (!persisted) {
    throw new Error(`release ${releaseId} is not registered for serving`);
  }
  const revision = await repository.getAppPackageRevision(
    context,
    persisted.release.appPackageRevisionId,
  );
  if (!revision) {
    throw new Error(`release ${releaseId} has no visible package revision`);
  }
  const manifest = persisted.artifacts.find(
    (artifact) =>
      artifact.artifactKind === 'releaseManifest' &&
      artifact.contentHash === persisted.release.contentHash,
  );
  if (!manifest) {
    throw new Error(`release ${releaseId} has no release manifest artifact`);
  }
  const releaseManifest = JSON.parse(
    new TextDecoder().decode(manifest.canonicalBytes),
  ) as ReleaseManifestEnvelope;
  assertServingRuntimeCapabilities(releaseId, releaseManifest);
  const compiled = {
    bundle: {
      artifacts: persisted.artifacts.map((artifact) => ({
        ...artifact,
        kind: 'contentAddressedArtifact' as const,
      })),
      releaseManifest,
    },
    releaseRoot: persisted.release.contentHash,
  } as unknown as CompileSuccess;
  return Object.freeze({
    normalizedDefinitionBytes: revision.desiredState,
    projection: (familyId: string) => projectionBinding(compiled, familyId),
    releaseId,
    releaseManifest,
    releaseRoot: persisted.release.contentHash,
  });
}

/**
 * Each release's serving gateways, built once: at once when loaded, else the
 * one pending load every request waits on. The load runs detached from any
 * page's read snapshot and turn (SPEED-1): it is shared, so it must never
 * queue behind one page's work.
 */
export function releaseServingRoute<TRelease, TServing>(
  load: (releaseId: string) => Promise<TRelease>,
  build: (release: TRelease) => TServing,
): ((releaseId: string) => TServing | Promise<TServing>) & {
  publish(releaseId: string, serving: TServing): void;
} {
  const pending = new Map<string, Promise<TServing>>();
  const loaded = new Map<string, TServing>();
  const route = (releaseId: string): TServing | Promise<TServing> => {
    const ready = loaded.get(releaseId);
    if (ready !== undefined) return ready;
    const known = pending.get(releaseId);
    if (known) return known;
    const loading = detachedFromReadSnapshot(() => load(releaseId)).then(
      (release) => {
        const serving = build(release);
        loaded.set(releaseId, serving);
        return serving;
      },
    );
    pending.set(releaseId, loading);
    loading.catch(() => pending.delete(releaseId));
    return loading;
  };
  return Object.assign(route, {
    publish(releaseId: string, serving: TServing) {
      loaded.set(releaseId, serving);
    },
  });
}

/** A release's serving gateways: at once when loaded, else a pending load. */
type RouteServing = (
  releaseId: string,
) => ReleaseServing | Promise<ReleaseServing>;

/**
 * Await a release that is still loading only outside the page's read
 * snapshot (SPEED-1 S9): its loader needs a connection, which a page holding
 * one while it waits could starve.
 */
async function routed(serving: ReleaseServing | Promise<ReleaseServing>) {
  return serving instanceof Promise
    ? withoutReadSnapshot(() => serving)
    : serving;
}

function viewReleaseId(view: unknown): string | null {
  const release = isRecord(view) ? view.release : null;
  return isRecord(release) && typeof release.releaseId === 'string'
    ? release.releaseId
    : null;
}

/**
 * The read ingress of the composed runtime: each request is answered by the
 * gateway built for the release its view was issued against.
 */
export class ReleaseRoutingQueryGateway extends SemanticQueryGateway {
  readonly #route: RouteServing;
  readonly #fallback: SemanticQueryGateway;
  #sources: Parameters<SemanticQueryGateway['listSourcesWith']>[0] | undefined;

  constructor(route: RouteServing, policy: PostgresCurrentPolicyGateway) {
    super(policy);
    this.#route = route;
    this.#fallback = new SemanticQueryGateway(policy);
  }

  override async invoke(
    ...args: Parameters<SemanticQueryGateway['invoke']>
  ): ReturnType<SemanticQueryGateway['invoke']> {
    return (await this.#gateway(args[0])).invoke(...args);
  }

  override async previewReport(
    ...args: Parameters<SemanticQueryGateway['previewReport']>
  ): ReturnType<SemanticQueryGateway['previewReport']> {
    return (await this.#gateway(args[0])).previewReport(...args);
  }
  override async sourceReport(
    ...args: Parameters<SemanticQueryGateway['sourceReport']>
  ): ReturnType<SemanticQueryGateway['sourceReport']> {
    return (await this.#gateway(args[0])).sourceReport(...args);
  }
  override async restsStand(
    ...args: Parameters<SemanticQueryGateway['restsStand']>
  ): ReturnType<SemanticQueryGateway['restsStand']> {
    return (await this.#gateway(args[0])).restsStand(...args);
  }
  override async mayOpenReport(
    ...args: Parameters<SemanticQueryGateway['mayOpenReport']>
  ): ReturnType<SemanticQueryGateway['mayOpenReport']> {
    return (await this.#gateway(args[0])).mayOpenReport(...args);
  }
  override async authorizeReportBody(
    ...args: Parameters<SemanticQueryGateway['authorizeReportBody']>
  ): ReturnType<SemanticQueryGateway['authorizeReportBody']> {
    return (await this.#gateway(args[0])).authorizeReportBody(...args);
  }
  override async authorizeOpenItemDetail(
    ...args: Parameters<SemanticQueryGateway['authorizeOpenItemDetail']>
  ): ReturnType<SemanticQueryGateway['authorizeOpenItemDetail']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.authorizeOpenItemDetail(...args));
  }

  override async authorizeOpenItemLedger(
    ...args: Parameters<SemanticQueryGateway['authorizeOpenItemLedger']>
  ): ReturnType<SemanticQueryGateway['authorizeOpenItemLedger']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.authorizeOpenItemLedger(...args));
  }

  override async authorizeWholeTypes(
    ...args: Parameters<SemanticQueryGateway['authorizeWholeTypes']>
  ): ReturnType<SemanticQueryGateway['authorizeWholeTypes']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.authorizeWholeTypes(...args));
  }

  override async authorizeOwnOrWholeType(
    ...args: Parameters<SemanticQueryGateway['authorizeOwnOrWholeType']>
  ): ReturnType<SemanticQueryGateway['authorizeOwnOrWholeType']> {
    const gateway = await this.#gateway(args[0]);
    // The rights of one source are asked together (`withManyReads`).
    return withoutPageSnapshot(() => gateway.authorizeOwnOrWholeType(...args));
  }

  override async invokeOpenItemDetail(
    ...args: Parameters<SemanticQueryGateway['invokeOpenItemDetail']>
  ): ReturnType<SemanticQueryGateway['invokeOpenItemDetail']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.invokeOpenItemDetail(...args));
  }
  override async invokeGrouped(
    ...args: Parameters<SemanticQueryGateway['invokeGrouped']>
  ): ReturnType<SemanticQueryGateway['invokeGrouped']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.invokeGrouped(...args));
  }
  override async invokeReportRecords(
    ...args: Parameters<SemanticQueryGateway['invokeReportRecords']>
  ): ReturnType<SemanticQueryGateway['invokeReportRecords']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.invokeReportRecords(...args));
  }

  /** BOOKS-ASK-1: like a report, asked of the release the view names. */
  override async invokeSource(
    ...args: Parameters<SemanticQueryGateway['invokeSource']>
  ): ReturnType<SemanticQueryGateway['invokeSource']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.invokeSource(...args));
  }
  override async askableSources(
    ...args: Parameters<SemanticQueryGateway['askableSources']>
  ): ReturnType<SemanticQueryGateway['askableSources']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.askableSources(...args));
  }
  override async seesSource(
    ...args: Parameters<SemanticQueryGateway['seesSource']>
  ): ReturnType<SemanticQueryGateway['seesSource']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.seesSource(...args));
  }
  override async describeSource(
    ...args: Parameters<SemanticQueryGateway['describeSource']>
  ): ReturnType<SemanticQueryGateway['describeSource']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.describeSource(...args));
  }

  override async invokeAggregate(
    ...args: Parameters<SemanticQueryGateway['invokeAggregate']>
  ): ReturnType<SemanticQueryGateway['invokeAggregate']> {
    return (await this.#gateway(args[0])).invokeAggregate(...args);
  }

  /** What an engine's rows rest on is asked of the release the view names. */
  override askRests(
    ...args: Parameters<SemanticQueryGateway['askRests']>
  ): ReturnType<SemanticQueryGateway['askRests']> {
    let asked:
      Promise<ReturnType<SemanticQueryGateway['askRests']>> | undefined;
    // One asker for all of a request's questions: the same list is asked once.
    return async (rests) =>
      (
        await (asked ??= this.#gateway(args[0]).then((gateway) =>
          gateway.askRests(...args),
        ))
      )(rests);
  }

  // SHARED-NAMES-1: asked of the release the view names, like the read itself.
  /** ROLE-CHOICES-1: asked of the release the view pins, as the names are. */
  override async previewSharedRecord(
    ...args: Parameters<SemanticQueryGateway['previewSharedRecord']>
  ): ReturnType<SemanticQueryGateway['previewSharedRecord']> {
    return (await this.#gateway(args[0])).previewSharedRecord(...args);
  }

  override async previewNamesOnly(
    ...args: Parameters<SemanticQueryGateway['previewNamesOnly']>
  ): ReturnType<SemanticQueryGateway['previewNamesOnly']> {
    return (await this.#gateway(args[0])).previewNamesOnly(...args);
  }

  // COST-HIDDEN-1: the same.
  override async previewWithheldFields(
    ...args: Parameters<SemanticQueryGateway['previewWithheldFields']>
  ): ReturnType<SemanticQueryGateway['previewWithheldFields']> {
    return (await this.#gateway(args[0])).previewWithheldFields(...args);
  }

  // SMALL-CURES-1: the same.
  override async previewListFigures(
    ...args: Parameters<SemanticQueryGateway['previewListFigures']>
  ): ReturnType<SemanticQueryGateway['previewListFigures']> {
    return (await this.#gateway(args[0])).previewListFigures(...args);
  }

  // CODE-FLOW-1: the same.
  override async previewWithheldTotals(
    ...args: Parameters<SemanticQueryGateway['previewWithheldTotals']>
  ): ReturnType<SemanticQueryGateway['previewWithheldTotals']> {
    return (await this.#gateway(args[0])).previewWithheldTotals(...args);
  }

  // READ-SCOPE-1: the same.
  // SMART-LIST-1: one reader for every release; it goes by the view it is given.
  override listSourcesWith(
    ...args: Parameters<SemanticQueryGateway['listSourcesWith']>
  ): void {
    this.#sources = args[0];
  }

  override async previewFigures(
    ...args: Parameters<SemanticQueryGateway['previewFigures']>
  ): ReturnType<SemanticQueryGateway['previewFigures']> {
    return (await this.#gateway(args[0])).previewFigures(...args);
  }

  override async previewSourceColumns(
    ...args: Parameters<SemanticQueryGateway['previewSourceColumns']>
  ): ReturnType<SemanticQueryGateway['previewSourceColumns']> {
    return (await this.#gateway(args[0])).previewSourceColumns(...args);
  }

  override async previewSourceOpens(
    ...args: Parameters<SemanticQueryGateway['previewSourceOpens']>
  ): ReturnType<SemanticQueryGateway['previewSourceOpens']> {
    return (await this.#gateway(args[0])).previewSourceOpens(...args);
  }

  override async countSource(
    ...args: Parameters<SemanticQueryGateway['countSource']>
  ): ReturnType<SemanticQueryGateway['countSource']> {
    return (await this.#gateway(args[0])).countSource(...args);
  }

  override async previewOwnRecordsOnly(
    ...args: Parameters<SemanticQueryGateway['previewOwnRecordsOnly']>
  ): ReturnType<SemanticQueryGateway['previewOwnRecordsOnly']> {
    return (await this.#gateway(args[0])).previewOwnRecordsOnly(...args);
  }

  override async previewOwnStart(
    ...args: Parameters<SemanticQueryGateway['previewOwnStart']>
  ): ReturnType<SemanticQueryGateway['previewOwnStart']> {
    return (await this.#gateway(args[0])).previewOwnStart(...args);
  }

  override async previewEligibility(
    ...args: Parameters<SemanticQueryGateway['previewEligibility']>
  ): ReturnType<SemanticQueryGateway['previewEligibility']> {
    return (await this.#gateway(args[0])).previewEligibility(...args);
  }

  async #gateway(view: unknown): Promise<SemanticQueryGateway> {
    const releaseId = viewReleaseId(view);
    // A malformed view is refused by the gateway's own view assertion.
    if (!releaseId) return this.#fallback;
    const { queryGateway } = await routed(this.#route(releaseId));
    if (this.#sources) queryGateway.listSourcesWith(this.#sources);
    return queryGateway;
  }
}

/** The write ingress, routed the same way. */
export class ReleaseRoutingOperationGateway extends SemanticOperationGateway {
  readonly #route: RouteServing;
  readonly #fallback: SemanticOperationGateway;

  constructor(
    route: RouteServing,
    policy: PostgresCurrentPolicyGateway,
    mediation: SemanticOperationMediationAuthority,
    private readonly askedShort?: AskedShortKeeper,
  ) {
    super(policy, undefined, mediation);
    this.#route = route;
    this.#fallback = new SemanticOperationGateway(policy, undefined, mediation);
  }

  override async reviewUse(
    ...args: Parameters<SemanticOperationGateway['reviewUse']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.reviewUse(...args));
  }

  override async reviewWorth(
    ...args: Parameters<SemanticOperationGateway['reviewWorth']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.reviewWorth(...args));
  }

  override async prepareIssueConfirmation(
    ...args: Parameters<SemanticOperationGateway['prepareIssueConfirmation']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.prepareIssueConfirmation(...args));
  }

  // BILL-ACCOUNT-1: the accounts lines may say, routed the same way.
  override async lineAccountOffers(
    ...args: Parameters<SemanticOperationGateway['lineAccountOffers']>
  ): ReturnType<SemanticOperationGateway['lineAccountOffers']> {
    return (await this.#gateway(args[0])).lineAccountOffers(...args);
  }

  override async fieldChoices(
    ...args: Parameters<SemanticOperationGateway['fieldChoices']>
  ): ReturnType<SemanticOperationGateway['fieldChoices']> {
    return (await this.#gateway(args[0])).fieldChoices(...args);
  }

  override async lineAccountsToChoose(
    ...args: Parameters<SemanticOperationGateway['lineAccountsToChoose']>
  ): ReturnType<SemanticOperationGateway['lineAccountsToChoose']> {
    return (await this.#gateway(args[0])).lineAccountsToChoose(...args);
  }

  // LINKED-STEP S1: a move review is routed by the release its view names.
  override async prepareMoveReview(
    ...args: Parameters<SemanticOperationGateway['prepareMoveReview']>
  ): ReturnType<SemanticOperationGateway['prepareMoveReview']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.prepareMoveReview(...args));
  }

  // READ-SCOPE-1: whose record a request is about, routed the same way.
  override async mayTouchRecord(
    ...args: Parameters<SemanticOperationGateway['mayTouchRecord']>
  ): ReturnType<SemanticOperationGateway['mayTouchRecord']> {
    return (await this.#gateway(args[0])).mayTouchRecord(...args);
  }

  // RECORD-TREE-6: whether a place is theirs, routed the same way.
  override async placeIsOwn(
    ...args: Parameters<SemanticOperationGateway['placeIsOwn']>
  ): ReturnType<SemanticOperationGateway['placeIsOwn']> {
    return (await this.#gateway(args[0])).placeIsOwn(...args);
  }

  // BOOKING-EDGES-1: what a move warns of, routed the same way.
  override async previewMoveWarnings(
    ...args: Parameters<SemanticOperationGateway['previewMoveWarnings']>
  ): ReturnType<SemanticOperationGateway['previewMoveWarnings']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewMoveWarnings(...args));
  }

  // CURRENCY-1: what a posting step books at home, routed the same way.
  override async previewRuleWorth(
    ...args: Parameters<SemanticOperationGateway['previewRuleWorth']>
  ): ReturnType<SemanticOperationGateway['previewRuleWorth']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewRuleWorth(...args));
  }

  // CREDIT-LIMIT-2: the figures of a yes over the limit, routed the same way.
  override async previewCreditFigures(
    ...args: Parameters<SemanticOperationGateway['previewCreditFigures']>
  ): ReturnType<SemanticOperationGateway['previewCreditFigures']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewCreditFigures(...args));
  }

  // OUTSIDE-1-A4: the words before a yes, routed the same way.
  override async previewWords(
    ...args: Parameters<SemanticOperationGateway['previewWords']>
  ): ReturnType<SemanticOperationGateway['previewWords']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewWords(...args));
  }

  // RECORD-FOLLOWS-1: what a press does to what follows, routed the same way.
  override async previewFollows(
    ...args: Parameters<SemanticOperationGateway['previewFollows']>
  ): ReturnType<SemanticOperationGateway['previewFollows']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewFollows(...args));
  }

  // SHOP-PLAN-2: edits confirmed together, routed the same way.
  override async invokeAll(
    ...args: Parameters<SemanticOperationGateway['invokeAll']>
  ): ReturnType<SemanticOperationGateway['invokeAll']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.invokeAll(...args));
  }

  // LINES-FOLLOW-1: what goes back when a line is lowered, routed the same way.
  override async previewLinePutBack(
    ...args: Parameters<SemanticOperationGateway['previewLinePutBack']>
  ): ReturnType<SemanticOperationGateway['previewLinePutBack']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewLinePutBack(...args));
  }

  // JOB-RIGHT-1: what a move will be refused for, routed the same way.
  override async previewMoveStop(
    ...args: Parameters<SemanticOperationGateway['previewMoveStop']>
  ): ReturnType<SemanticOperationGateway['previewMoveStop']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewMoveStop(...args));
  }

  // STEPS-2, S1: what a record's own presses posted, routed the same way.
  override async readStepPostings(
    ...args: Parameters<SemanticOperationGateway['readStepPostings']>
  ) {
    // The page's snapshot ends only where there can be something to read.
    if (!recordsPostByStep(args[0], args[1])) return [];
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.readStepPostings(...args));
  }

  // OUTSIDE-1-A2: what an action still needs, as it stands now.
  override async whatIsNeeded(
    ...args: Parameters<SemanticOperationGateway['whatIsNeeded']>
  ): ReturnType<SemanticOperationGateway['whatIsNeeded']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.whatIsNeeded(...args));
  }

  // LINKED-STEP S1: the linked record's runs, routed the same way.
  override async readLinkedStepRuns(
    ...args: Parameters<SemanticOperationGateway['readLinkedStepRuns']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.readLinkedStepRuns(...args));
  }

  override async previewEligibility(
    ...args: Parameters<SemanticOperationGateway['previewEligibility']>
  ): ReturnType<SemanticOperationGateway['previewEligibility']> {
    return (await this.#gateway(args[0])).previewEligibility(...args);
  }

  // PARTS-1. Ask the selected release before comparing a proposed value
  // with a field that is absent there. Use the same current rights as a save.
  override async hiddenRecordInputs(
    ...args: Parameters<SemanticOperationGateway['hiddenRecordInputs']>
  ): ReturnType<SemanticOperationGateway['hiddenRecordInputs']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.hiddenRecordInputs(...args));
  }

  // LINK-START-1: read as the write would read it, never from a page snapshot.
  override async suggestLinks(
    ...args: Parameters<SemanticOperationGateway['suggestLinks']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.suggestLinks(...args));
  }

  override async suggestStarts(
    ...args: Parameters<SemanticOperationGateway['suggestStarts']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.suggestStarts(...args));
  }

  override async proposeChoices(
    ...args: Parameters<SemanticOperationGateway['proposeChoices']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.proposeChoices(...args));
  }

  /** FIRST-GUESS-1: who makes the guesses; without a model there are none. */
  #guesses: FirstGuess | undefined;
  guessesFrom(guesses: FirstGuess): void {
    this.#guesses = guesses;
  }
  /** The model of this server, each call counted by whoever hands it in. */
  guessWith(model: GuessModel | null, waitMs = LONGEST_WAIT_MS): void {
    Object.assign(this.#guesses!, { model, waitMs });
  }

  override async guessAsks(
    ...args: Parameters<SemanticOperationGateway['guessAsks']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.guessAsks(...args));
  }

  override async guessStarts(
    ...args: Parameters<SemanticOperationGateway['guessStarts']>
  ) {
    return this.#guesses?.starts(...args) ?? super.guessStarts(...args);
  }

  override async guessChoices(
    ...args: Parameters<SemanticOperationGateway['guessChoices']>
  ) {
    return this.#guesses?.choices(...args) ?? super.guessChoices(...args);
  }

  override async askChoicesTogether(
    ...args: Parameters<SemanticOperationGateway['askChoicesTogether']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.askChoicesTogether(...args));
  }

  override async previewLineFill(
    ...args: Parameters<SemanticOperationGateway['previewLineFill']>
  ) {
    return (await this.#gateway(args[0])).previewLineFill(...args);
  }

  /** UNIT-STOCK-2: a review read, live like an issue's (never a page snapshot). */
  override async previewExchangeStage(
    ...args: Parameters<SemanticOperationGateway['previewExchangeStage']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewExchangeStage(...args));
  }
  /** EXCHANGE-ASKS-1: read live, like the stage beside it. */
  override async previewExchangeAsks(
    ...args: Parameters<SemanticOperationGateway['previewExchangeAsks']>
  ): ReturnType<SemanticOperationGateway['previewExchangeAsks']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewExchangeAsks(...args));
  }
  // GOING-OUT-1: what stands now, never as an older page read it.
  override async previewGoingOut(
    ...args: Parameters<SemanticOperationGateway['previewGoingOut']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewGoingOut(...args));
  }
  override async previewUnpaid(
    ...args: Parameters<SemanticOperationGateway['previewUnpaid']>
  ): ReturnType<SemanticOperationGateway['previewUnpaid']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewUnpaid(...args));
  }
  override async previewUnitStock(
    ...args: Parameters<SemanticOperationGateway['previewUnitStock']>
  ) {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewUnitStock(...args));
  }

  // RENTAL-FORMS-1: a preview runs a step's own write path and rolls it back,
  // so, as an invocation, it runs outside the page's read snapshot.
  override async previewTaskStep(
    ...args: Parameters<SemanticOperationGateway['previewTaskStep']>
  ): ReturnType<SemanticOperationGateway['previewTaskStep']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.previewTaskStep(...args));
  }

  override async showsFiguresFirst(
    ...args: Parameters<SemanticOperationGateway['showsFiguresFirst']>
  ): ReturnType<SemanticOperationGateway['showsFiguresFirst']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() => gateway.showsFiguresFirst(...args));
  }

  override async previewTaskEligibility(
    ...args: Parameters<SemanticOperationGateway['previewTaskEligibility']>
  ): ReturnType<SemanticOperationGateway['previewTaskEligibility']> {
    return (await this.#gateway(args[0])).previewTaskEligibility(...args);
  }

  override async mayByRight(
    ...args: Parameters<SemanticOperationGateway['mayByRight']>
  ): ReturnType<SemanticOperationGateway['mayByRight']> {
    return (await this.#gateway(args[0])).mayByRight(...args);
  }

  override async actStands(
    ...args: Parameters<SemanticOperationGateway['actStands']>
  ): ReturnType<SemanticOperationGateway['actStands']> {
    return (await this.#gateway(args[0])).actStands(...args);
  }

  override async previewTickEligibility(
    ...args: Parameters<SemanticOperationGateway['previewTickEligibility']>
  ): ReturnType<SemanticOperationGateway['previewTickEligibility']> {
    return (await this.#gateway(args[0])).previewTickEligibility(...args);
  }

  override async previewTickPress(
    ...args: Parameters<SemanticOperationGateway['previewTickPress']>
  ): ReturnType<SemanticOperationGateway['previewTickPress']> {
    return (await this.#gateway(args[0])).previewTickPress(...args);
  }

  /**
   * An invocation runs outside any page read snapshot (SPEED-1 S1, ADR-0071
   * rule 3): every decision it makes -- its own, a capability's preflight and
   * read-back -- is read live, and its writes and read-back never meet a
   * snapshot's epoch check.
   */
  override async invoke(
    ...args: Parameters<SemanticOperationGateway['invoke']>
  ): ReturnType<SemanticOperationGateway['invoke']> {
    // The release is routed first, outside the invocation's turn: a sibling
    // read may be loading it, and the turn must not wait on that load.
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() =>
      this.#naming(args[0], () => gateway.invoke(...args), args[1]),
    );
  }

  /** CREDIT-PART-1: several confirmed operations, routed as one. */
  override async invokeTogether(
    ...args: Parameters<SemanticOperationGateway['invokeTogether']>
  ): ReturnType<SemanticOperationGateway['invokeTogether']> {
    const gateway = await this.#gateway(args[0]);
    return withoutReadSnapshot(() =>
      this.#naming(args[0], () => gateway.invokeTogether(...args)),
    );
  }

  /** BOOKED-NUMBER-1: a booked number's refusal says which booking keeps it. */
  async #naming<T>(
    view: unknown,
    press: () => Promise<T>,
    asked?: unknown,
  ): Promise<T> {
    const input = isRecord(asked) && isRecord(asked.input) ? asked.input : {};
    try {
      // ASKED-SHORT-1: kept once the press is undone, and never waited for. A
      // step of a larger press is that press's to tell; a trial asks nothing.
      return await (this.askedShort && !insideRecordWrite()
        ? hearingShort(press, (asks) => {
            this.askedShort!.keep(
              view as RequestRuntimeView,
              asks,
              typeof input.recordId === 'string' ? input.recordId : undefined,
            );
          })
        : press());
    } catch (error) {
      const releaseId = viewReleaseId(view);
      if (!releaseId) throw error;
      const { queryGateway } = await routed(this.#route(releaseId));
      const reader = view as RequestRuntimeView;
      // APPROVED-AMOUNT-1: and what was approved, to who may read the amount.
      throw await tellingApprovedAmount(
        queryGateway,
        reader,
        await namingPartnerCode(
          queryGateway,
          reader,
          await namingBookedNumber(queryGateway, reader, error),
        ),
      );
    }
  }

  async #gateway(view: unknown): Promise<SemanticOperationGateway> {
    const releaseId = viewReleaseId(view);
    return releaseId
      ? (await routed(this.#route(releaseId))).operationGateway
      : this.#fallback;
  }
}

/**
 * The instrumentation the composition installs on the read ingress — exported
 * so a gate can drive the real object across an ADR-0032 boundary instead of
 * re-implementing it and testing the copy.
 */
export function composedRegisteredQueryLatencyInstrumentation(
  metrics: ObservabilityMetrics,
  clock: (() => number) | undefined = undefined,
): RegisteredQueryLatencyInstrumentation {
  return Object.freeze({
    monotonicMilliseconds: clock ?? monotonicMilliseconds,
    observe: (observation) => {
      metrics.recordRegisteredQueryLatency(
        observation.outcome,
        observation.durationMilliseconds,
      );
    },
  } satisfies RegisteredQueryLatencyInstrumentation);
}

export function projectionBinding(
  compiled: CompileSuccess,
  familyId: string,
): PinnedCapabilityProjection {
  const reference = requiredProjection(compiled, familyId);
  const manifestArtifact = compiled.bundle.artifacts.find(
    (artifact) =>
      artifact.artifactKind === 'projectionManifest' &&
      artifact.contentHash === reference.artifactRoot,
  );
  if (!manifestArtifact) {
    throw new Error(`compiled release is missing ${familyId} manifest bytes`);
  }
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as unknown;
  const chunks = isRecord(manifest) ? manifest.chunks : null;
  if (
    !Array.isArray(chunks) ||
    chunks.length !== 1 ||
    !isRecord(chunks[0]) ||
    typeof chunks[0].contentHash !== 'string'
  ) {
    throw new Error(`compiled release has invalid ${familyId} manifest bytes`);
  }
  const chunkHash = chunks[0].contentHash;
  const chunk = compiled.bundle.artifacts.find(
    (artifact) =>
      artifact.artifactKind === 'projectionChunk' &&
      artifact.contentHash === chunkHash,
  );
  if (!chunk) {
    throw new Error(`compiled release is missing ${familyId} payload bytes`);
  }
  return Object.freeze({
    contentHash: chunk.contentHash,
    payload: JSON.parse(
      new TextDecoder().decode(chunk.canonicalBytes),
    ) as unknown,
  });
}

export function requiredProjection(compiled: CompileSuccess, familyId: string) {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (projection) => projection.familyId === familyId,
  );
  if (!reference) {
    throw new Error(`compiled release is missing ${familyId}`);
  }
  return reference;
}

/** DOOR-1: who a trail row names, ruled for every kind of actor there is. */
export function actingIssuer(): TrustedActorEnvelopeIssuer {
  return new TrustedActorEnvelopeIssuer({
    resolve: async (context) =>
      ruleByActor<ResolvedActorAttribution>(context, {
        // AI-EMPLOYEE-S1: an AI employee acting for the person who asked is
        // recorded as itself (AGENT), with that person as initiating human and
        // delegator and the issuance as the delegation; SQL re-checks all of it
        // and the off switch at the write (0156 ai_attribution_guard).
        aiEmployee: (agent) => ({
          approvingHumanId: agent.approvingHumanId,
          delegation: {
            delegationId: agent.issuanceId,
            delegatingPrincipal: { kind: 'HUMAN', principalId: agent.humanId },
            delegatedTo: { kind: 'AGENT', principalId: context.principalId },
          },
          executionPrincipal: {
            kind: 'AGENT',
            principalId: context.principalId,
          },
          initiatingHumanId: agent.humanId,
          subject: null,
        }),
        // SCHED-3A: scheduled work is recorded as what carried it out (a robot
        // is AUTOMATION, never HUMAN), acting for the authority's holder, with
        // no approving person. SQL re-checks all of it (0245 standing guard).
        scheduledRun: (standing) => {
          const executor = {
            kind: standing.executor === 'robot' ? 'AUTOMATION' : 'AGENT',
            principalId: context.principalId,
          } as const;
          return {
            approvingHumanId: null,
            delegation: {
              delegationId: standing.authorityId,
              delegatingPrincipal: {
                kind: 'HUMAN',
                principalId: standing.holderId,
              },
              delegatedTo: executor,
            },
            executionPrincipal: executor,
            initiatingHumanId: standing.holderId,
            subject: null,
          };
        },
        // DOOR-1: a program is recorded as itself, for nobody. SQL holds its
        // row to that, to its company and to its live call (0469).
        program: () => ({
          approvingHumanId: null,
          delegation: null,
          executionPrincipal: {
            kind: 'SERVICE',
            principalId: context.principalId,
          },
          initiatingHumanId: null,
          subject: null,
        }),
        person: () => ({
          approvingHumanId: null,
          delegation: null,
          executionPrincipal: {
            kind: 'HUMAN',
            principalId: context.principalId,
          },
          initiatingHumanId: context.principalId,
          subject: null,
        }),
      }),
  });
}

export async function readVerifiedServing(
  pool: pg.Pool,
  context: TrustedRequestContext,
) {
  return withTrustedRequestTransaction(pool, context, async (client) => {
    const result = await client.query<{
      pointer_id: MintedUuid;
      release_id: MintedUuid;
      fence: string;
      content_hash: string;
    }>(
      `SELECT pointer.pointer_id, pointer.release_id, pointer.fence, release.content_hash
         FROM ${servingPointersSql} AS pointer
         JOIN platform.tenant_releases AS release USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_admissions AS admission
           ON admission.tenant_id = release.tenant_id AND admission.environment_id = release.environment_id
          AND admission.release_id = release.release_id AND admission.verification_evidence_id = release.verification_evidence_id
        WHERE pointer.tenant_id=$1 AND pointer.environment_id=$2`,
      [context.tenantId, context.environmentId],
    );
    const row = result.rows[0];
    return row
      ? {
          pointerId: row.pointer_id,
          releaseId: row.release_id,
          releaseRoot: row.content_hash,
          fence: Number(row.fence),
        }
      : null;
  });
}

export function releasePolicyBindings(
  definitionBytes: Uint8Array,
  documents: boolean,
) {
  const definition = parseNormalizedApplicationPackageJson(definitionBytes);
  // A named measure is granted like a report: its own aggregate permission
  // and read access to each operand.
  const declared = (s: (typeof definition.surfaces)[number]) =>
    s.lifecycle !== 'active'
      ? undefined
      : 'report' in s && s.report
        ? { id: s.report.reportId, body: s.report.body }
        : 'measure' in s && s.measure
          ? { id: s.measure.measureId, body: s.measure.body }
          : undefined;
  const aggregates =
    definition.languageVersion === 'v6'
      ? definition.surfaces.flatMap((s) => {
          const report = declared(s);
          if (report)
            return [
              {
                permissionId: reportQueryId(report.id),
                resourceId: report.id,
                fields: report.body.operands.map((o) => String(o.fieldId)),
                exportable: true,
              },
            ];
          if (s.lifecycle !== 'active' || !s.openItemAccount) return [];
          const binding = bindOpenItemDetail(definition, s.openItemAccount);
          return [
            {
              permissionId: openItemDetailQueryId(s.surfaceId),
              resourceId: s.surfaceId,
              fields: [
                s.openItemAccount.titleFieldId,
                ...binding.sources.flatMap((source) => source.fieldIds),
              ],
              exportable: false,
            },
          ];
        })
      : [];
  return [
    ...aggregates.map(({ permissionId, resourceId }) => ({
      action: 'aggregate',
      permissionId,
      resourceId,
    })),
    ...(aggregates.some((a) => a.exportable)
      ? [
          {
            action: 'export',
            permissionId: REPORT_EXPORT_PERMISSION,
            resourceId: 'northstar.runtime:resource.report_export',
          },
        ]
      : []),
    // RB-3a: a report field permission exists for every field a released
    // report reads AND every field any report source offers, so a report not
    // yet released (saved, ad hoc) has a permission to check. A binding is not
    // a grant: who holds it is decided by the grants, unchanged here.
    ...[
      ...new Set([
        ...aggregates.flatMap((a) => a.fields),
        ...(definition.languageVersion === 'v6'
          ? releaseReportOffers(
              definition as unknown as ReportCatalogSource,
              createHash('sha256').update(definitionBytes).digest('hex'),
            ).fieldIds
          : []),
      ]),
    ].map((fieldId) => ({
      action: 'read',
      permissionId: reportColumnPermission(fieldId),
      resourceId: fieldId,
    })),
    ...currentPolicyBindingsFromPermissions(definition.permissions),
    ...definition.surfaces.flatMap((s) =>
      'recordImport' in s && s.recordImport && s.lifecycle === 'active'
        ? [recordImportPermission(s.surfaceId)]
        : [],
    ),
    ...templatePermissionBindings(definition.surfaces),
    ...(definition.surfaces.some(
      (s) => s.archetype === 'map' && s.lifecycle === 'active',
    )
      ? [MAP_VIEWPORT_READ_BINDING]
      : []),
    ...(documents ? documentPermissionBindings(definition.entities) : []),
    ...(documents &&
    definition.languageVersion === 'v6' &&
    definition.customerLinks
      ? [
          ...['issue', 'enroll'].map((action) => ({
            action,
            permissionId: 'northstar.contacts:permission.' + action,
            resourceId: 'northstar.contacts:resource.links',
          })),
          ...Array.from(
            new Set([
              companyNameFieldId,
              ...definition.customerLinks.flatMap((l) =>
                'disclosedFieldIds' in l.purpose
                  ? l.purpose.disclosedFieldIds
                  : [],
              ),
            ]),
            (resourceId) => ({
              action: 'disclose',
              resourceId,
              permissionId: customerDisclosePermission(resourceId),
            }),
          ),
        ]
      : []),
    ...(documents && definition.languageVersion === 'v6'
      ? [
          ...new Set(
            (definition.documentTemplateRevisions ?? []).flatMap((revision) =>
              revision.statementSource
                ? [revision.statementSource.accountSurfaceId]
                : [],
            ),
          ),
        ].map((surfaceId) => ({
          action: 'issue',
          permissionId: statementIssuePermission(surfaceId),
          resourceId: surfaceId,
        }))
      : []),
  ];
}
