import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import {
  declaresCreatedFiles,
  DOCGEN_FILES_SURFACE_READER,
} from '../../canonical-model/src/created-files.js';
import { withoutWishes } from '../../canonical-model/src/standing-wish.js';
import { declaresCreatedLists } from '../../canonical-model/src/created-lists.js';
import { createdLists } from '../../canonical-model/src/document-generation-schema.js';
import {
  EXPLAIN_SURFACE_READER,
  saysWhatChanged,
} from '../../canonical-model/src/source-explain-schema.js';
import { askedOperations } from '../../canonical-model/src/books-acts.js';
import {
  READY_SETS_AGENT_READER,
  readySetsOf,
} from '../../canonical-model/src/ready-set.js';
import {
  placedActs,
  PLACED_THINGS_AGENT_READER,
  placedThingsOf,
} from '../../canonical-model/src/placed-things.js';
import {
  BESIDE_SURFACE_READER,
  usesTwoSides,
} from '../../canonical-model/src/source-beside.js';
import {
  isRowPaper,
  makesRowPapers,
  ROW_PAPER_SURFACE_READER,
} from '../../canonical-model/src/row-papers.js';
import {
  makesSourceChoice,
  SOURCE_CHOICE_SURFACE_READER,
  SOURCE_REPORT_SURFACE_READER,
} from '../../canonical-model/src/source-report-body.js';
import {
  LIST_FILE_SURFACE_READER,
  surfacesWriteFiles,
} from '../../canonical-model/src/list-file.js';
import { SOURCE_REPORT_VERSION } from '../../canonical-model/src/source-report.js';
import { releasedAloneActs } from '../../canonical-model/src/app-alone.js';
import { ownLineRoles } from '../../canonical-model/src/own-lines.js';
import { neededByCode } from '../../canonical-model/src/code-ring.js';
import { lineLinkSetters } from '../../canonical-model/src/line-stock.js';
import {
  bindNoBillYet,
  declaresNoBillYet,
} from '../../canonical-model/src/no-bill-yet.js';
import {
  bindMonthlyBooks,
  declaresMonthlyBooks,
} from '../../canonical-model/src/monthly-books.js';
import {
  bindOwnCompanyBills,
  declaresOwnCompanyBills,
} from '../../canonical-model/src/own-company-bills.js';
import {
  declaresFarDates,
  declaresStockBack,
  farDatesIn,
  stockBackIn,
} from '../../canonical-model/src/far-dates.js';
import {
  bindAskedShort,
  declaresAskedShort,
} from '../../canonical-model/src/asked-short.js';
import {
  bindChangeHistories,
  bindLinkChangeTypes,
  declaresChangeHistory,
} from '../../canonical-model/src/change-history.js';
import {
  bindFileImports,
  declaresFileImport,
} from '../../canonical-model/src/file-import.js';
import {
  bindOtherNames,
  declaresOtherNames,
} from '../../canonical-model/src/other-names.js';
import {
  bindPartnerCodes,
  declaresPartnerCodes,
} from '../../canonical-model/src/partner-codes.js';
import {
  bindRecordTrees,
  declaresRecordTrees,
} from '../../canonical-model/src/record-tree.js';
import {
  bindRecordCodes,
  declaresRecordCodes,
} from '../../canonical-model/src/record-codes.js';
import {
  bindRecordCopies,
  declaresRecordCopy,
} from '../../canonical-model/src/record-copy.js';
import {
  bindReadyBefore,
  declaresReadyBefore,
} from '../../canonical-model/src/ready-before.js';
import {
  pricedValues,
  startingEvidence,
  startingValues,
} from '../../canonical-model/src/starting-value-schema.js';
import { bindCompanyBudget } from '../../canonical-model/src/company-budget.js';
import { mergedSteps } from '../../canonical-model/src/merged-steps.js';
import type { WorkflowDefinition } from '../../canonical-model/src/schemas.js';
import { workflowRestsBecause } from '../../canonical-model/src/workflow-rests.js';
import {
  bindDocumentEmails,
  declaresDocumentEmail,
} from '../../canonical-model/src/document-email.js';
import {
  bindDueAgain,
  declaresDueAgain,
} from '../../canonical-model/src/due-again.js';
import {
  bindRecordFollowers,
  declaresRecordFollowers,
} from '../../canonical-model/src/record-follower.js';
import {
  FIRST_PAGE_SURFACE_READER,
  declaresFirstPages,
  formSourcesOnPages,
  firstPageRoles,
  firstPagesOf,
} from '../../canonical-model/src/first-page.js';
import {
  declaresErasings,
  ERASING_SURFACE_READER,
  erasingNoteOf,
  erasingsOf,
} from '../../canonical-model/src/erasing.js';
import { bindOutsideViews } from '../../canonical-model/src/outside-binding.js';
import {
  bindOutsideForms,
  declaresOutsideForms,
  OUTSIDE_FORM_SURFACE_READER,
} from '../../canonical-model/src/outside-form.js';
import {
  declaresOutsidePages,
  outsidePagesOf,
} from '../../canonical-model/src/outside-page.js';
import {
  OUTSIDE_VIEW_SURFACE_READER,
  declaresOutsideViews,
} from '../../canonical-model/src/outside-view.js';
import {
  OWN_PAGE_SURFACE_READER,
  SIDE_PAGE_SURFACE_READER,
  declaresSidePages,
  TRY_IT_SURFACE_READER,
  declaresOwnPages,
  ownPagesOf,
  questionsAsked,
} from '../../canonical-model/src/own-page.js';
import {
  bindNewBeside,
  declaresNewBeside,
  NEW_BESIDE_SURFACE_READER,
} from '../../canonical-model/src/new-beside.js';
import {
  MENU_COUNT_SURFACE_READER,
  menuCountsOf,
} from '../../canonical-model/src/menu-count.js';
import {
  isMenuEntry,
  menuOfRelease,
  ownMenuOf,
  OWN_MENU_SURFACE_READER,
} from '../../canonical-model/src/own-menu.js';
import {
  COMPANY_LOOK_SURFACE_READER,
  companyLookOf,
  declaresCompanyLook,
} from '../../canonical-model/src/company-look.js';
import {
  STEP_DEADLINE_SURFACE_READER,
  bindStepDeadlines,
  declaresStepDeadlines,
} from '../../canonical-model/src/step-deadline.js';
import {
  FILE_LAYOUT_SURFACE_READER,
  surfacesLayFiles,
} from '../../canonical-model/src/file-layout.js';
import {
  AMOUNT_WORDS_SURFACE_READER,
  printsAmountInWords,
} from '../../canonical-model/src/amount-words.js';
import {
  askedOf,
  compiledGuardAsked,
} from '../../canonical-model/src/asked-when.js';
import {
  PLACE_PLAN_DAY_SURFACE_READER,
  PLACE_PLAN_SURFACE_READER,
  bindPlacePlans,
  declaresPlacePlans,
  declaresPlannedDays,
} from '../../canonical-model/src/place-plan.js';
import {
  compiledMoveConditions,
  doneByOwnStep,
  issueConditionsOf,
  type MoveConditionDefinition,
} from '../../canonical-model/src/move-condition.js';
import {
  compiledKeptRecords,
  linksKeptAfterArchive,
} from '../../canonical-model/src/kept-records.js';
import { STATEMENT_SURFACE_READER } from '../../canonical-model/src/customer-statement.js';
import {
  LINKED_PAPER_SURFACE_READER,
  printsLinkedRecords,
} from '../../canonical-model/src/linked-paper.js';
import {
  LINKED_NAME_SURFACE_READER,
  printsLinkedNames,
} from '../../canonical-model/src/linked-names.js';
import {
  PAPER_CODE_SURFACE_READER,
  printsCodes,
} from '../../canonical-model/src/label-paper.js';
import {
  PAPER_GAPS_SURFACE_READER,
  usesPaperGaps,
} from '../../canonical-model/src/document-template-schema.js';
import { namedDrafts } from '../../canonical-model/src/line-words.js';
import {
  STOCK_NUMBERS_SURFACE_READER,
  takesStockNumbers,
} from '../../canonical-model/src/stock-numbers.js';
import {
  BOOKING_LIVE_SURFACE_READER,
  BOOKING_CHANGES_SURFACE_READER,
  BOOKING_PERIOD_SURFACE_READER,
  BOOKING_TASK_SURFACE_READER,
} from '../../canonical-model/src/booking-binding-schema.js';
import {
  DOCGEN_BILL_SURFACE_READER,
  DOCGEN_BUILT_IN_SURFACE_READER,
  DOCGEN_COLLECT_SURFACE_READER,
  DOCGEN_RATED_SURFACE_READER,
  DOCGEN_CREDIT_SURFACE_READER,
  DOCGEN_TIME_SURFACE_READER,
  customerOnLine,
  DOCGEN_LINE_CUSTOMER_SURFACE_READER,
  DOCGEN_WORDS_SURFACE_READER,
  DOCGEN_DATED_SURFACE_READER,
  DOCGEN_READY_SURFACE_READER,
  DOCGEN_BOUGHT_SURFACE_READER,
  DOCGEN_WORKED_SURFACE_READER,
  DOCGEN_LISTS_SURFACE_READER,
  DOCGEN_RULES_SURFACE_READER,
  DOCGEN_SHARE_SURFACE_READER,
  DOCGEN_PER_LINE_SURFACE_READER,
  DOCGEN_PER_LINKED_SURFACE_READER,
  DOCGEN_LINE_UNIT_SURFACE_READER,
  DOCGEN_LINE_LINK_SURFACE_READER,
  declaresGenerationLineLink,
  DOCGEN_OWN_LINE_SURFACE_READER,
  DOCGEN_SHORTFALL_SURFACE_READER,
  DOCGEN_SURFACE_READER,
  DOCGEN_TAKEN_SURFACE_READER,
  documentGenerationsOf,
} from '../../canonical-model/src/document-generation.js';
import {
  boundTakeBacks,
  isTakeBack,
  TAKE_BACK_SURFACE_READER,
} from '../../canonical-model/src/press-undo.js';
import {
  boundLineMoves,
  isLineMove,
  LINE_MOVE_SURFACE_READER,
} from '../../canonical-model/src/line-move.js';
import { CORRECTED_TIME_SURFACE_READER } from '../../canonical-model/src/clock-stages.js';
import { BILLING_UNUSED_TIME_SURFACE_READER } from '../../canonical-model/src/billing.js';
import { declaresLineWords } from '../../canonical-model/src/line-words.js';
import {
  billsPricedLines,
  DOCGEN_PRICED_SURFACE_READER,
} from '../../canonical-model/src/priced-supply.js';
import {
  compiledClockAsks,
  withClockAsks,
} from '../../canonical-model/src/clock-asks.js';
import {
  compiledRateAsks,
  withRateAsks,
} from '../../canonical-model/src/rate-asks.js';
import {
  CLOCK_BREAK_SURFACE_READER,
  readsClockBreak,
  readsTimeClock,
  TIME_CLOCK_SURFACE_READER,
} from '../../canonical-model/src/time-clock.js';
import {
  readsViewer,
  WORK_LOG_SURFACE_READER,
} from '../../canonical-model/src/work-log.js';
import {
  bindOrderedCosts,
  ORDERED_COST_SURFACE_READER,
  ORDERED_PARTS_SURFACE_READER,
  orderedCostsOf,
  orderedPartsDeclared,
} from '../../canonical-model/src/ordered-cost.js';
import {
  LINKED_VIEW_SURFACE_READER,
  readsLinkedRecords,
  surfacesReadLinkedRecords,
} from '../../canonical-model/src/linked-view-filter.js';
import {
  NOTICE_SURFACE_READER,
  surfacesTell,
} from '../../canonical-model/src/notice-source.js';
import {
  hasSource,
  SOURCE_DAYS_SURFACE_READER,
  SOURCE_LIST_SURFACE_READER,
  surfacesListSources,
  surfacesReachBack,
  surfacesShowFigures,
} from '../../canonical-model/src/source-list.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import {
  hasCondition,
  surfacesHaveConditions,
  VIEW_CONDITION_SURFACE_READER,
} from '../../canonical-model/src/list-conditions.js';
import {
  BUYING_ORDER_SURFACE_READER,
  buyingOrdersDeclared,
} from '../../canonical-model/src/buying-orders.js';
import {
  MADE_PLAN_SURFACE_READER,
  madePlanDeclared,
} from '../../canonical-model/src/made-plan.js';
import {
  ENOUGH_SURFACE_READER,
  enoughDeclared,
} from '../../canonical-model/src/enough.js';
import {
  EXPECTED_PLAN_SURFACE_READER,
  EXPECTED_SURFACE_READER,
  keepsPlansApart,
  expectedNumbersOf,
} from '../../canonical-model/src/expected-design.js';
import {
  ITEM_FLOW_SURFACE_READER,
  RECEIVED_STOCK_SURFACE_READER,
  SETTLED_STOCK_SURFACE_READER,
} from '../../canonical-model/src/item-flow.js';
import { coupledScenarios } from './coupled-record-witness.js';
import {
  QUANTITY_ENTRY_OPERATION_READER,
  quantityEntries,
  quantityEntriesFor,
  quantityOutputs,
  type QuantityEntry,
} from '../../canonical-model/src/quantity-entry.js';
import {
  CUSTODY_OPERATION_READER,
  confirmedFactEntities,
  declaresCustody,
} from '../../canonical-model/src/custody.js';
import {
  releaseRecordImports,
  scalarCreateProvisional,
  recordImportCapabilities,
  RECORD_IMPORT_OPERATION_READER,
  RECORD_IMPORT_QUERY_READER,
  RECORD_IMPORT_SURFACE_READER,
} from '../../canonical-model/src/record-import.js';
import { reviewsStockTransfer } from '../../canonical-model/src/stock-accounting.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { reviewsRecognition } from '../../canonical-model/src/recognition.js';
import { declaresDocumentStock } from '../../canonical-model/src/inventory-document-posting.js';
import { postingOperationReaderFloors } from '../../canonical-model/src/document-posting-engines.js';
import { SET_RELATION_ARGUMENT_KEYS } from '../../canonical-model/src/link-set.js';
import {
  declaresLaterLink,
  laterLinkOf,
  laterLinks,
} from '../../canonical-model/src/link-later.js';
import {
  CAPABILITY_MOVE_OPERATION_READER,
  compiledCapabilityDeclarations,
  declaresCapabilityMoves,
} from '../../canonical-model/src/capability-moves.js';
import {
  timelineReader,
  type SurfaceTimeline,
} from '../../canonical-model/src/resource-timeline.js';
import {
  declaresStatedTotal,
  STATED_TOTAL_OPERATION_READER,
} from '../../canonical-model/src/stated-total.js';
import {
  hasLineFills,
  lineFillOperations,
  LINE_FILL_OPERATION_READER,
} from '../../canonical-model/src/line-fill.js';
import {
  declaredOpenItemDetails,
  agingReportSource,
  hasOpenItemAccounts,
  OPEN_ITEM_DETAIL_QUERY_READER,
  OPEN_ITEM_ACCOUNT_SURFACE_READER,
} from '../../canonical-model/src/open-item-detail.js';
import { lowerDeclaredReports } from './declared-reports.js';
import {
  compiledLinkedSteps,
  type CompiledLinkedStep,
} from '../../canonical-model/src/linked-step.js';
import {
  compiledApprovalBindings,
  declaresMoveArguments,
  declaresTransitionArguments,
  DECLARED_MOVE_ARGUMENT_OPERATION_READER,
  STAGED_CHANGE_WRITER_OPERATION_READER,
  declaresStagedChangeWriter,
  MOVE_ARGUMENT_OPERATION_READER,
  declaresMoveApprovals,
  MOVE_APPROVAL_OPERATION_READER,
} from '../../canonical-model/src/move-approval.js';
import {
  DOCUMENT_TAX_OPERATION_READER,
  declaresDocumentTaxes,
} from '../../canonical-model/src/document-tax.js';
import {
  DOCUMENT_POSTING_OPERATION_READER,
  hasDocumentPosting,
} from '../../canonical-model/src/document-posting.js';
import {
  bindLineTotals,
  declaresDatedResolution,
  DATED_RESOLUTION_OPERATION_READER,
  RESOLVED_VALUE_OPERATION_READER,
  DATE_MATHS_OPERATION_READER,
  comparesDateTimes,
  FILTERED_AGGREGATE_OPERATION_READER,
  FILTERED_AGGREGATE_QUERY_READER,
  validatesAggregates,
  DERIVED_CHAIN_OPERATION_READER,
  type CompiledHeaderDependent,
  DERIVED_TOTAL_QUERY_READER,
  LINE_TOTALS_OPERATION_READER,
  ROLLUP_QUERY_READER,
  type BoundLineTotals,
  type CompiledResolvedValue,
  type CompiledDerivedField,
  type CompiledTotalledRelation,
} from '../../canonical-model/src/line-totals.js';
import {
  hasTransitionGuards,
  TRANSITION_GUARD_OPERATION_READER,
  zeroComparesStoredMoney,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  bindOpenItems,
  declaresOpenItems,
  isOpenItemCarryIn,
  LEDGER_MAP_PUT_CAPABILITY,
  OPEN_ITEM_OPERATION_READER,
  type BoundOpenItems,
} from '../../canonical-model/src/open-item.js';
import {
  declaresProgress,
  PROGRESS_OPERATION_READER,
  bindProgress,
} from '../../canonical-model/src/progress.js';
import { DECLARED_REPORT_READER } from '../../canonical-model/src/declared-report.js';
import {
  REPORT_ANALYSIS_READER,
  REPORT_LINK_GROUP_SURFACE_READER,
  REPORT_MEASURE_READER,
} from '../../canonical-model/src/declared-report-v2.js';
import { REPORT_PIVOT_SURFACE_READER } from '../../canonical-model/src/report-pivot.js';
import {
  declaresReportChart,
  declaresReportChartGrid,
  REPORT_CHART_GRID_SURFACE_READER,
  REPORT_CHART_SURFACE_READER,
} from '../../canonical-model/src/report-chart.js';
import {
  readsPapers,
  REPORT_PAPERS_SURFACE_READER,
} from '../../canonical-model/src/report-papers.js';
import {
  billingReleaseTerms,
  RUNNING_CHARGE_SURFACE_READER,
} from '../../canonical-model/src/billing.js';
import {
  listNeedsRunningChargeReader,
  surfacesShowTotals,
} from '../../canonical-model/src/surface-list.js';
import { billingRoleBindings } from '../../canonical-model/src/billing-role-sources.js';
import {
  engineButtonsReader,
  hasScanStart,
  SCAN_START_SURFACE_READER,
  POPUP_READER,
  compiledPopups,
} from '../../canonical-model/src/popup-actions.js';
import { compilePresentation } from '../../canonical-model/src/surface-presentation.js';
import {
  PRESENTATION_BAR_SURFACE_READER,
  PRESENTATION_NEXT_SURFACE_READER,
  PRESENTATION_PAGE_SURFACE_READER,
  PRESENTATION_READER,
} from '../../canonical-model/src/surface-presentation-schema.js';
import {
  DATE_TIME_FIELD_READER,
  LINE_DATE_TIME_FIELD_READER,
  LINE_TRANSITION_OPERATION_READER,
  LONG_LIFECYCLE_READER,
  lineTransitionGuards,
  LINE_RELATION_READER,
  RECORD_TEMPLATE_READER,
  RECORD_TEMPLATE_OPERATION_READER,
  hasRecordTemplateBinding,
  LOGICAL_FIELD_READER,
  logicalFieldReaderFloor,
  type LogicalFieldBinding,
  type DateTimeBinding,
  ADDRESS_FIELD_READER,
  ADDRESS_MAP_READER,
  CONNECTOR_PAYLOAD,
  type AddressProjection,
  LINK_GROUP_SURFACE_READER,
  type SurfaceMap,
  MAP_VIEW_READER,
  BOARD_READER,
  CALENDAR_READER,
  COMPANY_ACCESS_INDEX_READER,
  STAFF_ROLES_SURFACE_READER,
  VIEWER_FILTER_SURFACE_READER,
  LIST_FILTER_SURFACE_READER,
  SHOWN_TOTAL_SURFACE_READER,
  listNeedsListFilterReader,
  isViewerBoundView,
  UNIQUE_SCOPE_SURFACE_READER,
  uniqueScope,
  foldsUniqueText,
  REPORT_SOURCE_READER,
  ACCOUNT_LINK_TARGET_MODEL_READER,
  boardPresentation,
  collectionFactLabels,
  type SurfaceCalendar,
  type BoardSource,
  type SurfaceBoard,
  bookingReaderFloor,
  hasBookingExactSet,
  BOOKING_EXACT_SET_OPERATION_READER,
  BOOKING_CLASS_OPERATION_READER,
  hasBookingClasses,
  hasBookingResourceBlocks,
  hasBookingEligibility,
  LAYOUT_SURFACE_READER,
  hidesFillFromFile,
  declaresShowWhen,
  LAYOUT_SHOW_WHEN_SURFACE_READER,
  LAYOUT_FILL_SURFACE_READER,
  LAYOUT_PARTS_SURFACE_READER,
  LAYOUT_SAME_NAME_SURFACE_READER,
  LAYOUT_TOTALS_SURFACE_READER,
  asksSameName,
  holdsParts,
  holdsPartTotals,
  FORM_PART_SURFACE_READER,
  TREE_PART_SURFACE_READER,
  holdsFormParts,
  REPLAYED_LAYOUT_READER,
  type SurfaceLayout,
  hasBookingOperations,
} from '@north-star/canonical-model';
import {
  CALCULATED_DISPLAY_QUERY_READER,
  type CalculatedDisplayProjectionEntry,
} from '../../canonical-model/src/calculated-display-projection.js';
import {
  DEFAULT_DISCLOSURE_TIER,
  LANGUAGE_VERSION,
  languageHasMaterializedStateFields,
  type NormalizedApplicationPackage,
  type SurfaceDocumentEditor,
  type SurfaceForm,
  type SurfaceComposition,
  type SurfaceList,
  type SurfaceLauncher,
  type SurfaceListFigures,
  type SurfaceListSupply,
  type FieldNumbering,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { ownNumberingOf } from '../../canonical-model/src/field-numbering.js';
import { requiredFormulaValidationOperationReader } from '../../canonical-model/src/formula-validation-reader.js';
import {
  CUSTOMER_DECISION_SURFACE_READER,
  CUSTOMER_LINK_DAYS_SURFACE_READER,
  CUSTOMER_LINK_READ_SURFACE_READER,
  CUSTOMER_LINK_SURFACE_READER,
  staysOpenForDays,
  staysReadableForDays,
  CUSTOMER_UPLOAD_SURFACE_READER,
  customerUploads,
  DOCUMENT_FILES_SURFACE_FLOOR,
  FILE_KINDS_SURFACE_READER,
  takesNewerFiles,
  DOCUMENT_TEMPLATES_SURFACE_FLOOR,
  DOCUMENTS_PAYLOAD_VERSION,
  RETIRED_SIGNATURE_SURFACE_READER,
  SIGNATURE_SURFACE_READER,
} from '../../canonical-model/src/documents.js';
import { LINE_CREATE_VALUES_SURFACE_FLOOR } from '../../canonical-model/src/surface-workspace.js';
import type { compileDocuments } from './documents.js';
import {
  WORKFLOW_PAYLOAD_VERSION,
  WORKFLOW_PROPOSES_SURFACE_READER,
  WORKFLOW_RUNTIME_CAPABILITY,
  WORKFLOW_SURFACE_FLOOR,
} from '../../canonical-model/src/workflows.js';
import { workflowGrantReaderFloor } from '../../canonical-model/src/workflow-trigger-events.js';
import {
  assertWorkflowTriggers,
  WorkflowGrantBindingError,
  WorkflowTriggerBindingError,
  workflowSdkBindingDigest,
} from './workflows.js';
import { hasStockCountWorkflow } from './conformance.js';

import {
  FORMULA_RULE_PAYLOAD_VERSION,
  type FormulaRulePayload,
} from './formula-validation-plan.js';
import { hashCanonical } from './hash.js';
import {
  deriveReversibility,
  REVERSIBILITY_AGENT_READER,
  type ReversibilityDeclaration,
  type ReversibilitySource,
} from './reversibility.js';
import { lowerQueryPredicate } from './predicate-lowering.js';
import {
  lowerStorageTargetV1,
  type StorageTargetPayloadV1,
} from './storage.js';
import {
  COMPILER_SEMANTIC_PROFILE_V2_VERSION,
  COMPILER_SEMANTIC_PROFILE_V3_VERSION,
  COMPILER_SEMANTIC_PROFILE_V4_VERSION,
  COMPILER_SEMANTIC_PROFILE_VERSION,
  compilerSemanticProfileAtLeast,
  COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION,
  FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION,
  GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION,
  HASH_DOMAINS,
  MODULE_INPUT_CONTRACT_VERSION,
  MODULE_INPUT_CONTRACT_V2_VERSION,
  MODULE_INPUT_CONTRACT_V3_VERSION,
  MODULE_INPUT_CONTRACT_V4_VERSION,
  OPERATIONS_AGENT_TOOL_IDS,
  POLICY_MODEL_VERSION,
  PROJECTION_FAMILY_IDS,
  VERIFICATION_PLAN_PAYLOAD_VERSION,
  VERIFICATION_SCENARIO_VERSION,
  type CompilerSemanticProfileVersion,
  type LogicalScope,
  type ProjectionFamilyId,
  type RuntimeCapabilityRequirement,
} from './protocol.js';

export interface ProjectionPayloadPlan {
  familyId: ProjectionFamilyId;
  instanceId: string;
  logicalScope: LogicalScope;
  payload: unknown;
  payloadSchemaVersion: string;
  requiredRuntimeCapability: RuntimeCapabilityRequirement;
}

/** One subject resolver shared by whole-model validation and lowering. */
export function verificationAssertionEntityId(
  packageRevision: VersionedNormalizedApplicationPackage,
  assertion: VersionedNormalizedApplicationPackage['assertions'][number],
): string | undefined {
  if (assertion.invocation.kind === 'queryInvocation') {
    const queryId = assertion.invocation.query.targetId;
    return packageRevision.queries.find((query) => query.queryId === queryId)
      ?.sourceEntity.targetId;
  }
  const operationId = assertion.invocation.operation.targetId;
  const operation = packageRevision.operations.find(
    (candidate) => candidate.operationId === operationId,
  );
  if (!operation) return undefined;
  if ('entity' in operation.effect) return operation.effect.entity.targetId;
  return packageRevision.queries.find(
    (query) => query.queryId === operation.readBack.targetId,
  )?.sourceEntity.targetId;
}

type LoweredProjectionFamily = Exclude<
  ProjectionFamilyId,
  typeof PROJECTION_FAMILY_IDS.storageTransition
>;

const payloadSchemaVersions: Record<LoweredProjectionFamily, string> = {
  [PROJECTION_FAMILY_IDS.connector]: CONNECTOR_PAYLOAD,
  [PROJECTION_FAMILY_IDS.documents]: DOCUMENTS_PAYLOAD_VERSION,
  [PROJECTION_FAMILY_IDS.workflow]: WORKFLOW_PAYLOAD_VERSION,
  [PROJECTION_FAMILY_IDS.agentDiscovery]:
    'northstar.agent-discovery-payload/v0-provisional',
  [PROJECTION_FAMILY_IDS.formulaRule]: FORMULA_RULE_PAYLOAD_VERSION,
  [PROJECTION_FAMILY_IDS.operationCatalog]:
    'northstar.operation-catalog-payload/v0-provisional',
  [PROJECTION_FAMILY_IDS.policyReferences]:
    'northstar.policy-references-payload/v0-provisional',
  [PROJECTION_FAMILY_IDS.queryCatalog]:
    'northstar.query-catalog-payload/v0-provisional',
  [PROJECTION_FAMILY_IDS.reporting]: 'northstar.reporting-payload/v1',
  [PROJECTION_FAMILY_IDS.semanticModel]:
    'northstar.semantic-model-payload/v0-provisional',
  [PROJECTION_FAMILY_IDS.storageTarget]:
    'northstar.storage-target-payload/v0-provisional',
  [PROJECTION_FAMILY_IDS.surfaceManifest]:
    FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION,
  [PROJECTION_FAMILY_IDS.verificationPlan]: VERIFICATION_PLAN_PAYLOAD_VERSION,
};

const MAX_PRIMARY_NAVIGATION_ENTRIES = 5;

const runtimeCapabilities: Record<
  LoweredProjectionFamily,
  RuntimeCapabilityRequirement
> = {
  [PROJECTION_FAMILY_IDS.connector]: {
    capabilityId: 'northstar.runtime:capability.connector',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.workflow]: {
    capabilityId: WORKFLOW_RUNTIME_CAPABILITY,
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.documents]: {
    capabilityId: 'northstar.runtime:capability.documents',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.agentDiscovery]: {
    capabilityId: 'northstar.runtime:capability.agent-discovery',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.formulaRule]: {
    capabilityId: 'northstar.runtime:capability.formula-rule',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.operationCatalog]: {
    capabilityId: 'northstar.runtime:capability.operation-catalog',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.policyReferences]: {
    capabilityId: 'northstar.runtime:capability.policy-references',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.queryCatalog]: {
    capabilityId: 'northstar.runtime:capability.query-catalog',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.reporting]: {
    capabilityId: 'northstar.runtime:capability.reporting-projection',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.semanticModel]: {
    capabilityId: 'northstar.runtime:capability.semantic-model',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.storageTarget]: {
    capabilityId: 'northstar.runtime:capability.storage-target',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.surfaceManifest]: {
    capabilityId: 'northstar.runtime:capability.surface-manifest',
    minimumVersion: 1,
  },
  [PROJECTION_FAMILY_IDS.verificationPlan]: {
    capabilityId: 'northstar.runtime:capability.verification-plan',
    minimumVersion: 1,
  },
};

export function lowerBaseProjectionPayloads(
  packageRevision: NormalizedApplicationPackage,
  previousStorageTarget: StorageTargetPayloadV1 | null = null,
  verificationPackageRevision: VersionedNormalizedApplicationPackage = packageRevision,
  // ADR-0047 §1 authorises projection dispatch on this axis; U5b is the first
  // consumer, so it is also the packet that wires it. Defaults to v0 so a
  // caller that does not pass one gets the oldest shape rather than the newest.
  compilerSemanticProfileVersion: CompilerSemanticProfileVersion = COMPILER_SEMANTIC_PROFILE_VERSION,
  formulaRules: FormulaRulePayload | null = null,
  calculatedFields: readonly CalculatedDisplayProjectionEntry[] = [],
  documents?: Extract<
    NonNullable<ReturnType<typeof compileDocuments>>,
    { payload: unknown }
  >['payload'],
  address?: AddressProjection,
  dateTimeBindings?: readonly DateTimeBinding[],
  logicalFieldBindings?: readonly LogicalFieldBinding[],
): ProjectionPayloadPlan[] {
  const namespace = packageRevision.package.namespace;
  const packageScope: LogicalScope = {
    kind: 'packageScope',
    scopeId: packageRevision.package.packageId,
  };
  const queryById = new Map(
    packageRevision.queries.map((query) => [query.queryId, query] as const),
  );

  const isModuleV1 = packageRevision.languageVersion === LANGUAGE_VERSION;
  // The AUTHORED version. `packageRevision` may be the dispatch alias; the
  // third parameter is the real revision and is the only reliable source here.
  const materializedStateFields = languageHasMaterializedStateFields(
    verificationPackageRevision.languageVersion,
  );
  const currentStorageTarget = isModuleV1
    ? lowerStorageTargetV1(
        packageRevision,
        previousStorageTarget,
        materializedStateFields,
        verificationPackageRevision,
        compilerSemanticProfileAtLeast(
          compilerSemanticProfileVersion,
          COMPILER_SEMANTIC_PROFILE_V4_VERSION,
        ),
      )
    : null;
  const confirmationRequiredFor = [
    ...verificationPackageRevision.entities
      .filter(
        (e) =>
          'requiresAssistantConfirmation' in e &&
          e.requiresAssistantConfirmation,
      )
      .map((e) => e.entityId),
    ...verificationPackageRevision.fields
      .filter(
        (f) =>
          'requiresAssistantConfirmation' in f &&
          f.requiresAssistantConfirmation,
      )
      .map((f) => f.fieldId),
  ];
  const operationCatalog = operationCatalogPayload(
    packageRevision,
    currentStorageTarget,
    compilerSemanticProfileVersion,
    verificationPackageRevision,
    lineTotalsOf(verificationPackageRevision),
    openItemsOf(verificationPackageRevision),
  );
  const imports = releaseRecordImports(
    verificationPackageRevision,
    operationCatalog.operations,
  );
  const surfaceManifest = surfaceManifestPayload(
    packageRevision,
    queryById,
    compilerSemanticProfileVersion,
    verificationPackageRevision,
    calculatedFields,
    imports,
  );
  // The reversibility declaration (AI-UNDO-1) needs the compiled input
  // contracts, which only current-language releases carry. The dispatch
  // alias's preconditions are placeholders (v3 decoration replaces them), so
  // the gates and lifecycles come from the authored revision's own.
  const authoredPreconditions = new Map(
    verificationPackageRevision.operations.map((operation) => [
      String(operation.operationId),
      operation.precondition as unknown,
    ]),
  );
  // ADR-0047: the key rides the cut, unadopted v3, so every adopted release
  // stays byte-identical and needs no agent-discovery floor 5.
  const reversibility =
    packageRevision.languageVersion === LANGUAGE_VERSION &&
    compilerSemanticProfileAtLeast(
      compilerSemanticProfileVersion,
      COMPILER_SEMANTIC_PROFILE_V3_VERSION,
    )
      ? deriveReversibility(
          (
            operationCatalog as {
              operations: Parameters<typeof deriveReversibility>[0];
            }
          ).operations.map((operation) => ({
            ...operation,
            precondition:
              authoredPreconditions.get(operation.operationId) ??
              operation.precondition,
          })),
          verificationPackageRevision as unknown as ReversibilitySource,
          new Set(confirmationRequiredFor),
        )
      : undefined;
  const agentCapability =
    runtimeCapabilities[PROJECTION_FAMILY_IDS.agentDiscovery];
  const agentFloor = Math.max(
    agentCapability.minimumVersion,
    confirmationRequiredFor.length > 0 ? 2 : 1,
    reversibility ? REVERSIBILITY_AGENT_READER : 1,
    placedThingsOf(verificationPackageRevision)
      ? PLACED_THINGS_AGENT_READER
      : 1,
    readySetsOf(verificationPackageRevision).length
      ? READY_SETS_AGENT_READER
      : 1,
    hasSavedListLayouts(verificationPackageRevision) ? 3 : 1,
    hasMetrics(verificationPackageRevision) ? 4 : 1,
  );
  const lineTotals = lineTotalsOf(verificationPackageRevision);
  const concurrentFloor = hasBookingExactSet(verificationPackageRevision)
    ? BOOKING_EXACT_SET_OPERATION_READER
    : declaresStagedChangeWriter(verificationPackageRevision)
      ? STAGED_CHANGE_WRITER_OPERATION_READER
      : declaresTransitionArguments(verificationPackageRevision)
        ? DECLARED_MOVE_ARGUMENT_OPERATION_READER
        : declaresMoveArguments(verificationPackageRevision)
          ? MOVE_ARGUMENT_OPERATION_READER
          : declaresCapabilityMoves(verificationPackageRevision)
            ? CAPABILITY_MOVE_OPERATION_READER
            : declaresMoveApprovals(verificationPackageRevision)
              ? MOVE_APPROVAL_OPERATION_READER
              : declaresDatedResolution(verificationPackageRevision)
                ? DATED_RESOLUTION_OPERATION_READER
                : declaresStatedTotal(verificationPackageRevision)
                  ? STATED_TOTAL_OPERATION_READER
                  : declaresProgress(verificationPackageRevision)
                    ? PROGRESS_OPERATION_READER
                    : lineTotals.resolved.size
                      ? RESOLVED_VALUE_OPERATION_READER
                      : quantityEntries(verificationPackageRevision).length
                        ? QUANTITY_ENTRY_OPERATION_READER
                        : declaresCustody(verificationPackageRevision)
                          ? CUSTODY_OPERATION_READER
                          : imports.size
                            ? RECORD_IMPORT_OPERATION_READER
                            : hasBookingEligibility(
                                  verificationPackageRevision,
                                ) ||
                                hasBookingResourceBlocks(
                                  verificationPackageRevision,
                                )
                              ? bookingReaderFloor(verificationPackageRevision)
                              : hasLineFills(verificationPackageRevision)
                                ? LINE_FILL_OPERATION_READER
                                : lineTotals.filteredAggregates ||
                                    validatesAggregates(
                                      verificationPackageRevision,
                                    )
                                  ? FILTERED_AGGREGATE_OPERATION_READER
                                  : lineTotals.dateMaths ||
                                      comparesDateTimes(
                                        verificationPackageRevision,
                                      )
                                    ? DATE_MATHS_OPERATION_READER
                                    : hasBookingClasses(
                                          verificationPackageRevision,
                                        )
                                      ? BOOKING_CLASS_OPERATION_READER
                                      : hasTransitionGuards(
                                            verificationPackageRevision,
                                          )
                                        ? TRANSITION_GUARD_OPERATION_READER
                                        : lineTotals.chained
                                          ? DERIVED_CHAIN_OPERATION_READER
                                          : 0;
  const operationFloor =
    postingOperationReaderFloors(
      verificationPackageRevision,
      concurrentFloor,
    )[0] ??
    (declaresDocumentTaxes(verificationPackageRevision)
      ? DOCUMENT_TAX_OPERATION_READER
      : lineTransitionGuards(verificationPackageRevision).size > 0
        ? LINE_TRANSITION_OPERATION_READER
        : hasDocumentPosting(verificationPackageRevision)
          ? DOCUMENT_POSTING_OPERATION_READER
          : declaresOpenItems(verificationPackageRevision)
            ? OPEN_ITEM_OPERATION_READER
            : lineTotals.derived.size ||
                lineTotals.createOnly.size ||
                lineTotals.totalled.size ||
                zeroComparesStoredMoney(verificationPackageRevision)
              ? LINE_TOTALS_OPERATION_READER
              : hasRecordTemplateBinding(verificationPackageRevision)
                ? RECORD_TEMPLATE_OPERATION_READER
                : hasBookingOperations(verificationPackageRevision)
                  ? bookingReaderFloor(verificationPackageRevision)
                  : formulaRules
                    ? requiredFormulaValidationOperationReader(
                        formulaRules.bindings.map(({ rule }) => rule),
                      )
                    : 'operationRoleNarrowings' in
                          verificationPackageRevision &&
                        verificationPackageRevision.operationRoleNarrowings
                      ? 2
                      : 1);
  const plans = [
    plan(
      PROJECTION_FAMILY_IDS.semanticModel,
      namespace,
      packageScope,
      semanticModelPayload(packageRevision),
      undefined,
      verificationPackageRevision.entities.some(
        (entity) => 'accountLinkTarget' in entity && entity.accountLinkTarget,
      )
        ? {
            ...runtimeCapabilities[PROJECTION_FAMILY_IDS.semanticModel],
            minimumVersion: ACCOUNT_LINK_TARGET_MODEL_READER,
          }
        : undefined,
    ),
    plan(
      PROJECTION_FAMILY_IDS.storageTarget,
      namespace,
      packageScope,
      currentStorageTarget ?? storageTargetPayload(packageRevision),
      isModuleV1 ? currentStorageTarget?.schemaVersion : undefined,
    ),
    plan(
      PROJECTION_FAMILY_IDS.queryCatalog,
      namespace,
      packageScope,
      queryCatalogPayload(packageRevision, currentStorageTarget),
      undefined,
      calculatedFields.length > 0 ||
        lineTotals.rollups.size > 0 ||
        lineTotals.derivedTotals.size > 0
        ? {
            ...runtimeCapabilities[PROJECTION_FAMILY_IDS.queryCatalog],
            minimumVersion: Math.max(
              calculatedFields.length > 0 ? CALCULATED_DISPLAY_QUERY_READER : 0,
              lineTotals.rollups.size > 0 ? ROLLUP_QUERY_READER : 0,
              lineTotals.derivedTotals.size > 0
                ? DERIVED_TOTAL_QUERY_READER
                : 0,
              lineTotals.filteredAggregates
                ? FILTERED_AGGREGATE_QUERY_READER
                : 0,
            ),
          }
        : undefined,
    ),
    plan(
      PROJECTION_FAMILY_IDS.operationCatalog,
      namespace,
      packageScope,
      operationCatalog,
      undefined,
      operationFloor > 1
        ? {
            ...runtimeCapabilities[PROJECTION_FAMILY_IDS.operationCatalog],
            minimumVersion: operationFloor,
          }
        : undefined,
    ),
    plan(
      PROJECTION_FAMILY_IDS.surfaceManifest,
      namespace,
      packageScope,
      surfaceManifest.payload,
      surfaceManifest.payloadSchemaVersion,
      surfaceManifest.requiredRuntimeCapability,
    ),
    plan(
      PROJECTION_FAMILY_IDS.policyReferences,
      namespace,
      packageScope,
      policyReferencesPayload(packageRevision),
    ),
    plan(
      PROJECTION_FAMILY_IDS.agentDiscovery,
      namespace,
      packageScope,
      agentDiscoveryPayload(
        packageRevision,
        verificationPackageRevision,
        confirmationRequiredFor,
        reversibility,
        notYetExecutable(verificationPackageRevision),
      ),
      undefined,
      agentFloor > agentCapability.minimumVersion
        ? { ...agentCapability, minimumVersion: agentFloor }
        : undefined,
    ),
    plan(
      PROJECTION_FAMILY_IDS.verificationPlan,
      namespace,
      packageScope,
      verificationPlanPayload(
        verificationPackageRevision,
        formulaRules,
        previousStorageTarget,
      ),
    ),
  ];
  if (isModuleV1) {
    plans.push(
      plan(
        PROJECTION_FAMILY_IDS.reporting,
        namespace,
        packageScope,
        reportingPayload(verificationPackageRevision),
      ),
    );
  }
  if (formulaRules || calculatedFields.length > 0) {
    plans.push(
      plan(PROJECTION_FAMILY_IDS.formulaRule, namespace, packageScope, {
        kind: 'formulaRulePayload',
        schemaVersion: FORMULA_RULE_PAYLOAD_VERSION,
        ...formulaRules,
        ...(calculatedFields.length > 0 ? { calculatedFields } : {}),
      }),
    );
  }
  if (
    verificationPackageRevision.languageVersion === 'v6' &&
    currentStorageTarget &&
    verificationPackageRevision.surfaces.some(
      (s) => s.report || ('measure' in s && s.measure),
    )
  ) {
    const registrations = lowerDeclaredReports(
      verificationPackageRevision,
      currentStorageTarget,
    );
    // REPORTS-1 slice 2: a v2 report body and a named measure each need
    // their own reader. Retired revisions stay in the stored definition, which
    // older readers strict-parse, so lifecycle does not lower the floor.
    const surfaces = verificationPackageRevision.surfaces;
    const reportFloor = Math.max(
      DECLARED_REPORT_READER,
      surfaces.some(
        (s) => s.report && s.report.body.version !== 'grouped-report/v1',
      )
        ? REPORT_ANALYSIS_READER
        : 0,
      surfaces.some((s) => s.report?.body.version === 'grouped-report/v3')
        ? REPORT_LINK_GROUP_SURFACE_READER
        : 0,
      surfaces.some((s) => s.report?.body.version === 'grouped-report/v4')
        ? REPORT_PIVOT_SURFACE_READER
        : 0,
      declaresReportChart(surfaces) ? REPORT_CHART_SURFACE_READER : 0,
      declaresReportChartGrid(surfaces) ? REPORT_CHART_GRID_SURFACE_READER : 0,
      readsPapers(surfaces) ? REPORT_PAPERS_SURFACE_READER : 0,
      surfaces.some((s) => s.report?.body.version === SOURCE_REPORT_VERSION)
        ? SOURCE_REPORT_SURFACE_READER
        : 0,
      surfaces.some((s) => makesSourceChoice(s.report?.body))
        ? SOURCE_CHOICE_SURFACE_READER
        : 0,
      // REPORT-TWO-1: an older reader strict-parses the choices of a report.
      surfaces.some(
        (s) =>
          s.report?.body.version === SOURCE_REPORT_VERSION &&
          usesTwoSides(s.report.body.engine),
      )
        ? BESIDE_SURFACE_READER
        : 0,
      surfaces.some((s) => makesRowPapers(s.report?.body))
        ? ROW_PAPER_SURFACE_READER
        : 0,
      // EXPLAIN-1: so it does the choice to say what changed.
      surfaces.some((s) => saysWhatChanged(s.report?.body))
        ? EXPLAIN_SURFACE_READER
        : 0,
      surfaces.some((s) => 'measure' in s && s.measure)
        ? REPORT_MEASURE_READER
        : 0,
    );
    for (const projection of plans) {
      if (projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest) {
        projection.requiredRuntimeCapability = {
          ...projection.requiredRuntimeCapability,
          minimumVersion: Math.max(
            reportFloor,
            projection.requiredRuntimeCapability.minimumVersion,
          ),
        };
      }
      if (!registrations.length) continue;
      if (projection.familyId === PROJECTION_FAMILY_IDS.queryCatalog)
        projection.payload = {
          ...(projection.payload as object),
          groupedReports: registrations,
        };
      else if (
        [
          PROJECTION_FAMILY_IDS.reporting,
          PROJECTION_FAMILY_IDS.verificationPlan,
          PROJECTION_FAMILY_IDS.agentDiscovery,
          PROJECTION_FAMILY_IDS.policyReferences,
        ].some((f) => f === projection.familyId)
      )
        projection.payload = {
          ...(projection.payload as object),
          groupedReports: registrations.map((r) => ({
            reportId: r.revision.reportId,
            revisionId: r.revision.revisionId,
            queryId: r.queryId,
            surfaceId: r.surfaceId,
          })),
        };
    }
  }
  if (
    verificationPackageRevision.languageVersion === 'v6' &&
    hasOpenItemAccounts(verificationPackageRevision)
  ) {
    const registrations = declaredOpenItemDetails(verificationPackageRevision);
    for (const projection of plans) {
      if (
        projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest ||
        projection.familyId === PROJECTION_FAMILY_IDS.queryCatalog
      ) {
        projection.requiredRuntimeCapability = {
          ...projection.requiredRuntimeCapability,
          minimumVersion: Math.max(
            projection.requiredRuntimeCapability.minimumVersion,
            projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest
              ? OPEN_ITEM_ACCOUNT_SURFACE_READER
              : OPEN_ITEM_DETAIL_QUERY_READER,
          ),
        };
      }
      if (projection.familyId === PROJECTION_FAMILY_IDS.queryCatalog)
        projection.payload = {
          ...(projection.payload as object),
          openItemDetails: registrations,
          reportReadModels: registrations.map(agingReportSource),
        };
      else if (
        [
          PROJECTION_FAMILY_IDS.agentDiscovery,
          PROJECTION_FAMILY_IDS.reporting,
          PROJECTION_FAMILY_IDS.policyReferences,
          PROJECTION_FAMILY_IDS.verificationPlan,
        ].some((f) => f === projection.familyId)
      )
        projection.payload = {
          ...(projection.payload as object),
          reportReadModels: registrations.map(agingReportSource),
          openItemDetails: registrations.map(
            ({ surfaceId, queryId, population }) => ({
              surfaceId,
              queryId,
              population,
            }),
          ),
        };
    }
  }
  if (imports.size) {
    const writers = new Set([...imports.values()].map((d) => d.operationId));
    for (const [family, id, floor] of [
      ['query', PROJECTION_FAMILY_IDS.queryCatalog, RECORD_IMPORT_QUERY_READER],
      [
        'operation',
        PROJECTION_FAMILY_IDS.operationCatalog,
        RECORD_IMPORT_OPERATION_READER,
      ],
    ] as const) {
      const catalog = plans.find((p) => p.familyId === id)!;
      catalog.payload = {
        ...(catalog.payload as object),
        ...(family === 'operation'
          ? {
              operations: operationCatalog.operations.map((o) =>
                writers.has(o.operationId)
                  ? {
                      ...o,
                      importProvisional: scalarCreateProvisional(
                        o.inputContract?.assignedFields,
                      ),
                    }
                  : o,
              ),
            }
          : {}),
        recordImportCapabilities: recordImportCapabilities(
          imports.keys(),
          family,
        ),
      };
      catalog.requiredRuntimeCapability = {
        ...catalog.requiredRuntimeCapability,
        minimumVersion: Math.max(
          floor,
          catalog.requiredRuntimeCapability.minimumVersion,
        ),
      };
    }
  }
  if (documents) {
    const catalogs = new Set<ProjectionFamilyId>([
      PROJECTION_FAMILY_IDS.agentDiscovery,
      PROJECTION_FAMILY_IDS.queryCatalog,
      PROJECTION_FAMILY_IDS.operationCatalog,
      PROJECTION_FAMILY_IDS.surfaceManifest,
    ]);
    for (const projection of plans) {
      if (catalogs.has(projection.familyId)) {
        projection.payload = {
          ...(projection.payload as object),
          documentBindings: documents.bindings,
          ...(documents.customerLinks && {
            customerLinks: documents.customerLinks,
            contactTasks: documents.contactTasks,
          }),
          ...(documents.templates && {
            documentTemplatePointers: documents.templates.pointers,
          }),
        };
      }
      if (projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest) {
        projection.requiredRuntimeCapability = {
          ...projection.requiredRuntimeCapability,
          minimumVersion: Math.max(
            projection.requiredRuntimeCapability.minimumVersion,
            Math.max(
              // SIGN-SLOT-CUSTOMIZE S1: a retired slot needs the reader that
              // knows it is retired.
              documents.fields.some(
                (field) =>
                  field.type === 'signature' && field.lifecycle === 'retired',
              )
                ? RETIRED_SIGNATURE_SURFACE_READER
                : 0,
              // X14 Sign: a signature slot or a sign link needs the reader
              // that shows and signs it; neither leaves the bytes unchanged.
              documents.fields.some((field) => field.type === 'signature') ||
                documents.customerLinks?.some(
                  ({ purpose }) => purpose.kind === 'sign',
                )
                ? SIGNATURE_SURFACE_READER
                : 0,
              documents.customerLinks?.some(
                ({ purpose }) => purpose.kind === 'decide',
              )
                ? CUSTOMER_DECISION_SURFACE_READER
                : documents.customerLinks
                  ? CUSTOMER_LINK_SURFACE_READER
                  : 0,
              customerUploads(documents) ? CUSTOMER_UPLOAD_SURFACE_READER : 0,
              // FILE-ROOM-1: nor a kind or a size it would refuse.
              documents.categories?.some(takesNewerFiles)
                ? FILE_KINDS_SURFACE_READER
                : 0,
              documents.customerLinks?.some(staysOpenForDays)
                ? CUSTOMER_LINK_DAYS_SURFACE_READER
                : 0,
              documents.customerLinks?.some(staysReadableForDays)
                ? CUSTOMER_LINK_READ_SURFACE_READER
                : 0,
              documents.templates?.revisions.some(
                (revision) => revision.documentKind === 'customerStatement',
              )
                ? STATEMENT_SURFACE_READER
                : 0,
              // PAPERS-LINKED-1: an older reader knows neither block.
              documents.templates?.revisions.some(printsLinkedRecords)
                ? LINKED_PAPER_SURFACE_READER
                : 0,
              // PAPER-NAMES-1: nor whose field a printed one is.
              documents.templates?.revisions.some(printsLinkedNames)
                ? LINKED_NAME_SURFACE_READER
                : 0,
              // SCAN-1: nor a code on a paper, nor a label.
              documents.templates?.revisions.some(printsCodes)
                ? PAPER_CODE_SURFACE_READER
                : 0,
              // PAPERS-GAPS-1: nor what to do with an empty field, or an order.
              documents.templates?.revisions.some(usesPaperGaps)
                ? PAPER_GAPS_SURFACE_READER
                : 0,
              // PAY-FILE-1: nor an amount in words.
              documents.templates?.revisions.some(printsAmountInWords)
                ? AMOUNT_WORDS_SURFACE_READER
                : 0,
              // YEAR-SLIPS-1: nor a layout for the rows of a report.
              documents.templates?.revisions.some(isRowPaper)
                ? ROW_PAPER_SURFACE_READER
                : 0,
            ) ||
              (documents.templates
                ? DOCUMENT_TEMPLATES_SURFACE_FLOOR
                : DOCUMENT_FILES_SURFACE_FLOOR),
          ),
        };
      }
    }
    plans.push(
      plan(PROJECTION_FAMILY_IDS.documents, namespace, packageScope, documents),
    );
  }
  if (address) {
    const consumers = [
      PROJECTION_FAMILY_IDS.queryCatalog,
      PROJECTION_FAMILY_IDS.operationCatalog,
      PROJECTION_FAMILY_IDS.surfaceManifest,
    ] as string[];
    for (const projection of plans.filter((p) =>
      consumers.includes(p.familyId),
    )) {
      projection.payload = {
        ...(projection.payload as object),
        addressBindings: address.bindings,
      };
      if (projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest)
        projection.requiredRuntimeCapability = {
          ...projection.requiredRuntimeCapability,
          minimumVersion: Math.max(
            projection.requiredRuntimeCapability.minimumVersion,
            address.viewports?.length
              ? MAP_VIEW_READER
              : address.placements.length
                ? ADDRESS_MAP_READER
                : ADDRESS_FIELD_READER,
          ),
        };
    }
    plans.push(
      plan(PROJECTION_FAMILY_IDS.connector, namespace, packageScope, address),
    );
  }
  // ADR-0087: each consumer carries the same bindings and the surface reader
  // floor rises to the dateTime rung. Omission emits nothing.
  if (dateTimeBindings?.length) {
    const consumers = [
      PROJECTION_FAMILY_IDS.queryCatalog,
      PROJECTION_FAMILY_IDS.operationCatalog,
      PROJECTION_FAMILY_IDS.surfaceManifest,
    ] as string[];
    for (const projection of plans.filter((p) =>
      consumers.includes(p.familyId),
    )) {
      projection.payload = {
        ...(projection.payload as object),
        dateTimeBindings,
      };
      if (projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest)
        projection.requiredRuntimeCapability = {
          ...projection.requiredRuntimeCapability,
          minimumVersion: Math.max(
            projection.requiredRuntimeCapability.minimumVersion,
            // LINE-ROWS-1 (G7): a line row's date-time needs the line rung.
            dateTimeBindings.some((binding) =>
              packageRevision.relations.some(
                (relation) =>
                  relation.ownership === 'parentScopedChild' &&
                  relation.sourceEntity.targetId === binding.entityId,
              ),
            )
              ? LINE_DATE_TIME_FIELD_READER
              : DATE_TIME_FIELD_READER,
          ),
        };
    }
  }
  // CUSTOMIZE-6: the surface manifest carries each active logical field's
  // scale, currency and unit, and any declaration (active or retired) raises
  // the surface reader floor, since older readers strict-parse the stored
  // definition. Omission emits nothing.
  if (logicalFieldBindings) {
    // Each declared allowed-values list joins its field's write contract, so
    // every create and update refuses any other value (CUSTOMIZE-6).
    const allowed = new Map(
      logicalFieldBindings.flatMap((binding) =>
        binding.allowedValues
          ? [[String(binding.fieldId), binding.allowedValues] as const]
          : [],
      ),
    );
    if (allowed.size) {
      const catalog = plans.find(
        (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
      )!;
      const payload = catalog.payload as {
        operations: { inputContract?: { fields: Record<string, unknown>[] } }[];
      };
      catalog.payload = {
        ...payload,
        operations: payload.operations.map((operation) =>
          operation.inputContract?.fields.some((f) =>
            allowed.has(String(f.fieldId)),
          )
            ? {
                ...operation,
                inputContract: {
                  ...operation.inputContract,
                  fields: operation.inputContract.fields.map((f) =>
                    allowed.has(String(f.fieldId))
                      ? {
                          ...f,
                          allowedTexts: [...allowed.get(String(f.fieldId))!],
                        }
                      : f,
                  ),
                },
              }
            : operation,
        ),
      };
    }
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      logicalFieldBindings,
    };
    surface.requiredRuntimeCapability = {
      ...surface.requiredRuntimeCapability,
      minimumVersion: Math.max(
        surface.requiredRuntimeCapability.minimumVersion,
        // Line tables and header-read currencies need the line rung.
        logicalFieldReaderFloor(
          packageRevision as Parameters<typeof logicalFieldReaderFloor>[0],
        ) ?? LOGICAL_FIELD_READER,
      ),
    };
  }
  if (
    verificationPackageRevision.languageVersion === 'v6' &&
    verificationPackageRevision.billingPlans
  ) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    const billingPlans = verificationPackageRevision.billingPlans;
    // G1: each role read beyond a stored value of the billed record, as the
    // binder resolved it (the binding check has already refused a plan whose
    // roles cannot bind). Omitted when every role reads as before.
    const roleBindings = billingRoleBindings(verificationPackageRevision) ?? [];
    const terms = billingReleaseTerms(billingPlans, roleBindings);
    surface.payload = {
      ...(surface.payload as object),
      billingPlans,
      ...(roleBindings.length > 0 && { billingRoleSources: roleBindings }),
      ...(terms.calculation && {
        billingCalculationVersion: terms.calculation,
      }),
    };
    surface.requiredRuntimeCapability = {
      ...surface.requiredRuntimeCapability,
      minimumVersion: Math.max(
        terms.floor,
        surface.requiredRuntimeCapability.minimumVersion,
      ),
    };
  }
  // LOT-SERIAL-2: a Task whose rows take lot or serial numbers.
  if (takesStockNumbers(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.requiredRuntimeCapability = {
      ...surface.requiredRuntimeCapability,
      minimumVersion: Math.max(
        STOCK_NUMBERS_SURFACE_READER,
        surface.requiredRuntimeCapability.minimumVersion,
      ),
    };
  }
  // SEND-MAIL-1: what may be sent by email, resolved, rides the operation
  // catalog: the operation is worked out from it, and the database reads it.
  if (declaresDocumentEmail(verificationPackageRevision)) {
    const catalog = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )!;
    catalog.payload = {
      ...(catalog.payload as object),
      documentEmails: bindDocumentEmails(verificationPackageRevision),
    };
  }
  // SERVICE-DUE-1: the resolved readings and rules ride the surface manifest;
  // the operation catalog's floor asks for a runtime that keeps them.
  if (declaresDueAgain(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      dueAgain: bindDueAgain(verificationPackageRevision),
    };
  }
  // RECORD-FOLLOWS-1: the resolved followers ride the surface manifest; the
  // operation catalog's floor asks for a runtime that keeps them.
  if (declaresRecordFollowers(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      recordFollowers: bindRecordFollowers(verificationPackageRevision),
    };
  }
  // BUDGET-CHARTS-1: the type a company calls its budget rides the surface
  // manifest; the operation catalog's floor asks for a runtime that reads it.
  const companyBudget = bindCompanyBudget(verificationPackageRevision);
  if (companyBudget) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = { ...(surface.payload as object), companyBudget };
  }
  // SMALL-GAPS-271: what is ordered for a record, resolved for its page.
  if (orderedCostsOf(verificationPackageRevision).length) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      orderedCosts: bindOrderedCosts(verificationPackageRevision),
    };
  }
  // FIRST-PAGE-1: the pages of the roles, and the days stages are due by.
  if (
    declaresFirstPages(verificationPackageRevision) ||
    declaresOwnPages(verificationPackageRevision) ||
    declaresStepDeadlines(verificationPackageRevision)
  ) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      ...(declaresFirstPages(verificationPackageRevision) && {
        firstPages: firstPagesOf(verificationPackageRevision),
        firstPageRoles: firstPageRoles(verificationPackageRevision),
      }),
      // PAGES-1: and the pages of the company's own.
      ...(declaresOwnPages(verificationPackageRevision) && {
        ownPages: ownPagesOf(verificationPackageRevision),
      }),
      ...(declaresStepDeadlines(verificationPackageRevision) && {
        stepDeadlines: bindStepDeadlines(verificationPackageRevision),
      }),
    };
  }
  // OUTSIDE-1: what of a type an outsider may be shown, and on which pages.
  // Only the preview for staff reads it.
  if (declaresOutsideViews(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      outsideViews: bindOutsideViews(verificationPackageRevision),
    };
  }
  if (declaresOutsidePages(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      outsidePages: outsidePagesOf(verificationPackageRevision),
    };
  }
  if (declaresOutsideForms(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      outsideForms: bindOutsideForms(verificationPackageRevision),
    };
  }
  // ARRANGE-MENU-1: the menu as it is drawn: what came later is in its place.
  if (ownMenuOf(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      ownMenu: menuOfRelease(verificationPackageRevision),
    };
  }
  // MENU-COUNT-1: the entries of the menu that say how many there are.
  const menuCounts = menuCountsOf(verificationPackageRevision);
  if (menuCounts.length) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = { ...(surface.payload as object), menuCounts };
  }
  // ROUTES-3: the place plans, with every name and list the engine reads by.
  if (declaresPlacePlans(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      placePlans: bindPlacePlans(verificationPackageRevision),
    };
  }
  // OUTSIDE-1, E: how long records are kept. The page of a rule reads it.
  if (declaresErasings(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      erasings: erasingsOf(verificationPackageRevision),
      erasingWords: erasingNoteOf(verificationPackageRevision).rules,
    };
  }
  // SCREENS-UPGRADE-1: how the application looks.
  const look = companyLookOf(verificationPackageRevision);
  if (look) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = { ...(surface.payload as object), companyLook: look };
  }
  // NEW-BESIDE-1: what can be added from a form that links to it.
  if (declaresNewBeside(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      newBeside: bindNewBeside(verificationPackageRevision),
    };
  }
  // HISTORY-1: the types whose page lists its changes, with every name the
  // list can need; the operation catalog's floor asks for a runtime that reads it.
  if (declaresChangeHistory(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      changeHistories: bindChangeHistories(verificationPackageRevision),
    };
  }
  // ASKED-SHORT-1: of which types an ask that was not to be had is kept.
  if (declaresAskedShort(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      askedShort: bindAskedShort(verificationPackageRevision),
    };
  }
  // GOING-OUT-1: how far ahead a date lies before a form says so.
  if (declaresFarDates(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      farDates: farDatesIn(verificationPackageRevision),
    };
  }
  // BILL-FIRST-1: how many days back the stock engine takes a date.
  if (declaresStockBack(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      stockBack: stockBackIn(verificationPackageRevision),
    };
  }
  // LINK-SET-LATER S3: the types whose link may change, with every name what
  // follows from it can need.
  if (declaresLaterLink(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      linkChangeTypes: bindLinkChangeTypes(
        verificationPackageRevision,
        laterLinks(verificationPackageRevision).map((one) => one.entityId),
      ),
    };
  }
  // IMPORT-FILE-1: the types whose list takes a file of records.
  if (declaresFileImport(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      fileImports: bindFileImports(verificationPackageRevision),
    };
  }
  // SCAN-1: the types whose records can have codes.
  if (declaresRecordCodes(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      recordCodes: bindRecordCodes(verificationPackageRevision),
    };
  }
  // COPY-RECORD-1: what each copy takes along.
  if (declaresRecordCopy(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      recordCopies: bindRecordCopies(verificationPackageRevision),
    };
  }
  // PARTNER-CODES-1: the types whose rows are the codes of a partner.
  if (declaresPartnerCodes(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      partnerCodes: bindPartnerCodes(verificationPackageRevision),
    };
  }
  // OTHER-NAMES-1: the types whose rows are other names, or words.
  if (declaresOtherNames(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      otherNames: bindOtherNames(verificationPackageRevision),
    };
  }
  // RECORD-TREE-1: the links by which records stand in a tree.
  if (declaresRecordTrees(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      recordTrees: bindRecordTrees(verificationPackageRevision),
    };
  }
  // CLOSE-LIST-1: the presses that wait until lists are empty.
  if (declaresReadyBefore(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      readyBefore: bindReadyBefore(verificationPackageRevision),
    };
  }
  // BOOKS-MONTH-1: which parts a company added; the operation catalog's floor
  // asks for a runtime that has their pages.
  if (declaresMonthlyBooks(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      ...bindMonthlyBooks(verificationPackageRevision),
    };
  }
  // ACCRUE-1: what is expected, with everything it goes by.
  if (declaresNoBillYet(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      noBillYet: bindNoBillYet(verificationPackageRevision),
    };
  }
  // INTERCO-BILL-1: which bill type an invoice becomes in our other companies.
  if (declaresOwnCompanyBills(verificationPackageRevision)) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      ...bindOwnCompanyBills(verificationPackageRevision),
    };
  }
  // X5-DOCGEN: the declared generations ride the surface manifest, read by
  // the generate capability; the surface reader rises to rung 101.
  const generations = documentGenerationsOf(verificationPackageRevision);
  if (generations.length > 0) {
    const surface = plans.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!;
    surface.payload = {
      ...(surface.payload as object),
      documentGenerations: boundLineMoves(
        verificationPackageRevision,
        boundTakeBacks(
          verificationPackageRevision,
          namedDrafts(verificationPackageRevision, generations),
        ),
      ),
    };
    surface.requiredRuntimeCapability = {
      ...surface.requiredRuntimeCapability,
      minimumVersion: Math.max(
        // Slice 2: a `bill` generation needs the reader that parses it.
        generations.some((g) => g.target.kind === 'bill')
          ? DOCGEN_BILL_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // X5-DOCGEN-3a: a per-line Raise needs the reader that parses it.
        generations.some((g) => g.target.kind === 'create' && g.target.perLine)
          ? DOCGEN_PER_LINE_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // MANY-MAKERS-1: one record for each linked record.
        generations.some(
          (g) => g.target.kind === 'create' && g.target.perLinked,
        )
          ? DOCGEN_PER_LINKED_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // X5-DOCGEN-3b: a Raise into a built-in type (no back link, stamps).
        generations.some(
          (g) =>
            g.target.kind === 'create' &&
            !/:entity\.custom_/u.test(g.target.entityId),
        )
          ? DOCGEN_BUILT_IN_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // DOCUMENT-FROM-SOURCE-1: copying only the short lines.
        generations.some(
          (g) =>
            g.target.kind === 'create' &&
            createdLists(g.target).some((one) => one.shortfall),
        )
          ? DOCGEN_SHORTFALL_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // BUILTIN-LINKS-2: the press checks each copied line's unit.
        generations.some(
          (g) =>
            g.target.kind === 'create' &&
            createdLists(g.target).some((one) => one.unit),
        )
          ? DOCGEN_LINE_UNIT_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // MAKE-STOCK-1: one line made from the record itself.
        generations.some(
          (g) => g.target.kind === 'create' && g.target.ownLine !== undefined,
        )
          ? DOCGEN_OWN_LINE_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // OUTSIDE-1-A5: several lists, chosen lines, choices, addresses.
        declaresCreatedLists(
          verificationPackageRevision as Parameters<
            typeof declaresCreatedLists
          >[0],
          generations,
        )
          ? DOCGEN_LISTS_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // OUTSIDE-1-A6: the files that go along.
        declaresCreatedFiles(generations)
          ? DOCGEN_FILES_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // SUPPLIER-CREDIT-1: each new line links to the line it came from.
        declaresGenerationLineLink(generations)
          ? DOCGEN_LINE_LINK_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // BILLABLE-SOURCES-1: a collect generation needs its reader.
        generations.some((g) => g.target.kind === 'collect')
          ? DOCGEN_COLLECT_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // RATED-SOURCES-1: a source priced by a calculation needs its reader.
        generations.some(
          (g) =>
            g.target.kind === 'collect' &&
            g.target.sources.some((src) => src.price.kind === 'calculated'),
        )
          ? DOCGEN_RATED_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // BILL-TAKEN-1: billing what lines took needs its reader.
        generations.some(
          (g) => g.target.kind === 'bill' && g.target.lines.kind === 'taken',
        )
          ? DOCGEN_TAKEN_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // EVERY-LINKED-1: a runtime without it would bill the whole line.
        generations.some(
          (g) =>
            g.target.kind === 'bill' &&
            g.target.lines.kind === 'relation' &&
            g.target.lines.share !== undefined,
        )
          ? DOCGEN_SHARE_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // HOURS-TO-BILL-1: a bill of clocked time needs its reader.
        generations.some(
          (g) => g.target.kind === 'bill' && g.target.lines.kind === 'time',
        )
          ? DOCGEN_TIME_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // RETURN-CREDIT-1: a credit for what came back needs its reader.
        generations.some((g) => g.target.kind === 'credit')
          ? DOCGEN_CREDIT_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // CREDIT-AHEAD-1: a credit for time not used needs its reader.
        generations.some((g) => g.target.kind === 'unusedTime')
          ? BILLING_UNUSED_TIME_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // CLOCK-FIX-1: a credit for corrected time needs its reader.
        generations.some((g) => g.target.kind === 'correctedTime')
          ? CORRECTED_TIME_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // START-UNDO-1: a runtime without it would not know what it undoes.
        generations.some(isTakeBack)
          ? TAKE_BACK_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // LINES-MOVE-1: a runtime without it would not know what moves.
        generations.some(isLineMove)
          ? LINE_MOVE_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // PRICED-SUPPLY-1: a runtime without it would bill a priced line's
        // amount before its discount.
        generations.some(
          (g) =>
            g.target.kind === 'bill' &&
            g.target.lines.kind === 'relation' &&
            billsPricedLines(verificationPackageRevision, {
              lines: g.target.lines,
            }),
        )
          ? DOCGEN_PRICED_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // SMALL-GAPS-275: a button that names what is ready to bill.
        generations.some((g) => g.readyStateIds !== undefined)
          ? DOCGEN_READY_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // STAGE-BILLS-1: a button whose lines say how they are billed.
        generations.some((g) => g.rules !== undefined)
          ? DOCGEN_RULES_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // LAST-RULES-1: a cost that is read from the supplier's bill.
        generations.some((g) => g.rules?.difference?.bought !== undefined)
          ? DOCGEN_BOUGHT_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // TIME-PRICE-1: a line worked out from the others.
        generations.some((g) => g.rules?.workedOut !== undefined)
          ? DOCGEN_WORKED_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // PICK-1: a bill that has the day on which it is made.
        generations.some(
          ({ target }) => target.kind === 'bill' && target.dated !== undefined,
        )
          ? DOCGEN_DATED_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // INVOICE-WORDS-1: a line that says what is billed needs its reader.
        generations.some(declaresLineWords)
          ? DOCGEN_WORDS_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        // TOGETHER-1: a customer of each line.
        generations.some(
          ({ target }) =>
            target.kind === 'bill' &&
            customerOnLine(
              verificationPackageRevision.relations.map((one) => ({
                relationId: one.relationId,
                sourceEntityId: one.sourceEntity.targetId,
              })),
              target,
            ),
        )
          ? DOCGEN_LINE_CUSTOMER_SURFACE_READER
          : DOCGEN_SURFACE_READER,
        surface.requiredRuntimeCapability.minimumVersion,
      ),
    };
  }
  return plans;
}

