import { designInUse } from '../../canonical-model/src/parts-away.js';
import { formActsOver, type FormActs } from './form-act-engines.js';
import { actsThatGoSentence } from '../../customization/src/acts-that-go.js';
import type { ListFilesGateway } from './list-files.js';
import type { EngineQuestionsGateway } from './engine-questions.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import type { RowRuleTrial } from '../../runtime/src/row-rule-trial.js';
import { AgentTrail } from './agent-trail.js';
import type { FiguresOfRecord } from './engine-figure-read.js';
import { unplacedIn } from '../../canonical-model/src/placed-things.js';
import type { PaperServices } from './asked-paper.js';
import type { PaymentServices } from './payment-worker.js';
import { randomBytes } from 'node:crypto';
import type { LinkChangeGateway } from './link-change-gateway.js';
import { taxReasonsRead } from './tax-answers.js';
import { orderedForRead } from './ordered-for-read.js';
import { draftProofsRead } from './tax-proofs.js';
import { formAsksRead, type FormAsksRead } from './form-asks-read.js';
import { appUncheckedRead } from './program-app-did.js';
import { recordOrderedRead } from './record-ordered-read.js';
import type { LedgerFiles } from './ledger-file-read.js';
import type { MadeByPressGateway } from '../../runtime/src/made-by-press.js';
import { madeByPressRead } from './made-by-press.js';
import { tickRun, type TickRunGateway } from './tick-run.js';
import type { OwnCompanyBills } from './own-company-bills.js';
import type { StandingYesHost } from './standing-yes.js';
import type { WorkflowAnswers } from './workflow-answers.js';
import { workPlanDates } from './work-plan-dates.js';
import type { repeatingJournals } from './repeating-journals.js';
import type { AssistantActs } from './assistant-acts.js';
import { billedBeyondRead } from './billed-arrivals.js';
import { supplierCreditsWaiting } from './supplier-credits-waiting.js';
import { customCatalogOverride } from '../../runtime/src/priced-customer.js';
import {
  leftByUnfinishedCheck,
  recordName,
  unfinishedChecks,
  type LeftoverRecord,
  leftoverCandidateReleases,
  releaseScopeLockKey,
} from './verification-leftovers.js';
import { existingTrialContext, trialPlaceFor } from './trial-environment.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import type { CompanyCivilDays } from '../../runtime/src/civil-date.js';
import { PostgresRecordImportGateway } from './record-import-jobs.js';
import type { RecordImportGateway } from '../../runtime/src/record-import.js';
import type { RecordApprovalGateway } from '../../runtime/src/record-approvals.js';
import type { TimeClockGateway } from './time-clock.js';
import type { DueAgainGateway } from './due-again-read.js';
import type { HeldRolesGateway } from './held-roles-read.js';
import type { OwnResultGateway } from './own-result-read.js';
import type { ErasingGateway } from './erasing.js';
import type { OutsideDoorsGateway } from './outside-door.js';
import type { OutsideRecordsGateway } from './outside-records-read.js';
import type { RecordTreeLevels } from './record-tree-level.js';
import type { RecordChangesGateway } from './record-changes-read.js';
import type { RecordStaysGateway } from './record-tree-stays-read.js';
import type { RecordCodesGateway } from '../../runtime/src/record-codes.js';
import type { PaperService } from '../../runtime/src/file-lines.js';
import type { RecordWithLinesGateway } from '../../runtime/src/record-with-lines.js';
import type { ReadyBeforeGateway } from '../../runtime/src/ready-before-press.js';
import type { RecordFileImportGateway } from '../../runtime/src/record-file-import.js';
import type { PressTold } from './press-told.js';
import type { OpenAccountsGateway } from './open-accounts.js';
import type { CompanyMoveGateway } from './company-moves.js';
import type { RecordMergeGateway } from './record-merge.js';
import type { StepButtonGateway, StepEngines } from './step-engines.js';
import type { MatchItself } from './match-steps.js';
import type { FilePages, ReadySetGateway } from './ready-set-run.js';
import type { BookRowsItself } from './row-make-all.js';
import { reportReadRegistration } from './ledger-report-read-model.js';
import type { RecordTemplateLibrary } from '../../runtime/src/record-template-library.js';
import {
  releaseDiffBinding,
  type ReleaseDiffBinding,
} from './release-diff-binding.js';
export {
  releaseDiffBinding,
  type ReleaseDiffBinding,
} from './release-diff-binding.js';
import type { AddressGateway } from '../../runtime/src/address-gateway.js';
import type { DocumentGateway } from '../../runtime/src/document-gateway.js';
import {
  DEMO_DOCUMENT_SCANNER,
  type DocumentScanner,
  type StagedDocumentScanner,
} from './document-content.js';
import {
  assertServingRuntimeCapabilities,
  composeServingGateways,
  releasePolicyBindings,
  loadServingRelease,
  projectionBinding,
  requiredProjection,
  type ServingRelease,
  UnsupportedReleaseRuntimeCapabilityError,
} from './serving-gateways.js';
import { readVerifiedServing } from './serving-gateways.js';
import { servingPointersSql } from './verified-release-generation.js';
import { createHash, randomUUID } from 'node:crypto';
export {
  composedRegisteredQueryLatencyInstrumentation,
  readVerifiedServing,
  ReleaseRoutingOperationGateway,
  ReleaseRoutingQueryGateway,
  releaseServingRoute,
} from './serving-gateways.js';

import {
  CANONICALIZATION_PROFILE_VERSION,
  byNameOnlyPermissions,
  CONTENT_HASH_ALGORITHM,
  canonicalize,
  canonicalizeAndHash,
  parseNormalizedApplicationPackageJson,
  type SharedPressList,
} from '@north-star/canonical-model';

type ParsedApplicationOperations = ReturnType<
  typeof parseNormalizedApplicationPackageJson
>['operations'];
import type {
  CompileSuccess,
  ContentAddressedArtifact,
  StorageTransitionEnvelope,
} from '@north-star/compiler';
import {
  AGENT_WITHHELD_NOT_YET_EXECUTABLE,
  PROJECTION_FAMILY_IDS,
  STORAGE_TRANSITION_ENVELOPE_VERSION,
} from '@north-star/compiler';
import { type AcknowledgementInput } from '@north-star/customization';
import {
  CustomizationLineageError,
  readCustomizationLineage,
} from './customization-lineage.js';
import type {
  PostgresCustomizationService,
  UpgradePreparation,
} from './customization-service.js';
import {
  COMPILER_TRANSITION_FACTS_VERSION,
  EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
  EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
  INITIAL_ACTIVATION_BINDING_VERSION,
  RELEASE_DIFF_BINDING_VERSION,
  SYSTEM_EXECUTION_PRINCIPAL,
  TRANSITION_COMPATIBILITY_POLICY_VERSION,
  TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
  TRANSITION_PREPARATION_RECEIPT_VERSION,
  TRANSITION_PREPARATION_RECEIPT_V2_VERSION,
  type MintedUuid,
} from '@north-star/platform-runtime';
import { ObservabilityMetrics } from '@north-star/observability';
import {
  AuthenticatedRequestEntryAdapter,
  type AuthenticateRequest,
  type AuthenticatedIdentity,
  type TrustedRequestContext,
} from '@north-star/runtime';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
  AuthenticatedRequestRuntimeEntryAdapter,
} from '@north-star/runtime/request-runtime-view';
import pg from 'pg';
import { survivePoolClientErrors } from './pool-client-errors.js';
export { survivePoolClientErrors } from './pool-client-errors.js';
import { meterPoolStatements } from './request-work-meter.js';

