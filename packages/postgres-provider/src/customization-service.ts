import {
  upgradeStandsOf,
  type UpgradeStands,
  isAnswerable,
  leftOpen,
} from '../../customization/src/upgrade-stands.js';
import { partsThatRun } from '../../customization/src/parts-that-run.js';
import { z } from 'zod';
import { answerProblem } from '../../customization/src/upgrade-asks.js';
import {
  proposeAnswers,
  type ProposedAnswer,
  type QuestionRead,
} from '../../customization/src/propose-answers.js';
import {
  goesOnWords,
  recordsWhere,
  strandedWords,
  underWayBefore,
  underWayWords,
  type CountedSort,
  type UnderWay,
  underWayRows,
} from './under-way.js';
import { stepBackHides } from './step-back-text.js';
import { CHANGE_TAKEN_BACK, changeStandsSql } from './change-stands.js';
import { recordUpgradeRefusal } from './upgrade-refusal.js';
import { actsThatGoSentence } from '../../customization/src/acts-that-go.js';
import { holdReviewClaim, type HeldReviewClaim } from './review-claim.js';
import { PAPER } from '../../canonical-model/src/mail-source.js';
import { MAIL_SOURCES } from '../../canonical-model/src/mail-source-ids.js';
import { standsOnPageOf } from '../../canonical-model/src/record-parts.js';
import { enginesInUse } from '../../canonical-model/src/engines-in-use.js';
import {
  type RowRule,
  rowRulesIn,
} from '../../canonical-model/src/row-rule.js';
import { rowRuleLabels } from '../../customization/src/row-rule-words.js';
import type { DraftedRules } from '../../runtime/src/row-rule-trial.js';
import type { OpenCustomerLinks } from '../../canonical-model/src/documents.js';
import { readOpenCustomerLinks } from './open-customer-links.js';
import { OWNER_SEAT_ROLE } from '../../canonical-model/src/time-clock.js';
import {
  touchesCompanyRule,
  changesStandingRule,
} from '../../customization/src/live-company-rules.js';
import { restoredRights } from '../../customization/src/live-rights.js';
import { restoredRightsProblem } from './live-change-rights.js';
import {
  endingMembers,
  returningRevisions,
  reproducesLiveChange,
} from '../../customization/src/live-review.js';
import {
  FILE_HANDED_IN_EVENT_TYPE,
  MAIL_RECEIVED_EVENT_TYPE,
  CLOCK_DUE_EVENT_TYPE,
} from '../../canonical-model/src/workflows.js';
import { isNamedAct } from '../../canonical-model/src/tick-actions.js';
import { engineTransitionMoves } from '../../canonical-model/src/engine-transition-moves.js';
import { countedAtZero, emptiedBy, emptiedNote } from './credit-limit-zero.js';
import { askedOfLastSentence } from './asked-of-last.js';
import { issuedBeforeSentence } from './issued-before.js';
import {
  setupFindingsOf,
  versionOf,
  type SetupFindings,
} from './setup-findings.js';
import {
  nobodyKnewAtTheStorage,
  setUpStopNow,
  SetUpFaultRefusal,
  SetUpNotAskedYet,
  type SetUpStop,
  type StoredDesign,
} from './setup-stop.js';
import {
  SETUP_WAIT_MS,
  setupStopWords,
  type ToldFault,
  type ToldSetUp,
} from '../../canonical-model/src/config-told.js';
import { setUpCures, type SetUpCures, type Tried } from './setup-cures.js';
import type { Change, Worked } from '../../customization/src/config-cure.js';
import {
  asSentAgain,
  type FoundCure,
  type ToldCures,
} from '../../customization/src/config-cure-told.js';
import {
  goesInAlone,
  SMALL_FIXES_GO_IN,
} from '../../customization/src/fix-alone.js';
import { setUpChecker } from './setup-check.js';
import { withinTime } from '../../runtime/src/request-deadline.js';
import { partClockSentence } from './part-clock-due.js';
import {
  leadWithVerificationSentence,
  ownLeftoverRecordIds,
  recordName,
  unfinishedChecks,
  VERIFICATION_REFUSAL_SENTENCES,
} from './verification-leftovers.js';
import { existingTrialContext } from './trial-environment.js';
import type { RegisteredReport } from '../../canonical-model/src/declared-report.js';
import { previewReportIndexes } from './report-index-build.js';
import { customizeChangeTitleFromPayload } from './change-title.js';
import { projectionBinding } from './serving-gateways.js';
import { chooseLabelKeysFromCatalog } from './label-key-choice.js';
import { AuthenticatedRequestEntryAdapter } from '../../runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../runtime/src/request-runtime-view.js';
import { SemanticOperationGateway } from '../../runtime/src/semantic-operation-gateway.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
import {
  PostgresCurrentPolicyGateway,
  currentPolicyBindingsFromPermissions,
} from './current-policy.js';
import {
  checkRetainedWorkflowReplay,
  PostgresReleaseVerificationService,
  ReleaseVerificationIntegrityError,
} from './release-verification-service.js';
import { RemovedWorkflowAction } from './workflow-sdk-version.js';
import type {
  WorkflowDefinition,
  WorkflowTakenOff,
} from '../../canonical-model/src/schemas.js';
import {
  renderWorkflowReview,
  renderWorkflowTakenOff,
  workflowReviewDecision,
} from './workflow-review.js';
import { compileWorkflowUnattendedOperations } from './workflow-verification.js';
import { verifiedGenerationsSql } from './verified-release-generation.js';
import { workerLogDetail } from './worker-log-detail.js';
import { createHash, randomUUID } from 'node:crypto';
import { consumeStaffConfirmation } from './staff-refund-draft.js';
import {
  everyKindOpened,
  readyFormMember,
  mayLoosenApproval,
  openedKinds,
  partWaits,
  reviewableWithoutStorage,
  staffReviewAdmits,
  treesOnlyAdded,
  staffEndingMemberAdmitted,
  staffReturningPartsAdmitted,
  type OpenedKinds,
} from './staff-review-kinds.js';
import { getSystemErrorMap, isDeepStrictEqual } from 'node:util';

import { RECEIPT_POSTED_EVENT } from '../../domain/src/retired-order-bindings.js';
import {
  CanonicalModelError,
  canonicalAuthoredProjection,
  canonicalize,
  normalizeApplicationPackage,
  openItemRoleChange,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  authoredOfStored,
  playedFrom,
  standingMembers,
  type LiveChange,
  workOutInSandbox,
  compileInSandboxWithStepCache,
  createSandboxStepCache,
  type SandboxStepCache,
  SandboxFailure,
  finalFormulaConflict,
  UPGRADE_CODES_V1,
  unadmittedMembers,
  type UpgradeFinding,
  type ReplayDiagnostics,
  type ReplayOrigin,
  type UpgradeCode,
  CUSTOMIZATION_PATCH_VERSION,
  parseCustomizationPatch,
  proposeRecordTypeReuse,
  resolveRecordTypeReuse,
  type ReuseProposal,
  type ReuseReport,
  matchesCustomerCreditRefund,
  matchesBookedRecord,
  matchesLinkedDocument,
  authoredFromStored,
  matchesMoveApproval,
  olderApprovalSpelling,
  recordedApprovals,
  storedAs,
  matchesPriceRule,
  recordsAsStored,
  savedRecordAdditions,
  draftedDrawing,
  recordedChange,
  withoutWritten,
  pinCompiledPostings,
  authoredBindingIdsProblem,
  authoredLineStockIdsProblem,
  authoredLineFillIdsProblem,
  authoredGenerationIdsProblem,
  parseSerializedRelease,
  replayOnStoredParents,
  serializeRelease,
  renderedDiffDigest,
  restingWorkflows,
  storageElements,
  type customizationTargets,
  engineButtonsProblem,
  applyCustomizationPatches,
  bringsEngineButtons,
  withEngineButtons,
  withoutEngineButtons,
  fileImportDraftProblem,
  lineFillDraftProblem,
  offeredForms,
  readOffers,
  type ServesForm,
  draftPatchFromRequest,
  AUTHORING_RULES,
  CHANGE_KINDS,
  repairableRefusalCodes,
  DRAFT_SHAPE_CAPABILITIES,
  type AcknowledgementInput,
  type CheckableDraft,
  type CustomizationRefusalCode as PatchRefusalCode,
  type DraftCheckResult,
  type DraftingModel,
  type DraftingOptions,
  type CustomizationTargets,
  type ChangeSetPreview,
  type CustomizationPatch,
  type SandboxRunnerOptions,
  type SandboxRequest,
  type SandboxStep,
  signatureLineageRefusal,
  consentRevisionPlan,
  memberWhere,
  CONSENT_REVISION_UNREAD,
  draftConsentChange,
  draftSignatureSlot,
  draftSlotRetire,
  resolveSignatureSlot,
  type ConsentRevisionPlan,
  type GuideAudience,
  staffLineReferenceTargets,
  draftedRoleMissingRead,
  addedNameIds,
  returnedAmountProblem,
  returnedNameProblem,
  returningNames,
  storedReturning,
  withReturning,
  draftStarterSteps,
  releaseAuthored as starterDesign,
  starterProgress,
  type StarterChange,
  type StarterDefinition,
  type StarterNames,
  type StarterStepProgress,
  answerKept,
  answersNew,
  fitForm,
  withOtherPart,
  hiddenSubject,
  isHidden,
  type FitForm,
  asChain,
  changeMemberTitle,
  approvalsChanged,
  placeKey,
  UpgradeAnswersSentSchema,
  withAnswers,
  type PartThatRuns,
  type ReplayAnswers,
  type UpgradeAnswer,
  type UpgradeAsk,
  withRulesSwitchedOn,
} from '@north-star/customization';
import {
  changedNumberings,
  startProblem,
  countKey,
  withNotCounted,
} from '../../customization/src/own-numbering.js';
import {
  readWorkflowTrace,
  workflowPicture,
  workflowTrace,
  type WorkflowTrace,
} from '../../canonical-model/src/workflow-picture.js';
import type { Picture } from '../../canonical-model/src/picture.js';
import { wordsOf } from './workflow-acts.js';
import { workflowStartWords } from '../../customization/src/workflow-start-words.js';
import {
  narrowAcknowledgementToDeclared,
  PROJECTION_FAMILY_IDS,
  SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS,
  type CompilerSemanticProfileVersion,
  workflowEngineFactTargets,
  workflowTransitionTargets,
  type StorageTransitionEnvelope,
  type ContentAddressedArtifact,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  declaresOutsideViews,
  newFormerCostProblem,
} from '../../canonical-model/src/outside-view.js';
import { formerCostsOf } from './former-starting-values.js';
import { writeErasingNotes } from './erasing.js';
import { writeOutsideNotes } from './outside-door.js';
import { newShareProblem } from '../../canonical-model/src/billing.js';
import { newNamedApproverProblem } from '../../compiler/src/move-approvals.js';
import { newTickedButtonProblem } from '../../customization/src/ticked-button.js';
import type { MintedUuid } from '@north-star/platform-runtime';
import { workflowScheduleFieldTargets } from '../../canonical-model/src/workflow-schedule.js';
import { clockViewTargets } from '../../canonical-model/src/clock-start.js';
import { proposedStates } from '../../canonical-model/src/workflow-ring.js';
import {
  questionedBlock,
  statedProposal,
} from '../../customization/src/logic-block-draft.js';
import { workflowConditionFieldTargets } from '../../canonical-model/src/workflow-condition.js';
import {
  givesOldStart,
  workflowFileFieldTargets,
} from '../../canonical-model/src/workflow-trigger-events.js';
import {
  STRUCTURE_SENTENCES,
  structureBindings,
} from '../../canonical-model/src/structure.js';
import { storedStructureCycle } from './structure-read.js';
import { RecordTreeStoredRefusal } from './record-tree-swap.js';
import {
  companyPartOffers,
  companyQuestion,
  decideCompanyPart,
  REVIEW_MOVED,
  countPartsAway,
  partReadProblem,
  partsAwayCounted,
  PartStillHeldRefusal,
} from './part-away-count.js';
import { designInUse } from '../../canonical-model/src/parts-away.js';
import { partsHaveWidth } from '../../canonical-model/src/engine-parts.js';
import {
  comesBackAlone,
  newBoxOfAwayPart,
} from '../../customization/src/engine-part-plan.js';
import {
  numbersThere,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import pg from 'pg';

import type { PostgresCapabilityOperationExecutorFactory } from './capability-operation-executor-factory.js';
import {
  activateWithExactSwapTrigger,
  assertAgentOperationsPlannable,
  PersistedReleaseConflict,
  reconcileInventoryScopeToPointer,
  lockedConnectionAsPool,
  withReleaseScopeLock,
  approveModuleRelease,
  insertModuleReleasePreparation,
  insertReleasePreparationWithoutStorageTransition,
  approveReleaseWithoutStorageTransition,
  assertExactSwapTriggerEnabled,
  ensurePersistedRelease,
  ensureReleaseAdmitted,
  admitReleaseVerifiedHere,
  ensureScope,
  migrate,
  parseCompiledApplication,
  provisionLocalDemoReleaseAuthorization,
  readPointer,
  readVerifiedServing,
  unprovenLivePointer,
  type PreparationRowWriter,
  releaseDiffBinding,
  rolePool,
  trustedContext,
  type ParsedRelease,
  type PersistedReleaseIdentity,
  type ScopeIdentities,
} from './composed-application-runtime.js';
import {
  assertStoredComputationsOnEmptyTables,
  recordsUnderChangedRules,
  StoredComputationOnRowsRefusal,
} from './derived-value-admission.js';
import {
  CustomizationLineageError,
  readCustomizationLineage,
} from './customization-lineage.js';
import {
  approvedChange,
  designDigestOf,
  proveStoredRelease,
} from './stored-release-proof.js';
import type { ModuleProviderErrorMapping } from './module-runtime-interpreter.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';
import {
  ModuleStorageMaterializationError,
  PostgresModuleStorageMaterializer,
} from './module-storage-materializer.js';
import { readGuideAudience } from './learn-guide-audience.js';
import { PostgresReleaseActivationService } from './release-activation-service.js';
import {
  authorizeReverseTransitionIfApplicable,
  ReleaseReverseTransitionRefusal,
} from './release-reverse-transition-policy.js';
import {
  assertStaffCustomizationAuthor,
  callStaffReviewFunction,
  withActivationVerifierTransaction,
  isStaffRequest,
  recordStaffCustomizationProposal,
  withReadSnapshot,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import {
  ACTIVE_STAFF_DEFINITION_SQL,
  readableLineReferences,
  readableRefundReferences,
} from './staff-field-preview.js';
import { liveChangeNumbers, liveWords } from './live-change-numbers.js';
import {
  liveChangeShown,
  type LiveChangeShown,
} from '../../customization/src/live-change-shown.js';
import {
  ANSWERS_MARK,
  answersMark,
  answerTitles,
  nothingAdded,
  reviewedBinding,
  reviewedText,
  whatReturns,
  type ReviewedAdditions,
} from './reviewed-text.js';
import {
  parseUpgradeRecord,
  upgradeIdOf,
  type UpgradeRecord,
  type UpgradeRow,
} from './upgrade-record.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { PostgresWorkflowGateway } from './workflow-gateway.js';
import {
  generateWorkflowSdk,
  linksWithoutRecord,
  workflowDraftOperationIds,
  workflowDraftProposedIds,
} from './workflow-sdk.js';
import {
  catalogueReads,
  offeredReads,
  unreadWords,
} from './workflow-engine-reads.js';
import { workflowBesideRoleProblem } from '../../canonical-model/src/role-reads.js';
import {
  WORKFLOW_EXAMPLES_FAIL,
  WORKFLOW_LOST_ITS_GROUND,
  workflowRestsBecause,
  workflowRestsLine,
} from '../../canonical-model/src/workflow-rests.js';
import { workflowLabels } from './workflow-labels.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { workflowAuthoringRules } from './workflow-compile.js';
import { logicBlockCheckIssues, type LogicBlockCheck } from './logic-block.js';
import { CompanyCodeNoRoom } from './company-code-place.js';
import { LogicBlockReleaseRefusal } from './logic-block-runtime.js';
import type { LogicBlockDefinition } from '@north-star/canonical-model';
import {
  LogicBlockDefinitionSchema,
  SHARED_NAMES_PERMISSION_ID,
} from '@north-star/canonical-model';
import {
  changedLogicBlockIssues,
  companyQueryIssues,
  logicBlockUseIssues,
  verifyLogicBlockInSandbox,
  withCompiledLogicBlock,
} from './logic-block-verification.js';
import {
  readWorkflowBundle,
  WorkflowBundleUnreadable,
  storeWorkflowBundle,
  verifyWorkflowBundle,
} from './workflow-bundle.js';

/**
 * Tenant customization over the composed application (CUSTOMIZE packet). A
 * typed patch becomes an append-only patch record (ADR-0013), a tenant-authored
 * child revision of the active one, a staged release compiled in the isolated
 * worker, and a plain-language diff. Nothing here activates anything: drafting
 * changes no pointer and no serving state.
 */
export type { CustomizationTargets } from '@north-star/customization';

export const AUTHORING_CHANNELS = [
  'firstPartyAuthoring',
  'visualBuilder',
  'conversationalAi',
  'importTemplate',
  'declarativeEditor',
] as const;
export type AuthoringChannel = (typeof AUTHORING_CHANNELS)[number];

export type CustomizationRefusalCode =
  | UpgradeCode
  | 'CUSTOMIZE_TARGET_NOT_FOUND'
  | 'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD'
  | 'CUSTOMIZE_NOT_STARTED'
  | 'CUSTOMIZE_STARTER_STEP_REFUSED'
  | 'CUSTOMIZE_BASE_STALE'
  | 'CUSTOMIZE_ANSWERED_ALREADY'
  | 'CUSTOMIZE_UNDER_WAY'
  | 'CUSTOMIZE_ANSWER_NOT_ASKED'
  | 'CUSTOMIZE_BASE_MOVED'
  | 'CUSTOMIZE_ACTIVE_RELEASE_UNKNOWN'
  | 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE'
  | 'CUSTOMIZE_CHANGE_NOT_FOUND'
  | 'CUSTOMIZE_DRAFT_STALE'
  | 'CUSTOMIZE_ONLY_TRIED'
  | 'CUSTOMIZE_DUPLICATE_LABEL'
  | 'CUSTOMIZE_NUMBERING_INVALID'
  | 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS'
  // UNIT-STOCK-2: a unit is out whose way back into stock the change removes.
  | 'CUSTOMIZE_STOCK_UNITS_OUT'
  | 'CUSTOMIZE_UNDER_WAY'
  | 'CUSTOMIZE_PART_RETURNS_USED'
  | 'CUSTOMIZE_ARRIVALS_HELD'
  | 'CUSTOMIZE_SUPPLIER_CREDITS_WAITING'
  | 'CUSTOMIZE_NOT_APPROVED'
  | 'REPORT_INDEX_UNAVAILABLE'
  | 'CUSTOMIZE_ALREADY_ACTIVE'
  | 'CUSTOMIZE_NOTHING_TO_ROLL_BACK'
  | 'CUSTOMIZE_STEP_BACK_ASKED'
  | 'CUSTOMIZE_ANSWERS_WAIT'
  | 'CUSTOMIZE_ANSWERS_CLOSED'
  | 'CUSTOMIZE_ANSWERS_TOO_LARGE'
  | 'CUSTOMIZE_STEP_BACK_OWNER'
  | 'CUSTOMIZE_ACTIVATION_FAILED'
  // WRITE-FENCE-1: the swap is still waiting for in-flight changes (retryable).
  | 'CUSTOMIZE_ACTIVATION_WAITING'
  // ROLLBACK-DRIFT-2: a storage step met a busy table, or lost its database;
  // nothing was switched and the same approval goes on where it stopped.
  | 'CUSTOMIZE_ACTIVATION_DATABASE_BUSY'
  // Fix round F4: a RECONCILING swap whose durable receipt could not be read.
  | 'CUSTOMIZE_ACTIVATION_UNCONFIRMED'
  | 'CUSTOMIZE_ACTIVATION_UNVERIFIED'
  // GO-LIVE-WAIT-1: the staff worker holds the release lock (it is checking
  // another change or making one live); nothing was recorded, retryable.
  | 'CUSTOMIZE_RELEASE_BUSY'
  | 'CUSTOMIZE_RELEASE_REVISION_CONFLICT'
  | 'CUSTOMIZE_ROLLBACK_NOT_REVERSIBLE'
  // OPEN-ITEM-1 s3 fix F1: a release that drops or changes a declared role.
  | 'CUSTOMIZE_OPEN_ITEM_ROLE_KEPT'
  // SIGN-SLOT-CUSTOMIZE S1: an edge that would break a signature lineage rule.
  | 'CUSTOMIZE_SIGNATURE_SLOT_KEPT'
  // S3 (C10): the stored consent maximum could not be read; nothing drafted.
  | 'CUSTOMIZE_CONSENT_REVISION_UNREAD'
  // BOM-3a fix round: lines stored before the structure was declared loop.
  | 'CUSTOMIZE_STRUCTURE_CYCLE_STORED'
  // RECORD-TREE-1: records that are there already do not fit the new tree.
  | 'CUSTOMIZE_RECORD_TREE_STORED'
  // PARTS-1: records hold another value in a box that would go.
  | 'CUSTOMIZE_PART_STILL_HELD'
  // CHANGE-MUST: a record that is there has nothing in what becomes a must.
  | 'CUSTOMIZE_MUSTS_LACKING'
  // STOP-1: it brings something that does not fit; or that could not be asked now.
  | 'CUSTOMIZE_SETUP_FAULT'
  | 'CUSTOMIZE_SETUP_CHECK_BUSY'
  // SANDBOXED-LOGIC-1: a calculation's example failed again at approval.
  | 'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED'
  | 'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED'
  // CODE-ROOM-1: no room for its examples; nothing was tried, so it waits.
  | 'COMPANY_CODE_NO_ROOM'
  // ROLE-PUBLISH-SIGNED-1: a role naming a permission its author cannot delegate.
  | 'CUSTOMIZE_ROLE_NOT_DELEGABLE'
  // STAFF-DRAFTS-1: the ERP's drafting-only service reached an installer step.
  | 'CUSTOMIZE_DRAFTING_ONLY'
  // STAFF-APPROVAL-MERGE-1 (ruling 4): storage reviews are off in this ERP.
  | 'CUSTOMIZE_STORAGE_REVIEWS_OFF'
  // STAFF-DRAFTS-1 (review P2): the same change was saved by someone else first.
  | 'CUSTOMIZE_DRAFTED_BY_ANOTHER'
  // STAFF-DRAFTS-1 (ruling 4): too many reviews are already waiting.
  | 'CUSTOMIZE_REVIEW_LIMIT';

/**
 * BOM-3a fix round (finding 4): a structure declared, or changed, over lines
 * that already loop is refused at activation, naming the loop. Lines entered
 * before the member was active were never checked by the write guard. Read
 * with the live storage: a table or link the candidate adds holds no rows.
 */
async function assertNoStoredStructureCycle(
  pool: pg.Pool,
  context: TrustedRequestContext,
  live: Pick<ParsedRelease, 'compiled'>,
  candidate: Pick<ParsedRelease, 'compiled'>,
): Promise<void> {
  const catalog = (release: Pick<ParsedRelease, 'compiled'>) =>
    projectionBinding(release.compiled, PROJECTION_FAMILY_IDS.operationCatalog)
      .payload;
  const before = new Set(
    structureBindings(catalog(live)).map(({ binding }) =>
      JSON.stringify(binding),
    ),
  );
  const changed = structureBindings(catalog(candidate)).filter(
    ({ binding }) => !before.has(JSON.stringify(binding)),
  );
  if (!changed.length) return;
  const storage = projectionBinding(
    live.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  ).payload as StorageTargetPayloadV1;
  for (const { binding } of changed) {
    // The runtime login, then the module role, as the interpreter reads.
    const loop = await withTrustedRequestTransaction(pool, context, (client) =>
      withModuleRuntimeRole(client, () =>
        storedStructureCycle(client, storage, binding),
      ),
    );
    if (loop)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_STRUCTURE_CYCLE_STORED',
        STRUCTURE_SENTENCES.readCycle(loop),
      );
  }
}

/**
 * OPEN-ITEM-1 s3 fix F1: a declared open-item role is one-way. Its issued
 * numbers count per company and series in a table no release owns, so no
 * activation or rollback drops the role or changes its series.
 */
function assertOpenItemRolesKept(
  live: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
  target: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
): void {
  const change = openItemRoleChange(
    parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
    parseNormalizedApplicationPackageJson(target.normalizedDefinitionBytes),
  );
  if (change)
    throw new CustomizationServiceRefusal(
      'CUSTOMIZE_OPEN_ITEM_ROLE_KEPT',
      `${change.subjectId}: ${change.message}`,
    );
}

/**
 * SIGN-SLOT-CUSTOMIZE S1 (design note 4.1): the same lineage function as the
 * publish edge. A guarded edge never deletes a signature slot, changes its
 * consent ID, lowers its consent revision or rewords a published revision, so
 * a consent number can never come back with new words. The revert after a
 * failed activation and the boot-time rollback stay unguarded on purpose (a
 * failed activation must stay recoverable); the stored floor, C12 and the
 * record section fence them.
 */
function assertSignatureLineageKept(
  live: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
  target: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
  edge: 'publish' | 'rollback',
): void {
  const refusal = signatureLineageRefusal(
    parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
    parseNormalizedApplicationPackageJson(target.normalizedDefinitionBytes),
  );
  if (refusal)
    throw new CustomizationServiceRefusal(
      'CUSTOMIZE_SIGNATURE_SLOT_KEPT',
      refusal[edge],
    );
}

/**
 * The two one-way checks every forward activation runs, live release to
 * target: Customize's `activate` and the staff decision verifier
 * (apps/api/src/staff-decisions.ts, design note 4.1 edge 5) call this one
 * function, so neither can move the pointer around them.
 */
export function assertActivationLineageKept(
  live: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
  target: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
): void {
  assertOpenItemRolesKept(live, target);
  assertSignatureLineageKept(live, target, 'publish');
}

/** The same two for one step back, wherever it is pressed or recorded. */
export function assertStepBackLineageKept(
  live: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
  back: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
): void {
  assertOpenItemRolesKept(live, back);
  assertSignatureLineageKept(live, back, 'rollback');
}

/** WRITE-FENCE-1 ruling A8: the same activation attempt, retried. */
const SWAP_RETRY_BACKOFF_MILLISECONDS = Object.freeze([250, 500, 1000, 2000]);

export class CustomizationServiceRefusal extends Error {
  override readonly name = 'CustomizationServiceRefusal';
  constructor(
    readonly code: CustomizationRefusalCode,
    message: string,
    readonly replayDiagnostics?: ReplayDiagnostics,
  ) {
    super(message);
  }
}

/** A live workflow's code; a damaged one is said to be, and stays listed. */
function shownWorkflowBody(bundle: Buffer): string {
  try {
    const { body } = JSON.parse(bundle.toString('utf8')) as { body?: unknown };
    if (typeof body === 'string') return body;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  return 'The stored code of this workflow cannot be read.';
}

/** CURE-1: refused because what is live is being changed, or is another by now. */
const MOVED: ReadonlySet<string> = new Set<CustomizationRefusalCode>([
  ...(['CUSTOMIZE_DRAFT_STALE', 'CUSTOMIZE_BASE_STALE'] as const),
  ...(['CUSTOMIZE_BASE_MOVED', 'CUSTOMIZE_UNDER_WAY'] as const),
]);
const curesRefused = (code: unknown): Tried => ({
  refused: String(code),
  ...(MOVED.has(String(code)) && { moved: true }),
});

/** STARTER-2: how many drafts on the live design are looked at. */
const STARTER_DRAFTS_READ = 20;

export interface CustomizationServiceOptions {
  readonly acknowledgement: AcknowledgementInput;
  /** Review restored rights in the worker. Closed on every shipped login. */
  readonly reviewLiveRights?: true;
  /**
   * STAFF-APPROVAL-MERGE-1 (orchestrator ruling 4): a change that adds
   * storage is not sent for review from the ERP's drafting screens (the
   * deployment default until packet STORAGE-RETIRE-1 lands); roles and
   * changes without storage are.
   */
  readonly storageReviewsOff?: boolean;
  /**
   * CHAT-BLOCK-1: which sources a page of this server shows by their form.
   * Absent: none, and then none is offered.
   */
  readonly servesForm?: ServesForm;
  /** The checked-in first-party lineage (`app.compiled/`). */
  readonly compiledApplication: unknown;
  /** The first-party authored package (`app.authored.json`). */
  readonly firstPartyAuthored: Readonly<Record<string, unknown>>;
  readonly sandbox?: SandboxRunnerOptions;
  /** Test seam (BATCH-257): a store whose size and content a test reads. */
  readonly stepCache?: SandboxStepCache;
  /** Verification of a candidate runs the same executors serving does. */
  readonly capabilityOperationExecutorFactories?: readonly PostgresCapabilityOperationExecutorFactory[];
  readonly providerErrorMappings?: readonly ModuleProviderErrorMapping[];
  /** Required: a candidate's verification writes through the same invariants. */
  readonly writeInvariants: readonly ModuleWriteInvariantProvider[];
  /**
   * The local demo's full-release roles receive a tenant release's new
   * permissions at activation, exactly as boot grants first-party ones.
   */
  readonly localDemoIdentity?: true;
  /** STARTER-2: the ready-made companies, as data (composition root). */
  readonly starters?: readonly StarterDefinition[];
  /**
   * The model a plain-English request is drafted with (slice 4); opened on
   * first use, so a missing key fails only that request.
   */
  readonly draftingModel?: () => Promise<DraftingModel>;
  /**
   * Test seam: runs after a swap and before the inventory scope reconcile,
   * while the release-scope lock is held.
   */
  readonly afterSwapBeforeScope?: () => Promise<void>;
  /**
   * STAFF-DRAFTS-1 (review R5): how long the release-scope lock is waited for
   * before a retryable refusal. The staff worker sets it; absent, it waits.
   */
  readonly releaseLockTimeoutMilliseconds?: number;
  /**
   * Test seam (review R5 control): runs after the worker staged a review's
   * storage and before it inserts the preparation (a cut there leaves an
   * orphan the next pass retires). Never set by `staff worker`.
   */
  readonly afterReviewStorageStaged?: () => Promise<void>;
  /**
   * Test seam (STAFF-APPROVAL-MERGE-1, review B2): runs after the worker
   * verified and admitted a requested review's candidate and before it
   * records that it did. Never set by `staff worker`.
   */
  readonly afterReviewCandidateAdmitted?: () => Promise<void>;
  /**
   * Test seam: the activation kernel a swap runs through (default: the
   * PostgreSQL kernel over the runtime pool). A test cuts it between the
   * pointer swap and its verification.
   */
  readonly activationKernel?: (
    runtimePool: pg.Pool,
  ) => PostgresReleaseActivationService;
  /** STOP-1: what refuses a set-up with a proven fault. Absent: as the switch says
   * (`SETUP_FAULT_STOPS`); only a test gives its own. */
  readonly setUpStop?: SetUpStop | null;
  /** STOP-FIXES-1: whether a small fix goes into a change without being asked.
   * Absent: as the switch says (`SMALL_FIXES_GO_IN`); only a test gives its own. */
  readonly smallFixes?: boolean;
  /**
   * Test seam (OWNER-SEAT-3): runs when staging an upgrade after its storage
   * generation is prepared and before admission, under the release-scope lock.
   */
  readonly afterStagedStorage?: () => Promise<void>;
  /**
   * Test seam (STAFF-APPROVAL-MERGE-1, review M4): runs right after the
   * upgrade inserter committed its preparation; a throw here stands for a
   * reply lost after the commit.
   */
  readonly afterUpgradePreparationInserted?: () => Promise<void>;
}

export interface CustomizationConnection {
  readonly adminPool: pg.Pool;
  readonly identities: ScopeIdentities;
  readonly materializerPool: pg.Pool;
  readonly modulePool: pg.Pool;
  readonly runtimePool: pg.Pool;
}

/**
 * STAFF-DRAFTS-1 (design option B, review P1): the ERP process drafts on its
 * own runtime login. This connection has no admin, materializer or module
 * pool at all, so no drafting call can reach an installer step; one that
 * tries is refused `CUSTOMIZE_DRAFTING_ONLY`.
 */
export interface StaffDraftingConnection {
  readonly draftingOnly: true;
  readonly identities: ScopeIdentities;
  readonly runtimePool: pg.Pool;
}

/** STAFF-DRAFTS-1: the closed set of reasons the staff worker refuses a review. */
export const STAFF_REVIEW_REFUSAL_CODES = Object.freeze([
  'STALE',
  'GRANT_LOST',
  'SESSION_ENDED',
  'ACCOUNT_INACTIVE',
  'NOT_REPRODUCIBLE',
  'KIND_NOT_ADMITTED',
  'STORAGE_REFUSED',
  'REPORT_INDEX_UNAVAILABLE',
  'ANOTHER_REVIEW_PENDING',
  'ROLE_NOT_DELEGABLE',
  'POSTING_CONFLICT',
  'OWNER_SEAT_REQUIRED',
  'RIGHT_COMES_BACK',
  'STEP_BACK_REFUSED',
  'ANSWERS_REFUSED',
  'INTERNAL',
] as const);
export type StaffReviewRefusalCode =
  (typeof STAFF_REVIEW_REFUSAL_CODES)[number];

/**
 * STAFF-APPROVAL-MERGE-1 (orchestrator ruling 4): what the author reads when
 * a change that adds storage is not sent for review from this screen.
 */
export const STAFF_STORAGE_REVIEWS_OFF =
  'This change adds storage (a new field or record type), and this installation is set not to send those for review from this screen. Changes without storage, such as staff roles, can be sent. Ask your administrator to turn on storage reviews (STAFF_ERP_DRAFTING=on).';

/** STAFF-DRAFTS-1 (ruling 4): mirrors of the migration's named limits. */
export const STAFF_REVIEW_REQUESTS_PER_AUTHOR = 3;
export const STAFF_REVIEW_REQUESTS_PER_TENANT = 10;
/** Requests one worker pass prepares at most (review R5). */
export const STAFF_REVIEW_REQUESTS_PER_PASS = 2;
export { STAFF_REVIEW_REQUEST_CHANNEL } from './staff-worker-wake.js';

export interface StaffReviewRequestStatus {
  readonly status:
    | 'REQUESTED'
    | 'PREPARING'
    | 'PREPARED'
    | 'APPROVED'
    | 'REFUSED'
    | 'WITHDRAWN'
    | 'EXPIRED'
    // STAFF-APPROVAL-MERGE-1 (review M2): no staff worker picked it up
    // within 15 minutes; it no longer counts against the limits.
    | 'UNATTENDED';
  readonly refusalCode: StaffReviewRefusalCode | null;
  readonly reviewerAvailable: boolean;
  /**
   * SOLE-OWNER-APPROVAL-1: the author holds the owner seat and nobody else
   * could approve it, so they may approve it themself (the database's one
   * answer, `staff_sole_owner`).
   */
  readonly selfApprovable?: boolean;
  /** SOLE-OWNER-APPROVAL-1: approved by its author as the sole owner. */
  readonly ownApproved?: boolean;
  /**
   * SOLE-OWNER-APPROVAL-1 (ruling 3): only people re-enrolling a lost passkey
   * keep the owner from approving it themself; what the owner can do.
   */
  readonly recoverySentence?: string | null;
  /**
   * Review M3: the code of the refusal no closed code names (a `CUSTOMIZE_*`
   * code), shown as is.
   */
  readonly refusalDetail?: string | null;
  /** UPGRADE-REPAIR-1: another change went live since it was made. */
  readonly overtaken?: boolean;
}

/**
 * STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review N1, N7; orchestrator ruling
 * 4): one of the author's own review requests as the drafting screens show
 * it: what the change is, where its request stands, and in plain words why.
 */
export interface StaffReviewRequestLine {
  readonly patchId: string;
  readonly label: string;
  /** OWNER-JOURNEYS-5: LIVE is an APPROVED request the worker made live.
   *  BATCH-250C (round 2, D2): NOT_LIVE is one it closed or gave up. */
  readonly status:
    | StaffReviewRequestStatus['status']
    | 'LIVE'
    | 'NOT_LIVE'
    /** ROAD-SIGNED-1: it was live, and one step back took it away. */
    | 'TAKEN_BACK';
  readonly refusalCode: StaffReviewRefusalCode | null;
  readonly sentence: string;
}

const STEP_BACK_RIGHT_RETURNS =
  'it would let people have something again that is given by name only now, or give a role more than it has; only a person who holds all of that, everywhere or in one company, may ask for it, such as the owner';
const STEP_BACK_OWNER_ONLY =
  'it would take an approval away, or make it another one, so only a person in the owner seat may ask for it';

const STAFF_REVIEW_REFUSAL_SENTENCES: Readonly<
  Record<StaffReviewRefusalCode, string>
> = Object.freeze({
  STALE:
    'the application changed after you saved it, so it no longer applies as saved; preview it again',
  GRANT_LOST: 'you no longer hold Customize author permission',
  SESSION_ENDED: 'you signed out before it was prepared',
  ACCOUNT_INACTIVE: 'your staff account is not active',
  NOT_REPRODUCIBLE:
    'the staff worker could not rebuild and verify it exactly as saved',
  KIND_NOT_ADMITTED: 'this kind of change cannot be reviewed this way yet',
  // STORAGE-RETIRE-2 (review F8): the plain next step; the worker log keeps
  // the materializer's reason, which this screen never shows.
  STORAGE_REFUSED:
    'its storage could not be prepared: a change that was not approved may have stored a field or record type of the same name in another shape, or a calculated value was added to a record type that already holds records. Give the field or record type another label, or leave out the calculated value, and send it again. If it is refused under another label too, a new label does not help: ask whoever runs the staff worker, whose log says what has to be cleared',
  REPORT_INDEX_UNAVAILABLE: 'a report index it needs could not be prepared',
  ANOTHER_REVIEW_PENDING:
    'it adds a field or a record type, and something else that does so is under way: another change that waits for a decision, or a new version of the application that is approved. Only one can be prepared at a time; send it again once that one is decided or live, or after 23 hours',
  ROLE_NOT_DELEGABLE: 'you can no longer give every permission this role names',
  POSTING_CONFLICT: 'its postings no longer match the application',
  OWNER_SEAT_REQUIRED:
    'it could get round an approval that is in use now, so only a person in the owner seat may send it; ask the owner to make this change',
  RIGHT_COMES_BACK: STEP_BACK_RIGHT_RETURNS,
  STEP_BACK_REFUSED: 'the version before cannot be live again as it is now',
  ANSWERS_REFUSED: 'with these answers the new version cannot be prepared',
  INTERNAL:
    'an internal check stopped it three times; the details are in the staff worker log',
});

/**
 * STAFF-APPROVAL-MERGE-1 (review M3): a refusal no closed code names, shown
 * as what it is, by its own code.
 */
const STAFF_REVIEW_DETAIL_SENTENCES: Readonly<Record<string, string>> =
  Object.freeze({
    CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED:
      'a calculation is used where the application no longer allows it',
    // STOP-1: what it is stands on the change itself, for whoever may read it.
    CUSTOMIZE_SETUP_FAULT:
      'it brings something that does not fit; open the change, and under “Does it fit together?” stands what it is and where it is put right',
    // UNIT-STOCK-2: raised three times running, so units stayed out meanwhile.
    CUSTOMIZE_STOCK_UNITS_OUT:
      'records are handed over now, and this change removes or changes the stock they move when returned; press Return on each booking first',
    // UPGRADE-REPAIR-1: a clock or a booking that nobody could end any more.
    CUSTOMIZE_UNDER_WAY:
      'somebody is on the clock, or something is booked, and this change takes away the button that ends it; end that first',
  });

/** The status line's sentence for one request (ruling 4). */
/**
 * FIELD-ID-CHOICE-1 (review F4): a field or record type whose label was used
 * before with another type needs a new internal name, and the other parts of
 * the same change still name it by its label. One plain sentence, shown
 * before any part's own.
 */
export function labelKeyTwoStepsSentence(label: string): string {
  return `"${label}" was used before with another type, so it is saved under a new internal name that the other parts of this change cannot use yet. Choose another name, or make the change in two steps: add "${label}" on its own first, then the rest.`;
}

/** ROLLBACK-DRIFT-2: the same for lines. Another name would not help them. */
export function linesTwoStepsSentence(label: string): string {
  return `Other lines were here before "${label}", so "${label}" is saved under a new internal name that the other parts of this change cannot use yet. Make the change in two steps: add the lines "${label}" first, then the rest.`;
}

/** BATCH-267: the author's line of a change whose kind was closed again. */
export const STAFF_CHANGE_CLOSED_AGAIN =
  'This kind of change was closed again while it waited, so nobody can approve it and it does not go live. Ask whoever set this system up to open it, or withdraw it.';

export function staffReviewRequestSentence(
  status: StaffReviewRequestStatus,
): string {
  const again = status.overtaken
    ? ' Another change went live since it was made, so make it again on the application as it is now.'
    : ' Open the change again and choose Send for review to send it again on the same base, without redrafting it.';
  switch (status.status) {
    case 'REQUESTED':
      return 'Sent. The staff worker prepares the review in a moment.';
    case 'PREPARING':
      return 'Being prepared for review by the staff worker.';
    case 'PREPARED':
      return status.reviewerAvailable
        ? status.recoverySentence
          ? 'Ready for a reviewer on Decisions. ' + status.recoverySentence
          : 'Ready for a reviewer on Decisions.'
        : status.selfApprovable
          ? 'Ready on Decisions. You are the only person who can approve changes, so you can approve this yourself; to have a second person check changes, name a reviewer.'
          : 'Ready for a reviewer, but nobody else can approve changes yet: the owner names a reviewer first.';
    case 'APPROVED':
      // HARDEN-1 r2 M1: the default composition starts no worker.
      return status.ownApproved
        ? 'Approved by you, its author: you were the owner and the only person who could approve changes, so nobody else checked it. The staff worker makes it live; nothing goes live while no staff worker runs, so if it stays here, ask whoever runs the staff worker to start it.'
        : 'Approved. The staff worker makes it live; nothing goes live while no staff worker runs, so if it stays here, ask whoever runs the staff worker to start it.';
    case 'WITHDRAWN':
      return 'Withdrawn.' + again;
    case 'EXPIRED':
      return (
        (status.overtaken
          ? 'Ended before anybody decided it.'
          : 'Lapsed: nobody prepared or decided it in time.') + again
      );
    case 'UNATTENDED':
      return (
        'Lapsed: the staff worker did not pick it up within 15 minutes, so it is probably not running. It no longer counts against your limit. Ask whoever runs the staff worker to start it.' +
        again
      );
    case 'REFUSED':
      if (status.refusalCode === 'INTERNAL' && status.refusalDetail)
        return (
          'Refused: the staff worker refused it three times with ' +
          status.refusalDetail +
          ' (' +
          (STAFF_REVIEW_DETAIL_SENTENCES[status.refusalDetail] ??
            'a check this screen has no sentence for yet; the details are in the staff worker log') +
          ').' +
          again
        );
      return (
        'Refused: ' +
        STAFF_REVIEW_REFUSAL_SENTENCES[status.refusalCode ?? 'INTERNAL'] +
        '.' +
        again
      );
  }
}

/** ROAD-SIGNED-1: how one's own request for a step back stands, or ended. */
function stepBackSentence(
  status: StaffReviewRequestStatus,
  ended: {
    readonly live: boolean;
    readonly gaveUp: string | null;
    /** After it was done, another version went live. */
    readonly since: boolean;
  },
): string {
  if (ended.live && ended.since)
    return 'Done: the version before was live again. Something else has gone live since.';
  if (ended.live)
    return status.ownApproved
      ? 'Done: the version before is live again. Approved by you, who asked for it: you were the owner and the only person who could approve, so nobody else checked it.'
      : 'Done: approved, and the version before is live again.';
  if (ended.gaveUp !== null)
    return `Approved, but it did not go live: ${ended.gaveUp}`;
  const other = 'Something else went live first, so this one ended.';
  switch (status.status) {
    case 'REQUESTED':
    case 'PREPARING':
      return status.overtaken
        ? other
        : 'Asked for. The staff worker prepares it in a moment.';
    case 'PREPARED':
      return status.selfApprovable && !status.reviewerAvailable
        ? 'Ready on Decisions. You are the only person who can approve it, so you can approve it yourself.'
        : status.reviewerAvailable
          ? [
              'Ready on Decisions, for somebody else to approve.',
              status.recoverySentence,
            ]
              .filter(Boolean)
              .join(' ')
          : 'Ready on Decisions, but nobody else can approve it yet: the owner names a second approver first.';
    case 'APPROVED':
      return status.overtaken
        ? other
        : 'Approved. The staff worker makes the version before live; nothing goes live while no staff worker runs.';
    case 'WITHDRAWN':
      return 'Withdrawn.';
    case 'EXPIRED':
      return status.overtaken
        ? other
        : 'Lapsed: nobody decided it in time. Ask again if it is still wanted.';
    case 'UNATTENDED':
      return status.overtaken
        ? other
        : 'Lapsed: the staff worker did not pick it up within 15 minutes, so it is probably not running. Ask whoever runs it to start it, then ask again.';
    case 'REFUSED':
      return status.refusalCode === 'STALE'
        ? other
        : `Refused: ${
            STEP_BACK_DETAIL_SENTENCES[status.refusalDetail ?? ''] ??
            (status.refusalCode === 'OWNER_SEAT_REQUIRED'
              ? STEP_BACK_OWNER_ONLY
              : STAFF_REVIEW_REFUSAL_SENTENCES[
                  status.refusalCode ?? 'INTERNAL'
                ])
          }.`;
  }
}
/** Why the version before cannot be live again, by the refusal of the check. */
const STEP_BACK_DETAIL_SENTENCES: Readonly<Record<string, string>> =
  Object.freeze({
    CUSTOMIZE_STOCK_UNITS_OUT:
      'records are handed over now, and the version before would not bring their stock back; press Return on each booking first',
    CUSTOMIZE_PART_RETURNS_USED:
      'part of a slip came back, or waits to, and the version before would read it as the whole slip',
    CUSTOMIZE_SUPPLIER_CREDITS_WAITING:
      'a supplier’s credit is still expected, and no page of the version before would show it',
    CUSTOMIZE_ARRIVALS_HELD:
      'goods that arrived are held for a record, and no page of the version before could let them go',
    CUSTOMIZE_OPEN_ITEM_ROLE_KEPT:
      'a document of the live version has issued numbers, and that is not taken back; make a change instead',
    CUSTOMIZE_SIGNATURE_SLOT_KEPT:
      'something that people sign was changed, and signed words never come back under the same number; make a change instead',
    CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS:
      'a calculated value would change under records that are there; make a change instead',
    CUSTOMIZE_ROLLBACK_NOT_REVERSIBLE:
      'what is live now is a step back already; make a change instead',
  });

/** ROAD-SIGNED-1: what the signed-in Customize page says of a step back. */
export interface StaffStepBack {
  /** There is a version to go back to, and nothing keeps this person from asking. */
  readonly offered: boolean;
  /** What went live last is a new version of ours. */
  readonly version: boolean;
  readonly refused: string | null;
  /** Somebody asked already and it may still go live. */
  readonly asked: { readonly me: boolean; readonly name: string } | null;
  readonly mine: {
    readonly requestId: string;
    readonly status: string;
    readonly sentence: string;
    /** Nobody decided it yet, so it can be withdrawn. */
    readonly open: boolean;
  } | null;
}

/** ROAD-SIGNED-2: how one's own answers to a new version stand, or ended. */
function answersSentence(
  status: StaffReviewRequestStatus,
  ended: {
    readonly live: boolean;
    readonly since: boolean;
    readonly gaveUp: string | null;
  },
): string {
  if (ended.live && ended.since)
    return 'Done: the new version was live with your answers. Something else has gone live since.';
  if (ended.live)
    return status.ownApproved
      ? 'Done: the new version is live with your answers. Approved by you, who gave them: you were the owner and the only person who could approve, so nobody else checked it.'
      : 'Done: approved, and the new version is live with your answers.';
  if (ended.gaveUp !== null)
    return `Approved, but it did not go live: ${ended.gaveUp}`;
  const other =
    'Something else went live first, so your answers ended. Nothing changed by them.';
  switch (status.status) {
    case 'REQUESTED':
    case 'PREPARING':
      return status.overtaken
        ? other
        : 'Sent. The staff worker prepares the new version with your answers; that can take a few minutes.';
    case 'PREPARED':
      return status.selfApprovable && !status.reviewerAvailable
        ? 'The new version is ready on Decisions with your answers. You are the only person who can approve it, so you can approve it yourself.'
        : status.reviewerAvailable
          ? [
              'The new version is ready on Decisions with your answers, for somebody else to approve.',
              status.recoverySentence,
            ]
              .filter(Boolean)
              .join(' ')
          : 'The new version is ready on Decisions with your answers, but nobody else can approve it yet: the owner names another second approver, who made none of the changes.';
    case 'APPROVED':
      return status.overtaken
        ? other
        : 'Approved. The staff worker makes the new version live; nothing goes live while no staff worker runs.';
    case 'WITHDRAWN':
      return 'Withdrawn. Nothing changed by your answers.';
    case 'EXPIRED':
      return status.overtaken
        ? other
        : 'Lapsed: nobody decided it in time. Answer again if you still want it.';
    case 'UNATTENDED':
      return status.overtaken
        ? other
        : 'Lapsed: the staff worker did not pick your answers up within 15 minutes, so it is probably not running. Ask whoever runs it to start it, then answer again.';
    case 'REFUSED':
      return status.refusalCode === 'STALE'
        ? 'The application changed after you answered, so your answers were not used. Read what is asked now, and answer again.'
        : `Your answers were not used: ${
            ANSWERS_DETAIL_SENTENCES[status.refusalDetail ?? ''] ??
            ANSWERS_CODE_SENTENCES[status.refusalCode ?? ''] ??
            STAFF_REVIEW_REFUSAL_SENTENCES[status.refusalCode ?? 'INTERNAL']
          }.`;
  }
}
const ANSWERS_OWNER_ONLY =
  'with them a step is approved by others than today, or by nobody; only a person in the owner seat may answer that';
const ANSWERS_CODE_SENTENCES: Readonly<Record<string, string>> = Object.freeze({
  OWNER_SEAT_REQUIRED: ANSWERS_OWNER_ONLY,
  RIGHT_COMES_BACK:
    'they would give people something that is given by name only now, or give a role what you do not hold; only a person who holds all of that may answer so, such as the owner',
  ROLE_NOT_DELEGABLE:
    'they would give a role what you do not hold; only a person who holds all of that may answer so, such as the owner',
  ANOTHER_REVIEW_PENDING:
    'another change with a new field or record type waits for a decision; answer again once it is decided',
  KIND_NOT_ADMITTED: 'answering a new version is not open here yet',
});
/** Why the version could not be made with them, by the refusal of the check. */
const ANSWERS_DETAIL_SENTENCES: Readonly<Record<string, string>> =
  Object.freeze({
    CUSTOMIZE_AUTHOR_REQUIRED: ANSWERS_OWNER_ONLY,
    CUSTOMIZE_ANSWER_NOT_ASKED:
      'something changed in the company meanwhile, so other things are asked now; read them and answer again',
    CUSTOMIZE_ANSWERED_OTHERWISE:
      'other answers that were given before come to the very same version, and they are filled in below; send those, or answer otherwise',
    CUSTOMIZE_ANSWER_WORDS:
      'what is lost by one of them is another thing by now; read it again first',
    CUSTOMIZE_UNDER_WAY:
      'something is under way that nobody could end any more; read below what it is',
    CUSTOMIZE_SETUP_FAULT:
      'with them something in the set-up would not fit any more; answer otherwise, or put it right with a change of your own first',
    CUSTOMIZE_STOCK_UNITS_OUT:
      'records are handed over now, and the new version would not bring their stock back; press Return on each booking first',
    CUSTOMIZE_DUPLICATE_LABEL:
      'a field would show values that were typed under another meaning; choose another name',
    CUSTOMIZE_NUMBERING_INVALID:
      'a number range would give out numbers that are used already; change it to fit otherwise',
    CUSTOMIZE_ANSWERS_TOO_LARGE:
      'together they are more than one version can hold; leave the longest change out, and add it again once the new version is live',
  });

/** ROAD-SIGNED-2: what the signed-in page says of answering a new version. */
export interface StaffUpgradeAnswers {
  /** False while answering is shut: then nobody is asked. */
  readonly open: boolean;
  /** Somebody answered already and it may still go live. */
  readonly asked: { readonly me: boolean; readonly name: string } | null;
  readonly mine: {
    readonly requestId: string;
    readonly status: string;
    readonly sentence: string;
    /** Nobody decided it yet, so it can be withdrawn. */
    readonly open: boolean;
    /** Which changes do not fit with these answers. */
    readonly findings: readonly {
      readonly code: UpgradeCode;
      readonly patchId: string;
      readonly memberIndex?: number;
      readonly editIndex?: number;
    }[];
  } | null;
}
interface AnswersState {
  readonly open: boolean;
  readonly standing: readonly string[];
  readonly underWay: readonly UnderWay[];
  readonly askedBy: { readonly me: boolean; readonly name: string } | null;
  readonly mine: {
    readonly request: string;
    readonly given: { readonly answers: readonly UpgradeAnswer[] };
    readonly findings:
      NonNullable<StaffUpgradeAnswers['mine']>['findings'] | null;
    readonly overtaken: boolean;
    readonly since: boolean;
    readonly live: boolean;
    readonly gaveUp: string | null;
  } | null;
}

/**
 * What one saved change is, in a few words, from its stored payload
 * (OWNER-JOURNEYS-5 ruling 4: the record type and what changes, the same
 * words Decisions shows).
 */
function staffReviewLabel(_kind: string, payload: Buffer): string {
  return customizeChangeTitleFromPayload(payload);
}

/** One request the worker handled in a pass, as the pass reports it. */
export interface StaffReviewRequestOutcome {
  readonly request: string;
  readonly status: 'PREPARED' | 'REFUSED' | 'RETRY' | 'EXPIRED' | 'UNCLAIMED';
  readonly code?: string;
}

/** A row of `platform.staff_review_request_status`. */
interface StaffStatusRow {
  status: StaffReviewRequestStatus['status'];
  refusal_code: StaffReviewRefusalCode | null;
  reviewer_available: boolean;
  self_approvable: boolean;
  own_approved: boolean;
  refusal_detail: string | null;
  recovery_sentence: string | null;
}
const statusOf = (row: StaffStatusRow): StaffReviewRequestStatus => ({
  status: row.status,
  refusalCode: row.refusal_code,
  reviewerAvailable: row.reviewer_available,
  selfApprovable: row.self_approvable === true,
  ownApproved: row.own_approved === true,
  refusalDetail: row.refusal_detail,
  recoverySentence: row.recovery_sentence,
});

/** The SQL refusals of the session-bound request functions, for people. */
const STAFF_REVIEW_SQL_REFUSALS: Readonly<
  Record<string, readonly [CustomizationRefusalCode, string]>
> = Object.freeze({
  STAFF_STEP_BACK_STALE: [
    'CUSTOMIZE_DRAFT_STALE',
    'Something else went live meanwhile. Open Customize again and read what one step back takes away now.',
  ],
  STAFF_STEP_BACK_NOTHING: [
    'CUSTOMIZE_NOTHING_TO_ROLL_BACK',
    'There is no step back from what is live now.',
  ],
  STAFF_STEP_BACK_ASKED: [
    'CUSTOMIZE_STEP_BACK_ASKED',
    'Somebody else asked for this step back already. It waits on Decisions.',
  ],
  STAFF_STEP_BACK_RIGHT_COMES_BACK: [
    'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD',
    `You cannot ask for this step back: ${STEP_BACK_RIGHT_RETURNS}.`,
  ],
  STAFF_STEP_BACK_OWNER_SEAT_REQUIRED: [
    'CUSTOMIZE_STEP_BACK_OWNER',
    `You cannot ask for this step back: ${STEP_BACK_OWNER_ONLY}.`,
  ],
  STAFF_ANSWERS_SHUT: [
    'CUSTOMIZE_ANSWERS_CLOSED',
    'Answering a new version is not open here yet.',
  ],
  STAFF_ANSWERS_STALE: [
    'CUSTOMIZE_DRAFT_STALE',
    'The application changed since this page was opened. Open Customize again and answer what is asked there now.',
  ],
  STAFF_ANSWERS_INVALID: [
    'CUSTOMIZE_ANSWERS_TOO_LARGE',
    'These answers are more than one new version can hold. Leave the largest change out and add it again once the new version is live.',
  ],
  STAFF_ANSWERS_ASKED: [
    'CUSTOMIZE_ANSWERS_WAIT',
    'Somebody else answered this in the meantime. Open Customize again to read who; the new version is prepared with their answers.',
  ],
  STAFF_ANSWERS_YOURS_WAIT: [
    'CUSTOMIZE_ANSWERS_WAIT',
    'You answered this already, otherwise than now. Open Customize again and withdraw those answers first.',
  ],
  STAFF_REVIEW_SESSION_REQUIRED: [
    'CUSTOMIZE_CHANGE_NOT_FOUND',
    'Sign in again, then send the change for review.',
  ],
  STAFF_REVIEW_AUTHOR_REQUIRED: [
    'CUSTOMIZE_CHANGE_NOT_FOUND',
    'You need Customize author permission to send a change for review.',
  ],
  STAFF_REVIEW_UNAVAILABLE: [
    'CUSTOMIZE_CHANGE_NOT_FOUND',
    'This saved change is unavailable.',
  ],
  STAFF_REVIEW_STALE: [
    'CUSTOMIZE_DRAFT_STALE',
    'The application changed. Preview this change again.',
  ],
  STAFF_REVIEW_ALREADY_SUBMITTED: [
    'CUSTOMIZE_RELEASE_REVISION_CONFLICT',
    'This change has already been sent for review.',
  ],
  STAFF_REVIEW_AUTHOR_LIMIT: [
    'CUSTOMIZE_REVIEW_LIMIT',
    `You already have ${STAFF_REVIEW_REQUESTS_PER_AUTHOR} changes waiting for review. Withdraw one under Your review requests, or wait for a decision.`,
  ],
  STAFF_REVIEW_TENANT_LIMIT: [
    'CUSTOMIZE_REVIEW_LIMIT',
    `${STAFF_REVIEW_REQUESTS_PER_TENANT} changes are already waiting for review in this company. Wait for a decision first.`,
  ],
});

function staffReviewSqlRefusal(error: unknown): CustomizationServiceRefusal {
  const message = error instanceof Error ? error.message : '';
  const known = STAFF_REVIEW_SQL_REFUSALS[message];
  if (known) return new CustomizationServiceRefusal(known[0], known[1]);
  throw error;
}

export interface ApprovalOutcome {
  readonly deferredStartsToDiscard: number;
  readonly activationAttemptId: MintedUuid;
  readonly renderedDiff: string;
  readonly status: 'approved';
}

export interface ActivationOutcome {
  readonly releaseId: MintedUuid;
  readonly releaseRoot: string;
  readonly status: 'activated' | 'rolledBack';
  /** What going live did beside the change itself, in words. */
  readonly notes?: readonly string[];
}

/**
 * BUILDER-REFUND-CHOICE-LIVE-1: what a signed-in staff request lends a
 * plain-English draft so the drafter may offer listed refund choices: the
 * actor's issued view and the live query gateway that judges its reads.
 * It authorizes nothing; the service re-reads the release the view pins.
 */
export interface StaffGuidedDraftContext {
  readonly view: RequestRuntimeView;
  readonly queries: Pick<SemanticQueryGateway, 'previewEligibility'>;
}

/**
 * BUILDER-SHARED-REVIEW-1: a signed-in staff screen's fresh confirmation
 * that the change it just rebuilt from the active release and the author's
 * live reads is the saved patch it submits. The provider builds it only
 * after verifying its own signed review token for that patch. It grants
 * nothing: the service admits the patch only if re-recording and re-pinning
 * `change` against the parent reproduces the stored bytes exactly, for the
 * same author, at the same generation and policy epoch, under the lock.
 */
export interface StaffPreviewConfirmation {
  readonly patchId: string;
  readonly change: unknown;
}

/** STAFF-DRAFTS-1: what a staff screen's "Send for review" calls. */
export type StaffReviewSubmit = (
  patchId: string,
  actor: TrustedRequestContext,
  preview: StaffPreviewBase,
  confirmed?: StaffPreviewConfirmation,
) => Promise<unknown>;

/** Review r2 R4: the sentence a screen shows in place of "Send for review". */
export type StaffReviewWithheld = (
  patchId: string,
  actor: TrustedRequestContext,
) => Promise<string | null>;

export interface StaffPreviewBase {
  /** The server snapshot that authorized a required line reference. */
  readonly policyEpoch?: string;
  readonly pointerId: string;
  readonly releaseId: string;
  readonly fence: number;
  /** SIGNIN-KEY-1: stored with a new draft; it decides nothing. */
  readonly assistantHelped?: true;
}

// A reference choice depends on live query grants. The signed-in page
// finishes its read snapshot before compilation. Recheck the observed epoch
// under the grant lock in the transaction that reuses or records the draft
// and in the transaction that makes the review visible.
async function checkStaffAuthor(
  client: pg.PoolClient,
  actor: TrustedRequestContext,
  epoch: string | undefined,
) {
  const live = await assertStaffCustomizationAuthor(client, actor);
  if (epoch !== undefined && live !== epoch)
    throw new CustomizationServiceRefusal(
      'CUSTOMIZE_DRAFT_STALE',
      'Access changed. Preview the change again.',
    );
}

/**
 * ROLE-PUBLISH-SIGNED-1: an author may delegate only what they hold. Every
 * permission of a composed role must be granted to the author now, through an
 * active membership, role and grant of their own (read under their context,
 * so the membership-scoped policies apply). Composing a role grants nothing.
 * Ruling D3 (same-company rule, orchestrator round 2): the whole selection
 * must be held within ONE scope: environment-wide memberships, plus the
 * memberships of at most one company. An author who is a member of one
 * company only may compose from what they hold there (the company assignment
 * ceiling of 0118 keeps their delegation to that company); permissions held
 * in two different companies never combine into one role. Returns the first
 * permission missing from the environment-wide scope when no scope holds the
 * whole selection, else null.
 */
async function undelegablePermission(
  client: pg.PoolClient,
  actor: TrustedRequestContext,
  permissionIds: readonly string[],
  /** SHARED-NAMES-1: the role sees shared names (0240's author rule). */
  sharedNames = false,
): Promise<string | null> {
  const { rows } = await client.query<{ permission_id: string | null }>(
    `WITH held AS (
       SELECT DISTINCT m.legal_entity_id, g.permission_id
         FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
          AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (NOT $5::boolean OR m.legal_entity_id IS NULL OR EXISTS (
            SELECT FROM platform.current_policy_permission_grants mark
             WHERE (mark.tenant_id, mark.environment_id, mark.role_id) = (r.tenant_id, r.environment_id, r.role_id)
               AND mark.permission_id = $6 AND mark.revoked_at IS NULL))),
     scope AS (
       SELECT NULL::uuid AS company
       UNION SELECT legal_entity_id FROM held WHERE legal_entity_id IS NOT NULL),
     missing AS (
       SELECT scope.company, selected.permission_id
         FROM scope CROSS JOIN unnest($4::text[]) AS selected(permission_id)
        WHERE NOT EXISTS (SELECT FROM held h
          WHERE h.permission_id = selected.permission_id
            AND (h.legal_entity_id IS NULL OR h.legal_entity_id = scope.company)))
     SELECT CASE WHEN EXISTS (SELECT FROM scope WHERE NOT EXISTS (
              SELECT FROM missing WHERE missing.company IS NOT DISTINCT FROM scope.company))
       THEN NULL
       ELSE (SELECT min(permission_id COLLATE "C") FROM missing WHERE company IS NULL) END AS permission_id`,
    [
      actor.tenantId,
      actor.environmentId,
      actor.principalId,
      permissionIds,
      sharedNames,
      SHARED_NAMES_PERMISSION_ID,
    ],
  );
  return rows[0]?.permission_id ?? null;
}

/**
 * LABOUR-COST-1 (owner ruling 3): the permissions a change stops giving by
 * name only: given by name only in the live release, active and held by
 * every full role in the candidate.
 */
function openedByName(
  live: { readonly permissions: readonly unknown[] },
  candidate: { readonly permissions: readonly unknown[] },
): { permissionId: string; label: string }[] {
  type Entry = {
    permissionId: string;
    label?: string;
    lifecycle?: string;
    byNameOnly?: boolean;
  };
  const was = new Set(
    (live.permissions as Entry[])
      .filter((entry) => entry.byNameOnly === true)
      .map((entry) => entry.permissionId),
  );
  return (candidate.permissions as Entry[])
    .filter(
      (entry) =>
        entry.lifecycle === 'active' &&
        entry.byNameOnly !== true &&
        was.has(entry.permissionId),
    )
    .map((entry) => ({
      permissionId: entry.permissionId,
      label: entry.label ?? entry.permissionId,
    }));
}

function unmarkNotHeld(permission: { permissionId: string; label: string }) {
  return new CustomizationServiceRefusal(
    'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD',
    `Only a person who holds a permission may let every full role have it again. You do not hold “${permission.label}” (${permission.permissionId}); ask someone who holds it, such as the owner, to make this change.`,
  );
}

function rollbackNotHeld(permission: { permissionId: string; label: string }) {
  return new CustomizationServiceRefusal(
    'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD',
    `Rolling back this change lets every full role have “${permission.label}” (${permission.permissionId}) again. Only a person who holds it may do that, and you do not; ask someone who holds it, such as the owner, to roll it back.`,
  );
}

function roleNotDelegable(permissionId: string) {
  return new CustomizationServiceRefusal(
    'CUSTOMIZE_ROLE_NOT_DELEGABLE',
    `You can only give a role permissions you hold yourself, all in one company or in every company; you do not hold ${permissionId} with the rest.`,
  );
}

/** People who have not been given a role's newer, wider version yet. */
export interface StaffRoleWaiting {
  readonly roleLabel: string;
  readonly people: readonly string[];
}

export type DraftOutcome =
  | {
      readonly canonicalDiffDigest: string;
      readonly patchId: MintedUuid;
      readonly releaseId: MintedUuid;
      readonly releaseRoot: string;
      readonly renderedDigest: string;
      readonly workflowReviewDigest?: string;
      /** START-1: the workflow of this change as a picture. */
      readonly workflowPicture?: Picture;
      readonly renderedDiff: string;
      readonly revisionId: MintedUuid;
      readonly reused: boolean;
      /**
       * PUBLISH-SET-1: a change set's member sections and the effects listed
       * first. The approval still binds `renderedDiff` (the whole set).
       */
      readonly changeSet?: ChangeSetPreview;
      /** CHANGE-JOIN-1: how many records it is about, counted now. Beside the text
       * the approval is bound to, never in it. */
      readonly numbers?: readonly string[];
      /** SHARED-RECORD-TYPE-1: how each incoming record type was resolved. */
      readonly reuse?: readonly ReuseReport[];
      /** CONTRACT-DRAFT-1: what the assistant filled in unasked, in words. */
      readonly assumed?: readonly string[];
      readonly status: 'drafted';
    }
  | {
      readonly code?: string;
      readonly issues?: readonly string[];
      /** PUBLISH-SET-1: the refused member of a change set and its title. */
      readonly memberIndex?: number;
      readonly memberTitle?: string;
      readonly replayDiagnostics?: ReplayDiagnostics;
      readonly report?: UpgradeReport;
      readonly message: string;
      readonly missingCapability?: string;
      readonly status: 'invalid' | 'refused' | 'rejected' | 'unsupported';
    };

function publishedReports(candidate: ParsedRelease, patch: CustomizationPatch) {
  const members = patch.kind === 'changeSet' ? patch.patches : [patch];
  const ids = new Set(
    members.flatMap((member) =>
      member.kind === 'addReportRevision' && member.status === 'active'
        ? [member.reportId]
        : member.kind === 'addMeasureRevision' && member.status !== 'retired'
          ? [member.measureId]
          : [],
    ),
  );
  // CHANGE-1: any report can come back by an ending, so each is asked for.
  const any = members.some(({ kind }) => kind === 'declareLiveChange');
  if (!ids.size && !any) return [];
  const catalog = projectionBinding(
    candidate.compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  ).payload as { groupedReports?: RegisteredReport[] };
  return (catalog.groupedReports ?? []).filter(
    (report) => any || ids.has(report.revision.reportId),
  );
}

/**
 * SIGNIN-PAGE-1: "Describe a change" for a signed-in person. The model reads
 * only the names `targets` keeps, is offered only `kinds`, and what it
 * proposes is saved only through `draft`, which checks the kind again.
 */
export interface StaffDescribeScope {
  readonly model: () => Promise<DraftingModel>;
  readonly kinds: NonNullable<DraftingOptions<never>['kinds']>;
  readonly targets: (listed: CustomizationTargets) => CustomizationTargets;
  readonly draft: (change: CustomizationPatch) => Promise<DraftOutcome>;
}

export interface PatchRecord {
  readonly compilerAcknowledgement?: AcknowledgementInput | null;
  /** SIGNIN-KEY-1: the assistant filled in the form this was saved from. */
  readonly assistantHelped?: true;
  readonly baseReleaseRoot: string;
  readonly channel: AuthoringChannel;
  readonly createdAt: string;
  readonly kind: string;
  readonly displayLabel: string | null;
  readonly payloadDigest: string;
  readonly parentRevisionId: MintedUuid;
  readonly patchId: MintedUuid;
  readonly resultingReleaseId: MintedUuid;
  readonly resultingReleaseRoot: string;
  readonly resultingRevisionId: MintedUuid;
}

export type PatchState = 'live' | 'approved' | 'drafted' | 'stale';

/**
 * SOLE-OWNER-APPROVAL-1 (ruling 5): a change in Customize's history that was
 * approved by its own author as the sole owner (the approval row's record).
 */
export interface OwnApprovalMark {
  readonly ownApproval?: true;
}

/** OWNER-SEAT-3: one drafted upgrade the staff worker staged or could not. */
export type UpgradeStaging =
  | { upgradeId: MintedUuid; status: 'prepared'; preparationId: MintedUuid }
  | {
      upgradeId: MintedUuid;
      /** `waiting` (CODE-ROOM-1): no room for its examples, so nothing is known. */
      status: 'refused' | 'failed' | 'waiting';
      code: string;
      message: string;
      /** Not tried again on this pass: refused before at the same live state. */
      held?: true;
      /** The worker log's detail of an unexpected failure (not for the owner). */
      reason?: string;
    };

/**
 * OWNER-SEAT-3 review fix 2: the staff worker's memory of upgrades it could
 * not stage, by upgrade, with the live pointer, fence and release it was
 * refused at. A remembered upgrade is not staged again (no second storage
 * generation, no second reproduction under the release-scope lock) until the
 * live state changes or the worker restarts with an empty memory.
 */
export type UpgradeStagingMemory = Map<
  string,
  {
    readonly at: string;
    readonly result: UpgradeStaging;
    /**
     * STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M1): when, on the worker's
     * monotonic clock (milliseconds), it is tried again by itself: a refusal
     * that prepared nothing waits 30 s, then twice as long each time, at most
     * 30 minutes; one that prepared storage waits 30 minutes. Absent: never
     * (a downgrade).
     */
    readonly retryAt?: number;
    /** Consecutive refusals at this live state. */
    readonly tries?: number;
    /** What the owner's notice says about the next try. */
    readonly notice?: 'soon' | 'later' | 'never';
    /**
     * M3: errors that clear by themselves, counted; the third in a row is
     * remembered like a refusal.
     */
    readonly transient?: number;
    /** CODE-ROOM-1: how often in a row it waited for a room. */
    readonly waits?: number;
  }
>;

/** How long prepared storage is kept for a decision. */
const STORAGE_KEPT_MILLISECONDS = 23 * 60 * 60_000;

/** STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M1): the staging back-off. */
export const UPGRADE_STAGING_RETRY_MS = Object.freeze({
  first: 30_000,
  most: 30 * 60_000,
  afterStorage: 30 * 60_000,
});
const TRANSIENT_STAGING_LIMIT = 3;

/**
 * M1: how long a refused staging waits before the worker tries it again by
 * itself, after its `tries`-th refusal in a row at one live state.
 */
export function upgradeStagingRetryDelay(
  tries: number,
  storagePrepared: boolean,
): number {
  return storagePrepared
    ? UPGRADE_STAGING_RETRY_MS.afterStorage
    : Math.min(
        UPGRADE_STAGING_RETRY_MS.first * 2 ** Math.max(tries - 1, 0),
        UPGRADE_STAGING_RETRY_MS.most,
      );
}

/**
 * STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M2): platform package versions
 * compared segment by segment, numerically where both are numbers.
 */
export function comparePackageVersions(left: string, right: string): number {
  // STAFF-APPROVAL-MERGE-1 (review L3): build metadata never orders, and a
  // pre-release (1.0.0-rc1) comes before its release (1.0.0).
  const [leftCore = '', leftPre] = left.split('+')[0]!.split(/-(.*)/su);
  const [rightCore = '', rightPre] = right.split('+')[0]!.split(/-(.*)/su);
  const core = compareVersionSegments(leftCore, rightCore);
  if (core || leftPre === rightPre) return core;
  if (leftPre === undefined) return 1;
  if (rightPre === undefined) return -1;
  return compareVersionSegments(leftPre, rightPre);
}

function compareVersionSegments(left: string, right: string): number {
  const a = left.split('.');
  const b = right.split('.');
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? '0';
    const y = b[i] ?? '0';
    const numeric = /^\d+$/u.test(x) && /^\d+$/u.test(y);
    const order = numeric
      ? Math.sign(Number(x) - Number(y))
      : x < y
        ? -1
        : x > y
          ? 1
          : 0;
    if (order) return order;
  }
  return 0;
}

const TRANSIENT_STAGING_CODES = new Set([
  'CUSTOMIZE_SETUP_CHECK_BUSY',
  '40001',
  '40P01',
  '55P03',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);
/** A condition that clears by itself: not remembered as a refusal. */
function transientStagingError(error: unknown): boolean {
  const code =
    error instanceof Error && 'code' in error ? String(error.code) : '';
  return (
    TRANSIENT_STAGING_CODES.has(code) ||
    /^(08|28|53|57)[0-9A-Z]{3}$/u.test(code) ||
    /Connection terminated|connection timeout/iu.test(String(error))
  );
}

export interface UpgradeReport extends ReplayDiagnostics {
  version: 'northstar.upgrade-report/v1';
  tenantId: string;
  environmentId: string;
  upgradeId: string;
  sourceReleaseId: string;
  sourceFence: string;
  targetPackageId: string;
  targetVersion: string;
  targetRoot: string;
  approvalMode: 'Manual';
}
export type UpgradePreparation =
  | { readonly status: 'current' }
  | {
      readonly status: 'drafted';
      readonly upgradeId: MintedUuid;
      /** It stood ready with other answers, which are the ones shown. */
      readonly others?: true;
      readonly renderedDiff: string;
      readonly releaseRoot: string;
      readonly report?: UpgradeReport;
    }
  | (Exclude<DraftOutcome, { status: 'drafted' }> & {
      /** What the company does about it, where that is no answer to a finding. */
      readonly settles?: 'keepButtons';
      /** UPGRADE-REPAIR-1: what the company is asked; none: a fault of ours. */
      readonly asks?: readonly UpgradeAsk[];
    });

export type UpgradeRefusal = Exclude<
  UpgradePreparation,
  { status: 'drafted' | 'current' }
> & {
  readonly code: string;
  readonly sourceReleaseId: MintedUuid;
  readonly baseReleaseRoot: string;
};
type DisclosureField = {
  fieldId: string;
  label: string;
  classification: string;
};

/** Whether a text or a part of a report names a restricted field. */
function restrictedTerms(fields: readonly DisclosureField[] | null) {
  const terms =
    fields &&
    new Set(
      fields
        .filter(
          (f) =>
            f.classification !== 'public' && f.classification !== 'internal',
        )
        .flatMap((f) => [f.fieldId, f.label]),
    );
  return (value: unknown) => {
    if (!terms) return true;
    const text = JSON.stringify(value);
    for (const term of terms) if (text.includes(term)) return true;
    return false;
  };
}

/** UPGRADE-REPAIR-1: the same boundary before every sentence of a question.
 * What names a restricted field says only that; its change is not shown, so it
 * can be left out and not changed here. */
export function discloseAsks(
  asks: readonly UpgradeAsk[],
  fields: readonly DisclosureField[] | null,
): readonly UpgradeAsk[] {
  const restricted = restrictedTerms(fields);
  const title = (one: string) =>
    restricted(one) ? 'A change about a restricted field' : one;
  return asks.map((ask) => ({
    ...ask,
    title: title(ask.title),
    findings: ask.findings.map(({ code, subject }) => ({
      code,
      subject: restricted(subject) ? hiddenSubject(subject) : subject,
      expected: null,
      observed: null,
    })),
    change: restricted(ask.change)
      ? ({ kind: ask.change.kind } as never)
      : ask.change,
    leaveOut:
      'cannot' in ask.leaveOut
        ? restricted(ask.leaveOut.cannot)
          ? {
              cannot:
                'It has to do with a restricted field that no record can be without.',
            }
          : ask.leaveOut
        : {
            ...ask.leaveOut,
            with: ask.leaveOut.with.map((one) => ({
              ...one,
              title: title(one.title),
            })),
            words: [
              ...new Set(
                ask.leaveOut.words.map((line) =>
                  restricted(line)
                    ? 'Something about a restricted field changes with it, which is not named here.'
                    : line,
                ),
              ),
            ],
            asksMore: ask.leaveOut.asksMore.map((label) =>
              restricted(label) ? 'A restricted field' : label,
            ),
            stops: ask.leaveOut.stops.map((one) => ({
              ...one,
              label: title(one.label),
            })),
            goesOn: ask.leaveOut.goesOn.map((one) => ({
              ...one,
              label: title(one.label),
            })),
            stored: ask.leaveOut.stored.map((one) => ({
              ...one,
              label: restricted(one.label) ? 'A restricted field' : one.label,
            })),
          },
  }));
}

/** Both sides of a finding, its serialized issue and the summary have the
 * same disclosure boundary. An unreadable historical definition hides all. */
export function discloseUpgradeReport(
  report: UpgradeReport,
  message: string,
  code: UpgradeCode,
  fields: readonly DisclosureField[] | null,
) {
  const restricted = restrictedTerms(fields);
  const findings = report.findings.map((finding) =>
    restricted(finding)
      ? {
          ...finding,
          subject: 'Restricted field',
          expected: 'Restricted',
          observed: 'Restricted',
        }
      : finding,
  );
  return {
    report: { ...report, findings },
    message: restricted(message) ? UPGRADE_CODES_V1[code] : message,
    issues: [...findings, ...report.blocked].map((issue) =>
      JSON.stringify(issue),
    ),
  };
}
/** Log only classifier metadata. Database details, worker messages and thrown
 * values can all contain tenant data. */
function preparationErrorFields(error: unknown) {
  if (error instanceof SandboxFailure)
    return { errorClass: 'SandboxFailure', errorCode: error.code };
  if (error instanceof pg.DatabaseError)
    return {
      errorClass: 'DatabaseError',
      errorCode: /^[0-9A-Z]{5}$/u.test(error.code ?? '')
        ? error.code
        : 'UNKNOWN',
    };
  const systemCode =
    error instanceof Error &&
    'errno' in error &&
    typeof error.errno === 'number'
      ? getSystemErrorMap().get(error.errno)?.[0]
      : undefined;
  return {
    errorClass: error instanceof Error ? error.constructor.name : 'Unknown',
    errorCode: systemCode ?? 'UNKNOWN',
  };
}

/** Only opaque release and change identities leave the tenant review channel. */
export function upgradeLogFields(upgrade: UpgradePreparation) {
  if (upgrade.status === 'drafted')
    return {
      status: upgrade.status,
      upgradeId: upgrade.upgradeId,
      releaseRoot: upgrade.releaseRoot,
    };
  if (upgrade.status === 'current') return { status: upgrade.status };
  return {
    status: upgrade.status,
    code: upgrade.code,
    ...('sourceReleaseId' in upgrade
      ? { sourceReleaseId: upgrade.sourceReleaseId }
      : {}),
    ...('baseReleaseRoot' in upgrade
      ? { baseReleaseRoot: upgrade.baseReleaseRoot }
      : {}),
  };
}

export interface CustomizationStatus {
  readonly failedActivation?: {
    readonly attemptId: MintedUuid;
    readonly fence: string;
  };
  readonly rollbackAvailable: boolean;
  /** COST-HOME-1: what nobody is told any more once it is rolled back. */
  readonly rollbackHides?: string;
  /** UPGRADE-REPAIR-1: what stays open until the newer version is live again. */
  readonly rollbackLeaves?: readonly string[];
  /** RETURN-PART-2: why the latest change cannot be rolled back, in words. */
  readonly rollbackRefused?: string;
  readonly historyUnavailable?: true;
  readonly activeFence: number;
  readonly upgradeRefusal: UpgradeRefusal | null;
  /** UPGRADE-REPAIR-1: how a newer version of ours stands, for everybody who
   * may open Customize; it names nothing. Left out where there is none. */
  readonly upgradeStands?: UpgradeStands;
  readonly activeReleaseId: MintedUuid;
  readonly activeReleaseRoot: string;
  /** Applied patches of the active release, oldest first; one that was left out
   * of the version that is live is none of them. */
  readonly activeChain: readonly PatchRecord[];
  readonly patches: readonly (PatchRecord &
    OwnApprovalMark & {
      readonly state: PatchState;
      /** SHARED-RECORD-TYPE-1: a drafted sharing change's stored report. */
      readonly reuse?: readonly ReuseReport[];
      /** UPGRADE-REPAIR-1: what is under way that it would leave open now. */
      readonly underWay?: readonly string[];
      /** UPGRADE-REPAIR-1: what the live version was answered about it. */
      readonly answered?: 'leftOut' | 'changed';
    })[];
  readonly upgrades: readonly (UpgradeRecord & {
    readonly state: PatchState;
  })[];
}

interface ReleaseState {
  readonly parentReleaseId: MintedUuid | null;
  readonly upgradeFence: string | null;
  readonly baseReleaseId: MintedUuid;
  readonly upgrade: UpgradeRecord | null;
  readonly chain: readonly PatchRecord[];
  readonly releaseId: MintedUuid;
  readonly releaseRoot: string;
  readonly revisionId: MintedUuid;
}

interface ActiveState extends ReleaseState {
  readonly pointer: Awaited<ReturnType<typeof readPointer>>;
}

function matchesStaffPreview(
  active: ActiveState,
  preview: StaffPreviewBase,
): boolean {
  return (
    preview.pointerId === active.pointer.pointerId &&
    preview.releaseId === active.releaseId &&
    preview.fence === active.pointer.fence
  );
}

const LOGIC_CHECK_BUSY =
  'A calculation check is already running. Wait for it to finish.';

/**
 * STAFF-DRAFTS-1: a preparation row as the JSON `staff_insert_review_preparation`
 * populates its record from: bytes in PostgreSQL's hex form, the rest as is.
 */
function preparationRowJson(values: Readonly<Record<string, unknown>>) {
  return Object.fromEntries(
    Object.entries(values).map(([column, value]) => [
      column,
      Buffer.isBuffer(value) || value instanceof Uint8Array
        ? '\\x' + Buffer.from(value).toString('hex')
        : value,
    ]),
  );
}

/**
 * STAFF-APPROVAL-MERGE-1: the upgrade inserter's (and its pre-check's)
 * refusals as the Customize refusals the staging step records; null for
 * anything else.
 */
function upgradeInsertRefusal(
  message: string,
): CustomizationServiceRefusal | null {
  if (/STAFF_UPGRADE_(STALE|ALREADY_STAGED)/u.test(message))
    return new CustomizationServiceRefusal(
      'CUSTOMIZE_DRAFT_STALE',
      'the live application changed while this upgrade was being staged',
    );
  if (/STAFF_UPGRADE_UNAVAILABLE/u.test(message))
    return new CustomizationServiceRefusal(
      'CUSTOMIZE_CHANGE_NOT_FOUND',
      'there is no drafted upgrade to stage',
    );
  if (/STAFF_UPGRADE_ANOTHER_REVIEW_PENDING/u.test(message))
    return new CustomizationServiceRefusal(
      'CUSTOMIZE_DRAFT_STALE',
      "another change's storage is waiting for a decision; this upgrade is staged once that one is decided or lapses",
    );
  return null;
}

/** ROAD-SIGNED-1: the version before cannot be live again; asked once, not three
 * times, for nothing of it passes by itself. `detail` is the refusal's own code. */
class StepBackRefused extends Error {
  constructor(readonly detail: string) {
    super(detail);
  }
}

/** ROAD-SIGNED-2: the new version cannot be prepared with these answers; which
 * change does not fit with them, where that is known. Asked once as well. */
class AnswersRefused extends Error {
  constructor(
    readonly detail: string,
    readonly findings: readonly {
      readonly code: string;
      readonly patchId?: string | undefined;
      readonly memberIndex?: number | undefined;
      readonly editIndex?: number | undefined;
    }[] = [],
  ) {
    super(detail);
  }
}
/** Another change keeps the one place for prepared storage. */
class StoragePlaceTaken extends Error {}

/** A refusal a worker pass records as a closed code; null means retry. */
function staffReviewRefusalFor(error: unknown): StaffReviewRefusalCode | null {
  if (error instanceof AnswersRefused) return 'ANSWERS_REFUSED';
  if (error instanceof StoragePlaceTaken) return 'ANOTHER_REVIEW_PENDING';
  if (error instanceof StepBackRefused) return 'STEP_BACK_REFUSED';
  if (error instanceof CustomizationServiceRefusal) {
    if (error.code === 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE')
      return 'NOT_REPRODUCIBLE';
    if (
      error.code === 'CUSTOMIZE_DRAFT_STALE' ||
      error.code === 'CUSTOMIZE_BASE_MOVED' ||
      error.code === 'CUSTOMIZE_BASE_STALE' ||
      error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND'
    )
      return 'STALE';
    if (error.code === 'CUSTOMIZE_ROLE_NOT_DELEGABLE')
      return 'ROLE_NOT_DELEGABLE';
    if (
      error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS' ||
      error.code === 'CUSTOMIZE_RECORD_TREE_STORED' ||
      error.code === 'CUSTOMIZE_PART_STILL_HELD' ||
      error.code === 'CUSTOMIZE_MUSTS_LACKING'
    )
      return 'STORAGE_REFUSED';
    // STAFF-APPROVAL-MERGE-1 (review I4): a calculation that fails its own
    // examples is a candidate that does not verify.
    if (error.code === 'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED')
      return 'NOT_REPRODUCIBLE';
    // Unverified pointer, waiting swap: the next pass tries again.
    return null;
  }
  if (error instanceof ModuleStorageMaterializationError)
    return storageLockBusy(error) ? null : 'STORAGE_REFUSED';
  return null;
}

/**
 * BATCH-250C (review J2): the one storage lock was held by another company's
 * preparation. That clears by itself, so the worker gives the claim back
 * (WAIT, no attempt spent) instead of refusing with a sentence that tells the
 * author to rename a field.
 */
function storageLockBusy(error: unknown): boolean {
  return (
    error instanceof ModuleStorageMaterializationError &&
    error.code === 'MIGRATION_LOCK_TIMEOUT'
  );
}

/**
 * STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review N4): a condition that clears
 * by itself (an unverified pointer, a waiting swap, a held release lock) gives
 * the claim back without spending one of the three attempts. Review M3: only
 * these named conditions wait; any other refusal spends an attempt and, the
 * third time, is refused with its own code shown to the author.
 */
const STAFF_REVIEW_WAITING_REFUSALS: ReadonlySet<string> = new Set([
  'CUSTOMIZE_ACTIVATION_UNVERIFIED',
  'CUSTOMIZE_ACTIVATION_WAITING',
  'CUSTOMIZE_ACTIVATION_UNCONFIRMED',
  'COMPANY_CODE_NO_ROOM',
  // STOP-1: other set-ups are being checked just now.
  'CUSTOMIZE_SETUP_CHECK_BUSY',
]);
/** CODE-ROOM-1: as the fault itself, or as it was said to a person. */
const waitsForRoom = (error: unknown): boolean =>
  error instanceof CompanyCodeNoRoom ||
  (error instanceof CustomizationServiceRefusal &&
    error.code === 'COMPANY_CODE_NO_ROOM');
/** Said to a person in its words, not shown as a broken page. */
function sayNoRoom(error: unknown): never {
  if (error instanceof CompanyCodeNoRoom)
    throw new CustomizationServiceRefusal(
      'COMPANY_CODE_NO_ROOM',
      error.message,
    );
  throw error;
}
function staffReviewWaits(error: unknown): boolean {
  if (error instanceof CustomizationServiceRefusal)
    return STAFF_REVIEW_WAITING_REFUSALS.has(error.code);
  if (storageLockBusy(error)) return true;
  // CODE-ROOM-1: its examples had no room to run in.
  if (error instanceof CompanyCodeNoRoom) return true;
  return (
    error instanceof Error && 'code' in error && String(error.code) === '55P03'
  );
}

/** STAFF-DRAFTS-1: the ERP waits this long for the release-scope lock. */
const STAFF_DRAFT_LOCK_TIMEOUT_MILLISECONDS = 10_000;
/** GO-LIVE-WAIT-1: what a person reads when that wait ends without the lock. */
export const STAFF_RELEASE_BUSY =
  'Another change is being checked or made live, so this one could not be saved yet. Try again in a minute.';

/** Who may read the workflows of a design, and their code. */
const mayReadWorkflows = (principal: '$4' | '$6') => `(
                EXISTS (SELECT 1 FROM platform.customization_permission_roles())
                OR COALESCE((
                  SELECT eligible FROM platform.release_approver_eligibility_events
                   WHERE tenant_id = $1 AND principal_id = ${principal}
                   ORDER BY policy_version DESC LIMIT 1
                ), false)
              )`;

/** PUBLISH-CLEAN-1: what `clearUnfinishedChecks` did. */
export interface ClearedChecks {
  readonly archived: number;
  /** Trial records that could not be archived, as refusals name them. */
  readonly left: readonly string[];
  /** Trial records somebody changed since: left as they are, for a person. */
  readonly touched: readonly string[];
  /** Why, by the version whose check left them. */
  readonly reasons: Readonly<Record<string, string>>;
}

export class PostgresCustomizationService {
  /** SANDBOXED-LOGIC-2: the people with a calculation check in flight. */
  readonly #logicChecks = new Set<string>();
  readonly #tip: ParsedRelease;
  /**
   * G18: compiled steps by the digest of their inputs, so reproducing a
   * recorded chain compiles only the links this service has not compiled.
   * Per instance (one workspace); every returned step is still checked
   * against its record by the caller.
   */
  readonly #steps: SandboxStepCache;
  /** The questions that were worked out last: an open page asks them often. */
  #asked:
    | { readonly key: string; readonly asks: readonly UpgradeAsk[] | null }
    | undefined;
  /** GATE-1: the check of a set-up, with the answers it has worked out. */
  #findings: SetupFindings | undefined;
  /** CURE-1: the fixes that were looked for. */
  #cures: SetUpCures | undefined;
  /** STOP-1: null while nothing is stopped; then nothing of it is asked. */
  readonly #stop: SetUpStop | null;
  /** What is worked out while nobody waits for it. */
  #behind: Promise<void> = Promise.resolve();
  readonly #stopping = new AbortController();
  /** The number of the version that this program came with. */
  #ownVersion: string | undefined;

  #runtimeContext: TrustedRequestContext | undefined;

  /** UPGRADE-REPAIR-1: the last try to prepare a waiting upgrade once more. */
  #again: { at: string; tries: number; retryAt: number } | undefined;
  readonly #touchedTold = new Set<string>();
  /**
   * From where unfinished checks are looked for, in each environment, and when
   * again after a failure.
   */
  #unfinished: {
    since: Readonly<Record<string, string>>;
    tries: number;
    retryAt: number;
  } = { since: {}, tries: 0, retryAt: 0 };

  /** STAFF-DRAFTS-1: the installer-level pools; a drafting-only service has none. */
  #full(): CustomizationConnection {
    if ('draftingOnly' in this.connection)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_DRAFTING_ONLY',
        'This step runs in the staff worker, not in the ERP process.',
      );
    return this.connection;
  }

  constructor(
    private readonly connection:
      CustomizationConnection | StaffDraftingConnection,
    private readonly options: CustomizationServiceOptions,
  ) {
    this.#tip = parseCompiledApplication(
      options.compiledApplication,
    ).application;
    this.#steps = options.stepCache ?? createSandboxStepCache();
    this.#stop =
      options.setUpStop === undefined ? setUpStopNow() : options.setUpStop;
  }

  /** STOP-1: what `after` brings to `before` and does not fit; nothing while the
   * switch is off, or where nobody knows. */
  async #faultsBrought(
    before: Uint8Array,
    after: Uint8Array,
    waitMs?: number,
    nobodyKnows?: (was: StoredDesign, is: StoredDesign) => void,
  ): Promise<readonly ToldFault[]> {
    if (!this.#stop) return [];
    const [was, is] = [before, after].map((design) => ({
      digest: designDigestOf(design),
      design,
    }));
    const faults = await this.#stop
      .brought(was!, is!, waitMs)
      .catch(refuseOnLiveRows);
    if (!faults) nobodyKnows?.(was!, is!);
    return faults ?? [];
  }

  /** The same of a saved change, on the live release it was shown on. */
  async #faultsSent(
    actor: TrustedRequestContext,
    liveReleaseId: MintedUuid,
    record: { readonly resultingRevisionId: MintedUuid },
    waitMs?: number,
  ): Promise<readonly ToldFault[]> {
    if (!this.#stop) return [];
    const live = await this.#identity(actor, liveReleaseId);
    const [before, after] = await Promise.all(
      [live.revisionId, record.resultingRevisionId].map((revisionId) =>
        this.#desiredState(actor, revisionId),
      ),
    );
    return this.#faultsBrought(before!, after!, waitMs);
  }

  /** Stages a replay against the new base, under the same scope lock as
   * approval and activation. Serving continues on the recorded live pointer.
   * What the company is asked is worked out with it. */
  async prepareUpgrade(
    /** One of several that stand ready with other answers; else the latest. */
    upgradeId?: string,
  ): Promise<UpgradePreparation> {
    const prepared = await this.prepareUpgradeAtStart(upgradeId);
    return 'report' in prepared
      ? this.#withQuestions(await this.#context(), prepared)
      : prepared;
  }

  /** Settled when the questions that this service works out are there. */
  questionsBehind(): Promise<void> {
    return this.#behind;
  }

  /** Before its connections close: nothing is worked out any longer. */
  async stop(): Promise<void> {
    this.#stopping.abort();
    await this.#behind;
  }

  /**
   * PUBLISH-CLEAN-1: a check before going live that was cut off (a restart, a
   * power cut) leaves trial records live in a company's own lists. They are
   * archived here with no next check to wait for: when the program starts, and
   * at each pass of the worker. Under the release scope lock, so never those of a
   * check that runs; by the same proof as the next check's, so never a record
   * that a person made or changed. Both in the trial place, where checks run, and
   * in the company's own environment, where they ran before there was one. Null
   * when there was nothing to do. What could
   * not be archived is told, stays for a later look, and refuses nothing.
   */
  async clearUnfinishedChecks(
    options: {
      /** The start waits for the lock a while; the worker comes by again. */
      readonly waits?: boolean;
      readonly now?: number;
    } = {},
  ): Promise<ClearedChecks | null> {
    const now = options.now ?? performance.now();
    if (now < this.#unfinished.retryAt) return null;
    const context = await this.#context();
    const trial = await existingTrialContext(this.#full().adminPool, context);
    const places = trial ? [context, trial] : [context];
    const look = () =>
      Promise.all(
        places.map(async (place) => ({
          place,
          ...(await withTrustedRequestTransaction(
            this.connection.runtimePool,
            place,
            (client) =>
              unfinishedChecks(
                client,
                place,
                this.#unfinished.since[place.environmentId] ?? null,
                context,
              ),
          )),
        })),
      );
    type Looked = Awaited<ReturnType<typeof look>>;
    const leftIn = (looked: Looked) =>
      looked.flatMap(({ findings }) => findings.leftovers);
    const clean = (looked: Looked) => {
      this.#unfinished = {
        since: Object.fromEntries(
          looked.map(({ place, next }) => [place.environmentId, next]),
        ),
        tries: 0,
        retryAt: 0,
      };
    };
    // Each one is told once: it is a person's now and stays as it is.
    const told = (looked: Looked) => {
      const fresh = looked
        .flatMap(({ findings }) => findings.touched)
        .filter((record) => !this.#touchedTold.has(recordName(record)));
      for (const record of fresh) this.#touchedTold.add(recordName(record));
      return fresh.map((record) => `${recordName(record)} (${record.reason})`);
    };
    const seen = await look();
    const held = seen.some((place) => place.held);
    if (held && !options.waits) return null;
    if (!held && !leftIn(seen).length) {
      clean(seen);
      const touched = told(seen);
      return touched.length
        ? { archived: 0, left: [], touched, reasons: {} }
        : null;
    }
    return withReleaseScopeLock(
      this.#full().adminPool,
      this.connection.identities.runtime,
      async () => {
        const found = await look();
        const before = leftIn(found);
        const reasons: Record<string, string> = {};
        for (const { place, releaseId } of found.flatMap(
          ({ place, findings }) =>
            [
              ...new Set(findings.leftovers.map((record) => record.releaseId)),
            ].map((id) => ({ place, releaseId: id as MintedUuid })),
        ))
          // Twice, where somebody changed one of them in the middle: that one
          // is theirs from then on, and the others still go.
          for (const last of [false, true]) {
            const { findings } = (await look()).find(
              (looked) => looked.place === place,
            )!;
            const records = findings.leftovers.filter(
              (record) => record.releaseId === releaseId,
            );
            if (!records.length) break;
            try {
              // The version they were written with knows all their types.
              const release = await this.#loadRelease(place, releaseId);
              await new PostgresReleaseVerificationService(
                this.connection.runtimePool,
                this.options.providerErrorMappings ?? [],
                this.options.capabilityOperationExecutorFactories ?? [],
                undefined,
                this.options.writeInvariants,
              ).archiveUnfinishedCheck(
                place,
                { compiledRelease: release.compiled, releaseId },
                findings,
                records,
                place !== context,
              );
              delete reasons[releaseId];
              break;
            } catch (error) {
              reasons[releaseId] = workerLogDetail(error);
              if (
                last ||
                (error as { code?: unknown } | null)?.code !==
                  'VERIFICATION_PROBE_RECORDS_TOUCHED'
              )
                break;
            }
          }
        const after = await look();
        const left = leftIn(after);
        const touched = told(after);
        if (left.length) {
          const tries = this.#unfinished.tries + 1;
          this.#unfinished = {
            since: this.#unfinished.since,
            tries,
            retryAt: now + upgradeStagingRetryDelay(tries, false),
          };
        } else clean(after);
        const still = new Set(
          [...left, ...after.flatMap(({ findings }) => findings.touched)].map(
            recordName,
          ),
        );
        return before.length || touched.length
          ? {
              archived: before.filter(
                (record) => !still.has(recordName(record)),
              ).length,
              left: left.map(recordName),
              touched,
              reasons,
            }
          : null;
      },
      {
        lockTimeoutMilliseconds:
          this.options.releaseLockTimeoutMilliseconds ?? 30_000,
      },
    );
  }

  /** What a company is asked of a version that was prepared at the start. */
  async questionsOf(
    prepared: UpgradePreparation,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      await this.#withQuestions(await this.#context(), prepared, signal);
    } catch (error) {
      if (!signal.aborted)
        console.error(
          'UPGRADE_QUESTIONS_FAILED',
          preparationErrorFields(error),
        );
    }
  }

  /** The same without the questions: they take long, and nobody waits for them
   * before the application opens. */
  async prepareUpgradeAtStart(upgradeId?: string): Promise<UpgradePreparation> {
    try {
      return await this.#prepareUpgrade(undefined, upgradeId);
    } catch (error) {
      if (error instanceof CustomizationServiceRefusal) throw error;
      console.error(
        'UPGRADE_PREPARATION_FAILED',
        preparationErrorFields(error),
      );
      return {
        status: 'refused',
        code: 'UPGRADE_PREPARATION_FAILED',
        message: 'The upgrade could not be prepared. Try again.',
      };
    }
  }

  /**
   * UPGRADE-REPAIR-1: what goes live, or back, while a newer version of ours
   * waits leaves the prepared upgrade behind: it was made from another design.
   * It is prepared again, here and not only when the application starts. A
   * failure is no failure of what went live; the next pass or start tries it.
   */
  async #prepareAgain(now = performance.now()): Promise<void> {
    try {
      const at = await this.#wantsPreparing();
      if (at === null) return await this.#questionsLate(now);
      if (this.#again?.at === at && now < this.#again.retryAt) return;
      // Only what broke is asked once more, and not at every pass.
      const tries = this.#again?.at === at ? this.#again.tries + 1 : 1;
      this.#again = {
        at,
        tries,
        retryAt: now + upgradeStagingRetryDelay(tries, false),
      };
      // Whoever pressed does not wait for the questions either.
      const prepared = await this.prepareUpgradeAtStart();
      // It is there, or the report why not: the wait is for what broke. Answers
      // that are withdrawn at once are asked for again at the next pass.
      if ('report' in prepared) this.#again = undefined;
      this.#behind = Promise.all([
        this.#behind,
        this.questionsOf(prepared, this.#stopping.signal),
      ]).then(() => undefined);
    } catch (error) {
      console.error(
        'UPGRADE_PREPARATION_FAILED',
        preparationErrorFields(error),
      );
    }
  }

  /** ROAD-SIGNED-2: a report that was made while nobody could answer has no
   * questions. They are worked out once answering is open; a failure is tried
   * again later, and never at every pass. */
  async #questionsLate(now: number): Promise<void> {
    const context = await this.#context();
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ diagnostic: UpgradeRefusal; at: string }>(
          `SELECT f.diagnostic, 'asks:' || a.fence || ':' || a.release_id AS at
             FROM platform.customization_upgrade_refusals f
             JOIN platform.active_release_pointers a ON (a.tenant_id,a.environment_id,a.release_id)=(f.tenant_id,f.environment_id,f.source_release_id)
            WHERE f.tenant_id=$1 AND f.environment_id=$2 AND f.base_root=$3 AND NOT f.resolved AND NOT f.diagnostic ? 'asks'`,
          [
            context.tenantId,
            context.environmentId,
            this.#tip.compiled.releaseRoot,
          ],
        ),
    );
    const told = rows[0];
    if (
      !told ||
      !(await this.#staffAnswers(context)) ||
      (this.#again?.at === told.at && now < this.#again.retryAt)
    )
      return;
    const tries = this.#again?.at === told.at ? this.#again.tries + 1 : 1;
    this.#again = {
      at: told.at,
      tries,
      retryAt: now + upgradeStagingRetryDelay(tries, false),
    };
    this.#behind = Promise.all([
      this.#behind,
      this.questionsOf(told.diagnostic, this.#stopping.signal),
    ]).then(() => undefined);
  }

  /** Where a newer shipped version waits that the live design has neither a
   * prepared upgrade to, nor a report why there is none; else null. */
  async #wantsPreparing(): Promise<string | null> {
    const context = await this.#context();
    const live = await readVerifiedServing(
      this.connection.runtimePool,
      context,
    );
    const base = await this.#releaseIdForRoot(
      context,
      this.#tip.compiled.releaseRoot,
    );
    if (!live || !base) return null;
    const state = await this.#state(
      context,
      live.releaseId,
      String(live.fence + 1),
    );
    if (
      state.baseReleaseId === base ||
      !state.chain.length ||
      (await this.#olderThan(context, state.baseReleaseId))
    )
      return null;
    if (
      (
        await this.#canBeApproved(context, state, await this.#upgrades(context))
      ).some(
        (one) =>
          one.sourceReleaseId === live.releaseId && one.baseReleaseId === base,
      )
    )
      return null;
    const told = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query(
          `SELECT 1 FROM platform.customization_upgrade_refusals
            WHERE tenant_id=$1 AND environment_id=$2 AND source_release_id=$3
              AND base_root=$4 AND NOT resolved`,
          [
            context.tenantId,
            context.environmentId,
            live.releaseId,
            this.#tip.compiled.releaseRoot,
          ],
        ),
    );
    return told.rowCount ? null : `${String(live.fence)}:${live.releaseId}`;
  }

  /**
   * UPGRADE-REPAIR-1: what the company is asked, with what a person must know
   * before they answer: how many records have something saved in what goes, and
   * who is in the middle of it. Null: nothing is asked.
   */
  async upgradeQuestions(
    actor?: TrustedRequestContext,
    /** A version that stands ready with answers: the same is asked again. */
    instead?: string,
  ): Promise<UpgradeQuestions | null> {
    const context = await this.#context(actor);
    // Who may not change the application reads nothing of its changes.
    if (actor && !(await this.#permissionRoles(context)).length) return null;
    // ROAD-SIGNED-2: on the login of the pages, one narrow read says it all.
    const state =
      'draftingOnly' in this.connection
        ? await this.#answersState(context)
        : null;
    if ('draftingOnly' in this.connection && (!state?.open || instead))
      return null;
    const counted = state?.underWay;
    const active = await this.#active(context);
    const asked = instead
      ? await this.#askedAgain(context, active, instead)
      : (await this.status(actor)).upgradeRefusal;
    if (!asked?.asks?.length) return null;
    const live = await this.#loadRelease(context, asked.sourceReleaseId);
    const storage = projectionBinding(
      live.compiled,
      PROJECTION_FAMILY_IDS.storageTarget,
    ).payload as StorageTargetPayloadV1;
    const [now, next] = [live, this.#tip].map((one) =>
      parseNormalizedApplicationPackageJson(one.normalizedDefinitionBytes),
    );
    const asks: UpgradeQuestion[] = [];
    for (const ask of asked.asks) {
      const { leaveOut } = ask;
      const about = ask.findings.map(({ subject }) =>
        isHidden(subject)
          ? null
          : (nameIn(now, subject) ?? nameIn(next, subject) ?? ''),
      );
      const form = fitForm(ask.change, ask.findings, now, next);
      // Only where that can make it fit: a name or an ID that is taken gets
      // other words, and what is not there gets another part, where there is one.
      const fits = ({ code, subject }: UpgradeFinding) =>
        NAMED.has(code)
          ? form.words.length > 0
          : form.instead.some(({ id }) => id === subject);
      const fit =
        !('edits' in ask.change) && ask.findings.every(fits) ? form : null;
      if ('cannot' in leaveOut) {
        asks.push({ ...ask, about, fit, saved: [], stuck: [], goesOn: [] });
        continue;
      }
      const saved: { label: string; records: number }[] = [];
      for (const { fieldId, entityId, label } of leaveOut.stored) {
        const records = await recordsWhere(
          this.connection.runtimePool,
          context,
          storage,
          entityId,
          fieldId,
        );
        if (records) saved.push({ label, records });
      }
      asks.push({
        ...ask,
        about,
        fit,
        saved,
        stuck: await this.#underWay(
          context,
          leaveOut.stops.filter(({ sort }) => sort !== 'approval'),
          underWayWords,
          counted,
        ),
        // A request for a yes stops nothing: it is taken back with the approval.
        goesOn: [
          ...(await this.#underWay(
            context,
            leaveOut.stops.filter(({ sort }) => sort === 'approval'),
            underWayWords,
            counted,
          )),
          ...(await this.#underWay(
            context,
            leaveOut.goesOn,
            goesOnWords,
            counted,
          )),
        ],
      });
    }
    return {
      sourceReleaseId: asked.sourceReleaseId,
      baseReleaseRoot: asked.baseReleaseRoot,
      asks,
      // What this person sent last stands in the form again.
      last: (
        state?.mine?.given.answers ??
        (await this.#lastAnswers(context, active, instead))
      ).filter((one) => answerProblem(one, asks) === null),
    };
  }

  /** What was asked before this version was answered, worked out once more. */
  async #askedAgain(
    context: TrustedRequestContext,
    active: ActiveState,
    upgradeId: string,
  ) {
    const before = (await this.#upgrades(context)).find(
      (one) =>
        one.upgradeId === upgradeId && one.sourceReleaseId === active.releaseId,
    );
    if (
      !before ||
      !answersNew(before.answers, active.upgrade?.answers ?? []).length
    )
      return null;
    const asks = await this.#workOutAsks(context, active);
    return (
      asks && {
        sourceReleaseId: active.releaseId,
        baseReleaseRoot: this.#tip.compiled.releaseRoot,
        asks: discloseAsks(
          asks,
          await this.#upgradeDisclosureFields(context, active.releaseId),
        ),
      }
    );
  }

  /** The questions of the version run here to the live design, in a request of
   * their own and without the release lock: each is worked out by itself, so
   * many take long. Null: no answer of the company makes it fit. */
  async #workOutAsks(
    context: TrustedRequestContext,
    active: ReleaseState,
    signal?: AbortSignal,
  ): Promise<readonly UpgradeAsk[] | null> {
    const roles = await activeRoleKeys(this.#full().adminPool, context);
    const key = canonicalize([
      active.releaseId,
      this.#tip.compiled.releaseRoot,
      roles,
    ]);
    if (this.#asked?.key === key) return this.#asked.asks;
    // Two who press, or one who presses while the start works at it, wait for
    // the same piece of work.
    const work =
      WORKED_OUT_NOW.get(key) ??
      this.#askAll(context, active, roles, signal).finally(() =>
        WORKED_OUT_NOW.delete(key),
      );
    WORKED_OUT_NOW.set(key, work);
    const asks = await work;
    this.#asked = { key, asks };
    return asks;
  }

  async #askAll(
    context: TrustedRequestContext,
    active: ReleaseState,
    roles: readonly string[],
    signal?: AbortSignal,
  ): Promise<readonly UpgradeAsk[] | null> {
    const live = active.upgrade?.answers ?? [];
    const replay = await this.#replayUpgrade(
      context,
      active.chain,
      await this.#readPatches(context, active.chain),
      this.#tip,
      await this.#live(context, active),
      {
        activeRoleKeys: roles,
        retained: await this.#retainedBase(context, active),
        answers: { live, all: live },
        questions: true,
        ...(signal && { signal }),
      },
    );
    return replay.status !== 'compiled' && replay.asks?.length
      ? replay.asks
      : null;
  }

  /** After the report is recorded: a failure here leaves it as it stands, and
   * the page says that the questions are not ready yet. */
  async #withQuestions(
    context: TrustedRequestContext,
    refusal: UpgradePreparation,
    signal?: AbortSignal,
  ): Promise<UpgradePreparation> {
    if (!('report' in refusal) || !('sourceReleaseId' in refusal))
      return refusal;
    const {
      report,
      sourceReleaseId,
      baseReleaseRoot,
      asks: known,
    } = refusal as UpgradeRefusal & { readonly report?: UpgradeReport };
    // Those that stand there for this report are not worked out once more.
    if (
      known ||
      !leftOpen(report).length ||
      !leftOpen(report).every(isAnswerable)
    )
      return refusal;
    try {
      if (await this.#answersClosed(context)) return refusal;
      const active = await this.#active(context);
      if (active.releaseId !== sourceReleaseId) return refusal;
      const asks = discloseAsks(
        (await this.#workOutAsks(context, active, signal)) ?? [],
        await this.#upgradeDisclosureFields(context, sourceReleaseId),
      );
      await withTrustedRequestTransaction(
        this.connection.runtimePool,
        context,
        (client) =>
          client.query(
            `UPDATE platform.customization_upgrade_refusals SET diagnostic = diagnostic || jsonb_build_object('asks',$5::jsonb)
              WHERE tenant_id=$1 AND environment_id=$2 AND source_release_id=$3 AND base_root=$4 AND NOT resolved`,
            [
              context.tenantId,
              context.environmentId,
              sourceReleaseId,
              baseReleaseRoot,
              JSON.stringify(asks),
            ],
          ),
      );
      return { ...refusal, asks } as UpgradePreparation;
    } catch (error) {
      if (signal?.aborted) return refusal;
      console.error('UPGRADE_QUESTIONS_FAILED', preparationErrorFields(error));
      return refusal;
    }
  }

  /** Whether nobody can answer here yet: as `upgrade_answers_closed` asks it.
   * ANSWERS-SIGNED-1: the trigger itself says so, and nothing in here has to be
   * opened beside it. */
  async #answersClosed(context: TrustedRequestContext): Promise<boolean> {
    const { rowCount } = await this.#full().adminPool.query(
      `SELECT FROM platform.staff_accounts WHERE (tenant_id,environment_id)=($1,$2)
          AND EXISTS (SELECT FROM pg_trigger WHERE tgname='upgrade_answers_closed' AND tgenabled<>'D'
            AND tgrelid IN ('platform.customization_upgrades'::regclass,'platform.release_approvals'::regclass)) LIMIT 1`,
      [context.tenantId, context.environmentId],
    );
    return (rowCount ?? 0) > 0;
  }

  /** ROAD-SIGNED-2: the one read of the login of the pages about answers. */
  async #answersState(
    actor: TrustedRequestContext,
  ): Promise<AnswersState | null> {
    if (!isStaffRequest(actor)) return null;
    const rows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      (client) =>
        callStaffReviewFunction<{ staff_upgrade_answers_state: AnswersState }>(
          client,
          actor,
          'staff_upgrade_answers_state',
          [],
        ),
    ).catch((error: unknown) => {
      throw staffReviewSqlRefusal(error);
    });
    return rows?.[0]?.staff_upgrade_answers_state ?? null;
  }

  /** The answered versions that somebody's standing request put up; null where
   * the company has no staff accounts, or answering is shut. */
  async #staffAnswers(
    context: TrustedRequestContext,
  ): Promise<ReadonlySet<string> | null> {
    if ('draftingOnly' in this.connection) {
      const state = await this.#answersState(context);
      return state?.open ? new Set(state.standing) : null;
    }
    const { rows } = await this.#full().adminPool.query<{ one: string }>(
      `SELECT north_star_internal.staff_answers_standing($1,$2)::text AS one
       UNION ALL SELECT '' FROM platform.staff_accounts
         WHERE (tenant_id,environment_id)=($1,$2) AND NOT north_star_internal.staff_answers_shut()`,
      [context.tenantId, context.environmentId],
    );
    return rows.length ? new Set(rows.map(({ one }) => one)) : null;
  }

  /** Without those that nobody stands to: answered before the company had staff
   * accounts, or by a request that was withdrawn, ran out or was overtaken. The
   * yes to them is refused (`upgrade_answers_closed`, `staff_answers_stand`). */
  async #canBeApproved(
    context: TrustedRequestContext,
    { upgrade }: Pick<ReleaseState, 'upgrade'>,
    upgrades: readonly UpgradeRecord[],
  ): Promise<readonly UpgradeRecord[]> {
    const live = upgrade?.answers ?? [];
    const asked = upgrades.filter(
      ({ answers }) => answersNew(answers, live).length > 0,
    );
    if (!asked.length) return upgrades;
    const standing = await this.#staffAnswers(context);
    if (
      !standing &&
      !('draftingOnly' in this.connection) &&
      !(await this.#answersClosed(context))
    )
      return upgrades;
    return upgrades.filter(
      (one) => !asked.includes(one) || standing?.has(one.upgradeId),
    );
  }

  /** A person asks for the questions that could not be worked out before. */
  async workOutUpgradeQuestions(
    actor?: TrustedRequestContext,
  ): Promise<boolean> {
    const context = await this.#context(actor);
    if (actor && !(await this.#permissionRoles(context)).length) return false;
    const { upgradeRefusal } = await this.status(actor);
    if (!upgradeRefusal) return false;
    const now = await this.#withQuestions(
      await this.#context(),
      upgradeRefusal,
    );
    return 'asks' in now && !!now.asks?.length;
  }

  /** What of these parts is under way now, in words. */
  async #underWay(
    context: TrustedRequestContext,
    parts: readonly PartThatRuns[],
    say: (sort: CountedSort, many: number, part: PartThatRuns) => string,
    /** Counted already. */
    counted?: readonly UnderWay[],
  ): Promise<string[]> {
    if (!parts.length) return [];
    const rows =
      counted ??
      (
        await this.#full().adminPool.query<UnderWay>(
          `SELECT * FROM north_star_internal.under_way($1,$2)
       UNION ALL SELECT 'approval', operation_id, count(*) FROM platform.record_move_approvals
         WHERE (tenant_id,environment_id,status)=($1,$2,'PENDING') AND withdrawn_at IS NULL GROUP BY operation_id`,
          [context.tenantId, context.environmentId],
        )
      ).rows;
    return parts.flatMap((part) =>
      rows
        .filter((one) => one.sort === part.sort && one.part === part.id)
        .map(({ sort, many }) => say(sort, Number(many), part)),
    );
  }

  /**
   * UPGRADE-REPAIR-1: a person answers all that is asked, in one press, and the
   * new version is prepared with it. Nothing goes live: it is read, approved
   * and made live as every upgrade. Whoever may draft a change may answer.
   */
  async answerUpgrade(
    input: unknown,
    actor?: TrustedRequestContext,
  ): Promise<UpgradePreparation> {
    return this.#answerUpgrade(input, actor);
  }

  async #answerUpgrade(
    input: unknown,
    actor?: TrustedRequestContext,
    /** The staff worker, for the person who sent them. */
    asked = false,
  ): Promise<UpgradePreparation> {
    const checked = await this.#answersChecked(input, actor);
    if ('refused' in checked) return checked.refused;
    return this.#prepareUpgrade({ ...checked.given, asked });
  }

  /** All that is asked of answers before a version is made with them; nothing is
   * written. `sent`: the same answers as they are sent on, well formed. */
  async #answersChecked(
    input: unknown,
    actor?: TrustedRequestContext,
  ): Promise<
    | { readonly refused: UpgradePreparation }
    | {
        readonly given: AnswersGiven;
        readonly sent: z.infer<typeof AnswerFormSchema>;
      }
  > {
    const refused = (outcome: UpgradePreparation) => ({ refused: outcome });
    const parsed = AnswerFormSchema.safeParse(input);
    if (!parsed.success)
      return refused({
        status: 'invalid',
        message: 'The answers are not well formed.',
        issues: parsed.error.issues.map(({ message }) => message),
      });
    const context = await this.#context(actor);
    // Closed in the real sign-in until its own yes. (The login of the pages reads
    // it with the questions, and is refused by the database.)
    if (
      actor &&
      isStaffRequest(actor) &&
      !('draftingOnly' in this.connection) &&
      (await this.#answersClosed(context))
    )
      return refused({
        status: 'refused',
        code: 'CUSTOMIZE_ANSWERS_CLOSED',
        message: 'Answering a new version is not open here yet.',
      });
    if (actor && !(await this.#permissionRoles(context)).length)
      return refused({
        status: 'refused',
        code: 'CUSTOMIZE_AUTHOR_REQUIRED',
        message:
          'You need the right to change this application to answer for it.',
      });
    const active = await this.#active(context);
    const live = active.upgrade?.answers ?? [];
    const stale = {
      status: 'refused' as const,
      code: 'CUSTOMIZE_DRAFT_STALE',
      message:
        'The application changed since this page was opened. Open Customize again and answer what is asked there now.',
    };
    if (active.releaseId !== parsed.data.sourceReleaseId) return refused(stale);
    const { instead } = parsed.data;
    const { asks } = (await this.upgradeQuestions(actor, instead)) ?? {};
    if (!asks) {
      const by = (await this.#upgrades(context)).findLast(
        (one) =>
          one.sourceReleaseId === active.releaseId &&
          answersNew(one.answers, live).length > 0,
      );
      if (!by || instead) return refused(stale);
      const titles = answerTitles(
        active.chain.map(({ patchId }) => patchId),
        await this.#readPatches(context, active.chain),
      );
      return refused({
        status: 'refused',
        code: 'CUSTOMIZE_ANSWERED_ALREADY',
        message: `Somebody else answered this in the meantime. ${by.answers
          .map(
            (one) =>
              `${one.answer.do === 'leaveOut' ? 'Left out' : 'Changed to fit'}: ${titles(one)}.`,
          )
          .join(
            ' ',
          )} The new version stands ready with these answers. Open Customize to read it, and approve it or answer again.`,
      });
    }
    const answers: UpgradeAnswer[] = [];
    const sent: UpgradeAnswer[] = [];
    for (const answer of parsed.data.answers) {
      const ask = asks.find(
        ({ place }) => placeKey(place) === placeKey(answer),
      );
      const problem = answerProblem(answer, asks);
      if (!ask || problem)
        return refused({ status: 'refused', ...problem!, asks });
      const { leaveOut } = ask;
      // With another part in its place it holds for that one: for the part it
      // was about the same is lost as when it is left out.
      if (
        (answer.answer.do === 'leaveOut' ||
          withOtherPart(ask.fit, answer.answer.to)) &&
        !('cannot' in leaveOut) &&
        leaveOut.said &&
        !parsed.data.read.includes(leaveOut.said)
      )
        return refused({
          status: 'refused',
          code: 'CUSTOMIZE_ANSWER_WORDS',
          message: `${ask.title}: with this answer somebody can do more, or something is checked less. Open the page again and read what is lost first.`,
          asks,
        });
      if (answer.answer.do === 'leaveOut') {
        if (ask.stuck.length)
          return refused({
            status: 'refused',
            code: 'CUSTOMIZE_UNDER_WAY',
            message: `${ask.title}: ${ask.stuck.join(' ')}`,
            asks,
          });
        answers.push(answer);
        sent.push(answer);
        continue;
      }
      const drafted = parseCustomizationPatch(answer.answer.to);
      const admitted =
        drafted.status === 'parsed'
          ? await this.#admitChange(context, active, drafted.patch)
          : {
              ...drafted,
              message: 'what is put in its place is not well formed',
            };
      if (admitted.status !== 'admitted')
        return refused({
          ...(admitted as Exclude<DraftOutcome, { status: 'drafted' }>),
          message: `${ask.title}: ${admitted.message}`,
          asks,
        });
      sent.push({
        ...answer,
        answer: {
          do: 'change',
          to: (drafted as { readonly patch: unknown }).patch as Record<
            string,
            unknown
          >,
        },
      });
      answers.push({
        ...answer,
        answer: {
          do: 'change',
          to: admitted.change as unknown as Record<string, unknown>,
        },
      });
    }
    const left = asks.filter(
      ({ place }) => !answers.some((one) => placeKey(one) === placeKey(place)),
    );
    if (left.length)
      return refused({
        status: 'refused',
        code: 'CUSTOMIZE_ANSWER_MISSING',
        message: `Answer every question first. Still open: ${left.map(({ title }) => title).join('; ')}.`,
        asks,
      });
    const kept = answers.map((one) =>
      answerKept(one, live, active.chain.length),
    );
    const sizes = withAnswers(live, kept).map((one) => ({
      one,
      bytes: Buffer.byteLength(canonicalize(one)),
    }));
    const longest = sizes.toSorted(
      (left, right) => right.bytes - left.bytes,
    )[0]!;
    if (
      sizes.reduce((sum, { bytes }) => sum + bytes, 0) +
        active.chain.length * 40 >
      MAX_RECORDED_PATCH_BYTES - 8_192
    )
      return refused({
        status: 'refused',
        code: 'CUSTOMIZE_ANSWERS_TOO_LARGE',
        message: `These answers together are more than one upgrade can hold (64 KiB). The longest is the one about “${asks.find(({ place }) => placeKey(place) === placeKey(longest.one))?.title ?? 'an earlier version'}”: leave that one out, and add it again once the new version is live.`,
        asks,
      });
    return {
      given: {
        answers: kept,
        ...(instead && { instead }),
        author: context,
        sourceReleaseId: parsed.data.sourceReleaseId as MintedUuid,
        baseReleaseRoot: parsed.data.baseReleaseRoot,
      },
      sent: { ...parsed.data, answers: sent },
    };
  }

  /** The assistant reads the page of questions as it stands there and proposes
   * answers. Nothing is kept or prepared: a person presses. */
  async proposeUpgradeAnswers(
    questions: readonly QuestionRead[],
    signal?: AbortSignal,
  ): Promise<
    | { readonly proposals: readonly ProposedAnswer[] }
    | { readonly refused: string }
  > {
    if (!this.options.draftingModel)
      return { refused: 'The assistant is not set up here. Answer yourself.' };
    try {
      const proposals = await proposeAnswers(
        await this.options.draftingModel(),
        questions,
        signal,
      );
      return proposals
        ? { proposals }
        : {
            refused:
              'The assistant gave no usable proposal. Answer yourself, or ask it again.',
          };
    } catch (error) {
      signal?.throwIfAborted();
      console.error('UPGRADE_PROPOSAL_FAILED', preparationErrorFields(error));
      return {
        refused:
          'The assistant did not answer. Answer yourself, or ask it again.',
      };
    }
  }

  /** What stands in the place of a change is a new change: it is asked all that
   * a draft is asked, on the design of the new version. */
  async #replacementsChecked(
    given: AnswersGiven,
    answers: readonly UpgradeAnswer[],
    live: ParsedRelease,
    candidate: ParsedRelease,
  ): Promise<
    | { readonly refused: Exclude<UpgradePreparation, { status: 'drafted' }> }
    | { readonly answers: readonly UpgradeAnswer[] }
  > {
    const now = new Set(given.answers.map(placeKey));
    const normalized = parseNormalizedApplicationPackageJson(
      candidate.normalizedDefinitionBytes,
    );
    const refuse = (
      to: unknown,
      problem: Exclude<UpgradePreparation, { status: 'drafted' | 'current' }>,
    ) => ({
      refused: {
        ...problem,
        message: `${changeMemberTitle(to as { kind: string })}: ${problem.message}`,
      },
    });
    const pinned: UpgradeAnswer[] = [];
    for (const one of answers) {
      if (one.answer.do !== 'change' || !now.has(placeKey(one))) {
        pinned.push(one);
        continue;
      }
      const to = one.answer.to as unknown as CustomizationPatch;
      const problem = await this.#savedChangeProblem(
        given.author,
        live,
        candidate,
        normalized,
        to,
      );
      if (problem) return refuse(to, problem);
      const bound = pinCompiledPostings(to, normalized);
      if (!bound)
        return refuse(to, {
          status: 'refused',
          code: 'CUSTOMIZE_POSTING_CONFLICT',
          message:
            'The posting target is missing or changed. Review the document and its posting together.',
        });
      pinned.push({
        ...one,
        answer: {
          do: 'change',
          to: bound as unknown as Record<string, unknown>,
        },
      });
    }
    if (pinned.some(({ answer }) => answer.do === 'change')) {
      const { problem } = await this.#returned(given.author, live, candidate);
      if (problem)
        return {
          refused: {
            status: 'refused',
            code: 'CUSTOMIZE_DUPLICATE_LABEL',
            message: problem,
          },
        };
    }
    const { problem } = await this.#numbersInUse(given.author, live, candidate);
    if (problem)
      return {
        refused: {
          status: 'refused',
          code: 'CUSTOMIZE_NUMBERING_INVALID',
          message: problem,
        },
      };
    return { answers: pinned };
  }

  /** What was answered last and is not live: a person finds it filled in. It is
   * never taken again by itself, for whoever presses answers for it. */
  async #lastAnswers(
    context: TrustedRequestContext,
    active: ActiveState,
    upgradeId?: string,
  ): Promise<readonly UpgradeAnswer[]> {
    const live = active.upgrade?.answers ?? [];
    const last = (await this.#upgrades(context)).findLast(
      (one) =>
        (upgradeId === undefined || one.upgradeId === upgradeId) &&
        answersNew(one.answers, live).length > 0,
    );
    return last ? answersNew(last.answers, live) : [];
  }

  async #prepareUpgrade(
    given?: AnswersGiven,
    upgradeId?: string,
  ): Promise<UpgradePreparation> {
    const context = await this.#context();
    return withReleaseScopeLock(
      this.#full().adminPool,
      this.connection.identities.runtime,
      async (admin): Promise<UpgradePreparation> => {
        const pointer = await readPointer(this.connection.runtimePool, context);
        if (!pointer.releaseId)
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_NOT_STARTED',
            'there is no live release',
          );
        const serving = await readVerifiedServing(
          this.connection.runtimePool,
          context,
        );
        if (
          !serving ||
          serving.releaseId !== pointer.releaseId ||
          serving.fence !== pointer.fence
        )
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ACTIVATION_UNVERIFIED',
            'The current swap requires verification or recovery.',
          );
        const sourceReleaseId = serving.releaseId;
        // Two people at once, or a newer version: the second is told.
        if (given) {
          const base = await this.#releaseIdForRoot(
            context,
            this.#tip.compiled.releaseRoot,
          );
          if (
            given.sourceReleaseId !== sourceReleaseId ||
            given.baseReleaseRoot !== this.#tip.compiled.releaseRoot
          )
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_DRAFT_STALE',
              'The application changed since this page was opened. Open Customize again and answer what is asked there now.',
            );
          const already = (await this.#upgrades(context)).findLast(
            (one) =>
              one.sourceReleaseId === sourceReleaseId &&
              one.baseReleaseId === base,
          );
          if (
            already &&
            already.upgradeId !== given.instead &&
            // Where it is asked again, what stands there fits no more.
            !(await this.#asksNow(context, sourceReleaseId))
          )
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_ANSWERED_ALREADY',
              'Somebody else answered this in the meantime. Open Customize again: the new version stands ready with their answers.',
            );
        }
        let result: UpgradePreparation;
        try {
          await this.#repair(admin, context);
          const state = await this.#state(context, sourceReleaseId);
          result = await this.#prepareReplay(
            admin,
            context,
            state,
            given,
            upgradeId,
          );
        } catch (error) {
          const known =
            error instanceof CustomizationServiceRefusal ||
            error instanceof CustomizationLineageError ||
            error instanceof PersistedReleaseConflict;
          if (!known) throw error;
          result = {
            status: 'refused',
            code: Object.hasOwn(UPGRADE_CODES_V1, error.code)
              ? error.code
              : 'WHOLE_PACKAGE_FAILURE',
            ...(error instanceof CustomizationServiceRefusal &&
              error.replayDiagnostics && {
                replayDiagnostics: error.replayDiagnostics,
              }),
            message: error.message,
          };
        }
        // What does not fit is told to whoever answered, change by change where
        // that is known; a refusal with a sentence of its own keeps it.
        if (
          given &&
          result.status !== 'drafted' &&
          !('replayDiagnostics' in result && result.replayDiagnostics)
        )
          return result;
        const baseReleaseRoot = this.#tip.compiled.releaseRoot;
        const target = parseNormalizedApplicationPackageJson(
          this.#tip.normalizedDefinitionBytes,
        ).package;
        const reportIdentity = {
          version: 'northstar.upgrade-report/v1' as const,
          tenantId: context.tenantId,
          environmentId: context.environmentId,
          sourceReleaseId,
          sourceFence: String(pointer.fence),
          targetPackageId: target.packageId,
          targetVersion: target.version,
          targetRoot: baseReleaseRoot,
          approvalMode: 'Manual' as const,
        };
        if (result.status === 'current' || result.status === 'drafted') {
          await withTrustedRequestTransaction(
            this.connection.runtimePool,
            context,
            (client) =>
              client.query(
                // The version that was pressed last is the one that is offered.
                `UPDATE platform.customization_upgrade_refusals
                    SET resolved = true, diagnostic = diagnostic || jsonb_strip_nulls(jsonb_build_object('pressed',$5::text))
                  WHERE tenant_id = $1 AND environment_id = $2 AND source_release_id = $3 AND base_root = $4
                    AND (NOT resolved OR $5::text IS NOT NULL)`,
                [
                  context.tenantId,
                  context.environmentId,
                  sourceReleaseId,
                  baseReleaseRoot,
                  given && result.status === 'drafted'
                    ? result.upgradeId
                    : null,
                ],
              ),
          );
          return result.status === 'drafted'
            ? {
                ...result,
                report: {
                  ...reportIdentity,
                  upgradeId: result.upgradeId,
                  findings: [],
                  blocked: [],
                },
              }
            : result;
        }
        const code =
          result.code && Object.hasOwn(UPGRADE_CODES_V1, result.code)
            ? (result.code as UpgradeCode)
            : 'WHOLE_PACKAGE_FAILURE';
        const { replayDiagnostics, ...outcome } = result;
        const report: UpgradeReport = {
          ...reportIdentity,
          upgradeId: createHash('sha256')
            .update(canonicalize(reportIdentity))
            .digest('hex'),
          ...(replayDiagnostics ?? {
            findings: [
              {
                code,
                subject: target.packageId,
                expected: baseReleaseRoot,
                observed: result.message,
              },
            ],
            blocked: [],
          }),
        };
        const fields = await this.#upgradeDisclosureFields(
          context,
          sourceReleaseId,
        );
        const diagnostic: UpgradeRefusal = {
          ...outcome,
          code,
          ...discloseUpgradeReport(report, outcome.message, code, fields),
          sourceReleaseId,
          baseReleaseRoot,
        };
        // Answers that do not fit change nothing of what was told and asked.
        return given
          ? diagnostic
          : recordUpgradeRefusal(
              this.connection.runtimePool,
              context,
              diagnostic,
            );
      },
      this.#lockWait(),
    );
  }

  /** Whether the company is asked something of the version run here. */
  async #asksNow(
    context: TrustedRequestContext,
    sourceReleaseId: MintedUuid,
  ): Promise<boolean> {
    const { rowCount } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query(
          `SELECT FROM platform.customization_upgrade_refusals
            WHERE tenant_id=$1 AND environment_id=$2 AND source_release_id=$3 AND base_root=$4
              AND NOT resolved AND jsonb_array_length(diagnostic->'asks')>0`,
          [
            context.tenantId,
            context.environmentId,
            sourceReleaseId,
            this.#tip.compiled.releaseRoot,
          ],
        ),
    );
    return (rowCount ?? 0) > 0;
  }

  /** How long this program waits for the release lock; the worker says it. */
  #lockWait() {
    const most = this.options.releaseLockTimeoutMilliseconds;
    return most === undefined ? {} : { lockTimeoutMilliseconds: most };
  }

  /** A reader that cannot interpret one side can still return a scoped, redacted refusal. */
  async #upgradeDisclosureFields(
    context: TrustedRequestContext,
    sourceReleaseId: MintedUuid,
  ): Promise<DisclosureField[] | null> {
    try {
      const source = await this.#identity(context, sourceReleaseId);
      const old = parseNormalizedApplicationPackageJson(
        await this.#desiredState(context, source.revisionId),
      );
      const next = parseNormalizedApplicationPackageJson(
        this.#tip.normalizedDefinitionBytes,
      );
      return [...old.fields, ...next.fields];
    } catch (error) {
      if (error instanceof CanonicalModelError) return null;
      throw error;
    }
  }

  async #prepareReplay(
    admin: pg.PoolClient,
    context: TrustedRequestContext,
    active: ReleaseState,
    /** What a person answers now. */
    given?: AnswersGiven,
    which?: string,
    /** As if nobody had answered anything that is not live. */
    unanswered = false,
  ): Promise<UpgradePreparation> {
    const baseReleaseId = await this.#releaseIdForRoot(
      context,
      this.#tip.compiled.releaseRoot,
    );
    if (active.baseReleaseId === baseReleaseId)
      return { status: 'current' as const };
    if (!baseReleaseId || !active.chain.length)
      throw new CustomizationServiceRefusal(
        'WHOLE_PACKAGE_FAILURE',
        'The platform upgrade has no recorded base or patch chain.',
      );
    this.#assertAuthoredBase();
    const retained = await this.#retainedBase(context, active);
    const sourceBase = parseNormalizedApplicationPackageJson(
      retained.normalizedDefinitionBytes,
    );
    const targetBase = parseNormalizedApplicationPackageJson(
      this.#tip.normalizedDefinitionBytes,
    );
    if (
      sourceBase.package.packageId !== targetBase.package.packageId ||
      sourceBase.languageVersion !== targetBase.languageVersion ||
      sourceBase.normalizationProfileVersion !==
        targetBase.normalizationProfileVersion
    ) {
      throw new CustomizationServiceRefusal(
        'WHOLE_PACKAGE_FAILURE',
        'the upgrade changes the package or language identity',
      );
    }
    const patches = await this.#readPatches(context, active.chain, true);
    // WRITTEN-AT-APPLY-1: what is live is loaded, never made again: an upgrade
    // is where a design meets today's code, and a person reads the result.
    const source = await this.#live(context, active);
    const sourceDefinition = parseNormalizedApplicationPackageJson(
      source.normalizedDefinitionBytes,
    );
    const live = active.upgrade?.answers ?? [];
    // Read again, or after a restart: the version that stands there for this
    // very design, with the answers it was given. What was answered for another
    // design or another version of ours is prepared by nobody but a person: it
    // stands filled in where they are asked.
    const stood =
      given || unanswered
        ? undefined
        : (
            await this.#canBeApproved(
              context,
              active,
              await this.#upgrades(context),
            )
          ).findLast(
            (one) =>
              one.sourceReleaseId === active.releaseId &&
              one.baseReleaseId === baseReleaseId &&
              (which === undefined || one.upgradeId === which),
          );
    let answers = given
      ? withAnswers(live, given.answers)
      : (stood?.answers ?? live);
    const pressed = answersNew(answers, live).length > 0;
    const roles = await activeRoleKeys(admin, context);
    if (!this.#stillAsked(active, patches, answers, roles)) {
      if (given)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_ANSWER_NOT_ASKED',
          OTHERWISE_ASKED,
        );
      return this.#prepareReplay(
        admin,
        context,
        active,
        undefined,
        undefined,
        true,
      );
    }
    const replay = await this.#replayUpgrade(
      context,
      active.chain,
      patches,
      this.#tip,
      source,
      {
        activeRoleKeys: roles,
        retained,
        answers: { live, all: answers },
      },
    );
    if (replay.status !== 'compiled')
      return pressed && !given
        ? this.#prepareReplay(
            admin,
            context,
            active,
            undefined,
            undefined,
            true,
          )
        : replay;
    const step = replay.steps[0]!;
    const candidate = parseSerializedRelease(step.release);
    const candidateDefinition = parseNormalizedApplicationPackageJson(
      candidate.normalizedDefinitionBytes,
    );
    // What was left out is no reason any more, and what was changed is another.
    const stands = asAnswered(active.chain, patches, answers);
    const kept = answers.length
      ? withoutGoneRules(sourceDefinition, candidateDefinition)
      : sourceDefinition;
    const finding =
      finalFormulaConflict(
        kept,
        targetBase,
        sourceBase,
        stands.changes,
        stands.rows,
      ) ??
      finalFormulaConflict(
        kept,
        candidateDefinition,
        undefined,
        stands.changes,
        stands.rows,
      );
    if (finding)
      throw new CustomizationServiceRefusal(
        finding.code,
        UPGRADE_CODES_V1[finding.code],
        { findings: [finding], blocked: [] },
      );
    const goes = actsThatGoSentence(sourceDefinition, candidateDefinition);
    if (goes)
      return {
        status: 'refused' as const,
        code: 'WHOLE_PACKAGE_FAILURE',
        message: goes,
        settles: 'keepButtons' as const,
      };
    await this.#assertActiveRestrictionRoles(
      admin,
      context,
      candidate.normalizedDefinitionBytes,
    );
    if (given) {
      const checked = await this.#replacementsChecked(
        given,
        answers,
        source,
        candidate,
      );
      if ('refused' in checked) return checked.refused;
      answers = checked.answers;
      // As for every change: who takes an approval off, or makes it another
      // one, holds the owner's seat where there is one.
      if (
        (given.asked || isStaffRequest(given.author)) &&
        approvalsChanged(sourceDefinition, candidateDefinition, {
          before: sourceBase,
          after: targetBase,
        }) &&
        !(
          await admin.query<{ held: boolean }>(
            `SELECT platform.staff_has_role($1,$2,$3,'staff-owner') AS held`,
            [context.tenantId, context.environmentId, given.author.principalId],
          )
        ).rows[0]?.held
      )
        return {
          status: 'refused',
          code: 'CUSTOMIZE_AUTHOR_REQUIRED',
          message:
            'With these answers a step is approved by others than today, or by nobody. Only a person in the owner seat may answer that.',
        };
      // As for every change: nobody opens, or hands on, what they do not hold.
      const opened = openedByName(sourceDefinition, candidateDefinition);
      const handed = answers.flatMap(({ answer }) =>
        answer.do === 'change' && answer.to.kind === 'saveStaffRole'
          ? [
              (
                answer.to as Extract<
                  CustomizationPatch,
                  { kind: 'saveStaffRole' }
                >
              ).role,
            ]
          : [],
      );
      await withTrustedRequestTransaction(
        this.connection.runtimePool,
        given.author,
        async (client) => {
          const missing =
            opened.length &&
            (await undelegablePermission(
              client,
              given.author,
              opened.map(({ permissionId }) => permissionId),
            ));
          if (missing)
            throw unmarkNotHeld(
              opened.find(({ permissionId }) => permissionId === missing)!,
            );
          for (const role of handed) {
            const not = await undelegablePermission(
              client,
              given.author,
              role.applicationPermissions,
              role.sharedNames === true,
            );
            if (not) throw roleNotDelegable(not);
          }
        },
      );
    }
    const identity = await ensurePersistedRelease(
      this.connection.runtimePool,
      context,
      candidate,
      active.revisionId,
      'tenantAuthored',
    );
    // Prepared before by code that made another release of it: that one can
    // no longer be approved, and this is another upgrade (0380).
    const existing = (await this.#upgrades(context)).find(
      (record) =>
        record.sourceReleaseId === active.releaseId &&
        record.baseReleaseId === baseReleaseId &&
        record.candidateReleaseId === identity.releaseId,
    );
    // One design stands in one row (0390). Other answers that come to the same
    // design are not kept: the ones that stand there are shown, to be approved.
    if (!existing && pressed && !given)
      return this.#prepareReplay(
        admin,
        context,
        active,
        undefined,
        undefined,
        true,
      );
    const others =
      existing !== undefined &&
      canonicalize(existing.answers) !== canonicalize(answers);
    if (others) answers = existing.answers;
    // CODE-FLOW-1: one that rests in the new version has nothing to replay.
    const resting = restingWorkflows(candidate.compiled);
    const upgradeText: string[] = [
      reviewedText(step.rendered.text, {
        ...nothingAdded,
        answers: {
          given: answers,
          patchIds: active.chain.map(({ patchId }) => patchId),
          changes: patches,
          live: sourceDefinition,
          result: candidateDefinition,
          shipped: { before: sourceBase, after: targetBase },
        },
      }).renderedText,
    ];
    if (
      'workflows' in candidateDefinition &&
      candidateDefinition.workflows?.length
    ) {
      for (const workflow of candidateDefinition.workflows)
        if (
          !resting.includes(workflow.workflowId) &&
          (await checkRetainedWorkflowReplay(
            this.connection.runtimePool,
            context,
            candidate.compiled,
            identity.releaseId,
            [workflow],
          ))
        )
          upgradeText.push(
            workflowRestsLine(workflow.workflowId, WORKFLOW_EXAMPLES_FAIL),
          );
    }
    if (existing) {
      return {
        status: 'drafted' as const,
        upgradeId: existing.upgradeId,
        ...(others && { others: true as const }),
        renderedDiff: upgradeText.join('\n'),
        releaseRoot: candidate.compiled.releaseRoot,
      };
    }
    const payload = Buffer.from(
      canonicalize({
        version: 'northstar.customization-upgrade/v1',
        ...(answers.length && { answers }),
        sourceReleaseId: active.releaseId,
        baseReleaseId,
        candidateReleaseId: identity.releaseId,
        candidateRevisionId: identity.revisionId,
        patchIds: active.chain.map((record) => record.patchId),
        ...('surfaces' in candidateDefinition && {
          layoutEvidence: candidateDefinition.surfaces.flatMap((surface) =>
            'layouts' in surface && surface.layouts
              ? surface.layouts
                  .filter((layout) => layout.placementRuleVersion)
                  .map((layout) => ({
                    surfaceId: surface.surfaceId,
                    mode: layout.body.mode,
                    revisionId: layout.revisionId,
                    placementRuleVersion: layout.placementRuleVersion,
                    resultLayoutDigest: layout.resultLayoutDigest,
                  }))
              : [],
          ),
        }),
      }),
    );
    if (payload.length > MAX_RECORDED_PATCH_BYTES)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_ANSWERS_TOO_LARGE',
        message:
          'These answers together are more than one upgrade can hold (64 KiB). Leave the largest change out and add it again once the new version is live.',
      };
    const upgradeId = upgradeIdOf(payload);
    // The row says who made it, and only that person can write it so.
    const author = given?.author ?? context;
    await withTrustedRequestTransaction(
      this.connection.runtimePool,
      author,
      async (client) => {
        await client.query(
          `INSERT INTO platform.customization_upgrades (
            tenant_id, environment_id, upgrade_id, source_release_id, base_release_id,
            candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by, compiler_acknowledgement
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            context.tenantId,
            context.environmentId,
            upgradeId,
            active.releaseId,
            baseReleaseId,
            identity.releaseId,
            identity.revisionId,
            payload,
            createHash('sha256').update(payload).digest('hex'),
            author.principalId,
            this.options.acknowledgement,
          ],
        );
      },
    );
    return {
      status: 'drafted' as const,
      upgradeId,
      renderedDiff: upgradeText.join('\n'),
      releaseRoot: candidate.compiled.releaseRoot,
    };
  }

  async #upgrades(
    context: TrustedRequestContext,
  ): Promise<readonly UpgradeRecord[]> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<UpgradeRow>(
          'SELECT * FROM platform.customization_upgrades WHERE tenant_id = $1 AND environment_id = $2 ORDER BY created_at, upgrade_id',
          [context.tenantId, context.environmentId],
        );
        if (!result.rowCount) return [];
        const patches = await client.query<{ patch_id: MintedUuid }>(
          'SELECT patch_id FROM platform.customization_patches WHERE tenant_id=$1 AND environment_id=$2',
          [context.tenantId, context.environmentId],
        );
        const scoped = new Set(patches.rows.map((patch) => patch.patch_id));
        const records = result.rows.flatMap((row) => {
          const record = parseUpgradeRecord(row);
          return record?.patchIds.every((id) => scoped.has(id)) ? [record] : [];
        });
        // Answered one way, then another, then the first again: one design
        // stands in one row, and the one that was pressed last is the latest.
        const pressed = await client.query<{ upgrade_id: string }>(
          `SELECT diagnostic->>'pressed' AS upgrade_id FROM platform.customization_upgrade_refusals
            WHERE tenant_id=$1 AND environment_id=$2 AND diagnostic ? 'pressed'`,
          [context.tenantId, context.environmentId],
        );
        for (const { upgrade_id: upgradeId } of pressed.rows) {
          const at = records.findIndex((one) => one.upgradeId === upgradeId);
          const last = records.findLastIndex(
            (one) =>
              one.sourceReleaseId === records[at]?.sourceReleaseId &&
              one.baseReleaseId === records[at]?.baseReleaseId,
          );
          if (at >= 0 && last > at)
            records.splice(last, 0, ...records.splice(at, 1));
        }
        return records;
      },
    );
  }

  async #currentSwap(context: TrustedRequestContext) {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{
          activation_attempt_id: MintedUuid;
          activated_release_id: MintedUuid;
          previous_release_id: MintedUuid | null;
          pointer_id: MintedUuid;
          fence: string;
          failed: boolean;
          canonical_diff_digest: Buffer;
          target_manifest_root: Buffer;
        }>(
          `SELECT swap.activation_attempt_id, swap.activated_release_id, swap.previous_release_id, swap.pointer_id, swap.fence,
                approval.canonical_diff_digest, approval.target_manifest_root,
                EXISTS (SELECT 1 FROM platform.release_activation_verification_receipts AS v
                    WHERE (v.tenant_id, v.environment_id, v.activation_attempt_id, v.pointer_id, v.activated_release_id, v.fence)
                        = (swap.tenant_id, swap.environment_id, swap.activation_attempt_id, swap.pointer_id, swap.activated_release_id, swap.fence)
                      AND v.status = 'SWAPPED_VERIFICATION_FAILED')
                AND NOT EXISTS (SELECT 1 FROM ${verifiedGenerationsSql} AS generation
                    WHERE generation.tenant_id=swap.tenant_id AND generation.environment_id=swap.environment_id
                      AND generation.activation_attempt_id=swap.activation_attempt_id) AS failed
           FROM platform.active_release_pointers AS physical
           JOIN platform.release_activation_swap_receipts AS swap USING (tenant_id, environment_id, pointer_id, fence)
           JOIN platform.release_approvals AS approval USING (tenant_id, environment_id, approval_id, activation_attempt_id)
          WHERE physical.tenant_id=$1 AND physical.environment_id=$2 AND physical.release_id=swap.activated_release_id`,
          [context.tenantId, context.environmentId],
        );
        return result.rows[0];
      },
    );
  }

  /** Recover the selected physical generation. A stale form cannot select another attempt. */
  async recover(
    mode: 'reverify' | 'revert' = 'reverify',
    expected?: { readonly attemptId: string; readonly fence: string },
  ) {
    const context = await this.#context();
    const recovered = await withReleaseScopeLock(
      this.#full().adminPool,
      this.connection.identities.runtime,
      async (admin) => {
        const swap = await this.#currentSwap(context);
        if (!swap)
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ACTIVATION_UNVERIFIED',
            'no swap receipt matches the live pointer and fence',
          );
        if (
          expected &&
          (!swap.failed ||
            expected.attemptId !== swap.activation_attempt_id ||
            expected.fence !== swap.fence)
        )
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_DRAFT_STALE',
            'The activation changed. Open Customize again before recovering.',
          );
        const pointer = {
          pointerId: swap.pointer_id,
          releaseId: swap.activated_release_id,
          fence: Number(swap.fence),
        };
        if (mode === 'revert') {
          const targetReleaseId = swap.previous_release_id;
          if (!swap.failed || !targetReleaseId)
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_ACTIVATION_UNVERIFIED',
              'reverting requires a failed activation with a verified predecessor',
            );
          const reverse = await withTrustedRequestTransaction(
            this.connection.runtimePool,
            context,
            (client) =>
              authorizeReverseTransitionIfApplicable(client, context, {
                recoveryOfAttemptId: swap.activation_attempt_id,
                expectedFence: pointer.fence,
                expectedPointerId: pointer.pointerId,
                sourceReleaseId: pointer.releaseId,
                targetReleaseId,
              }),
          );
          if (!reverse)
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_ROLLBACK_NOT_REVERSIBLE',
              'the recovery transition is unavailable',
            );
          // B's manifest may be the unavailable artifact. Its original approval
          // already binds the canonical diff and root of this exact swap.
          const target = await this.#loadRelease(context, targetReleaseId);
          const renderedText = `Restore release ${target.compiled.releaseRoot} after failed activation ${swap.activation_attempt_id} at fence ${swap.fence}.`;
          await assertExactSwapTriggerEnabled(admin);
          const attemptId = await approveReleaseWithoutStorageTransition(
            this.connection.runtimePool,
            context,
            await trustedContext(this.connection.identities.approver),
            pointer,
            swap.target_manifest_root.toString('hex'),
            await this.#identity(context, targetReleaseId),
            target.compiled,
            {
              canonicalDiffDigest: swap.canonical_diff_digest.toString('hex'),
              renderedText,
              renderedDigest: renderedDiffDigest(renderedText),
              transitionPlanDigest: null,
            },
            reverse,
          );
          const restored = await this.#swap(
            admin,
            context,
            attemptId,
            targetReleaseId,
            'rolledBack',
          );
          return {
            ...restored,
            status: 'recovered' as const,
            activationAttemptId: attemptId,
          };
        }
        const verified = await new PostgresReleaseActivationService(
          this.connection.runtimePool,
        ).verifyActivation(
          await trustedContext(this.connection.identities.system),
          { activationAttemptId: swap.activation_attempt_id },
          pointer,
        );
        if (verified.status !== 'SWAPPED_VERIFIED')
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ACTIVATION_UNVERIFIED',
            `the live activation ended ${verified.status}`,
          );
        const releaseRoot = await reconcileInventoryScopeToPointer(
          admin,
          this.connection.identities.runtime,
          pointer,
        );
        if (!releaseRoot)
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ACTIVATION_UNVERIFIED',
            'the verified pointer changed during reconciliation',
          );
        return {
          status: 'recovered' as const,
          activationAttemptId: swap.activation_attempt_id,
          releaseId: pointer.releaseId,
          releaseRoot,
        };
      },
    );
    await this.#prepareAgain();
    return recovered;
  }

  /**
   * SIGN-SLOT-CUSTOMIZE S2 (note section 4.3): the next consent revision of a
   * slot, from its current revision (0 on add) and the highest revision this
   * tenant and environment have stored for the consent, read by
   * platform.consent_revision_floor, which takes no tenant argument. Null when
   * the stored maximum cannot be read (no identity, K10, or the read fails),
   * the step-up does not fit one change set, or the next revision passes the
   * schema's 1,000,000; the S3 form and the assistant then show C10.
   */
  async nextConsentRevision(
    consentId: string,
    currentRevision: number,
    actor?: TrustedRequestContext,
  ): Promise<ConsentRevisionPlan | null> {
    const context = await this.#context(actor);
    // Fix round 1 P10: a read that fails is a floor that cannot be read, so
    // the form and the assistant show C10's sentence, never a database error.
    const floor = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ floor: number | null }>(
            'SELECT platform.consent_revision_floor($1) AS floor',
            [consentId],
          )
        ).rows[0]?.floor ?? null,
    ).catch(() => null);
    return consentRevisionPlan(currentRevision, floor);
  }

  /**
   * SIGN-SLOT-CUSTOMIZE S3 (note section 5.1): New signature slot. The slot
   * and its sign link are drafted as one change set from choices over the
   * listed signature targets; the consent revision is the server's (stored
   * maximum + 1, never the form's). C10 when the stored maximum cannot be read.
   */
  async draftSignatureSlot(
    value: unknown,
    signal?: AbortSignal,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome> {
    const { targets, definition } = await this.#targetsAndDefinition(actor);
    const signatureTargets = targets.signatureTargets ?? [];
    const { ids } = resolveSignatureSlot(definition, signatureTargets, value);
    const plan = await this.nextConsentRevision(ids.consentId, 0, actor);
    if (!plan)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_CONSENT_REVISION_UNREAD',
        CONSENT_REVISION_UNREAD,
      );
    return this.draft(
      draftSignatureSlot(
        definition,
        signatureTargets,
        targets.customerLinkTargets ?? [],
        value,
        plan.next,
      ),
      'visualBuilder',
      signal,
      actor,
    );
  }

  /**
   * SIGN-SLOT-CUSTOMIZE S3 (note section 5.2): Change consent wording. The
   * next revision is the server's (stored maximum and the slot's revision,
   * plus one, stepping up by at most 1,000 per member, K11); C10 when the
   * stored maximum cannot be read.
   */
  async draftConsentChange(
    value: unknown,
    signal?: AbortSignal,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome> {
    const { targets } = await this.#targetsAndDefinition(actor);
    const slots = targets.signatureSlots ?? [];
    const fieldId = (value as { fieldId?: unknown } | null)?.fieldId;
    const slot = slots.find((s) => s.fieldId === fieldId);
    const plan = slot
      ? await this.nextConsentRevision(slot.consentId, slot.revision, actor)
      : null;
    if (slot && !plan)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_CONSENT_REVISION_UNREAD',
        CONSENT_REVISION_UNREAD,
      );
    return this.draft(
      draftConsentChange(slots, value, plan ?? { next: 1, steps: [1] }),
      'visualBuilder',
      signal,
      actor,
    );
  }

  /** SIGN-SLOT-CUSTOMIZE S3 (note section 5.3): Retire a signature slot. */
  async draftSlotRetire(
    fieldId: string,
    signal?: AbortSignal,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome> {
    const { targets, definition } = await this.#targetsAndDefinition(actor);
    return this.draft(
      draftSlotRetire(definition, targets.signatureSlots ?? [], fieldId),
      'visualBuilder',
      signal,
      actor,
    );
  }

  /**
   * S2 (note section 5.4, A5): sign invitations still waiting for a contact in
   * this tenant and environment. Every publish and Roll back ends them. Null
   * when it cannot be read; the page then warns without a number.
   */
  async liveSignInvitationCount(
    actor?: TrustedRequestContext,
  ): Promise<number | null> {
    const context = await this.#context(actor);
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ count: number | null }>(
            'SELECT platform.live_sign_invitation_count() AS count',
          )
        ).rows[0]?.count ?? null,
    );
  }

  /**
   * LINK-DAYS-1: the other open customer links of this tenant and environment.
   * Every publish and Roll back ends them too. Null when it cannot be read.
   */
  async openCustomerLinks(
    actor?: TrustedRequestContext,
  ): Promise<OpenCustomerLinks | null> {
    const context = await this.#context(actor);
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      readOpenCustomerLinks,
    );
  }

  /**
   * LEARN-1 S1: the role guide's inputs for the release a request pinned --
   * that release, its predecessor in the lineage (null for the first), and
   * what the requester holds. The audience is read under the requester's own
   * trusted context, never the service's.
   */
  async guideInputs(
    actor: TrustedRequestContext,
    releaseId: MintedUuid,
  ): Promise<{
    readonly release: ParsedRelease;
    readonly predecessor: ParsedRelease | null;
    readonly audience: GuideAudience;
  }> {
    const context = await this.#context(actor);
    const audience = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      (client) => readGuideAudience(client, actor),
    );
    const release = await this.#loadRelease(context, releaseId);
    const parsed = this.#checkedIn();
    const index = parsed.applications.findIndex(
      (entry) => entry.compiled.releaseRoot === release.compiled.releaseRoot,
    );
    if (index >= 0)
      return {
        release,
        predecessor: index > 0 ? parsed.applications[index - 1]! : null,
        audience,
      };
    const lineage = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) => readCustomizationLineage(client, { ...context, releaseId }),
    ).catch((error: unknown) => {
      if (error instanceof CustomizationLineageError) return [];
      throw error;
    });
    const previous = lineage[1]?.release_id;
    return {
      release,
      predecessor: previous ? await this.#loadRelease(context, previous) : null,
      audience,
    };
  }

  /** Which of these versions were live here once. */
  async #onceLive(
    context: TrustedRequestContext,
    upgrades: readonly Pick<
      UpgradeRecord,
      'candidateReleaseId' | 'upgradeId'
    >[],
  ): Promise<ReadonlySet<string>> {
    if (!upgrades.length) return new Set();
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ release: string }>(
          `SELECT DISTINCT activated_release_id::text AS release
             FROM platform.release_activation_swap_receipts
            WHERE tenant_id=$1 AND environment_id=$2 AND activated_release_id=ANY($3::uuid[])`,
          [
            context.tenantId,
            context.environmentId,
            upgrades.map(({ candidateReleaseId }) => candidateReleaseId),
          ],
        ),
    );
    const once = new Set(rows.map(({ release }) => release));
    return new Set(
      upgrades.flatMap(({ candidateReleaseId, upgradeId }) =>
        once.has(candidateReleaseId) ? [upgradeId] : [],
      ),
    );
  }

  /** UPGRADE-REPAIR-1: how the version this server runs stands with a company
   * that is on another; nothing where this server is the older one. */
  async #upgradeStands(
    context: TrustedRequestContext,
    active: ActiveState,
    upgrades: CustomizationStatus['upgrades'],
    told: UpgradeRefusal | undefined,
  ): Promise<UpgradeStands | undefined> {
    const base = await this.#releaseIdForRoot(
      context,
      this.#tip.compiled.releaseRoot,
    );
    if (
      active.baseReleaseId === base ||
      (base && (await this.#olderThan(context, active.baseReleaseId)))
    )
      return undefined;
    // Without changes of its own a company takes a new version at the start of
    // the server; that it was refused there is told as well.
    if (!active.chain.length) return told && upgradeStandsOf({ told });
    if (!base) return undefined;
    // ROAD-SIGNED-2: for a signed-in person, only what somebody stands to.
    const may =
      'draftingOnly' in this.connection
        ? await this.#canBeApproved(context, active, upgrades)
        : upgrades;
    const waiting = upgrades.findLast(
      (one) =>
        may.includes(one) &&
        one.baseReleaseId === base &&
        (one.state === 'drafted' || one.state === 'approved'),
    );
    if (!waiting) return upgradeStandsOf({ told });
    if (
      waiting.answers.length > 0 &&
      waiting.state === 'drafted' &&
      (await this.#onceLive(context, [waiting])).size > 0
    )
      return upgradeStandsOf({
        waiting: {
          approved: false,
          putUp: false,
          storage: false,
          wentBack: true,
        },
      });
    // Put up for a decision, and whether its storage keeps another change's
    // from being prepared meanwhile (0223, staff_storage_plan_waits).
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ storage: boolean }>(
          `SELECT EXISTS (SELECT FROM north_star_internal.module_storage_generations g
                    WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id)
                      AND (g.state IN ('IN_ATTEMPT','RECONCILING','READY_TO_SWAP')
                        OR (g.state='PREPARED' AND g.expires_at>clock_timestamp()))) AS storage
             FROM platform.release_activation_preparations p
            WHERE tenant_id=$1 AND environment_id=$2 AND expected_pointer_id=$3
              AND expected_fence=$4 AND expected_release_id=$5
              AND target_release_id=$6 AND reviewed_diff IS NOT NULL`,
          [
            context.tenantId,
            context.environmentId,
            active.pointer.pointerId,
            active.pointer.fence,
            active.releaseId,
            waiting.candidateReleaseId,
          ],
        ),
    );
    return upgradeStandsOf({
      told,
      waiting: {
        approved: waiting.state === 'approved',
        putUp: rows.length > 0,
        storage: rows.some(({ storage }) => storage),
      },
    });
  }

  /** COST-HOME-1: the costs nobody is told once the latest change is out. */
  async #costsHiddenBy(
    context: TrustedRequestContext,
    liveReleaseId: MintedUuid,
    targetReleaseId: MintedUuid,
  ): Promise<string | null> {
    // Read from the stored designs, and only where the built-in receipts are not
    // there to say what goods cost, or where hours have pay rates: this page is
    // opened often.
    const designs = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ id: string; design: Buffer; costs: boolean }>(
            `SELECT one.id, one.design, one.costs FROM (
               SELECT release.release_id::text AS id, revision.desired_state AS design,
                      position(convert_to(':entity.goods_receipt"', 'UTF8') IN revision.desired_state) = 0 AS costs,
                      bool_or(release.release_id = $4 AND position(convert_to('"rateReadPermission"', 'UTF8') IN revision.desired_state) > 0) OVER () AS rates
                 FROM platform.tenant_releases AS release
                 JOIN platform.app_package_revisions AS revision
                   ON revision.tenant_id = release.tenant_id AND revision.revision_id = release.app_package_revision_id
                WHERE release.tenant_id = $1 AND release.environment_id = $2 AND release.release_id = ANY($3::uuid[])
             ) AS one WHERE one.costs OR one.rates`,
            [
              context.tenantId,
              context.environmentId,
              [liveReleaseId, targetReleaseId],
              liveReleaseId,
            ],
          )
        ).rows,
    );
    const [live, target] = [liveReleaseId, targetReleaseId].map((id) =>
      designs.find((one) => one.id === (id as string)),
    );
    if (!live || !target) return null;
    const from = parseNormalizedApplicationPackageJson(live.design);
    const to = parseNormalizedApplicationPackageJson(target.design);
    // COST-RATE-1: and what becomes of the hours a rate was for.
    return stepBackHides(from, to);
  }

  async status(actor?: TrustedRequestContext): Promise<CustomizationStatus> {
    const context = await this.#context(actor);
    const pointer = await this.#livePointer(context);
    const swap = await this.#currentSwap(context);
    const recovery = swap?.failed
      ? {
          failedActivation: {
            attemptId: swap.activation_attempt_id,
            fence: swap.fence,
          },
        }
      : {};
    const reverse = await this.#rollbackEdge(context, pointer).catch(
      (error: unknown) => {
        if (
          error instanceof ReleaseReverseTransitionRefusal ||
          error instanceof CustomizationServiceRefusal
        )
          return null;
        throw error;
      },
    );
    const refused =
      reverse && !('draftingOnly' in this.connection)
        ? await this.#partReturnsUnread(
            this.#full().adminPool,
            context,
            pointer.releaseId,
            reverse.targetReleaseId,
          )
        : null;
    const hides =
      reverse && !refused
        ? await this.#costsHiddenBy(
            context,
            pointer.releaseId,
            reverse.targetReleaseId,
          )
        : null;
    const back = reverse && !refused ? [reverse.targetReleaseId] : [];
    const leaves =
      (await this.#underWayBefore(context, pointer.releaseId, back)).get(
        back[0] ?? '',
      )?.says ?? [];
    const rollback = {
      rollbackAvailable: !!reverse && !refused,
      ...(leaves.length && { rollbackLeaves: leaves }),
      ...(hides && { rollbackHides: hides }),
      ...(refused && { rollbackRefused: refused.message }),
    };
    const disclose =
      !actor || (await this.#permissionRoles(context)).length > 0;
    const refusal = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ diagnostic: UpgradeRefusal; own: boolean }>(
          // OWNER-SEAT-3 review fix 3: an upgrade the staff worker could
          // not stage is shown whichever release this server runs.
          `SELECT diagnostic, base_root=$4 AS own FROM platform.customization_upgrade_refusals
        WHERE tenant_id=$1 AND environment_id=$2 AND source_release_id=$3
          AND (base_root=$4 OR diagnostic->>'staging' = 'true') AND NOT resolved
        ORDER BY recorded_at DESC`,
          [
            context.tenantId,
            context.environmentId,
            pointer.releaseId,
            this.#tip.compiled.releaseRoot,
          ],
        ),
    );
    const observed = await this.#state(
      context,
      pointer.releaseId,
      String(pointer.fence + 1),
    ).catch((error: unknown) => {
      if (
        (error instanceof CustomizationLineageError &&
          error.active?.provenance === 'tenantAuthored') ||
        (error instanceof CustomizationServiceRefusal &&
          error.code === 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE')
      )
        return error;
      throw error;
    });
    if (observed instanceof Error)
      return {
        ...recovery,
        historyUnavailable: true,
        ...rollback,
        activeFence: pointer.fence,
        activeChain: [],
        patches: [],
        upgrades: [],
        activeReleaseId: pointer.releaseId,
        activeReleaseRoot: await this.#root(context, pointer.releaseId),
        upgradeRefusal: !disclose
          ? null
          : (refusal.rows[0]?.diagnostic ?? {
              status: 'refused',
              code: observed.code,
              message: observed.message,
              sourceReleaseId: pointer.releaseId,
              baseReleaseRoot: this.#tip.compiled.releaseRoot,
            }),
      };
    const active = { ...observed, pointer };
    const approved = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{
          target_release_id: string;
          customization_upgrade_id: string | null;
          staff_review_patch_id: string | null;
        }>(
          `SELECT DISTINCT a.target_release_id, a.customization_upgrade_id, prep.staff_review_patch_id
             FROM platform.release_approvals a
             LEFT JOIN platform.release_activation_preparations prep USING (tenant_id, environment_id, preparation_id)
            WHERE tenant_id = $1 AND environment_id = $2
              AND a.expected_pointer_id = $3
              AND a.expected_release_id IS NOT DISTINCT FROM $4
              AND a.expected_fence = $5
              AND NOT a.customization_reconciliation_required
              AND a.expires_at > clock_timestamp()`,
          [
            context.tenantId,
            context.environmentId,
            active.pointer.pointerId,
            active.pointer.releaseId,
            active.pointer.fence,
          ],
        );
        return result.rows;
      },
    );
    // Ruling 5: everybody who may open Customize sees which changes were
    // approved by their own author (the record is immutable on the row).
    const ownApproved = new Set(
      (
        await withTrustedRequestTransaction(
          this.connection.runtimePool,
          context,
          (client) =>
            client.query<{ patch_id: string }>(
              `SELECT DISTINCT prep.staff_review_patch_id::text AS patch_id
                 FROM platform.release_approvals a
                 JOIN platform.release_activation_preparations prep USING (tenant_id, environment_id, preparation_id)
                WHERE a.tenant_id = $1 AND a.environment_id = $2
                  AND a.staff_own_approval IS NOT NULL AND prep.staff_review_patch_id IS NOT NULL`,
              [context.tenantId, context.environmentId],
            ),
        )
      ).rows.map((row) => row.patch_id),
    );
    const ambiguous = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ approval_id: string }>(
          `SELECT approval_id FROM platform.release_approvals
        WHERE tenant_id=$1 AND environment_id=$2 AND expected_pointer_id=$3 AND expected_fence=$4
          AND expected_release_id=$5 AND customization_reconciliation_required ORDER BY approval_id LIMIT 1`,
          [
            context.tenantId,
            context.environmentId,
            pointer.pointerId,
            pointer.fence,
            pointer.releaseId,
          ],
        ),
    );
    const state = (record: PatchRecord): PatchState =>
      active.chain.some((applied) => applied.patchId === record.patchId)
        ? 'live'
        : record.parentRevisionId !== active.revisionId
          ? 'stale'
          : approved.some(
                (a) =>
                  !a.customization_upgrade_id &&
                  (!a.staff_review_patch_id ||
                    a.staff_review_patch_id === record.patchId) &&
                  a.target_release_id === record.resultingReleaseId,
              )
            ? 'approved'
            : 'drafted';
    const upgrades = (await this.#upgrades(context)).map((upgrade) => ({
      ...upgrade,
      state:
        active.upgrade?.upgradeId === upgrade.upgradeId
          ? ('live' as const)
          : active.releaseId !== upgrade.sourceReleaseId
            ? ('stale' as const)
            : approved.some(
                  (a) => a.customization_upgrade_id === upgrade.upgradeId,
                )
              ? ('approved' as const)
              : ('drafted' as const),
    }));
    // Of what somebody may press now, the newest few drafts: each reads a design.
    const records = await this.#patches(context);
    const states = new Map(records.map((one) => [one.patchId, state(one)]));
    const pressable = (of: PatchState) =>
      records.filter(({ patchId }) => states.get(patchId) === of);
    const leftOpen = await this.#underWayBefore(
      context,
      active.releaseId,
      [...pressable('approved'), ...pressable('drafted').slice(-8)].map(
        ({ resultingReleaseId }) => resultingReleaseId,
      ),
    );
    const upgradeStands = await this.#upgradeStands(
      context,
      active,
      upgrades,
      refusal.rows.find(({ own }) => own)?.diagnostic,
    );
    return Object.freeze({
      ...recovery,
      activeFence: pointer.fence,
      ...rollback,
      ...(upgradeStands && { upgradeStands }),
      upgradeRefusal: !disclose
        ? null
        : (refusal.rows[0]?.diagnostic ??
          (ambiguous.rows[0]
            ? {
                status: 'refused' as const,
                code: 'CUSTOMIZE_APPROVAL_RECONCILIATION_REQUIRED',
                message: `The original action for approval ${ambiguous.rows[0].approval_id} must be reconciled.`,
                sourceReleaseId: pointer.releaseId,
                baseReleaseRoot: this.#tip.compiled.releaseRoot,
              }
            : null)),
      upgrades: Object.freeze(upgrades),
      // CHANGE-1: what ended is none of them; the change that ended it is.
      activeChain:
        active.upgrade?.answers.length ||
        active.chain.some(({ kind }) => kind === 'declareLiveChange')
          ? (await this.#history(context, active)).rows
          : active.chain,
      activeReleaseId: active.releaseId,
      activeReleaseRoot: active.releaseRoot,
      patches: Object.freeze(
        await Promise.all(
          records.map(async (record) => {
            const recordState = state(record);
            // SHARED-RECORD-TYPE-1: a drafted sharing change carries its
            // stored report wherever Approve is offered.
            const reuse =
              recordState === 'drafted' && record.kind === 'changeSet'
                ? await this.#readPatches(context, [record]).then(
                    ([patch]) =>
                      patch?.kind === 'changeSet'
                        ? patch.reuseReport
                        : undefined,
                    () => undefined,
                  )
                : undefined;
            return Object.freeze({
              ...record,
              state: recordState,
              ...(reuse && { reuse }),
              ...(['approved', 'drafted'].includes(recordState) &&
                leftOpen.has(record.resultingReleaseId) && {
                  underWay: leftOpen.get(record.resultingReleaseId)!.says,
                }),
              ...(recordState === 'live' &&
                aboutOf(active.upgrade?.answers, record.patchId)),
              ...(ownApproved.has(record.patchId)
                ? { ownApproval: true as const }
                : {}),
            });
          }),
        ),
      ),
    });
  }

  /**
   * Plain English to one typed change through the drafting model, then the
   * same draft as every other channel. The model never sees records, only the
   * live release's customizable targets; it cannot record or activate.
   */
  async draftFromRequest(
    request: string,
    signal?: AbortSignal,
    actor?: TrustedRequestContext,
    /** BUILDER-REFUND-CHOICE-LIVE-1: a signed-in staff request only. */
    guided?: StaffGuidedDraftContext,
    /** SIGNIN-PAGE-1: the signed-in page's narrower request. */
    scope?: StaffDescribeScope,
  ): Promise<DraftOutcome> {
    const draftingModel = scope?.model ?? this.options.draftingModel;
    if (!draftingModel) {
      return Object.freeze({
        code: 'CUSTOMIZE_AI_NOT_CONFIGURED',
        message:
          'Drafting from plain English needs a model key; describe the change with the forms instead.',
        status: 'refused' as const,
      });
    }
    let model: DraftingModel;
    try {
      model = await draftingModel();
    } catch (error) {
      return Object.freeze({
        code: 'CUSTOMIZE_AI_NOT_CONFIGURED',
        message: error instanceof Error ? error.message : String(error),
        status: 'refused' as const,
      });
    }
    const context = await this.#context(actor);
    const view = await new PostgresWorkflowGateway(
      this.connection.runtimePool,
      this.options.writeInvariants,
    ).loadView(context);
    const operationCatalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    // CODE-FLOW-1: a run makes records by itself and does nothing else, so
    // every other act is offered as one to propose, never as one to run.
    const operations = workflowDraftOperationIds(
      operationCatalog.filter(
        ({ effect }) => effect.kind === 'createRecordEffect',
      ),
    );
    const proposes = workflowDraftProposedIds(operationCatalog);
    const queryCatalog = view.projections.query.payload as unknown as {
      queries: readonly {
        queryId: string;
        lifecycle: string;
        legalEntityScope?: unknown;
        readModel?: unknown;
      }[];
    };
    const queries = queryCatalog.queries
      .filter(
        (query) =>
          query.lifecycle === 'active' &&
          query.legalEntityScope &&
          !query.readModel,
      )
      .map(({ queryId }) => queryId);
    const { targets: listed, definition } =
      await this.#targetsAndDefinition(actor);
    const targets = scope ? scope.targets(listed) : listed;
    // CODE-FLOW-1: rows and figures of engines a body may read.
    const catalogue = engineCatalogue(definition);
    const engineReads = catalogueReads(catalogue);
    const { offered: reads, left: unread } = offeredReads(engineReads, request);
    const refund = await this.#guidedRefund(actor, guided, definition);
    // The draft, its compile and its verification are one loop: a draft the
    // compiler or the workflow verifier refuses goes back to the model with
    // the diagnostics for at most two repair turns (AI-BUILD-1 slice 2,
    // subsuming WORKFLOW-2 item 2). Authority, staleness and `unsupported`
    // outcomes are never repaired.
    const check = async (
      drafted: CheckableDraft,
    ): Promise<DraftCheckResult<DraftOutcome>> => {
      signal?.throwIfAborted();
      let outcome: DraftOutcome;
      if (scope) {
        outcome =
          drafted.status === 'parsed'
            ? await scope.draft(drafted.patch)
            : {
                status: 'unsupported',
                missingCapability: 'workflows',
                message: 'Workflows cannot be described here.',
              };
      } else if (drafted.status === 'workflowDraft') {
        const { workflow, body, fixtures } = drafted.draft;
        const bundle = {
          body,
          fixtures,
          authoredBy: context.principalId,
        };
        let digest: string;
        try {
          const { executable } = await verifyWorkflowBundle(
            view,
            workflow.grants,
            bundle,
            undefined,
            workflow.trigger,
            engineReads,
          );
          digest = await withTrustedRequestTransaction(
            this.connection.runtimePool,
            context,
            (client) =>
              storeWorkflowBundle(client, context, { ...bundle, executable }),
          );
        } catch (error) {
          // A removed SDK action is a platform limit, never repaired.
          if (error instanceof RemovedWorkflowAction)
            return {
              status: 'final',
              value: {
                status: 'unsupported',
                missingCapability: 'durable external-event waits',
                message: error.message,
              },
            };
          // CODE-ROOM-1: nothing was tried, so there is nothing to repair.
          if (error instanceof CompanyCodeNoRoom)
            return {
              status: 'final',
              value: {
                status: 'invalid',
                message: error.message,
                issues: [error.message],
              },
            };
          const issues = [
            error instanceof Error ? error.message : String(error),
          ];
          return {
            status: 'repair',
            diagnostics: issues.map(
              (issue) => `workflow verification: ${issue}`,
            ),
            value: {
              status: 'invalid',
              message: 'The workflow draft did not pass verification.',
              issues,
            },
          };
        }
        outcome = await this.draft(
          {
            kind: 'saveWorkflow',
            workflow: { ...workflow, bodyDigest: digest },
          },
          'conversationalAi',
          signal,
          actor,
        );
        if (outcome.status === 'drafted' && unread.length)
          outcome = { ...outcome, assumed: [unreadWords(unread)] };
      } else if (drafted.guided) {
        // A patch rebuilt from listed refund choices is saved only against
        // the generation they were offered from: the same release, pointer
        // and fence, and the same author policy epoch, rechecked under the
        // release lock. A grant or release change during the model turn
        // refuses it as stale; nothing is saved.
        outcome = {
          status: 'refused',
          code: 'CUSTOMIZE_DRAFT_STALE',
          message: 'Ask again: these choices are no longer offered.',
        };
        if (refund)
          try {
            outcome = await this.#draft(
              drafted.patch,
              'conversationalAi',
              signal,
              actor,
              refund.base,
            );
          } catch (error) {
            // As draftStaffPreview: a stale generation is a refusal.
            if (
              !(error instanceof CustomizationServiceRefusal) ||
              error.code !== 'CUSTOMIZE_DRAFT_STALE'
            )
              throw error;
            outcome = {
              status: 'refused',
              code: error.code,
              message: error.message,
            };
          }
      } else {
        outcome = await this.draft(
          drafted.patch,
          'conversationalAi',
          signal,
          actor,
        );
        if (outcome.status === 'drafted' && drafted.assumed)
          outcome = { ...outcome, assumed: drafted.assumed };
      }
      const result = classifyDraftOutcome(outcome);
      // SIGNIN-PAGE-1 (review N4): a refusal's own words may name a role or a
      // permission; a scoped model reads only its code.
      return scope && result.status === 'repair'
        ? {
            ...result,
            diagnostics: [
              ('code' in outcome && outcome.code) ||
                'the change was refused as written',
            ],
          }
        : result;
    };
    const drafted = await draftPatchFromRequest(
      model,
      request,
      {
        ...targets,
        ...(operations.length && !scope
          ? {
              workflowSdk: generateWorkflowSdk(
                view,
                {
                  queries,
                  operations,
                  proposes,
                  ...(reads.length && { reads }),
                },
                undefined,
                undefined,
                undefined,
                engineReads,
              ).declarations.concat(
                unread.length ? `\n// ${unreadWords(unread)}` : '',
              ),
              workflowIds: (
                (definition as { readonly workflows?: WorkflowDefinition[] })
                  .workflows ?? []
              ).map(({ workflowId }) => workflowId),
              // The same create-operation rule the compiler admits by.
              workflowRecordTypeIds: parsePinnedOperationCatalog(
                view.projections.operation.payload,
              )
                .filter(
                  (operation) =>
                    operation.lifecycle === 'active' &&
                    operation.effect.kind === 'createRecordEffect',
                )
                .map((operation) =>
                  'entity' in operation.effect
                    ? operation.effect.entity.targetId
                    : '',
                ),
              // The compiler's own recordTransitioned admission rule.
              workflowTransitionTargets: [
                ...workflowTransitionTargets(
                  definition as Parameters<typeof workflowTransitionTargets>[0],
                  engineTransitionMoves(view.projections.operation.payload),
                ),
              ].map(([recordTypeId, { states, engineMoved }]) => ({
                engineMoved,
                recordTypeId,
                states: [...states].map(([stateId, state]) => ({
                  stateId,
                  label: state.label,
                  fromStateIds: state.fromStateIds,
                })),
              })),
              // The compiler's own engineFactChanged admission rule.
              workflowEngineFactTargets: [
                ...workflowEngineFactTargets(definition).values(),
              ].map(({ factId, recordTypeId, values }) => ({
                factId,
                recordTypeId,
                values: [...values].map(([valueId, value]) => ({
                  valueId,
                  label: value.label,
                  fromValueIds: value.fromValueIds,
                })),
              })),
              // The compiler's own scheduledOnField field rule.
              workflowScheduleFieldTargets:
                workflowScheduleFieldTargets(definition),
              // The compiler's own conditionOnRecord binder.
              workflowConditionFieldTargets:
                workflowConditionFieldTargets(definition),
              workflowFileFieldTargets: workflowFileFieldTargets(definition),
              workflowOldStart: givesOldStart(definition),
              workflowClockViewTargets: clockViewTargets(definition),
            }
          : {}),
      },
      {
        check,
        definition,
        servesForm: this.options.servesForm,
        ...(scope && { kinds: scope.kinds }),
        ...(refund && {
          refundReadable: refund.readable,
          supplierReadable: refund.suppliers,
          receiptReadable: refund.receiptReadable,
          supplierMoney: refund.supplierMoney,
        }),
        workflowRules: workflowAuthoringRules(givesOldStart(definition)),
        // SIGN-SLOT-CUSTOMIZE S3: the next consent revision is the server's.
        consentRevisionFloor: async (consentId: string) => {
          const plan = await this.nextConsentRevision(consentId, 0, actor);
          return plan ? plan.next - 1 : null;
        },
        ...(signal ? { signal } : {}),
      },
    );
    if (drafted.status === 'checked') return drafted.value;
    if (drafted.status === 'unsupported') {
      return Object.freeze({
        message: drafted.message,
        missingCapability: drafted.missingCapability,
        status: 'unsupported' as const,
      });
    }
    if (drafted.status === 'invalid')
      return Object.freeze({
        issues: drafted.issues,
        message: 'the model did not produce a well-formed change',
        status: 'invalid' as const,
      });
    // Unreachable: with a check every well-formed draft is checked.
    throw new Error('a well-formed draft was not checked');
  }

  /**
   * BUILDER-REFUND-CHOICE-LIVE-1: the credit and customer types this signed-in
   * staff author may refund, for the drafter to list, and the generation a
   * guided result must save against. Offered only when the issued view is
   * this actor's, it pins the active verified release under the author
   * predicate, that release is exactly the definition the model drafts
   * against, and the live pointer and fence still match. Reads are judged by
   * the same live picker check as the staff refund preview. Otherwise no
   * refund choice is offered.
   */
  async #guidedRefund(
    actor: TrustedRequestContext | undefined,
    guided: StaffGuidedDraftContext | undefined,
    definition: Readonly<Record<string, unknown>>,
  ) {
    if (!guided || !actor || !isStaffRequest(actor)) return undefined;
    const { view, queries } = guided;
    const issued = trustedContextForRequestRuntimeView(view);
    if (
      !isStaffRequest(issued) ||
      issued.tenantId !== actor.tenantId ||
      issued.environmentId !== actor.environmentId ||
      issued.principalId !== actor.principalId
    )
      return undefined;
    // BILL-CONTROL-1: a supplier's money only where it was opened by name. Asked
    // before the snapshot: the session check notes the time, so it writes.
    const supplierMoney = (await this.staffOpenedKinds(actor)).has(
      'supplierMoney',
    );
    // Keep the picker in this private read scope too. A gateway backed by
    // another pool must not reuse the caller's older eligibility snapshot.
    return withReadSnapshot(this.connection.runtimePool, async () => {
      const source = await withTrustedRequestRead(
        this.connection.runtimePool,
        issued,
        async (client, snapshot) => {
          if (!snapshot) return null;
          const { rows } = await client.query<{ desired_state: Buffer }>(
            ACTIVE_STAFF_DEFINITION_SQL,
            [
              issued.tenantId,
              issued.environmentId,
              view.pointer.pointerId,
              view.pointer.fence,
              view.release.releaseId,
              view.release.contentHash,
            ],
          );
          return rows.length === 1
            ? {
                definition: rows[0]!.desired_state,
                policyEpoch: snapshot.policyVersion,
              }
            : null;
        },
      );
      if (!source) return undefined;
      const released = parseNormalizedApplicationPackageJson(source.definition);
      const base: StaffPreviewBase = {
        pointerId: view.pointer.pointerId,
        releaseId: view.release.releaseId,
        fence: view.pointer.fence,
        policyEpoch: source.policyEpoch,
      };
      if (
        !isDeepStrictEqual(released, definition) ||
        !matchesStaffPreview(await this.#active(actor), base)
      )
        return undefined;
      const readable = await readableRefundReferences(
        queries,
        view,
        canonicalAuthoredProjection(released),
      );
      // BUILDER-SUPPLIER-CONFIRM-1: the reference types the Builder offers
      // as suppliers, kept only when every picker query is readable now.
      const authored = canonicalAuthoredProjection(released);
      const suppliers = await readableRefundReferences(
        queries,
        view,
        authored,
        staffLineReferenceTargets(authored),
      );
      // BANK-RECONCILIATION-1: the customer receipt selection's list, by the
      // Customize receipt form's rule; saved against `base` too.
      const receiptReadable = await readableLineReferences(
        queries,
        view,
        authored,
      );
      return { readable, suppliers, receiptReadable, supplierMoney, base };
    });
  }

  async workflows(actor?: TrustedRequestContext) {
    const context = await this.#context(actor);
    const pointer = await this.#livePointer(context);
    const workflows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{
            workflowId: string;
            eventType: string;
            recordType: string | null;
            toState: string | null;
            fromState: string | null;
            factId: string | null;
            fieldId: string | null;
            schedule: {
              offset: { direction: string; amount: number; unit: string };
            } | null;
            condition: { rearm: string } | null;
            bundle: Buffer;
            drawn: unknown;
            grants: {
              queries: readonly string[];
              operations: readonly string[];
            };
          }>(
            `SELECT d.workflow_id AS "workflowId", d.event_type AS "eventType", d.record_type AS "recordType",
                  d.to_state AS "toState", d.from_state AS "fromState", d.fact_id AS "factId",
                  d.field_id AS "fieldId", d.schedule, d.condition,
                  b.bundle, d.grants, d.drawn
             FROM platform.release_activation_verification_receipts AS v
             JOIN platform.release_activation_swap_receipts AS s
               USING (tenant_id, environment_id, activation_attempt_id)
             JOIN platform.release_approvals AS a
               ON (a.tenant_id, a.environment_id, a.approval_id) =
                  (s.tenant_id, s.environment_id, s.approval_id)
             JOIN platform.workflow_definitions AS d
               ON (d.tenant_id, d.environment_id, d.release_id) =
                  (v.tenant_id, v.environment_id, v.activated_release_id)
              AND a.workflow_definition_bindings ? d.workflow_id
             JOIN platform.workflow_body_blobs AS b
               ON (b.tenant_id, b.environment_id, b.body_digest) =
                  (d.tenant_id, d.environment_id, d.body_digest)
            WHERE v.tenant_id = $1 AND v.environment_id = $2 AND v.activated_release_id = $3
              AND v.pointer_id = $4 AND v.fence = $5 AND v.status = 'SWAPPED_VERIFIED'
              AND ${mayReadWorkflows('$6')}
            ORDER BY d.workflow_id`,
            [
              context.tenantId,
              context.environmentId,
              pointer.releaseId,
              pointer.pointerId,
              pointer.fence,
              context.principalId,
            ],
          )
        ).rows,
    );
    // One whose start nothing here gives any more stands idle, and says so.
    const receiptsGone =
      workflows.some(
        ({ eventType }) => eventType === RECEIPT_POSTED_EVENT.eventType,
      ) && !givesOldStart((await this.#targetsAndDefinition(actor)).definition);
    const labels =
      workflows.some(({ drawn }) => drawn) &&
      workflowLabels(
        parseNormalizedApplicationPackageJson(
          (await this.#loadRelease(context, pointer.releaseId))
            .normalizedDefinitionBytes,
        ),
        workflows,
      );
    const live = workflows.map(
      ({
        drawn,
        eventType,
        recordType,
        toState,
        fromState,
        factId,
        fieldId,
        schedule,
        condition,
        bundle,
        ...workflow
      }) => ({
        ...workflow,
        ...(receiptsGone &&
          eventType === RECEIPT_POSTED_EVENT.eventType && { idle: true }),
        ...drawnOf(
          readWorkflowTrace(drawn),
          labels || new Map(),
          eventType === CLOCK_DUE_EVENT_TYPE
            ? 'Its clock comes due.'
            : eventType === MAIL_RECEIVED_EVENT_TYPE
              ? 'An email comes.'
              : eventType === FILE_HANDED_IN_EVENT_TYPE
                ? 'A file is handed in.'
                : undefined,
        ),
        body: shownWorkflowBody(bundle),
        trigger:
          eventType === RECEIPT_POSTED_EVENT.eventType
            ? RECEIPT_POSTED_EVENT.label
            : eventType === CLOCK_DUE_EVENT_TYPE
              ? 'Its clock comes due'
              : eventType === MAIL_RECEIVED_EVENT_TYPE
                ? 'An email comes'
                : eventType === FILE_HANDED_IN_EVENT_TYPE
                  ? `A file is handed in on ${String(fieldId)}: ${String(recordType)}`
                  : recordType && condition
                    ? `Condition turned true (${condition.rearm === 'once' ? 'once' : 'each time'}): ${recordType}`
                    : recordType && fieldId && schedule
                      ? `${scheduleOffsetText(schedule.offset)} ${fieldId}: ${recordType}`
                      : recordType && factId && toState
                        ? `${factId} changed${fromState ? ` from ${fromState}` : ''} to ${toState}: ${recordType}`
                        : recordType && toState
                          ? `Record moved${fromState ? ` from ${fromState}` : ''} to ${toState}: ${recordType}`
                          : recordType
                            ? `Record created: ${recordType}`
                            : eventType,
      }),
    );
    return [
      ...live,
      ...(await this.#restingWorkflows(
        context,
        pointer.releaseId,
        new Set(live.map(({ workflowId }) => workflowId)),
      )),
    ];
  }

  /** CODE-FLOW-1: those the live design holds and nothing starts, and why. */
  async #restingWorkflows(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
    live: ReadonlySet<string>,
  ) {
    const declared = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ workflowId: string; bundle: Buffer | null }>(
            `SELECT w->>'workflowId' AS "workflowId", b.bundle
               FROM platform.tenant_releases AS r
               JOIN platform.app_package_revisions AS p
                 ON (p.tenant_id, p.revision_id) =
                    (r.tenant_id, r.app_package_revision_id)
               CROSS JOIN LATERAL jsonb_array_elements(COALESCE(
                 convert_from(p.desired_state, 'UTF8')::jsonb->'workflows', '[]')) AS w
               LEFT JOIN platform.workflow_body_blobs AS b
                 ON (b.tenant_id, b.environment_id, b.body_digest) =
                    (r.tenant_id, r.environment_id, w->>'bodyDigest')
              WHERE (r.tenant_id, r.environment_id, r.release_id) =
                    ($1, $2, $3)
                AND ${mayReadWorkflows('$4')}
              ORDER BY 1`,
            [
              context.tenantId,
              context.environmentId,
              releaseId,
              context.principalId,
            ],
          )
        ).rows,
    );
    const left = declared.filter(({ workflowId }) => !live.has(workflowId));
    if (!left.length) return [];
    const release = await this.#loadRelease(context, releaseId);
    const design = parseNormalizedApplicationPackageJson(
      release.normalizedDefinitionBytes,
    );
    const lost = restingWorkflows(release.compiled);
    const catalogue = engineCatalogue(design);
    return left.flatMap(({ workflowId, bundle }) => {
      const workflow = (
        design as { readonly workflows?: readonly WorkflowDefinition[] }
      ).workflows?.find((one) => one.workflowId === workflowId);
      return workflow
        ? [
            {
              workflowId,
              grants: workflow.grants,
              body: bundle ? shownWorkflowBody(bundle) : '',
              trigger: workflowStartWords(workflow.trigger, design),
              rests:
                workflowRestsBecause(design, workflow, catalogue) ??
                (lost.includes(workflowId)
                  ? WORKFLOW_LOST_ITS_GROUND
                  : WORKFLOW_EXAMPLES_FAIL),
            },
          ]
        : [];
    });
  }

  /** What a change may target on the live release (plan §10.6 rules). */
  async companyPart(
    input: Parameters<typeof decideCompanyPart>[4],
    actor?: TrustedRequestContext,
  ) {
    const context = await this.#context(actor);
    if (!partsHaveWidth() || isStaffRequest(context))
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD',
        'The owner must choose the parts of a company.',
      );
    const pointer = await this.#livePointer(context);
    const live = parseNormalizedApplicationPackageJson(
      (await this.#loadRelease(context, pointer.releaseId))
        .normalizedDefinitionBytes,
    );
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        decideCompanyPart(client, context, pointer.releaseId, live, input),
    ).catch(refuseOnLiveRows);
  }

  async targets(actor?: TrustedRequestContext): Promise<CustomizationTargets> {
    return (await this.#targetsAndDefinition(actor)).targets;
  }

  /** BOOKING-SET-FORM-1: works a change out of the live design. */
  async outOfDesign<T>(
    work: (design: Readonly<Record<string, unknown>>) => T,
    actor?: TrustedRequestContext,
  ): Promise<T> {
    return work((await this.#targetsAndDefinition(actor)).definition);
  }

  /** FORMULAS-1: the company's day, as a record page and a rule have it. */
  async today(actor?: TrustedRequestContext): Promise<string | undefined> {
    const context = await this.#context(actor);
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ day: string }>(
            `SELECT to_char(north_star_internal.inventory_business_period($1, transaction_timestamp()), 'YYYY-MM-DD') AS day`,
            [context.tenantId],
          )
        ).rows[0]?.day,
    );
  }

  /**
   * STARTER-2: the ready-made companies and how far each is: from the live
   * design and the changes recorded on it. Nobody without the right to
   * customize reads them, and it writes nothing. Where those changes cannot be
   * read it says that: the page must still open, with its way back.
   */
  async #startersNow(actor?: TrustedRequestContext) {
    const starters = this.options.starters ?? [];
    if (!starters.length) return null;
    const context = await this.#context(actor);
    if (!(await this.#permissionRoles(context)).length) return null;
    try {
      return await this.#startersRead(context, starters);
    } catch (error) {
      if (
        error instanceof CustomizationLineageError ||
        error instanceof WorkflowBundleUnreadable ||
        (error instanceof CustomizationServiceRefusal &&
          error.code === 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE')
      )
        return 'unreadable' as const;
      throw error;
    }
  }

  async #startersRead(
    context: TrustedRequestContext,
    starters: readonly StarterDefinition[],
  ) {
    const active = await this.#active(context);
    const definition = parseNormalizedApplicationPackageJson(
      await this.#desiredState(context, active.revisionId),
    );
    const applied = new Set(active.chain.map(({ patchId }) => patchId));
    const drafts = (await this.#patches(context))
      .filter(
        (one) =>
          one.parentRevisionId === active.revisionId &&
          !applied.has(one.patchId),
      )
      .slice(-STARTER_DRAFTS_READ);
    const read = async (
      records: readonly PatchRecord[],
      live: false,
    ): Promise<StarterChange[]> => {
      const changes: StarterChange[] = [];
      for (const [index, change] of (
        await this.#readPatches(context, records)
      ).entries())
        changes.push({ patchId: records[index]!.patchId, change, live });
      return changes.reverse();
    };
    const design = starterDesign(definition);
    const namespace = definition.package.namespace;
    const entities = definition.entities.map(
      ({ entityId, label, lifecycle }) => ({
        id: entityId as string,
        label,
        active: lifecycle === 'active',
      }),
    );
    const shown = new Map(
      entities.flatMap((one) =>
        one.active ? [[one.id, one.label] as const] : [],
      ),
    );
    const live = await this.#history(context, active);
    const changes = [
      ...(await read(drafts, false)),
      ...live.rows
        .map(({ patchId }, index) => ({
          patchId,
          change: live.changes[index]!,
          live: true,
        }))
        .reverse(),
    ];
    return {
      namespace,
      design,
      // A retired record type still holds its identity and its records.
      taken: new Set(entities.map(({ id }) => id)),
      each: starters.map((starter) => ({
        starter,
        progress: starterProgress(namespace, starter, shown, changes, design),
      })),
    };
  }

  /** Every ready-made company, each with its own steps and how far they are. */
  async starters(actor?: TrustedRequestContext): Promise<
    | readonly {
        readonly id: string;
        readonly label: string;
        readonly description: string;
        readonly steps: readonly StarterStepProgress[];
      }[]
    | 'unreadable'
    | null
  > {
    const now = await this.#startersNow(actor);
    return now === null || now === 'unreadable'
      ? now
      : now.each.map(({ starter, progress }) => ({
          id: starter.id,
          label: starter.label,
          description: starter.description,
          steps: progress.steps,
        }));
  }

  /** The ticked steps as one change, drafted as every other change is. */
  async draftStarter(
    id: string,
    requests: readonly ({ readonly step: string } & Partial<StarterNames>)[],
    signal?: AbortSignal,
    actor?: TrustedRequestContext,
  ): Promise<{
    readonly outcome: DraftOutcome;
    readonly steps: readonly {
      readonly name: string;
      readonly about: string;
    }[];
  }> {
    const refused = (message: string) => ({
      outcome: Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_STARTER_STEP_REFUSED' as const,
        message,
      }),
      steps: [],
    });
    const now = await this.#startersNow(actor);
    if (now === 'unreadable')
      return refused(
        'The changes recorded here cannot be read now, so no step of a starter app can be taken.',
      );
    const asked = now?.each.find(({ starter }) => starter.id === id);
    if (!now || !asked) return refused('There is no starter app here for you.');
    const { starter, progress } = asked;
    const set = draftStarterSteps(
      now.namespace,
      starter,
      now.design,
      progress,
      now.taken,
      requests.map((one) => {
        const step = starter.steps.find(({ id }) => id === one.step);
        return { ...(step ? { name: step.name } : { name: '' }), ...one };
      }),
    );
    if ('refusal' in set) return refused(set.refusal);
    return {
      outcome: await this.draft(set.change, 'visualBuilder', signal, actor),
      steps: set.steps,
    };
  }

  /**
   * APP-SIZE-1: the design that is live and what it offers, worked out once.
   * A stored revision never changes, and which one is live is read from the
   * pointer at every opening, so a go-live or a rollback is seen at once. One
   * design is held, whatever other designs are parsed in between.
   */
  #offers:
    | {
        readonly key: string;
        readonly definition: Parameters<typeof customizationTargets>[0];
        readonly targets: CustomizationTargets;
      }
    | undefined;

  async #liveOffers(
    context: TrustedRequestContext,
    revisionId: MintedUuid,
    fence: bigint | number | string,
  ) {
    // OUTSIDE-1: the same design after a rollback may offer less, for what was
    // live in between.
    const key = `${context.tenantId}/${context.environmentId}/${revisionId}/${String(fence)}`;
    const held = this.#offers;
    if (held?.key === key) return held;
    // PARTS-1: a company arranges and changes what it sees.
    const definition = designInUse(
      parseNormalizedApplicationPackageJson(
        await this.#desiredState(context, revisionId),
      ),
    ) as unknown as Parameters<typeof customizationTargets>[0];
    const { targets: all, whole } = readOffers(definition, {
      costs: await this.#formerCosts(context),
    });
    const targets = offeredForms(all, definition, this.options.servesForm);
    const live = Object.freeze({ key, definition, targets });
    if (whole) this.#offers = live;
    return live;
  }

  /** OUTSIDE-1: what held an item's cost in any release that was live. */
  async #formerCosts(context: TrustedRequestContext) {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) => formerCostsOf(client, context),
    );
  }

  async #targetsAndDefinition(actor?: TrustedRequestContext): Promise<{
    targets: CustomizationTargets;
    definition: Record<string, unknown>;
  }> {
    const context = await this.#context(actor);
    const pointer = await this.#livePointer(context);
    const active = await this.#identity(context, pointer.releaseId);
    const { definition, targets } = await this.#liveOffers(
      context,
      active.revisionId,
      pointer.fence,
    );
    const roles = await this.#permissionRoles(context);
    const options = targets.popupActions ?? [];
    const lists = targets.tickedButtons ?? [];
    const permitted =
      (options.length || lists.length) && roles.length
        ? await this.#popupGrants(context, active.releaseId, [
            ...new Set([
              ...options.flatMap(({ target }) =>
                target.kind === 'engineAction' ? [] : [target.operationId],
              ),
              ...lists.flatMap((o) =>
                o.type.entries.flatMap(({ operationId }) =>
                  isNamedAct(operationId) ? [] : [operationId],
                ),
              ),
            ]),
          ])
        : new Set();
    const byCompany =
      partsHaveWidth() && !isStaffRequest(context)
        ? await withTrustedRequestTransaction(
            this.connection.runtimePool,
            context,
            (client) =>
              companyPartOffers(client, context, pointer.releaseId, definition),
          )
        : [];
    const available = {
      ...targets,
      ...(byCompany.length && {
        enginePartOffers: [...(targets.enginePartOffers ?? []), ...byCompany],
      }),
      // BUTTON-ACTS-1: a button of an engine's action gives nobody a right, and
      // who designs may not hold it (Correct time is held by name only): the
      // press asks for it.
      popupActions: options.filter(
        ({ target }) =>
          target.kind === 'engineAction' || permitted.has(target.operationId),
      ),
      // TICK-ACT-1: a button there now can be changed or taken off by anybody
      // who may change the application. An act of an engine that has a name of
      // its own is no operation: as above, its right is asked at the press.
      tickedButtons: lists.flatMap((o) => {
        const entries = o.type.entries.filter(
          ({ operationId }) =>
            isNamedAct(operationId) || permitted.has(operationId),
        );
        return entries.length || o.existing.length
          ? [{ ...o, type: { ...o.type, entries } }]
          : [];
      }),
    };
    const base = definition as unknown as Record<string, unknown>;
    if (!roles.length)
      return {
        definition: base,
        targets: {
          ...available,
          permissionActions: [],
          permissionRestrictions: [],
          validationTargets: [],
        },
      };
    return {
      definition: base,
      targets: {
        ...available,
        permissionRoleKeys: roles.map(({ role_key }) => role_key),
        permissionRoleLabels: Object.fromEntries(
          roles.map(({ role_key, label }) => [role_key, label]),
        ),
      },
    };
  }

  async #popupGrants(
    context: TrustedRequestContext,
    releaseId: string,
    ids: string[],
  ) {
    const loader = new PostgresRequestRuntimeViewService(
      this.connection.runtimePool,
    );
    const live = await loader.load(context);
    if (live.release.releaseId !== releaseId) return new Set<string>();
    const definition = parseNormalizedApplicationPackageJson(
      await this.#desiredState(
        context,
        (await this.#identity(context, releaseId as MintedUuid)).revisionId,
      ),
    );
    const policy = new PostgresCurrentPolicyGateway(
      this.connection.runtimePool,
      currentPolicyBindingsFromPermissions(definition.permissions),
      parsePinnedOperationCatalog(live.projections.operation.payload),
    );
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(
      new AuthenticatedRequestEntryAdapter(async () => context),
      loader,
      policy,
    );
    const gateway = new SemanticOperationGateway(policy);
    return entry.run({}, async (view) => {
      const allowed = new Set<string>();
      if (view.release.releaseId !== releaseId) return allowed;
      for (const id of ids)
        if (
          (await gateway.previewTaskEligibility(view, [id], null)) ===
          'eligible'
        )
          allowed.add(id);
      return allowed;
    });
  }

  async #permissionRoles(context: TrustedRequestContext) {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ role_key: string; label: string }>(
            'SELECT role_key, label FROM platform.customization_permission_roles()',
          )
        ).rows,
    );
  }

  async #assertActiveRestrictionRoles(
    admin: pg.PoolClient,
    context: TrustedRequestContext,
    desiredState: Uint8Array,
  ): Promise<void> {
    const definition = parseNormalizedApplicationPackageJson(desiredState);
    if (
      definition.languageVersion !== 'v6' ||
      !definition.operationRoleNarrowings
    )
      return;
    // CLOCK-FIX-1: "Correct time" leaves the owner's seat out whether or not
    // this workspace has one; nobody chose that role, so it needs no holder.
    const byItself = new Set(
      definition.operations.flatMap((operation) =>
        'timeClock' in operation && operation.timeClock?.operation === 'correct'
          ? [operation.operationId]
          : [],
      ),
    );
    const roleKeys = [
      ...new Set(
        definition.operationRoleNarrowings.flatMap(
          ({ operationId, roleKey }) =>
            roleKey === OWNER_SEAT_ROLE && byItself.has(operationId)
              ? []
              : [roleKey],
        ),
      ),
    ];
    const active = await admin.query<{ role_key: string }>(
      `SELECT role_key
         FROM platform.current_policy_roles
        WHERE tenant_id = $1 AND environment_id = $2
          AND role_key = ANY($3::text[]) AND revoked_at IS NULL`,
      [context.tenantId, context.environmentId, roleKeys],
    );
    if (active.rows.length !== roleKeys.length)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'An action restriction names a role that is inactive in this workspace.',
      );
  }

  /**
   * Drafts one change on the active release. Refused, unsupported and
   * compiler-rejected requests leave nothing behind; a drafted one leaves its
   * patch record, its child revision and its staged release.
   */
  async draft(
    input: unknown,
    channel: AuthoringChannel,
    signal?: AbortSignal,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome> {
    try {
      return await this.#draft(input, channel, signal, actor);
    } catch (error) {
      // ROLE-PUBLISH-SIGNED-1: the delegation check runs once, under the
      // release lock; its refusal is an ordinary refused draft.
      if (
        error instanceof CustomizationServiceRefusal &&
        (error.code === 'CUSTOMIZE_ROLE_NOT_DELEGABLE' ||
          error.code === 'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD')
      )
        return { status: 'refused', code: error.code, message: error.message };
      throw error;
    }
  }

  /**
   * SANDBOXED-LOGIC-1: compile a calculation and run its examples in the
   * sandbox for the Customize form's "Run examples". Nothing is recorded;
   * drafting and approval run the same check again.
   */
  async checkLogicBlock(
    input: unknown,
    actor?: TrustedRequestContext,
  ): Promise<LogicBlockCheck> {
    const context = await this.#context(actor);
    const parsed = LogicBlockDefinitionSchema.safeParse(input);
    if (!parsed.success)
      return {
        status: 'refused',
        code: 'LOGIC_BLOCK_COMPILE_REFUSED',
        message: parsed.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join(' ')}: ${issue.message}`)
          .join(' '),
      };
    try {
      return await this.#checkLogicBlockOnce(context, parsed.data);
    } catch (error) {
      if (error instanceof SandboxFailure || error instanceof CompanyCodeNoRoom)
        return {
          status: 'refused',
          code: 'LOGIC_BLOCK_COMPILE_REFUSED',
          message: error.message,
        };
      throw error;
    }
  }

  /**
   * CODE-READ-1: the query of a change that is drafted or approved, as it is
   * recorded, for whoever may open Customize to try with their own rows. Null:
   * there is no such change, or it holds no query.
   */
  async recordedQuery(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<LogicBlockDefinition | null> {
    const context = await this.#context(actor);
    if (!/^[0-9a-f-]{36}$/u.test(patchId)) return null;
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const { rows } = await client.query<{ payload: Buffer }>(
          'SELECT payload FROM platform.customization_patches WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3',
          [context.tenantId, context.environmentId, patchId],
        );
        if (!rows[0]) return null;
        const parsed = LogicBlockDefinitionSchema.safeParse(
          (JSON.parse(rows[0].payload.toString('utf8')) as { block?: unknown })
            .block,
        );
        return parsed.success && parsed.data.looksUp ? parsed.data : null;
      },
    );
  }

  /** STOP-1: with the switch on, whoever reads what was found reads that it stops. */
  #toldToStop<T extends ToldSetUp | null>(said: T): T {
    return said && this.#stop ? { ...said, stops: { hidden: 0 } } : said;
  }

  /** GATE-1: what in the set-up does not fit, of a recorded change or, with none,
   * of the live design. It writes and refuses nothing itself. */
  async setupFindings(
    patchId: string | null,
    actor?: TrustedRequestContext,
    pin?: Parameters<SetupFindings>[2],
  ): ReturnType<SetupFindings> {
    return patchId !== null && !/^[0-9a-f-]{36}$/u.test(patchId)
      ? null
      : this.#setUpTold(patchId, actor, pin);
  }

  async #setUpTold(
    of: string | null,
    actor?: TrustedRequestContext,
    pin?: Parameters<SetupFindings>[2],
  ): ReturnType<SetupFindings> {
    try {
      const found = await withinTime(SETUP_WAIT_MS, async () => {
        const context = await this.#context(actor);
        this.#findings ??= setupFindingsOf(this.connection.runtimePool);
        return { said: await this.#findings(context, of, pin) };
      });
      return this.#toldToStop(
        found === null ? { state: 'notInTime' } : found.said,
      );
    } catch (error) {
      console.error('SETUP_CHECK_FAILED', {
        error: error instanceof Error ? error.name : 'unknown',
      });
      return this.#toldToStop({ state: 'notChecked' });
    }
  }

  /** STOP-1: whether the first switch is on here. */
  get stopsFaults(): boolean {
    return this.#stop !== null;
  }

  /** STOP-1: the new version of ours that waits on what is live, for whoever may
   * change this application; null while the switch is off. It is the one that the
   * overview offers: of those that can be approved, the one made or pressed last. */
  async versionWaits(
    actor?: TrustedRequestContext,
    pin?: Parameters<SetupFindings>[2],
  ): Promise<string | null> {
    if (!this.#stop) return null;
    const context = await this.#context(actor);
    if (!(await this.#permissionRoles(context)).length) return null;
    const { releaseId } = await readPointer(
      this.connection.runtimePool,
      context,
    );
    const base = await this.#releaseIdForRoot(
      context,
      this.#tip.compiled.releaseRoot,
    );
    if (!releaseId || !base || (pin && pin.releaseId !== releaseId))
      return null;
    const made = (await this.#upgrades(context)).filter(
      (one) =>
        one.sourceReleaseId === releaseId &&
        one.baseReleaseId === base &&
        one.candidateReleaseId !== releaseId,
    );
    if (!made.length) return null;
    const ready = await this.#canBeApproved(
      context,
      await this.#state(context, releaseId),
      made,
    );
    return ready.at(-1)?.upgradeId ?? null;
  }

  /** STOP-1: what a new version brings to what the company has: the one by its ID,
   * or else the one that waits; null: there is none. */
  async versionFindings(
    actor?: TrustedRequestContext,
    pin?: Parameters<SetupFindings>[2],
    upgradeId?: string,
  ): Promise<ToldSetUp | null> {
    if (!this.#stop) return null;
    const which = upgradeId ?? (await this.versionWaits(actor, pin));
    return which && /^[0-9a-f-]{36}$/u.test(which)
      ? this.#setUpTold(versionOf(which), actor, pin)
      : null;
  }

  /**
   * CURE-1: fixes for one fault that `setupFindings` tells this person, each one
   * tried as a draft of theirs and not saved. `fault` is its key. Null: there is no
   * such change or fault for them. A press drafts one by `draft`, as any change.
   */
  async setupCures(
    patchId: string | null,
    fault: string,
    actor?: TrustedRequestContext,
    pin?: Parameters<SetupFindings>[2],
    /** Whether this person may draft such a change here, and by what. */
    may: {
      readonly by: string;
      readonly drafts: (change: Change) => boolean;
    } = { by: '', drafts: () => true },
    /** Where only so many may be compiled at once; null: too many wait. */
    turn: <T>(task: () => Promise<T>) => Promise<T | null> = (task) => task(),
  ): Promise<ToldCures | null> {
    const said = await this.setupFindings(patchId, actor, pin);
    if (said?.state !== 'checked')
      return (
        said && { state: said.state === 'notInTime' ? 'looking' : 'notLooked' }
      );
    const told = (
      patchId === null ? said.stood : [...said.brings, ...said.stood]
    ).find(({ key }) => key === fault);
    if (!told) return { state: 'gone' };
    const context = await this.#context(actor);
    const active = await this.#active(context);
    const record =
      patchId === null
        ? null
        : await this.#patch(context, patchId as MintedUuid);
    if (record && record.parentRevisionId !== active.revisionId)
      return { state: 'gone' };
    const noCompanyRule = Boolean(actor && isStaffRequest(actor));
    const broke = (error: unknown) =>
      process.stderr.write(`SETUP_CURES_FAILED ${workerLogDetail(error)}\n`);
    this.#cures ??= setUpCures({
      check: setUpChecker({ broke }),
      digest: designDigestOf,
      broke,
      stopped: () => this.#stopping.signal.aborted,
    });
    const who = [context.tenantId, context.environmentId, context.principalId];
    const found = await this.#cures(
      {
        who: canonicalize(who),
        key: canonicalize([
          ...[...who, active.releaseId, String(active.pointer.fence)],
          ...[pin?.policyEpoch ?? '', may.by, patchId ?? 'live', fault],
        ]),
        job: async () => {
          const chain = await this.#readPatches(context, active.chain);
          const ids = active.chain.map((one) => String(one.patchId));
          const { rows, changes } = await this.#history(context, active);
          const baseRoot = await this.#root(context, active.baseReleaseId);
          const [patch] = record
            ? await this.#readPatches(context, [record])
            : [];
          return {
            live: (await this.#live(context, active)).normalizedDefinitionBytes,
            chain: changes,
            origins: rows.map((row) => ({
              patchId: row.patchId,
              differentBase: row.baseReleaseRoot !== baseRoot,
            })),
            standing: standingMembers(
              chain,
              ids,
              active.upgrade?.answers ?? [],
            ).flatMap((of, index) =>
              of.flatMap((form, member) =>
                form
                  ? [
                      {
                        of: ids[index]!,
                        member,
                        form: form as unknown as Change,
                      },
                    ]
                  : [],
              ),
            ),
            pending: patch ? [patch as unknown as Change] : [],
            fault,
          };
        },
        work: async (sent): Promise<Worked> => {
          const parsed = parseCustomizationPatch(sent);
          if (
            parsed.status !== 'parsed' ||
            parsed.patch.kind !== 'declareLiveChange'
          )
            return { refused: 'This is no change of what is live.' };
          const made = await this.#liveChange(
            context,
            active,
            parsed.patch,
            noCompanyRule,
          );
          return made.status === 'worked'
            ? { patch: made.patch as unknown as Change }
            : { refused: made.message };
        },
        may: may.drafts,
        tries: (change) => turn(() => this.#triedAsDraft(change, actor, pin)),
        told: async () =>
          record
            ? this.#desiredState(context, record.resultingRevisionId)
            : (await this.#live(context, active)).normalizedDefinitionBytes,
      },
      SETUP_WAIT_MS,
    );
    return found.state === 'found' ? { ...found, fault: told.says } : found;
  }

  /** STOP-FIXES-1: false: every fix is asked, and nobody looks for one unasked. */
  get smallFixes(): boolean {
    return this.options.smallFixes ?? SMALL_FIXES_GO_IN;
  }

  /**
   * STOP-FIXES-1: the fix for this fault of a saved change that may go into it without
   * being asked; null: there is none, or it is not found soon, and then it is asked
   * as ever. It saves nothing. Whoever saved the change drafts it, by `draft`.
   */
  async smallFix(
    patchId: string,
    fault: string,
    actor?: TrustedRequestContext,
    waitMs = 0,
    pin?: Parameters<SetupFindings>[2],
    may?: Parameters<PostgresCustomizationService['setupCures']>[4],
    turn: <T>(task: () => Promise<T>) => Promise<T | null> = (task) => task(),
  ): Promise<FoundCure | null> {
    if (!this.smallFixes) return null;
    const until = performance.now() + waitMs;
    let said: ToldCures | null;
    do said = await this.setupCures(patchId, fault, actor, pin, may, turn);
    while (said?.state === 'looking' && performance.now() < until);
    // Only what would be offered first: a gentler one that is asked goes before.
    const [cure] = said?.state === 'found' ? said.cures : [];
    if (cure?.goes !== 'with') return null;
    const context = await this.#context(actor);
    const active = await this.#active(context);
    const record = await this.#patch(context, patchId as MintedUuid);
    if (record.parentRevisionId !== active.revisionId) return null;
    const [sent] = await this.#readPatches(context, [record]);
    const tried = await turn(() => this.#triedAsDraft(cure.change, actor, pin));
    if (!sent || !tried || 'refused' in tried) return null;
    const goes = goesInAlone({
      live: (await this.#live(context, active)).normalizedDefinitionBytes,
      sent: asSentAgain(sent as unknown as Change),
      without: await this.#desiredState(context, record.resultingRevisionId),
      with: tried.design,
      cure,
    });
    return goes && !(await this.#wasLiveBefore(context, goes.asNew))
      ? cure
      : null;
  }

  /** Whether one of these record types stood in a design that was live: it was taken
   * back, and its records are there yet. */
  async #wasLiveBefore(
    context: TrustedRequestContext,
    entityIds: readonly string[],
  ): Promise<boolean> {
    if (!entityIds.length) return false;
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ was: boolean }>(
            `SELECT EXISTS (
               SELECT FROM platform.release_activation_swap_receipts AS swap
               JOIN platform.tenant_releases AS release
                 ON (release.tenant_id, release.environment_id, release.release_id)
                  = (swap.tenant_id, swap.environment_id, swap.activated_release_id)
               JOIN platform.app_package_revisions AS revision
                 ON (revision.tenant_id, revision.revision_id)
                  = (release.tenant_id, release.app_package_revision_id)
               CROSS JOIN LATERAL jsonb_array_elements(
                 convert_from(revision.desired_state, 'UTF8')::jsonb -> 'entities') AS entity
               WHERE swap.tenant_id = $1 AND swap.environment_id = $2
                 AND entity ->> 'entityId' = ANY($3::text[])) AS was`,
            [context.tenantId, context.environmentId, entityIds],
          )
        ).rows[0]!.was,
    );
  }

  /** What the draft of this change would be, and nothing is saved. */
  async #triedAsDraft(
    change: Change,
    actor?: TrustedRequestContext,
    pin?: StaffPreviewBase,
  ): Promise<Tried> {
    const only: { design?: Uint8Array } = {};
    try {
      const outcome = await this.#draft(
        change,
        'visualBuilder',
        this.#stopping.signal,
        actor,
        pin,
        only,
      );
      return only.design
        ? { design: only.design }
        : curesRefused('code' in outcome ? outcome.code : outcome.status);
    } catch (error) {
      if (error instanceof CustomizationServiceRefusal)
        return curesRefused(error.code);
      throw error;
    }
  }

  /**
   * BANK-RULES-1: the rules for rows that a recorded change makes or changes,
   * beside all of its design, for whoever is asked to agree to it to try on their
   * own rows. Null: there is no such change on the live design, or it has none.
   * `live`: those of the live design that may go by themselves, to be looked at again,
   * such as for a company that came later.
   */
  async draftedRules(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<DraftedRules | null> {
    if (patchId !== 'live' && !/^[0-9a-f-]{36}$/u.test(patchId)) return null;
    const context = await this.#context(actor);
    const active = await this.#active(context);
    const beside = (
      design: unknown,
      all: readonly RowRule[],
      changed: readonly RowRule[],
    ): DraftedRules | null =>
      changed.length
        ? {
            changed,
            all,
            sources: enginesInUse(design)?.sources ?? [],
            labels: rowRuleLabels(design, changed),
          }
        : null;
    if (patchId === 'live') {
      const design: unknown = parseNormalizedApplicationPackageJson(
        (await this.#live(context, active)).normalizedDefinitionBytes,
      );
      const all = rowRulesIn(design);
      return beside(
        design,
        all,
        all.filter((one) => one.alone),
      );
    }
    const record = (await this.#patches(context)).find(
      (one) => one.patchId === patchId,
    );
    if (record?.parentRevisionId !== active.revisionId) return null;
    const { parent, candidate } = await this.#reproduce(
      context,
      active,
      record,
    );
    const [was, now] = [parent, candidate].map((one) =>
      parseNormalizedApplicationPackageJson(one.normalizedDefinitionBytes),
    ) as [unknown, unknown];
    const before = new Set(
      rowRulesIn(was).map((one) => canonicalize(one as never)),
    );
    const all = rowRulesIn(now);
    const changed = all.filter(
      (one) => !before.has(canonicalize(one as never)),
    );
    return beside(now, all, changed);
  }

  /**
   * RING-1: what a program could state about itself, out of its type, the boxes
   * it fills and what it gives to its own examples and to drawn inputs. It is
   * shown in the form for a person to read and to save; nothing is recorded.
   */
  async proposeCodeRing(
    input: unknown,
    actor?: TrustedRequestContext,
  ): Promise<ReturnType<typeof statedProposal>> {
    const parsed = LogicBlockDefinitionSchema.safeParse(input);
    if (!parsed.success)
      return parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join(' ')}: ${issue.message}`)
        .join(' ');
    const { definition } = await this.#targetsAndDefinition(actor);
    const check = await this.checkLogicBlock(
      questionedBlock(parsed.data),
      actor,
    );
    if (check.status === 'refused') return check.message;
    return statedProposal(
      parsed.data,
      (definition.fields ?? []) as unknown as Parameters<
        typeof statedProposal
      >[1],
      check.examples.flatMap(({ actual }) =>
        'values' in actual ? [actual.values] : [],
      ),
    );
  }

  /**
   * RING-1: one press drafts the workflow as it is, with what it did in its own
   * examples as its statement: the code stays the same to the byte, and a person
   * reads the change and approves it like any other.
   */
  async proposeWorkflowStates(
    workflowId: string,
    actor?: TrustedRequestContext,
  ): Promise<DraftOutcome> {
    const context = await this.#context(actor);
    const { definition } = await this.#targetsAndDefinition(actor);
    const workflow = (
      (definition.workflows ?? []) as readonly WorkflowDefinition[]
    ).find((one) => one.workflowId === workflowId);
    if (!workflow)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_TARGET_NOT_FOUND',
        message: `There is no workflow ${workflowId}.`,
      };
    const { fixtures } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) => readWorkflowBundle(client, context, workflow.bodyDigest),
    );
    const states = proposedStates(
      fixtures.map(({ effects }) => effects.map(({ call }) => call)),
    );
    return this.draft(
      {
        kind: 'saveWorkflow',
        workflow: { ...workflow, grants: { ...workflow.grants, states } },
      },
      'visualBuilder',
      undefined,
      actor,
    );
  }

  /**
   * SANDBOXED-LOGIC-2: one calculation check in flight per person and
   * environment (each forks a 512 MB, 60 s child); a second press while one
   * runs is refused, not queued.
   */
  async #checkLogicBlockOnce(
    context: TrustedRequestContext,
    block: LogicBlockDefinition,
  ): Promise<LogicBlockCheck> {
    const key = `${context.tenantId}/${context.environmentId}/${context.principalId}`;
    if (this.#logicChecks.has(key))
      throw new SandboxFailure('SANDBOX_REFUSED_ENVIRONMENT', LOGIC_CHECK_BUSY);
    this.#logicChecks.add(key);
    try {
      return await verifyLogicBlockInSandbox(block, {
        ...this.options.sandbox,
        company: context.tenantId,
      });
    } finally {
      this.#logicChecks.delete(key);
    }
  }

  /**
   * CUSTOMIZE-OPEN-1: what every draft does first (`#draft`): prove the live
   * release. WRITTEN-AT-APPLY-1: its changes are no longer made again, so
   * nothing is left to compile ahead of a save. It writes nothing.
   */
  async readyToDraft(
    actor: TrustedRequestContext,
    releaseId: string,
  ): Promise<void> {
    if (!isStaffRequest(actor)) return;
    const context = await this.#context(actor);
    const active = await this.#active(context);
    if (active.releaseId !== releaseId) return;
    // UPGRADE-REPAIR-1: a waiting or refused platform upgrade stops nobody.
    await this.#assertMayDraft(context, active);
    await this.#live(context, active);
  }

  /** The host supplies the generation from the reviewed, signed-in view.
   * This is a staleness check, never an authorization credential. */
  async draftStaffPreview(
    input: unknown,
    actor: TrustedRequestContext,
    preview: StaffPreviewBase | undefined,
    signal?: AbortSignal,
  ): Promise<DraftOutcome> {
    if (!isStaffRequest(actor) || !preview)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_DRAFT_STALE',
        message: 'Reopen the Builder and preview this change again.',
      };
    const { pointerId, releaseId, fence, policyEpoch, assistantHelped } =
      preview;
    try {
      return await this.#draft(input, 'visualBuilder', signal, actor, {
        pointerId,
        releaseId,
        fence,
        ...(policyEpoch !== undefined && { policyEpoch }),
        ...(assistantHelped && { assistantHelped }),
      });
    } catch (error) {
      if (
        error instanceof CustomizationServiceRefusal &&
        (error.code === 'CUSTOMIZE_DRAFT_STALE' ||
          error.code === 'CUSTOMIZE_ROLE_NOT_DELEGABLE')
      )
        return { status: 'refused', code: error.code, message: error.message };
      throw error;
    }
  }

  /**
   * What is asked of a change while it is saved, on the design it leads to, and
   * never of one that is recorded: of a draft, and of what somebody puts in the
   * place of a change that a newer version of ours does not take.
   */
  async #savedChangeProblem(
    context: TrustedRequestContext,
    live: ParsedRelease,
    candidate: ParsedRelease,
    normalized: ReturnType<typeof parseNormalizedApplicationPackageJson>,
    provisional: CustomizationPatch,
  ): Promise<Exclude<DraftOutcome, { status: 'drafted' }> | null> {
    // SANDBOXED-LOGIC-2 (review S2, S5; owner ruling 2): a calculation use
    // that cannot meet its fields, or targets a field the platform writes,
    // is refused while it is drafted, with the field's label.
    const useIssues = logicBlockUseIssues(
      normalized,
      projectionBinding(
        candidate.compiled,
        PROJECTION_FAMILY_IDS.operationCatalog,
      ).payload,
    );
    if (useIssues.length)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
        message: useIssues.join(' '),
      };
    // IMPORT-BOOKS-1: applying never judges a page of rows by its step, so that
    // no later entry of the catalogue stops a company; a new one is judged here.
    const pageOfRows = fileImportDraftProblem(
      normalized as unknown as Record<string, unknown>,
      provisional.kind === 'changeSet' ? provisional.patches : [provisional],
    );
    if (pageOfRows !== null)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_FILE_IMPORT_INVALID',
        message: pageOfRows,
      };
    // COPY-RECORD-1: likewise a fill that leaves out what its lines need.
    const fillLeavesOut = lineFillDraftProblem(
      normalized as unknown as Record<string, unknown>,
      provisional.kind === 'changeSet' ? provisional.patches : [provisional],
    );
    if (fillLeavesOut !== null)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LINE_FILL_INVALID',
        message: fillLeavesOut,
      };
    // PARTS-1: a new box of a part that the company put away.
    const ofAwayPart = newBoxOfAwayPart(
      parseNormalizedApplicationPackageJson(
        live.normalizedDefinitionBytes,
      ) as unknown as Record<string, unknown>,
      normalized as unknown as Record<string, unknown>,
    );
    if (ofAwayPart !== null)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_ENGINE_PART_INVALID',
        message: ofAwayPart,
      };
    // COPY-LEFT-1: a value that is worked out when a record is saved cannot be
    // put on records that are there; said now, not when somebody approves it.
    const onRecords = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) => recordsUnderChangedRules(client, live, candidate),
    );
    if (onRecords.length)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
        message: onRecordsSentence(
          onRecords.map(
            (id) =>
              normalized.entities.find((one) => one.entityId === id)?.label ??
              parseNormalizedApplicationPackageJson(
                live.normalizedDefinitionBytes,
              ).entities.find((one) => one.entityId === id)?.label ??
              id,
          ),
        ),
      };
    const queryIssues = companyQueryIssues(
      normalized,
      parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
    );
    if (queryIssues.length)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
        message: queryIssues.join(' '),
      };
    // BATCH-250A fix (review F1, ruling): a role written by this change, and
    // only by this change, must also view what it may change. Roles recorded
    // earlier replay as they were (apply/staff-role.ts).
    const unreadRole = draftedRoleMissingRead(
      provisional,
      normalized as unknown as Record<string, unknown>,
    );
    if (unreadRole !== null)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_TARGET_NOT_FOUND',
        message: unreadRole.message,
      };
    // READ-RIGHT-1 (review round 2): a named approver who may not read what
    // they approve is refused here, of the change being saved. Recorded
    // changes compile as they did (`moveApprovalProblem`), or the company
    // could never save another one.
    const unableApprover = newNamedApproverProblem(
      parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
      normalized,
    );
    if (unableApprover)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_TARGET_NOT_FOUND',
        message: unableApprover.rule,
      };
    // PRICE-DAYS-1: a new rate plan counts a share of a price as the owner
    // decided; one recorded earlier compiles and bills as it did.
    const share = newShareProblem(
      parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
      normalized,
    );
    if (share !== null)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_BILLING_BINDING_INVALID',
        message: share,
      };
    // OUTSIDE-1: asked of the change being saved, for no design knows alone
    // what its fields held in the releases before it.
    if (declaresOutsideViews(normalized)) {
      const costs = await this.#formerCosts(context);
      const once = newFormerCostProblem(
        parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
        normalized,
        costs,
      );
      if (once)
        return {
          status: 'refused',
          code: 'CUSTOMIZE_OUTSIDE_VIEW_INVALID',
          message: once.rule,
          ...memberWhere(
            provisional,
            ({ kind }) => kind === 'declareOutsideView',
          ),
        };
    }
    // TICK-ACT-1, BUTTON-ACTS-1: applying a stored button never fails for what it
    // does, so that later changes and upgrades go on; a new one is refused here,
    // on the design it leads to.
    const buttonProblem = (change: CustomizationPatch) =>
      newTickedButtonProblem(
        normalized,
        (change.kind === 'changeSet' ? change.patches : [change]).flatMap(
          (one) => (one.kind === 'addPopupActionRevision' ? [one] : []),
        ),
      ) ?? engineButtonsProblem(change, normalized);
    const buttonRefused = buttonProblem(provisional);
    if (buttonRefused)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_POPUP_CONFLICT',
        message: buttonRefused,
        ...memberWhere(
          provisional,
          (m) => buttonProblem(m as CustomizationPatch) !== null,
        ),
      };
    return null;
  }

  async #draft(
    input: unknown,
    channel: AuthoringChannel,
    signal?: AbortSignal,
    actor?: TrustedRequestContext,
    preview?: StaffPreviewBase,
    /** CURE-1: only tried. The design it would make is put in here, nothing is
     * saved, and the answer is a refusal. */
    only?: { design?: Uint8Array },
  ): Promise<DraftOutcome> {
    let parsed = parseCustomizationPatch(input);
    if (parsed.status === 'invalid') {
      return Object.freeze({
        issues: parsed.issues,
        ...memberNamed(parsed),
        message: 'the change is not well formed',
        status: 'invalid' as const,
      });
    }
    if (parsed.status === 'unsupported') {
      return Object.freeze({
        message: parsed.message,
        missingCapability: parsed.missingCapability,
        ...memberNamed(parsed),
        status: 'unsupported' as const,
      });
    }
    // COMPANY-RULES-1: until slice 3 only code of the platform team runs as a
    // rule, so neither the assistant nor a signed-in person drafts one, or
    // takes one off (slice 4). Their review lists stay closed as well.
    if (
      touchesCompanyRule(parsed.patch) &&
      (channel === 'conversationalAi' || (actor && isStaffRequest(actor)))
    )
      return Object.freeze({
        status: 'unsupported' as const,
        missingCapability: 'company rules here',
        message:
          'A company rule cannot be written or taken off here yet. Ask whoever runs your application.',
      });
    // APPROVAL-FORM-2 (S2): the default of an approval is never stored.
    parsed = { ...parsed, patch: recordedApprovals(parsed.patch) };
    // NUMBER-OWN-1: a count is made below, never taken from a change.
    // SMART-LIST-1, BUTTON-ACTS-1: nor what it takes over of an engine, nor the
    // buttons an engine brings.
    // RULE-ACCOUNT-1: that a rule drafted now books is said in the change.
    parsed = {
      ...parsed,
      patch: withRulesSwitchedOn(parsed.patch),
    };
    parsed = {
      ...parsed,
      patch: withoutEngineButtons(
        withoutWritten(withNotCounted(parsed.patch, new Map())),
      ),
    };
    const context = await this.#context(actor);
    const active = await this.#active(context);
    if (preview && !matchesStaffPreview(active, preview))
      return {
        status: 'refused',
        code: 'CUSTOMIZE_DRAFT_STALE',
        message: 'The application changed. Preview this change again.',
      };
    // CHANGE-1: read off the live design once, here, and copied ever after.
    if (parsed.patch.kind === 'declareLiveChange') {
      const made = await this.#liveChange(
        context,
        active,
        parsed.patch,
        channel === 'conversationalAi' ||
          Boolean(actor && isStaffRequest(actor)),
      );
      if (made.status !== 'worked') return made;
      parsed = { ...parsed, patch: made.patch };
    }
    // CREDIT-LIMIT-2: how many customers stand at 0, for whoever approves.
    parsed = {
      ...parsed,
      patch: await this.#countedAtZero(context, active, parsed.patch),
    };
    // SHARED-RECORD-TYPE-1: the owner's "use an existing record type"
    // choice is resolved against the active chain into ordinary members
    // before anything else sees the change; the draft records only those,
    // with the resolution's report (owner ruling 3). A report is made here
    // and nowhere else: one sent with a change is refused. (BATCH-248A: here,
    // never in #admitChange, which the worker runs again on a stored change
    // that legitimately carries its report.)
    let reuse: readonly ReuseReport[] | undefined;
    if (parsed.patch.kind === 'changeSet' && parsed.patch.reuseReport)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_REUSE_CHOICE_NEEDED',
        message:
          'A sharing report is made by the sharing check, never sent with a change: send the reuse choice instead.',
      });
    if (parsed.patch.kind === 'changeSet' && parsed.patch.reuse) {
      const resolved = resolveRecordTypeReuse({
        namespace: parseNormalizedApplicationPackageJson(
          this.#tip.normalizedDefinitionBytes,
        ).package.namespace,
        chain: (await this.#history(context, active)).changes,
        change: parsed.patch,
        // BATCH-247A (review F2): the report says who chose.
        chosenBy: channel === 'conversationalAi' ? 'assistant' : 'person',
      });
      if (resolved.status === 'refused')
        return Object.freeze({
          status: 'refused' as const,
          code: resolved.code,
          message: resolved.message,
          issues: resolved.questions.map(
            (q) =>
              `${q.incoming} / ${q.part} ${q.name}: ${q.reasons.join('; ')}`,
          ),
        });
      const again = parseCustomizationPatch(resolved.change);
      if (again.status !== 'parsed')
        return Object.freeze({
          status: 'invalid' as const,
          issues: again.status === 'invalid' ? again.issues : [again.message],
          message: 'the resolved change is not well formed',
        });
      parsed = again;
      reuse = resolved.report;
    }
    // FIELD-ID-CHOICE-1: admitted and compiled as sent; when an added
    // field's or record type's label identity is taken by storage of another
    // shape no live item holds, once more with the key chosen here (stored in
    // the change, never chosen again).
    const prepare = async (input: CustomizationPatch) => {
      const admitted = await this.#admitChange(context, active, input);
      if (admitted.status !== 'admitted') return admitted;
      const live = await this.#live(context, active);
      const design = parseNormalizedApplicationPackageJson(
        live.normalizedDefinitionBytes,
      );
      // UPGRADE-REPAIR-1: the change is made on the version that is live,
      // whatever our newer one waits for.
      await this.#assertMayDraft(context, active);
      // CODE-SCREEN-1: whether a drawing goes with its list is asked here and
      // never again; the columns of a list nobody arranged go into the change.
      const drawing = draftedDrawing(
        canonicalAuthoredProjection(design) as unknown as Record<
          string,
          unknown
        >,
        admitted.change,
      );
      if (drawing.status !== 'drafted') return drawing;
      // BUTTON-ACTS-2: the buttons the change brings go in before the one
      // compile, read off the design it makes; the compiled design is asked
      // the same below, and only another answer is compiled again.
      const authored = canonicalAuthoredProjection(design);
      const made = bringsEngineButtons(drawing.change)
        ? applyCustomizationPatches(
            authored as unknown as Record<string, unknown>,
            [recordedChange(drawing.change, design)],
            undefined,
            true,
          )
        : null;
      // PARTS-1: why boxes cannot go is known here, with no compile.
      if (
        made?.status === 'refused' &&
        made.code === 'CUSTOMIZE_ENGINE_PART_INVALID'
      )
        return made;
      const alone =
        made?.status === 'applied' &&
        comesBackAlone(
          authored as unknown as Record<string, unknown>,
          made.authored as Record<string, unknown>,
        );
      if (alone)
        return {
          status: 'refused' as const,
          code: 'CUSTOMIZE_ENGINE_PART_INVALID',
          message: alone,
        };
      const counted = await this.#partsCounted(
        context,
        active,
        design,
        made?.status === 'applied'
          ? withEngineButtons(drawing.change, authored, made.authored)
          : drawing.change,
      );
      if ('refused' in counted)
        return {
          status: 'refused' as const,
          code: 'CUSTOMIZE_ENGINE_PART_INVALID',
          message: counted.refused,
        };
      const { change } = counted;
      const provisional = recordedChange(change, design);
      // PUBLISH-SET-1: a set too large to record is refused before compiling.
      const tooLarge = oversizedChange(provisional);
      if (tooLarge) return tooLarge;
      const compiled = await this.#compileNext(
        context,
        active,
        live,
        provisional,
        { changeSetPreview: true },
      );
      if (compiled.status !== 'compiled') return compiled;
      const step = compiled.steps.at(-1)!;
      const candidate = parseSerializedRelease(step.release);
      return {
        status: 'prepared' as const,
        workflowReview: admitted.workflowReview,
        change,
        provisional,
        step,
        candidate,
        normalized: parseNormalizedApplicationPackageJson(
          candidate.normalizedDefinitionBytes,
        ),
        live,
      };
    };
    // Review F2: a change compiled once is not compiled again (the record
    // type compiled under a number to compare is the one then stored).
    let last: {
      readonly bytes: string;
      readonly outcome: Awaited<ReturnType<typeof prepare>>;
    } | null = null;
    const prepareOnce = async (input: CustomizationPatch) => {
      const bytes = JSON.stringify(input);
      if (last?.bytes !== bytes)
        last = { bytes, outcome: await prepare(input) };
      return last.outcome;
    };
    let prepared = await prepareOnce(parsed.patch);
    if (prepared.status !== 'prepared') return prepared;
    const keys = await chooseLabelKeysFromCatalog(
      this.connection.runtimePool,
      parsed.patch,
      prepared.normalized,
      prepared.candidate,
      prepared.live,
      async (keyed) => {
        const under = await prepareOnce(keyed);
        return under.status === 'prepared'
          ? under.candidate
          : { refusal: under };
      },
      (entityIds) => this.#earlierNames(context, entityIds),
    );
    if (keys.status === 'notCompiled') return keys.refusal;
    // Review F4: the one plain sentence, before any member's own.
    if (keys.status === 'twoSteps')
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LABEL_KEY_TWO_STEPS',
        message: labelKeyTwoStepsSentence(keys.label),
      };
    if (keys.status === 'linesTwoSteps')
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LABEL_KEY_TWO_STEPS',
        message: linesTwoStepsSentence(keys.label),
      };
    if (keys.status === 'exhausted')
      return {
        status: 'refused',
        code: 'CUSTOMIZE_DUPLICATE_LABEL',
        message: `"${keys.label}" has been used too many times with other types; choose another name.`,
      };
    if (keys.status === 'keyed') {
      prepared = await prepareOnce(keys.change);
      if (prepared.status !== 'prepared') return prepared;
    }
    // NUMBER-OWN-1: what stands in the field, counted once the change is
    // known to compile and written into it for whoever approves it.
    const inUse = await this.#numbersInUse(
      context,
      prepared.live,
      prepared.candidate,
    );
    if (inUse.problem)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_NUMBERING_INVALID',
        message: inUse.problem,
      };
    // BUTTON-ACTS-1: the buttons an engine brings are written into the change
    // here and copied ever after, so that a later catalogue changes no design.
    const written = withEngineButtons(
      inUse.notCounted.size > 0
        ? withNotCounted(prepared.change, inUse.notCounted)
        : prepared.change,
      parseNormalizedApplicationPackageJson(
        prepared.live.normalizedDefinitionBytes,
      ),
      prepared.normalized,
    );
    if (JSON.stringify(written) !== JSON.stringify(prepared.change)) {
      prepared = await prepareOnce(written);
      if (prepared.status !== 'prepared') return prepared;
    }
    const { workflowReview, change, provisional, step, candidate, normalized } =
      prepared;
    // EXT-FIELDS-1: asked after the label keys are chosen, of the identity
    // that is recorded.
    const { problem: returned, names: returning } = await this.#returned(
      context,
      prepared.live,
      candidate,
    );
    if (returned)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_DUPLICATE_LABEL',
        message: returned,
      };
    // LABOUR-COST-1: compared with the live release after the label keys are
    // chosen, so it reads the change that is recorded.
    const liveDefinition = parseNormalizedApplicationPackageJson(
      prepared.live.normalizedDefinitionBytes,
    );
    const opened = openedByName(liveDefinition, normalized);
    const restored =
      provisional.kind === 'declareLiveChange'
        ? restoredRights(liveDefinition, normalized)
        : null;
    const problem = await this.#savedChangeProblem(
      context,
      prepared.live,
      candidate,
      normalized,
      provisional,
    );
    if (problem) return problem;
    if (provisional.kind === 'declareLiveChange') {
      const reason = await this.#endingProblem(
        context,
        active,
        provisional,
        prepared.live,
        candidate,
        channel === 'conversationalAi' ||
          Boolean(actor && isStaffRequest(actor)),
      );
      if (reason) return reason;
    }
    const patch = pinCompiledPostings(provisional, normalized);
    if (!patch)
      return {
        ...memberWhere(
          provisional,
          (m) =>
            pinCompiledPostings(m as CustomizationPatch, normalized) === null,
        ),
        status: 'refused',
        code: 'CUSTOMIZE_POSTING_CONFLICT',
        message:
          'The posting target is missing or changed. Review the document and its posting together.',
      };
    // STAFF-DRAFTS-1: the ERP has no materializer login; the worker checks
    // report indexes before it prepares the review (REPORT_INDEX_UNAVAILABLE).
    const reports =
      'draftingOnly' in this.connection
        ? []
        : publishedReports(candidate, patch);
    if (reports.length) {
      const transition = projectionBinding(
        candidate.compiled,
        PROJECTION_FAMILY_IDS.storageTransition,
      ).payload as StorageTransitionEnvelope;
      const client = await this.#full().materializerPool.connect();
      try {
        const problem = await previewReportIndexes(
          client,
          reports,
          transition.elements,
        );
        if (problem)
          return {
            status: 'refused',
            code: 'REPORT_INDEX_UNAVAILABLE',
            message: problem,
          };
      } finally {
        client.release();
      }
    }
    // ROLLBACK-DRIFT-2: what comes back is stored with the change, once.
    const payload = new TextEncoder().encode(
      canonicalize(withReturning(patch, returning)),
    );
    const pinnedTooLarge = oversizedChange(patch, payload.length);
    if (pinnedTooLarge) return pinnedTooLarge;
    const payloadDigest = createHash('sha256').update(payload).digest('hex');
    // The same change drafted before it was ever taken back keeps its bytes.
    const plainDigest = createHash('sha256')
      .update(canonicalize(patch))
      .digest('hex');
    // APPROVAL-FORM-2 (S2): a draft stored with the default written out is
    // this same change, so it is found again and no second one is made.
    const older = olderApprovalSpelling(patch);
    const olderDigest =
      older && createHash('sha256').update(canonicalize(older)).digest('hex');
    const base = await this.#retainedBase(context, active);
    const acknowledgement = await this.#acknowledgementOn(context, active);
    const firstParty = parseNormalizedApplicationPackageJson(
      base.normalizedDefinitionBytes,
    );
    const baseRevisionId = (await this.#identity(context, active.baseReleaseId))
      .revisionId;
    if (only) {
      only.design = candidate.normalizedDefinitionBytes;
      return {
        status: 'refused',
        code: 'CUSTOMIZE_ONLY_TRIED',
        message: 'This change was only tried. Nothing was saved.',
      };
    }
    // Recording runs under the release-scope lock (review R4): two identical
    // drafts are serialized, so the second finds the first's patch and
    // returns the release and revision that patch recorded.
    const recorded = await this.#locked(async (_admin, stager, locked) => {
      // A rollback can restore the same revision at a newer fence.
      if (
        locked.revisionId !== active.revisionId ||
        (preview && !matchesStaffPreview(locked, preview))
      ) {
        return Object.freeze({
          code: 'CUSTOMIZE_DRAFT_STALE',
          message:
            'the live application changed while this change was drafted; draft it again',
          status: 'refused' as const,
        });
      }
      const existing = await withTrustedRequestTransaction(
        this.connection.runtimePool,
        context,
        async (client) => {
          await checkStaffAuthor(client, context, preview?.policyEpoch);
          if (restored) {
            const why = await restoredRightsProblem(client, context, restored);
            if (why)
              throw new CustomizationServiceRefusal(
                'CUSTOMIZE_ROLE_NOT_DELEGABLE',
                why,
              );
          }
          // ROLE-PUBLISH-SIGNED-1: the one draft-time delegation check, read
          // in the transaction that reuses or records the patch.
          if (change.kind === 'saveStaffRole') {
            const missing = await undelegablePermission(
              client,
              context,
              change.role.applicationPermissions,
              change.role.sharedNames === true,
            );
            if (missing !== null) throw roleNotDelegable(missing);
            // ROLE-CHOICES-1: nor give by a tick what the author does not hold.
            if (
              change.role.choices &&
              !(
                await client.query<{ held: boolean }>(
                  'SELECT platform.staff_role_choices_held($1,$2,$3,$4::jsonb) AS held',
                  [
                    context.tenantId,
                    context.environmentId,
                    context.principalId,
                    JSON.stringify(change.role),
                  ],
                )
              ).rows[0]?.held
            )
              throw change.role.choices.includes('app')
                ? new CustomizationServiceRefusal(
                    'CUSTOMIZE_ROLE_NOT_DELEGABLE',
                    'Only the owner can make or change a role for an app.',
                  )
                : roleNotDelegable(change.role.choices.join(', '));
          }
          // LABOUR-COST-1 (owner ruling 3): only a person who holds the
          // permissions an unmark opens may author it (the signed terms
          // check the same in 0217); the approver needs none of them.
          if (opened.length) {
            const missing = await undelegablePermission(
              client,
              context,
              opened.map(({ permissionId }) => permissionId),
            );
            if (missing !== null)
              throw unmarkNotHeld(
                opened.find(({ permissionId }) => permissionId === missing)!,
              );
          }
          return client.query<{
            authored_by: string;
            patch_id: MintedUuid;
            resulting_release_id: MintedUuid;
            resulting_revision_id: MintedUuid;
          }>(
            // The table's append-only rules rule out ON CONFLICT, so a
            // re-draft is found first.
            `SELECT authored_by, patch_id, resulting_release_id, resulting_revision_id
               FROM platform.customization_patches
              WHERE tenant_id = $1 AND environment_id = $2
                AND parent_revision_id = $3 AND payload_digest IN ($4, $5, $7)
                -- WRITTEN-AT-APPLY-1: only one that gives this same release.
                AND resulting_release_id IN (
                  SELECT release_id FROM platform.tenant_releases
                   WHERE tenant_id = $1 AND environment_id = $2 AND content_hash = $6)
              ORDER BY payload_digest = $4 DESC`,
            [
              context.tenantId,
              context.environmentId,
              active.revisionId,
              payloadDigest,
              olderDigest ?? payloadDigest,
              candidate.compiled.releaseRoot,
              plainDigest,
            ],
          );
        },
      );
      const reusedRow = existing.rows[0];
      // STAFF-DRAFTS-1 (review P2): the same bytes saved first by someone else
      // are their change; this author cannot send it for review.
      if (
        reusedRow &&
        isStaffRequest(context) &&
        reusedRow.authored_by !== context.principalId
      )
        return Object.freeze({
          code: 'CUSTOMIZE_DRAFTED_BY_ANOTHER',
          message:
            'Someone else already drafted this change. They can send it for review.',
          status: 'refused' as const,
        });
      if (reusedRow) {
        return {
          patchId: reusedRow.patch_id,
          releaseId: reusedRow.resulting_release_id,
          reused: true,
          revisionId: reusedRow.resulting_revision_id,
          status: 'recorded' as const,
        };
      }
      let identity: PersistedReleaseIdentity;
      try {
        signal?.throwIfAborted();
        // Staging and later registration share the release service identity.
        // The patch below separately records the authenticated author's identity.
        identity = await ensurePersistedRelease(
          this.connection.runtimePool,
          stager,
          candidate,
          active.revisionId,
          'tenantAuthored',
        );
      } catch (error) {
        if (error instanceof PersistedReleaseConflict) {
          return Object.freeze({
            code: error.code,
            message: error.message,
            status: 'refused' as const,
          });
        }
        throw error;
      }
      const patchId = await withTrustedRequestTransaction(
        this.connection.runtimePool,
        context,
        async (client) => {
          signal?.throwIfAborted();
          // Staff decision terms aggregate patches by candidate release.
          // A second spelling of the same compiled change must not add an
          // author to a decision after its review has been prepared. Exact
          // replays already returned above, under the same release lock.
          const submitted = await client.query(
            `SELECT 1 FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3
                AND reviewed_diff IS NOT NULL LIMIT 1`,
            [context.tenantId, context.environmentId, identity.releaseId],
          );
          if (submitted.rowCount) return null;
          const proposal = {
            patch_version: CUSTOMIZATION_PATCH_VERSION,
            patch_kind: parsed.patch.kind,
            payload: '\\x' + Buffer.from(payload).toString('hex'),
            payload_digest: payloadDigest,
            channel,
            base_package_id: firstParty.package.packageId,
            base_package_version: firstParty.package.version,
            base_revision_id: baseRevisionId,
            base_release_root: base.compiled.releaseRoot,
            parent_revision_id: active.revisionId,
            resulting_revision_id: identity.revisionId,
            resulting_release_id: identity.releaseId,
            language_version: normalized.languageVersion,
            normalization_profile_version:
              normalized.normalizationProfileVersion,
            display_label: patchDisplayLabel(patch),
            compiler_acknowledgement: acknowledgement,
            // SIGNIN-KEY-1: the form it filled in, or a change it wrote for a
            // signed-in person ("Describe a change"): the reviewer reads so.
            ...((preview?.assistantHelped ||
              (channel === 'conversationalAi' && isStaffRequest(context))) && {
              assistant_helped: true,
            }),
          };
          if (preview?.policyEpoch !== undefined)
            await checkStaffAuthor(client, context, preview.policyEpoch);
          const staffPatch = await recordStaffCustomizationProposal(
            client,
            context,
            proposal,
          );
          if (staffPatch) {
            signal?.throwIfAborted();
            return staffPatch;
          }
          const demoPatch = randomUUID() as MintedUuid;
          await client.query(
            `INSERT INTO platform.customization_patches (
               tenant_id, environment_id, patch_id, patch_version, patch_kind,
               payload, payload_digest, channel, authored_by, base_package_id,
               base_package_version, base_revision_id, base_release_root, parent_revision_id,
               resulting_revision_id, resulting_release_id, language_version,
               normalization_profile_version, display_label, compiler_acknowledgement
             )
             SELECT tenant_id, environment_id, patch_id, patch_version, patch_kind,
                    payload, payload_digest, channel, authored_by, base_package_id,
                    base_package_version, base_revision_id, base_release_root, parent_revision_id,
                    resulting_revision_id, resulting_release_id, language_version,
                    normalization_profile_version, display_label, compiler_acknowledgement
             FROM jsonb_populate_record(NULL::platform.customization_patches, $1::jsonb)`,
            [
              {
                ...proposal,
                tenant_id: context.tenantId,
                environment_id: context.environmentId,
                authored_by: context.principalId,
                patch_id: demoPatch,
              },
            ],
          );
          signal?.throwIfAborted();
          return demoPatch;
        },
      );
      if (patchId === null)
        return Object.freeze({
          status: 'refused' as const,
          code: 'CUSTOMIZE_RELEASE_REVISION_CONFLICT' as const,
          message: 'This release has already been submitted for review.',
        });
      return {
        patchId,
        releaseId: identity.releaseId,
        reused: false,
        revisionId: identity.revisionId,
        status: 'recorded' as const,
      };
    });
    if (recorded.status === 'refused') return recorded;
    const before = await this.#issuedBefore(context, active, patch);
    const numbers = await this.#liveNumbers(
      context,
      patch,
      prepared.live,
      candidate,
    );
    const rendered = reviewedText(step.rendered.text, {
      ...nothingAdded,
      change: {
        now: patch,
        drafted: patch,
        ...(reuse && { reuse }),
      },
      live: liveWords(patch, prepared.live, candidate),
      returning: recorded.reused
        ? await this.#returningOf(context, recorded, prepared.live, candidate)
        : returning,
      workflow: workflowReview ?? null,
    });
    return Object.freeze({
      canonicalDiffDigest: step.diff.canonicalDiffDigest,
      patchId: recorded.patchId,
      releaseId: recorded.releaseId,
      releaseRoot: candidate.compiled.releaseRoot,
      renderedDigest: rendered.renderedDigest,
      renderedDiff: rendered.renderedText,
      ...(before && { issuedBefore: before }),
      ...(numbers.length && { numbers }),
      ...(workflowReview && {
        workflowReviewDigest: workflowReviewDecision(
          recorded.patchId,
          rendered.renderedDigest,
          active.pointer,
        ),
        ...pictureIn(workflowReview),
      }),
      revisionId: recorded.revisionId,
      reused: recorded.reused,
      ...(step.changeSet && { changeSet: step.changeSet }),
      ...(reuse && { reuse }),
      status: 'drafted' as const,
    });
  }

  /**
   * SHARED-RECORD-TYPE-1: what "use the existing record type" would do for
   * each record type an incoming set adds that already exists, before the
   * owner chooses: the parts that map or are added and the questions only
   * the owner can answer. Nothing is recorded.
   */
  async proposeRecordTypeReuse(
    input: unknown,
    actor?: TrustedRequestContext,
  ): Promise<readonly ReuseProposal[]> {
    const parsed = parseCustomizationPatch(input);
    if (parsed.status !== 'parsed') return [];
    const context = await this.#context(actor);
    const active = await this.#active(context);
    return proposeRecordTypeReuse({
      namespace: parseNormalizedApplicationPackageJson(
        this.#tip.normalizedDefinitionBytes,
      ).package.namespace,
      chain: (await this.#history(context, active)).changes,
      change: parsed.patch,
    });
  }

  /**
   * STAFF-DRAFTS-1 (review R2): every draft-time refusal of one change, run
   * on a fresh draft and again by the staff worker on the stored patch, read
   * as its author. A kind is reviewable only while its draft-time checks are
   * all here.
   */
  async #admitChange(
    context: TrustedRequestContext,
    active: ActiveState,
    drafted: CustomizationPatch,
  ): Promise<
    | Exclude<DraftOutcome, { status: 'drafted' }>
    | {
        readonly status: 'admitted';
        readonly workflowReview: ReviewedAdditions['workflow'] | undefined;
        /** The change to record: a calculation carries its sandbox build. */
        readonly change: CustomizationPatch;
      }
  > {
    let change = drafted;
    if (
      (change.kind === 'changeSet' ? change.patches : [change]).some(
        (m) => m.kind === 'declareOpenItemPosting' && m.shape,
      )
    )
      return {
        status: 'invalid',
        message: 'The server binds the posting target.',
        issues: ['shape is a recorded choice.'],
        ...memberWhere(
          change,
          (m) =>
            m.kind === 'declareOpenItemPosting' &&
            (m as { shape?: unknown }).shape !== undefined,
        ),
      };
    // BILLING-BINDINGS 1a (R16): binding IDs are the server's to assign.
    const billingIds = authoredBindingIdsProblem(change);
    if (billingIds)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_BILLING_BINDING_INVALID',
        message: billingIds,
        ...memberWhere(change, (m) => authoredBindingIdsProblem(m) !== null),
      };
    // PARTS-FROM-STOCK slice 1: stock IDs are the server's to assign.
    const stockIds = authoredLineStockIdsProblem(change);
    if (stockIds)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LINE_STOCK_INVALID',
        message: stockIds,
        ...memberWhere(change, (m) => authoredLineStockIdsProblem(m) !== null),
      };
    // BOM-1: a fill's ID is the server's to assign.
    const fillIds = authoredLineFillIdsProblem(change);
    if (fillIds)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LINE_FILL_INVALID',
        message: fillIds,
        ...memberWhere(change, (m) => authoredLineFillIdsProblem(m) !== null),
      };
    // X5-DOCGEN: a button's IDs are the server's to assign.
    const generationIds = authoredGenerationIdsProblem(change);
    if (generationIds)
      return {
        status: 'refused',
        code: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID',
        message: generationIds,
        ...memberWhere(change, (m) => authoredGenerationIdsProblem(m) !== null),
      };
    const bound = (
      change.kind === 'changeSet' ? change.patches : [change]
    ).flatMap((member) =>
      member.kind === 'addPopupActionRevision' &&
      member.target.kind !== 'workflowStart' &&
      !(member.target.kind === 'tickedRows' && member.status === 'retired') &&
      member.target.kind !== 'engineAction' &&
      !isNamedAct(member.target.operationId)
        ? [member.target.operationId]
        : [],
    );
    if (bound.length) {
      const granted = await this.#popupGrants(context, active.releaseId, bound);
      // An action that comes with this very set has no right to hold yet.
      const made =
        change.kind === 'changeSet'
          ? new Set(
              (
                (
                  await this.#liveOffers(
                    context,
                    active.revisionId,
                    active.pointer.fence,
                  )
                ).definition.operations ?? []
              ).map((one) => String(one.operationId)),
            )
          : null;
      if (
        bound.some(
          (operationId) =>
            !granted.has(operationId) && (made?.has(operationId) ?? true),
        )
      )
        return {
          status: 'refused',
          code: 'CUSTOMIZE_POPUP_OPERATION_DENIED',
          message: 'Your role cannot bind this operation.',
        };
    }
    let workflowReview;
    if (change.kind === 'saveWorkflow') {
      try {
        workflowReview = await this.#workflowReview(
          context,
          active.releaseId,
          change.workflow,
        );
      } catch (error) {
        if (error instanceof RemovedWorkflowAction)
          return {
            status: 'unsupported',
            missingCapability: 'durable external-event waits',
            message: error.message,
          };
        return {
          status: 'invalid',
          message: 'The workflow draft did not pass verification.',
          issues: [error instanceof Error ? error.message : String(error)],
        };
      }
    }
    // SANDBOXED-LOGIC-1: a calculation is saved only when its code compiles
    // and every example returns exactly its expected output, twice.
    // SANDBOXED-LOGIC-2: the recorded block carries the executable its body
    // compiled to in the sandbox (never one the author sent), and a check
    // that ran out of time is an invalid draft, not a thrown failure.
    if (change.kind === 'saveLogicBlock') {
      let check: LogicBlockCheck;
      try {
        check = await this.#checkLogicBlockOnce(context, change.block);
      } catch (error) {
        // CODE-ROOM-1: not checked, so not recorded, and no fault of the code.
        if (error instanceof CompanyCodeNoRoom)
          return {
            status: 'invalid',
            message: 'The calculation could not be checked.',
            issues: [error.message],
          };
        if (error instanceof SandboxFailure)
          return {
            status: 'invalid',
            message: 'The calculation did not pass its examples.',
            issues: [error.message],
          };
        throw error;
      }
      const issues = logicBlockCheckIssues(check);
      if (issues.length || check.status !== 'passed')
        return {
          status: 'invalid',
          message: 'The calculation did not pass its examples.',
          issues: issues.length ? issues : ['The calculation did not compile.'],
        };
      change = {
        ...change,
        block: withCompiledLogicBlock(change.block, check),
      };
    }
    if (
      change.kind === 'narrowPermission' ||
      change.kind === 'unNarrowPermission'
    ) {
      const roles = await this.#permissionRoles(context);
      if (!roles.length)
        return Object.freeze({
          code: 'CUSTOMIZE_AUTHOR_REQUIRED',
          message:
            'You need Customize author permission to edit action restrictions.',
          status: 'refused' as const,
        });
      if (
        change.kind === 'narrowPermission' &&
        !roles.some(({ role_key }) => role_key === change.roleKey)
      )
        return Object.freeze({
          status: 'invalid' as const,
          issues: ['roleKey must name an active role in this workspace'],
          message: 'Choose an active role to restrict.',
        });
    }
    return { status: 'admitted', workflowReview, change };
  }

  async #workflowReview(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
    workflow: WorkflowDefinition | WorkflowTakenOff,
  ) {
    if ('takenOff' in workflow) return renderWorkflowTakenOff(workflow);
    const base = await this.#loadRelease(context, releaseId);
    const view = await new PostgresWorkflowGateway(
      this.connection.runtimePool,
      this.options.writeInvariants,
    ).loadView(context);
    if (
      view.release.releaseId !== releaseId ||
      view.release.contentHash !== base.compiled.releaseRoot
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_DRAFT_STALE',
        'The release changed. Review this workflow again.',
      );
    const definition = parseNormalizedApplicationPackageJson(
      base.normalizedDefinitionBytes,
    );
    // The release pins only what is read already; this one's may be new.
    const catalogue = engineCatalogue(definition);
    // Asked with force here alone: later it rests, and stops no other change.
    // What a role is kept from first: nothing rests yet, so nothing goes on.
    const problem =
      workflowBesideRoleProblem(
        { ...definition, workflows: [workflow] },
        { workflowIds: [workflow.workflowId], roles: [] },
        new Set(),
      )?.rule ?? workflowRestsBecause(definition, workflow, catalogue);
    if (problem) throw new Error(problem);
    const bundle = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) => readWorkflowBundle(client, context, workflow.bodyDigest),
    );
    const verified = await verifyWorkflowBundle(
      view,
      workflow.grants,
      bundle,
      undefined,
      workflow.trigger,
      catalogueReads(catalogue),
    );
    if (verified.executable !== bundle.executable)
      throw new Error('Workflow executable does not match the pinned bundle');
    const linked = linksWithoutRecord(
      workflow,
      bundle.fixtures,
      parsePinnedOperationCatalog(view.projections.operation.payload),
    );
    if (linked) throw new Error(linked);
    const labels = workflowLabels(
      definition,
      [workflow],
      parsePinnedOperationCatalog(view.projections.operation.payload),
    );
    const unattended = compileWorkflowUnattendedOperations(
      {
        release: { contentHash: base.compiled.releaseRoot },
        artifacts: base.compiled.bundle.artifacts,
      },
      workflow.grants,
    );
    const review = renderWorkflowReview(
      workflow,
      bundle.body,
      verified,
      labels,
      new Set(Object.keys(unattended)),
      await this.#actsOfNobody(context, view, workflow.grants.proposes ?? []),
      new Set(
        (workflow.grants.papers ?? []).flatMap(({ recordTypeId }) =>
          standsOnPageOf(
            definition,
            recordTypeId,
            MAIL_SOURCES.papers,
            PAPER.doubts,
          )
            ? [recordTypeId]
            : [],
        ),
      ),
    );
    return {
      ...review,
      ...drawnOf(
        workflowTrace(verified),
        labels,
        workflowStartWords(workflow.trigger, definition),
      ),
    };
  }

  /** CODE-FLOW-1: of these acts, the ones no person holds the right to. */
  async #actsOfNobody(
    context: TrustedRequestContext,
    view: RequestRuntimeView,
    acts: readonly string[],
  ): Promise<readonly string[]> {
    if (!acts.length) return [];
    const needs = new Map(
      parsePinnedOperationCatalog(view.projections.operation.payload).map(
        ({ operationId, permissionId }) => [operationId, permissionId],
      ),
    );
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ right: string }>(
          'SELECT * FROM platform.workflow_held_by_nobody($1) AS "right"',
          [acts.map((act) => needs.get(act))],
        ),
    );
    const nobody = new Set(rows.map((row) => row.right));
    return acts.filter((act) => nobody.has(needs.get(act) ?? ''));
  }

  /**
   * A drafted change set shown again (after a reload, from the status list,
   * to a second approver): every effect and member section, the stored
   * sharing report if it has one (SHARED-RECORD-TYPE-1, owner rulings 1 and
   * 3), and the same reviewed text the approval is bound to.
   */
  async reviewChange(patchId: string, actor?: TrustedRequestContext) {
    const context = await this.#context(actor);
    const active = await this.#active(context);
    const record = await this.#patch(context, patchId);
    if (record.parentRevisionId !== active.revisionId)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_DRAFT_STALE',
        'This draft is out of date.',
      );
    const [patch] = await this.#readPatches(context, [record]);
    // BATCH-247A: the member sections too (PUBLISH-SET-1), so this route
    // shows what the draft page showed; the bound text is unchanged.
    const { parent, candidate, changeSet } = await this.#reproduce(
      context,
      active,
      record,
      patch?.kind === 'changeSet',
    );
    const reuse = patch?.kind === 'changeSet' ? patch.reuseReport : undefined;
    // Whoever drafted it reads it here; the assistant's part is for the others.
    const binding = reviewedBinding(
      releaseDiffBinding(parent, candidate),
      await this.#changeAdditions(context, active, record, patch, {
        parent,
        candidate,
      }),
    );
    if (patch) await this.#requirePartReads(context, active, patch);
    const before = patch && (await this.#issuedBefore(context, active, patch));
    const numbers = await this.#liveNumbers(context, patch, parent, candidate);
    return {
      status: 'drafted' as const,
      patchId,
      renderedDiff: binding.renderedText,
      // Beside the text the approval is bound to, never in it.
      ...(before && { issuedBefore: before }),
      ...(numbers.length && { numbers }),
      ...(changeSet && { changeSet }),
      ...(reuse && { reuse }),
    };
  }

  async reviewWorkflow(patchId: string, actor?: TrustedRequestContext) {
    const context = await this.#context(actor);
    const active = await this.#active(context);
    const record = await this.#patch(context, patchId);
    if (record.parentRevisionId !== active.revisionId)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_DRAFT_STALE',
        'The workflow draft is out of date.',
      );
    const [patch] = await this.#readPatches(context, [record]);
    if (patch?.kind !== 'saveWorkflow')
      throw new Error('This change is not a workflow draft');
    const { parent, candidate } = await this.#reproduce(
      context,
      active,
      record,
    );
    const review = await this.#workflowReview(
      context,
      active.releaseId,
      patch.workflow,
    );
    const binding = reviewedText(
      releaseDiffBinding(parent, candidate).renderedText,
      { ...nothingAdded, workflow: review },
    );
    return {
      status: 'drafted' as const,
      patchId,
      renderedDiff: binding.renderedText,
      workflowReviewDigest: workflowReviewDecision(
        patchId,
        binding.renderedDigest,
        active.pointer,
      ),
      ...pictureIn(review),
    };
  }

  async #prepareStorage(
    context: TrustedRequestContext,
    identity: PersistedReleaseIdentity,
    preparationId = randomUUID() as MintedUuid,
    generationId: string = randomUUID(),
  ) {
    const prepared = await this.#materializer().prepare({
      context,
      // Inside the approval's own default window (24 hours).
      expiresAt: new Date(Date.now() + STORAGE_KEPT_MILLISECONDS).toISOString(),
      generationId,
      initiatedBy: context.principalId,
      preparationId,
      targetReleaseId: identity.releaseId,
    });
    return { prepared, preparationId };
  }

  /** ROLE-CHOICES-1: who holds an older version of a role that has more now. */
  async staffRoleWaiting(
    actor: TrustedRequestContext,
  ): Promise<readonly StaffRoleWaiting[]> {
    if (!isStaffRequest(actor)) return [];
    const rows = await withTrustedRequestRead(
      this.connection.runtimePool,
      actor,
      (client) =>
        callStaffReviewFunction<{ role: string; person: string }>(
          client,
          actor,
          'staff_role_waiting',
          [],
        ),
    ).catch((error: unknown) => {
      throw staffReviewSqlRefusal(error);
    });
    const waiting = new Map<string, Set<string>>();
    for (const { role, person } of rows ?? [])
      waiting.set(role, (waiting.get(role) ?? new Set()).add(person));
    // The database names 200 at most, sorted by role; say that there are more.
    const last = [...waiting.values()].at(-1);
    if (last && rows!.length >= 200) last.add('and more people');
    return [...waiting].map(([roleLabel, people]) => ({
      roleLabel,
      people: [...people],
    }));
  }

  /**
   * Submit an author's saved field to the existing staff decision inbox.
   * The service verifies and stages storage. Only a separate decision can
   * create an approval. Neither the candidate nor the diff comes from the host.
   */
  /**
   * ROLE-PUBLISH-SIGNED-1 (narrowing ruling): what the people who hold a
   * version of a role now would lose if `permissionIds` became its selection,
   * for the role composer's preview: how many people, and per permission how
   * many lose it. Counts only. The narrowing itself happens when the change
   * goes live (migration 0195), with an audit row per holder.
   */
  async staffRoleHolderLosses(
    actor: TrustedRequestContext,
    roleKey: string,
    permissionIds: readonly string[],
  ): Promise<{
    readonly people: number;
    readonly lost: readonly { permissionId: string; people: number }[];
  } | null> {
    // Review fix S1: no count is not a counted zero.
    if (!isStaffRequest(actor)) return null;
    // STAFF-DRAFTS-1 (review P1): counted by a session-bound function for an
    // environment-wide Customize author, not by an installer read.
    const rows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      (client) =>
        callStaffReviewFunction<{
          permission_id: string | null;
          people: number;
        }>(client, actor, 'staff_role_holder_losses', [
          roleKey,
          [...permissionIds],
        ]),
    ).catch((error: unknown) => {
      throw staffReviewSqlRefusal(error);
    });
    if (!rows) return null;
    return {
      people: rows.find((row) => row.permission_id === null)?.people ?? 0,
      lost: rows
        .filter((row) => row.permission_id !== null)
        .map((row) => ({
          permissionId: row.permission_id!,
          people: row.people,
        })),
    };
  }

  /**
   * STAFF-DRAFTS-1 (design option B, step 2): the author asks for an
   * independent review of their own saved change. The ERP checks a screen's
   * confirmation in process, then a session-bound database function records
   * the request; the staff worker prepares it. Nothing here stages storage or
   * makes anything visible to reviewers.
   */
  async requestStaffReview(
    patchId: string,
    actor: TrustedRequestContext,
    preview: StaffPreviewBase,
    /** BUILDER-SHARED-REVIEW-1: only a signed-in screen's fresh rebuild. */
    confirmed?: StaffPreviewConfirmation,
  ): Promise<{ readonly status: 'requested'; readonly requestId: string }> {
    const unavailable = () =>
      new CustomizationServiceRefusal(
        'CUSTOMIZE_CHANGE_NOT_FOUND',
        'This saved change is unavailable.',
      );
    if (!preview || !isStaffRequest(actor)) throw unavailable();
    if (confirmed) {
      if (!consumeStaffConfirmation(confirmed, actor, preview))
        throw unavailable();
      if (confirmed.patchId !== patchId) throw unavailable();
    }
    await this.#context(actor);
    const record = await this.#patch(actor, patchId).catch(() => {
      throw unavailable();
    });
    // The kinds vertical A admits; a patch saved through another channel (a
    // guided AI draft) is requested only with a screen's fresh confirmation.
    // SIGNIN-KINDS-1: any other kind only once it is opened in the database.
    if (
      !(
        staffReviewAdmits(record, openedKinds(null)) ||
        staffReviewAdmits(record, await this.staffOpenedKinds(actor))
      ) ||
      (record.channel !== 'visualBuilder' && !confirmed)
    )
      throw unavailable();
    if (await this.#storageReviewWithheld(actor, record))
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_STORAGE_REVIEWS_OFF',
        STAFF_STORAGE_REVIEWS_OFF,
      );
    // STOP-1: said to the author now, and not by the worker in some minutes. What
    // it is stands on the change, by the measure of what they may read.
    if (
      (await this.#faultsSent(actor, preview.releaseId as MintedUuid, record))
        .length
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_SETUP_FAULT',
        setupStopWords.notSent,
      );
    if (confirmed) {
      // The confirmed change, recorded and pinned exactly as a draft would
      // against the saved parent and candidate, must be the stored bytes. An
      // honest ERP's check (review R2: a compromised ERP is a stated residual).
      const parsed = parseCustomizationPatch(confirmed.change);
      if (parsed.status !== 'parsed') throw unavailable();
      const parent = await this.#loadRelease(
        actor,
        preview.releaseId as MintedUuid,
      );
      const candidate = await this.#loadRelease(
        actor,
        record.resultingReleaseId,
      );
      const [from, to] = [parent, candidate].map((release) =>
        parseNormalizedApplicationPackageJson(
          release.normalizedDefinitionBytes,
        ),
      ) as [
        ReturnType<typeof parseNormalizedApplicationPackageJson>,
        ReturnType<typeof parseNormalizedApplicationPackageJson>,
      ];
      const recorded = pinCompiledPostings(
        recordedChange(withoutWritten(parsed.patch), from),
        to,
      );
      const pinned = recorded && withEngineButtons(recorded, from, to);
      const [stored] = await this.#readPatches(actor, [record]);
      if (
        !pinned ||
        !storedAs(pinned, stored) ||
        createHash('sha256')
          .update(canonicalize(stored as never))
          .digest('hex') !== record.payloadDigest
      )
        throw unavailable();
    }
    const rows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      async (client) => {
        await checkStaffAuthor(client, actor, preview.policyEpoch);
        return callStaffReviewFunction<{
          staff_request_customize_review: string;
        }>(client, actor, 'staff_request_customize_review', [
          patchId,
          preview.pointerId,
          preview.releaseId,
          preview.fence,
        ]);
      },
    ).catch((error: unknown) => {
      if (error instanceof CustomizationServiceRefusal) throw error;
      throw staffReviewSqlRefusal(error);
    });
    const requestId = rows?.[0]?.staff_request_customize_review;
    if (!requestId) throw unavailable();
    return { status: 'requested', requestId };
  }

  /**
   * STAFF-APPROVAL-MERGE-1 (review r2 R4): with storage reviews off, a saved
   * change that adds storage is not offered for review; the screen shows this
   * sentence in place of "Send for review". Null when it may be sent (the
   * press is still checked by `requestStaffReview`).
   */
  async staffReviewWithheld(
    patchId: string,
    actor: TrustedRequestContext,
  ): Promise<string | null> {
    if (
      !(this.options.storageReviewsOff || this.#stop) ||
      !isStaffRequest(actor)
    )
      return null;
    await this.#context(actor);
    const record = await this.#patch(actor, patchId).catch(() => null);
    if (!record) return null;
    if (await this.#storageReviewWithheld(actor, record))
      return STAFF_STORAGE_REVIEWS_OFF;
    if (!this.#stop) return null;
    // STOP-1: not worked out in time or at all: it is offered, and the press asks.
    const { releaseId } = await readPointer(this.connection.runtimePool, actor);
    const faults = releaseId
      ? await this.#faultsSent(actor, releaseId, record, SETUP_WAIT_MS).catch(
          () => [],
        )
      : [];
    return faults.length ? setupStopWords.withheld : null;
  }

  /** SIGNIN-KINDS-1: the kinds opened for this customer beside what the ready
   * forms send, through SQL; the Customize page (SIGNIN-PAGE-1) reads it too,
   * in the page's own read snapshot when one is held. */
  async staffOpenedKinds(actor: TrustedRequestContext): Promise<OpenedKinds> {
    const rows = await withTrustedRequestRead(
      this.connection.runtimePool,
      actor,
      (client) =>
        callStaffReviewFunction<{ staff_review_open_kinds: string[] }>(
          client,
          actor,
          'staff_review_open_kinds',
          [],
        ),
    ).catch((error: unknown) => {
      throw staffReviewSqlRefusal(error);
    });
    return openedKinds(rows?.[0]?.staff_review_open_kinds);
  }

  /** Ruling 4: the one test of "storage reviews are off for this change". */
  async #storageReviewWithheld(
    actor: TrustedRequestContext,
    record: { readonly resultingReleaseId: MintedUuid },
  ): Promise<boolean> {
    return (
      this.options.storageReviewsOff === true &&
      storageElements(
        (await this.#loadRelease(actor, record.resultingReleaseId)).compiled,
      ).length > 0
    );
  }

  /** STAFF-DRAFTS-1 (review R4): the author's own request, read through SQL. */
  async staffReviewRequestStatus(
    patchId: string,
    actor: TrustedRequestContext,
  ): Promise<StaffReviewRequestStatus | null> {
    if (!isStaffRequest(actor)) return null;
    const rows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      (client) =>
        callStaffReviewFunction<StaffStatusRow>(
          client,
          actor,
          'staff_review_request_status',
          [patchId],
        ),
    ).catch(() => null);
    const row = rows?.[0];
    return row ? statusOf(row) : null;
  }

  /**
   * STAFF-APPROVAL-MERGE-1 (orchestrator ruling 4): the author's own most
   * recent review requests (at most five), each read through the
   * session-bound status function, for the drafting screens' status line.
   * Nothing about anyone else's requests is read. Null: the read failed.
   */
  async staffReviewRequestLines(
    actor: TrustedRequestContext,
  ): Promise<readonly StaffReviewRequestLine[] | null> {
    if (!isStaffRequest(actor)) return [];
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      async (client) => {
        const { rows } = await client.query<{
          patch_id: string;
          patch_kind: string;
          channel: string;
          payload: Buffer;
          overtaken: boolean;
        }>(
          `SELECT patch_id, patch_kind, channel, payload,
                  parent_revision_id IS DISTINCT FROM (SELECT r.app_package_revision_id
                    FROM platform.active_release_pointers a JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
                   WHERE (a.tenant_id,a.environment_id)=($1,$2)) AS overtaken
             FROM platform.customization_patches
            WHERE tenant_id=$1 AND environment_id=$2 AND authored_by=$3
              AND channel IN ('visualBuilder','conversationalAi')
            ORDER BY created_at DESC, patch_id LIMIT 12`,
          [actor.tenantId, actor.environmentId, actor.principalId],
        );
        const lines: StaffReviewRequestLine[] = [];
        let opened: OpenedKinds | undefined;
        for (const row of rows) {
          const [found] =
            (await callStaffReviewFunction<StaffStatusRow>(
              client,
              actor,
              'staff_review_request_status',
              [row.patch_id],
            )) ?? [];
          if (!found) continue;
          const status = { ...statusOf(found), overtaken: row.overtaken };
          // OWNER-JOURNEYS-5 (ruling 6): an approved request says when it is
          // live (its activation verified after the switch), so waiting ends
          // on this line too.
          const [went] =
            status.status === 'APPROVED'
              ? (
                  await client.query<{ stands: boolean; went: boolean }>(
                    `SELECT ${changeStandsSql('$1', '$2', '$3')} AS stands,
                            coalesce((SELECT EXISTS (
                                SELECT FROM platform.release_activation_verification_receipts AS receipt
                                 WHERE receipt.activation_attempt_id = approval.activation_attempt_id
                                   AND receipt.status = 'SWAPPED_VERIFIED')
                               FROM platform.release_activation_preparations AS prep
                               JOIN platform.release_approvals AS approval USING (tenant_id, environment_id, preparation_id)
                              WHERE prep.tenant_id = $1 AND prep.environment_id = $2
                                AND prep.staff_review_patch_id = $3
                              ORDER BY approval.decided_at DESC LIMIT 1), false) AS went`,
                    [actor.tenantId, actor.environmentId, row.patch_id],
                  )
                ).rows
              : [];
          const live = went?.stands === true;
          // ROAD-SIGNED-1: it was live, and one step back took it away.
          const takenBack = went?.went === true && !live;
          // BATCH-250C (round 2, D2): an approved request the worker closed
          // or gave up never goes live, so its line stops saying it will.
          const notLive =
            status.status === 'APPROVED' && !live && !takenBack
              ? (
                  await client.query<{ reason: string }>(
                    `SELECT given.reason
                       FROM platform.release_activation_preparations AS prep
                       JOIN platform.release_approvals AS approval USING (tenant_id, environment_id, preparation_id)
                       JOIN platform.staff_activation_give_ups AS given USING (tenant_id, environment_id, activation_attempt_id)
                      WHERE prep.tenant_id = $1 AND prep.environment_id = $2
                        AND prep.staff_review_patch_id = $3
                      ORDER BY given.recorded_at DESC LIMIT 1`,
                    [actor.tenantId, actor.environmentId, row.patch_id],
                  )
                ).rows[0]?.reason
              : undefined;
          // BATCH-267: closed again while it waited: nobody is shown it, and
          // it does not go live; the line gives that reason.
          let closed = false;
          if (
            !live &&
            !takenBack &&
            notLive === undefined &&
            ['PREPARED', 'APPROVED'].includes(status.status)
          ) {
            opened ??= openedKinds(
              (
                await callStaffReviewFunction<{
                  staff_review_open_kinds: string[];
                }>(client, actor, 'staff_review_open_kinds', [])
              )?.[0]?.staff_review_open_kinds,
            );
            const record = { channel: row.channel, kind: row.patch_kind };
            closed =
              !staffReviewAdmits(record, opened) ||
              partWaits(JSON.parse(row.payload.toString('utf8')), opened);
          }
          lines.push({
            patchId: row.patch_id,
            label: staffReviewLabel(row.patch_kind, row.payload),
            status: live
              ? 'LIVE'
              : takenBack
                ? 'TAKEN_BACK'
                : notLive !== undefined
                  ? 'NOT_LIVE'
                  : status.status,
            refusalCode: status.refusalCode,
            // BATCH-250B: once live, an own approval still says so in the
            // words SOLE-OWNER-APPROVAL-1 keeps in the history for ever.
            sentence: live
              ? status.ownApproved
                ? 'Live: made live by the staff worker. Approved by you, its author: you were the owner and the only person who could approve changes, so nobody else checked it.'
                : 'Live: approved and made live by the staff worker.'
              : takenBack
                ? CHANGE_TAKEN_BACK
                : notLive !== undefined
                  ? `Approved, but it did not go live: ${notLive}`
                  : closed
                    ? STAFF_CHANGE_CLOSED_AGAIN
                    : staffReviewRequestSentence(status),
          });
          if (lines.length === 5) break;
        }
        return lines;
      },
    ).catch((error: unknown) => {
      // GO-LIVE-WAIT-1: a failed read is not an empty list. Null says so, the
      // page keeps the lines it last showed, and the log keeps the reason.
      console.error('STAFF_REVIEW_REQUEST_LINES_UNREAD', {
        error: workerLogDetail(error),
      });
      return null;
    });
  }

  /** STAFF-DRAFTS-1 (review R7): withdraw one's own undecided request. */
  async withdrawStaffReview(
    patchId: string,
    actor: TrustedRequestContext,
  ): Promise<boolean> {
    if (!isStaffRequest(actor)) return false;
    const rows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      (client) =>
        callStaffReviewFunction<{ staff_withdraw_review_request: boolean }>(
          client,
          actor,
          'staff_withdraw_review_request',
          [patchId],
        ),
    ).catch((error: unknown) => {
      throw staffReviewSqlRefusal(error);
    });
    return rows?.[0]?.staff_withdraw_review_request === true;
  }

  /** OUTSIDE-1: what each release that went live shows outside; how many. */
  async writeOutsideNotes(verifier: pg.Pool): Promise<number> {
    const context = await this.#context();
    return writeOutsideNotes(
      verifier,
      this.connection.runtimePool,
      context,
      async (revisionId) =>
        parseNormalizedApplicationPackageJson(
          await this.#desiredState(context, revisionId as MintedUuid),
        ),
    );
  }

  /** OUTSIDE-1, E: what each release that went live says of how long records are
   * kept, and what of each signed rule still holds; how many. */
  async writeErasingNotes(verifier: pg.Pool): Promise<number> {
    return writeErasingNotes(
      verifier,
      this.connection.runtimePool,
      await this.#context(),
    );
  }

  /**
   * STAFF-DRAFTS-1 (design option B, step 3; review R1, R3, R5, R6): one pass
   * of the staff worker over requested reviews. It first retires storage that
   * an interrupted or withdrawn request staged, then claims a few requests
   * and prepares each in its own try/catch: a failure marks that request
   * (after three attempts `REFUSED(INTERNAL)`) and never ends the pass. The
   * preparation becomes visible to reviewers only through
   * `platform.staff_insert_review_preparation` on the verifier login, which
   * re-checks the request, the author and the live pointer itself.
   */
  async prepareRequestedReviews(
    verifier: pg.Pool,
  ): Promise<StaffReviewRequestOutcome[]> {
    const full = this.#full();
    const system = await trustedContext(full.identities.system);
    const { tenantId, environmentId } = system;
    const call = <R extends pg.QueryResultRow>(
      sql: string,
      values: readonly unknown[],
    ) =>
      withActivationVerifierTransaction(
        verifier,
        system,
        async (client) =>
          (await client.query<R>(sql, [tenantId, environmentId, ...values]))
            .rows,
      );
    // STAFF-APPROVAL-MERGE-1 (review N3): each orphan in its own try/catch;
    // the SQL marks it released only once its generation is gone or terminal.
    // STORAGE-RETIRE-2 (review F2): the same SQL expires the generation, under
    // the request rows' lock and only while no approval holds them.
    for (const orphan of await call<{
      request_id: string;
      generation_id: string;
    }>('SELECT * FROM platform.staff_review_generations_to_release($1,$2)', []))
      try {
        await call(
          'SELECT platform.staff_review_generation_released($1,$2,$3,$4)',
          [orphan.request_id, orphan.generation_id],
        );
      } catch (error) {
        console.error('STAFF_REVIEW_ORPHAN_NOT_RETIRED', {
          request: orphan.request_id,
          error: workerLogDetail(error),
        });
      }
    interface Claimed {
      request_id: string;
      /** Null where no saved change is asked about. */
      patch_id: MintedUuid | null;
      principal_id: string;
      expected_pointer_id: string;
      expected_release_id: string;
      expected_fence: string;
      claim_token: string;
      admitted: boolean;
    }
    const seen = new Set<string>();
    /**
     * APP-SIZE-1: claimed one at a time. Two claimed together were prepared
     * one after the other, and the second one's five minutes ran meanwhile.
     * One this pass has had already and gave back is set aside until the next
     * one is found, and handed back without spending an attempt.
     */
    const claimNext = async (): Promise<Claimed | undefined> => {
      const aside: Claimed[] = [];
      for (;;) {
        const [next] = await call<Claimed>(
          'SELECT * FROM platform.staff_claim_review_requests($1,$2,$3)',
          [1],
        );
        if (next && seen.has(next.request_id)) {
          aside.push(next);
          continue;
        }
        for (const one of aside)
          await call(
            "SELECT platform.staff_mark_review_request($1,$2,$3,$4,'WAIT')",
            [one.request_id, one.claim_token],
          );
        return next;
      }
    };
    const outcomes: StaffReviewRequestOutcome[] = [];
    while (seen.size < STAFF_REVIEW_REQUESTS_PER_PASS) {
      const request = await claimNext();
      if (!request) break;
      seen.add(request.request_id);
      const claim = holdReviewClaim(async () => {
        const [row] = await call<{ renewed: boolean }>(
          'SELECT platform.staff_renew_review_claim($1,$2,$3,$4) AS renewed',
          [request.request_id, request.claim_token],
        );
        return row?.renewed === true;
      });
      const mark = async (
        outcome: StaffReviewRefusalCode | 'RETRY' | 'WAIT',
        detail: string | null = null,
      ) => {
        await claim.release();
        const [row] = await call<{ marked: string | null }>(
          'SELECT platform.staff_mark_review_request($1,$2,$3,$4,$5,$6) AS marked',
          [request.request_id, request.claim_token, outcome, detail],
        );
        return row?.marked ?? null;
      };
      try {
        const result = await this.#prepareRequest(request, call, claim);
        // A refusal decided before the inserting function is recorded here;
        // one the function decided is already recorded (this is then a no-op).
        if (
          result !== 'PREPARED' &&
          result !== 'EXPIRED' &&
          result !== 'UNCLAIMED'
        )
          await mark(result);
        outcomes.push(
          result === 'PREPARED' ||
            result === 'EXPIRED' ||
            result === 'UNCLAIMED'
            ? { request: request.request_id, status: result }
            : {
                request: request.request_id,
                status: 'REFUSED',
                code: result,
              },
        );
      } catch (error) {
        const code = staffReviewRefusalFor(error);
        try {
          if (error instanceof AnswersRefused) {
            await claim.release();
            const [told] = await call<{ told: boolean }>(
              'SELECT platform.staff_refuse_upgrade_answers($1,$2,$3,$4,$5,$6) AS told',
              [
                request.request_id,
                request.claim_token,
                error.detail,
                JSON.stringify(error.findings),
              ],
            );
            outcomes.push(
              told?.told
                ? {
                    request: request.request_id,
                    status: 'REFUSED',
                    code: 'ANSWERS_REFUSED',
                  }
                : { request: request.request_id, status: 'UNCLAIMED' },
            );
            continue;
          }
          const marked = await mark(
            code ?? (staffReviewWaits(error) ? 'WAIT' : 'RETRY'),
            // Review M3: the refusal no closed code names, by its own code.
            error instanceof StepBackRefused
              ? error.detail
              : !code &&
                  error instanceof CustomizationServiceRefusal &&
                  /^[A-Z][A-Z0-9_]{0,63}$/u.test(error.code)
                ? error.code
                : null,
          );
          outcomes.push({
            request: request.request_id,
            status:
              marked === 'REQUESTED'
                ? 'RETRY'
                : marked
                  ? 'REFUSED'
                  : 'UNCLAIMED',
            ...(marked && marked !== 'REQUESTED' && { code: marked }),
          });
        } catch {
          // The claim lapses on its own after five minutes.
          outcomes.push({ request: request.request_id, status: 'RETRY' });
        }
        if (!code)
          console.error('STAFF_REVIEW_REQUEST_FAILED', {
            request: request.request_id,
            error: workerLogDetail(error),
          });
      } finally {
        await claim.release();
      }
    }
    return outcomes;
  }

  /** Storage staged for a request that will never use it is expired. */
  async #retireGeneration(generationId: string) {
    const full = this.#full();
    const context = await this.#context();
    await full.materializerPool.query(
      `UPDATE north_star_internal.module_storage_generations SET state='EXPIRED'
        WHERE tenant_id=$1 AND environment_id=$2 AND generation_id=$3 AND state='PREPARED'`,
      [context.tenantId, context.environmentId, generationId],
    );
  }

  /**
   * STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review B2): the worker's record of
   * the evidence digest it produced for a candidate, on the verifier login
   * (`call` prepends the tenant and environment).
   */
  #evidenceWitness(
    call: <R extends pg.QueryResultRow>(
      sql: string,
      values: readonly unknown[],
    ) => Promise<R[]>,
    releaseId: MintedUuid,
  ) {
    return {
      read: async () =>
        (
          await call<{ digest: string | null }>(
            'SELECT platform.staff_evidence_witness($1,$2,$3) AS digest',
            [releaseId],
          )
        )[0]?.digest ?? null,
      record: async (digest: string) => {
        await call(
          'SELECT platform.staff_record_evidence_witness($1,$2,$3,$4)',
          [releaseId, digest],
        );
      },
    };
  }

  /**
   * STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M3): prepared storage for one
   * upgrade's candidate on the live release that no preparation names (a
   * staging that failed or was cut after storage) is retired. The caller holds
   * the release-scope lock, so no staging of it is in flight. A requested
   * review never targets an upgrade's candidate (the request refuses one).
   */
  async #retireOrphanUpgradeStorage(
    admin: pg.PoolClient,
    context: TrustedRequestContext,
    sourceReleaseId: MintedUuid,
    candidateReleaseId: MintedUuid,
  ) {
    const orphans = await admin.query<{ generation_id: string }>(
      `SELECT g.generation_id FROM north_star_internal.module_storage_generations g
        WHERE g.tenant_id=$1 AND g.environment_id=$2 AND g.source_release_id=$3
          AND g.target_release_id=$4 AND g.state='PREPARED'
          AND NOT EXISTS (SELECT FROM platform.release_activation_preparations p
            WHERE (p.tenant_id,p.environment_id,p.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id))`,
      [
        context.tenantId,
        context.environmentId,
        sourceReleaseId,
        candidateReleaseId,
      ],
    );
    for (const stale of orphans.rows)
      await this.#retireGeneration(stale.generation_id);
  }

  /**
   * UPGRADE-REPAIR-1 (SLICE 1b): prepared storage holds the only place there is.
   * An upgrade of ours that nobody approved gives it back, by letting the time of
   * its storage run out now, as it would by itself after 23 hours: it can still
   * be approved, and goes live with that storage. The lock is the one every
   * approval of this company is recorded under, so one that is being recorded is
   * seen, and keeps its place.
   */
  async #upgradeStepsAside(
    admin: pg.PoolClient,
    context: TrustedRequestContext,
    live: MintedUuid,
  ): Promise<boolean> {
    await admin.query('BEGIN');
    try {
      // The caller holds the release lock: a session that hangs in an approval
      // must not stop the worker. The request waits, and the next pass asks again.
      await admin.query("SET LOCAL lock_timeout = '5s'");
      await admin.query(
        `SELECT pg_advisory_xact_lock(hashtextextended('northstar.release-approval-authority:'||$1::text,0))`,
        [context.tenantId],
      );
      const { rowCount } = await admin.query(
        `UPDATE north_star_internal.module_storage_generations g SET expires_at=clock_timestamp()
           FROM platform.release_activation_preparations p
          WHERE (g.tenant_id,g.environment_id,g.source_release_id,g.state)=($1,$2,$3,'PREPARED')
            AND g.expires_at>clock_timestamp()
            AND (p.tenant_id,p.environment_id,p.preparation_id)=(g.tenant_id,g.environment_id,g.preparation_id)
            AND north_star_internal.staff_upgrade_plan_preparation(p)
            AND NOT EXISTS (SELECT FROM platform.release_approvals a
              WHERE (a.tenant_id,a.environment_id,a.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id))`,
        [context.tenantId, context.environmentId, live],
      );
      await admin.query('COMMIT');
      return (rowCount ?? 0) > 0;
    } catch (error) {
      await admin.query('ROLLBACK');
      throw error;
    }
  }

  async #prepareRequest(
    request: {
      readonly request_id: string;
      readonly patch_id: MintedUuid | null;
      readonly principal_id: string;
      readonly expected_pointer_id: string;
      readonly expected_release_id: string;
      readonly expected_fence: string;
      readonly claim_token: string;
      readonly admitted: boolean;
    },
    call: <R extends pg.QueryResultRow>(
      sql: string,
      values: readonly unknown[],
    ) => Promise<R[]>,
    claim: HeldReviewClaim,
  ): Promise<StaffReviewRefusalCode | 'PREPARED' | 'EXPIRED' | 'UNCLAIMED'> {
    const full = this.#full();
    const pool = this.connection.runtimePool;
    // Reads run as the author; every authority check is the database's,
    // inside the transaction that inserts the preparation (review R3).
    const author = await trustedContext({
      tenantId: (await this.#context()).tenantId,
      environmentId: (await this.#context()).environmentId,
      principalId: request.principal_id,
    });
    const base = {
      pointerId: request.expected_pointer_id,
      releaseId: request.expected_release_id,
      fence: Number(request.expected_fence),
    };
    const patchId = request.patch_id;
    if (patchId === null) {
      const [about] = await call<{ kind: string | null }>(
        'SELECT platform.staff_review_request_kind($1,$2,$3,$4) AS kind',
        [request.request_id, request.claim_token],
      );
      if (!about?.kind) return 'UNCLAIMED';
      if (about.kind === 'answers')
        return this.#prepareAnswers(request, author, base, call, claim);
      if (about.kind !== 'stepBack') return 'KIND_NOT_ADMITTED';
      return this.#prepareStepBack(request, author, base, call, claim);
    }
    return this.#locked(async (admin, context, active) => {
      if (!matchesStaffPreview(active, base)) return 'STALE';
      const record = await this.#patch(author, patchId);
      // SIGNIN-KINDS-1: read now, on the worker's own login.
      const [listed] = await call<{ kinds: string[] }>(
        'SELECT platform.staff_worker_open_kinds($1,$2) AS kinds',
        [],
      );
      const opened = openedKinds(listed?.kinds);
      if (!staffReviewAdmits(record, opened)) return 'KIND_NOT_ADMITTED';
      if (
        record.parentRevisionId !== active.revisionId ||
        record.resultingReleaseId === active.releaseId
      )
        return 'STALE';
      const { parent, candidate } = await this.#reproduce(
        context,
        active,
        record,
      );
      // STOP-1: asked again of what the worker itself made of the change. The
      // author reads why by its code, and what it is on the change.
      if (
        (
          await this.#faultsBrought(
            parent.normalizedDefinitionBytes,
            candidate.normalizedDefinitionBytes,
          )
        ).length
      )
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_SETUP_FAULT',
          setupStopWords.notSent,
        );
      // EXT-FIELDS-1: drafted again, the author reads the sentence.
      if (await this.#returnedAmounts(context, parent, candidate))
        return 'STALE';
      if ((await this.#numbersInUse(context, parent, candidate)).problem)
        return 'STALE';
      // Review R2: the stored bytes re-admitted as the author would have
      // drafted them: the stored kind is the parsed kind, the bytes are the
      // canonical form, recording and pinning them again changes nothing,
      // and every draft-time check that applies to stored form passes.
      const [stored] = await this.#readPatches(context, [record]);
      if (!stored || stored.kind !== record.kind) return 'NOT_REPRODUCIBLE';
      const returning = storedReturning(
        await this.#savedPayload(context, record.patchId),
      );
      const parentDefinition = parseNormalizedApplicationPackageJson(
        parent.normalizedDefinitionBytes,
      );
      const repinned = pinCompiledPostings(
        recordedChange(stored, parentDefinition),
        parseNormalizedApplicationPackageJson(
          candidate.normalizedDefinitionBytes,
        ),
      );
      if (!repinned || canonicalize(repinned) !== canonicalize(stored))
        return 'POSTING_CONFLICT';
      if (
        createHash('sha256')
          .update(canonicalize(withReturning(stored, returning)))
          .digest('hex') !== record.payloadDigest
      )
        return 'NOT_REPRODUCIBLE';
      // BATCH-267: a stock part, on whichever form it stands.
      if (partWaits(stored, opened)) return 'KIND_NOT_ADMITTED';
      const authored = canonicalAuthoredProjection(parentDefinition);
      const candidateDefinition = parseNormalizedApplicationPackageJson(
        candidate.normalizedDefinitionBytes,
      );
      if (stored.kind === 'declareLiveChange') {
        const members = await this.#affectedEnding(
          author,
          active,
          stored,
          parent,
          candidate,
        );
        if (
          !members ||
          !members.examined.length ||
          !staffReturningPartsAdmitted(
            record.channel,
            parentDefinition,
            candidateDefinition,
            opened,
          ) ||
          members.examined.some(
            (member) =>
              touchesCompanyRule(member) ||
              !staffEndingMemberAdmitted(record.channel, member, opened),
          )
        )
          return 'KIND_NOT_ADMITTED';
        if (
          members.applied.some(
            (member) =>
              member.kind === 'requireApproval' &&
              !matchesMoveApproval(parentDefinition, authored, member),
          )
        )
          return 'KIND_NOT_ADMITTED';
        if (
          mayLoosenApproval(
            { kind: 'changeSet', patches: members.applied },
            parentDefinition,
          ) &&
          !(
            await admin.query<{ held: boolean }>(
              `SELECT platform.staff_has_role($1,$2,$3,'staff-owner') AS held`,
              [context.tenantId, context.environmentId, author.principalId],
            )
          ).rows[0]?.held
        )
          return 'OWNER_SEAT_REQUIRED';
      }
      // PAIRS-FIX-1: an approval with the stages where Take works. The
      // database asks the owner seat where the type has an approval already.
      const approvalWithStock =
        stored.kind === 'changeSet' &&
        matchesMoveApproval(parentDefinition, authored, stored);
      // BUILDER-REFUND-REPLAY-1: a refund is rebuilt from the parent;
      // every other change set keeps the linked-document replay. Their
      // members carry server-assigned IDs, so the replay is their check.
      // BUTTON-ACTS-2: a form knows nothing of the buttons its change brings.
      // It is compared without them, and they are the ones written here, or no
      // form wrote this change.
      const form = withoutEngineButtons(stored);
      const readyForm =
        stored.kind === 'changeSet' &&
        // PAIRS-FIX-1: its stages of Take are no form's member; the database
        // admits the pair by its own shape, once `approvalStock` is open.
        form.kind === 'changeSet' &&
        (approvalWithStock ||
          // BATCH-268: what the database refuses in such a set is refused here.
          (stored.patches.every(readyFormMember) &&
            canonicalize(
              withEngineButtons(form, parentDefinition, candidateDefinition),
            ) === canonicalize(stored) &&
            (matchesCustomerCreditRefund(authored, form) ||
              // RENTAL-FORMS-1: the booked record and price rule forms.
              matchesBookedRecord(authored, form) ||
              matchesPriceRule(authored, form) ||
              // BUILDER-EXISTING-1: boxes added to a type that already exists.
              savedRecordAdditions(authored, form) !== undefined ||
              matchesLinkedDocument(authored, form))));
      if (!readyForm) {
        // SIGNIN-KINDS-1 (S2): any other set, or a kind that is not on the
        // list by itself, only when every kind in it is open for this
        // customer, and a named approver may read what they approve, as the
        // draft asked.
        if (
          (stored.kind === 'changeSet' ||
            !staffReviewAdmits(record, openedKinds(null))) &&
          (!everyKindOpened(stored, opened) ||
            // OPEN-MORE-1: a tree comes to a page and takes nothing off it.
            !treesOnlyAdded(stored, opened, parentDefinition) ||
            newNamedApproverProblem(parentDefinition, candidateDefinition))
        )
          return 'KIND_NOT_ADMITTED';
        // SIGNIN-KINDS-1: what may loosen a live approval is the owner's.
        if (
          mayLoosenApproval(stored, parentDefinition) &&
          !(
            await admin.query<{ held: boolean }>(
              `SELECT platform.staff_has_role($1,$2,$3,'staff-owner') AS held`,
              [context.tenantId, context.environmentId, author.principalId],
            )
          ).rows[0]?.held
        )
          return 'OWNER_SEAT_REQUIRED';
        // APPROVAL-FORM-2: an approval is exactly what the form would build
        // from the live design now: a move it offers, no entered values.
        if (
          stored.kind === 'requireApproval' &&
          !matchesMoveApproval(parentDefinition, authored, stored)
        )
          return 'KIND_NOT_ADMITTED';
        // SIGNIN-KINDS-1 (S2): drafted once more without the IDs the server
        // derives, then recorded and pinned as a draft is.
        const again = authoredFromStored(stored);
        if (!again) return 'KIND_NOT_ADMITTED';
        const admitted = await this.#admitChange(author, active, again);
        if (admitted.status !== 'admitted') return 'KIND_NOT_ADMITTED';
        // STAFF-APPROVAL-MERGE-1: admission may rebuild a change (a
        // calculation carries its sandbox build); the stored bytes must be
        // exactly what admission would record.
        if (
          !recordsAsStored(
            admitted.change,
            stored,
            parentDefinition,
            candidateDefinition,
          )
        )
          return 'NOT_REPRODUCIBLE';
      }
      // A composed role's delegation is checked by the inserting SQL
      // function, for the author, in the transaction that makes it visible.
      // The report-index check moved here from the ERP (design step 1).
      const reports = publishedReports(candidate, stored);
      if (reports.length) {
        const transition = projectionBinding(
          candidate.compiled,
          PROJECTION_FAMILY_IDS.storageTransition,
        ).payload as StorageTransitionEnvelope;
        const client = await full.materializerPool.connect();
        try {
          if (await previewReportIndexes(client, reports, transition.elements))
            return 'REPORT_INDEX_UNAVAILABLE';
        } finally {
          client.release();
        }
      }
      // ROLE-PUBLISH-SIGNED-1, APPROVAL-FORM-2: a named list, never "any
      // change that happens to need no storage".
      const withoutStorage = storageElements(candidate.compiled).length === 0;
      if (
        withoutStorage &&
        !approvalWithStock &&
        !reviewableWithoutStorage(stored, opened)
      )
        return 'KIND_NOT_ADMITTED';
      const identity = await this.#identity(context, record.resultingReleaseId);
      // STAFF-APPROVAL-MERGE-1 (review B1, ruling 2): every refusal the
      // inserting function would return that is known now is asked now,
      // before any storage is staged: storage staged and then refused stays
      // in its table and blocks every other storage change. Another storage
      // plan in flight, or an orphan nobody owns, is the SQL clause's
      // ANOTHER_REVIEW_PENDING (review r2 R2: the TypeScript duplicate that
      // asked it here first is gone; this is the only place it is asked
      // before staging, and it is asked where that check stood).
      const ask = async () =>
        (
          await call<{ refusal: string | null }>(
            'SELECT platform.staff_preparation_refusal($1,$2,$3,$4,NULL,$5) AS refusal',
            [request.request_id, request.claim_token, !withoutStorage],
          )
        )[0];
      let asked = await ask();
      // UPGRADE-REPAIR-1: the company's own change goes before a new version of
      // ours that nobody has approved.
      if (
        asked?.refusal === 'ANOTHER_REVIEW_PENDING' &&
        (await this.#upgradeStepsAside(admin, context, active.releaseId))
      )
        asked = await ask();
      if (asked?.refusal === 'UNCLAIMED' || asked?.refusal === 'EXPIRED')
        return asked.refusal;
      if (asked?.refusal) {
        if (
          !(STAFF_REVIEW_REFUSAL_CODES as readonly string[]).includes(
            asked.refusal,
          )
        )
          throw new Error('the review pre-check returned ' + asked.refusal);
        return asked.refusal as StaffReviewRefusalCode;
      }
      try {
        await assertStoredComputationsOnEmptyTables(
          admin,
          context,
          parent,
          candidate,
          // PUBLISH-RETRY-1: this release's own probe leftovers (a killed
          // check of it) are not rows a stored rule would leave stale; the
          // worker's check below archives them before its scenarios.
          await this.#ownLeftovers(context, record.resultingReleaseId),
        );
      } catch (error) {
        if (error instanceof StoredComputationOnRowsRefusal)
          return 'STORAGE_REFUSED';
        throw error;
      }
      // Before any storage is staged. No staff design removes a link today.
      await this.#refuseStrandedUnits(
        admin,
        context,
        active.releaseId,
        record.resultingReleaseId,
      );
      await assertExactSwapTriggerEnabled(admin);
      // The reviewers' text, bound exactly as an approval binds it.
      const binding = reviewedBinding(releaseDiffBinding(parent, candidate), {
        ...(await this.#changeAdditions(context, active, record, stored, {
          parent,
          candidate,
        })),
        assistantHelped: record.assistantHelped === true,
      });
      const rows: Record<string, Readonly<Record<string, unknown>>> = {};
      const collect: PreparationRowWriter = async (row, values) => {
        rows[row] = values;
      };
      const preparationId = randomUUID() as MintedUuid;
      let prepared:
        | Awaited<ReturnType<PostgresModuleStorageMaterializer['prepare']>>
        | undefined;
      if (!withoutStorage) {
        // APP-SIZE-1: withdrawn or taken over meanwhile: nothing is staged.
        if (!(await claim.held())) return 'UNCLAIMED';
        const generationId = randomUUID();
        // Recorded before staging, so a cut here is retired next pass.
        const [recorded] = await call<{ recorded: boolean }>(
          'SELECT platform.staff_record_review_generation($1,$2,$3,$4,$5) AS recorded',
          [request.request_id, request.claim_token, generationId],
        );
        if (!recorded?.recorded) return 'UNCLAIMED';
        try {
          prepared = (
            await this.#prepareStorage(
              context,
              identity,
              preparationId,
              generationId,
            )
          ).prepared;
        } catch (error) {
          if (
            error instanceof ModuleStorageMaterializationError &&
            !storageLockBusy(error)
          ) {
            // The author reads the closed code; the worker log keeps why.
            console.error('STAFF_REVIEW_STORAGE_REFUSED', {
              request: request.request_id,
              code: error.code,
              error: error.message,
            });
            return 'STORAGE_REFUSED';
          }
          throw error;
        }
        await this.options.afterReviewStorageStaged?.();
      }
      if (!(await claim.held())) return 'UNCLAIMED';
      // Review R6, closed by STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review
      // B2): until a worker has recorded that it admitted this candidate, the
      // worker admits it itself in this pass, whatever admission or evidence
      // rows exist (the ERP's runtime login can write both, also while this
      // pass runs): stored evidence is accepted only when it carries the
      // digest this worker recorded before persisting it, so the worker's own
      // evidence from a pass cut before it recorded the flag is accepted.
      try {
        await (
          request.admitted ? ensureReleaseAdmitted : admitReleaseVerifiedHere
        )(
          admin,
          pool,
          context,
          identity,
          candidate,
          this.options.providerErrorMappings ?? [],
          this.options.writeInvariants,
          this.options.capabilityOperationExecutorFactories ?? [],
          lockedConnectionAsPool(admin),
          this.#evidenceWitness(call, identity.releaseId),
        );
      } catch (error) {
        // Stored evidence that does not reproduce, or that is not even
        // readable as this candidate's evidence, is refused the same way.
        // Leftover probe records are not this candidate's fault: that refusal
        // keeps its own code and sentence and spends an attempt (BATCH-248A).
        if (staffReviewNotReproducible(error)) {
          console.error('STAFF_REVIEW_NOT_REPRODUCIBLE', {
            request: request.request_id,
            code: error.code,
            error: workerLogDetail(error),
          });
          return 'NOT_REPRODUCIBLE';
        }
        if (error instanceof LogicBlockReleaseRefusal)
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED',
            error.message,
          );
        // PUBLISH-RETRY-1: a leftover or cleanup refusal leads with the
        // sentence that says what to do, its code kept.
        throw leadWithVerificationSentence(error);
      }
      await this.options.afterReviewCandidateAdmitted?.();
      const [admittedNow] = await call<{ recorded: boolean }>(
        'SELECT platform.staff_record_review_admission($1,$2,$3,$4) AS recorded',
        [request.request_id, request.claim_token],
      );
      if (!admittedNow?.recorded) return 'UNCLAIMED';
      // Build the two rows exactly as the in-process insert would; only the
      // reads run here, on the runtime login.
      await withTrustedRequestTransaction(pool, author, async (client) =>
        prepared
          ? insertModuleReleasePreparation(
              client,
              author,
              active.pointer,
              identity,
              candidate.compiled,
              prepared,
              preparationId,
              binding,
              undefined,
              record.patchId,
              collect,
            )
          : insertReleasePreparationWithoutStorageTransition(
              client,
              author,
              active.pointer,
              parent.compiled.releaseRoot,
              identity,
              candidate.compiled,
              binding,
              preparationId,
              undefined,
              undefined,
              record.patchId,
              collect,
            ),
      );
      // No renewal runs beside the transaction that locks the request.
      await claim.release();
      const [inserted] = await call<{ outcome: string }>(
        'SELECT platform.staff_insert_review_preparation($1,$2,$3,$4,$5,$6) AS outcome',
        [
          request.request_id,
          request.claim_token,
          preparationRowJson(rows.receipt!),
          preparationRowJson(rows.preparation!),
        ],
      );
      const outcome = inserted?.outcome;
      if (
        outcome === 'PREPARED' ||
        outcome === 'EXPIRED' ||
        outcome === 'UNCLAIMED'
      )
        return outcome;
      if (
        (STAFF_REVIEW_REFUSAL_CODES as readonly string[]).includes(
          outcome ?? '',
        )
      )
        return outcome as StaffReviewRefusalCode;
      throw new Error('the review preparation returned no outcome');
    });
  }

  /**
   * ROAD-SIGNED-1: a step back that somebody asked for, put up for a decision. The
   * checks are those of `rollback`, of the person who asked; nothing is staged, for
   * a step back changes no storage.
   */
  async #prepareStepBack(
    request: { readonly request_id: string; readonly claim_token: string },
    asker: TrustedRequestContext,
    base: StaffPreviewBase,
    call: <R extends pg.QueryResultRow>(
      sql: string,
      values: readonly unknown[],
    ) => Promise<R[]>,
    claim: HeldReviewClaim,
  ): Promise<StaffReviewRefusalCode | 'PREPARED' | 'EXPIRED' | 'UNCLAIMED'> {
    const outcomeOf = (said: string | null | undefined) => {
      if (said === 'PREPARED' || said === 'EXPIRED' || said === 'UNCLAIMED')
        return said;
      if ((STAFF_REVIEW_REFUSAL_CODES as readonly unknown[]).includes(said))
        return said as StaffReviewRefusalCode;
      throw new Error('the step back was answered with ' + String(said));
    };
    const pool = this.connection.runtimePool;
    const context = await this.#context();
    return this.#atLivePointer(async (admin, pointer) => {
      if (
        pointer.pointerId !== base.pointerId ||
        pointer.releaseId !== base.releaseId ||
        pointer.fence !== base.fence
      )
        return 'STALE';
      const [asked] = await call<{ refusal: string | null }>(
        'SELECT platform.staff_preparation_refusal($1,$2,$3,$4,NULL,false) AS refusal',
        [request.request_id, request.claim_token],
      );
      if (!asked || asked.refusal !== null) return outcomeOf(asked?.refusal);
      const { live, back, reverse, target } = await this.#stepBack(
        admin,
        context,
        asker,
        pointer,
      ).catch((error: unknown) => {
        throw error instanceof CustomizationServiceRefusal &&
          !STAFF_REVIEW_WAITING_REFUSALS.has(error.code)
          ? new StepBackRefused(error.code)
          : error;
      });
      const [from, to] = [live, back].map(({ normalizedDefinitionBytes }) =>
        parseNormalizedApplicationPackageJson(normalizedDefinitionBytes),
      ) as [
        ReturnType<typeof parseNormalizedApplicationPackageJson>,
        ReturnType<typeof parseNormalizedApplicationPackageJson>,
      ];
      const binding = reviewedBinding(
        releaseDiffBinding(live, back, 'reverse'),
        {
          ...nothingAdded,
          stepBack: {
            live: from,
            back: to,
            underWay: await underWayRows(pool, context, target.releaseId),
          },
        },
      );
      const rows: Record<string, Readonly<Record<string, unknown>>> = {};
      await withTrustedRequestTransaction(pool, asker, (client) =>
        insertReleasePreparationWithoutStorageTransition(
          client,
          asker,
          pointer,
          live.compiled.releaseRoot,
          target,
          back.compiled,
          binding,
          randomUUID() as MintedUuid,
          reverse,
          undefined,
          undefined,
          async (row, values) => {
            rows[row] = values;
          },
        ),
      );
      if (!(await claim.held())) return 'UNCLAIMED';
      await claim.release();
      const [inserted] = await call<{ outcome: string }>(
        'SELECT platform.staff_insert_review_preparation($1,$2,$3,$4,$5,$6) AS outcome',
        [
          request.request_id,
          request.claim_token,
          preparationRowJson(rows.receipt!),
          preparationRowJson(rows.preparation!),
        ],
      );
      return outcomeOf(inserted?.outcome);
    });
  }

  /**
   * ROAD-SIGNED-2: the answers that somebody sent, made into the new version and
   * put up for a decision. The version is made as that person, with every check
   * that answering has, and prepared as every new version of ours is.
   */
  async #prepareAnswers(
    request: { readonly request_id: string; readonly claim_token: string },
    asker: TrustedRequestContext,
    base: StaffPreviewBase,
    call: <R extends pg.QueryResultRow>(
      sql: string,
      values: readonly unknown[],
    ) => Promise<R[]>,
    claim: HeldReviewClaim,
  ): Promise<StaffReviewRefusalCode | 'PREPARED' | 'EXPIRED' | 'UNCLAIMED'> {
    const outcomeOf = (said: string | null | undefined) => {
      if (said === 'PREPARED' || said === 'EXPIRED' || said === 'UNCLAIMED')
        return said;
      if ((STAFF_REVIEW_REFUSAL_CODES as readonly unknown[]).includes(said))
        return said as StaffReviewRefusalCode;
      throw new Error('the answers were answered with ' + String(said));
    };
    const own = [request.request_id, request.claim_token] as const;
    const [asked] = await call<{ refusal: string | null }>(
      'SELECT platform.staff_preparation_refusal($1,$2,$3,$4,NULL,false) AS refusal',
      own,
    );
    if (!asked || asked.refusal !== null) return outcomeOf(asked?.refusal);
    const [row] = await call<{
      given: { sourceReleaseId: string; baseReleaseRoot: string } | null;
    }>('SELECT platform.staff_answers_given($1,$2,$3,$4) AS given', own);
    if (!row?.given) return 'UNCLAIMED';
    // Answered to another version of ours than the one this worker runs.
    if (
      row.given.sourceReleaseId !== base.releaseId ||
      row.given.baseReleaseRoot !== this.#tip.compiled.releaseRoot
    )
      return 'STALE';
    // A try before this one may have made the version, and then nothing is asked
    // any more: what is asked is worked out again.
    if (!(await this.upgradeQuestions(asker))) await this.prepareUpgrade();
    const made = await this.#answerUpgrade(row.given, asker, true);
    if (made.status === 'current') return 'STALE';
    if (made.status !== 'drafted') {
      const { code = 'CUSTOMIZE_ANSWER_NOT_ASKED', report } = made as {
        readonly code?: string;
        readonly report?: UpgradeReport;
      };
      if (code === 'CUSTOMIZE_DRAFT_STALE') return 'STALE';
      throw new AnswersRefused(
        code,
        leftOpen(report).map((one) => ({
          code: 'WHOLE_PACKAGE_FAILURE',
          ...one,
        })),
      );
    }
    // One design stands in one row, and it holds other answers than were sent.
    if (made.others) throw new AnswersRefused('CUSTOMIZE_ANSWERED_OTHERWISE');
    let outcome: string | undefined;
    try {
      await this.#approveOrStage(made.upgradeId, undefined, true, {
        insert: async (receipt, preparation) => {
          if (!(await claim.held())) return (outcome = 'UNCLAIMED');
          await claim.release();
          const [inserted] = await call<{ outcome: string }>(
            'SELECT platform.staff_insert_answers_preparation($1,$2,$3,$4,$5,$6,$7) AS outcome',
            [...own, made.upgradeId, receipt, preparation],
          );
          return (outcome = inserted?.outcome ?? 'UNCLAIMED');
        },
        call,
      });
    } catch (error) {
      if (outcome !== undefined && outcome !== 'PREPARED')
        return outcomeOf(outcome);
      // What stops this version now does not pass by itself in a few minutes.
      throw error instanceof CustomizationServiceRefusal &&
        !STAFF_REVIEW_WAITING_REFUSALS.has(error.code) &&
        staffReviewRefusalFor(error) === null
        ? new AnswersRefused(error.code)
        : error;
    }
    return outcomeOf(outcome);
  }

  /**
   * ROAD-SIGNED-2: a signed-in author sends their answers to a new version. What
   * can be seen here is said at once, with the questions; the version itself is
   * made by the staff worker, as this person.
   */
  async sendUpgradeAnswers(
    input: unknown,
    actor: TrustedRequestContext,
    shown: StaffPreviewBase,
  ): Promise<
    | Exclude<UpgradePreparation, { status: 'drafted' }>
    | { readonly status: 'sent'; readonly requestId: string }
  > {
    const checked = await this.#answersChecked(input, actor);
    if ('refused' in checked)
      return checked.refused as Exclude<
        UpgradePreparation,
        { status: 'drafted' }
      >;
    const { sourceReleaseId, baseReleaseRoot, answers, read } = checked.sent;
    const rows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      async (client) => {
        await checkStaffAuthor(client, actor, shown.policyEpoch);
        return callStaffReviewFunction<{ staff_send_upgrade_answers: string }>(
          client,
          actor,
          'staff_send_upgrade_answers',
          [
            shown.pointerId,
            shown.releaseId,
            shown.fence,
            JSON.stringify({ sourceReleaseId, baseReleaseRoot, answers, read }),
          ],
        );
      },
    ).catch((error: unknown) => {
      if (error instanceof CustomizationServiceRefusal) throw error;
      throw staffReviewSqlRefusal(error);
    });
    const requestId = rows?.[0]?.staff_send_upgrade_answers;
    if (!requestId)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_CHANGE_NOT_FOUND',
        'Sign in again, then answer.',
      );
    return { status: 'sent', requestId };
  }

  /** ROAD-SIGNED-2: how answering stands for that person. */
  async staffUpgradeAnswers(
    actor: TrustedRequestContext,
  ): Promise<StaffUpgradeAnswers | null> {
    const state = await this.#answersState(actor);
    if (!state) return null;
    const { mine } = state;
    const [own] = mine
      ? ((await withTrustedRequestTransaction(
          this.connection.runtimePool,
          actor,
          (client) =>
            callStaffReviewFunction<StaffStatusRow>(
              client,
              actor,
              'staff_review_request_status',
              [mine.request],
            ),
        ).catch((error: unknown) => {
          throw staffReviewSqlRefusal(error);
        })) ?? [])
      : [];
    const status = own && { ...statusOf(own), overtaken: mine!.overtaken };
    return {
      open: state.open,
      asked: state.askedBy,
      mine: status
        ? {
            requestId: mine!.request,
            status: mine!.live ? 'LIVE' : status.status,
            sentence: answersSentence(status, mine!),
            open:
              !mine!.overtaken &&
              ['REQUESTED', 'PREPARING', 'PREPARED'].includes(status.status),
            findings: mine!.overtaken ? [] : (mine!.findings ?? []),
          }
        : null,
    };
  }

  /**
   * ROAD-SIGNED-1: a signed-in author asks for one step back from the version
   * they were shown. Nothing is prepared here; the database asks who they are,
   * what is live and what a step back needs of them.
   */
  async requestStepBack(
    actor: TrustedRequestContext,
    shown: StaffPreviewBase,
  ): Promise<{ readonly requestId: string }> {
    const rows = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      async (client) => {
        await checkStaffAuthor(client, actor, shown.policyEpoch);
        return callStaffReviewFunction<{ staff_request_step_back: string }>(
          client,
          actor,
          'staff_request_step_back',
          [shown.pointerId, shown.releaseId, shown.fence],
        );
      },
    ).catch((error: unknown) => {
      if (error instanceof CustomizationServiceRefusal) throw error;
      throw staffReviewSqlRefusal(error);
    });
    const requestId = rows?.[0]?.staff_request_step_back;
    if (!requestId)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_CHANGE_NOT_FOUND',
        'Sign in again, then ask for the step back.',
      );
    return { requestId };
  }

  /** ROAD-SIGNED-1: what that person reads of it, all from one function. */
  async staffStepBack(
    actor: TrustedRequestContext,
  ): Promise<StaffStepBack | null> {
    if (!isStaffRequest(actor)) return null;
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      actor,
      async (client) => {
        const rows = await callStaffReviewFunction<{
          staff_step_back_state: {
            back: string | null;
            version: boolean;
            needs: 'RIGHT_COMES_BACK' | 'OWNER_SEAT_REQUIRED' | null;
            stops: {
              confirmed: number;
              waiting: number;
              entering: boolean;
              credits: number;
              holds: number;
              records: number;
              units: number;
            } | null;
            askedBy: { me: boolean; name: string } | null;
            mine: {
              request: string;
              overtaken: boolean;
              live: boolean;
              since: boolean;
              gaveUp: string | null;
            } | null;
          };
        }>(client, actor, 'staff_step_back_state', []);
        const said = rows?.[0]?.staff_step_back_state;
        if (!said) return null;
        const { stops, mine } = said;
        const refused = said.needs
          ? STAFF_REVIEW_SQL_REFUSALS[`STAFF_STEP_BACK_${said.needs}`]![1]
          : stops &&
            (
              (stops.units > 0
                ? stockUnitsOutRefusal(String(stops.units), 'ask for it.')
                : null) ??
              partReturnsRefusal(
                stops.confirmed,
                stops.waiting,
                stops.entering,
              ) ??
              creditsWaitingRefusal(stops.credits) ??
              arrivalsHeldRefusal(stops.holds, stops.records)
            )?.message;
        const [own] = mine
          ? ((await callStaffReviewFunction<StaffStatusRow>(
              client,
              actor,
              'staff_review_request_status',
              [mine.request],
            )) ?? [])
          : [];
        const status = own && { ...statusOf(own), overtaken: mine!.overtaken };
        return {
          offered: said.back !== null && !refused,
          version: said.version,
          refused: refused ?? null,
          asked: said.askedBy,
          mine: status
            ? {
                requestId: mine!.request,
                status: mine!.live ? 'LIVE' : status.status,
                sentence: stepBackSentence(status, mine!),
                open:
                  !mine!.overtaken &&
                  ['REQUESTED', 'PREPARING', 'PREPARED'].includes(
                    status.status,
                  ),
              }
            : null,
        };
      },
    ).catch((error: unknown) => {
      throw staffReviewSqlRefusal(error);
    });
  }

  /**
   * The human approval of one drafted change on the release it was drafted
   * on. The approval binds the canonical diff digest and the digest of the
   * plain-language text returned here (the approver's view); for a storage
   * change the prepared plan must be the plan that diff names.
   */
  async approve(
    patchId: string,
    reviewedDigest?: string,
  ): Promise<ApprovalOutcome> {
    return this.#approveOrStage(
      patchId,
      reviewedDigest,
      false,
    ) as Promise<ApprovalOutcome>;
  }

  /**
   * OWNER-SEAT-2: stages a drafted platform upgrade for an independent staff
   * decision. Every check `approve` runs for an upgrade runs (reproduction,
   * base, stored computations, calculation examples, admission), and the
   * same preparation is written, but no approval: a full approver other than
   * any author of a replayed patch decides it (`customize` decision kind) and
   * the activation worker makes it live. OWNER-SEAT-3: the staff worker calls
   * it through `stageDraftedUpgrades`; it returns the existing preparation of
   * the same upgrade at the same live pointer and fence instead of a second.
   */
  async prepareUpgradeReview(
    upgradeId: string,
    /**
     * STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review I1): the preparation is
     * inserted only through `platform.staff_insert_upgrade_preparation` on
     * this verifier login; the runtime login writes nothing.
     */
    verifier?: pg.Pool,
    progress?: { storagePrepared: boolean },
  ): Promise<{ status: 'prepared'; preparationId: MintedUuid }> {
    return this.#approveOrStage(upgradeId, undefined, true, {
      ...(verifier && { verifier }),
      ...(progress && { progress }),
    }) as Promise<{
      status: 'prepared';
      preparationId: MintedUuid;
    }>;
  }

  /**
   * OWNER-SEAT-3: the staff worker's staging step. Every drafted platform
   * upgrade of the live release onto this service's own first-party release
   * (the release the worker was deployed with) is staged for an independent
   * staff decision through `prepareUpgradeReview`, so it appears on the
   * decisions screen with no service call. A worker of another release
   * stages nothing, and a worker whose release was recorded before the live
   * base (an older release starting after an upgrade) never stages the
   * downgrade (review fix 6). Review fix 7: `checkStorageLogin` (the staff
   * publisher's full materializer-login check) runs before anything is staged.
   * Review fixes 2 and 3: an upgrade that is refused or fails is remembered in
   * `memory` with the live pointer, fence and release, and not staged again
   * until they change; it is recorded for the owner, in a plain sentence, on
   * Customize where the platform upgrade is shown. A condition that clears by
   * itself (a lost connection, a deadlock) is neither remembered nor shown.
   */
  async stageDraftedUpgrades(
    options: {
      memory?: UpgradeStagingMemory;
      checkStorageLogin?: () => Promise<void>;
      /**
       * STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review I1): the verifier
       * login, the only one that may insert an upgrade's preparation in pilot.
       */
      verifier?: pg.Pool;
      /** The worker's monotonic clock in milliseconds (tests inject one). */
      now?: () => number;
    } = {},
  ): Promise<readonly UpgradeStaging[]> {
    const now = options.now ?? (() => performance.now());
    const context = await this.#context();
    await this.#prepareAgain(now());
    const live = await readPointer(this.connection.runtimePool, context);
    const base = await this.#releaseIdForRoot(
      context,
      this.#tip.compiled.releaseRoot,
    );
    if (!live.releaseId || !base) return [];
    // WRITTEN-AT-APPLY-1: an older version of ours may have prepared this very
    // upgrade with another result. The newest is tried first; the first that
    // this worker makes again is the one, and only if none is, the owner reads
    // why.
    const made = (await this.#upgrades(context))
      .toReversed()
      .filter(
        (upgrade) =>
          upgrade.sourceReleaseId === live.releaseId &&
          upgrade.baseReleaseId === base &&
          upgrade.candidateReleaseId !== live.releaseId,
      );
    const ready = made.some(({ answers }) => answers.length)
      ? await this.#canBeApproved(
          context,
          await this.#state(context, live.releaseId),
          made,
        )
      : made;
    // UPGRADE-REPAIR-1: one that was answered and that the company went back
    // from: a person decides whether it comes again, and with which answers.
    const wentBack = await this.#onceLive(
      context,
      ready.filter(({ answers }) => answers.length > 0),
    );
    const upgrades = ready.filter(({ upgradeId }) => !wentBack.has(upgradeId));
    if (!upgrades.length) return [];
    const at = `${live.pointerId}:${String(live.fence)}:${live.releaseId}`;
    const older = await this.#olderThanLiveBase(context, live.releaseId, base);
    const results: UpgradeStaging[] = [];
    const releaseId = live.releaseId;
    type Notice = 'soon' | 'later' | 'next' | 'never' | 'room' | undefined;
    let unsaid: readonly [UpgradeStaging, Notice] | undefined;
    const refuse = async (refused: UpgradeStaging, notice: Notice) => {
      if (upgrades.length > 1) unsaid ??= [refused, notice];
      else
        await this.#recordStagingRefusal(context, releaseId, refused, notice);
    };
    for (const upgrade of upgrades) {
      const held = options.memory?.get(upgrade.upgradeId);
      if (older) {
        const result: UpgradeStaging = {
          upgradeId: upgrade.upgradeId,
          status: 'refused',
          code: 'CUSTOMIZE_UPGRADE_DOWNGRADE',
          message:
            'this staff worker runs an older platform release than the live one; it never stages a downgrade',
        };
        // M2: shown on Customize too, written once per live state.
        if (held?.at !== at) {
          options.memory?.set(upgrade.upgradeId, {
            at,
            result,
            notice: 'never',
          });
          await refuse(result, 'never');
        }
        results.push(result);
        continue;
      }
      if (
        held?.at === at &&
        (held.retryAt === undefined || now() < held.retryAt) &&
        held.result.status !== 'prepared'
      ) {
        if (held.result.status === 'waiting') {
          results.push({ ...held.result, held: true });
          return results;
        }
        // Still shown to the owner (a no-op unless something cleared it).
        await refuse(held.result, held.notice);
        results.push({ ...held.result, held: true } as UpgradeStaging);
        continue;
      }
      let result: UpgradeStaging;
      try {
        await options.checkStorageLogin?.();
      } catch (error) {
        // Nothing was prepared: shown, and checked again on the next pass.
        // Review L2: the cause goes to the worker's log.
        console.error('STAFF_UPGRADE_STORAGE_LOGIN', {
          upgrade: upgrade.upgradeId,
          error: workerLogDetail(error),
        });
        result = {
          upgradeId: upgrade.upgradeId,
          status: 'refused',
          code: 'CUSTOMIZE_UPGRADE_STORAGE_LOGIN',
          message:
            "the staff worker's storage login could not log in or did not pass its check, so nothing was prepared; an operator must correct the worker's storage login (STAFF_MATERIALIZER_DATABASE_URL)",
        };
        await refuse(result, 'next');
        results.push(result);
        continue;
      }
      const progress = { storagePrepared: false };
      try {
        const staged = await this.prepareUpgradeReview(
          upgrade.upgradeId,
          options.verifier,
          progress,
        );
        options.memory?.delete(upgrade.upgradeId);
        await this.#resolveStagingRefusal(context, live.releaseId);
        results.push({ upgradeId: upgrade.upgradeId, ...staged });
        return results;
      } catch (error) {
        const same = held?.at === at ? held : undefined;
        if (waitsForRoom(error)) {
          // CODE-ROOM-1: a wait and never a refusal, however long the room is
          // away: no try is counted, and it does not wait longer each time.
          // Another version of it waits as well. The second time in a row the
          // owner is told that it waits, where a refused one is told.
          const waits = (same?.waits ?? 0) + 1;
          const waiting = {
            upgradeId: upgrade.upgradeId,
            status: 'waiting' as const,
            code: 'COMPANY_CODE_NO_ROOM',
            message: (error as Error).message,
          };
          options.memory?.set(upgrade.upgradeId, {
            at,
            result: waiting,
            ...(same?.tries !== undefined && { tries: same.tries }),
            waits,
            retryAt:
              now() + upgradeStagingRetryDelay(1, progress.storagePrepared),
          });
          if (waits > 1)
            await this.#recordStagingRefusal(
              context,
              releaseId,
              waiting,
              'room',
            );
          results.push(waiting);
          return results;
        }
        if (transientStagingError(error)) {
          // M3: a condition that clears by itself is retried on the next
          // pass, up to three in a row; then it is remembered like a refusal.
          const transient = (same?.transient ?? 0) + 1;
          if (transient < TRANSIENT_STAGING_LIMIT) {
            options.memory?.set(upgrade.upgradeId, {
              at,
              result: same?.result ?? {
                upgradeId: upgrade.upgradeId,
                status: 'prepared',
                preparationId: upgrade.upgradeId,
              },
              transient,
              ...(same?.tries !== undefined && { tries: same.tries }),
              retryAt: now(),
            });
            throw error;
          }
        }
        result =
          error instanceof CustomizationServiceRefusal ||
          error instanceof ModuleStorageMaterializationError
            ? {
                upgradeId: upgrade.upgradeId,
                status: 'refused',
                code: String(error.code),
                message: error.message,
              }
            : {
                upgradeId: upgrade.upgradeId,
                status: 'failed',
                code: 'CUSTOMIZE_UPGRADE_STAGING_FAILED',
                message:
                  'an internal check stopped it; the details are in the staff worker log',
                // HARDEN-1 r2 (BATCH-248A port): logged, so redacted.
                reason: workerLogDetail(error),
              };
        const tries = (same?.tries ?? 0) + 1;
        const notice = progress.storagePrepared ? 'later' : 'soon';
        options.memory?.set(upgrade.upgradeId, {
          at,
          result,
          tries,
          notice,
          retryAt:
            now() + upgradeStagingRetryDelay(tries, progress.storagePrepared),
        });
        await refuse(result, notice);
        results.push(result);
      }
    }
    if (unsaid) await this.#recordStagingRefusal(context, releaseId, ...unsaid);
    return results;
  }

  /** Review fix 3: the owner reads why, on Customize, in a plain sentence. */
  async #recordStagingRefusal(
    context: TrustedRequestContext,
    sourceReleaseId: MintedUuid,
    result: UpgradeStaging,
    retry: 'soon' | 'later' | 'next' | 'never' | 'room' = 'soon',
  ) {
    if (result.status === 'prepared') return;
    await recordUpgradeRefusal(this.connection.runtimePool, context, {
      status: 'refused',
      code: result.code,
      message:
        (retry === 'room'
          ? 'This platform upgrade waits and was not refused: it is tried with the programs your company wrote, and they cannot run right now'
          : 'This platform upgrade could not be put up for a decision, because ' +
            result.message.replace(/\.$/u, '')) +
        '. Your current release stays live. ' +
        {
          room: 'The staff worker tries again by itself. If this stays, tell whoever installed the application that the room for these programs does not answer.',
          soon: 'The staff worker tries again by itself, waiting a little longer each time (at most 30 minutes).',
          later:
            'The staff worker prepared storage for it, so it tries again by itself in 30 minutes.',
          next: 'The staff worker tries again on its next pass.',
          never:
            'The staff worker never stages a downgrade; deploy the live platform release or a newer one.',
        }[retry],
      sourceReleaseId,
      baseReleaseRoot: this.#tip.compiled.releaseRoot,
      staging: true,
    } as UpgradeRefusal);
  }

  /**
   * Review fix 6, judged by version since STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3
   * review M2): this service's platform package version is lower than the
   * live base's, or equal and given to this company first. A live base whose version cannot be read is treated as
   * newer: nothing is staged.
   */
  async #olderThanLiveBase(
    context: TrustedRequestContext,
    liveReleaseId: MintedUuid,
    base: MintedUuid,
  ): Promise<boolean> {
    const liveBase = (await this.#state(context, liveReleaseId)).baseReleaseId;
    if (!liveBase || liveBase === base) return false;
    return this.#olderThan(context, liveBase);
  }

  /**
   * This program came with an older version of the application than this one.
   * What we ship says 1.0.0 every time, so with equal numbers the one this
   * company was given first is the older. One it was never given counts as
   * older whatever its number: it then changes nothing.
   */
  async #olderThan(
    context: TrustedRequestContext,
    liveBase: MintedUuid,
  ): Promise<boolean> {
    const own = await this.#releaseIdForRoot(
      context,
      this.#tip.compiled.releaseRoot,
    );
    if (!own) return true;
    this.#ownVersion ??= parseNormalizedApplicationPackageJson(
      this.#tip.normalizedDefinitionBytes,
    ).package.version;
    // Only the number is asked for, not the design it stands in.
    const stored = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        (
          await client.query<{ version: string | null; given_first: boolean }>(
            `SELECT convert_from(revision.desired_state,'UTF8')::jsonb#>>'{package,version}' AS version,
                    own.created_at <= release.created_at AS given_first
               FROM platform.tenant_releases release
               JOIN platform.tenant_releases own
                 ON (own.tenant_id,own.environment_id,own.release_id)=(release.tenant_id,release.environment_id,$4)
               JOIN platform.app_package_revisions revision
                 ON (revision.tenant_id,revision.revision_id)=(release.tenant_id,release.app_package_revision_id)
              WHERE (release.tenant_id,release.environment_id,release.release_id)=($1,$2,$3)`,
            [context.tenantId, context.environmentId, liveBase, own],
          )
        ).rows[0],
    ).catch((error: unknown) => {
      // It is no text, or no JSON: its number cannot be read.
      if (
        error instanceof pg.DatabaseError &&
        ['22021', '22P02', '22P05'].includes(error.code ?? '')
      )
        return undefined;
      throw error;
    });
    if (!stored?.version) return true;
    const order = comparePackageVersions(this.#ownVersion, stored.version);
    return order < 0 || (order === 0 && stored.given_first);
  }

  /** A staging refusal shown to the owner clears once the upgrade is staged. */
  async #resolveStagingRefusal(
    context: TrustedRequestContext,
    sourceReleaseId: MintedUuid,
  ) {
    await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query(
          `UPDATE platform.customization_upgrade_refusals SET resolved = true
            WHERE tenant_id=$1 AND environment_id=$2 AND source_release_id=$3
              AND base_root=$4 AND NOT resolved AND diagnostic->>'staging' = 'true'`,
          [
            context.tenantId,
            context.environmentId,
            sourceReleaseId,
            this.#tip.compiled.releaseRoot,
          ],
        ),
    );
  }

  async #approveOrStage(
    patchId: string,
    reviewedDigest: string | undefined,
    stage: boolean,
    staging: {
      verifier?: pg.Pool;
      progress?: { storagePrepared: boolean };
      /** ROAD-SIGNED-2: answers that somebody sent are put up with the request
       * they came by, on the same login. */
      insert?: (receipt: object, preparation: object) => Promise<string>;
      call?: <R extends pg.QueryResultRow>(
        sql: string,
        values: readonly unknown[],
      ) => Promise<R[]>;
    } = {},
  ): Promise<
    ApprovalOutcome | { status: 'prepared'; preparationId: MintedUuid }
  > {
    return this.#locked(async (admin, context, active) => {
      const upgrade = (await this.#upgrades(context)).find(
        (entry) => entry.upgradeId === patchId,
      );
      if (stage && !upgrade)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_CHANGE_NOT_FOUND',
          'there is no drafted upgrade to stage',
        );
      const record = upgrade
        ? {
            resultingReleaseId: upgrade.candidateReleaseId,
            resultingRevisionId: upgrade.candidateRevisionId,
            parentRevisionId: (
              await this.#identity(context, upgrade.sourceReleaseId)
            ).revisionId,
          }
        : await this.#patch(context, patchId);
      if (active.releaseId === record.resultingReleaseId) {
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_ALREADY_ACTIVE',
          'this change is already live',
        );
      }
      if (
        record.parentRevisionId !== active.revisionId ||
        (upgrade && upgrade.sourceReleaseId !== active.releaseId)
      ) {
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_DRAFT_STALE',
          'the live application changed after this change was drafted; draft it again',
        );
      }
      if (stage && upgrade && !staging.insert) {
        // OWNER-SEAT-3: one staged decision per upgrade, pointer and fence.
        const existing = await admin.query<{ preparation_id: MintedUuid }>(
          `SELECT preparation_id FROM platform.release_activation_preparations
            WHERE tenant_id=$1 AND environment_id=$2 AND expected_pointer_id=$3
              AND expected_fence=$4 AND expected_release_id=$5
              AND target_release_id=$6 AND reviewed_diff IS NOT NULL
            ORDER BY created_at, preparation_id LIMIT 1`,
          [
            context.tenantId,
            context.environmentId,
            active.pointer.pointerId,
            active.pointer.fence,
            upgrade.sourceReleaseId,
            upgrade.candidateReleaseId,
          ],
        );
        if (existing.rows[0])
          return {
            status: 'prepared' as const,
            preparationId: existing.rows[0].preparation_id,
          };
      }
      if (
        'kind' in record &&
        (record.kind === 'declareEnginePart' || record.kind === 'changeSet')
      ) {
        const [patch] = await this.#readPatches(context, [record]);
        if (patch) await this.#requirePartReads(context, active, patch);
      }
      const { parent, candidate } = upgrade
        ? await this.#reproduceUpgrade(context, active, upgrade)
        : await this.#reproduce(
            context,
            active,
            await this.#patch(context, patchId),
          );
      await this.#assertUpgradeBase(context, upgrade);
      // EXT-FIELDS-1: asked again: the name may have been live, in another
      // currency, and rolled back since this change was drafted.
      const plain = upgrade !== undefined && !upgrade.answers.length;
      const returned = plain
        ? null
        : await this.#returnedAmounts(context, parent, candidate);
      if (returned)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          returned,
        );
      // NUMBER-OWN-1: somebody may have typed a higher number meanwhile.
      const inUse = plain
        ? null
        : (await this.#numbersInUse(context, parent, candidate)).problem;
      if (inUse)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_NUMBERING_INVALID',
          inUse,
        );
      // STOP-1: before anything is prepared. The switch itself asks once more.
      const faults = await this.#faultsBrought(
        parent.normalizedDefinitionBytes,
        candidate.normalizedDefinitionBytes,
      );
      if (faults.length)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_SETUP_FAULT',
          stage
            ? setupStopWords.refusedVersion(faults.length)
            : setupStopWords.refused(faults),
        );
      // ADR-0094 gaps b and c (X12): a stored computation never lands on a
      // record type that already holds rows. PUBLISH-RETRY-1: this release's
      // own probe leftovers (a killed check of it) are not such rows; its
      // check archives them before its scenarios.
      await assertStoredComputationsOnEmptyTables(
        admin,
        context,
        parent,
        candidate,
        await this.#ownLeftovers(context, record.resultingReleaseId),
      ).catch(refuseOnLiveRows);
      await this.#refuseStrandedUnits(
        admin,
        context,
        active.releaseId,
        record.resultingReleaseId,
      );
      // UPGRADE-REPAIR-1: said before the yes. A new version is put up all the
      // same: by the time somebody approves it, this can be over.
      if (!stage)
        await this.#refuseUnderWay(
          context,
          active.releaseId,
          record.resultingReleaseId,
        );
      const identity = await this.#identity(context, record.resultingReleaseId);
      // Review announce item: a release whose calculation fails its own
      // examples is refused with that sentence, as a Customize refusal, not
      // as a generic failure. Admission runs under this scope lock: at most
      // 32 calculations, each example through two fresh workers in turn.
      const admit = () =>
        ensureReleaseAdmitted(
          admin,
          this.connection.runtimePool,
          context,
          identity,
          candidate,
          this.options.providerErrorMappings ?? [],
          this.options.writeInvariants,
          this.options.capabilityOperationExecutorFactories ?? [],
          lockedConnectionAsPool(admin),
        ).catch((error: unknown) => {
          if (error instanceof LogicBlockReleaseRefusal)
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED',
              error.message,
            );
          // PUBLISH-RETRY-1: a verification cleanup refusal reaches the page
          // as a sentence that says what to do, its code kept.
          return sayNoRoom(leadWithVerificationSentence(error));
        });
      // SANDBOXED-LOGIC-1: each added or changed calculation passes every
      // example again at approval, or nothing is approved.
      const logicIssues = await changedLogicBlockIssues(
        parseNormalizedApplicationPackageJson(parent.normalizedDefinitionBytes),
        parseNormalizedApplicationPackageJson(
          candidate.normalizedDefinitionBytes,
        ),
        { ...this.options.sandbox, company: context.tenantId },
      ).catch(sayNoRoom);
      if (logicIssues.length)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED',
          `A calculation did not pass its examples: ${logicIssues.join(' ')}`,
        );
      // SANDBOXED-LOGIC-2 (owner ruling 2): approval re-checks every use
      // against the candidate it would make live.
      const useIssues = logicBlockUseIssues(
        parseNormalizedApplicationPackageJson(
          candidate.normalizedDefinitionBytes,
        ),
        projectionBinding(
          candidate.compiled,
          PROJECTION_FAMILY_IDS.operationCatalog,
        ).payload,
      );
      if (useIssues.length)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
          useIssues.join(' '),
        );
      const queryIssues = companyQueryIssues(
        parseNormalizedApplicationPackageJson(
          candidate.normalizedDefinitionBytes,
        ),
        parseNormalizedApplicationPackageJson(parent.normalizedDefinitionBytes),
      );
      if (queryIssues.length)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
          queryIssues.join(' '),
        );
      let additions: ReviewedAdditions = nothingAdded;
      if (upgrade?.answers.length) {
        additions = {
          ...nothingAdded,
          answers: {
            given: upgrade.answers,
            patchIds: active.chain.map((change) => change.patchId),
            changes: await this.#readPatches(context, active.chain),
            live: parseNormalizedApplicationPackageJson(
              parent.normalizedDefinitionBytes,
            ),
            result: parseNormalizedApplicationPackageJson(
              candidate.normalizedDefinitionBytes,
            ),
            shipped: {
              before: parseNormalizedApplicationPackageJson(
                (await this.#retainedBase(context, active))
                  .normalizedDefinitionBytes,
              ),
              after: parseNormalizedApplicationPackageJson(
                (await this.#loadRelease(context, upgrade.baseReleaseId))
                  .normalizedDefinitionBytes,
              ),
            },
          },
        };
      }
      if ('kind' in record) {
        const [patch] =
          record.kind === 'changeSet' || record.kind === 'guardMove'
            ? await this.#readPatches(context, [record])
            : [];
        additions = await this.#changeAdditions(
          context,
          active,
          record,
          patch,
          { parent, candidate },
        );
      }
      const compared = releaseDiffBinding(parent, candidate);
      if ('kind' in record && record.kind === 'saveWorkflow') {
        const [patch] = await this.#readPatches(context, [record]);
        if (patch?.kind !== 'saveWorkflow')
          throw new Error('Workflow patch is missing');
        const review = await this.#workflowReview(
          context,
          active.releaseId,
          patch.workflow,
        );
        additions = { ...additions, workflow: review };
        if (
          workflowReviewDecision(
            patchId,
            reviewedBinding(compared, additions).renderedDigest,
            active.pointer,
          ) !== reviewedDigest
        )
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_DRAFT_STALE',
            'Review the workflow source and sample runs before approving this change.',
          );
      }
      const binding = reviewedBinding(compared, additions);
      await assertExactSwapTriggerEnabled(admin);
      if (stage) {
        // STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review I1 and B2): the
        // worker verifies the candidate itself (an admission row the ERP
        // wrote proves nothing), builds the rows on the runtime login's reads
        // only, and inserts them through the verifier-only definer function,
        // which re-checks the upgrade, the live base and the staged storage.
        const { verifier } = staging;
        const onVerifier =
          staging.call ??
          (<R extends pg.QueryResultRow>(
            sql: string,
            values: readonly unknown[],
          ) => {
            if (!verifier)
              throw new Error(
                'staging an upgrade needs the staff worker verifier login',
              );
            return withActivationVerifierTransaction(
              verifier,
              context,
              async (client) =>
                (
                  await client.query<R>(sql, [
                    context.tenantId,
                    context.environmentId,
                    ...values,
                  ])
                ).rows,
            );
          });
        const admitHere = () =>
          admitReleaseVerifiedHere(
            admin,
            this.connection.runtimePool,
            context,
            identity,
            candidate,
            this.options.providerErrorMappings ?? [],
            this.options.writeInvariants,
            this.options.capabilityOperationExecutorFactories ?? [],
            lockedConnectionAsPool(admin),
            this.#evidenceWitness(onVerifier, identity.releaseId),
          ).catch((error: unknown) => {
            if (error instanceof LogicBlockReleaseRefusal)
              throw new CustomizationServiceRefusal(
                'CUSTOMIZE_LOGIC_BLOCK_EXAMPLE_FAILED',
                error.message,
              );
            if (
              error instanceof ReleaseVerificationIntegrityError &&
              error.code === 'VERIFICATION_EVIDENCE_NOT_REPRODUCED'
            )
              throw new CustomizationServiceRefusal(
                'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                'its stored verification evidence is not the evidence the staff worker produced',
              );
            // PUBLISH-RETRY-1: as at every other admission call.
            throw leadWithVerificationSentence(error);
          });
        const rows: Record<string, Readonly<Record<string, unknown>>> = {};
        const collect: PreparationRowWriter = async (row, values) => {
          rows[row] = values;
        };
        const preparationId = randomUUID() as MintedUuid;
        let generationId: string | undefined;
        try {
          let prepared:
            | Awaited<ReturnType<PostgresModuleStorageMaterializer['prepare']>>
            | undefined;
          // STAFF-APPROVAL-MERGE-1 (review B1, ruling 2): the upgrade
          // inserter's refusals known now (another plan waiting for a
          // decision included) are asked before anything is staged.
          const preCheck = async (storage: boolean) => {
            const [asked] = await onVerifier<{ refusal: string | null }>(
              'SELECT platform.staff_preparation_refusal($1,$2,NULL,NULL,$3,$4) AS refusal',
              [upgrade!.upgradeId, storage],
            );
            if (
              staging.insert &&
              asked?.refusal === 'STAFF_UPGRADE_ANOTHER_REVIEW_PENDING'
            )
              throw new StoragePlaceTaken();
            if (asked?.refusal)
              throw (
                upgradeInsertRefusal(asked.refusal) ??
                new Error('the upgrade pre-check returned ' + asked.refusal)
              );
          };
          if (storageElements(candidate.compiled).length === 0) {
            await preCheck(false);
            await admitHere();
          } else {
            // OWNER-SEAT-3 review M3: storage an earlier staging of this
            // upgrade prepared and never named in a preparation is retired
            // first (under this release-scope lock no other staging runs).
            await this.#retireOrphanUpgradeStorage(
              admin,
              context,
              active.releaseId,
              upgrade!.candidateReleaseId,
            );
            // What was put up of it before, and nobody approved, makes room.
            if (staging.insert)
              await this.#upgradeStepsAside(admin, context, active.releaseId);
            await preCheck(true);
            generationId = randomUUID();
            if (staging.progress) staging.progress.storagePrepared = true;
            prepared = (
              await this.#prepareStorage(
                context,
                identity,
                preparationId,
                generationId,
              )
            ).prepared;
            await this.options.afterStagedStorage?.();
            await admitHere();
          }
          await withTrustedRequestTransaction(
            this.connection.runtimePool,
            context,
            (client) =>
              prepared
                ? insertModuleReleasePreparation(
                    client,
                    context,
                    active.pointer,
                    identity,
                    candidate.compiled,
                    prepared,
                    preparationId,
                    binding,
                    undefined,
                    undefined,
                    collect,
                  )
                : insertReleasePreparationWithoutStorageTransition(
                    client,
                    context,
                    active.pointer,
                    parent.compiled.releaseRoot,
                    identity,
                    candidate.compiled,
                    binding,
                    preparationId,
                    undefined,
                    undefined,
                    undefined,
                    collect,
                  ),
          );
          const made = [
            preparationRowJson(rows.receipt!),
            preparationRowJson(rows.preparation!),
          ] as const;
          const put = staging.insert
            ? staging.insert(...made).then((outcome) => {
                if (outcome !== 'PREPARED')
                  throw new Error('the answers were not put up: ' + outcome);
              })
            : onVerifier(
                'SELECT platform.staff_insert_upgrade_preparation($1,$2,$3,$4,$5)',
                [upgrade!.upgradeId, ...made],
              );
          await put.catch((error: unknown) => {
            throw (
              upgradeInsertRefusal(
                error instanceof Error ? error.message : '',
              ) ?? error
            );
          });
          await this.options.afterUpgradePreparationInserted?.();
        } catch (error) {
          // M3: storage this attempt prepared and no preparation names is
          // retired now, not left to grow one generation per pass. Review
          // M4: an insert that committed and whose reply was lost names it,
          // and that staged decision keeps its storage.
          if (generationId) {
            // An unreadable answer counts as named: the next attempt
            // retires it then if no preparation names it after all.
            const namedByPreparation = await admin
              .query(
                `SELECT 1 FROM platform.release_activation_preparations
                  WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`,
                [context.tenantId, context.environmentId, preparationId],
              )
              .then(
                (found) => (found.rowCount ?? 0) > 0,
                () => true,
              );
            if (!namedByPreparation)
              await this.#retireGeneration(generationId).catch(() => undefined);
          }
          throw error;
        }
        return { status: 'prepared' as const, preparationId };
      }
      const approver = await trustedContext(
        this.connection.identities.approver,
      );
      let activationAttemptId: MintedUuid;
      if (storageElements(candidate.compiled).length === 0) {
        await admit();
        activationAttemptId = await approveReleaseWithoutStorageTransition(
          this.connection.runtimePool,
          context,
          approver,
          active.pointer,
          parent.compiled.releaseRoot,
          identity,
          candidate.compiled,
          binding,
          undefined,
          undefined,
          upgrade?.upgradeId,
        );
      } else {
        // As at boot: the inert part of the plan (a new table) is prepared
        // first, so the candidate's verification scenarios run against it.
        const { prepared, preparationId } = await this.#prepareStorage(
          context,
          identity,
        );
        await admit();
        activationAttemptId = await approveModuleRelease(
          this.connection.runtimePool,
          context,
          approver,
          active.pointer,
          identity,
          candidate.compiled,
          prepared,
          preparationId,
          binding,
          undefined,
          upgrade?.upgradeId,
        );
      }
      const impact = await admin.query<{ count: number }>(
        `SELECT count(*)::integer AS count FROM platform.workflow_deferred_starts
          WHERE tenant_id=$1 AND environment_id=$2 AND pointer_id=$3 AND fence=$4
            AND disposition IN ('deferred','rate-limit-overflow')`,
        [
          context.tenantId,
          context.environmentId,
          active.pointer.pointerId,
          active.pointer.fence,
        ],
      );
      return Object.freeze({
        activationAttemptId,
        deferredStartsToDiscard: impact.rows[0]!.count,
        renderedDiff: binding.renderedText,
        status: 'approved' as const,
      });
    });
  }

  /**
   * Activates an approved change through the activation kernel's CAS, fence
   * and verification. A running server serves it from its next request.
   */
  async activate(patchId: string): Promise<ActivationOutcome> {
    // CREDIT-LIMIT-2: how many customers this going live touched in the end;
    // a later one, of the same release too, touches none.
    const context = await this.#context();
    const record = (await this.#patches(context)).find(
      (one) => one.patchId === patchId && one.kind === 'guardMove',
    );
    const [patch] = record ? await this.#readPatches(context, [record]) : [];
    const emptied = () =>
      withTrustedRequestTransaction(
        this.connection.runtimePool,
        context,
        (client) => emptiedBy(client, patch),
      );
    const before = patch ? await emptied() : null;
    const outcome = await this.#activate(patchId, null);
    await this.#prepareAgain();
    // It is live by now: a count that cannot be read is left out, no error.
    const many =
      patch && before === null ? await emptied().catch(() => null) : null;
    return many === null ? outcome : { ...outcome, notes: [emptiedNote(many)] };
  }

  /**
   * OWNER-ACTIVATION-1: the activation worker's entry. It resolves the change
   * an independently approved staff attempt reviewed and runs `activate` for
   * it with the approval pinned to that attempt, so every go-live check above
   * runs and a different or newer approval of the same change refuses.
   */
  async activateApprovedAttempt(
    activationAttemptId: string,
  ): Promise<ActivationOutcome> {
    const context = await this.#context();
    const found = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        client.query<{
          patch: MintedUuid | null;
          self_approved: boolean;
          sole_owner: boolean;
          step_back_by: string | null;
        }>(
          `SELECT coalesce(prep.staff_review_patch_id, a.customization_upgrade_id) AS patch,
                  (a.approving_human_id = a.initiating_human_id
                   OR a.approving_human_id::text IS NOT DISTINCT FROM patch.authored_by::text
                   OR a.approving_human_id::text IS NOT DISTINCT FROM upgrade.authored_by::text) AS self_approved,
                  (a.staff_own_approval IS NOT NULL AND (a.customization_upgrade_id IS NULL)
                   = (prep.staff_review_patch_id IS NOT NULL OR prep.staff_step_back_by IS NOT NULL)) AS sole_owner,
                  prep.staff_step_back_by::text AS step_back_by
             FROM platform.release_approvals a
             JOIN platform.release_activation_preparations prep USING (tenant_id, environment_id, preparation_id)
             LEFT JOIN platform.customization_patches patch
               ON patch.tenant_id = a.tenant_id AND patch.environment_id = a.environment_id
              AND patch.patch_id = prep.staff_review_patch_id
             LEFT JOIN platform.customization_upgrades upgrade
               ON upgrade.tenant_id = a.tenant_id AND upgrade.environment_id = a.environment_id
              AND upgrade.upgrade_id = a.customization_upgrade_id
            WHERE a.tenant_id = $1 AND a.environment_id = $2
              AND a.activation_attempt_id = $3::uuid AND a.staff_proof_id IS NOT NULL`,
          [context.tenantId, context.environmentId, activationAttemptId],
        ),
    );
    const { patch, step_back_by: asker } = found.rows[0] ?? {};
    if (!patch && !asker)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_APPROVED',
        'this attempt has no staff-approved change',
      );
    // OWNER-ACTIVATION-2 (L7): the approver is neither the release's maker nor
    // the change's author, here as well as in the worker's discovery.
    // HARDEN-1: nor an upgrade's own author, which can differ from the
    // candidate release's maker (an upgrade reuses a release already staged
    // for its root, whoever staged it).
    // SOLE-OWNER-APPROVAL-1: unless the database recorded it as the sole
    // owner's own approval of their design, or of a new version with their
    // design in it (0481); self_approved stays true.
    if (
      found.rows[0]!.self_approved !== false &&
      found.rows[0]!.sole_owner !== true
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_APPROVED',
        'this change was approved by its own author',
      );
    return asker
      ? this.#goBack(activationAttemptId as MintedUuid, asker)
      : this.#activate(patch!, activationAttemptId as MintedUuid);
  }

  /**
   * OWNER-ACTIVATION-2: the staff worker's repair pass. Entering the lock runs
   * the one repair every state change runs first: it proves the live pointer's
   * activation verified and sets every inventory scope to it, so a go-live cut
   * after verification but before the scope move is finished without waiting
   * for the next activation. It changes nothing else.
   */
  async reconcileServing(): Promise<void> {
    await this.#locked(async () => undefined);
  }

  async #activate(
    patchId: string,
    pinnedAttemptId: MintedUuid | null,
  ): Promise<ActivationOutcome> {
    return this.#locked(async (admin, context, active) => {
      const upgrade = (await this.#upgrades(context)).find(
        (entry) => entry.upgradeId === patchId,
      );
      const record = upgrade
        ? {
            resultingReleaseId: upgrade.candidateReleaseId,
            resultingRevisionId: upgrade.candidateRevisionId,
          }
        : await this.#patch(context, patchId);
      if (
        (upgrade &&
          active.releaseId === record.resultingReleaseId &&
          active.upgrade?.upgradeId === upgrade.upgradeId) ||
        (!upgrade &&
          active.chain.some((applied) => applied.patchId === patchId))
      ) {
        // Already live, and `#locked` has proved its activation verified and
        // set the scopes to it (review R2): a cut-off activation is finished.
        return Object.freeze({
          releaseId: record.resultingReleaseId,
          releaseRoot:
            'resultingReleaseRoot' in record
              ? record.resultingReleaseRoot
              : active.releaseRoot,
          status: 'activated' as const,
        });
      }
      const approval = await withTrustedRequestTransaction(
        this.connection.runtimePool,
        context,
        async (client) =>
          client.query<{
            activation_attempt_id: MintedUuid;
            preparation_id: MintedUuid;
            transition_plan_digest: Uint8Array | null;
          }>(
            `SELECT a.activation_attempt_id, a.preparation_id, a.transition_plan_digest
             FROM platform.release_approvals a
             LEFT JOIN platform.release_activation_preparations prep USING (tenant_id, environment_id, preparation_id)
            WHERE tenant_id = $1 AND environment_id = $2
              AND a.target_release_id = $3
              AND a.expected_pointer_id = $4
              AND a.expected_release_id IS NOT DISTINCT FROM $5
              AND a.expected_fence = $6
              AND a.customization_upgrade_id IS NOT DISTINCT FROM $7::uuid
              AND (prep.staff_review_patch_id IS NULL OR prep.staff_review_patch_id = $8::uuid)
              AND ($9::uuid IS NULL OR a.activation_attempt_id = $9::uuid)
              AND NOT a.customization_reconciliation_required
              AND a.expires_at > clock_timestamp()
            ORDER BY a.decided_at DESC
            LIMIT 1`,
            [
              context.tenantId,
              context.environmentId,
              record.resultingReleaseId,
              active.pointer.pointerId,
              active.pointer.releaseId,
              active.pointer.fence,
              upgrade?.upgradeId ?? null,
              patchId,
              pinnedAttemptId,
            ],
          ),
      );
      const approved = approval.rows[0];
      if (!approved) {
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_NOT_APPROVED',
          'this change has no current approval; approve it first',
        );
      }
      // SIGNIN-KINDS-1: a kind closed after it was approved does not go live.
      if (!upgrade) {
        const { rows } = await admin.query<{ closed: boolean }>(
          `SELECT NOT north_star_internal.staff_change_admitted(k.tenant_id,k.environment_id,k.channel,
                    convert_from(k.payload,'UTF8')::jsonb) AS closed
             FROM platform.release_activation_preparations p
             JOIN platform.customization_patches k ON (k.tenant_id,k.environment_id,k.patch_id)
               =(p.tenant_id,p.environment_id,p.staff_review_patch_id)
            WHERE (p.tenant_id,p.environment_id,p.preparation_id)=($1,$2,$3)`,
          [context.tenantId, context.environmentId, approved.preparation_id],
        );
        if (rows[0]?.closed)
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_NOT_APPROVED',
            'this kind of change was closed for staff review after it was approved',
          );
      }
      await this.#assertUpgradeBase(context, upgrade);
      // UPGRADE-REPAIR-1: an approval in the real sign-in makes nothing again,
      // so what was asked is asked once more here, of the company as it is now.
      if (
        upgrade &&
        answersNew(upgrade.answers, active.upgrade?.answers ?? []).length
      )
        await this.#reproduceUpgrade(context, active, upgrade);
      // The persisted candidate may have been approved by a previous host.
      const candidate = await this.#loadRelease(
        context,
        record.resultingReleaseId,
      );
      assertAgentOperationsPlannable(candidate);
      const live = await this.#loadRelease(context, active.releaseId);
      assertActivationLineageKept(live, candidate);
      if ('kind' in record && record.kind === 'declareLiveChange')
        await this.#assertEndingAuthor(
          context,
          active,
          record,
          live,
          candidate,
        );
      // STOP-1: before its storage is changed, for what a yes from before the
      // switch, or one that nobody could check, brings; the switch asks again.
      if (
        (
          await this.#faultsBrought(
            live.normalizedDefinitionBytes,
            candidate.normalizedDefinitionBytes,
            undefined,
            nobodyKnewAtTheStorage,
          )
        ).length
      )
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_SETUP_FAULT',
          setupStopWords.stopped,
        );
      // Before its storage is changed: the trigger of 0480 asks the same inside
      // the pointer write, when only this one approval could still go live.
      await this.#refuseUnderWay(
        context,
        active.releaseId,
        record.resultingReleaseId,
      );
      await assertNoStoredStructureCycle(
        this.connection.runtimePool,
        context,
        live,
        candidate,
      );
      if (approved.transition_plan_digest !== null) {
        const generation = await admin.query<{
          generation_id: string;
        }>(
          `SELECT generation_id
           FROM north_star_internal.module_storage_generations
          WHERE tenant_id = $1 AND environment_id = $2 AND preparation_id = $3`,
          [context.tenantId, context.environmentId, approved.preparation_id],
        );
        const generationId = generation.rows[0]?.generation_id;
        if (!generationId) {
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_NOT_APPROVED',
            'the approved storage change has no prepared plan; approve it again',
          );
        }
        const executed = await this.#materializer()
          .executeApprovedAttempt({
            activationAttemptId: approved.activation_attempt_id,
            context,
            coordinatorId: randomUUID() as MintedUuid,
            generationId,
          })
          .catch((error: unknown) => {
            if (
              error instanceof ModuleStorageMaterializationError &&
              error.reportIndex
            ) {
              const catalog = projectionBinding(
                candidate.compiled,
                PROJECTION_FAMILY_IDS.queryCatalog,
              ).payload as { groupedReports?: RegisteredReport[] };
              const labels = catalog.groupedReports
                ?.filter(
                  (report) => report.accessPath.index === error.reportIndex,
                )
                .map((report) => report.label);
              if (labels?.length)
                throw new ModuleStorageMaterializationError(
                  error.code,
                  labels.join(', ') + ': ' + error.message,
                  error.reportIndex,
                );
            }
            throw error;
          });
        if (executed.disposition !== 'READY_TO_SWAP') {
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ACTIVATION_DATABASE_BUSY',
            'Waiting for the database: a table this change needs is busy. Nothing was switched, and the approval stays. Make this change live again in a moment.',
          );
        }
      }
      // A report may reuse an index without any DDL in this attempt. Verify its
      // actual keys and readiness again after approval, before switching releases.
      if (
        'kind' in record &&
        (record.kind === 'addReportRevision' ||
          record.kind === 'addMeasureRevision' ||
          record.kind === 'declareLiveChange' ||
          record.kind === 'changeSet')
      ) {
        const [patch] = await this.#readPatches(context, [record]);
        const problem = await previewReportIndexes(
          admin,
          publishedReports(candidate, patch!),
          [],
        );
        if (problem)
          throw new CustomizationServiceRefusal(
            'REPORT_INDEX_UNAVAILABLE',
            problem,
          );
      }
      const desiredState = await this.#desiredState(
        context,
        record.resultingRevisionId,
      );
      await this.#assertActiveRestrictionRoles(admin, context, desiredState);
      if (this.options.localDemoIdentity) {
        await provisionLocalDemoReleaseAuthorization(
          admin,
          this.connection.identities,
          desiredState,
          this.options.capabilityOperationExecutorFactories ?? [],
        );
      }
      return this.#swap(
        admin,
        context,
        approved.activation_attempt_id,
        record.resultingReleaseId,
        'activated',
      );
    });
  }

  /**
   * One click: the active change is reversed to the release its activation
   * came from, through the reverse-transition policy. Storage stays: the rows
   * entered under the change are kept and return if it is activated again.
   */
  async rollback(
    expectedReleaseId?: string,
    expectedFence?: string,
    actor?: TrustedRequestContext,
  ): Promise<ActivationOutcome> {
    const context = await this.#context();
    // BATCH-250A (review M1): the person rolling back, for the holder check.
    const operator = await this.#context(actor);
    const outcome = await this.#atLivePointer(async (admin, pointer) => {
      if (
        (expectedReleaseId !== undefined &&
          expectedReleaseId !== pointer.releaseId) ||
        (expectedFence !== undefined && expectedFence !== String(pointer.fence))
      )
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_DRAFT_STALE',
          'The live release changed. Open Customize again before rolling back.',
        );
      const { live, back, reverse, target } = await this.#stepBack(
        admin,
        context,
        operator,
        pointer,
      );
      const attemptId = await approveReleaseWithoutStorageTransition(
        this.connection.runtimePool,
        context,
        await trustedContext(this.connection.identities.approver),
        pointer,
        live.compiled.releaseRoot,
        target,
        back.compiled,
        releaseDiffBinding(live, back, 'reverse'),
        reverse,
      );
      return this.#swap(
        admin,
        context,
        attemptId,
        target.releaseId,
        'rolledBack',
      );
    });
    await this.#prepareAgain();
    return outcome;
  }

  /** On the one connection that holds the release-scope lock, at a live pointer
   * whose activation is proved. The history behind it is not read: a step back is
   * the way out also where that cannot be made again. */
  #atLivePointer<T>(
    run: (
      admin: pg.PoolClient,
      pointer: { releaseId: MintedUuid; pointerId: MintedUuid; fence: number },
    ) => Promise<T>,
  ): Promise<T> {
    return withReleaseScopeLock(
      this.#full().adminPool,
      this.connection.identities.runtime,
      async (admin) =>
        run(admin, await this.#repair(admin, await this.#context())),
      this.#lockWait(),
    );
  }

  /**
   * The one step back from the live release, with all that refuses it: a store
   * without a sign-in presses it here, and in the real sign-in the staff worker asks
   * it when a step back is prepared and again when it goes live (ROAD-SIGNED-1).
   */
  async #stepBack(
    admin: pg.PoolClient,
    context: TrustedRequestContext,
    /** Whoever rolls back, or asked for it: they must hold what it opens. */
    operator: TrustedRequestContext,
    pointer: { releaseId: MintedUuid; pointerId: MintedUuid; fence: number },
  ) {
    const reverse = await this.#rollbackEdge(context, pointer);
    if (!reverse)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOTHING_TO_ROLL_BACK',
        'the live application has no customization to roll back',
      );
    const { targetReleaseId } = reverse;
    const back = await this.#loadRelease(context, targetReleaseId);
    assertAgentOperationsPlannable(back);
    const live = await this.#loadRelease(context, pointer.releaseId);
    assertStepBackLineageKept(live, back);
    // BATCH-250A (review M1): a rollback that stops giving permissions by
    // name only is an unmark, so the operator must hold them, as the
    // author of an unmark must (owner ruling 3).
    const opened = openedByName(
      parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
      parseNormalizedApplicationPackageJson(back.normalizedDefinitionBytes),
    );
    if (opened.length) {
      const missing = await withTrustedRequestTransaction(
        this.connection.runtimePool,
        operator,
        (client) =>
          undelegablePermission(
            client,
            operator,
            opened.map(({ permissionId }) => permissionId),
          ),
      );
      if (missing !== null)
        throw rollbackNotHeld(
          opened.find(({ permissionId }) => permissionId === missing)!,
        );
    }
    // UNIT-STOCK-2, RETURN-PART-2, PART-FOR-JOB-1: said here; the pointer write
    // asks again (0224, 0247, 0260).
    await this.#refuseStrandedUnits(
      admin,
      context,
      pointer.releaseId,
      targetReleaseId,
    );
    const unread = await this.#partReturnsUnread(
      admin,
      context,
      pointer.releaseId,
      targetReleaseId,
    );
    if (unread) throw unread;
    await assertStoredComputationsOnEmptyTables(admin, context, live, back);
    const target = await this.#identity(context, targetReleaseId);
    await assertExactSwapTriggerEnabled(admin);
    return { live, back, reverse, target };
  }

  /** ROAD-SIGNED-1: an approved step back goes live. Asked once more, of who asked. */
  async #goBack(
    activationAttemptId: MintedUuid,
    asker: string,
  ): Promise<ActivationOutcome> {
    const context = await this.#context();
    const operator = await trustedContext({
      tenantId: context.tenantId,
      environmentId: context.environmentId,
      principalId: asker,
    });
    const outcome = await this.#atLivePointer(async (admin, pointer) => {
      const { rows } = await admin.query<{ needs: string | null }>(
        `SELECT north_star_internal.staff_step_back_needs($1,$2,$3,a.expected_release_id,a.target_release_id) AS needs
           FROM platform.release_approvals a
          WHERE (a.tenant_id,a.environment_id,a.activation_attempt_id)=($1,$2,$4)
            AND (a.expected_pointer_id,a.expected_release_id,a.expected_fence)=($5,$6,$7)
            AND a.expires_at > clock_timestamp()`,
        [
          context.tenantId,
          context.environmentId,
          asker,
          activationAttemptId,
          pointer.pointerId,
          pointer.releaseId,
          pointer.fence,
        ],
      );
      if (!rows[0])
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_NOT_APPROVED',
          'this step back has no current approval; ask for it again',
        );
      const needs = rows[0].needs;
      if (needs)
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_NOT_APPROVED',
          `whoever asked for this step back may not any more: ${needs === 'OWNER_SEAT_REQUIRED' ? STEP_BACK_OWNER_ONLY : STEP_BACK_RIGHT_RETURNS}`,
        );
      const { target } = await this.#stepBack(
        admin,
        context,
        operator,
        pointer,
      );
      return this.#swap(
        admin,
        context,
        activationAttemptId,
        target.releaseId,
        'rolledBack',
      );
    });
    await this.#prepareAgain();
    return outcome;
  }

  async #rollbackEdge(
    context: TrustedRequestContext,
    pointer: { releaseId: MintedUuid; pointerId: MintedUuid; fence: number },
  ) {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{ previous_release_id: MintedUuid }>(
          `SELECT swap.previous_release_id FROM ${verifiedGenerationsSql} AS swap
           JOIN platform.active_release_pointers AS physical
             ON physical.tenant_id=swap.tenant_id AND physical.environment_id=swap.environment_id
            AND physical.pointer_id=swap.pointer_id AND physical.release_id=swap.activated_release_id AND physical.fence=swap.fence
           JOIN platform.tenant_releases AS release ON release.tenant_id=swap.tenant_id AND release.environment_id=swap.environment_id AND release.release_id=swap.activated_release_id
           JOIN platform.app_package_revisions AS revision ON revision.tenant_id=release.tenant_id AND revision.revision_id=release.app_package_revision_id
          WHERE swap.tenant_id=$1 AND swap.environment_id=$2 AND swap.pointer_id=$3 AND swap.activated_release_id=$4 AND swap.fence=$5
            AND revision.provenance='tenantAuthored' AND swap.previous_release_id IS NOT NULL`,
          [
            context.tenantId,
            context.environmentId,
            pointer.pointerId,
            pointer.releaseId,
            pointer.fence,
          ],
        );
        const predecessor = result.rows[0];
        if (!predecessor) return null;
        const edge = await authorizeReverseTransitionIfApplicable(
          client,
          context,
          {
            expectedPointerId: pointer.pointerId,
            expectedFence: pointer.fence,
            sourceReleaseId: pointer.releaseId,
            targetReleaseId: predecessor.previous_release_id,
          },
        );
        if (!edge)
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ROLLBACK_NOT_REVERSIBLE',
            'this release was restored by a rollback; rolling back past it is not supported',
          );
        return edge;
      },
    );
  }

  /**
   * The one shape every customization state change takes (review R1-R3): on
   * one admin connection holding the release-scope lock, first prove the live
   * release's activation verified and set the inventory scopes to it, then
   * read the live state and decide. Inside, admin work goes through the held
   * connection only; the admin pool may be exhausted by callers queued on the
   * same lock.
   */
  async #locked<T>(
    run: (
      admin: pg.PoolClient,
      context: TrustedRequestContext,
      active: ActiveState,
    ) => Promise<T>,
  ): Promise<T> {
    const context = await this.#context();
    // STAFF-DRAFTS-1: the ERP takes the same lock on its runtime login, only
    // around recording, and never repairs scopes (the worker does, each pass);
    // it refuses while the live pointer is unproven. Both sides wait for the
    // lock a bounded time (review R5), so a held lock never hangs them.
    if ('draftingOnly' in this.connection) {
      let entered = false;
      return withReleaseScopeLock(
        this.connection.runtimePool,
        this.connection.identities.runtime,
        async (client) => {
          entered = true;
          const pointer = await this.#provenPointer(context);
          const state = await this.#state(
            context,
            pointer.releaseId,
            String(pointer.fence + 1),
          );
          return run(client, context, { ...state, pointer });
        },
        { lockTimeoutMilliseconds: STAFF_DRAFT_LOCK_TIMEOUT_MILLISECONDS },
      ).catch((error: unknown) => {
        // GO-LIVE-WAIT-1: only the wait for this lock is named so; a lock
        // timeout inside the work keeps its own error.
        if (
          !entered &&
          error instanceof Error &&
          'code' in error &&
          error.code === '55P03'
        )
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_RELEASE_BUSY',
            STAFF_RELEASE_BUSY,
          );
        throw error;
      });
    }
    return withReleaseScopeLock(
      this.#full().adminPool,
      this.connection.identities.runtime,
      async (admin) => {
        const pointer = await this.#repair(admin, context);
        const state = await this.#state(
          context,
          pointer.releaseId,
          String(pointer.fence + 1),
        );
        return run(admin, context, { ...state, pointer });
      },
      this.#lockWait(),
    );
  }

  /** STAFF-DRAFTS-1: the drafting-only read of #repair, without its write. */
  async #provenPointer(context: TrustedRequestContext) {
    const observed = await readPointer(this.connection.runtimePool, context);
    if (!observed.releaseId)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_STARTED',
        'there is no live release',
      );
    if (await unprovenLivePointer(this.connection.runtimePool, context))
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_ACTIVATION_UNVERIFIED',
        'A change is still going live. Try again in a minute.',
      );
    return { ...observed, releaseId: observed.releaseId };
  }

  /**
   * Refuses unless the activation that put the live pointer where it is
   * verified (the kernel commits the swap before it verifies, so a cut
   * between them leaves an unverified pointer); then sets every inventory
   * scope to the live release. A retry after any cut lands here first.
   */
  async #repair(admin: pg.PoolClient, context: TrustedRequestContext) {
    const observed = await readPointer(this.connection.runtimePool, context);
    if (!observed.releaseId)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_STARTED',
        'there is no live release',
      );
    const pointer = { ...observed, releaseId: observed.releaseId };
    if (
      !(await reconcileInventoryScopeToPointer(
        admin,
        this.connection.identities.runtime,
        pointer,
      ))
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_ACTIVATION_UNVERIFIED',
        'the verified pointer changed during reconciliation',
      );
    return pointer;
  }

  /** RETURN-PART-2: returns of a part the release `next` would read as whole
   * slips, returns to a supplier whose credit it would no longer show
   * (BATCH-258) and holds of what arrived that it could not let go
   * (PART-FOR-JOB-1); the refusal to go there, or null. Under the
   * release-scope lock it reads through the held connection: callers waiting
   * for that lock may have the whole pool. */
  async #partReturnsUnread(
    admin: Pick<pg.PoolClient, 'query'>,
    context: TrustedRequestContext,
    live: MintedUuid,
    next: MintedUuid,
  ): Promise<CustomizationServiceRefusal | null> {
    const { rows } = await admin.query<{
      confirmed: string;
      waiting: string;
      entering: boolean;
      credits: string;
      holds: string;
      records: string;
    }>(
      `SELECT p.confirmed::text, p.waiting::text, p.entering,
              north_star_internal.supplier_credits_stranded($1,$2,$4)::text AS credits,
              a.holds::text, a.records::text
         FROM north_star_internal.part_returns_unread($1,$2,$3,$4) p,
              north_star_internal.arrival_holds_stranded($1,$2,$3,$4) a`,
      [context.tenantId, context.environmentId, live, next],
    );
    const { confirmed, waiting, entering, credits, holds, records } = rows[0]!;
    return (
      partReturnsRefusal(Number(confirmed), Number(waiting), entering) ??
      creditsWaitingRefusal(Number(credits)) ??
      arrivalsHeldRefusal(Number(holds), Number(records))
    );
  }

  /** UNIT-STOCK-2: said before anyone approves; the pointer write asks again
   * for every activation and rollback (0224). */
  async #refuseStrandedUnits(
    admin: pg.PoolClient,
    context: TrustedRequestContext,
    live: MintedUuid,
    next: MintedUuid,
  ) {
    const { rows } = await admin.query<{ units: string }>(
      'SELECT north_star_internal.booking_stock_stranded($1,$2,$3,$4)::text AS units',
      [context.tenantId, context.environmentId, live, next],
    );
    if (Number(rows[0]!.units) > 0) throw stockUnitsOutRefusal(rows[0]!.units);
  }

  /** UPGRADE-REPAIR-1: what this release would leave open, and whether it is
   * refused for it (0480), on the login that every reader of Customize has. */
  #underWayBefore(
    context: TrustedRequestContext,
    live: MintedUuid,
    next: readonly MintedUuid[],
  ) {
    return underWayBefore(
      this.connection.runtimePool,
      context,
      next,
      async () =>
        partsThatRun(
          parseNormalizedApplicationPackageJson(
            (await this.#loadRelease(context, live)).normalizedDefinitionBytes,
          ),
        ),
    );
  }

  async #refuseUnderWay(
    context: TrustedRequestContext,
    live: MintedUuid,
    next: MintedUuid,
  ) {
    const open = (await this.#underWayBefore(context, live, [next])).get(next);
    if (open?.refused) throw underWayRefusal(open.says.join(' '));
  }

  /**
   * Swap, re-read the pointer and reconcile the inventory scopes to it, inside
   * `#locked` and through its connection: a concurrent swap waits, so a scope
   * is never set to a root another swap has already replaced (review F1).
   */
  async #swap(
    admin: pg.PoolClient,
    context: TrustedRequestContext,
    activationAttemptId: MintedUuid,
    expectedReleaseId: MintedUuid,
    status: ActivationOutcome['status'],
  ): Promise<ActivationOutcome> {
    // ADR-0094 gaps b and c: the kernel checks committed rows inside its swap
    // transaction for every caller (X12 fix round 2); an approval or a
    // rollback past a changed stored computation over live rows refuses here.
    const kernel =
      this.options.activationKernel?.(this.connection.runtimePool) ??
      new PostgresReleaseActivationService(this.connection.runtimePool, {
        setUpStop: this.#stop,
      });
    const system = await trustedContext(this.connection.identities.system);
    // WRITE-FENCE-1 ruling A8: a swap that waited past its lock timeout for
    // in-flight changes comes back RECONCILING (retryable, nothing swapped).
    // Retry the SAME attempt with backoff; the kernel's durable age alarm
    // stays the operator's signal if it never settles.
    const activate = () =>
      activateWithExactSwapTrigger(
        admin,
        kernel,
        system,
        activationAttemptId,
      ).catch(refuseOnLiveRows);
    let activated = await activate();
    const backoff = SWAP_RETRY_BACKOFF_MILLISECONDS.values();
    while (activated.status === 'RECONCILING' && activated.retryable) {
      // The lost reply may belong to either commit. Only resubmit the swap
      // after its attempt lock and receipts prove that it did not commit.
      const evidence = await kernel
        .readSwapEvidence(system, { activationAttemptId })
        .catch(() => 'UNREADABLE' as const);
      if (typeof evidence !== 'string') {
        if (evidence.status !== 'SWAPPED_VERIFIED')
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ACTIVATION_UNVERIFIED',
            'The current swap requires verification or recovery.',
          );
        activated = evidence;
        break;
      }
      const delay = backoff.next();
      if (delay.done) {
        if (evidence === 'NOT_SWAPPED')
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_ACTIVATION_WAITING',
            'Waiting for in-flight changes to finish. Nothing was switched yet; activate this change again in a moment.',
          );
        throw new CustomizationServiceRefusal(
          'CUSTOMIZE_ACTIVATION_UNCONFIRMED',
          'We could not confirm whether the switch happened; checking again. Activate this change again in a moment to see its outcome.',
        );
      }
      await new Promise((resolve) => setTimeout(resolve, delay.value));
      if (evidence === 'NOT_SWAPPED') activated = await activate();
    }
    if (activated.status !== 'SWAPPED_VERIFIED') {
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_ACTIVATION_FAILED',
        `activation did not verify: ${activated.status}`,
      );
    }
    const pointer = await readPointer(this.connection.runtimePool, context);
    if (
      pointer.releaseId !== expectedReleaseId ||
      activated.releaseId !== expectedReleaseId ||
      pointer.pointerId !== activated.pointerId ||
      pointer.fence !== activated.fence
    ) {
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_ACTIVATION_FAILED',
        'the verified activation no longer names the current generation',
      );
    }
    await this.options.afterSwapBeforeScope?.();
    const releaseRoot = await reconcileInventoryScopeToPointer(
      admin,
      this.connection.identities.runtime,
      pointer,
    );
    if (!releaseRoot)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_ACTIVATION_UNVERIFIED',
        'the verified pointer changed during reconciliation',
      );
    return Object.freeze({
      releaseId: expectedReleaseId,
      releaseRoot,
      status,
    });
  }

  async #releaseIdForRoot(
    context: TrustedRequestContext,
    releaseRoot: string,
  ): Promise<MintedUuid | null> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{ release_id: MintedUuid }>(
          `SELECT release_id FROM platform.tenant_releases
            WHERE tenant_id = $1 AND environment_id = $2 AND content_hash = $3
            ORDER BY created_at LIMIT 1`,
          [context.tenantId, context.environmentId, releaseRoot],
        );
        return result.rows[0]?.release_id ?? null;
      },
    );
  }

  /**
   * WRITTEN-AT-APPLY-1: the live release, where every next change starts. Its
   * changes were proved when each was approved and are not made again, or a
   * word we changed since would lock the company out. `#state` found that its
   * root and its changes are the approved ones; `#loadRelease` that every
   * stored byte is what that root names.
   */
  async #live(
    context: TrustedRequestContext,
    state: ReleaseState,
  ): Promise<ParsedRelease> {
    const live = await this.#loadRelease(context, state.releaseId);
    if (live.compiled.releaseRoot !== state.releaseRoot)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'the live release changed while it was read',
      );
    return live;
  }

  /**
   * A recorded draft made once more on the live release, in the isolated
   * worker, and compared with the release recorded for it (ADR-0013). Only
   * this draft is refused when our code gives another result by now.
   */
  async #reproduce(
    context: TrustedRequestContext,
    state: ReleaseState,
    record: PatchRecord,
    /**
     * BATCH-247A (PUBLISH-SET-1 x SHARED-RECORD-TYPE-1): also build the
     * change set's member sections, so a reloaded draft shows what the
     * draft page showed.
     */
    changeSetPreview = false,
  ): Promise<{
    readonly candidate: ParsedRelease;
    readonly parent: ParsedRelease;
    readonly changeSet?: ChangeSetPreview;
  }> {
    const parent = await this.#live(context, state);
    const [change] = await this.#readPatches(context, [record]);
    if (
      change?.kind === 'declareLiveChange' &&
      !(await reproducesLiveChange(
        change,
        parseNormalizedApplicationPackageJson(parent.normalizedDefinitionBytes),
        async (sent) => {
          const result = await this.#workOutEnding(
            context,
            state,
            sent,
            record.channel === 'conversationalAi' || isStaffRequest(context),
          );
          return result.status === 'worked' ? result.patch : null;
        },
      ))
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'The change to end no longer has the same effect as when it was saved. Draft it again.',
      );
    const made = await this.#compileNext(context, state, parent, change!, {
      changeSetPreview,
      recorded: {
        record,
        // ADR-0047 §5: at the profile its own release was compiled at.
        profile: (
          await this.#recordedProfiles(context, [record.resultingReleaseId])
        )[0]!,
      },
    });
    if (made.status !== 'compiled')
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        made.message,
      );
    const step = made.steps.at(-1);
    if (step?.release.releaseRoot !== record.resultingReleaseRoot)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        `This change no longer gives the result it was saved with (${record.patchId}). Draft it again.`,
      );
    const candidate = parseSerializedRelease(step.release);
    if (change?.kind === 'declareLiveChange')
      await this.#assertEndingAuthor(
        context,
        state,
        record,
        parent,
        candidate,
        change,
      );
    return {
      candidate,
      parent,
      ...(step.changeSet && { changeSet: step.changeSet }),
    };
  }

  /** Review both sides for closed kinds. Only what the ending puts back
   * has to pass as a new draft. A previous revision can resurface even while
   * its original position in the chain is unchanged. */
  async #affectedEnding(
    context: TrustedRequestContext,
    state: ReleaseState,
    ending: LiveChange,
    parent: ParsedRelease,
    candidate: ParsedRelease,
  ) {
    const revisions = returningRevisions(
      parseNormalizedApplicationPackageJson(parent.normalizedDefinitionBytes),
      parseNormalizedApplicationPackageJson(
        candidate.normalizedDefinitionBytes,
      ),
    );
    if (!revisions) return null;
    const members = endingMembers(
      await this.#readPatches(context, state.chain),
      state.chain.map(({ patchId }) => patchId),
      state.upgrade?.answers ?? [],
      ending,
    );
    return {
      // An import may be generated by another form, such as a budget.
      // Its actual step is checked on the candidate by the part gate.
      // Synthetic selectors only ask the draft check to inspect its pages.
      examined: [
        ...members.examined,
        ...revisions.filter((member) => member.kind !== 'declareFileImport'),
      ],
      applied: [
        ...members.applied.filter(
          ({ kind }) =>
            kind !== 'saveWorkflow' &&
            kind !== 'saveLogicBlock' &&
            kind !== 'addPopupActionRevision',
        ),
        ...revisions,
      ],
    };
  }

  async #endingProblem(
    author: TrustedRequestContext,
    active: ActiveState,
    ending: LiveChange,
    parent: ParsedRelease,
    candidate: ParsedRelease,
    noCompanyRule: boolean,
  ): Promise<Exclude<DraftOutcome, { status: 'drafted' }> | null> {
    const members = await this.#affectedEnding(
      author,
      active,
      ending,
      parent,
      candidate,
    );
    if (
      !members ||
      (noCompanyRule && members.examined.some(touchesCompanyRule))
    )
      return {
        status: 'refused',
        code: 'CUSTOMIZE_LIVE_CHANGE_INVALID',
        message: 'A change that would come back cannot be checked here.',
      };
    const normalized = parseNormalizedApplicationPackageJson(
      candidate.normalizedDefinitionBytes,
    );
    for (const member of members.applied) {
      // A credit limit carries money and needs a fresh count before review.
      // The live-change form has no such answer.
      if (member.kind === 'guardMove' && member.requires.kind === 'creditLimit')
        return {
          status: 'refused',
          code: 'CUSTOMIZE_LIVE_CHANGE_INVALID',
          message:
            'Set the credit limit in a new change so the accounts can be counted again.',
        };
      const problem = await this.#savedChangeProblem(
        author,
        parent,
        candidate,
        normalized,
        member,
      );
      if (problem) return problem;
      if (
        member.kind !== 'saveWorkflow' &&
        member.kind !== 'saveLogicBlock' &&
        member.kind !== 'addPopupActionRevision' &&
        member.kind !== 'narrowPermission' &&
        member.kind !== 'unNarrowPermission'
      )
        continue;
      const admitted = await this.#admitChange(author, active, member);
      if (admitted.status !== 'admitted') return admitted;
      if (canonicalize(admitted.change) !== canonicalize(member))
        return {
          status: 'refused',
          code: 'CUSTOMIZE_LIVE_CHANGE_INVALID',
          message:
            'A calculation that would come back differs from what its code now produces.',
        };
    }
    return null;
  }

  /** Review and activation can be requested by a different person. Recheck
   * the saved author's current grants, never the worker's or approver's. */
  async #assertEndingAuthor(
    context: TrustedRequestContext,
    state: ReleaseState,
    record: PatchRecord,
    live: ParsedRelease,
    candidate: ParsedRelease,
    change?: LiveChange,
  ): Promise<void> {
    const rights = restoredRights(
      parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
      parseNormalizedApplicationPackageJson(
        candidate.normalizedDefinitionBytes,
      ),
    );
    if (rights && !this.options.reviewLiveRights)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_APPROVED',
        'Restoring permissions through an earlier change is closed.',
      );
    const { tenantId, environmentId } = context;
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ authored_by: string }>(
          `SELECT authored_by FROM platform.customization_patches
          WHERE (tenant_id,environment_id,patch_id,resulting_release_id)=($1,$2,$3,$4)
            AND patch_kind='declareLiveChange'`,
          [tenantId, environmentId, record.patchId, record.resultingReleaseId],
        ),
    );
    if (!rows[0])
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'The author of the change could not be checked.',
      );
    const author = await trustedContext({
      tenantId,
      environmentId,
      principalId: rows[0].authored_by,
    });
    const stored = change ?? (await this.#readPatches(context, [record]))[0];
    const active = await this.#active(context);
    if (
      stored?.kind !== 'declareLiveChange' ||
      active.releaseId !== state.releaseId ||
      active.revisionId !== record.parentRevisionId
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'The live design changed. Review the change again.',
      );
    const problem = await this.#endingProblem(
      author,
      active,
      stored,
      live,
      candidate,
      record.channel === 'conversationalAi' || isStaffRequest(context),
    );
    if (problem)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_APPROVED',
        problem.message,
      );
    if (!rights) return;
    const why = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      author,
      (client) => restoredRightsProblem(client, author, rights),
    );
    if (why)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_ROLE_NOT_DELEGABLE',
        why,
      );
  }

  /** What was asked because a role was in nobody's hands is asked no more once
   * it is in use again: whoever answered knew nothing of that. */
  #stillAsked(
    state: ReleaseState,
    patches: readonly CustomizationPatch[],
    answers: readonly UpgradeAnswer[],
    roles: readonly string[],
  ): boolean {
    const live = state.upgrade?.answers ?? [];
    const standing = standingMembers(
      patches,
      state.chain.map(({ patchId }) => patchId),
      live,
    );
    return answersNew(answers, live).every((one) => {
      const at = state.chain.findIndex(
        ({ patchId }) => patchId === one.patchId,
      );
      const { roleKey } = (standing[at]?.[one.member] ?? {}) as {
        readonly roleKey?: string;
      };
      return !(
        roleKey !== undefined &&
        roles.includes(roleKey) &&
        one.findings.some(
          ({ subject }) => hiddenSubject(subject) === hiddenSubject(roleKey),
        )
      );
    });
  }

  /** A prepared platform upgrade made once more: the live design's changes on
   * the new base, compared with the release that was prepared. */
  async #reproduceUpgrade(
    context: TrustedRequestContext,
    state: ReleaseState,
    upgrade: UpgradeRecord,
  ): Promise<{
    readonly candidate: ParsedRelease;
    readonly parent: ParsedRelease;
  }> {
    if (
      canonicalize(state.chain.map((record) => record.patchId)) !==
      canonicalize(upgrade.patchIds)
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'the upgrade patch chain differs from its source release',
      );
    const live = state.upgrade?.answers ?? [];
    // The upgrade before it was answered, and its answers hold on.
    if (!carriesOn(live, upgrade.answers))
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'the upgrade does not carry the answers of the version that is live',
      );
    const parent = await this.#live(context, state);
    const base = await this.#loadRelease(context, upgrade.baseReleaseId);
    const patches = await this.#readPatches(context, state.chain);
    const roles =
      answersNew(upgrade.answers, live).length > 0
        ? await activeRoleKeys(this.#full().adminPool, context)
        : undefined;
    if (roles && !this.#stillAsked(state, patches, upgrade.answers, roles))
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_ANSWER_NOT_ASKED',
        OTHERWISE_ASKED,
      );
    const replay = await this.#replayUpgrade(
      context,
      state.chain,
      patches,
      base,
      parent,
      {
        retained: await this.#retainedBase(context, state),
        answers: {
          live,
          all: upgrade.answers,
        },
        // Which roles there are is only asked where it was asked of a person.
        ...(roles && { activeRoleKeys: roles }),
        recorded: {
          acknowledgement: upgrade.compilerAcknowledgement,
          profile: (
            await this.#recordedProfiles(context, [upgrade.candidateReleaseId])
          )[0]!,
        },
      },
    );
    if (replay.status !== 'compiled')
      throw roles
        ? new CustomizationServiceRefusal(
            'CUSTOMIZE_ANSWER_NOT_ASKED',
            OTHERWISE_ASKED,
          )
        : new CustomizationServiceRefusal(
            'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
            replay.message,
          );
    const candidate = parseSerializedRelease(replay.steps[0]!.release);
    if (
      candidate.compiled.releaseRoot !==
      (await this.#root(context, upgrade.candidateReleaseId))
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'the platform upgrade no longer gives the result that was prepared; it is prepared again when the application starts',
      );
    return { parent, candidate };
  }

  /** Read the immutable package and artifacts for an exact, scoped release. */
  /**
   * The checked-in lineage, parsed once per service (LEARN-1 S2 review item
   * 8): the same release objects every request, so the guide's definition
   * cache (keyed by the definition bytes) hits instead of re-parsing.
   */
  #checkedInLineage: ReturnType<typeof parseCompiledApplication> | undefined;
  #checkedIn(): ReturnType<typeof parseCompiledApplication> {
    this.#checkedInLineage ??= parseCompiledApplication(
      this.options.compiledApplication,
    );
    return this.#checkedInLineage;
  }

  async #loadRelease(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
  ): Promise<ParsedRelease> {
    const root = await this.#root(context, releaseId);
    const parsed = this.#checkedIn();
    const checkedIn = [parsed.bootstrap, ...parsed.applications].find(
      (release) => release.compiled.releaseRoot === root,
    );
    if (checkedIn) return checkedIn;
    const stored = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const metadata = await client.query<{
          tenant_id: string;
          environment_id: string;
          desired_state: Buffer;
          design_digest: string;
          compiler_attestation_digest: string;
        }>(
          `SELECT release.tenant_id, release.environment_id, revision.desired_state,
                  revision.content_hash AS design_digest, release.compiler_attestation_digest
           FROM platform.tenant_releases AS release
           JOIN platform.app_package_revisions AS revision
             ON revision.tenant_id = release.tenant_id AND revision.revision_id = release.app_package_revision_id
          WHERE release.tenant_id = $1 AND release.environment_id = $2 AND release.release_id = $3`,
          [context.tenantId, context.environmentId, releaseId],
        );
        const artifacts = await client.query<{
          artifact_kind: ContentAddressedArtifact['artifactKind'];
          content_hash: string;
          domain_tag: string;
          media_type: ContentAddressedArtifact['mediaType'];
          canonical_bytes: Buffer;
        }>('SELECT * FROM platform.read_tenant_release_artifacts($1)', [
          releaseId,
        ]);
        return { metadata: metadata.rows[0], artifacts: artifacts.rows };
      },
    );
    if (!stored.metadata) {
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'the recorded release is missing',
      );
    }
    const artifacts: ContentAddressedArtifact[] = stored.artifacts.map(
      (artifact) => ({
        artifactKind: artifact.artifact_kind,
        contentHash: artifact.content_hash,
        domainTag: artifact.domain_tag,
        mediaType: artifact.media_type,
        canonicalBytes: artifact.canonical_bytes,
        kind: 'contentAddressedArtifact',
      }),
    );
    // WRITTEN-AT-APPLY-1: the next change starts from this very release, so
    // each load proves that it is still the one that was stored.
    const proof = proveStoredRelease(context, {
      tenantId: stored.metadata.tenant_id,
      environmentId: stored.metadata.environment_id,
      root,
      attestationDigest: stored.metadata.compiler_attestation_digest,
      design: stored.metadata.desired_state,
      designDigest: stored.metadata.design_digest,
      artifacts,
    });
    if (proof.status === 'altered')
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        proof.message,
      );
    const { attestation, manifest: releaseManifest } = proof;
    return {
      normalizedDefinitionBytes: stored.metadata.desired_state,
      compiled: {
        attestation,
        bundle: {
          artifacts,
          releaseManifest,
          releaseManifestBytes: proof.manifestBytes,
          outputProtocolVersion: releaseManifest.outputProtocolVersion,
          nodeContracts: [],
          kind: 'compiledReleaseBundle',
        },
        stagedArtifacts: artifacts,
        status: 'compiled',
        diagnostics: [],
        releaseRoot: root,
      },
    };
  }

  async #patch(
    context: TrustedRequestContext,
    patchId: string,
  ): Promise<PatchRecord> {
    const record = (await this.#patches(context)).find(
      (candidate) => candidate.patchId === patchId,
    );
    if (!record) {
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_CHANGE_NOT_FOUND',
        `no recorded change ${patchId}`,
      );
    }
    return record;
  }

  /**
   * PUBLISH-RETRY-1: the probe records a killed check of `releaseId` left
   * live, proven by change documents (`ownLeftoverRecordIds`); the check runs
   * as this context, as `ensureReleaseAdmitted` does.
   */
  #ownLeftovers(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
  ): Promise<ReadonlyMap<string, readonly string[]>> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) => ownLeftoverRecordIds(client, context, releaseId),
    );
  }

  async #identity(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
  ): Promise<PersistedReleaseIdentity> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{
          app_package_revision_id: MintedUuid;
          verification_evidence_id: MintedUuid;
        }>(
          `SELECT app_package_revision_id, verification_evidence_id
             FROM platform.tenant_releases
            WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $3`,
          [context.tenantId, context.environmentId, releaseId],
        );
        const row = result.rows[0];
        if (!row) {
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_CHANGE_NOT_FOUND',
            `release ${releaseId} is not visible`,
          );
        }
        return Object.freeze({
          evidenceId: row.verification_evidence_id,
          releaseId,
          revisionId: row.app_package_revision_id,
        });
      },
    );
  }

  /** The compiler-semantic profile each recorded release was compiled at, in order. */
  async #recordedProfiles(
    context: TrustedRequestContext,
    releaseIds: readonly MintedUuid[],
  ): Promise<CompilerSemanticProfileVersion[]> {
    if (releaseIds.length === 0) return [];
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{
          profile: string;
          release_id: string;
        }>(
          `SELECT release_id::text AS release_id,
                  compiler_semantic_profile_version AS profile
             FROM platform.tenant_releases
            WHERE tenant_id = $1 AND environment_id = $2
              AND release_id = ANY($3::uuid[])`,
          [context.tenantId, context.environmentId, [...releaseIds]],
        );
        const byId = new Map(
          result.rows.map((row) => [row.release_id, row.profile] as const),
        );
        return releaseIds.map((releaseId) => {
          const profile = byId.get(String(releaseId));
          if (
            !profile ||
            !(
              SUPPORTED_COMPILER_SEMANTIC_PROFILE_VERSIONS as readonly string[]
            ).includes(profile)
          )
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
              `the recorded release ${String(releaseId)} names no readable compiler-semantic profile`,
            );
          return profile as CompilerSemanticProfileVersion;
        });
      },
    );
  }

  async #root(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
  ): Promise<string> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{ content_hash: string }>(
          `SELECT content_hash FROM platform.tenant_releases
            WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $3`,
          [context.tenantId, context.environmentId, releaseId],
        );
        return result.rows[0]?.content_hash ?? '';
      },
    );
  }

  async #desiredState(
    context: TrustedRequestContext,
    revisionId: MintedUuid,
  ): Promise<Uint8Array> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{
          desired_state: Uint8Array;
          content_hash: string;
        }>(
          `SELECT desired_state, content_hash FROM platform.app_package_revisions
            WHERE tenant_id = $1 AND revision_id = $2`,
          [context.tenantId, revisionId],
        );
        const { desired_state, content_hash } = result.rows[0]!;
        if (designDigestOf(desired_state) !== content_hash)
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
            `the stored design ${String(revisionId)} was altered`,
          );
        return new Uint8Array(desired_state);
      },
    );
  }

  /**
   * NUMBER-OWN-1: what stands in the fields a change starts to number. The
   * first number the approver reads is the next one, so a start at or below a
   * number that is there already is refused in words; values in another form
   * are counted, for the approver to read. The column may stand from a release
   * that was rolled back, so the table is asked, not the live design; numbers
   * typed later only move the next one up.
   */
  async #numbersInUse(
    context: TrustedRequestContext,
    live: { readonly normalizedDefinitionBytes: Uint8Array },
    candidate: Pick<ParsedRelease, 'compiled' | 'normalizedDefinitionBytes'>,
  ): Promise<{
    readonly problem: string | null;
    readonly notCounted: ReadonlyMap<string, number>;
  }> {
    const added = changedNumberings(
      parseNormalizedApplicationPackageJson(live.normalizedDefinitionBytes),
      parseNormalizedApplicationPackageJson(
        candidate.normalizedDefinitionBytes,
      ),
    );
    const notCounted = new Map<string, number>();
    if (added.length === 0) return { problem: null, notCounted };
    const storage = projectionBinding(
      candidate.compiled,
      PROJECTION_FAMILY_IDS.storageTarget,
    ).payload as StorageTargetPayloadV1;
    for (const { entityId, fieldId, label, numbering } of added) {
      const there = await withTrustedRequestTransaction(
        this.connection.runtimePool,
        context,
        (client) =>
          numbersThere(client, storage, entityId, fieldId, numbering.prefix),
      );
      const problem = startProblem(
        label,
        numbering,
        there.highest,
        there.severalCompanies,
        there.writtenOver,
      );
      if (problem) return { problem, notCounted };
      if (there.notCounted > 0)
        notCounted.set(countKey(entityId, numbering.onMoves), there.notCounted);
      // CHANGE-1: the records keep what stands in a field that was put away,
      // and it can be seen again: no number of it is given a second time.
      for (const away of parseNormalizedApplicationPackageJson(
        candidate.normalizedDefinitionBytes,
      ).fields) {
        if (
          away.lifecycle !== 'retired' ||
          String(away.entity.targetId) !== entityId ||
          away.fieldId === fieldId ||
          away.fieldType.kind !== 'textFieldType'
        )
          continue;
        const once = await withTrustedRequestTransaction(
          this.connection.runtimePool,
          context,
          (client) =>
            numbersThere(
              client,
              storage,
              entityId,
              away.fieldId,
              numbering.prefix,
            ),
        );
        const taken = startProblem(
          away.label,
          numbering,
          once.highest,
          once.severalCompanies,
          once.writtenOver,
        );
        if (taken) return { problem: taken, notCounted };
      }
    }
    return { problem: null, notCounted };
  }

  /**
   * EXT-FIELDS-1: whether a decimal or money field the change adds was live
   * before with another currency (`returnedAmountProblem`); ROLLBACK-DRIFT-2:
   * or a field or choice under another name (`returnedNameProblem`). Of the
   * releases of
   * this company whose activation was verified, and only those that name the
   * field. Asked of the database only when the change adds a
   * field or a choice.
   */
  async #returnedAmounts(
    context: TrustedRequestContext,
    live: { readonly normalizedDefinitionBytes: Uint8Array },
    candidate: { readonly normalizedDefinitionBytes: Uint8Array },
  ): Promise<string | null> {
    return (await this.#returned(context, live, candidate)).problem;
  }

  /** The names record types and lines had, by ID, in this company's releases
   * that were live. */
  async #earlierNames(
    context: TrustedRequestContext,
    entityIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly string[]>> {
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ id: string; names: string[] }>(
          `SELECT entity->>'entityId' AS id, array_agg(DISTINCT entity->>'label') AS names
             FROM (SELECT DISTINCT release.app_package_revision_id AS revision_id
                     FROM ${verifiedGenerationsSql} AS swap
                     JOIN platform.tenant_releases AS release
                       ON release.tenant_id=swap.tenant_id AND release.environment_id=swap.environment_id
                      AND release.release_id=swap.activated_release_id
                    WHERE swap.tenant_id=$1 AND swap.environment_id=$2) AS live
             JOIN platform.app_package_revisions AS revision
               ON revision.tenant_id=$1 AND revision.revision_id=live.revision_id
              AND EXISTS (
                SELECT 1 FROM unnest($3::text[]) AS asked(id)
                 WHERE position(convert_to('"' || asked.id || '"', 'UTF8') IN revision.desired_state) > 0)
            CROSS JOIN LATERAL jsonb_array_elements(
              convert_from(revision.desired_state, 'UTF8')::jsonb->'entities') AS entity
            WHERE entity->>'entityId' = ANY($3::text[])
            GROUP BY 1`,
          [context.tenantId, context.environmentId, entityIds],
        ),
    );
    return new Map(rows.map((row) => [row.id, row.names]));
  }

  /** That question, and the names of what comes back with what was typed. */
  async #returned(
    context: TrustedRequestContext,
    live: { readonly normalizedDefinitionBytes: Uint8Array },
    candidate: { readonly normalizedDefinitionBytes: Uint8Array },
  ): Promise<{
    readonly problem: string | null;
    readonly names: readonly string[];
  }> {
    const from = parseNormalizedApplicationPackageJson(
      live.normalizedDefinitionBytes,
    );
    const to = parseNormalizedApplicationPackageJson(
      candidate.normalizedDefinitionBytes,
    );
    // A field added is there by its name already, whatever it holds.
    const added = addedNameIds(from, to);
    if (added.length === 0) return { problem: null, names: [] };
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ desired_state: Uint8Array }>(
          `SELECT revision.desired_state
             FROM platform.app_package_revisions AS revision
            WHERE revision.tenant_id=$1
              AND EXISTS (
                SELECT 1 FROM ${verifiedGenerationsSql} AS swap
                  JOIN platform.tenant_releases AS release
                    ON release.tenant_id=swap.tenant_id AND release.environment_id=swap.environment_id
                   AND release.release_id=swap.activated_release_id
                 WHERE swap.tenant_id=$1 AND swap.environment_id=$2
                   AND release.app_package_revision_id=revision.revision_id)
              AND EXISTS (
                SELECT 1 FROM unnest($3::text[]) AS added(field_id)
                 WHERE position(convert_to('"' || added.field_id || '"', 'UTF8') IN revision.desired_state) > 0)`,
          [context.tenantId, context.environmentId, added],
        ),
    );
    const earlier = rows.map((row) =>
      parseNormalizedApplicationPackageJson(new Uint8Array(row.desired_state)),
    );
    return {
      problem:
        returnedAmountProblem(from, to, earlier) ??
        returnedNameProblem(from, to, earlier),
      names: returningNames(from, to, earlier),
    };
  }

  /**
   * What a saved change brings back, for its review: what was found when it was
   * drafted, or everything it adds when this very change was live before and
   * was taken back (drafted again, it is that same stored change).
   */
  async #returningOf(
    context: TrustedRequestContext,
    saved: { readonly patchId: string; readonly releaseId: string },
    parent: { readonly normalizedDefinitionBytes: Uint8Array },
    candidate: { readonly normalizedDefinitionBytes: Uint8Array },
  ): Promise<readonly string[]> {
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ live: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM ${verifiedGenerationsSql} AS swap
              WHERE swap.tenant_id = $1 AND swap.environment_id = $2
                AND swap.activated_release_id = $3) AS live`,
          [context.tenantId, context.environmentId, saved.releaseId],
        ),
    );
    return whatReturns(
      await this.#savedPayload(context, saved.patchId),
      rows[0]!.live,
      parent,
      candidate,
    );
  }

  /** What stands in the reviewed text beside the comparison, for one saved
   * change: what was counted is counted again each time. */
  async #changeAdditions(
    context: TrustedRequestContext,
    active: ActiveState,
    record: Pick<PatchRecord, 'patchId' | 'resultingReleaseId'>,
    patch: CustomizationPatch | undefined,
    { parent, candidate }: { parent: ParsedRelease; candidate: ParsedRelease },
  ): Promise<ReviewedAdditions> {
    return {
      ...nothingAdded,
      // CREDIT-LIMIT-2: counted again, so what is approved is what is true.
      change: patch
        ? {
            now: await this.#countedAtZero(context, active, patch),
            drafted: patch,
          }
        : null,
      live: liveWords(patch, parent, candidate),
      returning: await this.#returningOf(
        context,
        { patchId: record.patchId, releaseId: record.resultingReleaseId },
        parent,
        candidate,
      ),
    };
  }

  /** CHANGE-JOIN-1: how many records an ending, or another form, is about. */
  async #liveNumbers(
    context: TrustedRequestContext,
    patch: CustomizationPatch | undefined,
    live: ParsedRelease,
    candidate: Pick<ParsedRelease, 'normalizedDefinitionBytes'>,
  ): Promise<readonly string[]> {
    if (patch?.kind !== 'declareLiveChange') return [];
    const [was, next] = [live, candidate].map((one) =>
      parseNormalizedApplicationPackageJson(one.normalizedDefinitionBytes),
    ) as [object, object];
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        liveChangeNumbers(
          client,
          projectionBinding(live.compiled, PROJECTION_FAMILY_IDS.storageTarget)
            .payload as StorageTargetPayloadV1,
          was as Record<string, unknown>,
          next as Record<string, unknown>,
        ),
    );
  }

  /** CHANGE-JOIN-1: a live change as its page shows it: each part that stands,
   * and the boxes of it that can become a must. Null: it is not live. */
  async liveChange(
    patchId: string,
    actor?: TrustedRequestContext,
  ): Promise<LiveChangeShown | null> {
    const context = await this.#context(actor);
    const active = await this.#active(context);
    return liveChangeShown(
      patchId,
      await this.#readPatches(context, active.chain),
      active.chain.map((one) => one.patchId),
      active.upgrade?.answers ?? [],
    );
  }

  /** A saved change with what is stored beside it. */
  async #savedPayload(
    context: TrustedRequestContext,
    patchId: string,
  ): Promise<unknown> {
    const { rows } = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        client.query<{ payload: Buffer }>(
          `SELECT payload FROM platform.customization_patches
            WHERE tenant_id = $1 AND environment_id = $2 AND patch_id = $3`,
          [context.tenantId, context.environmentId, patchId],
        ),
    );
    return rows[0] ? JSON.parse(rows[0].payload.toString('utf8')) : undefined;
  }

  #materializer(): PostgresModuleStorageMaterializer {
    // ADR-0087 A4: the window-index row ceiling is deploy policy. A
    // deployment may lower it; the materializer refuses a higher value.
    const ceiling = process.env.NORTH_STAR_DATE_TIME_WINDOW_ROW_CEILING;
    return new PostgresModuleStorageMaterializer(
      this.#full().materializerPool,
      this.#full().modulePool,
      {},
      ceiling === undefined
        ? {}
        : { dateTimeWindowRowCeiling: Number(ceiling) },
    );
  }

  /** For a platform upgrade: the stored design a change was drafted on, where
   * the chain cannot say it. */
  async #origins(
    context: TrustedRequestContext,
    chain: readonly PatchRecord[],
    targetRoot: string,
    /** Those before it are not made again. */
    from = 0,
  ): Promise<ReplayOrigin[]> {
    const origins: ReplayOrigin[] = [];
    for (const [index, row] of chain.entries()) {
      const differentBase = row.baseReleaseRoot !== targetRoot;
      const needsParent =
        index >= from &&
        (chain[index - 1]?.resultingRevisionId !== row.parentRevisionId ||
          // CHANGE-1: without what had ended by then.
          chain[index - 1]?.kind === 'declareLiveChange' ||
          (differentBase && row.kind === 'addLayoutRevision'));
      origins.push({
        patchId: row.patchId,
        differentBase,
        ...(needsParent && { parent: await this.#authoredOn(context, row) }),
      });
    }
    return origins;
  }

  /** The stored design a recorded change was drafted on. */
  async #authoredOn(
    context: TrustedRequestContext,
    row: PatchRecord,
  ): Promise<Record<string, unknown>> {
    return authoredOfStored(
      await this.#desiredState(context, row.parentRevisionId),
    );
  }

  /**
   * The live design's changes on a new base (`replayOnStoredParents`).
   */
  async #replayUpgrade(
    context: TrustedRequestContext,
    chain: readonly PatchRecord[],
    patches: readonly CustomizationPatch[],
    base: ParsedRelease,
    source: ParsedRelease,
    options: UpgradeReplayOptions,
  ) {
    return replayOnStoredParents(
      await this.#origins(context, chain, base.compiled.releaseRoot),
      (origins) =>
        this.#compileUpgrade(patches, base, source, origins, options),
      (index) => this.#authoredOn(context, chain[index]!),
    );
  }

  /**
   * One change on the live release, in the isolated worker. The changes live
   * before it go along as history: a later one may ask about them, none is
   * applied again. A company without changes starts from the shipped design
   * as it is written.
   */
  async #compileNext(
    context: TrustedRequestContext,
    state: ReleaseState,
    live: ParsedRelease,
    change: CustomizationPatch,
    options: {
      /** PUBLISH-SET-1: a draft's change-set member sections. */
      readonly changeSetPreview: boolean;
      /** A stored draft made again (BOOKING-EDGES-1: `SandboxRequest`). */
      readonly recorded?: {
        readonly record: PatchRecord;
        readonly profile: CompilerSemanticProfileVersion;
      };
    },
  ) {
    const { rows, changes: history } = await this.#history(context, state);
    const baseRoot = await this.#root(context, state.baseReleaseId);
    const origins = [
      ...rows,
      ...(options.recorded ? [options.recorded.record] : []),
    ].map((row) => ({
      patchId: row.patchId,
      differentBase: row.baseReleaseRoot !== baseRoot,
    }));
    return this.#compile({
      acknowledgement: await this.#acknowledgementOn(context, state),
      ...(options.recorded && {
        recorded: true,
        stepAcknowledgements: [
          recordedAcknowledgement(
            options.recorded.record.compilerAcknowledgement,
          ),
        ],
        stepProfiles: [options.recorded.profile],
      }),
      base:
        history.length === 0 &&
        live.compiled.releaseRoot === this.#tip.compiled.releaseRoot
          ? this.options.firstPartyAuthored
          : 'tip',
      chain: [...history, change],
      origins,
      tip: serializeRelease(live),
      startAt: history.length,
      ...(options.changeSetPreview && { changeSetPreview: true }),
      ...(change.kind === 'declareLiveChange' &&
        this.options.reviewLiveRights && {
          reviewEndingOn: live.compiled.releaseRoot,
        }),
    });
  }

  /**
   * The changes behind the live design as they stand in it. Where an upgrade
   * was answered that is without what was left out, and with what was put in
   * the place of another; every later change was drafted on that.
   */
  async #history(
    context: TrustedRequestContext,
    state: ReleaseState,
  ): Promise<{
    readonly rows: readonly PatchRecord[];
    readonly changes: readonly CustomizationPatch[];
  }> {
    const changes = await this.#readPatches(context, state.chain);
    return asAnswered(state.chain, changes, state.upgrade?.answers ?? []);
  }

  /**
   * CHANGE-1: what an ending, or another form of an earlier change, makes of the
   * live design. The change it names is looked up in the live design's own
   * chain, of this company. The changes from the first one that an ending is
   * about are played on the design stored before it, in the isolated worker;
   * where an upgrade lies between, all of them on the version it stands on.
   */
  async #liveChange(
    context: TrustedRequestContext,
    state: ActiveState,
    patch: LiveChange,
    /** The assistant, or a signed-in person: neither takes a company rule off. */
    noCompanyRule: boolean,
  ): Promise<
    | { readonly status: 'worked'; readonly patch: LiveChange }
    | Exclude<DraftOutcome, { status: 'drafted' }>
  > {
    const refuse = (message: string) => ({
      status: 'refused' as const,
      code: 'CUSTOMIZE_LIVE_CHANGE_INVALID',
      message,
    });
    if (patch.difference || patch.leaves || patch.with || patch.names)
      return refuse(
        'What a change like this does is worked out here, never sent with it.',
      );
    let sent = patch;
    if (patch.instead) {
      // What stands in the place of a change is a new change: it is asked all
      // that a draft is asked.
      const form = parseCustomizationPatch(patch.instead);
      if (form.status !== 'parsed')
        return refuse('The other form of this change is not well formed.');
      const admitted = await this.#admitChange(context, state, form.patch);
      if (admitted.status !== 'admitted') return admitted;
      sent = {
        ...patch,
        // Recorded as any change is, with what the server writes into it.
        instead: recordedChange(
          withoutEngineButtons(withoutWritten(admitted.change)),
          parseNormalizedApplicationPackageJson(
            (await this.#live(context, state)).normalizedDefinitionBytes,
          ),
        ) as unknown as Record<string, unknown>,
      };
    }
    return this.#workOutEnding(context, state, sent, noCompanyRule);
  }

  /** The same replay for the draft and for the worker reading the stored draft. */
  async #workOutEnding(
    context: TrustedRequestContext,
    state: ReleaseState,
    sent: LiveChange,
    noCompanyRule: boolean,
  ) {
    const refuse = (message: string) => ({
      status: 'refused' as const,
      code: 'CUSTOMIZE_LIVE_CHANGE_INVALID',
      message,
    });
    const chain = await this.#readPatches(context, state.chain);
    const patchIds: readonly string[] = state.chain.map(
      ({ patchId }) => patchId,
    );
    // An earlier ending can only point further back in this company's chain.
    let index = patchIds.indexOf(sent.of);
    let about = chain[index];
    while (about?.kind === 'declareLiveChange') {
      const previous = patchIds.indexOf(about.of);
      if (previous < 0 || previous >= index)
        return refuse(
          'The earlier change could not be found. Draft this change again.',
        );
      index = previous;
      about = chain[index];
    }
    if (
      noCompanyRule &&
      [about, sent.instead].some(
        (one) => one && touchesCompanyRule(one as CustomizationPatch),
      )
    )
      return refuse(
        'A company rule cannot be written or taken off here yet. Ask whoever runs your application.',
      );
    const from = playedFrom(sent, chain, patchIds);
    const before = state.upgrade?.patchIds.length ?? 0;
    // Made on an older version of ours: they stand in the live design as the
    // upgrade made them, and are made so again.
    const again = from < before;
    const held = again ? 0 : from;
    const row = state.chain[held];
    if (!row) return refuse('That change is not in your live design any more.');
    const base = again
      ? (canonicalAuthoredProjection(
          parseNormalizedApplicationPackageJson(
            (await this.#retainedBase(context, state))
              .normalizedDefinitionBytes,
          ),
        ) as unknown as Record<string, unknown>)
      : await this.#authoredOn(context, row);
    const tip = serializeRelease(await this.#live(context, state));
    const baseRoot = await this.#root(context, state.baseReleaseId);
    const made = await replayOnStoredParents(
      await this.#origins(context, state.chain, baseRoot, held),
      (origins) =>
        workOutInSandbox(
          {
            liveChange: sent,
            tip,
            input: {
              chain,
              origins,
              answers: state.upgrade?.answers ?? [],
              base,
              held,
            },
          },
          this.options.sandbox,
        ),
      (index) => this.#authoredOn(context, state.chain[index]!),
    ).catch((error: unknown) => {
      // Every change since is made twice for it: with very many it takes long.
      if (error instanceof SandboxFailure && error.code === 'SANDBOX_TIMED_OUT')
        return {
          refused:
            'So many changes came after this one that working it out took too long. Nothing was changed. End the later ones first that are about the same thing, or ask whoever runs your application.',
        };
      throw error;
    });
    if (!('patch' in made)) return refuse(made.refused);
    if (
      noCompanyRule &&
      changesStandingRule(
        chain,
        patchIds,
        state.upgrade?.answers ?? [],
        made.patch,
      )
    )
      return refuse(
        'A company rule cannot be written or taken off here yet. Ask whoever runs your application.',
      );
    return { status: 'worked' as const, patch: made.patch };
  }

  /** The live design's changes on a new first-party base, in one compile. */
  async #compileUpgrade(
    chain: readonly CustomizationPatch[],
    base: ParsedRelease,
    source: ParsedRelease,
    origins: readonly ReplayOrigin[],
    options: UpgradeReplayOptions,
  ) {
    return this.#compile(
      {
        acknowledgement: this.options.acknowledgement,
        ...(options.activeRoleKeys && {
          activeRoleKeys: options.activeRoleKeys,
        }),
        ...(options.recorded && {
          stepAcknowledgements: [
            recordedAcknowledgement(options.recorded.acknowledgement),
          ],
          stepProfiles: [options.recorded.profile],
        }),
        base:
          base.compiled.releaseRoot === this.#tip.compiled.releaseRoot
            ? this.options.firstPartyAuthored
            : (canonicalAuthoredProjection(
                parseNormalizedApplicationPackageJson(
                  base.normalizedDefinitionBytes,
                ),
              ) as unknown as Record<string, unknown>),
        chain,
        origins,
        tip: serializeRelease(source),
        startAt: 0,
        upgradeBaseRoot: base.compiled.releaseRoot,
        retained: canonicalAuthoredProjection(
          parseNormalizedApplicationPackageJson(
            options.retained.normalizedDefinitionBytes,
          ),
        ) as unknown as Record<string, unknown>,
        ...(options.answers.all.length && { answers: options.answers }),
        ...(options.questions && { questions: true }),
      },
      options.signal,
    );
  }

  async #compile(
    request: SandboxRequest,
    signal?: AbortSignal,
  ): Promise<
    | { readonly status: 'compiled'; readonly steps: readonly SandboxStep[] }
    | (Exclude<DraftOutcome, { status: 'drafted' }> & {
        readonly asks?: readonly UpgradeAsk[];
      })
  > {
    const response = await compileInSandboxWithStepCache(
      request,
      this.#steps,
      signal ? { ...this.options.sandbox, signal } : this.options.sandbox,
    );
    if (response.status === 'compiled') return response;
    return Object.freeze({
      ...(response.code ? { code: response.code } : {}),
      ...(response.replayDiagnostics && {
        replayDiagnostics: response.replayDiagnostics,
      }),
      ...(response.asks && { asks: response.asks }),
      ...(response.missingCapability
        ? { missingCapability: response.missingCapability }
        : {}),
      ...memberNamed(response),
      ...(response.diagnostics
        ? {
            issues: response.diagnostics.map((diagnostic) =>
              JSON.stringify(diagnostic),
            ),
          }
        : {}),
      message: response.message,
      status: response.status,
    });
  }

  async #context(
    actor?: TrustedRequestContext,
  ): Promise<TrustedRequestContext> {
    this.#runtimeContext ??= await trustedContext(
      this.connection.identities.runtime,
    );
    if (
      actor &&
      (actor.tenantId !== this.#runtimeContext.tenantId ||
        actor.environmentId !== this.#runtimeContext.environmentId)
    ) {
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_STARTED',
        'Customize is unavailable in this workspace.',
      );
    }
    return actor ?? this.#runtimeContext;
  }

  /**
   * The active release and the patch chain that produced it. The first-party
   * base must be the checked-in lineage tip, and the checked-in authored file
   * must still normalize to it, or no patch can be applied honestly.
   */
  async #livePointer(context: TrustedRequestContext) {
    const pointer = await readVerifiedServing(
      this.connection.runtimePool,
      context,
    );
    if (!pointer) {
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_STARTED',
        'the application has never started in this database; run corepack pnpm dev once',
      );
    }
    return { ...pointer, releaseId: pointer.releaseId };
  }

  async #active(context: TrustedRequestContext): Promise<ActiveState> {
    const pointer = await this.#livePointer(context);
    return {
      ...(await this.#state(
        context,
        pointer.releaseId,
        String(pointer.fence + 1),
      )),
      pointer,
    };
  }

  /** Do not show a previously inferred value to someone who has lost the
   * read. The approval stays bound to its original text. */
  async #requirePartReads(
    context: TrustedRequestContext,
    active: ActiveState,
    patch: CustomizationPatch,
  ) {
    const members = patch.kind === 'changeSet' ? patch.patches : [patch];
    if (
      !members.some(
        (one) =>
          one.kind === 'declareEnginePart' &&
          (one.writes?.away || one.writes?.back),
      )
    )
      return;
    const live = parseNormalizedApplicationPackageJson(
      (await this.#live(context, active)).normalizedDefinitionBytes,
    );
    const unread = await withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const problem = await partReadProblem(client, context, live, patch);
        if (problem) return problem;
        for (const member of patch.kind === 'changeSet'
          ? patch.patches
          : [patch]) {
          if (member.kind !== 'declareEnginePart' || !member.companies)
            continue;
          const answer = await companyQuestion(
            client,
            active.releaseId,
            member.part,
            member.writes?.away?.open,
          );
          if (answer.review !== member.writes?.companyReview)
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_PART_STILL_HELD',
              REVIEW_MOVED,
            );
        }
        return null;
      },
    );
    if (unread)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD',
        unread,
      );
  }

  /** BILL-CONTROL-1: told beside the change, never part of what is signed. */
  async #issuedBefore(
    context: TrustedRequestContext,
    active: ActiveState,
    patch: CustomizationPatch,
  ): Promise<string | null> {
    if (patch.kind === 'guardMove' && patch.askedWhen)
      return this.#askedOfLast(context, active, patch);
    const members = patch.kind === 'changeSet' ? patch.patches : [patch];
    // BOOKS-PARTS-1: what is due by the clock of a part that is taken off.
    // PARTS-1: read before the transaction, for a signed-in person has one at a time.
    const boxes = members.some(
      (one) =>
        one.kind === 'declareEnginePart' &&
        (one.writes?.away || one.writes?.back),
    )
      ? parseNormalizedApplicationPackageJson(
          (await this.#live(context, active)).normalizedDefinitionBytes,
        )
      : null;
    const clock = members.some(({ kind }) => kind === 'declareEnginePart')
      ? await withTrustedRequestTransaction(
          this.connection.runtimePool,
          context,
          async (client) =>
            [
              await partClockSentence(client, patch),
              boxes &&
                (await partsAwayCounted(
                  client,
                  context,
                  active.releaseId,
                  boxes,
                  patch,
                )),
            ]
              .filter(Boolean)
              .join(' ') || null,
        )
      : null;
    if (!members.some(({ kind }) => kind === 'requireApproval')) return clock;
    const live = parseNormalizedApplicationPackageJson(
      (await this.#live(context, active)).normalizedDefinitionBytes,
    );
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) =>
        [await issuedBeforeSentence(client, context, live, patch), clock]
          .filter(Boolean)
          .join(' ') || null,
    );
  }

  /** OUTSIDE-1-A1: of how many records it would be asked. Somebody signed in
   * may not read all it goes by, and a count would tell it: they get none. */
  async #askedOfLast(
    context: TrustedRequestContext,
    active: ActiveState,
    patch: CustomizationPatch,
  ): Promise<string | null> {
    if (isStaffRequest(context)) return null;
    const live = await this.#live(context, active);
    const definition = parseNormalizedApplicationPackageJson(
      live.normalizedDefinitionBytes,
    );
    const { payload } = projectionBinding(
      live.compiled,
      PROJECTION_FAMILY_IDS.queryCatalog,
    );
    const query = {
      familyId: PROJECTION_FAMILY_IDS.queryCatalog,
      payload,
      payloadSchemaVersion: (payload as { readonly schemaVersion: string })
        .schemaVersion,
    };
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        askedOfLastSentence(
          client,
          context,
          {
            releaseId: active.releaseId,
            definition,
            storage: projectionBinding(
              live.compiled,
              PROJECTION_FAMILY_IDS.storageTarget,
            ).payload as StorageTargetPayloadV1,
            view: { projections: { query } } as never,
          },
          patch,
        ),
    );
  }

  /** PARTS-1: a part that is put away, with what every record holds. */
  async #partsCounted(
    context: TrustedRequestContext,
    active: ActiveState,
    live: Parameters<typeof canonicalAuthoredProjection>[0],
    change: CustomizationPatch,
  ) {
    const members = change.kind === 'changeSet' ? change.patches : [change];
    if (
      !members.some(
        (one) =>
          one.kind === 'declareEnginePart' &&
          (one.writes?.away || one.writes?.back),
      )
    )
      return { change };
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) =>
        countPartsAway(
          client,
          context,
          active.releaseId,
          live,
          canonicalAuthoredProjection(live) as unknown as Record<
            string,
            unknown
          >,
          change,
        ),
    );
  }

  async #countedAtZero(
    context: TrustedRequestContext,
    active: ActiveState,
    patch: CustomizationPatch,
  ): Promise<CustomizationPatch> {
    if (patch.kind !== 'guardMove' || patch.requires.kind !== 'creditLimit')
      return patch;
    const live = parseNormalizedApplicationPackageJson(
      (await this.#live(context, active)).normalizedDefinitionBytes,
    );
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      (client) => countedAtZero(client, context, live, patch),
    );
  }

  #assertAuthoredBase(): void {
    if (
      !Buffer.from(
        canonicalize(
          normalizeApplicationPackage(this.options.firstPartyAuthored),
        ),
      ).equals(Buffer.from(this.#tip.normalizedDefinitionBytes))
    ) {
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_BASE_STALE',
        'app.authored.json no longer compiles to the checked-in release; run corepack pnpm --filter @north-star/web build:app-release',
      );
    }
  }

  async #assertUpgradeBase(
    context: TrustedRequestContext,
    upgrade: UpgradeRecord | undefined,
  ) {
    if (
      upgrade &&
      upgrade.baseReleaseId !==
        (await this.#releaseIdForRoot(context, this.#tip.compiled.releaseRoot))
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_BASE_MOVED',
        'the upgrade targets a different first-party base',
      );
  }

  /** UPGRADE-REPAIR-1: only a server that is older than the live application
   * makes no change on it: it does not know all that stands there. */
  async #assertMayDraft(
    context: TrustedRequestContext,
    state: ReleaseState,
  ): Promise<void> {
    this.#assertAuthoredBase();
    if (
      (await this.#root(context, state.baseReleaseId)) !==
        this.#tip.compiled.releaseRoot &&
      (await this.#olderThan(context, state.baseReleaseId))
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_BASE_MOVED',
        (await this.#releaseIdForRoot(context, this.#tip.compiled.releaseRoot))
          ? 'This server runs an older version than the live application, so no change can be made here. It works again once the server is brought up to date.'
          : 'This server runs a version of the application that was never set up for this company, so no change can be made here. It works again once that version is set up.',
      );
  }

  /**
   * UPGRADE-REPAIR-1: the shipped version the live design stands on. It stays
   * the ground of every draft, review and go-live until the next one is taken.
   */
  async #retainedBase(
    context: TrustedRequestContext,
    state: ReleaseState,
  ): Promise<ParsedRelease> {
    return this.#loadRelease(context, state.baseReleaseId);
  }

  /**
   * The permission acknowledgement a change on the live design is compiled
   * with. On the shipped version this program came with, that one's own; on an
   * older one, what the live design itself was last compiled with: ours may
   * name permissions that version never had, and lack one it has.
   */
  async #acknowledgementOn(
    context: TrustedRequestContext,
    state: ReleaseState,
  ): Promise<AcknowledgementInput> {
    if (
      (await this.#root(context, state.baseReleaseId)) ===
      this.#tip.compiled.releaseRoot
    )
      return this.options.acknowledgement;
    const since = state.chain.slice(state.upgrade?.patchIds.length ?? 0);
    const recorded = (since.at(-1) ?? state.upgrade)?.compilerAcknowledgement;
    if (recorded) return recorded;
    // One from before changes kept theirs (0037): ours, for what is there.
    const { permissions } = parseNormalizedApplicationPackageJson(
      (await this.#retainedBase(context, state)).normalizedDefinitionBytes,
    );
    return narrowAcknowledgementToDeclared(
      this.options.acknowledgement,
      new Set(permissions.map(({ permissionId }) => permissionId)),
    );
  }

  async #state(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
    beforeFence?: string | null,
  ): Promise<ReleaseState> {
    const state = await this.#recordedState(context, releaseId, beforeFence);
    const { upgrade } = state;
    if (!upgrade) return state;
    // WRITTEN-AT-APPLY-1 (tamper review): an approval copies its list from the
    // upgrade's own row, and the ERP's login may write such rows. So the list
    // is held against the changes the company really had when it was upgraded.
    const source = await this.#state(
      context,
      upgrade.sourceReleaseId,
      state.upgradeFence,
    );
    if (
      canonicalize(source.chain.map((record) => record.patchId)) !==
      canonicalize(upgrade.patchIds)
    )
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
        'the live upgrade does not carry the changes of the design it came from',
      );
    return state;
  }

  async #recordedState(
    context: TrustedRequestContext,
    releaseId: MintedUuid,
    beforeFence?: string | null,
  ): Promise<ReleaseState> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const lineage = await readCustomizationLineage(client, {
          ...context,
          releaseId,
          beforeFence: beforeFence ?? null,
        });
        const base = lineage.at(-1)!;
        const selected = base.via_upgrade
          ? await client.query<UpgradeRow>(
              'SELECT * FROM platform.customization_upgrades WHERE tenant_id=$1 AND environment_id=$2 AND upgrade_id=$3',
              [context.tenantId, context.environmentId, base.via_upgrade],
            )
          : null;
        const upgrade = selected?.rows[0]
          ? upgradeRecord(selected.rows[0])
          : null;
        const patchReleases = lineage.slice(0, upgrade ? -2 : -1).reverse();
        const records = await client.query<PatchRow>(
          `${PATCH_SELECT} WHERE patch.tenant_id=$1 AND patch.environment_id=$2
           AND (patch.patch_id = ANY($3::uuid[]) OR patch.resulting_release_id = ANY($4::uuid[]))
         ORDER BY patch.created_at, patch.patch_id`,
          [
            context.tenantId,
            context.environmentId,
            upgrade?.patchIds ?? [],
            patchReleases.map((step) => step.release_id),
          ],
        );
        // WRITTEN-AT-APPLY-1: nothing recorded is made again to prove it, so
        // each live release and each change behind it is compared with what
        // its own approval names.
        const refuse = (message: string): never => {
          throw new CustomizationServiceRefusal(
            'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
            message,
          );
        };
        const approved = (
          step: (typeof lineage)[number],
          rows: readonly PatchRow[],
        ): PatchRecord => {
          const change = approvedChange(
            rows.map(patchRecord),
            step.approved_changes ?? [],
          );
          return 'problem' in change ? refuse(change.problem) : change;
        };
        for (const step of lineage.slice(0, -1))
          if (step.approved_root !== step.content_hash)
            refuse(`release ${step.release_id} is not the one approved`);
        const replayed = upgrade ? lineage.at(-2)! : null;
        // UPGRADE-REPAIR-1: whoever approved it read these answers and no
        // others; the text they approved is kept with its preparation.
        if (upgrade) {
          const { rows } = await client.query<{ text: string | null }>(
            `SELECT prep.reviewed_diff AS text
               FROM platform.release_approvals a
               JOIN platform.release_activation_preparations prep USING (tenant_id, environment_id, preparation_id)
              WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.customization_upgrade_id=$3`,
            [context.tenantId, context.environmentId, upgrade.upgradeId],
          );
          if (
            !rows.some(({ text }) =>
              upgrade.answers.length
                ? text?.endsWith(`\n${answersMark(upgrade.answers)}`)
                : !text || !ANSWERS_MARK.test(text),
            )
          )
            refuse(
              'the answers of the platform upgrade are not those approved',
            );
        }
        if (
          upgrade &&
          canonicalize(upgrade.patchIds as readonly string[]) !==
            canonicalize(
              (replayed!.approved_changes ?? []).map(({ patch }) => patch),
            )
        )
          refuse('the changes of the platform upgrade are not those approved');
        const chain = [
          ...(upgrade?.patchIds ?? []).map((id) =>
            approved(
              replayed!,
              records.rows.filter((p) => p.patch_id === id),
            ),
          ),
          ...patchReleases.map((step) =>
            approved(
              step,
              records.rows.filter(
                (p) =>
                  (!step.staff_review_patch_id ||
                    p.patch_id === step.staff_review_patch_id) &&
                  p.resulting_release_id === step.release_id &&
                  p.resulting_revision_id === step.revision_id,
              ),
            ),
          ),
        ];
        return {
          releaseId,
          releaseRoot: lineage[0]!.content_hash,
          revisionId: lineage[0]!.revision_id,
          baseReleaseId: base.release_id,
          chain,
          upgrade,
          upgradeFence: base.fence_limit,
          parentReleaseId:
            upgrade?.candidateReleaseId === releaseId
              ? upgrade.sourceReleaseId
              : (lineage[1]?.release_id ?? null),
        };
      },
    );
  }

  async #readPatches(
    context: TrustedRequestContext,
    records: readonly PatchRecord[],
    upgrade = false,
  ): Promise<CustomizationPatch[]> {
    if (!records.length) return [];
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<{
          patch_id: string;
          payload: Buffer;
        }>(
          'SELECT patch_id, payload FROM platform.customization_patches WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=ANY($3::uuid[])',
          [
            context.tenantId,
            context.environmentId,
            records.map((record) => record.patchId),
          ],
        );
        const bytes = new Map(
          result.rows.map((row) => [row.patch_id, row.payload]),
        );
        const missingKinds: UpgradeFinding[] = [];
        const chain = records.flatMap(
          (record, patchIndex): CustomizationPatch[] => {
            const payload = bytes.get(record.patchId);
            if (
              payload &&
              createHash('sha256').update(payload).digest('hex') ===
                record.payloadDigest
            ) {
              try {
                const raw: unknown = JSON.parse(payload.toString('utf8'));
                if (
                  upgrade &&
                  raw &&
                  typeof raw === 'object' &&
                  'kind' in raw &&
                  raw.kind === record.kind
                ) {
                  const missing = unadmittedMembers(raw);
                  if (missing.length) {
                    missingKinds.push(
                      ...missing.map(({ kind, memberIndex }) => ({
                        code: 'KIND_NOT_ADMITTED' as const,
                        subject: kind,
                        expected: 'admitted',
                        observed: null,
                        patchIndex,
                        patchId: record.patchId,
                        patchKind: kind,
                        memberIndex,
                        editIndex: 0,
                      })),
                    );
                    return [];
                  }
                }
                const parsed = parseCustomizationPatch(raw);
                if (
                  parsed.status === 'parsed' &&
                  parsed.patch.kind === record.kind
                )
                  return [
                    parsed.patch.kind === 'addField' && !parsed.patch.screens
                      ? { ...parsed.patch, legacy: true as const }
                      : parsed.patch,
                  ];
              } catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
              }
            }
            throw new CustomizationServiceRefusal(
              'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
              `patch ${record.patchId} (${record.kind}) cannot be read with its recorded kind and digest`,
            );
          },
        );
        if (missingKinds.length)
          throw new CustomizationServiceRefusal(
            'KIND_NOT_ADMITTED',
            UPGRADE_CODES_V1.KIND_NOT_ADMITTED,
            { findings: missingKinds, blocked: [] },
          );
        for (const patch of chain) {
          if (patch.kind === 'saveWorkflow' && !('takenOff' in patch.workflow))
            await readWorkflowBundle(
              client,
              context,
              patch.workflow.bodyDigest,
            );
        }
        return chain;
      },
    );
  }

  async #patches(
    context: TrustedRequestContext,
  ): Promise<readonly PatchRecord[]> {
    return withTrustedRequestTransaction(
      this.connection.runtimePool,
      context,
      async (client) => {
        const result = await client.query<PatchRow>(
          `${PATCH_SELECT}
            WHERE patch.tenant_id = $1 AND patch.environment_id = $2
            ORDER BY patch.created_at, patch.patch_id`,
          [context.tenantId, context.environmentId],
        );
        return Object.freeze(result.rows.map(patchRecord));
      },
    );
  }
}

/** Opens the service against a database the composed application has started. */
export async function openCustomizationService(
  options: CustomizationServiceOptions & {
    readonly databaseUrl: string;
    readonly environmentSlug?: string;
    readonly migrationsDirectory: string;
    readonly tenantSlug: string;
  },
): Promise<{
  readonly service: PostgresCustomizationService;
  close(): Promise<void>;
}> {
  const adminPool = new pg.Pool({
    connectionString: options.databaseUrl,
    max: 2,
  });
  adminPool.on('error', () => undefined);
  let runtimePool: pg.Pool | undefined;
  let materializerPool: pg.Pool | undefined;
  let modulePool: pg.Pool | undefined;
  try {
    await migrate(adminPool, options.migrationsDirectory);
    const identities = await ensureScope(
      adminPool,
      options.tenantSlug,
      options.environmentSlug ?? 'production',
    );
    runtimePool = rolePool(options.databaseUrl, 'north_star_runtime', 4);
    materializerPool = rolePool(
      options.databaseUrl,
      'north_star_module_materializer',
      2,
    );
    modulePool = rolePool(options.databaseUrl, 'north_star_module_runtime', 2);
    const service = new PostgresCustomizationService(
      { adminPool, identities, materializerPool, modulePool, runtimePool },
      options,
    );
    const pools = [adminPool, runtimePool, materializerPool, modulePool];
    return Object.freeze({
      async close() {
        await service.stop();
        await Promise.all(pools.map((pool) => pool.end()));
      },
      service,
    });
  } catch (error) {
    await Promise.all(
      [adminPool, runtimePool, materializerPool, modulePool]
        .filter((pool): pool is pg.Pool => pool !== undefined)
        .map((pool) => pool.end().catch(() => undefined)),
    );
    throw error;
  }
}

interface PatchRow {
  assistant_helped: boolean | null;
  compiler_acknowledgement: AcknowledgementInput | null;
  base_release_root: string;
  channel: AuthoringChannel;
  created_at: Date | string;
  parent_revision_id: MintedUuid;
  patch_id: MintedUuid;
  patch_kind: string;
  display_label: string | null;
  payload_digest: string;
  resulting_release_id: MintedUuid;
  resulting_release_root: string;
  resulting_revision_id: MintedUuid;
}

const PATCH_SELECT = `SELECT patch.assistant_helped, patch.compiler_acknowledgement, patch.base_release_root, patch.patch_id, patch.patch_kind, patch.display_label,
       patch.payload_digest, patch.channel, patch.parent_revision_id,
       patch.resulting_revision_id, patch.resulting_release_id,
       release.content_hash AS resulting_release_root, patch.created_at
  FROM platform.customization_patches AS patch
  JOIN platform.tenant_releases AS release
    ON release.tenant_id = patch.tenant_id
   AND release.environment_id = patch.environment_id
   AND release.release_id = patch.resulting_release_id`;

interface UpgradeReplayOptions {
  readonly activeRoleKeys?: readonly string[];
  /** UPGRADE-REPAIR-1: the shipped version the live design stands on. */
  readonly retained: ParsedRelease;
  readonly answers: ReplayAnswers;
  /** Only what the company is asked is worked out, and nothing is made. */
  readonly questions?: true;
  readonly signal?: AbortSignal;
  readonly recorded?: {
    readonly acknowledgement: AcknowledgementInput | null | undefined;
    readonly profile: CompilerSemanticProfileVersion;
  };
}

function recordedAcknowledgement(
  acknowledgement: AcknowledgementInput | null | undefined,
): AcknowledgementInput {
  if (acknowledgement) return acknowledgement;
  throw new CustomizationServiceRefusal(
    'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
    'The historical compile has no recorded permission acknowledgement.',
  );
}

/** The 64 KiB row limit on a recorded patch (migration 0121). */
const MAX_RECORDED_PATCH_BYTES = 65_536;

/**
 * PUBLISH-SET-1: a set is one recorded patch, and the record holds at most
 * 64 KiB (migration 0121). Refused in words, never by the row check.
 */
function oversizedChange(
  patch: CustomizationPatch,
  bytes = new TextEncoder().encode(canonicalize(patch)).length,
): {
  readonly status: 'refused';
  readonly code: string;
  readonly message: string;
} | null {
  if (bytes <= MAX_RECORDED_PATCH_BYTES) return null;
  // BATCH-247A (SHARED-RECORD-TYPE-1 x PUBLISH-SET-1): a resolved sharing
  // change records its report inside the same payload; say so.
  const sharing = patch.kind === 'changeSet' && patch.reuseReport !== undefined;
  return {
    status: 'refused' as const,
    code: 'CUSTOMIZE_CHANGE_TOO_LARGE',
    message: sharing
      ? `This sharing change, with its sharing report, is ${String(Math.ceil(bytes / 1024))} KiB; one change holds at most ${String(MAX_RECORDED_PATCH_BYTES / 1024)} KiB. Share fewer record types at once, or split the set in two and publish them one after the other.`
      : `This change is ${String(Math.ceil(bytes / 1024))} KiB; one change holds at most ${String(MAX_RECORDED_PATCH_BYTES / 1024)} KiB. Split the set in two and publish them one after the other.`,
  };
}

/** PUBLISH-SET-1: the member of a set a refusal names, when it names one. */
function memberNamed(outcome: {
  readonly memberIndex?: number;
  readonly memberTitle?: string;
}): { readonly memberIndex?: number; readonly memberTitle?: string } {
  return outcome.memberIndex === undefined
    ? {}
    : {
        memberIndex: outcome.memberIndex,
        ...(outcome.memberTitle !== undefined && {
          memberTitle: outcome.memberTitle,
        }),
      };
}

function patchDisplayLabel(patch: CustomizationPatch): string | null {
  if (patch.kind === 'addPopupActionRevision') return patch.label.text;
  if (patch.kind === 'addRatePlanVersion')
    return `${patch.ratePlan.id} (${patch.ratePlan.version})`;
  if (patch.kind === 'addPresentationRevision')
    return patch.toneRules.map((rule) => rule.reason.text).join(', ') || null;
  switch (patch.kind) {
    case 'addField':
      return patch.field.label;
    case 'addChoice':
      return patch.option;
    case 'addCalculatedDisplayField':
      return patch.field.label;
    case 'addValidation':
      return patch.rule.message;
    case 'saveWorkflow':
      return 'takenOff' in patch.workflow
        ? `${patch.workflow.workflowId}: taken off`
        : patch.workflow.workflowId;
    case 'removeCompanyRule':
      return patch.logicBlockId;
    case 'addRecordType':
    case 'declareDocumentGeneration':
    case 'addLink':
    case 'addLineTable':
    case 'addDocumentField':
    case 'addUploadCategory':
    case 'declareCustomerLink':
    case 'addDocumentTemplateRevision':
    case 'saveListView':
    case 'addMetricCard':
      return patch.label;
    case 'changeSet':
      return patch.reuseReport
        ? `Shares ${patch.reuseReport.map((r) => `${r.incoming} as ${r.label}`).join(', ')}: ${String(patch.patches.length)} changes`
        : `${patch.patches.length} changes together`;
    case 'narrowPermission':
    case 'unNarrowPermission':
      return patch.roleKey;
    case 'saveStaffRole':
      return patch.role.label;
    case 'arrangeLayout':
      return 'upFront' in patch ? 'form' : 'list';
    default:
      return null;
  }
}

function patchRecord(row: PatchRow): PatchRecord {
  return Object.freeze({
    compilerAcknowledgement: row.compiler_acknowledgement,
    ...(row.assistant_helped && { assistantHelped: true as const }),
    baseReleaseRoot: row.base_release_root,
    channel: row.channel,
    createdAt: new Date(row.created_at).toISOString(),
    kind: row.patch_kind,
    displayLabel: row.display_label,
    payloadDigest: row.payload_digest,
    parentRevisionId: row.parent_revision_id,
    patchId: row.patch_id,
    resultingReleaseId: row.resulting_release_id,
    resultingReleaseRoot: row.resulting_release_root,
    resultingRevisionId: row.resulting_revision_id,
  });
}

export { upgradeIdOf };

function upgradeRecord(row: UpgradeRow): UpgradeRecord {
  const record = parseUpgradeRecord(row);
  if (!record)
    throw new CustomizationServiceRefusal(
      'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
      'the upgrade does not match its recorded binding',
    );
  return record;
}

/** The label of whatever carries this ID, anywhere in a design. */
function nameIn(design: unknown, id: string): string | undefined {
  if (!design || typeof design !== 'object') return undefined;
  const { label } = design as { readonly label?: unknown };
  const words =
    typeof label === 'string'
      ? label
      : (label as { readonly text?: unknown } | undefined)?.text;
  if (
    typeof words === 'string' &&
    Object.entries(design).some(
      ([key, value]) => value === id && /^(?:id|\w+Id|roleKey)$/u.test(key),
    )
  )
    return words;
  for (const one of Object.values(design)) {
    const found = nameIn(one, id);
    if (found !== undefined) return found;
  }
  return undefined;
}

interface AnswersGiven {
  readonly answers: readonly UpgradeAnswer[];
  readonly author: TrustedRequestContext;
  readonly sourceReleaseId: MintedUuid;
  readonly baseReleaseRoot: string;
  /** Answered before, and not approved: these are given in its place. */
  readonly instead?: string;
  /** Sent by a signed-in person and prepared by the staff worker for them. */
  readonly asked?: boolean;
}
/** A finding that other words of the change can cure. */
const NAMED: ReadonlySet<UpgradeCode> = new Set<UpgradeCode>([
  'ID_COLLISION',
  'FIELD_COLLISION',
  'WHOLE_PACKAGE_FAILURE',
]);
const OTHERWISE_ASKED =
  'Something changed in the company since this was answered, so other things are asked now. Open Customize and answer them again.';
/** One page, one press: every answer, and the page it was given on. */
/** The questions that are being worked out in this program now, by the release
 * and the version they are about. */
const WORKED_OUT_NOW = new Map<string, Promise<readonly UpgradeAsk[] | null>>();

const AnswerFormSchema = z.strictObject({
  sourceReleaseId: z.uuid(),
  baseReleaseRoot: z.string().regex(/^[0-9a-f]{64}$/u),
  /** None: whoever sends it is told what stands there. */
  answers: UpgradeAnswersSentSchema.or(z.tuple([])),
  instead: z.uuid().optional(),
  /** The digests of the words that were read, where something is lost. */
  read: z
    .array(z.string().regex(/^[0-9a-f]{64}$/u))
    .max(512)
    .default([]),
});
/** What is asked, with what a person must know before they answer. */
export interface UpgradeQuestion extends UpgradeAsk {
  readonly saved: readonly {
    readonly label: string;
    readonly records: number;
  }[];
  /** Why it cannot be left out yet, and who takes that out of the way. */
  readonly stuck: readonly string[];
  /** What is under way in it, stays as it is and can still be ended. */
  readonly goesOn: readonly string[];
  /** The change with what was there, to be made to fit; null: only as a whole
   * (one edit of a page), or it is about a restricted field. */
  readonly fit: FitForm | null;
  /** What the findings are about, by its name in either version, in their
   * order; null: a restricted field, which is not named. */
  readonly about: readonly (string | null)[];
}
export interface UpgradeQuestions {
  readonly sourceReleaseId: MintedUuid;
  readonly baseReleaseRoot: string;
  readonly asks: readonly UpgradeQuestion[];
  /** The answers that were given last to exactly these questions, not live. */
  readonly last: readonly UpgradeAnswer[];
}

/** The answers of the live version with the ones given now; where both speak of
 * one place the later one holds. In one order, so that the same answers give
 * the same upgrade. */
/** The live design without the rules and shown figures that were left out or
 * changed. */
function withoutGoneRules<
  D extends ReturnType<typeof parseNormalizedApplicationPackageJson>,
>(live: D, next: D): D {
  const has = (table: 'formulaRules' | 'calculatedDisplayFields') => {
    const rows = (design: D) =>
      ((design as Record<string, unknown>)[table] ?? []) as Record<
        string,
        unknown
      >[];
    // One that was put in the place of another says something else by now.
    const there = new Set(rows(next).map((row) => canonicalize(row as never)));
    return {
      [table]: rows(live).filter((row) =>
        there.has(canonicalize(row as never)),
      ),
    };
  };
  return {
    ...live,
    ...has('formulaRules'),
    ...has('calculatedDisplayFields'),
  };
}
/** The changes of a chain as they stand with these answers: without what was
 * left out, and with what was put in the place of another. */
function asAnswered(
  chain: readonly PatchRecord[],
  changes: readonly CustomizationPatch[],
  answers: readonly UpgradeAnswer[],
): {
  readonly rows: readonly PatchRecord[];
  readonly changes: readonly CustomizationPatch[];
} {
  if (
    !answers.length &&
    !changes.some(({ kind }) => kind === 'declareLiveChange')
  )
    return { rows: chain, changes };
  const standing = standingMembers(
    changes,
    chain.map(({ patchId }) => patchId),
    answers,
  ).map((members) => asChain([members])[0]);
  return {
    rows: chain.filter((_, index) => standing[index]),
    changes: standing.filter((one) => one !== undefined),
  };
}
/** What was answered about one change of the live version, or nothing. */
const aboutOf = (
  answers: readonly UpgradeAnswer[] = [],
  patchId: string,
): { readonly answered?: 'leftOut' | 'changed' } => {
  const about = answers.flatMap((one) =>
    one.answer.do === 'leaveOut'
      ? [one, ...one.answer.with].filter((place) => place.patchId === patchId)
          .length
        ? (['leftOut'] as const)
        : []
      : one.patchId === patchId
        ? (['changed'] as const)
        : [],
  );
  return about.length
    ? { answered: about.includes('leftOut') ? 'leftOut' : 'changed' }
    : {};
};
/** Whether answers hold every one of these, or another of the same place. */
const carriesOn = (
  live: readonly UpgradeAnswer[],
  all: readonly UpgradeAnswer[],
): boolean => {
  const places = new Set(all.map(placeKey));
  return live.every((one) => places.has(placeKey(one)));
};

async function activeRoleKeys(
  /** Not the runtime's own role: that one sees only the roles it holds. */
  admin: Pick<pg.PoolClient, 'query'>,
  context: TrustedRequestContext,
): Promise<string[]> {
  const { rows } = await admin.query<{ role_key: string }>(
    'SELECT role_key FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND revoked_at IS NULL ORDER BY role_key',
    [context.tenantId, context.environmentId],
  );
  return rows.map(({ role_key }) => role_key);
}

/**
 * Which draft outcomes go back to the model (AI-BUILD-1 slice 2). Only the
 * draft's own mistakes are repaired: a schema issue, a compiler rejection, a
 * patch-application refusal, and a draft-shape `unsupported`. Authority,
 * staleness, lineage and every other `unsupported` are final, so a correct
 * refusal is never argued away.
 */
export const REPAIRABLE_REFUSAL_CODES: ReadonlySet<string> = new Set([
  'CUSTOMIZE_CHOICE_PLATFORM_OWNED',
  'CUSTOMIZE_POSTING_CONFLICT',
  'CUSTOMIZE_DUPLICATE_LABEL',
  'CUSTOMIZE_RECORD_TYPE_EXISTS',
  'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
  'CUSTOMIZE_TARGET_NOT_CHOICE',
  'CUSTOMIZE_TARGET_NOT_FOUND',
  'CUSTOMIZE_LIST_VIEW_INVALID',
  'CUSTOMIZE_FIELD_NOT_ON_LIST',
  // CHANGE-KIND-SCAFFOLD-1: each descriptor kind states whether its refusal
  // is repairable (board, calendar, resource-row calendar, timeline and
  // booking set: a choice not offered).
  ...repairableRefusalCodes(CHANGE_KINDS),
  'CUSTOMIZE_LAYOUT_CONFLICT',
  // TEMPLATE-1: a binding naming a collection, context or column not offered.
  'CUSTOMIZE_RECORD_TEMPLATE_CONFLICT',
  // UI-CUSTOM-1: a colour rule naming a value or column the list lacks.
  'CUSTOMIZE_PRESENTATION_CONFLICT',
  // OPEN-ITEM-1 s3: a role naming a field, state or action the type lacks.
  'CUSTOMIZE_OPEN_ITEM_CONFLICT',
  'CUSTOMIZE_BOOKING_RULE_CONFLICT',
  'CUSTOMIZE_BOOKING_CLASS_CONFLICT',
  // BOOKING-SLOT-1: a resource or role naming an ID that is not offered.
  'CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT',
  'CUSTOMIZE_BOOKING_SLOT_CONFLICT',
  // CROSS-RECORD-RULES S1: a guardMove naming an action, link or stage not offered.
  'CUSTOMIZE_GUARD_MOVE_INVALID',
  // BOOKING-SLOT-UI slice 3: a state limit naming a role or state not offered.
  'CUSTOMIZE_BOOKING_STATES_CONFLICT',
  // BOM-1: a fill naming a field, link or state its offer lacks.
  'CUSTOMIZE_LINE_FILL_INVALID',
  // BOM-3a: a structure naming a link or field the record type lacks.
  'CUSTOMIZE_STRUCTURE_INVALID',
  // SANDBOXED-LOGIC-2: a calculation use whose port does not meet its field,
  // or that targets a field the platform writes.
  'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED',
] satisfies readonly PatchRefusalCode[]);

export function classifyDraftOutcome(
  outcome: DraftOutcome,
): DraftCheckResult<DraftOutcome> {
  if (outcome.status === 'drafted')
    return { status: 'accepted', value: outcome };
  const repairableRefusal =
    outcome.status === 'refused' &&
    !!outcome.code &&
    REPAIRABLE_REFUSAL_CODES.has(outcome.code);
  const diagnostics = [
    ...(outcome.code
      ? [`${outcome.code}: ${outcome.message}`]
      : [outcome.message]),
    // PUBLISH-SET-1 review M4: the member to repair, by number and title.
    ...(outcome.memberIndex === undefined
      ? []
      : [
          `member: change ${String(outcome.memberIndex + 1)} of the set (patches[${String(outcome.memberIndex)}]${outcome.memberTitle ? `, ${outcome.memberTitle}` : ''}) was refused`,
        ]),
    // What to change (AI-RELY-1 slice 1, the W02/T08 lesson): a repairable
    // refusal carries the platform rule it broke, not only its code.
    ...(repairableRefusal
      ? AUTHORING_RULES[outcome.code as PatchRefusalCode].map(
          (rule) => `rule: ${rule}`,
        )
      : []),
    ...(outcome.issues ?? []),
  ];
  const repairable =
    outcome.status === 'invalid' ||
    (outcome.status === 'rejected' && !outcome.replayDiagnostics) ||
    repairableRefusal ||
    (outcome.status === 'unsupported' &&
      DRAFT_SHAPE_CAPABILITIES.includes(outcome.missingCapability ?? ''));
  return repairable
    ? { status: 'repair', diagnostics, value: outcome }
    : { status: 'final', value: outcome };
}

/**
 * BATCH-248A (STAFF-APPROVAL-MERGE-1 r2, port 4 of PUBLISH-RETRY-1's
 * meaning): a verification integrity error at the staff worker reads "not
 * reproducible", except the leftover probe-record and cleanup refusals of
 * PUBLISH-SPEED-3-CLEANUP and PUBLISH-RETRY-1: those say what an earlier run
 * left behind or what the cleanup could not do, and calling them "not
 * reproducible" would be false and hide their sentence. Built from the
 * sentence map itself, so a code added there is never reported otherwise.
 */
export const VERIFICATION_PROBE_LEFTOVER_CODES: ReadonlySet<string> = new Set(
  Object.keys(VERIFICATION_REFUSAL_SENTENCES),
);

export function staffReviewNotReproducible(
  error: unknown,
): error is ReleaseVerificationIntegrityError {
  return (
    error instanceof ReleaseVerificationIntegrityError &&
    !VERIFICATION_PROBE_LEFTOVER_CODES.has(error.code)
  );
}

/** Of a review: one of a workflow that is taken off has none. */
const pictureIn = (review: {
  readonly text: string;
  readonly picture?: Picture;
}) => (review.picture ? { workflowPicture: review.picture } : {});

/** START-1: the picture of a workflow, where one was kept. */
const drawnOf = (
  trace: WorkflowTrace | null,
  labels: ReadonlyMap<string, string>,
  starts = 'It begins.',
): { readonly picture?: Picture } =>
  trace
    ? {
        picture: workflowPicture(trace, {
          label: (id) => labels.get(id) ?? wordsOf(id),
          starts,
        }),
      }
    : {};

/** "3 civil days before", "at", "2 hours after": the schedule's offset in words. */
function scheduleOffsetText(offset: {
  direction: string;
  amount: number;
  unit: string;
}): string {
  if (offset.direction === 'at') return 'On';
  const unit =
    offset.unit === 'civilDays'
      ? 'day'
      : offset.unit === 'hours'
        ? 'hour'
        : 'minute';
  return `${String(offset.amount)} ${unit}${offset.amount === 1 ? '' : 's'} ${offset.direction}`;
}

/** UNIT-STOCK-2: removing or changing a role's stock link while units of it
 * are out would leave them no way back into stock. */
function stockUnitsOutRefusal(
  units: string,
  then = 'publish this change again.',
): CustomizationServiceRefusal {
  const one = Number(units) === 1;
  return new CustomizationServiceRefusal(
    'CUSTOMIZE_STOCK_UNITS_OUT',
    `${units} ${one ? 'record is' : 'records are'} handed over now, and this change removes or changes the stock ${one ? 'it moves' : 'they move'} when returned, so ${one ? 'it' : 'they'} could not come back into stock. Press Return on ${one ? 'its booking' : 'each booking'}, then ${then}`,
  );
}

/**
 * RETURN-PART-2: the design before part returns reads every return as the whole
 * slip. Going back to it is refused once a return of a part was confirmed, and
 * while one waits: confirmed under that design it would bring back everything.
 */
function partReturnsRefusal(
  confirmed: number,
  waiting: number,
  /** The change brings the return back, after it was rolled back whole. */
  entering = false,
): CustomizationServiceRefusal | null {
  if (confirmed + waiting <= 0) return null;
  const count = (n: number) => `${String(n)} ${n === 1 ? 'return' : 'returns'}`;
  if (entering)
    return new CustomizationServiceRefusal(
      'CUSTOMIZE_PART_RETURNS_USED',
      `This change cannot go live as it is. ${count(confirmed + waiting)} from before put goods back line by line, and this design would read each as the whole slip: the record would owe goods the customer still has. Make the change again with “Part of a slip can come back” ticked.`,
    );
  return new CustomizationServiceRefusal(
    'CUSTOMIZE_PART_RETURNS_USED',
    confirmed > 0
      ? `This change can no longer be rolled back. ${count(confirmed)} used it to put goods back line by line, and the design before it would read each as the whole slip: the record would owe goods the customer still has, and the rest could not come back. You can keep the change and still put a slip back whole: leave its quantities as they are filled in. A later change can still be made, and rolled back.`
      : `This change cannot be rolled back yet. ${count(waiting)} with its own quantities ${waiting === 1 ? 'waits' : 'wait'} to be confirmed, and under the design before it ${waiting === 1 ? 'it' : 'each'} would bring back the whole slip. Discard ${waiting === 1 ? 'it' : 'them'}, then roll back. Once one is confirmed, this change stays.`,
  );
}

/** PART-FOR-JOB-1: a design without ordering for these lines would let go
 * nothing that arrived for them. */
function arrivalsHeldRefusal(
  holds: number,
  records: number,
): CustomizationServiceRefusal | null {
  if (holds <= 0) return null;
  const one = holds === 1;
  return new CustomizationServiceRefusal(
    'CUSTOMIZE_ARRIVALS_HELD',
    `The design without “Order what its lines are short of” cannot be live yet. ${String(holds)} ${one ? 'reservation holds' : 'reservations hold'} what arrived for the lines of ${String(records)} ${records === 1 ? 'record' : 'records'}, and no page of that design would let ${one ? 'it' : 'them'} go. Reservations lists ${one ? 'it' : 'them'} with the record ${one ? 'it is' : 'each is'} held for; that record’s page says “here and held for this record”. Take the goods there, let them go, or end the record, then try again.`,
  );
}

/** BATCH-258: a design without the return to a supplier would show nowhere that
 * his credit is still expected, and offer no way to enter it. */
function creditsWaitingRefusal(
  returns: number,
): CustomizationServiceRefusal | null {
  if (returns <= 0) return null;
  const one = returns === 1;
  return new CustomizationServiceRefusal(
    'CUSTOMIZE_SUPPLIER_CREDITS_WAITING',
    `The design without “Goods can go back to the supplier” cannot be live yet. ${String(returns)} ${one ? 'return waits' : 'returns wait'} for the supplier’s credit, and no page of that design would show ${one ? 'it' : 'them'}. Enter the credit for the goods sent back, or take the goods in again, then try again.`,
  );
}

/** UPGRADE-REPAIR-1: what somebody could not end any more, and who ends it. */
const underWayRefusal = (message: string) =>
  new CustomizationServiceRefusal('CUSTOMIZE_UNDER_WAY', message);

/** The refusal the database raised inside the pointer write, in words with
 * what to do after the return; null for any other error. */
export function stockUnitsOut(
  error: unknown,
  then?: string,
): CustomizationServiceRefusal | null {
  if (!(error instanceof Error)) return null;
  const detail = String((error as { detail?: unknown }).detail);
  if (error.message === 'stock.partReturnsUsed') {
    const [confirmed, waiting, entering] = detail.split(' ');
    return partReturnsRefusal(
      Number(confirmed),
      Number(waiting),
      entering === 'entering',
    );
  }
  if (error.message === 'release.underWay')
    return underWayRefusal(
      strandedWords(JSON.parse(detail) as readonly UnderWay[]) +
        (then ? ` After that, ${then}` : ''),
    );
  if (error.message === 'stock.arrivalsHeld') {
    const [holds, records] = detail.split(' ');
    return arrivalsHeldRefusal(Number(holds), Number(records));
  }
  if (error.message === 'stock.creditsWaiting')
    return creditsWaitingRefusal(Number(detail));
  return error.message === 'booking.stockUnitsOut'
    ? stockUnitsOutRefusal(detail, then)
    : null;
}

/** COPY-LEFT-1: what a person reads who drafts such a change. */
const onRecordsSentence = (types: readonly string[]): string =>
  `${types.map((one) => `“${one}”`).join(' and ')} ${types.length === 1 ? 'has' : 'have'} records already. This change brings, changes or takes off a value that is worked out and written when a record is saved, and what is saved already would stay as it was worked out before. So nothing is drafted. Take a total or a formula that is worked out when it is looked at: it counts for the records that are there too. Or, for a field that people typed until now, choose that saved records keep what they have.`;

/** ADR-0094 gaps b and c: the named refusal, from any of its three sites; and
 * UNIT-STOCK-2's, raised by the database inside the pointer write. */
function refuseOnLiveRows(error: unknown): never {
  if (error instanceof StoredComputationOnRowsRefusal)
    throw new CustomizationServiceRefusal(
      'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS',
      error.message,
    );
  if (
    error instanceof RecordTreeStoredRefusal ||
    error instanceof PartStillHeldRefusal ||
    error instanceof SetUpFaultRefusal ||
    error instanceof SetUpNotAskedYet
  )
    throw new CustomizationServiceRefusal(error.code, error.message);
  throw stockUnitsOut(error) ?? error;
}