export function appendWorkflowProjection(
  plans: ProjectionPayloadPlan[],
  revision: VersionedNormalizedApplicationPackage,
  kept: readonly string[] = [],
): void {
  if (revision.languageVersion !== 'v6' || !revision.workflows) return;
  const catalogue = engineCatalogue(revision);
  const operations = plans.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!.payload;
  const queries = plans.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.queryCatalog,
  )!.payload;
  const surface = plans.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  // Each member raises the floor to its own rung (B6), never "any object".
  const floorOf = (some: readonly WorkflowDefinition[]) =>
    assertWorkflowTriggers(
      some,
      plans.find(
        ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.storageTarget,
      )?.payload,
      operations,
      revision,
    );
  // CODE-FLOW-1: one that rests is named, and is not there for this release.
  const rests = (workflow: WorkflowDefinition) => {
    if (workflowRestsBecause(revision, workflow, catalogue)) return true;
    if (!kept.includes(workflow.workflowId)) return false;
    try {
      floorOf([workflow]);
      workflowSdkBindingDigest(workflow.grants, operations, queries);
      return false;
    } catch (error) {
      if (
        error instanceof WorkflowTriggerBindingError ||
        error instanceof WorkflowGrantBindingError
      )
        return true;
      throw error;
    }
  };
  const resting = revision.workflows.filter(rests);
  const workflows = revision.workflows.filter(
    (workflow) => !resting.includes(workflow),
  );
  const triggerFloor = floorOf(workflows);
  surface.requiredRuntimeCapability = {
    ...surface.requiredRuntimeCapability,
    minimumVersion: Math.max(
      surface.requiredRuntimeCapability.minimumVersion,
      WORKFLOW_SURFACE_FLOOR,
      triggerFloor,
      workflowGrantReaderFloor(workflows),
      resting.length ? WORKFLOW_PROPOSES_SURFACE_READER : 0,
    ),
  };
  plans.push(
    plan(
      PROJECTION_FAMILY_IDS.workflow,
      revision.package.namespace,
      { kind: 'packageScope', scopeId: revision.package.packageId },
      {
        kind: 'workflowPayload',
        schemaVersion: WORKFLOW_PAYLOAD_VERSION,
        // What its author would like it to do alone runs nothing: the page of an
        // owner reads it from the design.
        workflows: workflows.map((workflow) => ({
          ...withoutWishes(workflow),
          sdkDigest: workflowSdkBindingDigest(
            workflow.grants,
            operations,
            queries,
          ),
        })),
        ...(resting.length && {
          resting: resting.map(({ workflowId }) => workflowId),
        }),
      },
    ),
  );
}