import type {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  LogicBlockReleaseRefusal,
  releaseLogicBlockIssues,
} from './logic-block-runtime.js';
import { companyCodeRunsHere } from './company-code-place.js';
import type {
  QueryPolicyNarrowingGateway,
  SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  capabilityEngineGrants,
  type PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import { loadMigrations, runMigrations } from './migrations.js';
import { type ModuleProviderErrorMapping } from './module-runtime-interpreter.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';
import { PostgresModuleStorageMaterializer } from './module-storage-materializer.js';
import { recordUpgradeRefusal } from './upgrade-refusal.js';
import { releaseFromBeforeSentence } from './release-from-before.js';
import { PostgresReleaseActivationService } from './release-activation-service.js';
import { PostgresReleaseApprovalService } from './release-approval-service.js';
import { PostgresImmutableReleaseRepository } from './release-repository.js';
import {
  authorizeReverseTransitionIfApplicable,
  refuseReverseTransition,
  type ReleaseReverseTransitionAuthorization,
} from './release-reverse-transition-policy.js';
import {
  PostgresReleaseVerificationService,
  ReleaseVerificationIntegrityError,
  releaseVerificationBinding,
} from './release-verification-service.js';
import { workerLogDetail } from './worker-log-detail.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
import { AgentLimitsOfPerson, deedReceipt } from './agent-limits.js';
import { BulkJobs } from './bulk-jobs.js';
import { postgresConfirmationGrantStore } from './confirmation-grant-store.js';
import { AgentRunsOfPerson } from './agent-run-store.js';
import type { WorkflowScope } from './workflow-consumer.js';
import {
  createAiEmployeeDirectory,
  type AiEmployeeDirectory,
} from './ai-employees.js';
import {
  withReadSnapshot,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  CURRENT_POLICY_RUNTIME_BINDINGS,
  ADDRESS_CONNECTOR_CONFIGURE_BINDING,
  AI_EMPLOYEE_MANAGE_BINDING,
  type CurrentPolicyPermissionBinding,
} from './current-policy.js';
import { bankDepositTaskInputReview } from './bank-deposit-review.js';
import { intercompanyTaskInputReview } from './intercompany-review.js';
import { fixedAssetTaskInputReview } from './fixed-asset-review.js';
import { stockCostTaskInputReview } from './stock-cost-review.js';
import { stockSetupTaskInputReview } from './stock-setup-review.js';
import { supplierReturnReview } from './supplier-return-review.js';
import {
  bankCompletionTaskInputReview,
  bankDiscardTaskInputReview,
  bankMatchTaskInputReview,
  composedTaskInputReview,
} from './bank-completion-review.js';
import { chargesSoFar } from './charge-so-far.js';
import './booking-role-figure.js';
import type { AskedShortKeeper } from './asked-short.js';
import { priceOfTime } from './price-of-time.js';
import { drawingGateway } from './drawings.js';
import type { DrawingGateway } from '../../runtime/src/drawings.js';
import { preparedBills } from './prepared-bills.js';
import { stockDifferenceRead } from './stock-difference.js';
import { returnCreditRead } from './docgen-credit.js';
import { kindShortRead } from './kind-short-read.js';
import { bookingPlacesRead, type BookingPlaces } from './booking-places.js';
import { whoHasRead } from './who-has-read.js';
import { storageOf } from './charge-so-far.js';
import { lineStockPositionRead } from './line-stock-position-read.js';
import { unbilledLinesRead } from './unbilled-lines-read.js';
import { mailFiles } from './mail-files.js';
import { outlookReturn, type OutlookAppName } from './mailbox-acts.js';
import {
  companySenderReader,
  documentEmailReader,
  type CompanySenderReader,
} from './document-email.js';
import {
  journalReversalsRead,
  type JournalReversals,
} from './journal-reversals.js';
import {
  booksAccounts,
  booksMoney,
  journalNumber,
  moneyAccounts,
} from './books-told.js';
import { documentSendReader } from './document-send.js';
import { openItemVoids } from './open-item-voids.js';
import {
  raisedFromRead,
  recordInvoicedRead,
  storedInvoiceLinks,
} from './record-invoiced-read.js';
import { recordLinkedFiguresRead } from './record-linked-figures-read.js';
import { stockNumberTraceRead } from './stock-number-trace.js';
import { heldWordsRead } from './held-words.js';
import { stockNumbersRead } from './stock-numbers-read.js';
import { dailyStockScreens } from './daily-stock-screens.js';
import { STOCK_PARTS_SHOWN } from './lot-expiry-screens.js';
import {
  stockTrackingScreens,
  type StockTrackingScreens,
} from './stock-tracking-screens.js';
import { ratePrices } from './rate-prices.js';
import { createTaskJournal, type TaskJournalStore } from './task-journal.js';
import { localDemoActor } from '../../runtime/src/local-demo-actor.js';
import { TAX_CATALOG_BINDINGS } from './tax-catalog.js';
import {
  taxSettingsScreens,
  type TaxSettingsScreens,
} from './tax-settings-page.js';
import { type CompaniesTogetherGateway } from './companies-together.js';
import { createTaxReportGateway, type TaxReportGateway } from './tax-report.js';

const compiledApplicationVersion =
  'northstar.web:compiled-application-release/v1' as const;
const compiledApplicationLineageVersion =
  'northstar.web:compiled-application-release/v2' as const;
const capabilitySupportVersion = 'northstar.capability-support/v1' as const;
const rendererVersion = 'northstar.release-diff-renderer/v1' as const;
const viewSchemaVersion = 'northstar.release-diff-view/v1' as const;
const freshTenantIntermediateAdmissionVersion =
  'northstar.fresh-tenant-intermediate-release-admission/v1' as const;
export const FRESH_TENANT_INSTALL_EVIDENCE_VERSION =
  'northstar.fresh-tenant-install-evidence/v1' as const;

export type ComposedApplicationRuntimeOptions = (
  | {
      readonly compiledApplication: unknown;
      readonly loadCompiledApplication?: never;
    }
  | {
      readonly compiledApplication?: never;
      readonly loadCompiledApplication: () => Promise<unknown>;
    }
) & {
  /** Deterministic observation seam for the non-serving active-pointer window. */
  readonly afterFreshTenantIntermediateActivation?: (
    observation: FreshTenantIntermediateActivationObservation,
  ) => Promise<void>;
  readonly customization?: {
    readonly acknowledgement: AcknowledgementInput;
    readonly firstPartyAuthored: Readonly<Record<string, unknown>>;
  };
  /** Verified non-demo identity integration. Absence fails request entry closed. */
  readonly authenticateRequest?: AuthenticateRequest;
  readonly capabilityOperationExecutorFactories?: readonly PostgresCapabilityOperationExecutorFactory[];
  readonly databaseUrl: string;
  /** TASKS-SURVIVE-2: see `composeServingGateways`; default `'accept'`. */
  readonly confirmationGrantRows?: 'accept' | 'issue';
  readonly documents?: {
    readonly scanner?: DocumentScanner;
    readonly stagedScanner?: StagedDocumentScanner;
    readonly demo?: true;
  };
  /** BANK-LINES-1: see `composeServingGateways`. */
  readonly paperServices?: PaperServices;
  /** PAY-ONLINE-1: see `composeServingGateways`. */
  readonly paymentServices?: PaymentServices;
  readonly environmentSlug?: string;
  readonly inventoryScopeProvisioning?: InventoryScopeProvisioning;
  readonly metrics?: ObservabilityMetrics;
  /** Explicit local-only fixture identity and full-release grant provisioning. */
  readonly localDemoIdentity?: true;
  /** BOOKS-START-1: the pages of files of a release, as the web offers them. */
  readonly filePages?: FilePages;
  readonly localDemoWorkflowApprovals?: true;
  /**
   * The elapsed-time source the composed read ingress is timed from. It exists
   * so a test can drive a composition across a real ladder boundary without
   * sleeping (AGENTS.md §6). Production never passes it; the default is the
   * process monotonic clock, whose liveness is gated separately, because a
   * controlled clock here proves the wiring carries a duration and says
   * nothing about whether the real source moves.
   */
  readonly monotonicMilliseconds?: () => number;
  /**
   * G13 fix round 2 (B3): the read ingress's query policy narrowing. Fix
   * round 4: left out it stays unstated (a rule's read of a total fails
   * closed); `'none'` only when the deployment configures no narrowing.
   */
  readonly queryPolicyNarrowing?: QueryPolicyNarrowingGateway | 'none';
  /** ROLE-SHARED-2: what a role's tick may write of records every company
   * shares. A test names a type of its own with it, in the database as well;
   * production never passes it and has the contacts' list, and nothing else. */
  readonly sharedPressList?: SharedPressList;
  /** MAIL-1: a test's own app at Microsoft; production never has one. */
  readonly outlookApp?: OutlookAppName;
  readonly migrationsDirectory: string;
  readonly providerErrorMappings: readonly ModuleProviderErrorMapping[];
  /** Capability-declared write invariants every record writer enforces. */
  readonly writeInvariants: readonly ModuleWriteInvariantProvider[];
  readonly releaseSelection?: Readonly<{
    readonly kind: 'rollback';
    readonly targetReleaseRoot: string;
  }>;
  readonly tenantSlug: string;
};

export interface FreshTenantIntermediateActivationObservation {
  readonly lineageOrdinal: number;
  readonly releaseId: MintedUuid;
  readonly releaseRoot: string;
  loadActiveRuntimeDefinition(): Promise<void>;
}

export interface InventoryScopeProvisioning {
  readonly adjustmentApprovalThreshold: string | null;
  readonly adjustmentReasonRequirement: 'codeOnly' | 'codeAndNarrative';
  readonly businessDayBoundary: string;
  readonly configurationVersion: number;
  readonly correctionApprovalThreshold: string | null;
  readonly correctionReasonRequirement: 'codeOnly' | 'codeAndNarrative';
  readonly countApprovalThreshold: string | null;
  readonly countReasonRequirement: 'codeOnly' | 'codeAndNarrative';
  readonly entityCode: string;
  readonly entityName: string;
  readonly legalEntityId: string;
  readonly maximumBackdateDays: number;
  readonly negativeStock: 'allow' | 'allowWithFlag' | 'reject';
  readonly rebaselineApprovalThreshold: string | null;
  readonly rebaselineReasonRequirement: 'codeOnly' | 'codeAndNarrative';
  readonly timeZone: string;
  readonly transferApprovalThreshold: string | null;
  readonly transferReasonRequirement: 'codeOnly' | 'codeAndNarrative';
}

export interface ComposedApplicationRuntime {
  readonly customizationUpgrade: UpgradePreparation | null;
  /** Settled when what a company is asked of a new version is worked out, or
   * could not be. The application is open long before. */
  readonly customizationQuestions: Promise<void>;
  readonly activeReleaseId: MintedUuid;
  readonly entry: AuthenticatedRequestRuntimeEntryAdapter;
  /** AI-EMPLOYEE-S1: AI employee accounts, the owner's decisions, issuance. */
  readonly aiEmployees: AiEmployeeDirectory;
  /** BOOKS-PROOF-1: what the assistant read and did, and under what. */
  readonly agentTrail: AgentTrail;
  /** AI-BASE-1: the kept chats of the AI; `null` outside the local demo. */
  readonly agentRuns: {
    readonly scope: WorkflowScope;
    ofPerson(view: RequestRuntimeView, companyId: string): AgentRunsOfPerson;
    limitsOf(view: RequestRuntimeView, companyId: string): AgentLimitsOfPerson;
    receipt(operationId: string, key: string): ReturnType<typeof deedReceipt>;
  } | null;
  companyCivilDays(
    view: RequestRuntimeView,
    company: string,
    instant: Date,
    offsets: readonly number[],
  ): Promise<CompanyCivilDays>;
  /** CODE-READ-1: a company's own queries, for one request of one person. */
  readonly companyQueries: ReturnType<
    typeof composeServingGateways
  >['companyQueries'];
  readonly recordTemplates: RecordTemplateLibrary;
  readonly addresses: AddressGateway;
  readonly recordImports: RecordImportGateway | null;
  readonly recordApprovals: RecordApprovalGateway;
  /** TIME-CLOCK: the viewer's own clock (indicator, own clock-out). */
  readonly timeClock: TimeClockGateway;
  /** AGEING-STATEMENTS-1: who owes what at a day, and one account's statement. */
  readonly openAccounts: OpenAccountsGateway;
  /** SERVICE-DUE-1: what is due again, worked out when read. */
  readonly dueAgain: DueAgainGateway;
  readonly outsideDoors: OutsideDoorsGateway;
  readonly erasing: ErasingGateway;
  readonly outsideRecords: OutsideRecordsGateway;
  readonly heldRoles: HeldRolesGateway;
  /** ONE-SHOP-ROLE-1: the result of the one shop that names a person. */
  readonly ownResult: OwnResultGateway;
  /** HISTORY-1: who changed what on a record, when, from what to what. */
  readonly recordChanges: RecordChangesGateway;
  /** RECORD-TREE-4: what stood in a record, and where it stood, and when. */
  readonly recordStays: RecordStaysGateway;
  /** RECORD-TREE-3: what stands under a record, a level at a time. */
  readonly recordTrees: RecordTreeLevels;
  /** SCAN-1: which record a barcode, a QR code or a tag belongs to. */
  readonly recordCodes: RecordCodesGateway;
  /** CLOSE-LIST-1: what a press waits for, as this person may read it. */
  readonly readyBefore: ReadyBeforeGateway;
  /** PAY-FILE-1: the files made of a saved view that keeps them. */
  readonly listFiles: ListFilesGateway;
  /** IMPORT-FILE-1: a list takes a file of records, where its design says so. */
  readonly fileImport: RecordFileImportGateway;
  /** LINES-AT-ONCE-1: a record with its lines from given values, in one press. */
  readonly recordWithLines: RecordWithLinesGateway;
  /** BILL-IN-1: what a paper with lines is, for any type; it writes nothing. */
  readonly papers: PaperService;
  /** LOST-UNIT-2: who was faster, and which roles may. */
  readonly pressTold: PressTold;
  /** ASKED-SHORT-1: keeps what was asked for and was not to be had. */
  readonly askedShort: AskedShortKeeper;
  /** MERGE-RECORDS-1: one duplicate record becomes another. */
  readonly recordMerges: RecordMergeGateway;
  readonly companyMoves: CompanyMoveGateway;
  readonly linkChanges: LinkChangeGateway;
  /** CODE-FLOW-1. */
  readonly workflowAnswers: WorkflowAnswers;
  /** STANDING-YES-1: what does an act under a yes that an owner signed. */
  readonly standingYesHost: StandingYesHost;
  /** BUTTON-ACTS-1: every engine action behind a company's own button. */
  readonly stepButtons: StepButtonGateway;
  /** Nothing in the program calls it (BANK-MATCH-1, booking by itself). */
  readonly matchItself: MatchItself;
  /** BOOKS-START-1: ready-made sets that ask and act. The local app only, until
   * the owner opens them where people sign in. */
  readonly readySets: ReadySetGateway;
  /** The same of BANK-RULES-1: a rule that goes with nobody asked. */
  readonly bookRowsItself: BookRowsItself;
  /** RECORD-PARTS-1: what engines work out about one record. */
  readonly figuresOfRecord: FiguresOfRecord;
  /** OUTSIDE-1-B1: “Try it”: one question of an engine, for this person. */
  readonly engineQuestions: EngineQuestionsGateway;
  readonly rowsOfRecord: SourceRowsOfRecord;
  /** CHAT-BLOCK-1: the acts on a talk or a list of things to do, by the source's
   * provider. */
  readonly formActs: FormActs;
  /** BANK-RULES-1: what a rule for rows would have done, for its review. */
  readonly ruleTrial: RowRuleTrial;
  /** The same halves, for whoever runs an act over many things. */
  readonly engines: StepEngines;
  /** WORK-LOG: the viewer's display name. */
  readonly viewer: { displayName(view: never): Promise<string | null> };
  /** STOCK-ACCOUNT-SETUP-1 and ACCOUNTING-WIRING-1 (bank Complete): the Task review steps. */
  readonly taskInputReview: ReturnType<typeof composedTaskInputReview>;
  /** RENTAL-FORMS-1: the price form of a record a rate plan bills. */
  readonly ratePrices: ReturnType<typeof ratePrices>;
  readonly chargesSoFar: ReturnType<typeof chargesSoFar>;
  /** OUTSIDE-1: what the agreed time of a record comes to, before it is out. */
  readonly priceOfTime: ReturnType<typeof priceOfTime>;
  /** CODE-SCREEN-1: the local demo only, until a company's programs run in a
   * process without logins (ADR-0096, 10). */
  readonly drawings: DrawingGateway;
  readonly preparedBills: ReturnType<typeof preparedBills>;
  /** RETURN-CREDIT-1: billed goods that came back, on the pages. */
  readonly returnCredit: ReturnType<typeof returnCreditRead>;
  /** COUNT-BOOKS-1: what a posted count or stock document booked. */
  readonly stockDifferences: ReturnType<typeof stockDifferenceRead>;
  /** AI-BASE-1: the amounts of money of a type, as its release has them. */
  ownMoney: ReturnType<typeof composeServingGateways>['ownMoney'];
  /** AI-BASE-1: the types that a type of lines is part of, up to the top. */
  partOfTypes(
    view: RequestRuntimeView,
  ): Promise<(entityId: string) => readonly string[]>;
  /** BOOKS-HANDS-1: what a company's books and bank accounts are kept in, as this person may know. */
  readonly booksMoney: ReturnType<typeof booksMoney>;
  /** SAY-ENTRY-1: undefined where the assistant does no act of the catalogue. */
  readonly assistantActs: AssistantActs | undefined;
  readonly booksAccounts: ReturnType<typeof booksAccounts>;
  /** And the bank accounts an Issue of money may name. */
  readonly moneyAccounts: ReturnType<typeof moneyAccounts>;
  /** BOOKS-READ-1: the number of a posted journal, for who may read the books. */
  readonly journalNumber: ReturnType<typeof journalNumber>;
  /** MARK-SENT-1: what was recorded about sending an issued document. */
  readonly documentSends: ReturnType<typeof documentSendReader>;
  /** MONEY-ASKS-1: what a void said, and what it makes due again. */
  readonly itemVoids: ReturnType<typeof openItemVoids>;
  /** SEND-MAIL-1: the emails of a document and what became of each. */
  readonly documentEmails: ReturnType<typeof documentEmailReader>;
  readonly companySender: CompanySenderReader;
  /** MAIL-1: only where a test handed an app in. */
  readonly cameBack?: ReturnType<typeof outlookReturn>;
  /** MAIL-2: the files of emails, for the block that fills a form. */
  readonly mailFiles: ReturnType<typeof mailFiles>;
  /** REPAIR-EDGES-1: a bill's stored link to its source, read both ways. */
  readonly recordInvoiced: ReturnType<typeof recordInvoicedRead>;
  readonly recordOrdered: ReturnType<typeof recordOrderedRead>;
  readonly appUnchecked: ReturnType<typeof appUncheckedRead>;
  /** STAR-1: what the save of a form asks, by the contract of the act. */
  readonly formAsks: FormAsksRead;
  readonly raisedFrom: ReturnType<typeof raisedFromRead>;
  readonly madeByPress: MadeByPressGateway;
  /** BILL-LINES-STAGE-1: what a button that bills lines has not drafted. */
  readonly unbilledLines: ReturnType<typeof unbilledLinesRead>;
  /** LINE-OWED-1, without what bills say of the lines. */
  readonly lineStockPosition: ReturnType<typeof lineStockPositionRead>;
  /** SIGNIN-CARE-1: a posted journal's reversal, confirmed by a person. */
  readonly journalReversals: JournalReversals;
  /** PART-FOR-JOB-1: what was ordered for a record, and what an order is for. */
  readonly orderedFor: ReturnType<typeof orderedForRead>;
  /** BOOKS-MONTH-1: absent where people sign in, until its own review. */
  readonly repeatingJournals: ReturnType<typeof repeatingJournals>;
  readonly tickRun: TickRunGateway;
  /** BULK-1: one change to many records, in pieces; for every surface. `null`
   * outside the local demo, as the kept chats, until its own review. */
  readonly bulkJobs: BulkJobs | null;
  /** INTERCO-BILL-1: an invoice to one of your own companies and its bill. */
  readonly ownCompanyBills: OwnCompanyBills;
  readonly workPlanDates: ReturnType<typeof workPlanDates>;
  /** LEDGER-FILE-1: the ledger pages as files. Reads only. */
  readonly ledgerFiles: LedgerFiles;
  readonly whoHas: ReturnType<typeof whoHasRead>;
  /** KIND-COUNT-1: bookings by kind that can no longer be served. */
  readonly kindShort: ReturnType<typeof kindShortRead>;
  readonly bookingPlaces: BookingPlaces;
  /** COST-MANY-1: figures of the cost-collecting records that link here. */
  readonly linkedFigures: ReturnType<typeof recordLinkedFiguresRead>;
  /** LOT-SERIAL-2: the lot and serial switch, and the item page's note. */
  readonly stockTracking: StockTrackingScreens;
  /** SHOP-STOCK-1: the pick list and the expiry dates of lots. */
  readonly dailyStock: ReturnType<typeof dailyStockScreens>;
  /** SALES-TAX-T2: the Sales tax page's reads and confirmed changes. */
  readonly taxSettings: TaxSettingsScreens;
  readonly taxReasons: ReturnType<typeof taxReasonsRead>;
  /** SALES-TAX-T8: the tax report and its tie to the books. Reads only. */
  readonly taxReport: TaxReportGateway;
  readonly companiesTogether: CompaniesTogetherGateway;
  readonly draftProofs: ReturnType<typeof draftProofsRead>;
  readonly stockNumbers: ReturnType<typeof stockNumbersRead> & {
    readonly trace: ReturnType<typeof stockNumberTraceRead>;
  } & ReturnType<typeof heldWordsRead>;
  /** SUPPLIER-CREDIT-1: billed goods that went back and are not credited. */
  readonly creditsWaiting: ReturnType<typeof supplierCreditsWaiting>;
  /** BILL-TWICE-1: an arrival of which more is billed than is there. */
  readonly billedBeyond: ReturnType<typeof billedBeyondRead>;
  /** TASKS-SURVIVE-1: a confirmed Task's journal, finished after a restart. */
  readonly taskJournal: TaskJournalStore;
  readonly documents: DocumentGateway | null;
  readonly freshTenantInstallEvidence: FreshTenantInstallEvidence | null;
  readonly identity: AuthenticatedIdentity;
  readonly identityMode: 'FAIL_CLOSED' | 'LOCAL_DEMO' | 'VERIFIED_EXTERNAL';
  readonly localDemoActors:
    readonly { key: 'buyer' | 'manager'; label: string }[] | null;
  /** Registered-query ladder evidence for this runtime; see ADR-0032 §2. */
  readonly metrics: ObservabilityMetrics;
  readonly operationGateway: SemanticOperationGateway;
  readonly operationMediation: SemanticOperationMediationAuthority;
  readonly queryGateway: SemanticQueryGateway;
  readonly releaseRoot: string;
  readonly triggerEnabledDuringActivation: true;
  /**
   * SPEED-1: run one page's reads in one read-only snapshot on the runtime
   * pool (`withReadSnapshot`); writes never join it.
   */
  readSnapshot<T>(
    work: (finishReads: () => Promise<void>) => Promise<T>,
    options?: { readonly retry?: boolean },
  ): Promise<T>;
  close(): Promise<void>;
}

export interface FreshTenantInstallEvidence {
  readonly appliedTransitions: readonly Readonly<{
    readonly sourceReleaseRoot: string;
    readonly targetReleaseRoot: string;
  }>[];
  readonly nonServingReleasesWithoutScenarioExecution: readonly Readonly<{
    readonly releaseId: MintedUuid;
    readonly releaseRoot: string;
  }>[];
  readonly schemaVersion: typeof FRESH_TENANT_INSTALL_EVIDENCE_VERSION;
  readonly servingRelease: Readonly<{
    readonly releaseId: MintedUuid;
    readonly releaseRoot: string;
    readonly scenarioCount: number;
  }>;
}

interface ParsedApplicationRelease {
  readonly application: ParsedRelease;
  readonly applications: readonly ParsedRelease[];
  readonly bootstrap: ParsedRelease;
}

export interface ParsedRelease {
  readonly compiled: CompileSuccess;
  readonly normalizedDefinitionBytes: Uint8Array;
}

export interface PersistedReleaseIdentity {
  readonly evidenceId: MintedUuid;
  readonly releaseId: MintedUuid;
  readonly revisionId: MintedUuid;
}

export interface ScopeIdentities {
  readonly manager: AuthenticatedIdentity;
  readonly approver: AuthenticatedIdentity;
  readonly authorityOperatorId: string;
  readonly runtime: AuthenticatedIdentity;
  readonly system: AuthenticatedIdentity;
}

export interface PointerState {
  readonly fence: number;
  readonly pointerId: MintedUuid;
  readonly releaseId: MintedUuid | null;
}

interface FreshTenantPreparationBinding {
  readonly installId: MintedUuid;
  readonly lineageOrdinal: number;
}

/**
 * Provider-owned assembly for the local composed product. Serving code passes
 * a checked-in compiler result; it never compiles, mutates a release pointer,
 * or executes module SQL itself.
 */
export async function createComposedApplicationRuntime(
  options: ComposedApplicationRuntimeOptions,
): Promise<ComposedApplicationRuntime> {
  if (options.localDemoIdentity && options.authenticateRequest) {
    throw new TypeError(
      'local demo identity and verified request authentication are mutually exclusive',
    );
  }
  // CODE-ROOM-1: the local demo holds no customer's login. Anybody else has said
  // where a company's programs run, or they do not run.
  if (options.localDemoIdentity) companyCodeRunsHere();
  if (options.tenantSlug.trim() === '') {
    throw new TypeError('tenantSlug must not be blank');
  }
  const adminPool = survivePoolClientErrors(
    new pg.Pool({
      connectionString: options.databaseUrl,
      max: 2,
    }),
  );

  let runtimePool: pg.Pool | undefined;
  let approvalPool: pg.Pool | undefined;
  let scannerPool: pg.Pool | undefined;
  let materializerPool: pg.Pool | undefined;
  let modulePool: pg.Pool | undefined;
  let evidencePool: pg.Pool | undefined;
  try {
    if (
      options.documents?.demo &&
      (!options.localDemoIdentity ||
        !(
          await adminPool.query(`SELECT FROM pg_catalog.pg_db_role_setting s
        JOIN pg_catalog.pg_database d ON d.oid = s.setdatabase
        WHERE d.datname = current_database() AND s.setrole = 0
          AND 'north_star.isolated_document_demo=on' = ANY(s.setconfig)`)
        ).rowCount)
    )
      throw new TypeError(
        'The demo scanner requires a verified isolated demo database.',
      );
    await migrate(adminPool, options.migrationsDirectory);
    if (options.localDemoIdentity)
      await adminPool.query("SELECT platform.claim_staff_store_mode('demo')");
    const identities = await ensureScope(
      adminPool,
      options.tenantSlug,
      options.environmentSlug ?? 'production',
    );

    runtimePool = rolePool(options.databaseUrl, 'north_star_runtime', 6);
    materializerPool = rolePool(
      options.databaseUrl,
      'north_star_module_materializer',
      2,
    );
    modulePool = rolePool(options.databaseUrl, 'north_star_module_runtime', 2);
    // Denial evidence is written on its own connections (SPEED-1).
    evidencePool = rolePool(options.databaseUrl, 'north_star_runtime', 2);

    approvalPool = rolePool(
      options.databaseUrl,
      'north_star_approval_issuer',
      4,
    );
    const runtimeContext = await trustedContext(identities.runtime);
    const selected = await withReleaseScopeLock(
      adminPool,
      identities.runtime,
      (admin) =>
        selectBootRelease(
          options,
          identities,
          admin,
          runtimePool!,
          materializerPool!,
          modulePool!,
          runtimeContext,
        ),
    );
    const { serving, freshTenantInstallEvidence } = selected;
    const metrics = options.metrics ?? new ObservabilityMetrics();
    assertServingRuntimeCapabilities(
      serving.releaseId,
      serving.releaseManifest,
    );
    if (options.localDemoIdentity) {
      await provisionLocalDemoReleaseAuthorization(
        adminPool,
        identities,
        serving.normalizedDefinitionBytes,
        options.capabilityOperationExecutorFactories ?? [],
      );
      if (options.localDemoWorkflowApprovals)
        await ensureReleaseApprover(
          adminPool,
          identities.manager,
          identities.authorityOperatorId,
        );
    }
    // PUBLISH-CLEAN-1: before anybody is served, and before a newer version is
    // prepared. A start never fails on it.
    await clearUnfinishedChecksAtStart(
      adminPool,
      runtimePool,
      runtimeContext,
      options.customization &&
        (async () => {
          const { PostgresCustomizationService } =
            await import('./customization-service.js');
          return new PostgresCustomizationService(
            {
              adminPool,
              runtimePool: runtimePool!,
              materializerPool: materializerPool!,
              modulePool: modulePool!,
              identities,
            },
            {
              ...options.customization!,
              compiledApplication:
                selected.compiledApplication ?? options.compiledApplication,
              providerErrorMappings: options.providerErrorMappings,
              writeInvariants: options.writeInvariants,
              capabilityOperationExecutorFactories:
                options.capabilityOperationExecutorFactories ?? [],
            },
          );
        }),
    );
    let customizationUpgrade: UpgradePreparation | null = selected.diagnostic;
    let questionsBehind: ((signal: AbortSignal) => Promise<void>) | undefined;
    if (selected.prepareReplay) {
      const { PostgresCustomizationService } =
        await import('./customization-service.js');
      try {
        const service =
          options.customization &&
          new PostgresCustomizationService(
            {
              adminPool,
              runtimePool,
              materializerPool,
              modulePool,
              identities,
            },
            {
              ...options.customization,
              compiledApplication: selected.compiledApplication,
              ...(options.localDemoIdentity
                ? { localDemoIdentity: true as const }
                : {}),
              providerErrorMappings: options.providerErrorMappings,
              writeInvariants: options.writeInvariants,
              capabilityOperationExecutorFactories:
                options.capabilityOperationExecutorFactories ?? [],
            },
          );
        customizationUpgrade = service
          ? await service.prepareUpgradeAtStart()
          : await recordUpgradeRefusal(runtimePool, runtimeContext, {
              status: 'refused',
              code: 'CUSTOMIZE_UPGRADE_UNAVAILABLE',
              message: 'This runtime cannot prepare a platform upgrade.',
              sourceReleaseId: serving.releaseId,
              baseReleaseRoot: selected.baseReleaseRoot!,
            });
        const prepared = customizationUpgrade;
        questionsBehind =
          service && ((signal) => service.questionsOf(prepared, signal));
      } catch {
        const refusal = {
          status: 'refused' as const,
          code: 'CUSTOMIZE_UPGRADE_FAILED',
          message:
            'The upgrade could not be prepared. The verified release is still live.',
        };
        customizationUpgrade = await recordUpgradeRefusal(
          runtimePool,
          runtimeContext,
          {
            ...refusal,
            sourceReleaseId: serving.releaseId,
            baseReleaseRoot: selected.baseReleaseRoot!,
          },
        ).catch(() => refusal);
      }
    }

    const scanner =
      options.documents?.scanner?.mode === 'real'
        ? options.documents.scanner
        : options.documents?.demo && options.localDemoIdentity
          ? DEMO_DOCUMENT_SCANNER
          : undefined;
    if (scanner)
      scannerPool = rolePool(
        options.databaseUrl,
        'north_star_document_scanner',
        2,
      );
    const {
      companyCivilDays,
      companyQueries,
      ownMoney,
      repeats,
      assistantActs,
      operationGateway,
      operationMediation,
      queryGateway,
      policy,
      addresses,
      recordTemplates,
      recordApprovals,
      documents,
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
      listFiles,
      fileImports,
      recordWithLines,
      askedShort,
      papers,
      pressTold,
      recordMerges,
      companyMoves,
      linkChanges,
      ownCompanyBills,
      companiesTogether,
      workflowAnswers,
      standingYesHost,
      engines,
      ledgerFiles,
      stepButtons,
      matchItself,
      readySets,
      bookRowsItself,
      figuresOfRecord,
      engineQuestions,
      rowsOfRecord,
      ruleTrial,
    } = composeServingGateways(
      runtimePool,
      evidencePool,
      runtimeContext,
      serving,
      metrics,
      { ...options, approvalPool },
      options.documents
        ? { scanner: options.documents.stagedScanner ?? scanner, scannerPool }
        : undefined,
    );
    const authenticate: AuthenticateRequest = options.localDemoIdentity
      ? async (request) =>
          localDemoActor(request.headers?.cookie) === 'manager'
            ? identities.manager
            : identities.runtime
      : (options.authenticateRequest ?? (async () => null));
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(
      new AuthenticatedRequestEntryAdapter(async (request) => {
        const identity = await authenticate(request);
        // AI-EMPLOYEE-S1: an AI delegation is issued only by aiEmployees.open.
        return identity && !identity.agent ? identity : null;
      }),
      new PostgresRequestRuntimeViewService(runtimePool),
      policy,
    );
    const aiEmployees = createAiEmployeeDirectory(
      runtimePool,
      authenticate,
      policy,
    );
    const pools = [
      runtimePool,
      materializerPool,
      modulePool,
      evidencePool,
      approvalPool,
      ...(scannerPool ? [scannerPool] : []),
      adminPool,
    ];
    let closed = false;

    // BULK-1: one change to many records; EXCEL-IN-1: and a file of many rows.
    const bulkJobs = options.localDemoIdentity
      ? new BulkJobs(
          runtimePool,
          operationGateway,
          queryGateway,
          operationMediation,
          (work) =>
            withReadSnapshot(runtimePool!, work, {
              opening: STOCK_PARTS_SHOWN,
            }),
          (operationId, key) =>
            deedReceipt(runtimePool!, runtimeContext, operationId, key),
          (view, companyId) =>
            new AgentLimitsOfPerson(
              runtimePool!,
              trustedContextForRequestRuntimeView(view),
              companyId,
            ).list(),
          postgresConfirmationGrantStore(runtimePool, approvalPool),
        )
      : null;
    // UPGRADE-REPAIR-1: behind the open door, and no longer than it is open.
    const stopping = new AbortController();
    const customizationQuestions =
      questionsBehind?.(stopping.signal) ?? Promise.resolve();
    return Object.freeze({
      customizationUpgrade,
      customizationQuestions,
      activeReleaseId: serving.releaseId,
      async close() {
        if (closed) return;
        closed = true;
        stopping.abort();
        await customizationQuestions;
        await askedShort.settled();
        await Promise.all(pools.map((pool) => pool.end()));
      },
      entry,
      aiEmployees,
      agentTrail: new AgentTrail(runtimePool),
      // AI-BASE-1: the local demo only. In the real sign-in nothing says yet who
      // a run acts as when nobody is signed in, so it is closed there.
      agentRuns: options.localDemoIdentity
        ? Object.freeze({
            scope: {
              tenant_id: identities.runtime.tenantId,
              environment_id: identities.runtime.environmentId,
            },
            ofPerson: (view: RequestRuntimeView, companyId: string) =>
              new AgentRunsOfPerson(
                runtimePool!,
                trustedContextForRequestRuntimeView(view),
                companyId,
              ),
            limitsOf: (view: RequestRuntimeView, companyId: string) =>
              new AgentLimitsOfPerson(
                runtimePool!,
                trustedContextForRequestRuntimeView(view),
                companyId,
              ),
            // Asked for the installation, not for a person: what was done was
            // done, also when they have lost every right since.
            receipt: (operationId: string, key: string) =>
              deedReceipt(runtimePool!, runtimeContext, operationId, key),
          })
        : null,
      addresses,
      recordTemplates,
      recordApprovals,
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
      listFiles,
      fileImport: fileImports(randomBytes(32), undefined, bulkJobs),
      recordWithLines,
      askedShort,
      papers,
      pressTold,
      recordMerges,
      companyMoves,
      linkChanges,
      ownCompanyBills,
      workflowAnswers,
      standingYesHost,
      engines,
      // AI-SEND-1: the same engines for the AI of a person, where chats are kept.
      stepButtons,
      matchItself,
      readySets,
      bookRowsItself,
      figuresOfRecord,
      engineQuestions,
      rowsOfRecord,
      formActs: formActsOver(runtimePool),
      ruleTrial,
      taskInputReview: composedTaskInputReview(
        stockSetupTaskInputReview(runtimePool),
        bankCompletionTaskInputReview(runtimePool),
        bankMatchTaskInputReview(runtimePool),
        bankDiscardTaskInputReview(runtimePool),
        bankDepositTaskInputReview(runtimePool),
        intercompanyTaskInputReview(runtimePool),
        fixedAssetTaskInputReview(runtimePool),
        stockCostTaskInputReview(runtimePool),
        supplierReturnReview(runtimePool, queryGateway),
      ),
      ratePrices: ratePrices(runtimePool),
      chargesSoFar: chargesSoFar(runtimePool, queryGateway),
      priceOfTime: priceOfTime(runtimePool, queryGateway),
      drawings: drawingGateway(runtimePool),
      preparedBills: preparedBills(runtimePool, queryGateway),
      stockDifferences: stockDifferenceRead(runtimePool, queryGateway),
      returnCredit: returnCreditRead(
        runtimePool,
        queryGateway,
        async (view, operationId, company) =>
          (await operationGateway.previewTaskEligibility(
            view as never,
            [operationId],
            company,
          )) === 'eligible',
      ),
      partOfTypes: async (view: RequestRuntimeView) => {
        const { relations } = await storageOf(runtimePool!, view);
        return (entityId: string) => {
          const types = [entityId];
          for (const type of types)
            for (const one of relations)
              if (
                one.ownership === 'parentScopedChild' &&
                one.sourceEntityId === type &&
                !types.includes(one.targetEntityId)
              )
                types.push(one.targetEntityId);
          return types.slice(1);
        };
      },
      booksMoney: booksMoney(runtimePool),
      moneyAccounts: moneyAccounts(runtimePool),
      journalNumber: journalNumber(runtimePool),
      booksAccounts: booksAccounts(runtimePool),
      assistantActs,
      documentSends: documentSendReader(runtimePool, queryGateway),
      itemVoids: openItemVoids(runtimePool, queryGateway),
      documentEmails: documentEmailReader(runtimePool, queryGateway),
      companySender: companySenderReader(runtimePool),
      ...(options.outlookApp && {
        cameBack: outlookReturn({ pool: runtimePool }),
      }),
      mailFiles: mailFiles(runtimePool),
      recordInvoiced: recordInvoicedRead(
        queryGateway,
        storedInvoiceLinks(runtimePool),
      ),
      recordOrdered: recordOrderedRead(queryGateway),
      appUnchecked: appUncheckedRead(runtimePool),
      formAsks: formAsksRead(runtimePool),
      raisedFrom: raisedFromRead(queryGateway, storedInvoiceLinks(runtimePool)),
      madeByPress: madeByPressRead(runtimePool),
      unbilledLines: unbilledLinesRead(runtimePool, queryGateway),
      lineStockPosition: lineStockPositionRead(
        queryGateway,
        undefined,
        (view) => storageOf(runtimePool!, view),
      ),
      journalReversals: journalReversalsRead(runtimePool),
      orderedFor: orderedForRead(queryGateway, runtimePool),
      repeatingJournals: repeats,
      workPlanDates: workPlanDates(
        runtimePool,
        queryGateway,
        operationGateway,
        operationMediation,
      ),
      ledgerFiles,
      // TICK-ACT-1: it finds an engine by the entry's kind, as a button does.
      tickRun: tickRun(
        runtimePool,
        operationGateway,
        operationMediation,
        engines,
      ),
      bulkJobs,
      whoHas: whoHasRead(runtimePool, queryGateway),
      kindShort: kindShortRead(runtimePool, queryGateway),
      bookingPlaces: bookingPlacesRead(runtimePool, queryGateway),
      linkedFigures: recordLinkedFiguresRead(
        queryGateway,
        recordInvoicedRead(queryGateway, storedInvoiceLinks(runtimePool)),
      ),
      stockTracking: stockTrackingScreens(runtimePool),
      dailyStock: dailyStockScreens(runtimePool, queryGateway),
      taxSettings: taxSettingsScreens(runtimePool, policy),
      taxReasons: taxReasonsRead(runtimePool),
      taxReport: createTaxReportGateway({ pool: runtimePool, queryGateway }),
      companiesTogether,
      draftProofs: draftProofsRead(runtimePool),
      stockNumbers: {
        ...stockNumbersRead(runtimePool, queryGateway),
        trace: stockNumberTraceRead(runtimePool, queryGateway),
        ...heldWordsRead(runtimePool, queryGateway),
      },
      creditsWaiting: supplierCreditsWaiting(runtimePool, queryGateway),
      billedBeyond: billedBeyondRead(runtimePool, queryGateway),
      taskJournal: createTaskJournal(runtimePool),
      documents,
      recordImports:
        scanner && scannerPool
          ? new PostgresRecordImportGateway(
              runtimePool,
              scannerPool,
              approvalPool,
              scanner,
              operationGateway,
              queryGateway,
              operationMediation,
              policy,
            )
          : null,
      freshTenantInstallEvidence,
      identity: identities.runtime,
      localDemoActors: options.localDemoIdentity
        ? Object.freeze([
            { key: 'buyer' as const, label: 'Buyer' },
            { key: 'manager' as const, label: 'Manager' },
          ])
        : null,
      identityMode: options.localDemoIdentity
        ? ('LOCAL_DEMO' as const)
        : options.authenticateRequest
          ? ('VERIFIED_EXTERNAL' as const)
          : ('FAIL_CLOSED' as const),
      metrics,
      operationGateway,
      operationMediation,
      queryGateway,
      companyCivilDays,
      companyQueries,
      ownMoney,
      readSnapshot: <T>(
        work: (finishReads: () => Promise<void>) => Promise<T>,
        snapshotOptions?: { readonly retry?: boolean },
      ) =>
        withReadSnapshot(runtimePool!, work, {
          ...snapshotOptions,
          opening: STOCK_PARTS_SHOWN,
        }),
      releaseRoot: serving.releaseRoot,
      triggerEnabledDuringActivation: true as const,
    });
  } catch (error) {
    await Promise.all(
      [
        runtimePool,
        materializerPool,
        modulePool,
        evidencePool,
        scannerPool,
        approvalPool,
        adminPool,
      ]
        .filter((pool): pool is pg.Pool => pool !== undefined)
        .map((pool) => pool.end().catch(() => undefined)),
    );
    throw error;
  }
}

/**
 * PUBLISH-CLEAN-1: trial records a check left live when the program before this
 * one was cut off, archived at the start. One look at what is stored; the
 * service that archives is made only where something is found.
 */
async function clearUnfinishedChecksAtStart(
  adminPool: pg.Pool,
  runtimePool: pg.Pool,
  context: TrustedRequestContext,
  service:
    | (() => Promise<
        Pick<PostgresCustomizationService, 'clearUnfinishedChecks'>
      >)
    | undefined,
): Promise<void> {
  try {
    const leftovers: LeftoverRecord[] = [];
    for (const place of [
      context,
      await existingTrialContext(adminPool, context),
    ])
      if (place)
        leftovers.push(
          ...(
            await withTrustedRequestTransaction(runtimePool, place, (client) =>
              unfinishedChecks(client, place, null, context),
            )
          ).findings.leftovers,
        );
    if (!leftovers.length) return;
    const cleared = service
      ? await (await service()).clearUnfinishedChecks({ waits: true })
      : { left: leftovers.map(recordName) };
    if (cleared)
      console.warn('UNFINISHED_CHECK_CLEARED', JSON.stringify(cleared));
  } catch (error) {
    console.error('UNFINISHED_CHECK_NOT_CLEARED', workerLogDetail(error));
  }
}

async function selectBootRelease(
  options: ComposedApplicationRuntimeOptions,
  identities: ScopeIdentities,
  admin: pg.PoolClient,
  runtimePool: pg.Pool,
  materializerPool: pg.Pool,
  modulePool: pg.Pool,
  runtimeContext: TrustedRequestContext,
) {
  const initialPointer = await readPointer(runtimePool, runtimeContext);
  const previous = await readVerifiedServing(runtimePool, runtimeContext);
  if (previous && options.inventoryScopeProvisioning)
    await provisionInventoryScopeOnClient(
      admin,
      identities.runtime,
      previous.releaseRoot,
      options.inventoryScopeProvisioning,
    );
  let baseReleaseRoot: string | null = null;
  let nextDesign: Uint8Array | null = null;
  try {
    if (
      initialPointer.releaseId &&
      previous &&
      previous.fence !== initialPointer.fence
    )
      throw new Error('the latest swap awaits activation recovery');
    await ensureAuthority(admin, identities);
    const compiledApplication = options.loadCompiledApplication
      ? await options.loadCompiledApplication()
      : options.compiledApplication;
    const releases = parseCompiledApplication(compiledApplication);
    baseReleaseRoot = releases.application.compiled.releaseRoot;
    nextDesign = releases.application.normalizedDefinitionBytes;
    const releaseLineage = releasesForLineage(releases);
    for (let index = 1; index < releaseLineage.length; index += 1) {
      assertExactCompiledTransition(
        releaseLineage[index - 1]!,
        releaseLineage[index]!,
      );
    }
    const approverContext = await trustedContext(identities.approver);
    const systemContext = await trustedContext(identities.system);
    if (!previous && options.inventoryScopeProvisioning)
      await provisionInventoryScopeOnClient(
        admin,
        identities.runtime,
        releases.application.compiled.releaseRoot,
        options.inventoryScopeProvisioning,
      );
    const bootstrapIdentity = await ensurePersistedRelease(
      runtimePool,
      runtimeContext,
      releases.bootstrap,
      null,
    );
    const applicationIdentities: PersistedReleaseIdentity[] = [];
    let parentRevisionId = bootstrapIdentity.revisionId;
    for (const application of releases.applications) {
      const identity = await ensurePersistedRelease(
        runtimePool,
        runtimeContext,
        application,
        parentRevisionId,
      );
      applicationIdentities.push(identity);
      parentRevisionId = identity.revisionId;
    }

    const activation = new PostgresReleaseActivationService(runtimePool);
    let pointer = initialPointer;
    const lineage = [bootstrapIdentity, ...applicationIdentities];
    const candidateInstallId = minted(
      stableUuid(
        `fresh-tenant-install:${runtimeContext.tenantId}:${runtimeContext.environmentId}:${releases.application.compiled.releaseRoot}`,
      ),
    );
    const freshInstall =
      pointer.releaseId === null ||
      (await freshTenantInstallIsIncomplete(
        runtimePool,
        runtimeContext,
        candidateInstallId,
        pointer.releaseId,
        lineage.at(-1)!.releaseId,
      ));
    const installId = freshInstall ? candidateInstallId : null;
    if (pointer.releaseId === null) {
      await ensureFreshTenantIntermediateReleaseAdmitted(
        runtimePool,
        runtimeContext,
        candidateInstallId,
        0,
        bootstrapIdentity,
        releaseLineage[0]!,
        null,
      );
      await assertExactSwapTriggerEnabled(admin);
      const attemptId = await approveInitialRelease(
        runtimePool,
        runtimeContext,
        approverContext,
        pointer,
        bootstrapIdentity,
        releases.bootstrap.compiled,
        { installId: candidateInstallId, lineageOrdinal: 0 },
      );
      const activated = await activateWithExactSwapTrigger(
        admin,
        activation,
        systemContext,
        attemptId,
      );
      if (activated.status !== 'SWAPPED_VERIFIED') {
        throw new Error(
          `bootstrap activation did not verify: ${activated.status}`,
        );
      }
      pointer = await readPointer(runtimePool, runtimeContext);
      if (
        pointer.releaseId !== bootstrapIdentity.releaseId ||
        pointer.pointerId !== activated.pointerId ||
        pointer.fence !== activated.fence
      )
        throw new Error('bootstrap generation changed before readback');
      await observeFreshTenantIntermediateActivation(
        options,
        runtimePool,
        runtimeContext,
        0,
        bootstrapIdentity,
        releases.bootstrap.compiled.releaseRoot,
      );
    }

    const pointerLineageIndex = lineage.findIndex(
      (identity) => identity.releaseId === pointer.releaseId,
    );
    // A tenant customization activated on the lineage tip is served as it is:
    // the first-party lineage has nothing to advance (CUSTOMIZE).
    const tenantServing =
      pointerLineageIndex < 0 && pointer.releaseId !== null
        ? await loadActiveTenantCustomization(
            runtimePool,
            runtimeContext,
            pointer.releaseId,
          )
        : null;
    if (pointerLineageIndex < 0 && !tenantServing) {
      throw new Error(
        'the active pointer names a release outside this composed application lineage',
      );
    }
    if (tenantServing && options.releaseSelection?.kind === 'rollback') {
      refuseReverseTransition(
        'ROLLBACK_TARGET_NOT_IMMEDIATE_PREDECESSOR',
        'the active release is a tenant customization; roll it back with corepack pnpm customize rollback (a change that gives a permission back to every full role is rolled back from the Customize screen by someone who holds it)',
      );
    }
    const activeLineageIndex = tenantServing
      ? lineage.length - 1
      : pointerLineageIndex;
    if (
      !tenantServing &&
      (!freshInstall || activeLineageIndex === lineage.length - 1)
    ) {
      await ensureReleaseAdmitted(
        admin,
        runtimePool,
        runtimeContext,
        lineage[activeLineageIndex]!,
        releaseLineage[activeLineageIndex]!,
        options.providerErrorMappings,
        options.writeInvariants,
        options.capabilityOperationExecutorFactories ?? [],
      );
    }
    const materializer = new PostgresModuleStorageMaterializer(
      materializerPool,
      modulePool,
    );
    let servingLineageIndex = activeLineageIndex;
    if (options.releaseSelection?.kind === 'rollback') {
      const targetIndex = releaseLineage.findIndex(
        (release) =>
          release.compiled.releaseRoot ===
          options.releaseSelection?.targetReleaseRoot,
      );
      if (targetIndex < 1 || targetIndex !== activeLineageIndex - 1) {
        refuseReverseTransition(
          'ROLLBACK_TARGET_NOT_IMMEDIATE_PREDECESSOR',
          'rollback target must be the immediate prior immutable application release',
        );
      }
      const source = releaseLineage[activeLineageIndex]!;
      const target = releaseLineage[targetIndex]!;
      const targetIdentity = lineage[targetIndex]!;
      await ensureReleaseAdmitted(
        admin,
        runtimePool,
        runtimeContext,
        targetIdentity,
        target,
        options.providerErrorMappings,
        options.writeInvariants,
        options.capabilityOperationExecutorFactories ?? [],
      );
      const reverseAuthorization = await withTrustedRequestTransaction(
        runtimePool,
        runtimeContext,
        async (client) =>
          authorizeReverseTransitionIfApplicable(client, runtimeContext, {
            expectedPointerId: pointer.pointerId,
            expectedFence: pointer.fence,
            sourceReleaseId: lineage[activeLineageIndex]!.releaseId,
            targetReleaseId: targetIdentity.releaseId,
          }),
      );
      if (reverseAuthorization === null) {
        // ADR-0047 §6. A profile-only edge: both releases compile the SAME
        // package revision under DIFFERENT compiler-semantic profiles, so
        // `ensurePersistedRelease` reused one revision row and the revision
        // graph has no edge to reverse even though the release lineage does.
        // The index check above already passed, so the target IS the immediate
        // predecessor -- borrowing that code here would misname the cause and
        // send an operator hunting the wrong fault (ADR-0046).
        //
        // BOTH facts are observed, because shared revision alone does not
        // establish the profile as the difference. Compilation identity also
        // folds in the expected active release, the dependency closure and the
        // limits, so a same-revision SAME-profile successor is constructible;
        // it has no revision-parent edge either, and naming it a profile-only
        // edge would be the same misnaming in a new place.
        const activeProfileVersion =
          source.compiled.bundle.releaseManifest.compilerSemanticProfileVersion;
        const targetProfileVersion =
          target.compiled.bundle.releaseManifest.compilerSemanticProfileVersion;
        if (
          targetIdentity.revisionId ===
            lineage[activeLineageIndex]!.revisionId &&
          targetProfileVersion !== activeProfileVersion
        ) {
          refuseReverseTransition(
            'ROLLBACK_ACROSS_PROFILE_ONLY_EDGE',
            `rollback target is the immediate predecessor and shares its package revision, but was compiled under a different compiler-semantic profile (${targetProfileVersion} to ${activeProfileVersion}): the release lineage advances across this edge while the revision lineage does not, so there is no reverse revision edge to authorize`,
          );
        }
        refuseReverseTransition(
          'ROLLBACK_TARGET_NOT_IMMEDIATE_PREDECESSOR',
          'rollback target does not reverse an exact compiled lineage edge',
        );
      }
      assertAgentOperationsPlannable(target);
      await assertExactSwapTriggerEnabled(admin);
      const attemptId = await approveReleaseWithoutStorageTransition(
        runtimePool,
        runtimeContext,
        approverContext,
        pointer,
        source.compiled.releaseRoot,
        targetIdentity,
        target.compiled,
        releaseDiffBinding(source, target, 'reverse'),
        reverseAuthorization,
      );
      const activated = await activateWithExactSwapTrigger(
        admin,
        activation,
        systemContext,
        attemptId,
      );
      if (activated.status !== 'SWAPPED_VERIFIED') {
        throw new Error(
          `composed release rollback did not verify: ${activated.status}`,
        );
      }
      pointer = await readPointer(runtimePool, runtimeContext);
      if (
        pointer.releaseId !== targetIdentity.releaseId ||
        pointer.pointerId !== activated.pointerId ||
        pointer.fence !== activated.fence
      ) {
        throw new Error('composed release rollback selected the wrong target');
      }
      servingLineageIndex = targetIndex;
    } else {
      for (
        let targetIndex = activeLineageIndex + 1;
        targetIndex < lineage.length;
        targetIndex += 1
      ) {
        const source = releaseLineage[targetIndex - 1]!;
        const target = releaseLineage[targetIndex]!;
        const targetIdentity = lineage[targetIndex]!;
        const transition = assertExactCompiledTransition(source, target);
        // BOOKS-PARTS-1: a company that has the buttons keeps this version.
        const goes = freshInstall
          ? null
          : actsThatGoSentence(designOf(source), designOf(target));
        if (goes) throw new Error(goes);
        await assertExactSwapTriggerEnabled(admin);
        const generationId = minted(randomUUID());
        const preparationId = minted(randomUUID());
        let attemptId: MintedUuid;
        const servingTarget = targetIndex === lineage.length - 1;
        if (!freshInstall || servingTarget)
          assertAgentOperationsPlannable(target);
        if (transition.elements.length === 0) {
          if (!freshInstall || servingTarget) {
            await ensureReleaseAdmitted(
              admin,
              runtimePool,
              runtimeContext,
              targetIdentity,
              target,
              options.providerErrorMappings,
              options.writeInvariants,
              options.capabilityOperationExecutorFactories ?? [],
            );
          } else {
            await ensureFreshTenantIntermediateReleaseAdmitted(
              runtimePool,
              runtimeContext,
              candidateInstallId,
              targetIndex,
              targetIdentity,
              target,
              source.compiled.releaseRoot,
            );
          }
          attemptId = await approveReleaseWithoutStorageTransition(
            runtimePool,
            runtimeContext,
            approverContext,
            pointer,
            source.compiled.releaseRoot,
            targetIdentity,
            target.compiled,
            releaseDiffBinding(source, target),
            undefined,
            freshInstall && !servingTarget
              ? { installId: candidateInstallId, lineageOrdinal: targetIndex }
              : undefined,
          );
        } else {
          const prepared = await materializer.prepare({
            context: runtimeContext,
            expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
            generationId,
            initiatedBy: runtimeContext.principalId,
            preparationId,
            targetReleaseId: targetIdentity.releaseId,
          });
          if (!freshInstall || servingTarget) {
            await ensureReleaseAdmitted(
              admin,
              runtimePool,
              runtimeContext,
              targetIdentity,
              target,
              options.providerErrorMappings,
              options.writeInvariants,
              options.capabilityOperationExecutorFactories ?? [],
            );
          } else {
            await ensureFreshTenantIntermediateReleaseAdmitted(
              runtimePool,
              runtimeContext,
              candidateInstallId,
              targetIndex,
              targetIdentity,
              target,
              source.compiled.releaseRoot,
            );
          }
          attemptId = await approveModuleRelease(
            runtimePool,
            runtimeContext,
            approverContext,
            pointer,
            targetIdentity,
            target.compiled,
            prepared,
            preparationId,
            releaseDiffBinding(source, target),
            freshInstall && !servingTarget
              ? { installId: candidateInstallId, lineageOrdinal: targetIndex }
              : undefined,
          );
          const executed = await materializer.executeApprovedAttempt({
            activationAttemptId: attemptId,
            context: runtimeContext,
            coordinatorId: minted(randomUUID()),
            generationId,
          });
          if (executed.disposition !== 'READY_TO_SWAP') {
            throw new Error(
              `module materialization did not become ready: ${executed.disposition}`,
            );
          }
        }
        const activated = await activateWithExactSwapTrigger(
          admin,
          activation,
          systemContext,
          attemptId,
        );
        if (activated.status !== 'SWAPPED_VERIFIED') {
          throw new Error(
            `composed release activation did not verify: ${activated.status}`,
          );
        }
        pointer = await readPointer(runtimePool, runtimeContext);
        if (
          pointer.releaseId !== targetIdentity.releaseId ||
          pointer.pointerId !== activated.pointerId ||
          pointer.fence !== activated.fence
        ) {
          throw new Error(
            'composed release activation selected the wrong target',
          );
        }
        servingLineageIndex = targetIndex;
        if (freshInstall && !servingTarget) {
          await observeFreshTenantIntermediateActivation(
            options,
            runtimePool,
            runtimeContext,
            targetIndex,
            targetIdentity,
            target.compiled.releaseRoot,
          );
        }
      }
    }
    await assertExactSwapTriggerEnabled(admin);
    const applicationIdentity = lineage[servingLineageIndex]!;
    const applicationRelease = releaseLineage[servingLineageIndex]!;
    const freshTenantInstallEvidence = installId
      ? await persistFreshTenantInstallEvidence(
          runtimePool,
          runtimeContext,
          installId,
          lineage,
          releaseLineage,
          applicationIdentity,
          applicationRelease,
        )
      : null;

    const serving =
      tenantServing ??
      servingReleaseFromParsed(
        applicationIdentity.releaseId,
        applicationRelease,
      );
    const verified = await readVerifiedServing(runtimePool, runtimeContext);
    if (
      !verified ||
      verified.releaseId !== serving.releaseId ||
      verified.fence !== pointer.fence
    )
      throw new Error(
        'the selected release has no verified serving generation',
      );
    await reconcileInventoryScopeToPointer(admin, identities.runtime, verified);
    return {
      serving,
      freshTenantInstallEvidence,
      prepareReplay:
        !!tenantServing &&
        (!!options.customization ||
          tenantServing.baseReleaseId !== lineage.at(-1)!.releaseId),
      baseReleaseRoot: releases.application.compiled.releaseRoot,
      diagnostic: null,
      compiledApplication,
    };
  } catch (error) {
    if (error instanceof UnsupportedReleaseRuntimeCapabilityError) throw error;
    const { stockUnitsOut } = await import('./customization-service.js');
    if (!previous || options.releaseSelection?.kind === 'rollback')
      throw stockUnitsOut(error, 'roll back again.') ?? error;
    // UNIT-STOCK-2: a unit that is out keeps the old release live; say so.
    const unitsOut = stockUnitsOut(error, 'start the application again.');
    const verified = await readVerifiedServing(runtimePool, runtimeContext);
    if (!verified) throw error;
    const serving = await loadServingRelease(
      runtimePool,
      runtimeContext,
      verified.releaseId,
    );
    await reconcileInventoryScopeToPointer(admin, identities.runtime, verified);
    const goes =
      nextDesign && !unitsOut
        ? actsThatGoSentence(
            designOf(serving),
            parseNormalizedApplicationPackageJson(nextDesign),
          )
        : null;
    const refusal = {
      status: 'refused' as const,
      ...(goes && { settles: 'keepButtons' as const }),
      code: unitsOut?.code ?? 'CUSTOMIZE_UPGRADE_FAILED',
      message: unitsOut
        ? `${unitsOut.message} The verified release is still live.`
        : ((nextDesign &&
            (releaseFromBeforeSentence(
              designOf(serving),
              parseNormalizedApplicationPackageJson(nextDesign),
            ) ??
              goes)) ??
          'The proposed platform release could not be activated. The verified release is still live.'),
    };
    const diagnostic =
      baseReleaseRoot && /^[a-f0-9]{64}$/u.test(baseReleaseRoot)
        ? await recordUpgradeRefusal(runtimePool, runtimeContext, {
            ...refusal,
            baseReleaseRoot,
            sourceReleaseId: verified.releaseId,
          }).catch(() => refusal)
        : refusal;
    return {
      serving,
      prepareReplay: false,
      freshTenantInstallEvidence: null,
      diagnostic,
      compiledApplication: null,
      baseReleaseRoot,
    };
  }
}

const designOf = ({
  normalizedDefinitionBytes,
}: Pick<ParsedRelease, 'normalizedDefinitionBytes'>) =>
  parseNormalizedApplicationPackageJson(normalizedDefinitionBytes);

function servingReleaseFromParsed(
  releaseId: MintedUuid,
  release: ParsedRelease,
): ServingRelease {
  return Object.freeze({
    normalizedDefinitionBytes: release.normalizedDefinitionBytes,
    projection: (familyId: string) =>
      projectionBinding(release.compiled, familyId),
    releaseId,
    releaseManifest: release.compiled.bundle.releaseManifest,
    releaseRoot: release.compiled.releaseRoot,
  });
}

/** Resolve the active tenant release before attempting any replay. */
async function loadActiveTenantCustomization(
  pool: pg.Pool,
  context: TrustedRequestContext,
  releaseId: MintedUuid,
): Promise<(ServingRelease & { baseReleaseId: MintedUuid | null }) | null> {
  const chain = await withTrustedRequestTransaction(pool, context, (client) =>
    readCustomizationLineage(client, { ...context, releaseId }),
  ).catch(async (error: unknown) => {
    if (
      !(error instanceof CustomizationLineageError) ||
      error.active?.provenance !== 'tenantAuthored' ||
      (await unprovenLivePointer(pool, context)) !== null
    )
      throw error;
    // The registered tenant release has its own serving artifacts. An invalid
    // upgrade edge refuses replay, independently of this verified pointer.
    return null;
  });
  if (chain && chain[0]?.provenance !== 'tenantAuthored') return null;
  return {
    ...(await loadServingRelease(pool, context, releaseId)),
    baseReleaseId: chain?.at(-1)?.release_id ?? null,
  };
}

/**
 * The local demo's grants for one release (CUSTOMIZE: a tenant release's new
 * permissions bind to the same full-release roles the first-party ones do).
 * Each role also receives the engine grants of the capabilities its
 * operation permissions reach (`capabilityEngineGrants`), in the same pass.
 */
export async function provisionLocalDemoReleaseAuthorization(
  adminPool: AdminQueryable,
  identities: ScopeIdentities,
  normalizedDefinitionBytes: Uint8Array,
  capabilityFactories: readonly PostgresCapabilityOperationExecutorFactory[],
): Promise<void> {
  const { operations, queries, permissions } =
    parseNormalizedApplicationPackageJson(normalizedDefinitionBytes);
  const withEngineGrants = (
    granted: readonly CurrentPolicyPermissionBinding[],
  ) => [
    ...granted,
    ...capabilityEngineGrants(operations, granted, capabilityFactories, {
      queries,
      registrations: [reportReadRegistration],
    }),
  ];
  const bindings = [
    // An owner-created priced document declares an override evaluator, never
    // a grant. Provisioning either demo role must also keep a revocation.
    ...releasePolicyBindings(normalizedDefinitionBytes, true).filter(
      ({ permissionId }) => !customCatalogOverride(permissionId),
    ),
    {
      action: 'author',
      permissionId: 'northstar.runtime:permission.customize_author',
      resourceId: 'northstar.runtime:customization.application',
    },
    ADDRESS_CONNECTOR_CONFIGURE_BINDING,
    // AI-EMPLOYEE-S1: the demo manager is the owner who manages AI employees.
    AI_EMPLOYEE_MANAGE_BINDING,
    // TAX-2: the local demo's full role holds the tax catalog permissions.
    ...TAX_CATALOG_BINDINGS,
  ];
  const roles = localDemoRoleBindings(bindings);
  // STOCK-ACCOUNT-SETUP-1 and owner ruling 2026-12-18: a permission whose
  // capability is explicit-role-only is granted to no role implicitly. The
  // full role is granted every binding at once, so it receives none of them
  // (stock setup, intercompany post/reverse, the bank steps:
  // ENGINE-GRANTS-EXPLICIT-1). The manager is the owner's stand-in and, like
  // the owner seat, holds them, except those `localDemoOwnerWithheld` (stock
  // setup), which a test that needs a holder names on a role of its own. The
  // published-role rule is `staff_selected_grants` (0192, 0197, 0201).
  const withheldBy = (
    withheld: (factory: PostgresCapabilityOperationExecutorFactory) => boolean,
  ) => permissionsOfCapabilities(operations, capabilityFactories, withheld);
  const explicitOnly = localDemoFullRoleWithheld(
    { operations, permissions },
    capabilityFactories,
  );
  // CLOCK-FIX-1: "Correct time" is not the owner's by their seat either, so
  // the demo's stand-in starts without it and is named for it like anybody.
  const namedOnly = new Set<string>(
    operations.flatMap((op) =>
      'timeClock' in op && op.timeClock?.operation === 'correct'
        ? [op.permission.targetId]
        : [],
    ),
  );
  const ownerWithheld = withheldBy(
    (factory) =>
      factory.explicitRoleOnly === true &&
      factory.localDemoOwnerWithheld === true,
  );
  await provisionLocalDemoAuthorization(
    adminPool,
    identities.runtime,
    withEngineGrants(
      roles['local-demo-full-release'].filter(
        (binding) => !explicitOnly.has(binding.permissionId),
      ),
    ),
    'local-demo-full-release',
    // BATCH-250A (LABOUR-COST-1 review M3): the demo's full role is the
    // stand-in for a role with all permissions, so, as at a published role's
    // go-live (0217), it loses what a release gives by name only.
    [...byNameOnlyPermissions({ permissions })],
  );
  await provisionLocalDemoAuthorization(
    adminPool,
    identities.manager,
    withEngineGrants(
      roles['local-demo-manager'].filter(
        (binding) =>
          !ownerWithheld.has(binding.permissionId) &&
          !namedOnly.has(binding.permissionId),
      ),
    ),
    'local-demo-manager',
  );
}

/** The app permissions of operations whose capability a factory test picks. */
function permissionsOfCapabilities(
  operations: ParsedApplicationOperations,
  capabilityFactories: readonly PostgresCapabilityOperationExecutorFactory[],
  withheld: (factory: PostgresCapabilityOperationExecutorFactory) => boolean,
): Set<string> {
  const ids = new Set(
    capabilityFactories.filter(withheld).map((factory) => factory.capabilityId),
  );
  return new Set<string>(
    operations.flatMap((op) =>
      op.effect.kind === 'registeredCapabilityEffect' &&
      ids.has(op.effect.capability.targetId)
        ? [op.permission.targetId]
        : [],
    ),
  );
}

/**
 * What the local demo's full role (its stand-in for a role with every
 * permission) is never granted: the app permission of every operation whose
 * capability is `explicitRoleOnly`, and (LABOUR-COST-1) every permission
 * declared given by name only (0216 for published roles). The manager, the
 * owner's stand-in, holds the by-name permissions as the owner seat does.
 */
export function localDemoFullRoleWithheld(
  definition: {
    readonly operations: ParsedApplicationOperations;
    readonly permissions: readonly unknown[];
  },
  capabilityFactories: readonly PostgresCapabilityOperationExecutorFactory[],
): ReadonlySet<string> {
  return new Set([
    ...permissionsOfCapabilities(
      definition.operations,
      capabilityFactories,
      (factory) => factory.explicitRoleOnly === true,
    ),
    ...byNameOnlyPermissions({ permissions: definition.permissions }),
  ]);
}

/**
 * The release bindings each local-demo role is granted (before engine grants).
 * The full role holds every binding but AI employee management, the address
 * connector, template publishing and purchase-order approval; the manager (the
 * owner) holds every binding. `provisionLocalDemoReleaseAuthorization` also
 * withholds from the full role every permission whose capability is
 * `explicitRoleOnly` (stock setup, intercompany post/reverse, the bank steps),
 * and from the manager those also `localDemoOwnerWithheld` (stock setup).
 * Exported so the grant sets can be compared without PostgreSQL (RB-3a D3).
 */
export function localDemoRoleBindings(
  bindings: readonly CurrentPolicyPermissionBinding[],
): Readonly<
  Record<
    'local-demo-full-release' | 'local-demo-manager',
    readonly CurrentPolicyPermissionBinding[]
  >
> {
  return Object.freeze({
    'local-demo-full-release': bindings.filter(
      (binding) =>
        binding !== ADDRESS_CONNECTOR_CONFIGURE_BINDING &&
        binding !== AI_EMPLOYEE_MANAGE_BINDING &&
        !/:permission\.template_(?:publish|assign|disclose)_/u.test(
          binding.permissionId,
        ) &&
        !/:permission\.purchase_order_approve(?:_release_order|_line_changes)?$/u.test(
          binding.permissionId,
        ),
    ),
    'local-demo-manager': bindings,
  });
}

export function parseCompiledApplication(
  input: unknown,
): ParsedApplicationRelease {
  if (!isRecord(input)) {
    throw new TypeError('compiled application envelope is invalid');
  }
  if (input.schemaVersion === compiledApplicationVersion) {
    const application = parseRelease(input.application, 'application');
    return Object.freeze({
      application,
      applications: Object.freeze([application]),
      bootstrap: parseRelease(input.bootstrap, 'bootstrap'),
    });
  }
  if (
    input.schemaVersion !== compiledApplicationLineageVersion ||
    !Array.isArray(input.applications) ||
    input.applications.length === 0
  ) {
    throw new TypeError('compiled application envelope is invalid');
  }
  const applications = Object.freeze(
    input.applications.map((release, index) =>
      parseRelease(release, `applications[${String(index)}]`),
    ),
  );
  return Object.freeze({
    application: applications.at(-1)!,
    applications,
    bootstrap: parseRelease(input.bootstrap, 'bootstrap'),
  });
}

function parseRelease(value: unknown, label: string): ParsedRelease {
  if (
    !isRecord(value) ||
    !isRecord(value.attestation) ||
    !Array.isArray(value.artifacts) ||
    !Array.isArray(value.nodeContracts) ||
    !isRecord(value.releaseManifest) ||
    !Array.isArray(value.stagedArtifactHashes) ||
    typeof value.outputProtocolVersion !== 'string' ||
    typeof value.releaseRoot !== 'string'
  ) {
    throw new TypeError(`compiled ${label} release is invalid`);
  }
  const artifacts = value.artifacts.map((artifact, index) =>
    parseArtifact(artifact, `${label}.artifacts[${String(index)}]`),
  );
  const byHash = new Map(
    artifacts.map((artifact) => [artifact.contentHash, artifact]),
  );
  const stagedArtifacts = value.stagedArtifactHashes.map((hash) => {
    if (typeof hash !== 'string' || !byHash.has(hash)) {
      throw new TypeError(`compiled ${label} staged artifacts are invalid`);
    }
    return byHash.get(hash)!;
  });
  const releaseManifestBytes = decodeBase64(
    value.releaseManifestBytesBase64,
    `${label}.releaseManifestBytesBase64`,
  );
  const normalizedDefinitionBytes = decodeBase64(
    value.normalizedDefinitionBytesBase64,
    `${label}.normalizedDefinitionBytesBase64`,
  );
  const compiled = {
    normalizedDefinitionBytes,
    attestation: value.attestation,
    bundle: {
      artifacts,
      kind: 'compiledReleaseBundle',
      nodeContracts: value.nodeContracts,
      outputProtocolVersion: value.outputProtocolVersion,
      releaseManifest: value.releaseManifest,
      releaseManifestBytes,
    },
    diagnostics: [],
    releaseRoot: value.releaseRoot,
    stagedArtifacts,
    status: 'compiled',
  } as unknown as CompileSuccess;
  return Object.freeze({ compiled, normalizedDefinitionBytes });
}

export function releasesForLineage(
  releases: ParsedApplicationRelease,
): readonly ParsedRelease[] {
  return Object.freeze([releases.bootstrap, ...releases.applications]);
}

function assertExactCompiledTransition(
  source: ParsedRelease,
  target: ParsedRelease,
): StorageTransitionEnvelope {
  const transition = projectionPayload(
    target.compiled,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  if (
    !isRecord(transition) ||
    transition.kind !== 'storageTransitionEnvelope' ||
    transition.schemaVersion !== STORAGE_TRANSITION_ENVELOPE_VERSION ||
    !Array.isArray(transition.elements)
  ) {
    throw new Error(
      'compiled application successor has no valid storage transition',
    );
  }
  const sourceStorage = requiredProjection(
    source.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const targetStorage = requiredProjection(
    target.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  if (
    transition.fromReleaseRoot !== source.compiled.releaseRoot ||
    transition.fromNormalizedDefinitionDigest !==
      source.compiled.bundle.releaseManifest.normalizedDefinitionDigest ||
    transition.fromStorageTargetArtifactRoot !== sourceStorage.artifactRoot ||
    transition.fromStorageTargetSemanticDigest !==
      sourceStorage.semanticDigest ||
    transition.toNormalizedDefinitionDigest !==
      target.compiled.bundle.releaseManifest.normalizedDefinitionDigest ||
    transition.toStorageTargetArtifactRoot !== targetStorage.artifactRoot ||
    transition.toStorageTargetSemanticDigest !== targetStorage.semanticDigest
  ) {
    throw new Error(
      'compiled application transition does not match its declared previous release',
    );
  }
  return transition as unknown as StorageTransitionEnvelope;
}

function projectionPayload(
  compiled: CompileSuccess,
  familyId: string,
): unknown {
  return projectionBinding(compiled, familyId).payload;
}

function parseArtifact(value: unknown, path: string): ContentAddressedArtifact {
  if (
    !isRecord(value) ||
    !['projectionChunk', 'projectionManifest', 'releaseManifest'].includes(
      String(value.artifactKind),
    ) ||
    value.kind !== 'contentAddressedArtifact' ||
    value.mediaType !== 'application/vnd.northstar.canonical+json' ||
    typeof value.contentHash !== 'string' ||
    typeof value.domainTag !== 'string'
  ) {
    throw new TypeError(`${path} is invalid`);
  }
  return {
    artifactKind:
      value.artifactKind as ContentAddressedArtifact['artifactKind'],
    canonicalBytes: decodeBase64(
      value.canonicalBytesBase64,
      `${path}.canonicalBytesBase64`,
    ),
    contentHash: value.contentHash,
    domainTag: value.domainTag,
    kind: 'contentAddressedArtifact',
    mediaType: 'application/vnd.northstar.canonical+json',
  };
}

export async function migrate(pool: pg.Pool, directory: string): Promise<void> {
  const client = await pool.connect();
  try {
    const loaded = await loadMigrations(directory);
    const result = await runMigrations(client, loaded);
    if (
      result.verified.length !== loaded.length ||
      result.verified.some((name, index) => name !== loaded[index]?.name) ||
      result.applied.some(
        (name) => !loaded.some((migration) => migration.name === name),
      )
    ) {
      throw new Error('not every migration was applied and verified');
    }
  } finally {
    client.release();
  }
}

export async function ensureScope(
  pool: pg.Pool,
  tenantSlug: string,
  environmentSlug: string,
): Promise<ScopeIdentities> {
  const tenant = await pool.query<{ id: string }>(
    `INSERT INTO platform.tenants (id, slug)
     VALUES ($1, $2)
     ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug
     RETURNING id`,
    [randomUUID(), tenantSlug],
  );
  const tenantId = required(tenant.rows[0]?.id, 'tenant identity');
  const environment = await pool.query<{ id: string; trial: boolean }>(
    `INSERT INTO platform.environments (tenant_id, id, slug)
     VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, slug) DO UPDATE SET slug = EXCLUDED.slug
     RETURNING id, trial_of IS NOT NULL AS trial`,
    [tenantId, randomUUID(), environmentSlug],
  );
  const environmentId = required(
    environment.rows[0]?.id,
    'environment identity',
  );
  // PUBLISH-CLEAN-1: versions are tried there; nothing is served from it.
  if (environment.rows[0]!.trial)
    throw new Error(`${environmentSlug} is a trial environment`);
  return scopeIdentitiesFor(tenantId, environmentId);
}

/**
 * The service identities of one existing tenant environment, as `ensureScope`
 * derives them, without touching the database (STAFF-DRAFTS-1: the ERP's
 * drafting service has no installer login to run `ensureScope` with).
 */
export function scopeIdentitiesFor(
  tenantId: string,
  environmentId: string,
): ScopeIdentities {
  const principalId = stableUuid(`${tenantId}:local-human`);
  return Object.freeze({
    approver: Object.freeze({
      environmentId,
      principalId: stableUuid(`${tenantId}:local-approver`),
      tenantId,
    }),
    authorityOperatorId: stableUuid(`${tenantId}:authority-operator`),
    runtime: Object.freeze({ environmentId, principalId, tenantId }),
    manager: Object.freeze({
      environmentId,
      principalId: stableUuid(`${tenantId}:local-manager`),
      tenantId,
    }),
    system: Object.freeze({
      environmentId,
      principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
      tenantId,
    }),
  });
}

export async function provisionLocalDemoAuthorization(
  pool: AdminQueryable,
  identity: AuthenticatedIdentity,
  applicationBindings: readonly CurrentPolicyPermissionBinding[],
  roleKey = 'local-demo-full-release',
  /** Permissions this role no longer holds, revoked if held (review M3). */
  revoke: readonly string[] = [],
): Promise<void> {
  const roleId = stableUuid(
    `${identity.tenantId}:${identity.environmentId}:${roleKey === 'local-demo-full-release' ? 'local-demo-role' : roleKey}`,
  );
  const membershipId = stableUuid(
    `${identity.tenantId}:${identity.environmentId}:${identity.principalId}:local-demo-membership`,
  );
  // A held client (the release-scope lock's) is used as is, never released.
  const held = pool instanceof pg.Pool ? null : pool;
  const client = held ?? (await (pool as pg.Pool).connect());
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO platform.current_policy_roles (
         tenant_id, environment_id, role_id, role_key, revoked_at
       ) VALUES ($1,$2,$3,$4,NULL)
       ON CONFLICT (tenant_id, environment_id, role_id)
       DO UPDATE SET role_key = EXCLUDED.role_key, revoked_at = NULL`,
      [identity.tenantId, identity.environmentId, roleId, roleKey],
    );
    for (const binding of [
      ...CURRENT_POLICY_RUNTIME_BINDINGS,
      ...applicationBindings,
    ]) {
      await client.query(
        `INSERT INTO platform.current_policy_permission_grants (
           tenant_id, environment_id, role_id, permission_id, resource_id,
           revoked_at
         ) VALUES ($1,$2,$3,$4,$5,NULL)
         ON CONFLICT (tenant_id, environment_id, role_id, permission_id)
         DO UPDATE SET resource_id = EXCLUDED.resource_id, revoked_at = NULL`,
        [
          identity.tenantId,
          identity.environmentId,
          roleId,
          binding.permissionId,
          binding.resourceId,
        ],
      );
    }
    if (revoke.length)
      await client.query(
        `UPDATE platform.current_policy_permission_grants
            SET revoked_at = clock_timestamp()
          WHERE (tenant_id, environment_id, role_id) = ($1, $2, $3)
            AND permission_id = ANY($4::text[]) AND revoked_at IS NULL`,
        [identity.tenantId, identity.environmentId, roleId, [...revoke]],
      );
    await client.query(
      `INSERT INTO platform.current_policy_memberships (
         tenant_id, environment_id, membership_id, principal_id, role_id,
         legal_entity_id, revoked_at
       ) VALUES ($1,$2,$3,$4,$5,NULL,NULL)
       ON CONFLICT (tenant_id, environment_id, membership_id)
       DO UPDATE SET principal_id = EXCLUDED.principal_id,
                     role_id = EXCLUDED.role_id,
                     legal_entity_id = NULL,
                     revoked_at = NULL`,
      [
        identity.tenantId,
        identity.environmentId,
        membershipId,
        identity.principalId,
        roleId,
      ],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    if (!held) client.release();
  }
}

/**
 * One tenant environment's release-scope lock (CUSTOMIZE review F1): a
 * session advisory lock held on one admin connection across a pointer swap,
 * the pointer re-read and the inventory scope reconcile, so no swap can land
 * between another swap and its reconcile.
 */
export async function withReleaseScopeLock<T>(
  adminPool: pg.Pool,
  identity: AuthenticatedIdentity,
  run: (client: pg.PoolClient) => Promise<T>,
  /**
   * STAFF-DRAFTS-1 (review R5): wait at most this long for the lock, then
   * fail with PostgreSQL's lock-not-available (55P03, retryable) instead of
   * hanging. The ERP's drafting lock and the staff worker set it.
   */
  options: { readonly lockTimeoutMilliseconds?: number } = {},
): Promise<T> {
  const client = await adminPool.connect();
  // PUBLISH-RETRY-1: verification reads whether this lock is held.
  const key = releaseScopeLockKey(identity);
  try {
    if (options.lockTimeoutMilliseconds !== undefined) {
      await client.query(`SELECT set_config('lock_timeout', $1, false)`, [
        `${Math.max(1, Math.floor(options.lockTimeoutMilliseconds))}ms`,
      ]);
      try {
        await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [
          key,
        ]);
      } finally {
        await client.query('RESET lock_timeout');
      }
    } else
      await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [
        key,
      ]);
    try {
      return await run(client);
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [
        key,
      ]);
    }
  } finally {
    client.release();
  }
}

/**
 * GENERATE-POOL-1: the connection that holds the release-scope lock, for a
 * step that takes a pool. The callers queued on the lock may hold every other
 * admin connection until this one gives the lock back, so a second one may
 * never come. The step's transactions run on it one after another; its own
 * session lock is not theirs and stays.
 */
export function lockedConnectionAsPool(client: pg.PoolClient): pg.Pool {
  let turn: Promise<void> = Promise.resolve();
  const connect = async (): Promise<pg.PoolClient> => {
    const before = turn;
    let release!: () => void;
    turn = new Promise((resolve) => {
      release = resolve;
    });
    await before;
    return new Proxy(client, {
      get(target, property) {
        // A connection broken meanwhile fails its holder's next statement.
        if (property === 'release') return release;
        const value: unknown = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
  return { connect } as unknown as pg.Pool;
}

/**
 * Null when the activation that set the live pointer verified, or there is no
 * live release yet; otherwise what is unproven, in words (CUSTOMIZE review
 * R2). The kernel commits a pointer swap before it verifies it, so a cut
 * between the two leaves a live pointer nothing has proven: its swap receipt
 * at the current pointer and fence has no `SWAPPED_VERIFIED` receipt.
 */
export async function unprovenLivePointer(
  runtimePool: pg.Pool,
  context: TrustedRequestContext,
): Promise<string | null> {
  return withTrustedRequestTransaction(runtimePool, context, async (client) => {
    const result = await client.query(
      `SELECT 1 FROM ${servingPointersSql} AS pointer
        WHERE tenant_id=$1 AND environment_id=$2 AND physical_release_id IS NOT NULL
          AND (physical_release_id IS DISTINCT FROM release_id OR physical_fence IS DISTINCT FROM fence)`,
      [context.tenantId, context.environmentId],
    );
    return result.rowCount
      ? 'the current pointer generation has no verified swap receipt'
      : null;
  });
}

/**
 * Sets every inventory scope of one tenant environment to the root of the
 * release the active pointer names, read here -- never a root computed
 * earlier. `contract_release_root` is provenance the posting kernel requires
 * to equal the active release (`INVENTORY_POSTING_RELEASE_MISMATCH`). It
 * re-runs the provisioning function with each scope's own stored policy, so
 * policy stays assert-identical and only the root moves (migration 0019); the
 * entity code and name it validates as non-blank are not stored by it. A
 * company that has no scope yet gets one. Call it
 * holding `withReleaseScopeLock`. Returns the root, or null with no pointer.
 */
export async function reconcileInventoryScopeToPointer(
  client: pg.PoolClient,
  identity: AuthenticatedIdentity,
  expected: PointerState,
): Promise<string | null> {
  const pointer = await client.query<{ content_hash: string }>(
    `WITH generation AS MATERIALIZED (
       SELECT release.content_hash
         FROM ${servingPointersSql} AS pointer
         JOIN platform.tenant_releases AS release USING (tenant_id,environment_id,release_id)
         JOIN platform.active_release_pointers AS physical
           ON physical.tenant_id=pointer.tenant_id AND physical.environment_id=pointer.environment_id
          AND physical.pointer_id=pointer.pointer_id AND physical.fence=$5 AND physical.release_id=$4
        WHERE pointer.tenant_id=$1 AND pointer.environment_id=$2
          AND pointer.pointer_id=$3 AND pointer.release_id=$4 AND pointer.fence=$5
        FOR SHARE OF physical
     ), reconciled AS MATERIALIZED (
       SELECT platform.provision_inventory_scope(
       configuration.tenant_id, configuration.environment_id,
       configuration.legal_entity_id, 'scope', 'scope',
       calendar.time_zone, calendar.business_day_boundary, generation.content_hash,
       configuration.configuration_version, configuration.negative_stock,
       configuration.maximum_backdate_days,
       configuration.adjustment_reason_requirement,
       configuration.transfer_reason_requirement,
       configuration.count_reason_requirement,
       configuration.correction_reason_requirement,
       configuration.rebaseline_reason_requirement,
       configuration.adjustment_approval_threshold,
       configuration.transfer_approval_threshold,
       configuration.count_approval_threshold,
       configuration.correction_approval_threshold,
       configuration.rebaseline_approval_threshold)
       FROM generation CROSS JOIN platform.inventory_posting_configurations AS configuration
       JOIN platform.inventory_tenant_calendars AS calendar
         ON calendar.tenant_id = configuration.tenant_id
      WHERE configuration.tenant_id = $1
        AND configuration.environment_id = $2
        AND configuration.contract_release_root IS DISTINCT FROM generation.content_hash
     ) SELECT content_hash,(SELECT count(*) FROM reconciled) AS scope_count FROM generation`,
    [
      identity.tenantId,
      identity.environmentId,
      expected.pointerId,
      expected.releaseId,
      expected.fence,
    ],
  );
  const root = pointer.rows[0]?.content_hash ?? null;
  if (root !== null) await setUpCompaniesThatStand(client, identity);
  return root;
}

/**
 * COMPANY-2: a company made before companies were set up by the write that
 * makes them gets what it lacks here. One that is archived gets it when it is
 * brought back; one that an unfinished check of a version left gets nothing.
 * One that cannot be set up stops nobody else: it is logged, stays refused
 * goods as it was, and is tried again at the next start or step of Customize.
 */
async function setUpCompaniesThatStand(
  client: pg.PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
): Promise<void> {
  const { tenantId, environmentId } = scope;
  const { rows } = await client.query<{ entity_id: string; company: string }>(
    `SELECT entity_id, company::text AS company
       FROM north_star_internal.companies_set_up_missing($1, $2)`,
    [tenantId, environmentId],
  );
  if (!rows.length) return;
  const unfinished = new Set(
    // With `others` every release is looked at; the one named here is none.
    await leftoverCandidateReleases(client, scope, tenantId, true),
  );
  // The start and Customize hold a lock of the session and no transaction, so
  // there each statement stands for itself. A caller with a transaction of its
  // own keeps it: the savepoint takes back this one company alone.
  const within =
    (
      client as unknown as { getTransactionStatus(): string | null }
    ).getTransactionStatus() === 'T';
  for (const { entity_id: entityId, company } of rows) {
    if (within) await client.query('SAVEPOINT company_that_stands');
    try {
      if (
        !(await leftByUnfinishedCheck(
          client,
          scope,
          { entityId, recordId: company },
          unfinished,
        ))
      )
        await client.query(
          'SELECT north_star_internal.company_stock_begin($1, $2, $3)',
          [tenantId, environmentId, company],
        );
    } catch (error) {
      // "Not now" or "not known" says nothing about this company.
      if (uncertainFailure(error)) throw error;
      if (within)
        await client.query('ROLLBACK TO SAVEPOINT company_that_stands');
      console.error('COMPANY_NOT_SET_UP', {
        company,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
    if (within) await client.query('RELEASE SAVEPOINT company_that_stands');
  }
}

export async function provisionInventoryScope(
  adminPool: pg.Pool,
  identity: AuthenticatedIdentity,
  contractReleaseRoot: string,
  provisioning: InventoryScopeProvisioning,
): Promise<void> {
  await withReleaseScopeLock(adminPool, identity, (client) =>
    provisionInventoryScopeOnClient(
      client,
      identity,
      contractReleaseRoot,
      provisioning,
    ),
  );
}

async function provisionInventoryScopeOnClient(
  client: pg.PoolClient,
  identity: AuthenticatedIdentity,
  contractReleaseRoot: string,
  provisioning: InventoryScopeProvisioning,
) {
  const existing = await client.query<{ contract_release_root: string }>(
    `SELECT contract_release_root
       FROM platform.inventory_posting_configurations
      WHERE tenant_id = $1 AND environment_id = $2 AND legal_entity_id = $3`,
    [identity.tenantId, identity.environmentId, provisioning.legalEntityId],
  );
  const releaseRoot =
    existing.rows[0]?.contract_release_root ?? contractReleaseRoot;
  await client.query(
    `SELECT platform.provision_inventory_scope(
       $1,$2,$3,$4,$5,$6,$7,$8,$9::smallint,$10,$11,
       $12,$13,$14,$15,$16,$17,$18,$19,$20,$21
     )`,
    [
      identity.tenantId,
      identity.environmentId,
      provisioning.legalEntityId,
      provisioning.entityCode,
      provisioning.entityName,
      provisioning.timeZone,
      provisioning.businessDayBoundary,
      releaseRoot,
      provisioning.configurationVersion,
      provisioning.negativeStock,
      provisioning.maximumBackdateDays,
      provisioning.adjustmentReasonRequirement,
      provisioning.transferReasonRequirement,
      provisioning.countReasonRequirement,
      provisioning.correctionReasonRequirement,
      provisioning.rebaselineReasonRequirement,
      provisioning.adjustmentApprovalThreshold,
      provisioning.transferApprovalThreshold,
      provisioning.countApprovalThreshold,
      provisioning.correctionApprovalThreshold,
      provisioning.rebaselineApprovalThreshold,
    ],
  );
}

async function ensureReleaseApprover(
  pool: AdminQueryable,
  identity: AuthenticatedIdentity,
  authorityOperatorId: string,
): Promise<void> {
  const { tenantId, principalId } = identity;
  const approver = await pool.query<{ eligible: boolean }>(
    `SELECT eligible
       FROM platform.release_approver_eligibility_events
      WHERE tenant_id = $1 AND principal_id = $2
      ORDER BY policy_version DESC LIMIT 1`,
    [tenantId, principalId],
  );
  if (approver.rows[0]?.eligible !== true) {
    await pool.query(
      'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
      [tenantId, principalId, authorityOperatorId, randomUUID()],
    );
  }
}

async function ensureAuthority(
  pool: pg.PoolClient,
  identities: ScopeIdentities,
): Promise<void> {
  const tenantId = identities.runtime.tenantId;
  await ensureReleaseApprover(
    pool,
    identities.approver,
    identities.authorityOperatorId,
  );
  for (const principalId of [
    identities.runtime.principalId,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  ]) {
    const executor = await pool.query<{ authorized: boolean }>(
      `SELECT authorized
         FROM platform.release_executor_authority_events
        WHERE tenant_id = $1 AND principal_id = $2
        ORDER BY policy_version DESC LIMIT 1`,
      [tenantId, principalId],
    );
    if (executor.rows[0]?.authorized !== true) {
      await pool.query(
        'SELECT platform.set_release_executor_authority($1,$2,true,$3,$4)',
        [tenantId, principalId, identities.authorityOperatorId, randomUUID()],
      );
    }
  }
  const control = await pool.query<{
    live_policy_denied: boolean;
    rollout_paused: boolean;
  }>(
    `SELECT live_policy_denied, rollout_paused
       FROM platform.release_activation_control_events
      WHERE tenant_id = $1 AND environment_id = $2 AND rollout_id IS NULL
      ORDER BY policy_version DESC LIMIT 1`,
    [tenantId, identities.runtime.environmentId],
  );
  if (
    control.rows[0]?.live_policy_denied !== false ||
    control.rows[0]?.rollout_paused !== false
  ) {
    await pool.query(
      `SELECT platform.set_release_activation_control(
         $1,$2,NULL,false,false,$3,$4
       )`,
      [
        tenantId,
        identities.runtime.environmentId,
        identities.authorityOperatorId,
        randomUUID(),
      ],
    );
  }
}

/** A staged release already belongs to another parent or authorship. */
export class PersistedReleaseConflict extends Error {
  override readonly name = 'PersistedReleaseConflict';
  readonly code = 'CUSTOMIZE_RELEASE_REVISION_CONFLICT' as const;
}

export async function ensurePersistedRelease(
  pool: pg.Pool,
  context: TrustedRequestContext,
  release: ParsedRelease,
  parentRevisionId: MintedUuid | null,
  provenance: 'firstParty' | 'tenantAuthored' = 'firstParty',
): Promise<PersistedReleaseIdentity> {
  // A release already staged for this root carries its own revision: return
  // that one (CUSTOMIZE review F2). Two identical drafts racing could each mint
  // a revision; the release links one, and the patch must record the same.
  const existing = await withTrustedRequestTransaction(
    pool,
    context,
    async (client) =>
      client.query<{
        parent_revision_id: MintedUuid | null;
        provenance: string;
        release_id: MintedUuid;
        revision_id: MintedUuid;
        verification_evidence_id: MintedUuid;
      }>(
        `SELECT release.release_id, release.verification_evidence_id,
                revision.revision_id, revision.provenance,
                revision.parent_revision_id
           FROM platform.tenant_releases AS release
           JOIN platform.app_package_revisions AS revision
             ON revision.tenant_id = release.tenant_id
            AND revision.revision_id = release.app_package_revision_id
          WHERE release.tenant_id = $1 AND release.environment_id = $2
            AND release.content_hash = $3
          ORDER BY release.created_at LIMIT 1`,
        [context.tenantId, context.environmentId, release.compiled.releaseRoot],
      ),
  );
  const stagedRow = existing.rows[0];
  if (stagedRow) {
    if (
      provenance === 'tenantAuthored' &&
      (stagedRow.provenance !== 'tenantAuthored' ||
        stagedRow.parent_revision_id !== parentRevisionId)
    ) {
      throw new PersistedReleaseConflict(
        'this release is already recorded under a different parent or authorship; nothing was recorded',
      );
    }
    return Object.freeze({
      evidenceId: stagedRow.verification_evidence_id,
      releaseId: stagedRow.release_id,
      revisionId: stagedRow.revision_id,
    });
  }
  const normalizedDefinition = parseNormalizedApplicationPackageJson(
    release.normalizedDefinitionBytes,
  );
  const digest = canonicalizeAndHash(normalizedDefinition);
  const existingRevision = await withTrustedRequestTransaction(
    pool,
    context,
    async (client) =>
      client.query<{ revision_id: MintedUuid }>(
        // A tenant-authored revision is reused only under the same parent:
        // the rollback policy reads that edge (ADR-0013).
        `SELECT revision_id
           FROM platform.app_package_revisions
          WHERE tenant_id = $1 AND content_hash = $2
            AND ($3::text = 'firstParty'
                 OR (provenance = $3 AND parent_revision_id = $4))
          ORDER BY created_at LIMIT 1`,
        [context.tenantId, digest.contentHash, provenance, parentRevisionId],
      ),
  );
  let revisionId = existingRevision.rows[0]?.revision_id;
  const repository = new PostgresImmutableReleaseRepository(pool);
  if (!revisionId) {
    revisionId = minted(randomUUID());
    await repository.storeAppPackageRevision(context, {
      canonicalizationProfileVersion: CANONICALIZATION_PROFILE_VERSION,
      contentHash: digest.contentHash,
      createdBy: context.principalId,
      desiredState: release.normalizedDefinitionBytes,
      hashAlgorithm: CONTENT_HASH_ALGORITHM,
      languageVersion: normalizedDefinition.languageVersion,
      normalizationProfileVersion:
        normalizedDefinition.normalizationProfileVersion,
      parentRevisionId,
      provenance,
      revisionId,
      schemaVersion: normalizedDefinition.schemaVersion,
      tenantId: context.tenantId,
    });
  }
  // No release is staged for this root (the lookup above): stage one. Two
  // identical customization drafts are serialized by the release-scope lock,
  // so the second finds this one (CUSTOMIZE review R4).
  const releaseId = minted(randomUUID());
  const staged = await repository.stageTenantReleaseCandidate(context, {
    appPackageRevisionId: revisionId,
    compiledRelease: release.compiled,
    createdBy: context.principalId,
    environmentId: context.environmentId,
    releaseId,
    tenantId: context.tenantId,
  });
  return Object.freeze({
    evidenceId: staged.verificationEvidenceId,
    releaseId,
    revisionId,
  });
}

/** Structural parity for the registered business operations independent of
 * the acting person's permissions. The gateways still decide every request. */
export function assertAgentOperationsPlannable(release: ParsedRelease): void {
  const definition = designInUse(
    parseNormalizedApplicationPackageJson(release.normalizedDefinitionBytes),
  );
  // BOOKS-PARTS-1: what no page of the company has is not in its release.
  const payload = (family: string) =>
    projectionPayload(release.compiled, family);
  const unplaced = unplacedIn(definition, [
    payload(PROJECTION_FAMILY_IDS.operationCatalog),
  ]);
  const actions = definition.operations.filter(
    (op) => op.lifecycle === 'active' && !unplaced.has(op.operationId),
  );
  if (!actions.length) return;
  const profile = payload(PROJECTION_FAMILY_IDS.agentDiscovery) as {
    operations: { operationId: string; readBackQueryId: string }[];
    queries: { queryId: string }[];
    withheldOperations?: { operationId: string; reason: string }[];
  };
  // OO-2a: an operation the release declares withheld from the assistant (by
  // name and reason, in its agent discovery) is excluded from this parity
  // check, and only such an operation. Any other reason, or a withheld
  // operation the assistant is still offered, refuses the release.
  const withheld = new Set<string>();
  for (const entry of profile.withheldOperations ?? []) {
    if (
      entry.reason !== AGENT_WITHHELD_NOT_YET_EXECUTABLE ||
      profile.operations.some((op) => op.operationId === entry.operationId)
    )
      throw new Error(
        `Assistant withholding of operation ${String(entry.operationId)} is not a declared not-yet-executable withholding`,
      );
    withheld.add(entry.operationId);
  }
  const operations = new Map(
    parsePinnedOperationCatalog(payload(PROJECTION_FAMILY_IDS.operationCatalog))
      .filter((op) => op.lifecycle === 'active')
      .map((op) => [op.operationId, op]),
  );
  const exposed = new Map(
    profile.operations.map((op) => [op.operationId, op.readBackQueryId]),
  );
  const reads = new Set(profile.queries.map((q) => q.queryId));
  const queryCatalog = payload(PROJECTION_FAMILY_IDS.queryCatalog) as {
    queries: {
      queryId: string;
      lifecycle: string;
      queryType: string;
      sourceEntityId: string;
    }[];
  };
  const gets = queryCatalog.queries.filter(
    (q) =>
      q.lifecycle === 'active' && q.queryType === 'get' && reads.has(q.queryId),
  );
  const readBacks = new Map(gets.map((q) => [q.queryId, q.sourceEntityId]));
  const readableEntities = new Set(readBacks.values());
  for (const action of actions) {
    if (withheld.has(action.operationId)) continue;
    const op = operations.get(action.operationId);
    const query = action.readBack.targetId;
    const entity = readBacks.get(query);
    if (
      !op ||
      !entity ||
      op.readBackQueryId !== query ||
      exposed.get(action.operationId) !== query ||
      ('entity' in op.effect && op.effect.entity.targetId !== entity)
    ) {
      throw new Error(
        `Assistant cannot plan and read back declared operation ${action.operationId}`,
      );
    }
    const contract = op.inputContract;
    if (
      !contract ||
      contract.relationInputs.some(
        (r) =>
          r.required &&
          (!r.targetEntityId ||
            !readableEntities.has(r.targetEntityId) ||
            !contract.closedArgumentKeys.includes('relations')),
      ) ||
      (op.effect.kind === 'createRecordEffect' &&
        contract.fields.some(
          (f) =>
            f.required &&
            !contract.assignedFields?.some((a) => a.fieldId === f.fieldId) &&
            (!contract.closedArgumentKeys.includes('values') ||
              !contract.writableFieldIds.includes(f.fieldId)),
        ))
    ) {
      throw new Error(
        `Assistant cannot bind the required inputs of ${action.operationId}`,
      );
    }
  }
}

/**
 * SANDBOXED-LOGIC-2 (owner ruling 3): every logic block passes its own
 * examples through its stored program, or the release is not admitted. Shared
 * by the runtime's admission and, since STAFF-APPROVAL-MERGE-1, the staff
 * worker's own (`admitReleaseVerifiedHere`).
 */
async function refuseReleaseFailingItsExamples(
  release: ParsedRelease,
  /** Its places in the rooms are counted as this company's own. */
  company: string,
): Promise<void> {
  const logicIssues = await releaseLogicBlockIssues(
    JSON.parse(
      Buffer.from(release.normalizedDefinitionBytes).toString('utf8'),
    ) as object,
    { company },
  );
  if (logicIssues.length) throw new LogicBlockReleaseRefusal(logicIssues);
}

export async function ensureReleaseAdmitted(
  /** The installer's login, holding the release scope lock. */
  admin: AdminQueryable,
  pool: pg.Pool,
  context: TrustedRequestContext,
  identity: PersistedReleaseIdentity,
  release: ParsedRelease,
  providerErrorMappings: readonly ModuleProviderErrorMapping[],
  writeInvariants: readonly ModuleWriteInvariantProvider[],
  capabilityOperationExecutorFactories: readonly PostgresCapabilityOperationExecutorFactory[],
  workflowVerifierPool?: pg.Pool,
): Promise<void> {
  const repository = new PostgresImmutableReleaseRepository(pool);
  if (await repository.getTenantRelease(context, identity.releaseId)) return;
  await refuseReleaseFailingItsExamples(release, context.tenantId);
  await new PostgresReleaseVerificationService(
    pool,
    providerErrorMappings,
    capabilityOperationExecutorFactories,
    workflowVerifierPool,
    writeInvariants,
  ).executeSemanticCandidateAndPersist(
    context,
    {
      compiledRelease: release.compiled,
      evidenceId: identity.evidenceId,
      releaseId: identity.releaseId,
    },
    undefined,
    await trialPlaceFor(
      admin,
      pool,
      context,
      release.compiled,
      identity.revisionId,
    ),
  );
  await repository.registerTenantRelease(context, {
    appPackageRevisionId: identity.revisionId,
    compiledRelease: release.compiled,
    createdBy: context.principalId,
    environmentId: context.environmentId,
    releaseId: identity.releaseId,
    tenantId: context.tenantId,
    verificationEvidenceId: identity.evidenceId,
  });
}

/**
 * STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review B2): admission by the staff
 * worker itself. Unlike `ensureReleaseAdmitted`, an admission or evidence row
 * that already exists proves nothing (the runtime login can write both, also
 * while the worker runs). With no stored evidence the worker executes the
 * verification plan and, before persisting it, records the result-set digest
 * it produced through `witness` (a store only the worker's verifier login
 * writes); the evidence that ends up stored must carry that digest. Stored
 * evidence the worker finds is accepted only when the worker recorded its
 * digest earlier (its own pass, cut before it finished); otherwise the
 * candidate is refused (`VERIFICATION_EVIDENCE_NOT_REPRODUCED`). The plan is
 * not executed twice: a second run is not idempotent. The same is asked of a
 * proof found in the trial place (PUBLISH-CLEAN-1): a pass that was cut after
 * it and before the company's own.
 */
export async function admitReleaseVerifiedHere(
  /** The installer's login, holding the release scope lock. */
  admin: AdminQueryable,
  pool: pg.Pool,
  context: TrustedRequestContext,
  identity: PersistedReleaseIdentity,
  release: ParsedRelease,
  providerErrorMappings: readonly ModuleProviderErrorMapping[],
  writeInvariants: readonly ModuleWriteInvariantProvider[],
  capabilityOperationExecutorFactories: readonly PostgresCapabilityOperationExecutorFactory[],
  workflowVerifierPool: pg.Pool | undefined,
  witness: {
    readonly read: () => Promise<string | null>;
    readonly record: (resultSetDigest: string) => Promise<void>;
  },
): Promise<void> {
  await refuseReleaseFailingItsExamples(release, context.tenantId);
  const verification = new PostgresReleaseVerificationService(
    pool,
    providerErrorMappings,
    capabilityOperationExecutorFactories,
    workflowVerifierPool,
    writeInvariants,
  );
  const notReproduced = () =>
    new ReleaseVerificationIntegrityError(
      'VERIFICATION_EVIDENCE_NOT_REPRODUCED',
      'the stored verification evidence is not the evidence the staff worker produced for this candidate',
    );
  const existing = await verification.read(
    context,
    identity.evidenceId,
    release.compiled,
  );
  if (existing) {
    if (existing.resultSetDigest !== (await witness.read()))
      throw notReproduced();
  } else {
    let produced: string | undefined;
    const stored = await verification.executeSemanticCandidateAndPersist(
      context,
      {
        compiledRelease: release.compiled,
        evidenceId: identity.evidenceId,
        releaseId: identity.releaseId,
      },
      async (executed) => {
        produced = executed.resultSetDigest;
        await witness.record(produced);
      },
      {
        ...(await trialPlaceFor(
          admin,
          pool,
          context,
          release.compiled,
          identity.revisionId,
        )),
        beforeTaken: async (resultSetDigest) => {
          if (resultSetDigest !== (await witness.read())) throw notReproduced();
          produced = resultSetDigest;
        },
      },
    );
    // Evidence written by someone else between the read above and the
    // persist is returned without executing: it carries another digest.
    if (produced === undefined || stored.resultSetDigest !== produced)
      throw notReproduced();
  }
  const repository = new PostgresImmutableReleaseRepository(pool);
  if (await repository.getTenantRelease(context, identity.releaseId)) return;
  await repository.registerTenantRelease(context, {
    appPackageRevisionId: identity.revisionId,
    compiledRelease: release.compiled,
    createdBy: context.principalId,
    environmentId: context.environmentId,
    releaseId: identity.releaseId,
    tenantId: context.tenantId,
    verificationEvidenceId: identity.evidenceId,
  });
}

async function observeFreshTenantIntermediateActivation(
  options: ComposedApplicationRuntimeOptions,
  pool: pg.Pool,
  context: TrustedRequestContext,
  lineageOrdinal: number,
  identity: PersistedReleaseIdentity,
  releaseRoot: string,
): Promise<void> {
  if (!options.afterFreshTenantIntermediateActivation) return;
  await options.afterFreshTenantIntermediateActivation(
    Object.freeze({
      lineageOrdinal,
      async loadActiveRuntimeDefinition() {
        await new PostgresRequestRuntimeViewService(pool).load(context);
      },
      releaseId: identity.releaseId,
      releaseRoot,
    }),
  );
}

async function freshTenantInstallIsIncomplete(
  pool: pg.Pool,
  context: TrustedRequestContext,
  installId: MintedUuid,
  activeReleaseId: MintedUuid | null,
  servingReleaseId: MintedUuid,
): Promise<boolean> {
  return withTrustedRequestTransaction(pool, context, async (client) => {
    const result = await client.query<{
      completed: boolean;
      intermediate_count: number;
      resumes_from_intermediate: boolean;
    }>(
      `SELECT EXISTS (
                SELECT 1
                  FROM platform.fresh_tenant_install_evidence
                 WHERE tenant_id = $1
                   AND environment_id = $2
                   AND install_id = $3
              ) AS completed,
              (
                SELECT count(*)::integer
                  FROM platform.fresh_tenant_intermediate_release_admissions
                 WHERE tenant_id = $1
                   AND environment_id = $2
                   AND install_id = $3
              ) AS intermediate_count,
              EXISTS (
                SELECT 1
                  FROM platform.fresh_tenant_intermediate_release_admissions
                 WHERE tenant_id = $1
                   AND environment_id = $2
                   AND install_id = $3
                   AND release_id = $4
              ) AS resumes_from_intermediate`,
      [context.tenantId, context.environmentId, installId, activeReleaseId],
    );
    const state = result.rows[0];
    if (!state || state.completed || state.intermediate_count === 0)
      return false;
    if (
      state.resumes_from_intermediate ||
      activeReleaseId === servingReleaseId
    ) {
      return true;
    }
    throw new Error(
      'incomplete fresh-tenant install does not bind the active release',
    );
  });
}

async function ensureFreshTenantIntermediateReleaseAdmitted(
  pool: pg.Pool,
  context: TrustedRequestContext,
  installId: MintedUuid,
  lineageOrdinal: number,
  identity: PersistedReleaseIdentity,
  release: ParsedRelease,
  sourceReleaseRoot: string | null,
): Promise<void> {
  const evidenceDigest = digest(
    'fresh-tenant-intermediate-release-admission',
    installId,
    String(lineageOrdinal),
    identity.releaseId,
    release.compiled.releaseRoot,
    sourceReleaseRoot ?? 'INITIAL_ACTIVATION',
  ).toString('hex');
  await withTrustedRequestTransaction(pool, context, async (client) => {
    await client.query(
      `SELECT pg_catalog.pg_advisory_xact_lock(
         pg_catalog.hashtextextended(
           format(
             'northstar.fresh-tenant-install/v1:%s:%s:%s',
             $1::uuid,
             $2::uuid,
             $3::uuid
           ),
           0
         )
       )`,
      [context.tenantId, context.environmentId, installId],
    );
    const candidate = await client.query<{
      content_hash: string;
      verification_evidence_id: MintedUuid;
    }>(
      `SELECT content_hash, verification_evidence_id
         FROM platform.tenant_releases
        WHERE tenant_id = $1
          AND environment_id = $2
          AND release_id = $3`,
      [context.tenantId, context.environmentId, identity.releaseId],
    );
    const candidateRow = candidate.rows[0];
    if (
      !candidateRow ||
      candidateRow.content_hash !== release.compiled.releaseRoot ||
      candidateRow.verification_evidence_id !== identity.evidenceId
    ) {
      throw new Error(
        'fresh-tenant intermediate admission does not bind the staged release',
      );
    }
    const verified = await client.query<{ present: boolean }>(
      `SELECT true AS present
         FROM platform.tenant_release_admissions
        WHERE tenant_id = $1
          AND environment_id = $2
          AND release_id = $3`,
      [context.tenantId, context.environmentId, identity.releaseId],
    );
    if (verified.rows[0]) {
      throw new Error(
        'fresh-tenant intermediate release already has semantic verification admission',
      );
    }
    await client.query(
      `INSERT INTO platform.fresh_tenant_intermediate_release_admissions (
         tenant_id, environment_id, release_id, release_evidence_id,
         install_id, lineage_ordinal, release_root, source_release_root,
         evidence_version, evidence_digest, admitted_by
       )
       SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11
        WHERE NOT EXISTS (
          SELECT 1
            FROM platform.fresh_tenant_intermediate_release_admissions
           WHERE tenant_id = $1
             AND environment_id = $2
             AND release_id = $3
        )`,
      [
        context.tenantId,
        context.environmentId,
        identity.releaseId,
        identity.evidenceId,
        installId,
        lineageOrdinal,
        release.compiled.releaseRoot,
        sourceReleaseRoot,
        freshTenantIntermediateAdmissionVersion,
        evidenceDigest,
        context.principalId,
      ],
    );
    const stored = await client.query<{
      admitted_by: string;
      evidence_digest: string;
      evidence_version: string;
      install_id: string;
      lineage_ordinal: number;
      release_evidence_id: string;
      release_root: string;
      source_release_root: string | null;
    }>(
      `SELECT admitted_by, evidence_digest, evidence_version, install_id,
              lineage_ordinal, release_evidence_id, release_root,
              source_release_root
         FROM platform.fresh_tenant_intermediate_release_admissions
        WHERE tenant_id = $1
          AND environment_id = $2
          AND release_id = $3`,
      [context.tenantId, context.environmentId, identity.releaseId],
    );
    const storedRow = stored.rows[0];
    if (
      !storedRow ||
      storedRow.admitted_by !== context.principalId ||
      storedRow.evidence_digest !== evidenceDigest ||
      storedRow.evidence_version !== freshTenantIntermediateAdmissionVersion ||
      storedRow.install_id !== installId ||
      storedRow.lineage_ordinal !== lineageOrdinal ||
      storedRow.release_evidence_id !== identity.evidenceId ||
      storedRow.release_root !== release.compiled.releaseRoot ||
      storedRow.source_release_root !== sourceReleaseRoot
    ) {
      throw new Error(
        'fresh-tenant intermediate admission differs from the exact install lineage',
      );
    }
  });
}

async function persistFreshTenantInstallEvidence(
  pool: pg.Pool,
  context: TrustedRequestContext,
  installId: MintedUuid,
  lineage: readonly PersistedReleaseIdentity[],
  releases: readonly ParsedRelease[],
  servingIdentity: PersistedReleaseIdentity,
  servingRelease: ParsedRelease,
): Promise<FreshTenantInstallEvidence> {
  if (
    lineage.length !== releases.length ||
    lineage.at(-1)?.releaseId !== servingIdentity.releaseId ||
    releases.at(-1)?.compiled.releaseRoot !==
      servingRelease.compiled.releaseRoot
  ) {
    throw new Error('fresh-tenant evidence does not bind the serving lineage');
  }
  const binding = releaseVerificationBinding(servingRelease.compiled);
  return withTrustedRequestTransaction(pool, context, async (client) => {
    await client.query(
      `SELECT pg_catalog.pg_advisory_xact_lock(
         pg_catalog.hashtextextended(
           format(
             'northstar.fresh-tenant-install/v1:%s:%s:%s',
             $1::uuid,
             $2::uuid,
             $3::uuid
           ),
           0
         )
       )`,
      [context.tenantId, context.environmentId, installId],
    );
    const verification = await client.query<{
      derived_count: number;
      release_root: string;
      result_count: number;
    }>(
      `SELECT evidence.release_root,
              evidence.result_count,
              CASE
                WHEN evidence.impact_analysis_derivation IS NULL THEN 0
                ELSE jsonb_array_length(
                  evidence.impact_analysis_derivation -> 'derivations'
                )
              END AS derived_count
         FROM platform.tenant_release_admissions AS admission
         JOIN platform.release_verification_evidence AS evidence
           ON evidence.tenant_id = admission.tenant_id
          AND evidence.environment_id = admission.environment_id
          AND evidence.verification_evidence_id =
              admission.verification_evidence_id
        WHERE admission.tenant_id = $1
          AND admission.environment_id = $2
          AND admission.release_id = $3`,
      [context.tenantId, context.environmentId, servingIdentity.releaseId],
    );
    const verified = verification.rows[0];
    if (
      !verified ||
      verified.release_root !== servingRelease.compiled.releaseRoot ||
      verified.result_count + verified.derived_count !==
        binding.plan.scenarios.length
    ) {
      throw new Error(
        'fresh-tenant serving release does not carry its complete scenario partition',
      );
    }

    const intermediate = await client.query<{
      lineage_ordinal: number;
      release_id: MintedUuid;
      release_root: string;
      semantic_admission: boolean;
      source_release_root: string | null;
    }>(
      `SELECT intermediate.lineage_ordinal,
              intermediate.release_id,
              intermediate.release_root,
              EXISTS (
                SELECT 1
                  FROM platform.tenant_release_admissions AS semantic
                 WHERE semantic.tenant_id = intermediate.tenant_id
                   AND semantic.environment_id = intermediate.environment_id
                   AND semantic.release_id = intermediate.release_id
              ) AS semantic_admission,
              intermediate.source_release_root
         FROM platform.fresh_tenant_intermediate_release_admissions
              AS intermediate
        WHERE intermediate.tenant_id = $1
          AND intermediate.environment_id = $2
          AND intermediate.install_id = $3
        ORDER BY intermediate.lineage_ordinal`,
      [context.tenantId, context.environmentId, installId],
    );
    const expectedIntermediate = lineage
      .slice(0, -1)
      .map((identity, index) => ({
        lineage_ordinal: index,
        release_id: identity.releaseId,
        release_root: releases[index]!.compiled.releaseRoot,
        semantic_admission: false,
        source_release_root:
          index === 0 ? null : releases[index - 1]!.compiled.releaseRoot,
      }));
    if (
      JSON.stringify(intermediate.rows) !== JSON.stringify(expectedIntermediate)
    ) {
      throw new Error(
        'fresh-tenant intermediate admission set does not match the exact lineage',
      );
    }

    const document: FreshTenantInstallEvidence = Object.freeze({
      appliedTransitions: Object.freeze(
        releases.slice(1).map((release, index) =>
          Object.freeze({
            sourceReleaseRoot: releases[index]!.compiled.releaseRoot,
            targetReleaseRoot: release.compiled.releaseRoot,
          }),
        ),
      ),
      nonServingReleasesWithoutScenarioExecution: Object.freeze(
        expectedIntermediate.map((release) =>
          Object.freeze({
            releaseId: release.release_id,
            releaseRoot: release.release_root,
          }),
        ),
      ),
      schemaVersion: FRESH_TENANT_INSTALL_EVIDENCE_VERSION,
      servingRelease: Object.freeze({
        releaseId: servingIdentity.releaseId,
        releaseRoot: servingRelease.compiled.releaseRoot,
        scenarioCount: binding.plan.scenarios.length,
      }),
    });
    const recorded = await client.query<{ evidence_digest: string }>(
      `SELECT platform.record_fresh_tenant_install_evidence(
         $1,$2,$3,$4,$5
       ) AS evidence_digest`,
      [
        installId,
        servingIdentity.releaseId,
        servingRelease.compiled.releaseRoot,
        binding.plan.scenarios.length,
        document,
      ],
    );
    const evidenceDigest = recorded.rows[0]?.evidence_digest;
    if (!evidenceDigest) {
      throw new Error('fresh-tenant evidence recorder returned no digest');
    }
    const stored = await client.query<{
      created_by: string;
      evidence_digest: string;
      evidence_document: unknown;
      evidence_version: string;
      serving_release_id: string;
      serving_release_root: string;
      serving_scenario_count: number;
    }>(
      `SELECT created_by, evidence_digest, evidence_document, evidence_version,
              serving_release_id, serving_release_root, serving_scenario_count
         FROM platform.fresh_tenant_install_evidence
        WHERE tenant_id = $1
          AND environment_id = $2
          AND install_id = $3`,
      [context.tenantId, context.environmentId, installId],
    );
    const storedRow = stored.rows[0];
    if (
      !storedRow ||
      storedRow.created_by !== context.principalId ||
      storedRow.evidence_digest !== evidenceDigest ||
      canonicalize(storedRow.evidence_document) !== canonicalize(document) ||
      storedRow.evidence_version !== FRESH_TENANT_INSTALL_EVIDENCE_VERSION ||
      storedRow.serving_release_id !== servingIdentity.releaseId ||
      storedRow.serving_release_root !== servingRelease.compiled.releaseRoot ||
      storedRow.serving_scenario_count !== binding.plan.scenarios.length
    ) {
      throw new Error(
        'fresh-tenant install evidence differs from the completed lineage',
      );
    }
    return document;
  });
}

async function approveInitialRelease(
  pool: pg.Pool,
  context: TrustedRequestContext,
  approverContext: TrustedRequestContext,
  pointer: PointerState,
  target: PersistedReleaseIdentity,
  compiled: CompileSuccess,
  freshTenantBinding: FreshTenantPreparationBinding,
): Promise<MintedUuid> {
  const receiptId = minted(randomUUID());
  const preparationId = minted(randomUUID());
  const targetRoot = Buffer.from(compiled.releaseRoot, 'hex');
  await withTrustedRequestTransaction(pool, context, async (client) => {
    await client.query(
      `INSERT INTO platform.transition_preparation_receipts (
         tenant_id, environment_id, receipt_id, receipt_version,
         source_release_id, source_manifest_root, target_release_id,
         target_manifest_root, transition_scope, storage_domain_id,
         schema_generation, compiler_facts_version, compiler_facts_digest,
         compiler_transition_class, compiler_static_compatibility,
         compiler_exact_pair, executor_evidence_version,
         executor_evidence_digest, executor_applied_state, executor_exact_pair,
         compatibility_policy_version, compatibility_policy_verdict,
         recovery_mode
       ) VALUES (
         $1,$2,$3,$4,NULL,NULL,$5,$6,'tenantLocal','tenant-primary-storage',$7,
         $8,$9,'NO_STORAGE_TRANSITION','SATISFIED',true,$10,$11,
         'NOT_REQUIRED',true,$12,'ALLOW','NO_STORAGE_RECOVERY_REQUIRED'
       )`,
      [
        context.tenantId,
        context.environmentId,
        receiptId,
        TRANSITION_PREPARATION_RECEIPT_VERSION,
        target.releaseId,
        targetRoot,
        pointer.fence,
        COMPILER_TRANSITION_FACTS_VERSION,
        digest('initial-compiler-facts', compiled.releaseRoot),
        EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
        digest('initial-executor-evidence', compiled.releaseRoot),
        TRANSITION_COMPATIBILITY_POLICY_VERSION,
      ],
    );
    await insertReleasePreparation(client, {
      bindingKind: 'INITIAL_ACTIVATION',
      bindingVersion: INITIAL_ACTIVATION_BINDING_VERSION,
      compiled,
      context,
      evidenceId: target.evidenceId,
      ...(freshTenantBinding ? { freshTenantBinding } : {}),
      pointer,
      preparationId,
      receiptId,
      sourceRoot: null,
      targetReleaseId: target.releaseId,
      transitionPlanDigest: null,
    });
  });
  return createApproval(
    pool,
    context,
    approverContext,
    preparationId,
    target.releaseId,
  );
}

/**
 * STAFF-DRAFTS-1 (review R1): where a preparation and its receipt are written.
 * By default the caller's own client inserts them; the staff worker instead
 * collects both rows and hands them to `platform.staff_insert_review_preparation`,
 * the only way a staff review becomes visible to reviewers in pilot.
 */
export type PreparationRowWriter = (
  row: 'receipt' | 'preparation',
  values: Readonly<Record<string, unknown>>,
) => Promise<void>;

const PREPARATION_ROW_TABLES = Object.freeze({
  receipt: 'platform.transition_preparation_receipts',
  preparation: 'platform.release_activation_preparations',
});

export function clientRowWriter(client: pg.PoolClient): PreparationRowWriter {
  return async (row, values) => {
    const columns = Object.keys(values);
    await client.query(
      `INSERT INTO ${PREPARATION_ROW_TABLES[row]} (${columns.join(', ')})
       VALUES (${columns.map((_, index) => '$' + (index + 1)).join(', ')})`,
      Object.values(values),
    );
  };
}

/** The caller owns the transaction, including any author grant check. */
export async function insertModuleReleasePreparation(
  client: pg.PoolClient,
  context: TrustedRequestContext,
  pointer: PointerState,
  target: PersistedReleaseIdentity,
  compiled: CompileSuccess,
  prepared: Awaited<ReturnType<PostgresModuleStorageMaterializer['prepare']>>,
  preparationId: MintedUuid,
  diffBinding: ReleaseDiffBinding,
  freshTenantBinding?: FreshTenantPreparationBinding,
  staffReviewPatchId?: MintedUuid,
  write: PreparationRowWriter = clientRowWriter(client),
): Promise<void> {
  // The approver's diff and the plan the executor prepared are one plan.
  if (
    diffBinding.transitionPlanDigest === null ||
    !Buffer.from(diffBinding.transitionPlanDigest, 'hex').equals(
      Buffer.from(prepared.transitionPlanDigest),
    )
  ) {
    throw new Error(
      'the release diff and the prepared storage transition name different plans',
    );
  }
  const receiptId = minted(randomUUID());
  await write('receipt', {
    tenant_id: context.tenantId,
    environment_id: context.environmentId,
    receipt_id: receiptId,
    receipt_version: TRANSITION_PREPARATION_RECEIPT_V2_VERSION,
    source_release_id: pointer.releaseId,
    source_manifest_root: Buffer.from(prepared.sourceManifestRoot),
    target_release_id: target.releaseId,
    target_manifest_root: Buffer.from(prepared.targetManifestRoot),
    transition_scope: 'sharedDatabase',
    storage_domain_id: 'north_star_module',
    schema_generation: prepared.generationNumber,
    compiler_facts_version: COMPILER_TRANSITION_FACTS_VERSION,
    compiler_facts_digest: digest(
      'module-compiler-facts',
      compiled.releaseRoot,
    ),
    compiler_transition_class: 'REVERSIBLE',
    compiler_static_compatibility: 'SATISFIED',
    compiler_exact_pair: true,
    executor_evidence_version: EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
    executor_evidence_digest: digest(
      'module-executor-evidence',
      compiled.releaseRoot,
    ),
    executor_applied_state: 'APPLIED',
    executor_exact_pair: true,
    compatibility_policy_version: TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
    compatibility_policy_verdict: 'ALLOW',
    recovery_mode: 'REVERSIBLE',
    generation_id: prepared.generationId,
    prepared_subset_digest: Buffer.from(prepared.preparedSubsetDigest),
    remaining_plan_digest: Buffer.from(prepared.remainingPlanDigest),
    executor_schema_state: 'APPLIED',
    executor_data_state: prepared.dataState,
  });
  await insertReleasePreparation(client, {
    bindingKind: 'RELEASE_DIFF',
    bindingVersion: RELEASE_DIFF_BINDING_VERSION,
    compiled,
    context,
    diffBinding,
    evidenceId: target.evidenceId,
    ...(freshTenantBinding ? { freshTenantBinding } : {}),
    ...(staffReviewPatchId ? { staffReviewPatchId } : {}),
    pointer,
    preparationId,
    receiptId,
    sourceRoot: Buffer.from(prepared.sourceManifestRoot),
    targetReleaseId: target.releaseId,
    transitionPlanDigest: Buffer.from(prepared.transitionPlanDigest),
    write,
  });
}

export async function approveModuleRelease(
  pool: pg.Pool,
  context: TrustedRequestContext,
  approverContext: TrustedRequestContext,
  pointer: PointerState,
  target: PersistedReleaseIdentity,
  compiled: CompileSuccess,
  prepared: Awaited<ReturnType<PostgresModuleStorageMaterializer['prepare']>>,
  preparationId: MintedUuid,
  diffBinding: ReleaseDiffBinding,
  freshTenantBinding?: FreshTenantPreparationBinding,
  customizationUpgradeId?: MintedUuid,
): Promise<MintedUuid> {
  await withTrustedRequestTransaction(pool, context, (client) =>
    insertModuleReleasePreparation(
      client,
      context,
      pointer,
      target,
      compiled,
      prepared,
      preparationId,
      diffBinding,
      freshTenantBinding,
    ),
  );
  return createApproval(
    pool,
    context,
    approverContext,
    preparationId,
    target.releaseId,
    customizationUpgradeId,
  );
}

export async function approveReleaseWithoutStorageTransition(
  pool: pg.Pool,
  context: TrustedRequestContext,
  approverContext: TrustedRequestContext,
  pointer: PointerState,
  sourceReleaseRoot: string,
  target: PersistedReleaseIdentity,
  compiled: CompileSuccess,
  diffBinding: ReleaseDiffBinding,
  reverseAuthorization?: ReleaseReverseTransitionAuthorization,
  freshTenantBinding?: FreshTenantPreparationBinding,
  customizationUpgradeId?: MintedUuid,
): Promise<MintedUuid> {
  const preparationId = await prepareReleaseWithoutStorageTransition(
    pool,
    context,
    pointer,
    sourceReleaseRoot,
    target,
    compiled,
    diffBinding,
    reverseAuthorization,
    freshTenantBinding,
  );
  return createApproval(
    pool,
    context,
    approverContext,
    preparationId,
    target.releaseId,
    customizationUpgradeId,
    reverseAuthorization?.recoveryOfAttemptId,
  );
}
export async function prepareReleaseWithoutStorageTransition(
  pool: pg.Pool,
  context: TrustedRequestContext,
  pointer: PointerState,
  sourceReleaseRoot: string,
  target: PersistedReleaseIdentity,
  compiled: CompileSuccess,
  diffBinding: ReleaseDiffBinding,
  reverseAuthorization?: ReleaseReverseTransitionAuthorization,
  freshTenantBinding?: FreshTenantPreparationBinding,
): Promise<MintedUuid> {
  const preparationId = minted(randomUUID());
  await withTrustedRequestTransaction(pool, context, (client) =>
    insertReleasePreparationWithoutStorageTransition(
      client,
      context,
      pointer,
      sourceReleaseRoot,
      target,
      compiled,
      diffBinding,
      preparationId,
      reverseAuthorization,
      freshTenantBinding,
    ),
  );
  return preparationId;
}

/**
 * The caller owns the transaction, including any author grant check.
 * ROLE-PUBLISH-SIGNED-1: a staff-reviewed change without a storage transition
 * names its single reviewed patch, as `insertModuleReleasePreparation` does.
 */
export async function insertReleasePreparationWithoutStorageTransition(
  client: pg.PoolClient,
  context: TrustedRequestContext,
  pointer: PointerState,
  sourceReleaseRoot: string,
  target: PersistedReleaseIdentity,
  compiled: CompileSuccess,
  diffBinding: ReleaseDiffBinding,
  preparationId: MintedUuid,
  reverseAuthorization?: ReleaseReverseTransitionAuthorization,
  freshTenantBinding?: FreshTenantPreparationBinding,
  staffReviewPatchId?: MintedUuid,
  write: PreparationRowWriter = clientRowWriter(client),
): Promise<void> {
  if (pointer.releaseId === null) {
    throw new Error('release advancement requires an active source release');
  }
  const receiptId = minted(randomUUID());
  const sourceRoot = Buffer.from(sourceReleaseRoot, 'hex');
  const targetRoot = Buffer.from(compiled.releaseRoot, 'hex');
  {
    await write('receipt', {
      tenant_id: context.tenantId,
      environment_id: context.environmentId,
      receipt_id: receiptId,
      receipt_version: TRANSITION_PREPARATION_RECEIPT_VERSION,
      source_release_id: pointer.releaseId,
      source_manifest_root: sourceRoot,
      target_release_id: target.releaseId,
      target_manifest_root: targetRoot,
      transition_scope: 'tenantLocal',
      storage_domain_id: 'tenant-primary-storage',
      schema_generation: pointer.fence,
      compiler_facts_version: COMPILER_TRANSITION_FACTS_VERSION,
      compiler_facts_digest: reverseAuthorization
        ? digest(
            'reverse-pointer-transition-facts',
            reverseAuthorization.policyVersion,
            reverseAuthorization.forwardReceiptId,
            reverseAuthorization.forwardTransitionClass,
            reverseAuthorization.forwardRecoveryMode,
            sourceReleaseRoot,
            compiled.releaseRoot,
          )
        : digest(
            'no-storage-compiler-facts',
            sourceReleaseRoot,
            compiled.releaseRoot,
          ),
      compiler_transition_class: 'NO_STORAGE_TRANSITION',
      compiler_static_compatibility: 'SATISFIED',
      compiler_exact_pair: true,
      executor_evidence_version: EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
      executor_evidence_digest: reverseAuthorization
        ? digest(
            'reverse-pointer-storage-preservation',
            reverseAuthorization.policyVersion,
            reverseAuthorization.forwardActivationAttemptId,
            reverseAuthorization.forwardReceiptId,
            sourceReleaseRoot,
            compiled.releaseRoot,
          )
        : digest(
            'no-storage-executor-evidence',
            sourceReleaseRoot,
            compiled.releaseRoot,
          ),
      executor_applied_state: 'NOT_REQUIRED',
      executor_exact_pair: true,
      compatibility_policy_version: TRANSITION_COMPATIBILITY_POLICY_VERSION,
      compatibility_policy_verdict: 'ALLOW',
      recovery_mode: 'NO_STORAGE_RECOVERY_REQUIRED',
    });
    await insertReleasePreparation(client, {
      bindingKind: 'RELEASE_DIFF',
      bindingVersion: RELEASE_DIFF_BINDING_VERSION,
      compiled,
      context,
      diffBinding,
      evidenceId: target.evidenceId,
      ...(freshTenantBinding ? { freshTenantBinding } : {}),
      ...(staffReviewPatchId ? { staffReviewPatchId } : {}),
      pointer,
      preparationId,
      receiptId,
      sourceRoot,
      targetReleaseId: target.releaseId,
      transitionPlanDigest: null,
      write,
    });
  }
}

async function insertReleasePreparation(
  client: pg.PoolClient,
  input: {
    readonly bindingKind: 'INITIAL_ACTIVATION' | 'RELEASE_DIFF';
    readonly bindingVersion: string;
    readonly compiled: CompileSuccess;
    readonly context: TrustedRequestContext;
    /** Absent only for the initial activation, which has no prior release. */
    readonly diffBinding?: ReleaseDiffBinding;
    readonly evidenceId: MintedUuid;
    readonly freshTenantBinding?: FreshTenantPreparationBinding;
    readonly pointer: PointerState;
    readonly preparationId: MintedUuid;
    readonly staffReviewPatchId?: MintedUuid;
    readonly receiptId: MintedUuid;
    readonly sourceRoot: Buffer | null;
    readonly targetReleaseId: MintedUuid;
    readonly transitionPlanDigest: Buffer | null;
    readonly write?: PreparationRowWriter;
  },
): Promise<void> {
  if (input.bindingKind === 'RELEASE_DIFF' && !input.diffBinding) {
    throw new Error('a release-diff preparation requires the release diff');
  }
  const targetRoot = Buffer.from(input.compiled.releaseRoot, 'hex');
  const evidence = input.freshTenantBinding
    ? await client.query<{
        evidence_version: string;
        result_set_digest: string;
      }>(
        `SELECT evidence_version, evidence_digest AS result_set_digest
           FROM platform.fresh_tenant_intermediate_release_admissions
                AS intermediate
          WHERE intermediate.tenant_id = $1
            AND intermediate.environment_id = $2
            AND intermediate.release_evidence_id = $3
            AND intermediate.release_root = $4
            AND intermediate.release_id = $5
            AND intermediate.install_id = $6
            AND intermediate.lineage_ordinal = $7
            AND intermediate.source_release_root IS NOT DISTINCT FROM $8
            AND NOT EXISTS (
              SELECT 1
                FROM platform.fresh_tenant_install_evidence
               WHERE tenant_id = intermediate.tenant_id
                 AND environment_id = intermediate.environment_id
                 AND install_id = intermediate.install_id
            )
            AND NOT EXISTS (
              SELECT 1
                FROM platform.release_verification_evidence
               WHERE tenant_id = $1
                 AND environment_id = $2
                 AND verification_evidence_id = $3
                 AND release_root = $4
            )`,
        [
          input.context.tenantId,
          input.context.environmentId,
          input.evidenceId,
          input.compiled.releaseRoot,
          input.targetReleaseId,
          input.freshTenantBinding.installId,
          input.freshTenantBinding.lineageOrdinal,
          input.sourceRoot?.toString('hex') ?? null,
        ],
      )
    : await client.query<{
        evidence_version: string;
        result_set_digest: string;
      }>(
        `SELECT evidence_version, result_set_digest
           FROM platform.release_verification_evidence
          WHERE tenant_id = $1
            AND environment_id = $2
            AND verification_evidence_id = $3
            AND release_root = $4`,
        [
          input.context.tenantId,
          input.context.environmentId,
          input.evidenceId,
          input.compiled.releaseRoot,
        ],
      );
  const verified = evidence.rows.length === 1 ? evidence.rows[0] : undefined;
  if (!verified) {
    throw new Error(
      'canonical release preparation requires one durable verification or intermediate-install evidence record',
    );
  }
  await (input.write ?? clientRowWriter(client))('preparation', {
    tenant_id: input.context.tenantId,
    environment_id: input.context.environmentId,
    preparation_id: input.preparationId,
    preparation_version: 'northstar.release-activation-preparation/v1',
    expected_pointer_id: input.pointer.pointerId,
    expected_release_id: input.pointer.releaseId,
    expected_fence: input.pointer.fence,
    source_manifest_root: input.sourceRoot,
    target_release_id: input.targetReleaseId,
    target_manifest_root: targetRoot,
    diff_binding_kind: input.bindingKind,
    diff_binding_version: input.bindingVersion,
    release_diff_version:
      input.bindingKind === 'INITIAL_ACTIVATION'
        ? null
        : 'northstar.release-diff/v0-experimental',
    release_diff_algorithm_version:
      input.bindingKind === 'INITIAL_ACTIVATION'
        ? null
        : 'northstar.release-diff-algorithm/v1',
    canonical_diff_digest: input.diffBinding
      ? Buffer.from(input.diffBinding.canonicalDiffDigest, 'hex')
      : digest(
          'canonical-diff',
          input.pointer.pointerId,
          input.compiled.releaseRoot,
        ),
    transition_plan_digest: input.transitionPlanDigest,
    compiler_attestation_digest: Buffer.from(
      input.compiled.attestation.attestationDigest,
      'hex',
    ),
    compiler_version: input.compiled.bundle.releaseManifest.compilerVersion,
    compiler_semantic_profile_version:
      input.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
    compiler_output_protocol_version:
      input.compiled.bundle.releaseManifest.outputProtocolVersion,
    verification_evidence_id: input.evidenceId,
    verification_evidence_version: verified.evidence_version,
    verification_evidence_digest: Buffer.from(
      verified.result_set_digest,
      'hex',
    ),
    capability_support_version: capabilitySupportVersion,
    capability_support_digest: digest(
      'capability-support',
      input.compiled.releaseRoot,
    ),
    capability_support_result: 'SUPPORTED',
    renderer_version: rendererVersion,
    view_schema_version: viewSchemaVersion,
    rendered_diff_evidence_digest: input.diffBinding
      ? Buffer.from(input.diffBinding.renderedDigest, 'hex')
      : digest('rendered-diff', input.compiled.releaseRoot),
    transition_preparation_receipt_id: input.receiptId,
    fresh_tenant_install_id: input.freshTenantBinding?.installId ?? null,
    fresh_tenant_lineage_ordinal:
      input.freshTenantBinding?.lineageOrdinal ?? null,
    reviewed_diff: input.diffBinding?.renderedText ?? null,
    reviewed_counted: input.diffBinding?.counted ?? null,
    staff_review_patch_id: input.staffReviewPatchId ?? null,
  });
}

async function createApproval(
  pool: pg.Pool,
  initiatingContext: TrustedRequestContext,
  approverContext: TrustedRequestContext,
  preparationId: MintedUuid,
  targetReleaseId: MintedUuid,
  customizationUpgradeId?: MintedUuid,
  recoveryOfAttemptId?: MintedUuid,
): Promise<MintedUuid> {
  const activationAttemptId = minted(randomUUID());
  const created = await new PostgresReleaseApprovalService(pool).createApproval(
    approverContext,
    {
      activationAttemptId,
      ...(recoveryOfAttemptId ? { recoveryOfAttemptId } : {}),
      ...(customizationUpgradeId
        ? { customizationUpgradeId, sourceDecisionId: customizationUpgradeId }
        : {}),
      approvalId: minted(randomUUID()),
      approvingHumanId: approverContext.principalId,
      initiatingHumanId: initiatingContext.principalId,
      issuingActorId: approverContext.principalId,
      preparationId,
      targetReleaseId,
    },
  );
  return created.attempt.activationAttemptId;
}

export async function readPointer(
  pool: pg.Pool,
  context: TrustedRequestContext,
): Promise<PointerState> {
  return withTrustedRequestTransaction(pool, context, async (client) => {
    const result = await client.query<{
      fence: string;
      pointer_id: MintedUuid;
      release_id: MintedUuid | null;
    }>(
      `SELECT pointer_id, release_id, fence
         FROM platform.active_release_pointers
        WHERE tenant_id = $1 AND environment_id = $2`,
      [context.tenantId, context.environmentId],
    );
    const row = result.rows[0];
    if (!row) throw new Error('active release pointer is missing');
    return Object.freeze({
      fence: Number.parseInt(row.fence, 10),
      pointerId: row.pointer_id,
      releaseId: row.release_id,
    });
  });
}

/**
 * An admin connection or pool. Holding `withReleaseScopeLock`, pass the held
 * client: a second pool connection can wait forever behind a caller queued on
 * the same lock (CUSTOMIZE review R1).
 */
export type AdminQueryable = pg.Pool | pg.PoolClient;

export async function activateWithExactSwapTrigger(
  adminPool: AdminQueryable,
  activation: PostgresReleaseActivationService,
  systemContext: TrustedRequestContext,
  activationAttemptId: MintedUuid,
) {
  await assertExactSwapTriggerEnabled(adminPool);
  try {
    return await activation.activate(systemContext, { activationAttemptId });
  } finally {
    await assertExactSwapTriggerEnabled(adminPool);
  }
}

export async function assertExactSwapTriggerEnabled(
  pool: AdminQueryable,
): Promise<void> {
  const result = await (pool as pg.PoolClient).query<{ enabled: string }>(
    `SELECT tgenabled AS enabled
       FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'platform.active_release_pointers'::regclass
        AND tgname = 'active_release_pointer_exact_swap'
        AND NOT tgisinternal`,
  );
  if (result.rows[0]?.enabled !== 'O') {
    throw new Error('active_release_pointer_exact_swap is not enabled');
  }
}

export function rolePool(
  databaseUrl: string,
  user: string,
  max: number,
): pg.Pool {
  const connection = new URL(databaseUrl);
  connection.username = user;
  connection.password = '';
  const pool = survivePoolClientErrors(
    new pg.Pool({ connectionString: connection.href, max }),
  );
  // Counting only: a request's statements reach its work meter (SPEED-1).
  return meterPoolStatements(pool);
}

export async function trustedContext(
  identity: AuthenticatedIdentity,
): Promise<TrustedRequestContext> {
  return new AuthenticatedRequestEntryAdapter(async () => identity).enter({});
}

function digest(label: string, ...values: string[]): Buffer {
  const hash = createHash('sha256').update(
    'northstar.composed-application-runtime/v1\0',
  );
  hash.update(label);
  for (const value of values) hash.update('\0').update(value);
  return hash.digest();
}

function stableUuid(label: string): string {
  const bytes = createHash('sha256')
    .update('northstar.local-composed-identity/v1\0')
    .update(label)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function decodeBase64(value: unknown, path: string): Uint8Array {
  if (typeof value !== 'string' || value === '') {
    throw new TypeError(`${path} is invalid`);
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.toString('base64') !== value) {
    throw new TypeError(`${path} is not canonical base64`);
  }
  return new Uint8Array(decoded);
}

function required(value: string | undefined, label: string): string {
  if (!value) throw new Error(`${label} was not persisted`);
  return value;
}

function minted(value: string): MintedUuid {
  return value as MintedUuid;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