/**
 * The compiled catalog entry for the v4 legal-entity operand. The gateway
 * reads exactly this to learn that a query requires a scope, which declared
 * parameter carries it, and how many entities that parameter admits — so the
 * query contract and the execution contract have one authority, not two.
 *
 * An absent member means the query declares no operand. It never means "all".
 */
export function legalEntityScopeCatalogEntry(
  query: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const scope = query.legalEntityScope;
  return scope === undefined
    ? {}
    : { legalEntityScope: structuredClone(scope) };
}

/**
 * Declared query parameters, compiled for every branch that has them. v3 emits
 * this for aggregates only; v4 row queries carry it too, because a Q0 read of
 * an entity-owned family needs the same operand an aggregate does.
 */
export function queryParameterCatalogEntries(
  query: Readonly<Record<string, unknown>>,
): readonly Readonly<Record<string, unknown>>[] {
  const parameters = query.parameters;
  if (!Array.isArray(parameters)) return [];
  return parameters.map((parameter: Record<string, unknown>) => ({
    orderKey: parameter.orderKey,
    parameterId: parameter.parameterId,
    parameterType: structuredClone(parameter.parameterType),
  }));
}

export function requiredProjectionFamily(
  requirement: string,
): ProjectionFamilyId | null {
  const mapping: Record<string, ProjectionFamilyId | null> = {
    agent: PROJECTION_FAMILY_IDS.agentDiscovery,
    operation: PROJECTION_FAMILY_IDS.operationCatalog,
    policy: PROJECTION_FAMILY_IDS.policyReferences,
    query: PROJECTION_FAMILY_IDS.queryCatalog,
    reporting: PROJECTION_FAMILY_IDS.reporting,
    storage: PROJECTION_FAMILY_IDS.storageTarget,
    surface: PROJECTION_FAMILY_IDS.surfaceManifest,
    verification: PROJECTION_FAMILY_IDS.verificationPlan,
  };
  return mapping[requirement] ?? null;
}

function plan(
  familyId: LoweredProjectionFamily,
  namespace: string,
  logicalScope: LogicalScope,
  payload: unknown,
  payloadSchemaVersion?: string,
  requiredRuntimeCapability?: RuntimeCapabilityRequirement,
): ProjectionPayloadPlan {
  const suffix = familyId.slice(familyId.lastIndexOf('.') + 1);
  return {
    familyId,
    instanceId: `${namespace}:projection.${suffix}`,
    logicalScope,
    payload,
    payloadSchemaVersion:
      payloadSchemaVersion ?? payloadSchemaVersions[familyId],
    requiredRuntimeCapability:
      requiredRuntimeCapability ?? runtimeCapabilities[familyId],
  };
}

/**
 * PUBLISH-SET-1: the semantic constructs a compiled release's semantic model
 * holds, computed from the normalized package alone, so a change set's
 * per-member review sections compare two states that are never compiled
 * against each other.
 */
export function semanticModelConstructs(
  packageRevision: NormalizedApplicationPackage,
): readonly {
  readonly constructKind: string;
  readonly semanticFingerprint: string;
  readonly subjectId: string;
}[] {
  return (
    semanticModelPayload(packageRevision) as {
      constructs: {
        constructKind: string;
        semanticFingerprint: string;
        subjectId: string;
      }[];
    }
  ).constructs;
}

function semanticModelPayload(
  packageRevision: NormalizedApplicationPackage,
): unknown {
  const constructs: Array<{
    constructKind: string;
    semanticFingerprint: string;
    subjectId: string;
  }> = [];
  const add = (constructKind: string, subjectId: string, value: unknown) => {
    constructs.push({
      constructKind,
      semanticFingerprint: hashCanonical(HASH_DOMAINS.semanticConstruct, value)
        .digest,
      subjectId,
    });
  };

  add(
    packageRevision.package.kind,
    packageRevision.package.packageId,
    packageRevision.package,
  );
  addFamily(constructs, packageRevision.modules, 'moduleId');
  addFamily(constructs, packageRevision.entities, 'entityId');
  addFamily(constructs, packageRevision.fields, 'fieldId');
  addFamily(constructs, packageRevision.relations, 'relationId');
  addFamily(constructs, packageRevision.surfaces, 'surfaceId');
  addFamily(constructs, packageRevision.queries, 'queryId');
  addFamily(constructs, packageRevision.operations, 'operationId');
  addFamily(constructs, packageRevision.permissions, 'permissionId');
  addFamily(constructs, packageRevision.assertions, 'assertionId');
  addFamily(constructs, packageRevision.storageMappings, 'storageMappingId');
  addFamily(constructs, packageRevision.capabilityRequirements, 'capabilityId');
  for (const machine of packageRevision.stateMachines) {
    add(machine.kind, machine.machineId, machine);
    for (const state of machine.states) add(state.kind, state.stateId, state);
    for (const transition of machine.transitions) {
      add(transition.kind, transition.transitionId, transition);
    }
  }

  constructs.sort((left, right) => compare(left.subjectId, right.subjectId));
  return {
    constructs,
    kind: 'semanticModelPayload',
    schemaVersion: payloadSchemaVersions[PROJECTION_FAMILY_IDS.semanticModel],
  };
}

function storageTargetPayload(
  packageRevision: NormalizedApplicationPackage,
): unknown {
  const fieldsByEntity = new Map<string, typeof packageRevision.fields>();
  for (const field of packageRevision.fields) {
    const fields = fieldsByEntity.get(field.entity.targetId) ?? [];
    fields.push(field);
    fieldsByEntity.set(field.entity.targetId, fields);
  }
  const stateFieldsByEntity = new Map<
    string,
    Array<{
      fieldId: string;
      lifecycle: string;
      stateMachineId: string;
      valueKind: 'stateId';
    }>
  >();
  for (const machine of packageRevision.stateMachines) {
    const stateFields = stateFieldsByEntity.get(machine.entity.targetId) ?? [];
    stateFields.push({
      fieldId: machine.stateField.fieldId,
      lifecycle: machine.lifecycle,
      stateMachineId: machine.machineId,
      valueKind: machine.stateField.valueKind,
    });
    stateFieldsByEntity.set(machine.entity.targetId, stateFields);
  }
  const storageById = new Map(
    packageRevision.storageMappings.map((mapping) => [
      mapping.storageMappingId,
      mapping,
    ]),
  );
  return {
    entities: packageRevision.entities.map((entity) => {
      const selectedStorage = storageById.get(entity.storage.targetId);
      return {
        derivedStateFields: stateFieldsByEntity.get(entity.entityId) ?? [],
        entityId: entity.entityId,
        fields: (fieldsByEntity.get(entity.entityId) ?? []).map((field) => ({
          classification: field.classification,
          fieldId: field.fieldId,
          fieldType: field.fieldType,
          lifecycle: field.lifecycle,
          presence: field.presence,
        })),
        lifecycle: entity.lifecycle,
        storageClass: selectedStorage?.storageClass ?? null,
        storageMappingId: entity.storage.targetId,
      };
    }),
    kind: 'storageTargetPayload',
    schemaVersion: payloadSchemaVersions[PROJECTION_FAMILY_IDS.storageTarget],
  };
}

function queryCatalogPayload(
  packageRevision: NormalizedApplicationPackage,
  storage: StorageTargetPayloadV1 | null,
): unknown {
  return {
    kind: 'queryCatalogPayload',
    queries: packageRevision.queries.map((query) => ({
      filter: query.filter,
      ...(query.tier === 'q1' && storage
        ? {
            filterPlan: lowerQueryPredicate(
              query.filter,
              query.sourceEntity.targetId,
              packageRevision,
              storage,
            ),
          }
        : {}),
      lifecycle: query.lifecycle,
      maximumResultCount: query.maximumResultCount,
      permissionId: query.permission.targetId,
      queryId: query.queryId,
      queryType: query.queryType,
      ...(packageRevision.languageVersion === LANGUAGE_VERSION
        ? {
            resolveMatchKeys: (query.resolveMatchKeys ?? []).map(
              (matchKey) => ({
                authority: matchKey.authority,
                fieldId: matchKey.field.targetId,
                matchKeyId: matchKey.matchKeyId,
                orderKey: matchKey.orderKey,
              }),
            ),
          }
        : {}),
      selections: query.selections.map((selection) => ({
        fieldId: selection.field.targetId,
        orderKey: selection.orderKey,
        selectionId: selection.selectionId,
      })),
      sourceEntityId: query.sourceEntity.targetId,
      tier: query.tier,
      ...(packageRevision.languageVersion === LANGUAGE_VERSION
        ? {
            infrastructure: {
              archive: 'nullableArchivedAt',
              optimisticRevision: 'requiredOnMutation',
              recordIdentity: 'canonicalUuid',
            },
          }
        : {}),
    })),
    schemaVersion: payloadSchemaVersions[PROJECTION_FAMILY_IDS.queryCatalog],
  };
}

/**
 * A `transitionStateEffect` names a transition and nothing else. The runtime
 * needs three further facts to execute one -- the entity, the state field, and
 * the server-selected target -- and **no pinned projection carries any of
 * them**: the semantic-model projection carries a `semanticFingerprint` of the
 * transition, not its content. That measured absence is why admitting the
 * effect is a projection change rather than the execution-fence widening it
 * resembles.
 *
 * Resolving them here keeps the compiler the single authority for what a
 * transition means. The runtime never walks the machine, so it cannot reach a
 * different answer.
 *
 * Below v5 the effect is refused by `conformance.ts` before reaching this
 * point, so the unresolved arm is unreachable for a compiled release and is
 * retained only as a total function.
 */
/** X30 (X15, X18): a capability effect with its declarations resolved. */
function compiledCapabilityEffect(
  effect: Extract<
    NormalizedApplicationPackage['operations'][number]['effect'],
    { kind: 'registeredCapabilityEffect' }
  >,
  declared: ReturnType<
    typeof compiledCapabilityDeclarations
  >['operations'] extends ReadonlyMap<string, infer V>
    ? V
    : never,
): unknown {
  return {
    capability: effect.capability,
    ...(declared.gatedWrites.length
      ? { gatedWrites: declared.gatedWrites }
      : {}),
    kind: effect.kind,
    ...(declared.moves.length ? { moves: declared.moves } : {}),
    schemaVersion: effect.schemaVersion,
  };
}

function resolvedEffect(
  effect: NormalizedApplicationPackage['operations'][number]['effect'],
  packageRevision: NormalizedApplicationPackage,
  /** FACTS-1: the package as written, with its counts and read models. */
  original: unknown,
  operationId: string,
): unknown {
  if (effect.kind === 'archiveRecordEffect' && effect.keeps) {
    const keeps = compiledKeptRecords(
      packageRevision,
      effect.entity.targetId,
      effect.keeps,
    );
    // A rule that is declared and not compiled would let the write through.
    if (!keeps)
      throw new Error(
        `what ${effect.entity.targetId} keeps could not be compiled`,
      );
    return { ...effect, keeps };
  }
  // LINK-SET-LATER S3: the kinds of thing asked of a record before its link
  // changes, worked out from the whole design at each compile, so a part that
  // came later is asked too.
  if (effect.kind === 'setRelationEffect' && effect.later)
    return { ...effect, asks: laterLinkOf(original, effect.relationId).asks };
  if (effect.kind !== 'transitionStateEffect') return effect;
  const machine = packageRevision.stateMachines.find((candidate) =>
    candidate.transitions.some(
      (transition) => transition.transitionId === effect.transition.targetId,
    ),
  );
  if (!machine) return effect;
  const transition = machine.transitions.find(
    (candidate) => candidate.transitionId === effect.transition.targetId,
  )!;
  const conditions = compiledMoveConditions(
    packageRevision,
    machine,
    transition,
    original,
    // The totals it may go by stand in the package before it is lowered.
    askedOf(original, machine.entity.targetId),
  );
  // A condition that is declared and not compiled would let the move through.
  const declared = (
    (transition as { conditions?: readonly MoveConditionDefinition[] })
      .conditions ?? []
  ).filter(
    (condition) => !doneByOwnStep(packageRevision, transition, condition),
  );
  // A retired type makes no move, and its conditions are not checked either.
  if (
    machine.lifecycle !== 'retired' &&
    declared.length !== (conditions?.length ?? 0)
  )
    throw new Error(
      `a condition of ${transition.transitionId} could not be compiled`,
    );
  // OUTSIDE-1-A1: a guard rule that is asked only of some records.
  const guardsAsked = compiledGuardAsked(original, operationId);
  return {
    // CANCEL-EFFECTS-1: a move the owner marked as cancelling says so in its
    // compiled effect, so the writer refuses a cancellation that would leave
    // the record's bookings open. Absent stays absent: every unmarked move
    // keeps its bytes.
    ...(transition.meaning === 'cancels' ? { cancels: true } : {}),
    // BOOKING-EDGES-1: what the writer looks at before this move.
    ...(conditions ? { conditions } : {}),
    ...(guardsAsked ? { guardsAsked } : {}),
    entity: machine.entity,
    fromStateId: transition.fromState.targetId,
    kind: effect.kind,
    schemaVersion: effect.schemaVersion,
    stateFieldId: machine.stateField.fieldId,
    toStateId: transition.toState.targetId,
    transition: effect.transition,
  };
}

/**
 * The bound ADR-0094 declarations. The compiler refuses a revision whose
 * declarations do not bind before any projection is lowered, so a refusal
 * here is unreachable for a compiled release and reads as none.
 */
export function lineTotalsOf(
  revision: VersionedNormalizedApplicationPackage,
): BoundLineTotals {
  const bound = bindLineTotals(revision);
  return bound.status === 'bound'
    ? bound.binding
    : {
        resolved: new Map(),
        derived: new Map(),
        totalled: new Map(),
        rollups: new Map(),
        createOnly: new Map(),
        derivedTotals: new Map(),
        totalTypes: new Map(),
        chained: false,
        dateMaths: false,
        transitionLocked: new Map(),
        filteredAggregates: false,
        declared: false,
      };
}

/**
 * The bound open-item declarations (OPEN-ITEM-1). The compiler refuses a
 * revision whose declarations do not bind before any projection is lowered.
 */
export function openItemsOf(
  revision: VersionedNormalizedApplicationPackage,
): BoundOpenItems {
  const bound = bindOpenItems(revision);
  return bound.status === 'bound'
    ? bound.binding
    : { declared: false, operations: new Map(), protectedFields: new Map() };
}

function operationCatalogPayload(
  packageRevision: NormalizedApplicationPackage,
  storageTarget: StorageTargetPayloadV1 | null,
  compilerSemanticProfileVersion: CompilerSemanticProfileVersion,
  original: VersionedNormalizedApplicationPackage,
  lineTotals: BoundLineTotals,
  openItems: BoundOpenItems,
) {
  // Only authored capability Task bindings introduce this envelope. Existing
  // record/revision-only commands retain their exact closed contracts and bytes.
  // The registered executor owns the closed scalar vocabulary inside it.
  const templateOperations = new Set(
    original.surfaces.flatMap((surface) =>
      'recordTemplateBinding' in surface && surface.recordTemplateBinding
        ? [surface.recordTemplateBinding.body.createOperationId]
        : [],
    ),
  );
  const argumentOperations = new Set([
    // BOOKS-PARTS-1: an act of the catalogue asks for them itself; no Task of a
    // page says so in a design that places its acts.
    // In a design of before the parts, that holds for the acts a button stands for.
    ...askedOperations(
      original,
      placedThingsOf(original) ? undefined : placedActs(original),
    ),
    ...original.surfaces
      .filter((surface) => surface.lifecycle === 'active')
      .flatMap((surface) => {
        const composition = (
          'composition' in surface ? surface.composition : undefined
        ) as SurfaceComposition | undefined;
        return composition
          ? composition.actions.flatMap((action) =>
              action.steps
                .filter((step) =>
                  step.bindings.some(
                    (binding) => binding.path[0] === 'arguments',
                  ),
                )
                .map((step) => step.operation.targetId),
            )
          : [];
      }),
  ]);
  const fieldsByEntity = groupBy(
    packageRevision.fields.filter((field) => field.lifecycle === 'active'),
    (field) => field.entity.targetId,
  );
  const relationsByEntity = groupBy(
    packageRevision.relations.filter(
      (relation) => relation.lifecycle === 'active',
    ),
    (relation) => relation.sourceEntity.targetId,
  );
  const storageByEntity = new Map(
    (storageTarget?.entities ?? []).map((entity) => [entity.entityId, entity]),
  );
  const stateFieldIds = new Set(
    packageRevision.stateMachines.map((machine) => machine.stateField.fieldId),
  );
  // LINE-ROWS-1 (G6): a line transition names the header states it moves in.
  const lineGuards = lineTransitionGuards(packageRevision);
  const approvals = compiledApprovalBindings(packageRevision);
  const issueConditions = issueConditionsOf(packageRevision, original);
  // LINKED-STEP S1: a move's step travels in its compiled effect, and the
  // move's contract admits the one generated `linkedSteps` input key.
  const linkedSteps = compiledLinkedSteps(mergedSteps(packageRevision)).moves;
  const numberedMoves = new Map(
    packageRevision.fields.flatMap((field) =>
      (ownNumberingOf(field)?.onMoves ?? []).map(
        (move) => [String(move), field.entity.targetId] as const,
      ),
    ),
  );
  const capabilityDeclarations =
    compiledCapabilityDeclarations(packageRevision);
  const progress = bindProgress(original);
  const excludedRoles = groupBy(
    'operationRoleNarrowings' in original
      ? (original.operationRoleNarrowings ?? []).filter(({ own }) => !own)
      : [],
    (restriction) => restriction.operationId,
  );
  const ownLines = ownLineRoles(original);
  // RING-1: the boxes that a program in a ring has to have, marked in the one
  // contract that forms, files, programs and the assistant read.
  const neededOnCreate = neededByCode(original, 'create');
  const neededOnEdit = neededByCode(original);
  const alone = releasedAloneActs(original);
  return {
    kind: 'operationCatalogPayload',
    operations: packageRevision.operations.map((operation) => {
      const approval = approvals.moves.get(operation.operationId);
      const args = approvals.argumentsByOperation.get(operation.operationId);
      const entityId =
        'entity' in operation.effect
          ? operation.effect.entity.targetId
          : (args?.entityId ??
            // SMALL-GAPS-275: a move that gives a number writes its record type.
            numberedMoves.get(
              operation.effect.kind === 'transitionStateEffect'
                ? operation.effect.transition.targetId
                : '',
            ));
      return {
        confirmation: operation.confirmation,
        ...('custody' in operation && operation.custody
          ? { custody: operation.custody }
          : {}),
        ...('booking' in operation && operation.booking
          ? { booking: operation.booking }
          : {}),
        ...('stockBinding' in operation && operation.stockBinding
          ? { stockBinding: operation.stockBinding }
          : {}),
        ...('documentPosting' in operation && operation.documentPosting
          ? { documentPosting: operation.documentPosting }
          : {}),
        ...('orderAction' in operation && operation.orderAction
          ? { orderAction: operation.orderAction }
          : {}),
        ...('lineStock' in operation && operation.lineStock
          ? { lineStock: operation.lineStock }
          : {}),
        // BOM-3a: "Lines can contain another list" (structure/v1).
        ...('structure' in operation && operation.structure
          ? { structure: operation.structure }
          : {}),
        // TIME-CLOCK: the block's Clock in or Clock out binding.
        ...('timeClock' in operation && operation.timeClock
          ? {
              timeClock: compiledRateAsks(
                original,
                compiledClockAsks(original, operation.timeClock),
              ),
            }
          : {}),
        // WORK-LOG: the block's Add log entry binding.
        ...('workLog' in operation && operation.workLog
          ? { workLog: operation.workLog }
          : {}),
        // FREIGHT-COST-1: a bill's Add costs to stock or its undo.
        ...('stockCost' in operation && operation.stockCost
          ? { stockCost: operation.stockCost }
          : {}),
        // MADE-COST-1: the cost of what a record type makes.
        ...('gatheredCost' in operation && operation.gatheredCost
          ? { gatheredCost: operation.gatheredCost }
          : {}),
        // GREEN-TAG-1: the record this confirmed step also opens.
        ...('opens' in operation && operation.opens
          ? { opens: operation.opens }
          : {}),
        // DOOR-2: an app of the company may do this one by itself.
        ...(alone.has(operation.operationId) && {
          alone: alone.get(operation.operationId)!,
        }),
        // X30-APPROVAL-BLOCK: a declared move approval travels in the compiled
        // effect, with the decider's resource resolved here so the runtime
        // never walks permissions; a change approval on the operation itself.
        // X30 (X15, X18): a capability operation's declared moves and gated
        // writes travel resolved (record type, state field, edge; field, bound),
        // so the single state writer never walks the definition.
        effect: withLinkedSteps(
          linkedSteps.get(operation.operationId),
          approval && operation.effect.kind === 'registeredCapabilityEffect'
            ? // BILL-CONTROL-1: the act of an engine that makes the move itself.
              {
                approval,
                approvedMove: approvals.acts.get(operation.operationId)!,
                capability: operation.effect.capability,
                kind: operation.effect.kind,
                schemaVersion: operation.effect.schemaVersion,
              }
            : approval || args
              ? {
                  ...(approval
                    ? { approval }
                    : { argumentFieldIds: args!.fieldIds }),
                  ...(resolvedEffect(
                    operation.effect,
                    packageRevision,
                    original,
                    operation.operationId,
                  ) as object),
                }
              : capabilityDeclarations.operations.has(operation.operationId) &&
                  operation.effect.kind === 'registeredCapabilityEffect'
                ? compiledCapabilityEffect(
                    operation.effect,
                    capabilityDeclarations.operations.get(
                      operation.operationId,
                    )!,
                  )
                : resolvedEffect(
                    operation.effect,
                    packageRevision,
                    original,
                    operation.operationId,
                  ),
        ),
        ...(progress.status === 'bound' &&
          progress.operations.has(operation.operationId) && {
            progress: progress.operations.get(operation.operationId),
          }),
        ...(approvals.changes.has(operation.operationId)
          ? { changeApproval: approvals.changes.get(operation.operationId) }
          : {}),
        // OPEN-ITEM-1: the compiled binding an issue or apply executes by.
        ...(openItems.operations.has(operation.operationId)
          ? { openItem: openItems.operations.get(operation.operationId) }
          : {}),
        // PAY-FILE-1: what is looked at before it issues its document.
        ...(issueConditions.has(operation.operationId)
          ? { issueConditions: issueConditions.get(operation.operationId) }
          : {}),
        // Declared command words (presentation only); absent, the reader derives
        // a label from the id, so every existing catalog byte is unchanged.
        ...('label' in operation && typeof operation.label === 'string'
          ? { label: operation.label }
          : {}),
        lifecycle: operation.lifecycle,
        operationId: operation.operationId,
        ...(lineGuards.has(operation.operationId)
          ? { parentStates: lineGuards.get(operation.operationId) }
          : {}),
        ...(excludedRoles.has(operation.operationId)
          ? {
              excludedRoleKeys: excludedRoles
                .get(operation.operationId)!
                .map((restriction) => restriction.roleKey),
            }
          : {}),
        ...(ownLines.has(operation.operationId)
          ? { ownRoleKeys: ownLines.get(operation.operationId) }
          : {}),
        permissionId: operation.permission.targetId,
        precondition: operation.precondition,
        readBackQueryId: operation.readBack.targetId,
        tier: operation.tier,
        ...(packageRevision.languageVersion === LANGUAGE_VERSION
          ? {
              inputContract: withLinkedStepKey(
                linkedSteps.has(operation.operationId),
                operationInputContract(
                  operation,
                  (fieldsByEntity.get(entityId ?? '') ?? []).filter(
                    (field) => !stateFieldIds.has(field.fieldId),
                  ),
                  relationsByEntity.get(entityId ?? '') ?? [],
                  storageByEntity.get(entityId ?? ''),
                  compilerSemanticProfileVersion,
                  'custody' in operation ||
                    declaresJournalCostObject(operation) ||
                    declaresDocumentStock(operation) ||
                    reviewsStockTransfer(operation) ||
                    // DEFERRED-REVENUE-1: the ledger's review supplies them.
                    reviewsRecognition(operation) ||
                    'booking' in operation ||
                    // TIME-CLOCK: clock out carries its entry; clock in none.
                    'timeClock' in operation ||
                    // WORK-LOG: add carries no entry id.
                    'workLog' in operation ||
                    // FREIGHT-COST-1: both acts take text arguments.
                    'stockCost' in operation ||
                    // MADE-COST-1: both acts take text arguments.
                    'gatheredCost' in operation ||
                    openItems.operations.has(operation.operationId) ||
                    (operation.effect.kind === 'registeredCapabilityEffect' &&
                      operation.effect.capability.targetId ===
                        LEDGER_MAP_PUT_CAPABILITY) ||
                    argumentOperations.has(operation.operationId),
                  templateOperations.has(operation.operationId),
                  entityId
                    ? {
                        resolved: lineTotals.resolved.get(entityId),
                        quantityEntries: quantityEntriesFor(original, entityId),
                        derived: lineTotals.derived.get(entityId),
                        createOnly: lineTotals.createOnly.get(entityId),
                        totalled: lineTotals.totalled.get(entityId),
                        transitionLocked:
                          lineTotals.transitionLocked.get(entityId),
                        headerDependents:
                          lineTotals.headerDependents?.get(entityId),
                        protectedIds: openItems.protectedFields.get(entityId),
                        neededBy:
                          operation.effect.kind === 'createRecordEffect'
                            ? neededOnCreate
                            : neededOnEdit,
                      }
                    : {},
                  args?.fieldIds,
                ),
              ),
              infrastructure: {
                archiveRepresentation: 'nullableArchivedAt',
                optimisticRevision: 'compareAndIncrement',
                recordIdentity: 'canonicalUuid',
              },
            }
          : {}),
      };
    }),
    schemaVersion:
      payloadSchemaVersions[PROJECTION_FAMILY_IDS.operationCatalog],
  };
}

type NormalizedField = NormalizedApplicationPackage['fields'][number];

/**
 * The declared domain of a field, projected losslessly enough that a control can
 * admit all of it and no more.
 *
 * **The first cut of this carried `kind` and enum `options` only, and that was
 * wrong** -- a review found the comment claiming nothing else changes the
 * control while two temporal discriminants decide whether a control can express
 * the value at all. `timeFieldType.precision`, `dateTimeFieldType.precision` and
 * `dateTimeFieldType.timezoneSemantics` are canonical declarations: a stored
 * `2026-08-09T12:34:56.789Z` or a `-06:00` offset is simply not representable
 * by a control that does not know them, and both temporal inputs default to a
 * 60-second step, so seconds and milliseconds fail native validation before any
 * normalization gets a chance. Carrying them is not implementing `U7`'s form
 * behaviour; it is what gives `U7` a contract without a hole in it.
 *
 * `temporal` deliberately mirrors the operation input contract's already-ratified
 * shape (`operationInputContract` below), value for value. One fact, one
 * spelling, in both directions of the seam.
 *
 * `required` is carried for the same reason and **the renderer does not branch
 * on it.** A boolean's legal state count is not derivable from `kind`: an
 * optional one has three states (`true`, `false`, unset) and a required one has
 * two, and the difference is invisible to every consumer without this. `U7` owns
 * what to DO about required-ness; this owns not throwing the fact away.
 *
 * Each optional key is present exactly when its kind calls for it -- `options`
 * iff `enumFieldType`, `temporal` iff a temporal kind -- so a reader that finds
 * one missing has read a malformed payload rather than a field without choices
 * or without precision.
 */
function surfaceManifestField(field: NormalizedField): {
  readonly fieldId: string;
  readonly kind: NormalizedField['fieldType']['kind'];
  readonly options?: readonly {
    readonly label: string;
    readonly optionId: string;
  }[];
  readonly required: boolean;
  readonly temporal?: {
    readonly precision: 'millisecond' | 'second' | null;
    readonly timezoneSemantics:
      'calendarDate' | 'localWallTime' | 'offsetDateTime' | 'utcInstant';
  };
} {
  return {
    fieldId: field.fieldId,
    kind: field.fieldType.kind,
    ...(field.fieldType.kind === 'enumFieldType'
      ? {
          options: field.fieldType.options.map((option) => ({
            label: option.label,
            optionId: option.optionId,
          })),
        }
      : {}),
    required: field.presence === 'required',
    ...(field.fieldType.kind === 'dateFieldType'
      ? { temporal: { precision: null, timezoneSemantics: 'calendarDate' } }
      : field.fieldType.kind === 'timeFieldType'
        ? {
            temporal: {
              precision: field.fieldType.precision,
              timezoneSemantics: 'localWallTime',
            },
          }
        : field.fieldType.kind === 'dateTimeFieldType'
          ? {
              temporal: {
                precision: field.fieldType.precision,
                timezoneSemantics: field.fieldType.timezoneSemantics,
              },
            }
          : {}),
  };
}

function appendCalculatedColumns<T extends { readonly orderKey: number }, U>(
  columns: readonly T[],
  displays: readonly U[],
): readonly (T | (U & { readonly orderKey: number }))[] {
  const last = Math.max(0, ...columns.map(({ orderKey }) => orderKey));
  return [
    ...columns,
    ...displays.map((display, index) => ({
      ...display,
      orderKey: last + index + 1,
    })),
  ];
}

function surfaceManifestPayload(
  packageRevision: NormalizedApplicationPackage,
  queryById: Map<string, NormalizedApplicationPackage['queries'][number]>,
  compilerSemanticProfileVersion: CompilerSemanticProfileVersion,
  original: VersionedNormalizedApplicationPackage,
  calculatedFields: readonly CalculatedDisplayProjectionEntry[],
  imports: ReturnType<typeof releaseRecordImports>,
): {
  readonly payload: unknown;
  readonly payloadSchemaVersion:
    | typeof FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION
    | typeof GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION
    | typeof COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION;
  readonly requiredRuntimeCapability: RuntimeCapabilityRequirement;
} {
  const navigation = surfaceNavigationTree(original);
  const fieldById = new Map(
    packageRevision.fields.map((field) => [field.fieldId, field]),
  );
  // One condition, read by both the emission below and the capability floor, so
  // the floor cannot drift from what the payload actually carries.
  const emitsFieldKinds = compilerSemanticProfileAtLeast(
    compilerSemanticProfileVersion,
    COMPILER_SEMANTIC_PROFILE_V2_VERSION,
  );
  // Load-bearing compatibility fence: labelling grouped output as v0 lets
  // v0 readers ignore the tree and silently reconstruct unreachable overflow.
  const composed = original.languageVersion === 'v6';
  const compositions = new Map(
    original.surfaces.map((surface) => [
      surface.surfaceId,
      'composition' in surface
        ? withRateAsks(original, withClockAsks(original, surface.composition))
        : undefined,
    ]),
  );
  const relationIds = new Set<string>(
    original.relations.map((relation) => String(relation.relationId)),
  );
  // Floor 22 (SALES-EXTRAS' 15, renumbered in INTEGRATION): ranked editor
  // defaults (`tiers`), and Tasks of more than five steps or whose per-row
  // step reads an earlier per-row step's read-back.
  const rankedDefaultsOrChainedTasks =
    original.surfaces.some((surface) => {
      const editor =
        'documentEditor' in surface
          ? (surface.documentEditor as SurfaceDocumentEditor | undefined)
          : undefined;
      return [
        ...(editor?.headerFields ?? []),
        ...(editor?.lineFields ?? []),
      ].some(
        (field) =>
          field.defaultFrom?.tiers !== undefined ||
          (field.presentation?.kind === 'derived' &&
            field.presentation.tiers !== undefined),
      );
    }) ||
    [...compositions.values()].some((value) =>
      value?.actions.some(
        (action) =>
          action.steps.length > 5 ||
          action.steps.some(
            (step) =>
              step.each === true &&
              step.bindings.some(
                (binding) =>
                  binding.value.source === 'step' &&
                  action.steps.some(
                    (candidate) =>
                      binding.value.source === 'step' &&
                      candidate.stepId === binding.value.stepId &&
                      candidate.each === true,
                  ),
              ),
          ),
      ),
    );
  const recordFieldPresentation =
    [...compositions.values()].some((value) =>
      value?.fields.some((column) => column.showWhenEmpty),
    ) ||
    original.surfaces.some(
      (surface) =>
        'form' in surface &&
        (surface.form as SurfaceForm | undefined)?.fields !== undefined,
    );
  const extendedEditor = original.surfaces.some((surface) => {
    if (!('documentEditor' in surface) || !surface.documentEditor) return false;
    const editor = surface.documentEditor as SurfaceDocumentEditor;
    return (
      editor.headerRelations !== undefined ||
      editor.stateFieldId === undefined ||
      editor.scope === 'tenantShared'
    );
  });
  const declaredRelationList = original.surfaces.some(
    (surface) =>
      'list' in surface &&
      (surface.list as SurfaceList | undefined)?.columns.some(
        (column) => column.relation,
      ),
  );
  // Rung 35 reads both the workflow definition and editor line defaults.
  // Removing an editor must not admit the workflow to a reader without it.
  const needsStockCountReader =
    hasStockCountWorkflow(original) ||
    original.surfaces.some(
      (surface) =>
        'documentEditor' in surface &&
        (surface.documentEditor as SurfaceDocumentEditor | undefined)
          ?.lineCreateValues !== undefined,
    );
  const replayedLayout = original.surfaces.some(
    (s) =>
      'layouts' in s &&
      (s.layouts as SurfaceLayout[] | undefined)?.some(
        (layout) => layout.placementRuleVersion === 1,
      ),
  );
  // LINE-ROWS-1: a line's create-time links, or a dataset column naming a
  // link of its own rows.
  const lineRelations =
    original.surfaces.some(
      (surface) =>
        'documentEditor' in surface &&
        (surface.documentEditor as SurfaceDocumentEditor | undefined)
          ?.lineRelations !== undefined,
    ) ||
    [...compositions.values()].some((value) =>
      value?.children.some((child) =>
        child.columns.some((column) => relationIds.has(column.field)),
      ),
    );
  const uniqueFields = original.fields.flatMap((field) => {
    const scope = uniqueScope(field.businessKey);
    return scope ? [{ fieldId: field.fieldId, label: field.label, scope }] : [];
  });
  const surfaceFloor = Math.max(
    'staffRoles' in original && original.staffRoles
      ? STAFF_ROLES_SURFACE_READER
      : 0,
    ...original.surfaces.flatMap((s) =>
      'calendarResourceRows' in s && s.calendarResourceRows
        ? [timelineReader((s.calendarResourceRows as SurfaceTimeline).body)]
        : [],
    ),
    original.surfaces.some((s) => s.archetype === 'calendar')
      ? CALENDAR_READER
      : 0,
    imports.size ? RECORD_IMPORT_SURFACE_READER : 0,
    uniqueFields.length ? UNIQUE_SCOPE_SURFACE_READER : 0,
    lineRelations ? LINE_RELATION_READER : 0,
    // LINE-ROWS-1 (G6): a progression of more than eight lifecycle steps.
    [...compositions.values()].some(
      (value) => (value?.presentation?.progression?.steps.length ?? 0) > 8,
    )
      ? LONG_LIFECYCLE_READER
      : 0,
    hasRecordTemplateBinding(original) ? RECORD_TEMPLATE_READER : 0,
    original.surfaces.some((s) => s.archetype === 'map') ? MAP_VIEW_READER : 0,
    original.surfaces.some(
      (s) =>
        'map' in s &&
        (s.map as SurfaceMap | undefined)?.body.group?.fieldType === 'relation',
    )
      ? LINK_GROUP_SURFACE_READER
      : 0,
    original.surfaces.some(
      (surface) => 'presentation' in surface && surface.presentation,
    )
      ? PRESENTATION_READER
      : 0,
    // SCREENS-UPGRADE-1: a column drawn as a bar.
    original.surfaces.some((surface) =>
      (
        surface as {
          presentation?: { sizing?: readonly { bar?: unknown }[] };
        }
      ).presentation?.sizing?.some((entry) => entry.bar !== undefined),
    )
      ? PRESENTATION_BAR_SURFACE_READER
      : 0,
    // SCREENS-UPGRADE-1: a record page with a look of its own.
    original.surfaces.some(
      (surface) =>
        surface.archetype !== 'list' &&
        'presentation' in surface &&
        surface.presentation,
    )
      ? PRESENTATION_PAGE_SURFACE_READER
      : 0,
    // NEXT-STEP-1: an older reader would offer another button as the next one.
    original.surfaces.some((surface) => {
      const look = (
        surface as {
          presentation?: {
            nextSteps?: unknown;
            buttons?: readonly { goesTo?: unknown }[];
          };
        }
      ).presentation;
      return (
        look?.nextSteps !== undefined ||
        look?.buttons?.some((one) => one.goesTo !== undefined)
      );
    })
      ? PRESENTATION_NEXT_SURFACE_READER
      : 0,
    // X6 W5: an older reader would compare the operand as a literal value.
    original.surfaces.some((surface) =>
      (
        surface as {
          list?: {
            views: readonly { filters: readonly { value: string }[] }[];
          };
        }
      ).list?.views.some((view) => isViewerBoundView(view)),
    )
      ? VIEWER_FILTER_SURFACE_READER
      : 0,
    // LIST-FILTERS: a viewer-bound link, or a pin the List declares no filter for.
    original.surfaces.some((surface) =>
      listNeedsListFilterReader((surface as { list?: unknown }).list),
    )
      ? LIST_FILTER_SURFACE_READER
      : 0,
    // RUNNING-CHARGE: a List column read per row through a plan's quote.
    original.surfaces.some((surface) =>
      listNeedsRunningChargeReader((surface as { list?: unknown }).list),
    )
      ? RUNNING_CHARGE_SURFACE_READER
      : 0,
    // TOTALS-SHOWN-1: a total in a List or under a dataset.
    surfacesShowTotals(original.surfaces) ? SHOWN_TOTAL_SURFACE_READER : 0,
    original.entities.some(
      (entity) => 'reportSource' in entity && entity.reportSource,
    )
      ? REPORT_SOURCE_READER
      : 0,
    original.entities.some(
      (entity) => 'companyAccessIndex' in entity && entity.companyAccessIndex,
    )
      ? COMPANY_ACCESS_INDEX_READER
      : 0,
    original.surfaces.some(
      (surface) => 'popupActions' in surface && surface.popupActions,
    )
      ? POPUP_READER
      : 0,
    // BUTTON-ACTS-1: a button that starts an engine's action.
    engineButtonsReader(original.surfaces),
    // SCAN-1: a button that a scan starts.
    hasScanStart(original.surfaces) ? SCAN_START_SURFACE_READER : 0,
    [...compositions.values()].some((value) =>
      value?.actions.some((action) =>
        action.inputs.some((input) => input.periodFrom),
      ),
    )
      ? BOOKING_PERIOD_SURFACE_READER
      : 0,
    [...compositions.values()].some((value) =>
      value?.actions.some(
        (action) =>
          action.inputs.some((input) => input.periodOf) ||
          action.conditions.some(
            ({ value }) =>
              value.source === 'booking' && value.field === 'recorded',
          ),
      ),
    )
      ? BOOKING_CHANGES_SURFACE_READER
      : 0,
    // BOOKING-SLOT-UI (§2.1): a booking value needs the live bookings read;
    // an interval input alone needs the Task reader that renders it.
    [...compositions.values()].some((value) =>
      value?.actions.some((action) =>
        [
          ...action.conditions.map((condition) => condition.value),
          ...action.steps.flatMap((step) =>
            step.bindings.map((binding) => binding.value),
          ),
        ].some((value) => value.source === 'booking'),
      ),
    )
      ? BOOKING_LIVE_SURFACE_READER
      : [...compositions.values()].some((value) =>
            value?.actions.some((action) =>
              action.inputs.some((input) => input.type === 'interval'),
            ),
          )
        ? BOOKING_TASK_SURFACE_READER
        : 0,
    // TIME-CLOCK T7: the viewer's clock, read on the server for the viewer.
    [...compositions.values()].some((value) => readsTimeClock(value))
      ? TIME_CLOCK_SURFACE_READER
      : 0,
    // TIME-RULES-1: a Task that asks whether the viewer is on a break.
    [...compositions.values()].some((value) => readsClockBreak(value))
      ? CLOCK_BREAK_SURFACE_READER
      : 0,
    // WORK-LOG: the generic viewer value, read on the server for the viewer.
    [...compositions.values()].some((value) => readsViewer(value))
      ? WORK_LOG_SURFACE_READER
      : 0,
    original.surfaces.some((surface) =>
      (
        ('list' in surface ? surface.list : undefined) as
          SurfaceList | undefined
      )?.figures?.sums.some((sum) => sum.settledStock !== undefined),
    )
      ? SETTLED_STOCK_SURFACE_READER
      : 0,
    original.surfaces.some((surface) =>
      (
        ('list' in surface ? surface.list : undefined) as
          SurfaceList | undefined
      )?.figures?.sums.some(
        (sum) =>
          sum.settledStock !== undefined &&
          original.operations.some(
            (op) =>
              op.operationId === sum.settledStock &&
              'documentPosting' in op &&
              op.documentPosting &&
              'effect' in op.documentPosting &&
              op.documentPosting.effect === 'receive',
          ),
      ),
    )
      ? RECEIVED_STOCK_SURFACE_READER
      : 0,
    // BOM-5: a List figure matching its rows through a link, or subtracting
    // a settled number of the row's own (item flows on the stock Lists).
    original.surfaces.some((surface) =>
      (
        ('list' in surface ? surface.list : undefined) as
          SurfaceList | undefined
      )?.figures?.sums.some(
        (sum) => sum.rows.relation === true || sum.settled !== undefined,
      ),
    )
      ? ITEM_FLOW_SURFACE_READER
      : 0,
    // SMALL-GAPS-271: an older reader refuses the block, and the view's key.
    orderedCostsOf(original).length ? ORDERED_COST_SURFACE_READER : 0,
    // ORDERED-PARTS-1: an older one would leave credits and quantities out.
    orderedPartsDeclared(original) ? ORDERED_PARTS_SURFACE_READER : 0,
    surfacesReadLinkedRecords(original.surfaces)
      ? LINKED_VIEW_SURFACE_READER
      : 0,
    // SMART-LIST-1: an older reader refuses the view's key.
    surfacesHaveConditions(original.surfaces)
      ? VIEW_CONDITION_SURFACE_READER
      : 0,
    // BILL-CONTROL-1: likewise a view that is a file.
    surfacesWriteFiles(original.surfaces) ? LIST_FILE_SURFACE_READER : 0,
    // PAY-FILE-1: an older reader would write it as a CSV, or twice.
    surfacesLayFiles(original.surfaces) ? FILE_LAYOUT_SURFACE_READER : 0,
    surfacesListSources(original.surfaces) ||
      surfacesShowFigures(original.surfaces)
      ? SOURCE_LIST_SURFACE_READER
      : 0,
    // FIND-AND-NOTICE-1: an older reader refuses the view's key.
    surfacesTell(original.surfaces) ? NOTICE_SURFACE_READER : 0,
    surfacesReachBack(original.surfaces) ? SOURCE_DAYS_SURFACE_READER : 0,
    // BUY-FROM-LIST-1: an older reader refuses the List's new key.
    buyingOrdersDeclared(original) ? BUYING_ORDER_SURFACE_READER : 0,
    // MADE-PLAN-1: likewise the plan for made parts beside it.
    madePlanDeclared(original) ? MADE_PLAN_SURFACE_READER : 0,
    // BUY-ENOUGH-1: it would order in no packs and count no use.
    enoughDeclared(original) ? ENOUGH_SURFACE_READER : 0,
    // DEMAND-1: an older reader refuses the List's new key.
    expectedNumbersOf(original).length ? EXPECTED_SURFACE_READER : 0,
    keepsPlansApart(original) ? EXPECTED_PLAN_SURFACE_READER : 0,
    // FIRST-PAGE-1: an older reader would open Today and count nothing late.
    declaresFirstPages(original) ? FIRST_PAGE_SURFACE_READER : 0,
    declaresOwnPages(original) ? OWN_PAGE_SURFACE_READER : 0,
    questionsAsked(original).size ? TRY_IT_SURFACE_READER : 0,
    // OUTSIDE-1: an older reader would not know what was chosen.
    declaresOutsideViews(original) || declaresOutsidePages(original)
      ? OUTSIDE_VIEW_SURFACE_READER
      : 0,
    // OUTSIDE-1-C6: nor a form, or a part of a page that shows one.
    declaresOutsideForms(original) ? OUTSIDE_FORM_SURFACE_READER : 0,
    declaresSidePages(original) ? SIDE_PAGE_SURFACE_READER : 0,
    declaresErasings(original) ? ERASING_SURFACE_READER : 0,
    declaresCompanyLook(original) ? COMPANY_LOOK_SURFACE_READER : 0,
    declaresNewBeside(original) ? NEW_BESIDE_SURFACE_READER : 0,
    // MENU-COUNT-1: an older reader would show no number.
    menuCountsOf(original).length ? MENU_COUNT_SURFACE_READER : 0,
    // ARRANGE-MENU-1: an older reader would draw the menu of the design.
    ownMenuOf(original) ? OWN_MENU_SURFACE_READER : 0,
    declaresStepDeadlines(original) ? STEP_DEADLINE_SURFACE_READER : 0,
    declaresPlacePlans(original) ? PLACE_PLAN_SURFACE_READER : 0,
    declaresPlannedDays(original) ? PLACE_PLAN_DAY_SURFACE_READER : 0,
    hidesFillFromFile(original.surfaces) ? LAYOUT_FILL_SURFACE_READER : 0,
    declaresShowWhen(original.surfaces) ? LAYOUT_SHOW_WHEN_SURFACE_READER : 0,
    holdsParts(original.surfaces) ? LAYOUT_PARTS_SURFACE_READER : 0,
    holdsPartTotals(
      original.surfaces,
      new Set(
        [
          ...((original as { rollups?: readonly { fieldId: unknown }[] })
            .rollups ?? []),
          ...((original as { derivedTotals?: readonly { fieldId: unknown }[] })
            .derivedTotals ?? []),
        ].map(({ fieldId }) => String(fieldId)),
      ),
    )
      ? LAYOUT_TOTALS_SURFACE_READER
      : 0,
    // CHAT-BLOCK-1: an older reader refuses the way such a part shows its rows.
    holdsFormParts(original.surfaces) || formSourcesOnPages(original).length
      ? FORM_PART_SURFACE_READER
      : 0,
    holdsFormParts(original.surfaces, 'tree') ? TREE_PART_SURFACE_READER : 0,
    asksSameName(original.surfaces) ? LAYOUT_SAME_NAME_SURFACE_READER : 0,
    original.surfaces.some((s) => s.archetype === 'board')
      ? BOARD_READER
      : needsStockCountReader
        ? LINE_CREATE_VALUES_SURFACE_FLOOR
        : replayedLayout
          ? REPLAYED_LAYOUT_READER
          : original.surfaces.some((s) => 'layouts' in s && s.layouts)
            ? LAYOUT_SURFACE_READER
            : extendedEditor || declaredRelationList
              ? 26
              : hasMetrics(original)
                ? 25
                : hasSavedListLayouts(original)
                  ? 24
                  : recordFieldPresentation
                    ? 23
                    : rankedDefaultsOrChainedTasks
                      ? 22
                      : 0,
  );
  const payloadSchemaVersion = composed
    ? COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION
    : navigation
      ? GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION
      : FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION;
  return {
    payload: {
      kind: 'surfaceManifestPayload',
      ...(uniqueFields.length ? { uniqueFields } : {}),
      ...(navigation ? { navigation } : {}),
      schemaVersion: payloadSchemaVersion,
      surfaces: packageRevision.surfaces.map((surface) => {
        const declared = original.surfaces.find(
          (item) => item.surfaceId === surface.surfaceId,
        );
        const calculatedColumns = calculatedFields.flatMap(
          ({ declaration, readSinks }) =>
            readSinks.some(({ surfaceId }) => surfaceId === surface.surfaceId)
              ? [
                  {
                    field: declaration.fieldId,
                    label: declaration.label,
                    columnId: declaration.fieldId,
                  },
                ]
              : [],
        );
        const composition = compositions.get(surface.surfaceId);
        const list = (
          declared && 'list' in declared ? declared.list : undefined
        ) as SurfaceList | undefined;
        const fieldIds =
          queryById
            .get(surface.dataSource.targetId)
            ?.selections.map((selection) => selection.field.targetId) ?? [];
        return {
          ...(imports.has(surface.surfaceId)
            ? { recordImport: imports.get(surface.surfaceId) }
            : {}),
          ...(declared && 'workspace' in declared && declared.workspace
            ? { workspace: declared.workspace }
            : {}),
          ...(declared &&
          'documentEditor' in declared &&
          declared.documentEditor
            ? { documentEditor: declared.documentEditor }
            : {}),
          ...(composition && {
            composition:
              calculatedColumns.length === 0
                ? composition
                : {
                    ...composition,
                    fields: appendCalculatedColumns(
                      composition.fields,
                      calculatedColumns,
                    ).map((column) => ({
                      ...column,
                      ...(calculatedColumns.some(
                        ({ columnId }) => column.columnId === columnId,
                      )
                        ? { showWhenEmpty: true }
                        : {}),
                    })),
                  },
          }),
          ...(list && {
            list:
              calculatedColumns.length === 0
                ? list
                : {
                    ...list,
                    columns: appendCalculatedColumns(
                      list.columns,
                      calculatedColumns.map((column) => ({
                        ...column,
                        role: 'value' as const,
                        priority: 0,
                        sortable: false,
                      })),
                    ),
                  },
          }),
          ...(declared && 'popupActions' in declared && declared.popupActions
            ? { popupActions: compiledPopups(original, declared) }
            : {}),
          ...(declared && 'presentation' in declared && declared.presentation
            ? {
                presentation: compilePresentation(
                  original as unknown as Parameters<
                    typeof compilePresentation
                  >[0],
                  declared as unknown as Record<string, unknown>,
                ),
              }
            : {}),
          // Labels and roles render from this release, beside the digested member.
          ...(declared &&
          'recordTemplateBinding' in declared &&
          declared.recordTemplateBinding
            ? { recordTemplateBinding: declared.recordTemplateBinding }
            : {}),
          ...(declared && 'map' in declared && declared.map
            ? { map: declared.map }
            : {}),
          ...(declared &&
          'openItemAccount' in declared &&
          declared.openItemAccount
            ? { openItemAccount: declared.openItemAccount }
            : {}),
          ...(declared && 'report' in declared && declared.report
            ? { report: declared.report }
            : {}),
          ...(declared && 'measure' in declared && declared.measure
            ? { measure: declared.measure }
            : {}),
          ...(declared &&
          'calendarResourceRows' in declared &&
          declared.calendarResourceRows
            ? { calendarResourceRows: declared.calendarResourceRows }
            : {}),
          ...(declared && 'calendar' in declared && declared.calendar
            ? {
                calendar: declared.calendar,
                calendarFactLabels: collectionFactLabels(
                  original as unknown as BoardSource,
                  (declared.calendar as SurfaceCalendar).body,
                ),
              }
            : {}),
          ...(declared && 'board' in declared && declared.board
            ? {
                board: declared.board,
                boardPresentation: boardPresentation(
                  original as unknown as BoardSource,
                  (declared.board as SurfaceBoard).body,
                ),
              }
            : {}),
          ...(declared && 'layouts' in declared && declared.layouts
            ? { layouts: declared.layouts }
            : {}),
          ...(declared && 'form' in declared && declared.form
            ? { form: declared.form }
            : {}),
          ...(declared && 'launcher' in declared && declared.launcher
            ? { launcher: declared.launcher }
            : {}),
          archetype: surface.archetype,
          dataSourceQueryId: surface.dataSource.targetId,
          fieldIds,
          // Gated on the UNADOPTED v2, exactly as `disclosureTier` is one level
          // down: readable and unemitted, so no recorded release root moves.
          //
          // Nothing is defaulted. Every canonical field DECLARES a `fieldType`,
          // so there is no absent kind to invent -- the projection carries what
          // the definition already says and stops. What can be absent is the
          // whole key, under every profile that is not v2, and a reader must see
          // that absence rather than a materialized default.
          //
          // `flatMap` drops a field the package does not declare. Normalization
          // refuses that package first (`CANON_REFERENCE_UNRESOLVED`), so the
          // drop is unreachable today; it is written this way rather than with an
          // assertion because the observable consequence belongs at the reader,
          // where a short `fields` against a full `fieldIds` is refused by name
          // instead of rendering half a form as bare text boxes.
          ...(emitsFieldKinds
            ? {
                fields: fieldIds.flatMap((fieldId) => {
                  const field = fieldById.get(fieldId);
                  return field ? [surfaceManifestField(field)] : [];
                }),
              }
            : {}),
          label: surface.label,
          lifecycle: surface.lifecycle,
          slots: surface.slots.map((slot) => ({
            contentReferenceId: slot.content.targetId,
            // Gated on the UNADOPTED v2, so this is readable and unemitted: no
            // recorded entry compiles under v2, and every release root holds.
            // `?? DEFAULT_DISCLOSURE_TIER` resolves an absent declaration at
            // projection time rather than by materializing it into the
            // normalized definition, which is what keeps those roots stable --
            // the `surfaceRole` precedent one line below does exactly the same.
            ...(compilerSemanticProfileAtLeast(
              compilerSemanticProfileVersion,
              COMPILER_SEMANTIC_PROFILE_V2_VERSION,
            )
              ? {
                  disclosureTier:
                    slot.disclosureTier ?? DEFAULT_DISCLOSURE_TIER,
                }
              : {}),
            orderKey: slot.orderKey,
            slot: slot.slot,
            slotId: slot.slotId,
          })),
          statusRoles: surface.statusRoles,
          surfaceId: surface.surfaceId,
          ...(packageRevision.languageVersion === LANGUAGE_VERSION
            ? { surfaceRole: surface.surfaceRole ?? null }
            : {}),
        };
      }),
    },
    payloadSchemaVersion,
    // `minimumVersion` stays 1 when the tier is emitted, and that is honest on a
    // named condition rather than by omission. It declares what a reader must
    // support to consume the payload SAFELY. `navigation` bumped it to 2 because
    // a v0 reader silently reconstructs unreachable overflow -- a WRONG render.
    // A reader that drops the tier renders every slot expanded, which is exactly
    // what `always` means, so it under-defers rather than concealing. The
    // condition is that no tier value ever means "hide"; the moment one does,
    // this needs re-deriving. Recorded, not fixed (U5b review item 3).
    //
    // **`fields` ALLOCATES version 3 rather than arguing its way to staying at
    // 1, and that is a deliberate retreat from a claim this packet could not
    // hold.** The argument was available -- a reader that drops `fields` renders
    // bare text boxes, which is under-featured rather than wrong -- but it is
    // only true while both readers SUBMIT the same entries for the same user
    // action, and that is a claim about what a BROWSER does with rendered
    // markup. Two attempts to hold it failed: the first shipped a hidden
    // `value="false"` sibling that posted different bytes than the older reader,
    // and the second asserted equivalence through a regex over server HTML that
    // synthesised what it believed a browser would submit -- no successful-control
    // rules, no disabled-state behaviour, no form ownership. A control marked
    // `disabled`, which a real browser omits entirely, kept that gate green.
    //
    // A version number costs nothing and needs no instrument. The floor now says
    // what is true by construction: a reader that does not understand `fields`
    // must not serve this payload. Nothing downstream has to be trusted to
    // behave like a browser for that sentence to hold.
    requiredRuntimeCapability: {
      capabilityId: 'northstar.runtime:capability.surface-manifest',
      // 24 adds a saved view's own columns, sort and pinned filter options.
      // 22 (INTEGRATION; SALES-EXTRAS took 15 in parallel, which INVENTORY-PARITY
      // already held): ranked editor defaults (`tiers`), such as a customer's
      // price lists, and Tasks of up to twelve steps whose per-row steps read
      // their own row's earlier read-backs (a counter sale). A reader that
      // dropped them would price every line at the item's list price, or
      // refuse or misroute a counter sale -- a wrong result, not a lesser one.
      // 21: a List progress's supply -- what reservations still hold for the
      // open lines and what they are short of now -- with the views and row
      // actions that keep covered or short rows (SUPPLY-WARNINGS). A reader
      // that dropped it would count and page every released order under a
      // "Blocked by supply" tab and offer "Post shipment" on none of them --
      // the wrong rows under an exact-looking count.
      // 20: a List's or a picker's search through children, List figure
      // choices, band cases by the row's own enumeration or against a figure,
      // and a Task reference input leaving the record out (CATALOG-EXTRAS).
      // A reader that dropped them would miss every item found only by an
      // alias, judge every item against its manual reorder point and count
      // non-stocked items short, or offer an item to be merged into itself --
      // the wrong rows, or a wrong write.
      // 19: a Record form's omitted fields and a figure's parent reached
      // through a reference field (LOCATIONS). A reader that dropped the
      // omission would offer a location's status for free editing without
      // the reason its Task requires, and one that dropped the reference
      // would count stock at a quarantined location as usable.
      // 18: a launcher Task's tiles and scan box -- the warehouse view
      // (WAREHOUSE-MODE). A reader that dropped it would serve the Task's
      // on-hand lookup inputs under the launcher's name: raw ids to type where
      // tiles and a scan box are declared.
      // 17: List figures and the views that keep one of their bands, and a
      // Record form's references. A reader that dropped the figures would count
      // and page every item under a "Shortage" tab -- the wrong rows under an
      // exact-looking count -- and one that dropped a form reference would ask
      // for a record's id as free text where the release declares a choice.
      // 16: a draft editor's create values, written by a never-saved
      // document's first create -- a stock document's draft state and its own
      // posting source. A reader that dropped them would create no draft, or a
      // draft its posting refuses.
      // 15: a composition dataset scoped by a field of its own entity, such as
      // an item's stock and movements. A reader that dropped the scope would
      // read every item's rows as this item's -- the wrong rows under the
      // record's name.
      // 14: record alerts and progression, multi-row Tasks (`rows`, `perRow`,
      // `each`) and a record column or link naming a relation of its record.
      // A reader that dropped them would hide an order's shortage, run a
      // truck receipt as one line, or fail a whole invoice page over the order
      // it names -- a wrong render, not a lesser one.
      // 13: List row actions and supplementary progress (`whenDenied`). A
      // reader that dropped them would refuse a whole List to a principal the
      // release lets read its rows, and offer no way from a row to the work
      // its page holds -- the List the metadata describes, served as another.
      // 12: List progress, open and before-today views and the overdue marker.
      // A reader that dropped them would count and page every row of an "open"
      // or "late" tab -- the wrong rows under an exact-looking count.
      // 11: editor defaults, scoped pickers and Task input eligibility. A
      // reader that dropped them would leave a customer's terms unapplied,
      // offer every customer's addresses as this order's ship-to, or offer
      // every party as a salesperson.
      // 10: a declared List. A reader that dropped it would page an undeclared
      // order and offer no views, filters or export -- the list the metadata
      // describes would silently not be the one served.
      // 9: picker eligibility and typed Task inputs. A reader that dropped
      // either would offer every party as a customer, or ask for free text
      // where a governed value is declared -- a wrong render, not a lesser one.
      minimumVersion: surfaceFloor
        ? surfaceFloor
        : original.surfaces.some((surface) => {
              const list =
                'list' in surface
                  ? (surface.list as SurfaceList | undefined)
                  : undefined;
              return (
                list?.progress?.supply !== undefined ||
                list?.views.some((view) => view.supply !== undefined) ===
                  true ||
                list?.rowActions?.some(
                  (action) => action.when?.supply !== undefined,
                ) === true
              );
            })
          ? 21
          : original.surfaces.some((surface) => {
                const list =
                  'list' in surface
                    ? (surface.list as SurfaceList | undefined)
                    : undefined;
                const editor =
                  'documentEditor' in surface
                    ? (surface.documentEditor as
                        SurfaceDocumentEditor | undefined)
                    : undefined;
                return (
                  list?.searchChildren !== undefined ||
                  list?.figures?.choices !== undefined ||
                  list?.figures?.bands?.some((band) =>
                    band.cases.some(
                      (entry) =>
                        entry.when !== undefined ||
                        [entry.below, entry.atMost].some(
                          (threshold) =>
                            threshold !== undefined && 'figure' in threshold,
                        ),
                    ),
                  ) === true ||
                  [
                    ...(editor?.headerFields ?? []),
                    ...(editor?.lineFields ?? []),
                  ].some(
                    (field) => field.reference?.searchChildren !== undefined,
                  ) ||
                  compositions
                    .get(surface.surfaceId)
                    ?.actions.some((action) =>
                      action.inputs.some((input) => input.excludeRecord),
                    ) === true
                );
              })
            ? 20
            : original.surfaces.some((surface) => {
                  const list =
                    'list' in surface
                      ? (surface.list as SurfaceList | undefined)
                      : undefined;
                  const form =
                    'form' in surface
                      ? (surface.form as SurfaceForm | undefined)
                      : undefined;
                  return (
                    form?.omit !== undefined ||
                    [
                      ...(list?.figures?.sums ?? []).map((sum) => sum.within),
                      ...(list?.figures?.latest ?? []).map(
                        (latest) => latest.within,
                      ),
                    ].some(
                      (within) => within !== undefined && 'reference' in within,
                    )
                  );
                })
              ? 19
              : original.surfaces.some(
                    (surface) =>
                      'launcher' in surface && surface.launcher !== undefined,
                  )
                ? 18
                : original.surfaces.some((surface) => {
                      const list =
                        'list' in surface
                          ? (surface.list as SurfaceList | undefined)
                          : undefined;
                      return (
                        ('form' in surface && surface.form !== undefined) ||
                        list?.figures !== undefined ||
                        list?.views.some((view) => view.band) === true
                      );
                    })
                  ? 17
                  : original.surfaces.some(
                        (surface) =>
                          'documentEditor' in surface &&
                          (
                            surface.documentEditor as
                              SurfaceDocumentEditor | undefined
                          )?.createValues !== undefined,
                      )
                    ? 16
                    : [...compositions.values()].some((value) =>
                          value?.children.some((child) => child.fieldScope),
                        )
                      ? 15
                      : [...compositions.values()].some(
                            (value) =>
                              value !== undefined &&
                              (value.presentation?.alerts !== undefined ||
                                value.presentation?.progression !== undefined ||
                                value.actions.some(
                                  (action) =>
                                    action.rows !== undefined ||
                                    action.inputs.some(
                                      (input) => input.perRow !== undefined,
                                    ) ||
                                    action.steps.some(
                                      (step) => step.each !== undefined,
                                    ) ||
                                    (action.navigate?.record.source ===
                                      'record' &&
                                      relationIds.has(
                                        action.navigate.record.field,
                                      )),
                                ) ||
                                value.fields.some((column) =>
                                  relationIds.has(column.field),
                                )),
                          )
                        ? 14
                        : original.surfaces.some((surface) => {
                              const list =
                                'list' in surface
                                  ? (surface.list as SurfaceList | undefined)
                                  : undefined;
                              return (
                                list !== undefined &&
                                (list.rowActions !== undefined ||
                                  list.progress?.whenDenied !== undefined)
                              );
                            })
                          ? 13
                          : original.surfaces.some((surface) => {
                                const list =
                                  'list' in surface
                                    ? (surface.list as SurfaceList | undefined)
                                    : undefined;
                                return (
                                  list !== undefined &&
                                  (list.progress !== undefined ||
                                    list.views.some(
                                      (view) => view.open || view.before,
                                    ) ||
                                    list.columns.some(
                                      (column) => column.overdue,
                                    ))
                                );
                              })
                            ? 12
                            : original.surfaces.some((surface) => {
                                  const editor =
                                    'documentEditor' in surface
                                      ? (surface.documentEditor as
                                          SurfaceDocumentEditor | undefined)
                                      : undefined;
                                  return (
                                    [
                                      ...(editor?.headerFields ?? []),
                                      ...(editor?.lineFields ?? []),
                                    ].some(
                                      (field) =>
                                        field.defaultFrom ||
                                        field.reference?.within ||
                                        (field.presentation?.kind ===
                                          'derived' &&
                                          field.presentation.sourceByHeader),
                                    ) ||
                                    compositions
                                      .get(surface.surfaceId)
                                      ?.actions.some((action) =>
                                        action.inputs.some(
                                          (input) => input.eligibility,
                                        ),
                                      ) === true
                                  );
                                })
                              ? 11
                              : original.surfaces.some(
                                    (surface) =>
                                      'list' in surface && surface.list,
                                  )
                                ? 10
                                : original.surfaces.some((surface) => {
                                      const editor =
                                        'documentEditor' in surface
                                          ? (surface.documentEditor as
                                              SurfaceDocumentEditor | undefined)
                                          : undefined;
                                      const composition = compositions.get(
                                        surface.surfaceId,
                                      );
                                      return (
                                        [
                                          ...(editor?.headerFields ?? []),
                                          ...(editor?.lineFields ?? []),
                                        ].some(
                                          (field) =>
                                            field.reference?.eligibility,
                                        ) ||
                                        composition?.actions.some((action) =>
                                          action.inputs.some(
                                            (input) => input.presentation,
                                          ),
                                        ) === true
                                      );
                                    })
                                  ? 9
                                  : original.surfaces.some(
                                        (surface) =>
                                          'workspace' in surface ||
                                          'documentEditor' in surface,
                                      )
                                    ? 8
                                    : [...compositions.values()].some(
                                          (value) =>
                                            value?.actions.some(
                                              (action) =>
                                                action.presentation?.task,
                                            ) ||
                                            value?.children.some(
                                              (child) =>
                                                child.presentation
                                                  ?.selectedActions,
                                            ),
                                        )
                                      ? 7
                                      : [...compositions.values()].some(
                                            (value) =>
                                              value?.presentation?.task ||
                                              value?.children.some(
                                                (child) =>
                                                  child.sort?.length ||
                                                  child.presentation?.compact,
                                              ),
                                          )
                                        ? 6
                                        : [...compositions.values()].some(
                                              (value) =>
                                                value?.presentation ||
                                                value?.children.some(
                                                  (child) =>
                                                    child.presentation ||
                                                    child.columns.some(
                                                      (column) =>
                                                        column.presentation,
                                                    ),
                                                ) ||
                                                value?.actions.some(
                                                  (action) =>
                                                    action.presentation,
                                                ),
                                            )
                                          ? 5
                                          : composed
                                            ? 4
                                            : emitsFieldKinds
                                              ? 3
                                              : navigation
                                                ? 2
                                                : 1,
    },
  };
}

interface SurfaceNavigationLeaf {
  readonly kind: 'navigationSurface';
  readonly surfaceId: string;
}

interface SurfaceNavigationGroup {
  readonly children: readonly (
    SurfaceNavigationGroup | SurfaceNavigationLeaf
  )[];
  readonly icon?: string;
  readonly kind: 'navigationGroup';
  readonly label: string;
  readonly navigationId: string;
}

function surfaceNavigationTree(
  packageRevision: VersionedNormalizedApplicationPackage,
): {
  readonly entries: readonly SurfaceNavigationGroup[];
  readonly kind: 'navigationTree';
} | null {
  const navigationSurfaces = packageRevision.surfaces.filter(
    (surface) => surface.lifecycle === 'active' && isMenuEntry(surface),
  );
  if (navigationSurfaces.length <= MAX_PRIMARY_NAVIGATION_ENTRIES) return null;

  const surfaceLeavesByModule = new Map<string, SurfaceNavigationLeaf[]>();
  for (const surface of navigationSurfaces) {
    // A List may be listed in another module's group than its own, such as
    // a List over Catalog's items that is an Inventory destination.
    const moduleId =
      ('workspace' in surface && surface.workspace
        ? (surface.workspace as { navigationModuleId?: string })
            .navigationModuleId
        : undefined) ?? surface.module.targetId;
    const leaves = surfaceLeavesByModule.get(moduleId) ?? [];
    leaves.push({ kind: 'navigationSurface', surfaceId: surface.surfaceId });
    surfaceLeavesByModule.set(moduleId, leaves);
  }

  const moduleGroups = packageRevision.modules.flatMap((module) => {
    const children = surfaceLeavesByModule.get(module.moduleId);
    return children
      ? [
          {
            children,
            // The group's declared icon (LOOK-1); absent, the key is absent.
            ...('icon' in module && module.icon ? { icon: module.icon } : {}),
            kind: 'navigationGroup' as const,
            label: module.label,
            navigationId: module.moduleId,
          },
        ]
      : [];
  });
  const entries =
    moduleGroups.length <= MAX_PRIMARY_NAVIGATION_ENTRIES
      ? moduleGroups
      : [
          ...moduleGroups.slice(0, MAX_PRIMARY_NAVIGATION_ENTRIES - 1),
          {
            children: moduleGroups.slice(MAX_PRIMARY_NAVIGATION_ENTRIES - 1),
            kind: 'navigationGroup' as const,
            label: 'More',
            navigationId: `${packageRevision.package.namespace}:navigation.more`,
          },
        ];
  return { entries, kind: 'navigationTree' };
}

function reportingPayload(
  packageRevision: VersionedNormalizedApplicationPackage,
): unknown {
  const fieldsByEntity = groupBy(
    packageRevision.fields as ReadonlyArray<
      (typeof packageRevision.fields)[number]
    >,
    (f) => f.entity.targetId,
  );
  return {
    entities: packageRevision.entities
      .filter((entity) => entity.lifecycle === 'active')
      .map((entity) => ({
        entityId: entity.entityId,
        ...('reportSource' in entity && entity.reportSource
          ? { reportSource: entity.reportSource }
          : {}),
        fields: (fieldsByEntity.get(entity.entityId) ?? []).map((field) => ({
          fieldId: field.fieldId,
          lineage: {
            canonicalEntityId: entity.entityId,
            canonicalFieldId: field.fieldId,
          },
          reportable: field.reportable,
          searchable: field.searchable,
        })),
      })),
    kind: 'reportingPayload',
    schemaVersion: payloadSchemaVersions[PROJECTION_FAMILY_IDS.reporting],
  };
}

function policyReferencesPayload(
  packageRevision: NormalizedApplicationPackage,
): unknown {
  return {
    decisionDependency: 'liveCurrentDenyCapable',
    kind: 'policyReferencesPayload',
    permissions: packageRevision.permissions.map((permission) => ({
      action: permission.action,
      lifecycle: permission.lifecycle,
      permissionId: permission.permissionId,
      resourceId: permission.resource.targetId,
    })),
    policyModelVersion: POLICY_MODEL_VERSION,
    schemaVersion:
      payloadSchemaVersions[PROJECTION_FAMILY_IDS.policyReferences],
  };
}

function agentDiscoveryPayload(
  packageRevision: NormalizedApplicationPackage,
  original: VersionedNormalizedApplicationPackage,
  confirmationRequiredFor: readonly string[],
  reversibility: ReversibilityDeclaration | undefined,
  withheld: ReadonlySet<string>,
): unknown {
  const declared = new Map(
    original.queries.map((query) => [String(query.queryId), query]),
  );
  const listPresets = agentListPresets(original);
  const metricCards = original.surfaces.flatMap((surface) => {
    const metrics =
      'launcher' in surface ? surface.launcher?.metrics : undefined;
    return (metrics ?? []).map((metric) => {
      const target = original.surfaces.find(
        (candidate) => candidate.surfaceId === metric.surface,
      )!;
      const list =
        'list' in target ? (target.list as SurfaceList | undefined) : undefined;
      const first = [...(list?.views ?? [])].sort(
        (left, right) =>
          left.orderKey - right.orderKey || compare(left.viewId, right.viewId),
      )[0];
      const view = metric.view ?? first?.viewId;
      return {
        ...metric,
        queryId: target.dataSource.targetId,
        ...(view ? { view } : {}),
      };
    });
  });
  return {
    kind: 'agentDiscoveryPayload',
    ...(confirmationRequiredFor.length ? { confirmationRequiredFor } : {}),
    operations: [
      ...packageRevision.operations
        .filter((operation) => !withheld.has(operation.operationId))
        .map((operation) => ({
          operationId: operation.operationId,
          readBackQueryId: operation.readBack.targetId,
        })),
      ...lineFillOperations(original).map(
        ({ operationId, readBackQueryId }) => ({
          operationId,
          readBackQueryId,
        }),
      ),
    ],
    queries: packageRevision.queries.map((query) => ({
      fieldIds: [
        ...query.selections.map((selection) => selection.field.targetId),
        ...(() => {
          const source = declared.get(query.queryId);
          return source && 'readModel' in source && source.readModel
            ? Object.values(source.readModel.resultFields)
            : [];
        })(),
      ],
      queryId: query.queryId,
      ...(() => {
        const source = declared.get(query.queryId);
        return source &&
          'exportMaximumResultCount' in source &&
          source.exportMaximumResultCount !== undefined
          ? { exportMaximumResultCount: source.exportMaximumResultCount }
          : {};
      })(),
    })),
    ...(listPresets.length > 0 ? { listPresets } : {}),
    ...(metricCards.length > 0 ? { metricCards } : {}),
    ...(reversibility
      ? {
          reversibility: {
            ...reversibility,
            operations: reversibility.operations.filter(
              ({ operationId }) => !withheld.has(operationId),
            ),
          },
        }
      : {}),
    schemaVersion: payloadSchemaVersions[PROJECTION_FAMILY_IDS.agentDiscovery],
    surfaces: packageRevision.surfaces.map((surface) => surface.surfaceId),
    toolIds: [...OPERATIONS_AGENT_TOOL_IDS],
    // The declared marker: each withheld operation by name and reason, so the
    // activation parity check excludes exactly these (OO-2a round 2). Absent
    // when nothing is withheld, so other releases' payloads are unchanged.
    ...(withheld.size > 0
      ? {
          withheldOperations: [...withheld]
            .sort(compare)
            .map((operationId) => ({
              operationId,
              reason: AGENT_WITHHELD_NOT_YET_EXECUTABLE,
            })),
        }
      : {}),
  };
}

/** The one reason an operation is withheld from agent discovery today. */
export const AGENT_WITHHELD_NOT_YET_EXECUTABLE = 'notYetExecutable';

/**
 * OO-2a: operations the release declares but no executor runs yet stay out of
 * agent discovery, so the assistant is never offered a dead action. The
 * declared carry-in is withheld until OO-2b registers its executor.
 * PARTS-BY-SECTION-1: so does the action that puts a saved line on another
 * record its parts are for, or chooses its item (LINES-FOLLOW-1): only the
 * page of the line's record runs it.
 */
function notYetExecutable(
  revision: VersionedNormalizedApplicationPackage,
): ReadonlySet<string> {
  return new Set([
    ...[...openItemsOf(revision).operations].flatMap(
      ([operationId, binding]) =>
        isOpenItemCarryIn(binding) ? [operationId] : [],
    ),
    ...lineLinkSetters(revision).keys(),
  ]);
}

function hasSavedListLayouts(original: VersionedNormalizedApplicationPackage) {
  return original.surfaces.some((surface) => {
    const list =
      'list' in surface ? (surface.list as SurfaceList | undefined) : undefined;
    return list?.views.some((view) => view.layout);
  });
}

function hasMetrics(original: VersionedNormalizedApplicationPackage): boolean {
  return original.surfaces.some(
    (surface) =>
      'launcher' in surface &&
      (surface.launcher as SurfaceLauncher | undefined)?.metrics,
  );
}

/** A List's view settings also let the assistant issue the same semantic query as the List. */
function agentListPresets(original: VersionedNormalizedApplicationPackage) {
  return original.surfaces.flatMap((surface) => {
    if (!('list' in surface) || !surface.list) return [];
    const list = surface.list;
    const columns = new Map<string, (typeof list.columns)[number]>(
      list.columns.map((column) => [column.columnId, column]),
    );
    const sortKey = (columnId: string) => {
      const column = columns.get(columnId);
      return column?.reference && !column.relation
        ? columnId
        : (column?.field ?? columnId);
    };
    return [
      {
        defaultSort: list.defaultSort.map((sort) => ({
          direction: sort.direction,
          fieldId: sortKey(sort.columnId),
        })),
        export: list.export !== undefined,
        filters: list.filters.map((filter) => ({
          fieldId: filter.field,
          filterId: filter.filterId,
          label: filter.label,
          values: filter.options.map((option) => option.value),
        })),
        queryId: surface.dataSource.targetId,
        referenceLabels: list.columns.flatMap((column) =>
          column.reference && !column.relation
            ? [
                {
                  fieldId: column.reference.labelField.targetId,
                  queryId: column.reference.query.targetId,
                  referenceId: column.columnId,
                  sourceFieldId: column.field,
                },
              ]
            : [],
        ),
        surfaceId: surface.surfaceId,
        // Progress is published as the list argument it is; a view's `open`
        // adds `openOnly`, and its `before` names the field and the symbolic
        // anchor the caller turns into an instant (midnight UTC of its day).
        ...(list.progress
          ? {
              progress: {
                done: {
                  fieldId: list.progress.done.quantity,
                  queryId: list.progress.done.query.targetId,
                  relationId: list.progress.done.relation,
                },
                lines: {
                  fieldId: list.progress.lines.quantity,
                  queryId: list.progress.lines.query.targetId,
                  relationId: list.progress.lines.relation,
                },
                ...(list.progress.openIn
                  ? {
                      openIn: {
                        fieldId: list.progress.openIn.field,
                        values: list.progress.openIn.values,
                      },
                    }
                  : {}),
                outputs: list.progress.outputs,
                // Supplementary figures: a caller the policy denies them asks
                // again without `progress`, for every view that is not open.
                ...(list.progress.whenDenied
                  ? { whenDenied: list.progress.whenDenied }
                  : {}),
                // The supply rides the progress argument as the web sends it;
                // a view's `supply` adds its `keep`, and a caller the policy
                // denies it asks again without it (SUPPLY-WARNINGS).
                ...(list.progress.supply
                  ? { supply: agentSupply(list.progress.supply) }
                  : {}),
              },
            }
          : {}),
        // Figures are published as the list argument they are; a view's band
        // adds `keep`, and a band's labels ride beside it for the reader.
        ...(list.figures
          ? {
              figureLabels: agentFigureLabels(list.figures),
              figures: agentFigures(list.figures),
            }
          : {}),
        // The children a search also matches through, as the list argument
        // they are (CATALOG-EXTRAS): an item found by one of its aliases.
        ...(list.searchChildren
          ? {
              searchChildren: list.searchChildren.map((child) => ({
                fieldId: child.field,
                queryId: child.query.targetId,
                relationId: child.relation,
              })),
            }
          : {}),
        // SMART-LIST-1: rows an engine gives, and views that compare values: the
        // assistant asks for a Today figure of them exactly as the page does,
        // and lists none of them.
        ...(hasSource(list) ? { source: list.source.sourceId } : {}),
        ...(list.source?.days ? { sourceDays: list.source.days } : {}),
        ...(hasSource(list) || list.views.some(hasCondition)
          ? {
              compared: list.views
                .filter((view) => hasSource(list) || hasCondition(view))
                .filter((view) => !isViewerBoundView(view))
                .filter((view) => !readsLinkedRecords(view))
                .map((view) => ({
                  fieldFilters: view.filters.map((filter) => ({
                    fieldId: filter.field,
                    value: filter.value,
                  })),
                  label: view.label,
                  viewId: view.viewId,
                  ...(view.conditions ? { conditions: view.conditions } : {}),
                })),
            }
          : {}),
        // A viewer-bound view is the signed-in person's own; the agent's
        // catalog compares literal filters only, so it is not offered there.
        views: list.views
          .filter((view) => !isViewerBoundView(view))
          // SMALL-GAPS-271: nor one that reads the records its rows link to.
          .filter((view) => !readsLinkedRecords(view))
          // SMART-LIST-1: nor one that compares values.
          .filter((view) => !hasCondition(view) && !hasSource(list))
          .map((view) => ({
            fieldFilters: view.filters.map((filter) => ({
              fieldId: filter.field,
              value: filter.value,
            })),
            label: view.label,
            viewId: view.viewId,
            ...(view.layout
              ? {
                  columns: view.layout.columns.map(sortKey),
                  sort: view.layout.sort.map((sort) => ({
                    direction: sort.direction,
                    fieldId: sortKey(sort.columnId),
                  })),
                }
              : {}),
            ...(view.open ? { open: true } : {}),
            ...(view.supply ? { supply: view.supply } : {}),
            ...(view.band
              ? {
                  band: {
                    figureId: view.band.figure,
                    values: view.band.values,
                  },
                }
              : {}),
            ...(view.before
              ? {
                  before: {
                    anchor: view.before.anchor,
                    fieldId: view.before.field,
                  },
                }
              : {}),
          })),
      },
    ];
  });
}

/**
 * A List progress's supply as the list argument the gateway accepts -- the
 * web runtime sends the same shape inside `progress`; a view's `supply` adds
 * `keep` -- and whether a caller denied it may ask again without it.
 */
function agentSupply(supply: SurfaceListSupply) {
  type Sum = SurfaceListSupply['free']['plus'][number];
  const related = (value: SurfaceListSupply['coverage']['related']) => ({
    fieldId: value.quantity,
    queryId: value.query.targetId,
    relationId: value.relation,
  });
  const sum = (value: Sum) => ({
    ...(value.related ? { related: related(value.related) } : {}),
    rows: {
      matchFieldId: value.rows.match,
      queryId: value.rows.query.targetId,
      ...(value.rows.quantity ? { quantityFieldId: value.rows.quantity } : {}),
    },
    sum: value.sum,
    ...(value.within
      ? {
          within: {
            fieldId: value.within.field,
            queryId: value.within.query.targetId,
            ...('relation' in value.within
              ? { relationId: value.within.relation }
              : { referenceFieldId: value.within.reference }),
            values: value.within.values,
          },
        }
      : {}),
  });
  return {
    coverage: {
      queryId: supply.coverage.query.targetId,
      related: related(supply.coverage.related),
      relationId: supply.coverage.relation,
    },
    free: {
      minus: supply.free.minus.map(sum),
      plus: supply.free.plus.map(sum),
    },
    itemFieldId: supply.item,
    outputs: supply.outputs,
    ...(supply.shortIn
      ? {
          shortIn: {
            fieldId: supply.shortIn.field,
            values: supply.shortIn.values,
          },
        }
      : {}),
    ...(supply.whenDenied ? { whenDenied: supply.whenDenied } : {}),
  };
}

/**
 * A List's figures as the list argument the gateway accepts -- the web
 * runtime sends the same shape; a view's band adds `keep` -- and, beside it,
 * each band's labels by value for a reader to show.
 */
function agentFigures(figures: SurfaceListFigures) {
  type Within = NonNullable<SurfaceListFigures['sums'][number]['within']>;
  const within = (value: Within) => ({
    fieldId: value.field,
    queryId: value.query.targetId,
    ...('relation' in value
      ? { relationId: value.relation }
      : { referenceFieldId: value.reference }),
    values: value.values,
  });
  const operand = (value: { figure: string } | { field: string }) =>
    'figure' in value ? { figureId: value.figure } : { fieldId: value.field };
  const threshold = (
    value: { field: string } | { figure: string } | { value: string },
  ) =>
    'field' in value
      ? { fieldId: value.field }
      : 'figure' in value
        ? { figureId: value.figure }
        : { value: value.value };
  type Choice = NonNullable<SurfaceListFigures['choices']>[number];
  const taken = (value: NonNullable<Choice['otherwise']>) =>
    'percent' in value
      ? {
          percent: {
            company: {
              fieldId: value.percent.company.field,
              queryId: value.percent.company.query.targetId,
            },
            of: operand(value.percent.of),
          },
        }
      : operand(value);
  return {
    ...(figures.choices
      ? {
          choices: figures.choices.map((choice) => ({
            byFieldId: choice.by,
            cases: choice.cases.map((entry) => ({
              ...(entry.value ? { value: taken(entry.value) } : {}),
              values: entry.values,
            })),
            figureId: choice.figureId,
            ...(choice.otherwise ? { otherwise: taken(choice.otherwise) } : {}),
          })),
        }
      : {}),
    sums: figures.sums.map((sum) => ({
      figureId: sum.figureId,
      rows: {
        matchFieldId: sum.rows.match,
        ...(sum.rows.relation ? { matchThrough: 'relation' as const } : {}),
        queryId: sum.rows.query.targetId,
        ...(sum.rows.quantity ? { quantityFieldId: sum.rows.quantity } : {}),
      },
      ...(sum.settled ? { settledFieldId: sum.settled } : {}),
      ...(sum.settledStock
        ? { settledStockOperationId: sum.settledStock }
        : {}),
      ...(sum.within ? { within: within(sum.within) } : {}),
      ...(sum.related
        ? {
            related: {
              fieldId: sum.related.quantity,
              queryId: sum.related.query.targetId,
              relationId: sum.related.relation,
            },
          }
        : {}),
      sum: sum.sum,
    })),
    ...(figures.totals
      ? {
          totals: figures.totals.map((total) => ({
            figureId: total.figureId,
            ...(total.floor ? { floor: total.floor } : {}),
            minus: total.minus.map(operand),
            plus: total.plus.map(operand),
          })),
        }
      : {}),
    ...(figures.bands
      ? {
          bands: figures.bands.map((band) => ({
            cases: band.cases.map((entry) => ({
              value: entry.value,
              ...(entry.below ? { below: threshold(entry.below) } : {}),
              ...(entry.atMost ? { atMost: threshold(entry.atMost) } : {}),
              ...(entry.when
                ? {
                    when: {
                      fieldId: entry.when.field,
                      values: entry.when.values,
                    },
                  }
                : {}),
            })),
            figureId: band.figureId,
            of: band.of,
            otherwise: band.otherwise.value,
          })),
        }
      : {}),
    ...(figures.latest
      ? {
          latest: figures.latest.map((latest) => ({
            byFieldId: latest.by,
            figureId: latest.figureId,
            label: {
              fieldId: latest.label.field,
              queryId: latest.label.query.targetId,
            },
            rows: {
              matchFieldId: latest.rows.match,
              queryId: latest.rows.query.targetId,
            },
            valueFieldId: latest.value,
            within: within(latest.within),
          })),
        }
      : {}),
  };
}

/** Each band's labels by value: what a person reads for what a view keeps. */
function agentFigureLabels(figures: SurfaceListFigures) {
  return Object.fromEntries(
    (figures.bands ?? []).map((band) => [
      band.figureId,
      Object.fromEntries([
        ...band.cases.map((entry) => [entry.value, entry.label]),
        [band.otherwise.value, band.otherwise.label],
      ]),
    ]),
  );
}

function verificationPlanPayload(
  packageRevision: VersionedNormalizedApplicationPackage,
  formulaRules: FormulaRulePayload | null,
  previousStorageTarget: StorageTargetPayloadV1 | null,
): unknown {
  const scenarios: Array<Record<string, unknown>> = [];
  const addScenario = (scenario: Record<string, unknown>) => {
    const scenarioFingerprint = hashCanonical(
      HASH_DOMAINS.verificationScenario,
      scenario,
    ).digest;
    scenarios.push({
      ...scenario,
      scenarioFingerprint,
      scenarioId: `${packageRevision.package.namespace}:verification-scenario.${scenarioFingerprint}`,
      schemaVersion: VERIFICATION_SCENARIO_VERSION,
    });
  };
  for (const scenario of coupledScenarios(packageRevision))
    addScenario(scenario);
  for (const witness of formulaRules?.witnesses ?? []) {
    const operationId = witness.satisfying.invocation.operationId;
    const binding = formulaRules?.bindings.find(({ rule }) =>
      rule.boundOperationIds.includes(operationId),
    );
    if (!binding) throw new TypeError('Formula witness has no bound rule.');
    addScenario({
      entityId: binding.rule.targetId,
      formulaWitnesses: witness,
      kind: 'formulaValidation',
      probePolarity: 'positiveAndNegative',
      provider: 'realPostgresql',
      subjectId: operationId,
    });
  }
  // X30-APPROVAL-BLOCK (X5): every move that needs an approval is witnessed
  // REFUSED without a decision on a fresh record, through the real writer.
  // BILL-CONTROL-1: an engine's act needs books to run at all, so its refusal is
  // the state writer's, tested on the engine and not witnessed here.
  const approvalsOf = compiledApprovalBindings(packageRevision);
  for (const [operationId, approval] of [...approvalsOf.moves]
    .filter(([operationId]) => !approvalsOf.acts.has(operationId))
    .sort(([left], [right]) => (left < right ? -1 : 1)))
    addScenario({
      entityId: approval.deciderResourceId,
      kind: 'moveApprovalRefusal',
      probePolarity: 'declaredOutcome',
      provider: 'realPostgresql',
      subjectId: operationId,
    });
  // LINKED-STEP S1 (P7, A9): every move with a linked step is witnessed:
  // no ordinary grant, and a review on a fresh record with no booking
  // returns no token. It never creates a booking, attests or hands over.
  // STEPS-1: once per move, however many steps it does.
  for (const [operationId, ends] of [
    ...new Map(compiledLinkedSteps(mergedSteps(packageRevision)).endpoints),
  ].sort(([left], [right]) => (left < right ? -1 : 1)))
    addScenario({
      entityId: ends.sourceEntityId,
      kind: 'linkedStepWitness',
      probePolarity: 'declaredOutcome',
      provider: 'realPostgresql',
      subjectId: operationId,
    });
  for (const assertion of packageRevision.assertions.filter(
    (entry) => entry.lifecycle === 'active',
  )) {
    const entityId = verificationAssertionEntityId(packageRevision, assertion);
    if (!entityId) {
      throw new TypeError(
        `verification assertion invocation was not resolved before lowering: ${assertion.assertionId}`,
      );
    }
    for (const evidenceKind of assertion.evidenceKinds) {
      addScenario({
        assertionId: assertion.assertionId,
        entityId,
        evidenceKind,
        expectedDiagnosticCode: assertion.expectedDiagnosticCode,
        expectedOutcome: assertion.expectedOutcome,
        invocation: assertion.invocation,
        kind: 'declaredEvidence',
        probePolarity: 'declaredOutcome',
        provider: 'realPostgresql',
        subjectId: entityId,
      });
    }
  }
  const searchableEntityIds = new Set(
    packageRevision.queries
      .filter(
        (query) =>
          query.lifecycle === 'active' &&
          query.tier === 'q0' &&
          query.queryType === 'search',
      )
      .map((query) => query.sourceEntity.targetId),
  );
  // A materialized state field is not a caller input: the compiled contract
  // excludes it from create and update, it is seeded from `initialState`, and
  // only a transition moves it. Both scenarios below probe a field THROUGH the
  // create operation, so minting them here asks the provider to populate a
  // field it is structurally forbidden to populate -- which is how this
  // surfaced, as `VERIFICATION_EXCLUDED_FIELD_VALUE_MISSING`.
  //
  // This is the `legal_entity_id` shape from `5g3-mount`: compiler-derived
  // storage that no generic press can arrange. That column stays outside
  // `fields` and never reaches this loop; a materialized state field is
  // deliberately inside `fields` -- that is the whole point of the ruling, and
  // what makes it selectable and addressable -- so the exclusion is stated
  // here instead of being had for free.
  //
  // Not emitting differs from skipping, and ADR-0020:156 cares about the
  // difference: nothing is admitted unexecuted. The scenario is never planned,
  // because the contract it would probe does not exist.
  const materializedStateFieldIds = new Set(
    packageRevision.stateMachines.map((machine) => machine.stateField.fieldId),
  );
  // OPEN-ITEM-1: the same shape for an open item's core-written figures and
  // number. No create populates them (they leave every input; the core writes
  // them at issue), so a probe through the create has no contract to probe.
  // An application type has no create at all: only the core writes it.
  const openItems = openItemsOf(packageRevision);
  const coreWrittenFieldIds = new Set(
    [...openItems.protectedFields.values()].flatMap((fields) => [...fields]),
  );
  const workedOutFieldIds = new Set<string>(
    packageRevision.languageVersion === 'v6'
      ? (packageRevision.derivedDecimals ?? []).map(({ fieldId }) => fieldId)
      : [],
  );
  const confirmedFacts = confirmedFactEntities(packageRevision);
  const coreWrittenEntityIds = new Set(
    [...openItems.operations.values()].flatMap((binding) =>
      binding.bindingVersion === 'openItem.apply/v1' ||
      binding.bindingVersion === 'openItem.unapply/v1'
        ? [binding.application.entityId]
        : [],
    ),
  );
  for (const entityId of confirmedFacts) coreWrittenEntityIds.add(entityId);
  for (const field of packageRevision.fields.filter(
    (entry) =>
      entry.lifecycle === 'active' &&
      !materializedStateFieldIds.has(entry.fieldId) &&
      !coreWrittenFieldIds.has(entry.fieldId) &&
      // SMALL-GAPS-275: nor does a create write a number an action gives.
      !ownNumberingOf(entry)?.onMoves &&
      !coreWrittenEntityIds.has(entry.entity.targetId),
  )) {
    // FORMULAS-1: nor is a choice a formula fills anybody's input: no write
    // can name another option.
    if (
      field.fieldType.kind === 'enumFieldType' &&
      !workedOutFieldIds.has(field.fieldId)
    ) {
      addScenario({
        entityId: field.entity.targetId,
        kind: 'enumReject',
        probePolarity: 'positiveAndNegative',
        provider: 'realPostgresql',
        subjectId: field.fieldId,
      });
    }
    if (!field.searchable && searchableEntityIds.has(field.entity.targetId)) {
      addScenario({
        entityId: field.entity.targetId,
        kind: 'searchableExclusion',
        probePolarity: 'positiveAndNegative',
        provider: 'realPostgresql',
        subjectId: field.fieldId,
      });
    }
    // On a populated table the approved attempt builds and verifies the new
    // index after admission. Probe its enforcement on subsequent releases;
    // indexes on same-plan tables are already present during admission.
    const scope = uniqueScope(field.businessKey);
    const existingTable = scope
      ? previousStorageTarget?.entities.find(
          (e) => e.entityId === field.entity.targetId,
        )
      : undefined;
    if (
      existingTable &&
      !existingTable.columns.some((c) => c.canonicalFieldId === field.fieldId)
    )
      continue;
    const fold = foldsUniqueText(field);
    if (fold || (scope && field.fieldType.kind === 'integerFieldType')) {
      addScenario({
        entityId: field.entity.targetId,
        ...(fold
          ? {
              kind: 'uniquenessFold',
              nfkcPolicy: 'preserveCompatibilityDistinctions',
            }
          : { kind: 'uniquenessExact' }),
        probePolarity: 'positiveAndNegative',
        provider: 'realPostgresql',
        subjectId: field.fieldId,
      });
    }
  }
  // JOB-RIGHT-1: a link that stays after an archive refuses none.
  const staysLinked = linksKeptAfterArchive(packageRevision);
  for (const relation of packageRevision.relations.filter(
    (entry) =>
      entry.lifecycle === 'active' &&
      entry.archiveBehavior === 'restrict' &&
      !staysLinked.has(entry.relationId) &&
      !confirmedFacts.has(entry.targetEntity.targetId) &&
      !coreWrittenEntityIds.has(entry.sourceEntity.targetId),
  )) {
    addScenario({
      entityId: relation.sourceEntity.targetId,
      kind: 'archiveRestrict',
      probePolarity: 'positiveAndNegative',
      provider: 'realPostgresql',
      subjectId: relation.relationId,
      targetEntityId: relation.targetEntity.targetId,
    });
  }
  for (const query of packageRevision.queries.filter(
    (entry) =>
      entry.lifecycle === 'active' &&
      entry.queryType === 'resolve' &&
      !coreWrittenEntityIds.has(entry.sourceEntity.targetId),
  )) {
    addScenario({
      entityId: query.sourceEntity.targetId,
      kind: 'resolverAuthority',
      probePolarity: 'positiveAndNegative',
      provider: 'realPostgresql',
      subjectId: query.queryId,
    });
  }
  for (const entity of packageRevision.entities.filter(
    (entry) =>
      entry.lifecycle === 'active' && !coreWrittenEntityIds.has(entry.entityId),
  )) {
    addScenario({
      entityId: entity.entityId,
      kind: 'typedErrorSurface',
      probePolarity: 'positiveAndNegative',
      provider: 'realPostgresql',
      subjectId: entity.entityId,
    });
  }
  scenarios.sort((left, right) =>
    compare(String(left.scenarioId), String(right.scenarioId)),
  );
  return {
    kind: 'verificationPlanPayload',
    scenarios,
    schemaVersion:
      payloadSchemaVersions[PROJECTION_FAMILY_IDS.verificationPlan],
  };
}

/** LINKED-STEP S1: the move's effect carries its compiled step. */
function withLinkedSteps<T>(
  steps: readonly CompiledLinkedStep[] | undefined,
  effect: T,
): T {
  return steps ? { ...effect, linkedSteps: steps } : effect;
}

/** LINKED-STEP S1: the reviewed input's one generated key, nothing else. */
function withLinkedStepKey<T extends { closedArgumentKeys: string[] }>(
  linked: boolean,
  contract: T,
): T {
  return linked
    ? {
        ...contract,
        closedArgumentKeys: [
          ...contract.closedArgumentKeys,
          'linkedSteps',
        ].sort(),
      }
    : contract;
}

function operationInputContract(
  operation: NormalizedApplicationPackage['operations'][number],
  allEntityFields: NormalizedApplicationPackage['fields'],
  relations: NormalizedApplicationPackage['relations'],
  storageEntity: StorageTargetPayloadV1['entities'][number] | undefined,
  compilerSemanticProfileVersion: CompilerSemanticProfileVersion,
  capabilityArguments: boolean,
  templateCreate: boolean,
  lineTotals: {
    readonly resolved?: readonly CompiledResolvedValue[] | undefined;
    readonly derived?: readonly CompiledDerivedField[] | undefined;
    readonly createOnly?: readonly string[] | undefined;
    readonly totalled?: readonly CompiledTotalledRelation[] | undefined;
    /** G13: a child transition under a widened aggregate locks its parent. */
    readonly transitionLocked?: readonly CompiledTotalledRelation[] | undefined;
    /** G16-LINKED-READS-S2: the lines a header write re-derives. */
    readonly headerDependents?: readonly CompiledHeaderDependent[] | undefined;
    /** OPEN-ITEM-1: core-written role fields, out of every input. */
    readonly quantityEntries?: readonly QuantityEntry[];
    readonly protectedIds?: ReadonlySet<string> | undefined;
    /** RING-1: the boxes a program has to have, each with its name. */
    readonly neededBy?: ReadonlyMap<string, string>;
  },
  moveArgumentFields?: readonly string[],
) {
  const effectKind = operation.effect.kind;
  const capabilityRecordScope = effectKind === 'registeredCapabilityEffect';
  // A server-assigned document number is nobody's input: it leaves every
  // writable set (a supplied number is refused, an assigned one never changes)
  // and a create names it as an assignment the executor performs.
  const numberingOf = (field: (typeof allFields)[number]) =>
    'numbering' in field
      ? (field.numbering as FieldNumbering | undefined)
      : undefined;
  const allFields = allEntityFields;
  // ADR-0094: a derived value is nobody's input, on create or update; a
  // create-only field leaves the update's writable set. Each is named by its
  // own key, emitted only when declared.
  const derivedIds = new Set(
    (lineTotals.derived ?? []).map(({ fieldId }) => fieldId),
  );
  // LOOKUP-KEEP-1: where a starting value came from is nobody's input.
  const startEvidence = new Set(
    startingValues(lineTotals.resolved).flatMap(startingEvidence),
  );
  // A move that asks for such a field looks nothing up.
  const looked = moveArgumentFields
    ? pricedValues(lineTotals.resolved)
    : (lineTotals.resolved ?? []);
  const createOnlyIds = new Set(
    effectKind === 'updateRecordEffect' || moveArgumentFields
      ? (lineTotals.createOnly ?? [])
      : [],
  );
  const fields = allFields.filter(
    (field) =>
      (!moveArgumentFields || moveArgumentFields.includes(field.fieldId)) &&
      !lineTotals.quantityEntries?.some(
        (b) =>
          b.entityId === field.entity.targetId &&
          quantityOutputs(b).includes(field.fieldId),
      ) &&
      !numberingOf(field) &&
      !derivedIds.has(field.fieldId) &&
      !createOnlyIds.has(field.fieldId) &&
      !startEvidence.has(field.fieldId) &&
      !lineTotals.protectedIds?.has(field.fieldId),
  );
  // RING-1: no must of the design, and a program has to have it. Not where the
  // platform looks it up itself, nor on a move: the record may hold it already.
  const neededOnly = (field: (typeof allFields)[number]): boolean =>
    lineTotals.neededBy?.has(field.fieldId) === true &&
    !moveArgumentFields &&
    field.presence !== 'required' &&
    !lineTotals.resolved?.some((r) => r.fieldId === field.fieldId);
  // A number assigned at issue (OPEN-ITEM-1) is the core's, never a create's.
  const assignedFields = allFields.flatMap((field) => {
    const declared = numberingOf(field);
    if (!declared || declared.assignOn) return [];
    // SMALL-GAPS-275: a create gives the numbers no action gives, and a move
    // the ones that name it.
    // NUMBER-OWN-1: a count for the approver, nothing the server works by.
    const { notCounted: _notCounted, onMoves, ...numbering } = declared;
    void _notCounted;
    if (
      operation.effect.kind === 'transitionStateEffect'
        ? !onMoves?.includes(operation.effect.transition.targetId)
        : onMoves !== undefined
    )
      return [];
    return [
      {
        classification:
          field.classification === 'public'
            ? ('PUBLIC' as const)
            : ('INTERNAL' as const),
        fieldId: field.fieldId,
        ...numbering,
      },
    ];
  });
  const writesFields =
    effectKind === 'createRecordEffect' ||
    effectKind === 'updateRecordEffect' ||
    moveArgumentFields !== undefined;
  const systemInput =
    effectKind === 'createRecordEffect' && storageEntity?.legalEntity
      ? {
          argumentKey: 'legalEntityId' as const,
          classification: 'INTERNAL' as const,
          immutableAfterCreate: storageEntity.legalEntity.immutableAfterCreate,
          physicalColumn: storageEntity.legalEntity.column,
          required: !storageEntity.legalEntity.nullable,
          valueKind: storageEntity.legalEntity.postgresqlType,
        }
      : null;
  // Gated on the UNADOPTED v2, so this is readable and unemitted: no recorded
  // lineage entry compiles under v2, and every release root holds. ADR-0047 s1
  // makes the profile the projection evolution axis precisely so a shape change
  // like this one need not rewrite history. NOTE the key rides this gate, not
  // just the version -- gating the version alone still moves every root.
  const relationTargets =
    effectKind === 'createRecordEffect' &&
    relations.length > 0 &&
    compilerSemanticProfileAtLeast(
      compilerSemanticProfileVersion,
      COMPILER_SEMANTIC_PROFILE_V2_VERSION,
    );
  const closedArgumentKeys =
    effectKind === 'createRecordEffect'
      ? [
          ...(systemInput ? [systemInput.argumentKey] : []),
          'recordId',
          'relations',
          ...(templateCreate ? ['templateLines'] : []),
          'values',
        ]
      : effectKind === 'updateRecordEffect'
        ? ['expectedRevision', 'patch', 'recordId']
        : // LINK-SET-LATER S1: exactly three inputs; no field, no relation map.
          effectKind === 'setRelationEffect'
          ? [...SET_RELATION_ARGUMENT_KEYS]
          : moveArgumentFields
            ? ['arguments', 'expectedRevision', 'recordId']
            : capabilityRecordScope
              ? // Posting commands hydrate content from their staged draft. A
                // declared capability Task may additionally carry scalar arguments.
                [
                  ...(capabilityArguments ? ['arguments'] : []),
                  'expectedRevision',
                  'recordId',
                ]
              : ['expectedRevision', 'recordId'];
  return {
    closedArgumentKeys,
    ...(lineTotals.quantityEntries?.length &&
    (writesFields || effectKind === 'restoreRecordEffect')
      ? { quantityEntries: lineTotals.quantityEntries }
      : {}),
    fields: writesFields
      ? fields.map((field) => ({
          ...(neededOnly(field) && {
            neededBy: lineTotals.neededBy!.get(field.fieldId)!,
          }),
          bounds: {
            maximumLength:
              field.fieldType.kind === 'textFieldType'
                ? field.fieldType.maximumLength
                : null,
            precision:
              'precision' in field.fieldType &&
              typeof field.fieldType.precision === 'number'
                ? field.fieldType.precision
                : null,
            scale: 'scale' in field.fieldType ? field.fieldType.scale : null,
          },
          classification:
            field.classification === 'public' ? 'PUBLIC' : 'INTERNAL',
          enumOptionIds:
            field.fieldType.kind === 'enumFieldType'
              ? field.fieldType.options.map((option) => option.optionId)
              : [],
          fieldId: field.fieldId,
          fieldKind: field.fieldType.kind,
          normalization: foldsUniqueText(field)
            ? 'unicodeCaseFoldNoCompatibilityNormalization'
            : 'none',
          // CHANGE-MUST: an edit asks an older record nothing it may lack; what
          // it empties is refused where every writer passes.
          required:
            ((effectKind === 'updateRecordEffect'
              ? field.presence === 'required'
              : mustBeGiven(field)) &&
              !lineTotals.resolved?.some((r) => r.fieldId === field.fieldId)) ||
            neededOnly(field),
          temporal:
            field.fieldType.kind === 'dateFieldType'
              ? {
                  precision: null,
                  timezoneSemantics: 'calendarDate',
                }
              : field.fieldType.kind === 'timeFieldType'
                ? {
                    precision: field.fieldType.precision,
                    timezoneSemantics: 'localWallTime',
                  }
                : field.fieldType.kind === 'dateTimeFieldType'
                  ? {
                      precision: field.fieldType.precision,
                      timezoneSemantics: field.fieldType.timezoneSemantics,
                    }
                  : { precision: null, timezoneSemantics: null },
          writable: true,
        }))
      : [],
    relationInputs:
      effectKind === 'createRecordEffect'
        ? relations.map((relation) => ({
            archiveBehavior: relation.archiveBehavior,
            relationId: relation.relationId,
            // LINK-START-1: one that starts by itself may be left out.
            required:
              mustBeGiven(relation) &&
              !lineTotals.resolved?.some(
                (r) => r.fieldId === relation.relationId,
              ),
            ...(relationTargets
              ? { targetEntityId: relation.targetEntity.targetId }
              : {}),
          }))
        : [],
    // Two independent optional shapes, so the version is a 2x2 rather than a
    // generation counter: it names exactly what the artifact carries, and an
    // operation with no relations stays byte-identical to what it emitted
    // before this key existed.
    schemaVersion: relationTargets
      ? systemInput
        ? MODULE_INPUT_CONTRACT_V4_VERSION
        : MODULE_INPUT_CONTRACT_V3_VERSION
      : systemInput
        ? MODULE_INPUT_CONTRACT_V2_VERSION
        : MODULE_INPUT_CONTRACT_VERSION,
    ...(systemInput ? { systemInput } : {}),
    ...((effectKind === 'createRecordEffect' ||
      effectKind === 'transitionStateEffect') &&
    assignedFields.length > 0
      ? { assignedFields }
      : {}),
    ...(writesFields && looked.length ? { resolvedValues: looked } : {}),
    ...(writesFields && lineTotals.derived?.length
      ? { derivedFields: lineTotals.derived }
      : {}),
    ...(createOnlyIds.size > 0
      ? { createOnlyFieldIds: [...createOnlyIds].sort(compare) }
      : {}),
    ...((writesFields ||
      effectKind === 'archiveRecordEffect' ||
      effectKind === 'restoreRecordEffect') &&
    lineTotals.totalled?.length
      ? { totalledRelations: lineTotals.totalled }
      : effectKind === 'transitionStateEffect' &&
          lineTotals.transitionLocked?.length
        ? { totalledRelations: lineTotals.transitionLocked }
        : {}),
    // G16-LINKED-READS-S2: a header write that changes a field its lines'
    // stored values read re-derives them (update, or a move with a patch).
    ...(writesFields &&
    effectKind !== 'createRecordEffect' &&
    lineTotals.headerDependents?.length
      ? { headerDependents: lineTotals.headerDependents }
      : {}),
    writableFieldIds: writesFields
      ? fields.map((field) => field.fieldId).sort(compare)
      : [],
  };
}

function groupBy<T>(
  values: readonly T[],
  key: (value: T) => string,
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const value of values) {
    const identity = key(value);
    const entries = grouped.get(identity) ?? [];
    entries.push(value);
    grouped.set(identity, entries);
  }
  return grouped;
}

function addFamily<T extends Record<string, unknown>>(
  constructs: Array<{
    constructKind: string;
    semanticFingerprint: string;
    subjectId: string;
  }>,
  values: T[],
  idKey: keyof T,
): void {
  for (const value of values) {
    const subjectId = value[idKey];
    const constructKind = value.kind;
    if (typeof subjectId !== 'string' || typeof constructKind !== 'string') {
      continue;
    }
    constructs.push({
      constructKind,
      semanticFingerprint: hashCanonical(HASH_DOMAINS.semanticConstruct, value)
        .digest,
      subjectId,
    });
  }
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
