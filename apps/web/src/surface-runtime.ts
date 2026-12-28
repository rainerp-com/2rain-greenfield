import { LEFT_EMPTY_INPUT } from '../../../packages/canonical-model/src/starting-value-schema.js';
import {
  leftEmptyOf,
  SUGGESTED_FIRST,
  SUGGESTION_SEEN,
} from './starting-value-words.js';
import {
  passingWords,
  refusedPassing,
} from '../../../packages/runtime/src/step-actions.js';
import {
  companyDayWords,
  companyMomentWords,
} from '../../../packages/runtime/src/company-time.js';
import {
  pressOf,
  readStepSubmission,
  stepButton,
  stepPage,
  type StepButtonGateway,
} from './step-button.js';
import type { TaxReasons } from '../../../packages/canonical-model/src/tax-answer-words.js';
import { billButtonsOf } from '../../../packages/runtime/src/bill-stages.js';
import {
  OLD_TAX_CODES,
  TAX_TITLE,
  taxHref,
  taxSettingsPage,
  type TaxAccountInput,
  type DraftProof,
  type TaxCustomer,
  type TaxCustomers,
  type TaxSettingsScreens,
} from './tax-settings.js';
import { FIGURES_SEEN } from '../../../packages/canonical-model/src/credit-limit.js';
import { NOT_SHOWN_FOR_ROLE } from '../../../packages/canonical-model/src/role-reads.js';
import {
  hasOwnRecords,
  keptFromRoles,
  tickedPrices,
  roleHiddenFieldIds,
} from '../../../packages/runtime/src/role-reads.js';
import { ownStart } from './own-record-words.js';
import { timeClockSentence } from './time-clock.js';
import { namedClockOf, tickCompanyOf } from './surface-composition.js';
import type { HasNowPanel } from '../../../packages/canonical-model/src/has-now-words.js';
import type { KindShortPanel } from '../../../packages/canonical-model/src/kind-short-words.js';
import type { OrderedForGateway } from './ordered-for.js';
import type { RecordSupply } from '../../../packages/canonical-model/src/ordered-for.js';
import { reviewsRecognition } from '../../../packages/canonical-model/src/recognition.js';
import { MOVE_CONDITION_SENTENCES } from '../../../packages/canonical-model/src/move-condition.js';
import type { StockNumbersGateway } from './stock-numbers.js';
import { boundCompanyBudget } from '../../../packages/canonical-model/src/company-budget.js';
import { readBudgetRows } from '../../../packages/runtime/src/company-budget-rows.js';
import {
  addedNow,
  budgetedAlready,
  pastedRowId,
  readBudgetPaste,
  readBudgetPasteAsk,
} from './budget-paste.js';
import {
  declaresMonthlyBooks,
  hasMonthlyBook,
  MOST_BILLS,
  MOST_PAYMENTS,
  monthOf,
  monthsOn,
  type MonthlyBookPart,
  spokenIn,
  type RepeatedJournal,
  type RepeatMonth,
} from '../../../packages/canonical-model/src/monthly-books.js';
import {
  byRunWords,
  BILL,
  billName,
  BOOKS,
  BOOKS_STEP,
  cannotRepeat,
  CASH,
  beforeWords,
  cashFlowTables,
  closedWords,
  dayOfMonth,
  dueBy,
  dueMonths,
  firstOpenMonth,
  isDay,
  isMonth,
  lastMonthOf,
  lineWords,
  madeWords,
  mixedWords,
  money,
  monthWords,
  MOST_MONTHS,
  movedBy,
  PAY,
  payDateProblem,
  REPEAT,
  repeatPreparedWords,
  repeatRunWords,
  repeatName,
  repeatRefusal,
  repeatsAlready,
  runRefusal,
  setUpWords,
  sumWords,
  tickedBills,
  typedRepeat,
  undoneWords,
  waitingWords,
  type BooksLink,
  type CashFlowGateway,
  type OpenBill,
  type PaymentRunGateway,
  type RepeatingJournalsGateway,
} from './monthly-books.js';
import { changeHistoryOf } from '../../../packages/canonical-model/src/change-history.js';
import { dueAgainOf } from '../../../packages/canonical-model/src/due-again.js';
import { returnProblem } from './booking-pauses.js';
import {
  holdInputs,
  loadLiveBookings,
  recordHours,
  ownerLive,
  recordTitle,
  resolveWhen,
  samePeriod,
  slotBinding,
  usesBookingValues,
  WHEN_AT,
  WHEN_OFFSET,
  type LiveBookings,
} from './booking-task.js';
import {
  isTextField,
  keptWords,
  renderWhenInput,
} from './surface-composition.js';
import {
  FOLLOWS_AGAIN,
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../../packages/runtime/src/record-follows.js';
import { LATE_RECORD_NOTE } from '../../../packages/runtime/src/refusal-sentences.js';
import {
  linkableBooking,
  ReviewedLinkedSteps,
} from '../../../packages/canonical-model/src/linked-step.js';
import type {
  SuggestedLink,
  StatedMoment,
  UnitStockRecord,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  CHANGES_PARAMETER,
  changeWords,
  type RecordChangesGateway,
} from './record-changes.js';
import {
  bookingEndDay,
  DUE_SHOWS,
  dueHref,
  readDueAsk,
  type DuePageGateway,
} from './due-again.js';
import {
  BILLED_REST,
  BILLED_STANDS,
  REST_REASON_LENGTH,
  billedRestYes,
  type BilledRestYes,
  type RestAsked,
} from '../../../packages/canonical-model/src/billed-moves.js';
import {
  REST_REASON_FIELD,
  REST_SEEN_FIELD,
  restBeforeMove,
} from './billed-rest.js';
import {
  FIRST_PAGE_PARAMETER,
  firstPagesFor,
  rememberFirstPage,
  rememberedFirstPage,
  type HeldRolesPageGateway,
} from './first-page.js';
import { lateHref, type LatePageGateway } from './step-late.js';
import {
  boundOutsideViews,
  type BoundOutsideLinks,
  type BoundOutsideView,
} from '../../../packages/canonical-model/src/outside-binding.js';
import { outsidePagesOf } from '../../../packages/canonical-model/src/outside-page.js';
import {
  formerCostsShown,
  outsideRecordParts,
  placeOf,
  type OutsideRecordPart,
} from '../../../packages/canonical-model/src/outside-view.js';
import type { OutsideLinked } from '../../../packages/postgres-provider/src/outside-records-read.js';
import {
  CUSTOMER_PARAMETER,
  OUTSIDE_PARAMETER,
  NAMELESS,
  outsideDocument,
  outsideName,
  type OutsideRecordsPageGateway,
  type OutsideShown,
  type OutsideValue,
} from './outside-page.js';
import {
  declaresFirstPages,
  firstPagePartKey,
  type FirstPage,
  type FirstPagePart,
} from '../../../packages/canonical-model/src/first-page.js';
import { declaresStepDeadlines } from '../../../packages/canonical-model/src/step-deadline.js';
import { billedSoFar } from '../../../packages/canonical-model/src/bill-share.js';
import type { CreditsWaiting } from '../../../packages/canonical-model/src/credits-waiting.js';
import {
  chooseItems,
  billedSharesTold,
  moveBillStopWarning,
  stoppedSources,
  type UnbilledLinesGateway,
} from './bill-stage-words.js';
import { unpostedMoveSentence } from '../../../packages/canonical-model/src/posting-entrances.js';
import { moveUnbilledWarning } from './move-unbilled-warning.js';
import {
  STILL_TO_COME,
  STILL_TO_COME_SEEN,
  stillToComeQuestion,
  takeOffOrders,
} from './still-to-come.js';
import { isDeepStrictEqual } from 'node:util';
import type {
  RecordAdditionOffers,
  StaffRecordAdditions,
} from '../../../packages/customization/src/record-additions.js';
import type { StockDifferencesGateway } from './stock-difference.js';
import { showsBookedStock, type BookedStockGateway } from './booked-stock.js';
import type {
  LineStockPositionGateway,
  ReturnCreditGateway,
  SlipStockPositionGateway,
} from './line-position.js';
import type {
  LinkedFiguresGateway,
  RaisedFromGateway,
  RecordInvoicedGateway,
} from './record-invoiced.js';
import type { RecordOrderedGateway } from './record-ordered.js';
import {
  distinctStaffReferences,
  isStaffStockPlan,
  takesStaffStock,
  isStaffStockReceipt,
  type StaffLineValueType,
  type StaffLineColumn,
  type StaffStockPlan,
  type ChargeSourceValues,
  type StaffLineReference,
} from '../../../packages/canonical-model/src/record-members.js';
import { DocumentsProjectionSchema } from '../../../packages/canonical-model/src/schemas.js';
import { MOVE_APPROVAL_REQUIRED } from '../../../packages/canonical-model/src/move-approval.js';
import type {
  MyTimeRowView,
  MyTimeView,
  TimeClockPageGateway,
} from './time-clock.js';
import type { ViewerPageGateway } from './work-log.js';
import {
  DOCUMENT_SEND_LABEL,
  DOCUMENT_SEND_REASON_MAXIMUM,
  DOCUMENT_SEND_REFUSALS,
  DOCUMENT_SEND_TO_MAXIMUM,
  DOCUMENT_SEND_WAYS,
  sendIsShown,
  type DocumentSendAction,
  type DocumentSending,
  type ShownDocumentSend,
} from '../../../packages/canonical-model/src/document-send.js';
import { personFacingRefusal } from '../../../packages/runtime/src/refusal-sentences.js';
import {
  CARRIED_IN_SENDING,
  documentDay,
  howSent,
  NO_SENDING,
  NOT_SENT_STATE,
  readSendForm,
  recordedBy,
  sendOperation,
  sendingState,
  sendReview,
  sentTexts,
  sentTo,
  standingSend,
  takeBack,
  type DocumentSendGateway,
  type ListSending,
  type SendingState,
} from './document-send.js';
import {
  VOID_AGAIN_FIELD,
  VOID_REASON_FIELD,
  voidAnswerWords,
  type ItemVoidsGateway,
  type VoidDue,
} from './void-asks.js';
import {
  BILL_AGAIN_LABEL,
  BillAgainArguments,
  isLetGo,
  VOID_REFUSALS,
  VoidArguments,
} from '../../../packages/canonical-model/src/open-item-void.js';
import { voidOf } from '../../../packages/runtime/src/bill-again-operations.js';
import {
  addressSource,
  emailNotices,
  readEmailForm,
  lastReminder,
  remindersHref,
  type ReminderRow,
  ADDRESS_NOT_SHOWN,
  type DocumentEmailGateway,
  type EmailDraft,
} from './document-email.js';
import {
  documentEmailOf,
  statementEmailOf,
  type DocumentEmailOperation,
} from '../../../packages/runtime/src/document-email-operations.js';
import { mayReadAddress } from '../../../packages/runtime/src/document-send-operations.js';
import { DOCUMENT_RESPONSE_MILLISECONDS } from '../../../packages/canonical-model/src/documents.js';
import {
  DOCUMENT_EMAIL_LABEL,
  DOCUMENT_EMAIL_REFUSALS,
  type DocumentEmailBinding,
  DocumentEmailArguments,
  DocumentPaperEmailArguments,
  emailGone,
  emailNamesIn,
  EMAIL_REASONS,
  EMAIL_SUBJECT_MAXIMUM,
  EMAIL_WORDS_MAXIMUM,
  type EmailName,
  fillEmailNames,
  isEmailAddress,
} from '../../../packages/canonical-model/src/document-email.js';
import type { CompanyCivilDays } from '../../../packages/runtime/src/civil-date.js';
import { hostedCaptureAmount } from '../../../packages/runtime/src/hosted-card.js';
import { hostedBindings, hostedReviewReason } from './hosted-card.js';
import type { HostedCardGateway } from '../../../packages/runtime/src/hosted-card.js';
import {
  cleanOldNumber,
  countsAsCredit,
  isHeldMoney,
  isOpenItemIssue,
  isOpenItemTargetIssue,
  OPEN_ITEM_APPLY_CAPABILITY,
  OPEN_ITEM_UNAPPLY_CAPABILITY,
  OPEN_ITEM_VOID_CAPABILITY,
  ofDirection,
  type OpenItemTypeBinding,
  type OpenItemOperationBinding,
} from '../../../packages/canonical-model/src/open-item.js';
import {
  openItemDetailQueryId,
  openItemUnits,
} from '../../../packages/canonical-model/src/open-item-detail.js';
import { calendarSlots } from './calendar.js';
import {
  PLAN_DATES_STEP,
  pickedWork,
  planDatesPage,
  type WorkPlanDatesGateway,
} from './work-plan.js';
import {
  RecordImportRefusal,
  type RecordImportGateway,
} from '../../../packages/runtime/src/record-import.js';
import {
  FileImportUnavailable,
  type FileImportTarget,
  type RecordFileImportGateway,
} from '../../../packages/runtime/src/record-file-import.js';
import {
  renderFileImportPage,
  type FileImportPage,
} from './file-import-page.js';
import { IMPORT_NEW_FIELD_TYPES } from '../../../packages/runtime/src/import-profile/plan.js';
import type { RecordTemplateBinding } from '@north-star/canonical-model';
import {
  RecordTemplateContentSchema,
  type RecordTemplateContent,
} from '../../../packages/canonical-model/src/record-template-content.js';
import { createHash, randomUUID } from 'node:crypto';
import {
  linkedStepEngineRefusal,
  linkedStepRefusalMessage,
  linkedStepRefusalReason,
  linkedStepRunLine,
  linkedStepSummary,
  stateLabelFromId,
  opensSentence,
} from './linked-step-review.js';
import { unsignedSentence } from './exchange-asks.js';
import { ruleSentences, type RaisedWords } from './company-rule-words.js';
import { runsStep } from '../../../packages/canonical-model/src/linked-step.js';
import {
  SemanticOperationPolicyDeniedError,
  type RaisedBefore,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type {
  RecordTemplateLibrary,
  RecordTemplateRevision,
  TemplateLibraryTarget,
} from '../../../packages/runtime/src/record-template-library.js';
import { recordInquirySection } from './record-inquiries.js';
import {
  MY_RESULT_TITLE,
  myResultHref,
  readMyResultAsk,
  type MyResultPageGateway,
} from './my-result.js';
import {
  askedBands,
  OPEN_ACCOUNTS_WORDS,
  groupedAmount,
  openAccountsHref,
  readOpenAccountsAsk,
  type OpenAccountsPageGateway,
} from './open-accounts.js';
import {
  readTaxReportAsk,
  TAX_REPORT_TITLE,
  taxReportCsv,
  taxReportHref,
  type TaxReportGateway,
} from './tax-report.js';
import {
  landingWords,
  readRecordMergeAsk,
  type LandingPart,
  type RecordMergePageGateway,
} from './record-merge.js';
import {
  linkChangeBody,
  linkChangeHref,
  linkChangesPanel,
  readLinkChangeAsk,
  type LinkChangePageGateway,
} from './link-change.js';
import { linkChangeTypeOf } from '../../../packages/canonical-model/src/change-history.js';
import { labelOrName } from '../../../packages/canonical-model/src/called-by-number.js';
import { readMapSlots } from './map-view.js';
import { reportRequest } from './grouped-report.js';
import { reportOpensEntity } from '../../../packages/runtime/src/report-authorization.js';
import {
  openedFigure,
  RECORDS_PER_PAGE,
  voidPapersNote,
  type OpenedRecord,
} from './report-records.js';
import { reportQueryId } from '../../../packages/canonical-model/src/declared-report.js';
import { DocumentPostingBinding } from '../../../packages/canonical-model/src/document-posting.js';
import type { RegisteredReport } from '../../../packages/canonical-model/src/declared-report.js';
import { availablePopups } from '../../../packages/runtime/src/popup-actions.js';
import {
  AddressProjectionSchema,
  SavedAddressSchema,
} from '@north-star/canonical-model';
import { dateTimeBindings, dateTimeFromForm } from './date-time-field.js';
import { withAddressEditor } from './address-context.js';
import type { AddressGateway } from '../../../packages/runtime/src/address-gateway.js';
import { addressFromForm } from './address-field.js';
import {
  boardContext,
  boardSlots,
  boardTask,
  changedBoardCard,
} from './board.js';
import {
  compositionRelationTargets,
  loadSurfaceComposition,
  readTaskJournalsFirst,
  submitCompositionAction,
  displayFieldValue,
  renderCompositionPrintDocument,
  renderMyTimeEntries,
  renderArrivingLots,
  renderDailyStockPage,
  renderStockNumberTrace,
  renderCompositionChildren,
  taskTransportError,
  DECIMAL_KINDS,
  canonicalDecimal,
  compositionValueResolver,
  allowedStates,
  pageRecord,
  displayFieldOf,
  resourceLabel,
  type CompositionData,
  type TaskInputReviewGateway,
  type TaskJournalGateway,
  reviewPairs,
  readShownRecord,
  stepDraftPages,
  stepFiguresHtml,
  stepUndoHtml,
  resolveFormFillTarget as resolveCompositionFillTarget,
} from './surface-composition.js';
import {
  recordApprovalDecider,
  recordApprovalFacts,
  recordApprovalFieldLabels,
  stepFieldLabels,
  recordApprovalForm,
  recordApprovalLabel,
  recordApprovalTarget,
  lineRecordOf,
  recordDisplayName,
  recordTypeLabel,
} from './surface-composition.js';
import { APPROVAL_STEP_READ_REQUIRED_SENTENCE } from '../../../packages/runtime/src/approval-linked-step.js';
import { recordApprovalSteps } from './approval-linked-step.js';
import {
  bookingRefusal,
  refusalCode,
} from '../../../packages/runtime/src/refusal-sentences.js';
import {
  workspaceGet,
  workspaceList,
  workspaceSearch,
  resolveWorkspaceEntry,
  type WorkspaceEntry,
  rememberCompany,
  rememberedCompany,
  workspacePrincipalKey,
} from './workspace-entry.js';
import { documentEditor } from './document-editor.js';
import {
  companyParameterFor,
  launcherMetrics,
  type FirstPageShown,
  launcherDigest,
  firstListRecord,
  launcherTiles,
  loadDeclaredListCounts,
  resolveLauncherScan,
  type LauncherRenderData,
} from './surface-launcher.js';
import {
  declaredListArguments,
  needsWithheldName,
  declaredLinkedFilters,
  declaredViewerFilters,
  declaredViewFilters,
  declaredListCsv,
  exportFileName,
  figureBandLabel,
  moneyText,
  orderedColumns,
  readDeclaredListState,
  viewNeedsProgress,
  viewNeedsSupply,
  withheldProgressQuery,
  withheldSupplyQuery,
  type DeclaredListState,
} from './list-declaration.js';
import {
  placeChangeOf,
  placePanel,
  placeRefusal,
  readPlaceForm,
} from './place-change.js';
import { NAME_NOT_SHOWN, withheldListNames } from './withheld-names.js';
import {
  PICK,
  pressKey,
  pressRefusal,
  isDue,
  readReadyPage,
  readyName,
  type ReadyPart,
  READY_TO_BILL,
  leftOver,
  REST,
  type Due,
  type PressOutcome,
  type ReadyPage,
  type ReadyRow,
} from './ready-to-bill.js';
import { uncertainFailure } from '../../../packages/runtime/src/uncertain-failure.js';
import {
  BILLS_KEY,
  BILLS_STEP,
  BILLS_WORDS,
  BLANK_ROWS as BLANK_BILLS,
  checkedBills,
  COLUMNS as BILLS_COLUMNS,
  foldedName,
  moneyWords as billMoney,
  MOST_BILLS as MOST_OPENING_BILLS,
  OPENING_BILLS,
  openingCents,
  tooLongForOnePress,
  typedBills,
  type OpeningBill,
  type OpeningBillsGateway,
  type OpeningBillsInto,
  type OpeningBillsRead,
  type SaidBillResult,
  type TypedBills,
} from './opening-bills.js';
import {
  askedFor,
  basisOf,
  BUY_KEY,
  BUY_STEP,
  buyingItem,
  buyingRow,
  isRecordId,
  goneWords,
  keptOrders,
  lineCount,
  MOST_PICKS,
  MOST_ROWS,
  noPriceWords,
  notProposed,
  ORDER_FROM_LIST,
  orderProblems,
  ordersToMake,
  pickedItems,
  priceToAsk,
  LINE_FIELD,
  ORDER_FIELD,
  orderTotal,
  PICK_ITEM,
  PICK_SUPPLIER,
  typedAmount,
  uncountedWords,
  type BuyingItem,
  type OrdersInto,
  typedOrders,
  type BuyingOrdersGateway,
  type BuyingRow,
  type Named,
  type ReviewedOrder,
} from './order-from-list.js';
import {
  itemName,
  keptWorks,
  madePage,
  MOST_ITEMS,
  PLAN_FOR_MADE,
  planBasis,
  plannedRow,
  latestWords,
  QUANTITY,
  startWork,
  unclearWords,
  WORK_FIELD,
  typedWorks,
  workProblems,
  worksToMake,
  type MadePage,
  type MadeRow,
  type PlanInto,
  type PlanWords,
  type ReviewedWork,
} from './made-plan-page.js';
import { madePlanDeclared } from '../../../packages/canonical-model/src/made-plan.js';
import { UNREAD_TOTALS } from '../../../packages/canonical-model/src/made-totals.js';
import {
  BUYING_ORDER_LIST,
  buyingOrdersDeclared,
  SHORT_ITEM_LIST,
  type BuyingPress,
  type CountedLine,
} from '../../../packages/canonical-model/src/buying-orders.js';
import {
  changedWords,
  madeByWords,
  MOST_TOGETHER,
  moneyWords,
  notYet,
  periodWords,
  PREPARE_MS,
  preparedWords,
  READY_TO_CHECK,
  TICK,
  totalsOf,
  totalWords,
  WAITS,
  whyNow,
  YES,
  type PreparedBillsGateway,
} from './ready-to-check.js';
import { reading } from '../../../packages/canonical-model/src/billing-refusals.js';
import {
  RUNNING_CHARGE_PAGE_LIMIT,
  type SurfaceList,
  runningBeside,
  withRunningClocks,
} from '../../../packages/canonical-model/src/index.js';
import {
  moveRefusalOf,
  validationRefusalForOperation,
} from './validation-refusal.js';
import { assertRequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import type {
  RecordApprovalGateway,
  RecordApprovalRequest,
} from '../../../packages/runtime/src/record-approvals.js';
import {
  APPROVAL_READ_CHANGE_SENTENCE,
  APPROVAL_READ_UNDECLARED_SENTENCE,
  APPROVAL_AMOUNT_HIDDEN_SENTENCE,
  APPROVAL_AMOUNT_MISSING_SENTENCE,
  APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE,
  APPROVAL_DECIDED_BEFORE_SENTENCE,
  openApproval,
  APPROVAL_READ_UNAVAILABLE_SENTENCE,
  APPROVAL_VALUE_HIDDEN_SENTENCE,
} from '../../../packages/runtime/src/record-approvals.js';
import { pinnedRecordReadQuery } from '../../../packages/runtime/src/record-read-state.js';
import { LineFillRefusal } from '../../../packages/canonical-model/src/line-fill.js';
import {
  issueAccountGuidance,
  ledgerRefusalSentence,
} from './ledger-refusals.js';
import {
  blockedBySentence,
  blockingLinks,
  dependentEntity,
  dependentsSentence,
  COSTS_NOT_SEEN,
  plainRefusalSentence,
  refusalSentence,
} from './plain-refusals.js';
import { refusalWords } from './refusal-words.js';
import { closedLists, linkedRecords, openCompanies } from './linked-records.js';
import type {
  HousekeepingShown,
  JournalReversalsGateway,
} from './journal-reversal.js';
import { pressNotes, pressNotesHtml } from './press-notes.js';
import { approvalDayWords } from '../../../packages/runtime/src/approval-linked-step.js';
import { actionKind } from '../../../packages/runtime/src/step-actions.js';
import { setFieldNames, stepActionLine } from './step-actions.js';
import {
  linkedMeanwhileWords,
  meanwhileWords,
  recordMovedOn,
  rolesWords,
  type ChangedSince,
  type PressToldGateway,
} from './press-told.js';
import {
  moveDeclaresLinkedStep,
  parsePinnedOperationCatalog,
  requiresIssueReview,
  CashAccountChoiceNeeded,
  CreditAgainChoiceNeeded,
  SpreadEndChoiceNeeded,
  type CashAccountChoice,
  type SpreadCost,
  ReceiptCostRefusal,
  type OperationReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type {
  RegisteredOperationDefinition,
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  totalsRead,
  MAXIMUM_RELATION_TARGETS,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
  COMPANY_LIST_QUERY,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  centsAmount,
  dueNote,
  type ChargesSoFar,
  type DatesPrice,
  type DatesPriceRequest,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  type SharedListCoverage,
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';

import {
  renderSharedNames,
  FORM_EMPTY_INTENT_PREFIX,
  entityLabel,
  recordWorkspaceOwners,
  fieldLabel,
  findRelatedSurface,
  renderRegisteredSurfaceComponent,
  groupedReportHtml,
  reportRecordsHtml,
  mergedNoticeHtml,
  myResultBody,
  openAccountsBody,
  taxReportBody,
  duePageBody,
  firstPageBody,
  latePageBody,
  taxSettingsBody,
  budgetPasteBody,
  type BudgetPasteState,
  recordMergeBody,
  openItemAccountsHtml,
  renderEmailForm,
  renderEmailPanel,
  renderEmailReview,
  renderReminders,
  statementAccountActionsHtml,
  renderDocumentSection,
  surfaceSupportsRuntimeIntent,
  surfaceHref,
  type SurfaceDataRenderState,
  type StaffInvoiceChoice,
  staffChargeOptions,
  type StaffChargeChoice,
  type StaffChargeTarget,
  type StaffBookingChoice,
  type StaffChainChoice,
  type StaffChainTarget,
  type StaffReceiptChoice,
  type StaffPayableChoice,
  type StaffReceiptTarget,
  type SurfaceFormReferenceChoices,
  type SurfaceOperationFeedback,
  type SurfaceRelationPicker,
  type SurfaceRelationPickerOption,
  type SurfaceRelationPickerState,
  formFieldLabels,
  renderStillToCome,
  creditFreedPanel,
  heldAbovePanel,
  letGoPanel,
  voidDueHtml,
  voidQuestionHtml,
  voidSaidPanel,
  type ListTotals,
  renderKindShort,
} from './component-registry.js';
import type { FormFillTargetResolver } from './form-fill.js';
import { DESIGN_TOKENS } from './design-tokens.js';
import {
  LEDGER_STYLES,
  RESOURCE_TIMELINE_STYLES,
  WORK_PLAN_STYLES,
} from './ledger-styles.js';
import { SURFACE_CLIENT_SCRIPT } from './surface-client.js';
import {
  DOCUMENT_PAGE_SIZE,
  documentDeadline,
  DocumentRequestError,
  type ContactRecordAccess,
  type EndedCustomerLink,
  type DocumentGateway,
  type RecordSignatures,
  type StatementEdition,
} from '../../../packages/runtime/src/document-gateway.js';
import { FONT_STYLESHEET_HREF, registerStaticAsset } from './surface-assets.js';
import {
  askedArguments,
  askedFields,
  askedName,
  MOVE_ASKED,
  wasAsked,
  type AskedField,
  type AskedSubmission,
} from './move-questions.js';
import type { TimelineSource } from '../../../packages/canonical-model/src/resource-timeline-schema.js';
import {
  offsetLabel,
  resolveTypedEntry,
} from '../../../packages/canonical-model/src/date-time-field.js';
import {
  SavedExactBooking as savedBooking,
  ExactOwnerUsage as exactOwnerUsage,
  ExactResourceOffers,
  type SavedBooking,
  ExactSetChangeInput,
  ExactSetHoldInput,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { escapeHtml, shortIdentity } from './html.js';
import type { StockTrackingSettings } from './stock-tracking-settings.js';
import { STOCK_NUMBER_TITLE, stockNumberHref } from './stock-number-page.js';
import {
  ARRIVAL_DAY,
  dailyStockPage,
  typedLotDays,
  leadsTo,
  LOT_EXPIRY_TITLE,
  lotExpiryHref,
  PICK_LIST_TITLE,
  pickChoiceFor,
  pickListHref,
  type DailyStockGateway,
  type DailyStockShown,
} from './daily-stock.js';
import type {
  GuideDocument,
  GuideStep,
  GuideTask,
  RoleGuideOutcome,
} from '../../../packages/customization/src/learn-guide.js';
import {
  AGREED_AMOUNT_UNKNOWN,
  agreedAmountWords,
  DRAFT_REMADE_WORDS,
  GAPS_WORDS,
  PRICED_BY_ORDER,
} from '../../../packages/customization/src/priced-by-words.js';
import {
  PRICED_KINDS,
  pricedForWords,
  type PricedKind,
  type PricedNames,
  type PriceSelector,
} from '../../../packages/customization/src/price-source-words.js';
import { OVER_BILLED_UNSEEN } from '../../../packages/customization/src/rate-price-words.js';
import { ROLE_GUIDE_HREF, type RoleGuidePage } from './role-guide.js';
import {
  guideTourEndHref,
  guideTourHref,
  opensRecord,
  type GuideTourState,
} from './guide-tour.js';
import {
  operationMessageRef,
  queryMessageCode,
} from './gateway-error-codes.js';
import type { OperationDiagnosticCode } from './message-catalog.js';
import {
  messageAttributes,
  diagnosticEyebrow,
  messageBody,
  saidForGeneral,
  surfaceMessage,
  type SurfaceMessageRef,
} from './message-render.js';
import {
  fieldPreviewPair,
  pickerEnumerationQuery,
  formFieldIds,
  readCompiledSurfaceManifest,
  shownInsteadOf,
  readCompiledSurfaceDataBinding,
  surfaceSourceEntityId,
  SurfaceProjectionError,
  type CompiledNavigationEntry,
  type CompiledNavigationTree,
  type CompiledSurfaceDataBinding,
  type CompiledSurfaceDefinition,
  type CompiledSurfaceInputField,
  type EntityRelationAuthority,
  type SurfaceOperationIntent,
} from './surface-contract.js';
import { NAVIGATION_ICONS, declaredIcon, svgIcon } from './navigation-icons.js';
import {
  WORKFLOW_APPROVALS_HREF,
  type ApprovalPlan,
  type WorkflowApprovalsData,
} from './workflow-approvals.js';
import type {
  StaffRefundChoice,
  StaffRefundResult,
} from './staff-refund-screen.js';
import type {
  StaffDesignChoice,
  StaffDesignResult,
} from './staff-design-screen.js';
import { ACCOUNT_LINK_READ_OUTPUT } from '../../../packages/canonical-model/src/constants.js';
import type {
  StarterInvitation,
  StarterRequest,
  StarterScreen,
} from './starter-screen.js';
import { sharedNamesPage } from './shared-names-page.js';
import { surfaceWithoutFields } from './withheld-fields.js';
import type { StaffRoleChoice, StaffRoleResult } from './staff-role-screen.js';
import {
  sameApproval,
  type StaffApprovalChoice,
  type StaffApprovalResult,
} from './staff-approval-screen.js';
import type {
  StaffNameKind,
  StaffNameList,
  StaffNameRow,
} from './staff-names-screen.js';

/** Session transport for the forms emitted by the existing ERP renderer. */
export function withStaffSession(
  page: SurfaceRuntimeResponse,
  staff: { csrf: string; identityOrigin: string },
): SurfaceRuntimeResponse {
  const token = escapeHtml(staff.csrf);
  const account =
    '<a href="' +
    escapeHtml(staff.identityOrigin) +
    '/account">Manage sign-in</a><form method="post" action="/auth/signout"><button>Sign out</button><button name="everywhere" value="true">Sign out everywhere</button></form>';
  if (page.statusCode === 401)
    return {
      ...page,
      html: page.html.replace(
        '</main>',
        '<a href="/auth/signin">Sign in with a passkey</a></main>',
      ),
    };
  // OWNER-JOURNEYS-5 (ruling 5): "Ready on Decisions" links to Decisions at
  // the configured identity origin, never at an address built from input.
  const decisions = escapeHtml(staff.identityOrigin + '/decisions');
  const html = page.html
    .replace(
      /<span data-staff-decisions>([^<]*)<\/span>/gu,
      (_, words: string) =>
        '<a data-staff-decisions href="' + decisions + '">' + words + '</a>',
    )
    .replace(
      '<div class="shell-account__menu">',
      '<div class="shell-account__menu">' + account,
    )
    .replace('</head>', '<meta name="erp-csrf" content="' + token + '"></head>')
    .replace(
      /<form\b[^>]*\bmethod="post"[^>]*>/giu,
      (form) =>
        form + '<input type="hidden" name="_csrf" value="' + token + '">',
    );
  return { ...page, html };
}

/** Fixture-only shell furniture, never installed by the production composition. */
/** TASKS-SURVIVE-1: Finish on a record page presents the Task cookie's token. */
export { withTaskCookieToken } from './surface-composition.js';
export {
  nameRecordApprovals,
  recordDisplayName,
} from './surface-composition.js';

export function withLocalDemoIdentity(
  response: SurfaceRuntimeResponse,
  actors:
    readonly { key: 'buyer' | 'manager'; label: string }[] | null | undefined,
  selected: 'buyer' | 'manager',
  worklistHref?: string,
): SurfaceRuntimeResponse {
  if (!actors) return response;
  const bar = `<aside class="demo-identity" aria-label="Local demo identity"><form method="post"><label>Acting as <select name="localDemoActAs" aria-label="Acting as">${actors.map((actor) => `<option value="${actor.key}"${actor.key === selected ? ' selected' : ''}>${escapeHtml(actor.label)}</option>`).join('')}</select></label><button type="submit">Switch person</button><span>Local demo</span></form></aside>`;
  // Inside the shell the switch sits in the avatar's menu, and the footer
  // names the person and their role (LOOK-1 round 3); a page without the
  // shell keeps it at the top of the body.
  const menu = '<div class="shell-account__menu">';
  const worklist = worklistHref
    ? `<a href="${escapeHtml(worklistHref)}">Approvals</a>`
    : '';
  const who = '<span class="side-foot__who"><strong>Signed in</strong></span>';
  const person = actors.find((actor) => actor.key === selected)?.label;
  if (!response.html.includes(menu))
    return {
      ...response,
      html: response.html.replace(/<body\b[^>]*>/u, (body) => `${body}${bar}`),
    };
  return {
    ...response,
    html: response.html
      .replace(menu, `${menu}${bar}${worklist}`)
      .replace(
        who,
        person
          ? `<span class="side-foot__who"><strong>${escapeHtml(person)}</strong><small>Local demo</small></span>`
          : who,
      ),
  };
}

export interface SurfaceRuntimeResponse {
  readonly mapPage?: true;
  readonly html: string;
  readonly statusCode: number;
  readonly location?: string;
  /** A generated file (a declared List's export) instead of a page. */
  readonly download?: {
    readonly body: string;
    readonly contentType: 'text/csv; charset=utf-8';
    readonly fileName: string;
  };
  /** TASKS-SURVIVE-1: HttpOnly same-site cookies to set (a Task's token). */
  readonly cookies?: readonly {
    readonly name: string;
    readonly value: string;
    readonly maxAge: number;
  }[];
}

type FieldDraftOutcome =
  | 'saved'
  | 'reused'
  | 'stale'
  | 'refused'
  | { readonly status: 'saved' | 'reused'; readonly reviewToken: string }
  // Review r2 R4: storage reviews are off for this change; say so instead.
  | { readonly status: 'saved' | 'reused'; readonly withheld: string }
  // FIELD-ID-CHOICE-1 (review F4): nothing was saved; the page says why.
  | { readonly status: 'notSent'; readonly message: string };
// Review r2 R4: a refused "Send for review" shows its sentence on the page.
type FieldReviewOutcome =
  | 'submitted'
  | 'stale'
  | 'refused'
  | { readonly status: 'notSent'; readonly message: string };
type DocumentLabels = {
  readonly stock?: true | 'withCost' | StaffStockPlan;
  readonly progressLabel?: string;
  readonly progressRateLabel?: string;
  readonly progressBaseUnit?: true;
  readonly openApproval?: true;
  readonly partReturns?: true;
  readonly recordCost?: true;
  readonly timeEntries?: true;
  readonly stockLimitLabel?: string;
  readonly enteredUnits?: true;
  readonly invoice?: StaffInvoiceChoice;
  readonly headerReference?: StaffLineReference;
  readonly reference?: StaffLineReference;
  readonly columns?: readonly StaffLineColumn[];
  readonly linesLabel: string;
  readonly valueLabel: string;
};
type FieldPreviewRequest = {
  fieldType?: StaffLineValueType;
  document?: DocumentLabels;
  charge?: StaffChargeChoice;
  booking?: StaffBookingChoice;
  chain?: StaffChainChoice;
  receipt?: StaffReceiptChoice;
  payable?: StaffPayableChoice;
  additions?: StaffRecordAdditions;
  refund?: StaffRefundChoice;
  role?: StaffRoleChoice;
  approval?: StaffApprovalChoice;
  design?: StaffDesignChoice;
  /** STARTER-INSTALL-1: a starter's step, named; the gateway does the rest. */
  starter?: StarterRequest;
  base: string;
  label: string;
  save?: string;
  review?: string;
  /**
   * AI-NEW-RECORD-1: the assistant filled these choices in, nobody has
   * previewed them. The page shows the form and offers no Save.
   */
  proposed?: { readonly request: string };
  /** SIGNIN-KEY-1: these choices began as the assistant's. */
  assisted?: true;
};

/** AI-NEW-RECORD-1: the choices the assistant may fill the form with. */
export type ProposedDocument = {
  readonly label: string;
  readonly fieldType: StaffLineValueType;
  readonly document: DocumentLabels;
};
type AssistantRequest = {
  readonly base: string;
  readonly request: string;
  /** Given the proposal; the caller then opens the form filled in with it. */
  readonly proposed: (choices: ProposedDocument) => void;
};
type AssistantAnswer =
  | (ProposedDocument & { readonly status: 'proposed' })
  | {
      readonly status:
        'unsupported' | 'invalid' | 'unavailable' | 'noLimit' | 'limitReached';
    };

/**
 * BUILDER-SUPPLIER-REOPEN-UI-1: the saved supplier settlement a plain Builder
 * open may show as editable prefill. Only the six string terms cross, only on
 * a 'ready' result, and only when exactly one offered supplier type matches.
 * It carries no token, draft ID or preview, and submits nothing.
 */
export function savedPayablePrefill(result: {
  readonly status: string;
  readonly payableChoices?: readonly StaffLineReference[];
  readonly savedPayable?: unknown;
}): (StaffPayableChoice & { readonly label: string }) | undefined {
  if (result.status !== 'ready') return undefined;
  const saved = result.savedPayable as Record<string, unknown> | undefined;
  if (!saved || typeof saved !== 'object') return undefined;
  const terms = [
    'target',
    'label',
    'prefix',
    'paymentLabel',
    'paymentPrefix',
    'applicationLabel',
  ] as const;
  if (!terms.every((key) => typeof saved[key] === 'string' && saved[key]))
    return undefined;
  if (
    (result.payableChoices ?? []).filter(
      (choice) => choice.target === saved.target,
    ).length !== 1
  )
    return undefined;
  return {
    ...Object.fromEntries(terms.map((key) => [key, saved[key] as string])),
    ...(saved.stockCosts === true && { stockCosts: true }),
  } as unknown as StaffPayableChoice & { readonly label: string };
}

/** The page a step was pressed on, as a link inside this site. */
function backHere(requestUrl: string) {
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  return url.pathname + url.search;
}

/**
 * RENTAL-FORMS-1: what the price form needs beside the ordinary query and
 * operation gateways. It publishes nothing: the plan's own Publish action
 * does, under its own permission and confirmation.
 */
export interface RatePriceGateway {
  plans(
    view: RuntimeViewContract.RequestRuntimeView,
    termsQueryId: string,
  ): readonly {
    readonly planId: string;
    readonly publishOperationId: string;
    readonly overrideOperationId: string;
    readonly assignmentOperationId: string;
    readonly termsFieldId: string;
    readonly slots: readonly {
      readonly id: string;
      readonly label: string;
      readonly optional?: true;
    }[];
    readonly pricedBy: { readonly gaps: boolean } | null;
    readonly reaches: string | null;
  }[];
  published(
    view: RuntimeViewContract.RequestRuntimeView,
    termsQueryId: string,
    planId: string,
    company: string,
    recordId?: string,
  ): Promise<readonly RatePriceRow[] | null>;
  propose(
    view: RuntimeViewContract.RequestRuntimeView,
    termsQueryId: string,
    planId: string,
    amounts: Readonly<Record<string, string>>,
    from: string,
    version: string,
    scope?: RatePriceScope,
    until?: string,
  ): { readonly text: string } | { readonly refusal: string };
  stored(
    view: RuntimeViewContract.RequestRuntimeView,
    termsQueryId: string,
    planId: string,
    text: unknown,
  ): RatePriceRow | null;
  /** PRICE-FORMS-2: the same for one customer, one list, or a list given. */
  storedScoped(
    view: RuntimeViewContract.RequestRuntimeView,
    termsQueryId: string,
    planId: string,
    kind: 'own' | 'list' | 'assign' | PricedKind,
    text: unknown,
  ): {
    readonly selector?: PriceSelector;
    readonly percentOff?: string;
    readonly takenBack?: true;
    readonly customerId: string | null;
    readonly list: string | null;
    readonly from: string;
    readonly until: string | null;
    readonly prices: readonly string[];
    readonly notes?: readonly string[];
  } | null;
  /** The prices that can apply to this record's own customer, and why. */
  forCustomer(
    view: RuntimeViewContract.RequestRuntimeView,
    gateway: SemanticQueryGateway,
    termsQueryId: string,
    planId: string,
    recordId: string,
    company: string,
  ): Promise<CustomerRatePrices | null>;
}
type RatePriceScope =
  | { readonly kind: 'base' }
  | { readonly kind: 'own'; readonly customerId: string }
  | {
      readonly kind: 'list';
      readonly list: string;
      readonly groupId?: string;
    }
  | {
      readonly kind: 'assign';
      readonly customerId: string;
      readonly list: string;
      readonly priority: number;
    }
  | {
      readonly kind: 'for';
      readonly selector: PriceSelector;
      readonly off?: {
        readonly percent: string;
        readonly before: Readonly<Record<string, string>>;
      };
      readonly thing?: { readonly itemId?: string; readonly groupId?: string };
      readonly end?: Pick<AgreedPrice, 'from' | 'until'>;
      readonly from?: string;
    };
/** A price agreed on the record, for its days that are not billed yet. */
interface AgreedPrice {
  readonly version: string;
  readonly from: string;
  readonly until: string | null;
  readonly words: string;
  readonly values: Readonly<Record<string, string>>;
}
interface CustomerRatePrices {
  readonly priced?: {
    readonly selectors: Readonly<Partial<Record<PricedKind, PriceSelector>>>;
    readonly names: PricedNames;
    readonly billed: { readonly through: string; readonly from: string } | null;
    readonly before: Readonly<Record<string, string>> | null;
    readonly agreed: readonly AgreedPrice[];
    readonly charges: string;
  };
  readonly customerId: string;
  readonly customerName: string | null;
  readonly rows: readonly {
    readonly whom: string;
    readonly from: string;
    readonly until: string | null;
    readonly prices: string;
  }[];
  readonly lists: readonly string[];
  readonly nextPriority: number;
  readonly now: string;
  readonly others?: string;
  published(proposalText: string): boolean;
  after(proposalText: string): {
    readonly words: string;
    readonly lastDay: string | null;
  };
}
/** RUNNING-CHARGE-2: what records have been charged so far, read only. */
export interface ChargeSoFarGateway {
  /** HIRE-CORRECT-1: the price of a record for the dates it could have. */
  readonly forDates?: (
    view: RuntimeViewContract.RequestRuntimeView,
    input: DatesPriceRequest,
  ) => Promise<DatesPrice>;
  quoteFor(
    view: RuntimeViewContract.RequestRuntimeView,
    entityId: string,
  ): string | null;
  read(
    view: RuntimeViewContract.RequestRuntimeView,
    input: {
      readonly quoteQueryId: string;
      readonly records: readonly {
        readonly recordId: string;
        readonly revision: number;
      }[];
      readonly company: string | null;
      readonly due?: boolean;
      /** PRICE-KIND-1: what the time until now comes to under a rule, as if a
       * price agreed on the one record were published. */
      readonly comesTo?: { readonly planId: string; readonly price?: object };
    },
  ): Promise<ChargesSoFar>;
  /** SEVERAL-UNITS-1: what a line that is removed takes off a draft invoice. */
  readonly removalWords?: (
    view: RuntimeViewContract.RequestRuntimeView,
    line: {
      readonly entityId: string;
      readonly recordId: string;
      readonly company: string;
    },
  ) => Promise<string | null>;
  /** BILL-AT-CAP-1: the Generate that bills these records, and one record's
   * press of it from a list of several. */
  generateFor(
    view: RuntimeViewContract.RequestRuntimeView,
    quoteQueryId: string,
  ): string | null;
  pressedOnList<T>(
    press: { readonly again: boolean; readonly amount: string },
    generate: () => Promise<T>,
  ): Promise<{ readonly done: T } | { readonly refused: string }>;
}
interface RatePriceRow {
  readonly from: string;
  readonly prices: readonly string[];
  readonly notes?: readonly string[];
}

/** LOT-SERIAL-2: the owner's lot and serial switch, and the item page's note. */
export interface StockTrackingScreens {
  readonly settings: (
    view: RuntimeViewContract.RequestRuntimeView,
    turnOn?: { readonly company: string; readonly confirmation: string },
  ) => Promise<StockTrackingSettings>;
  readonly itemNote: (
    view: RuntimeViewContract.RequestRuntimeView,
    record: SemanticRecordDto,
  ) => Promise<string | null>;
}
export interface SurfaceRuntimeGateways {
  /** SIGNIN-CARE-1: a journal's reversal still to post, and who waits for it. */
  readonly journalReversals?: JournalReversalsGateway;
  /** LINE-OWED-1: what a record's stock lines took and are still owed. */
  readonly lineStockPosition?: LineStockPositionGateway;
  /** RETURN-PART-2: what one confirmed slip took and is still out. */
  readonly slipStockPosition?: SlipStockPositionGateway;
  /** COUNT-BOOKS-1: what a posted count or stock document booked. */
  readonly stockDifferences?: StockDifferencesGateway;
  /** RETURN-CREDIT-1: whether billed goods that came back can be credited. */
  readonly returnCredit?: ReturnCreditGateway;
  /** REPAIR-EDGES-1: what was invoiced from a record, beside its costs. */
  readonly recordInvoiced?: RecordInvoicedGateway;
  /** SMALL-GAPS-271: what is ordered for a record and not billed yet. */
  readonly recordOrdered?: RecordOrderedGateway;
  /** REPAIR-EDGES-1: the records a bill or invoice was raised from. */
  readonly raisedFrom?: RaisedFromGateway;
  /** BILL-LINES-STAGE-1: what a button that bills lines has not drafted. */
  readonly unbilledLines?: UnbilledLinesGateway;
  /** PART-FOR-JOB-1: ordered for a record, and what an order's lines are for. */
  readonly orderedFor?: OrderedForGateway;
  /** BUY-FROM-LIST-1: draft orders made from the Buying worklist. */
  readonly buyingOrders?: BuyingOrdersGateway;
  /** SHOP-PLAN-2: the dates of a work plan written onto its work. */
  readonly workPlanDates?: WorkPlanDatesGateway;
  /** MOVE-IN-1: open bills brought in at the start day. */
  readonly openingBills?: OpeningBillsGateway;
  /** BOOKS-MONTH-1: journals that stand ready again each month. */
  readonly repeatingJournals?: RepeatingJournalsGateway;
  /** BOOKS-MONTH-1: several supplier bills paid with one yes. */
  readonly paymentRun?: PaymentRunGateway;
  /** BOOKS-MONTH-1: the cash flow statement of one company. */
  readonly cashFlow?: CashFlowGateway;
  /** HAS-NOW-1: who has a record now, and what it still has. */
  readonly whoHas?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ) => Promise<HasNowPanel | null>;
  /** KIND-COUNT-1: bookings by kind that can no longer be served. */
  readonly kindShort?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
    of: { readonly entityId: string; readonly recordId?: string },
  ) => Promise<KindShortPanel | null>;
  /** RENT-STOPS-1: where what is booked is now, by record; null for a type
   * without places. */
  readonly bookingPlaces?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
    entityId: string,
    ids: readonly string[],
  ) => Promise<ReadonlyMap<string, string> | null>;
  /** COST-MANY-1: figures of the cost-collecting records that link here. */
  readonly linkedFigures?: LinkedFiguresGateway;
  /** BOOKED-STOCK-1: what bookings hold of one item, or of every item. */
  readonly bookedStock?: BookedStockGateway;
  /** LOT-SERIAL-2: how items are followed, and the numbers free at a place. */
  readonly stockNumbers?: StockNumbersGateway;
  /** LOT-SERIAL-2: the owner's switch, and what the item page says of it. */
  readonly stockTracking?: StockTrackingScreens;
  /** SHOP-STOCK-1: the pick list and the expiry dates of lots. */
  readonly dailyStock?: DailyStockGateway;
  /** SALES-TAX-T2: the Sales tax page; absent in the real sign-in. */
  readonly taxSettings?: TaxSettingsScreens;
  /** SALES-TAX-T4A: why each line of a bill has its tax code; as above. */
  readonly taxReasons?: (
    view: RuntimeViewContract.RequestRuntimeView,
    record: { readonly entityId: string; readonly recordId: string },
    readId: string,
  ) => Promise<TaxReasons | null>;
  /** SALES-TAX-T8: the tax report; absent in the real sign-in. */
  readonly taxReport?: TaxReportGateway;
  /** SALES-TAX-T5: proofs that bear on a draft to a customer; as above. */
  readonly draftProofs?: (
    view: RuntimeViewContract.RequestRuntimeView,
    record: { readonly entityId: string; readonly recordId: string },
    readId: string,
  ) => Promise<readonly DraftProof[]>;
  /** SUPPLIER-CREDIT-1: "Returned, credit expected" for this record. */
  readonly creditsWaiting?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
    record: SemanticRecordDto,
  ) => Promise<CreditsWaiting | null>;
  readonly chargeSources?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
    header: SemanticRecordDto,
    line: SemanticRecordDto,
    visibleLines: readonly SemanticRecordDto[],
  ) => Promise<ChargeSourceValues | null>;
  /**
   * STAFF-APPROVAL-MERGE-1 (review M2): the author withdraws one of their
   * own undecided review requests (the database decides whose it is).
   */
  readonly withdrawReview?: (
    view: RuntimeViewContract.RequestRuntimeView,
    patchId: string,
  ) => Promise<boolean>;
  // BUILDER-REFUND-SCREEN-1: the customer credit refund draft provider.
  readonly refundDraft?: (
    view: RuntimeViewContract.RequestRuntimeView,
    target: {
      recordSurfaceId: string;
      builderSurfaceId: string;
      queryId: string;
      entityId: string;
    },
    refund?: StaffRefundChoice,
  ) => Promise<StaffRefundResult | null>;
  /** OWNER-ACTIVATION-3: the owner's go-live setting (staff hosts only). */
  readonly activationSettings?: (
    view: RuntimeViewContract.RequestRuntimeView,
    change?: 'automatic' | 'hold',
  ) => Promise<{
    readonly upgrades: 'automatic' | 'hold';
    readonly version: number;
    readonly owner: boolean;
    readonly housekeeping?: HousekeepingShown;
  } | null>;
  // ROLE-PUBLISH-SIGNED-1: the staff role composer provider.
  readonly roleDraft?: (
    view: RuntimeViewContract.RequestRuntimeView,
    target: {
      recordSurfaceId: string;
      builderSurfaceId: string;
      queryId: string;
      entityId: string;
    },
    role?: StaffRoleChoice,
  ) => Promise<StaffRoleResult | null>;
  // APPROVAL-FORM-1: the provider of the approval of a move.
  readonly approvalDraft?: (
    view: RuntimeViewContract.RequestRuntimeView,
    target: {
      recordSurfaceId: string;
      builderSurfaceId: string;
      queryId: string;
      entityId: string;
    },
    approval?: StaffApprovalChoice,
  ) => Promise<StaffApprovalResult | null>;
  // RENTAL-FORMS-1: the booked record and price rule draft provider.
  readonly designDraft?: (
    view: RuntimeViewContract.RequestRuntimeView,
    target: {
      recordSurfaceId: string;
      builderSurfaceId: string;
      queryId: string;
      entityId: string;
    },
    design?: StaffDesignChoice,
  ) => Promise<StaffDesignResult | null>;
  /**
   * STARTER-INSTALL-1: the starter app this person may install and how far
   * it is; null for anybody who may not customize, or once it is all live.
   */
  readonly starterInvite?: (
    view: RuntimeViewContract.RequestRuntimeView,
    namespace: string,
  ) => Promise<{
    readonly label: string;
    readonly on: string;
    readonly live: number;
    readonly total: number;
  } | null>;
  /** SIGNIN-PAGE-1: `/?customize` is served, so Customize links to it. */
  readonly customizePage?: true;
  readonly fieldPreview?: (
    view: RuntimeViewContract.RequestRuntimeView,
    target?: {
      recordSurfaceId: string;
      builderSurfaceId: string;
      queryId: string;
      entityId: string;
      label?: string;
      starter?: StarterRequest;
      previewBase?: string;
      fieldType?: StaffLineValueType;
      document?: DocumentLabels;
      charge?: StaffChargeChoice;
      booking?: StaffBookingChoice;
      chain?: StaffChainChoice;
      receipt?: StaffReceiptChoice;
      payable?: StaffPayableChoice;
      additions?: StaffRecordAdditions;
    },
  ) => Promise<
    | null
    | { status: 'eligible' }
    | {
        status: 'ready' | 'invalid';
        entityLabel: string;
        /** AI-NEW-RECORD-1: only on 'ready', only where a model is set up. */
        propose?: (request: string) => Promise<AssistantAnswer>;
        referenceChoices?: readonly StaffLineReference[];
        chargeChoices?: readonly StaffChargeTarget[];
        bookingOffered?: true;
        chainChoices?: readonly StaffChainTarget[];
        receiptChoices?: readonly StaffReceiptTarget[];
        payableChoices?: readonly StaffLineReference[];
        additionOffers?: readonly RecordAdditionOffers[];
        starter?: StarterScreen;
        /** STARTER-INSTALL-1: why this step cannot be previewed now. */
        starterRefusal?: string;
        /** OWNER-ACTIVATION-2: approved changes the worker gave up on. */
        activationGiveUps?: readonly {
          readonly reason: string;
          readonly failures: number;
          /** HARDEN-1 (review L1): which change, and its attempt id. */
          readonly attempt?: string;
          readonly change?: string | null;
          /** BATCH-250C (S5, D2): closed by the worker, not refused. */
          readonly closed?: true;
          /** OWNER-ACTIVATION-3: still being retried, not given up. */
          readonly waiting?: { readonly swapped: boolean };
          /** OWNER-SEAT-3: a platform upgrade the worker could not stage. */
          readonly staging?: true;
          /**
           * STAFF-APPROVAL-MERGE-1: one of the author's own review requests
           * (the reason is its status sentence).
           */
          readonly request?: {
            readonly label: string;
            readonly status: string;
            /** Review M2: an open request carries a Withdraw button. */
            readonly patchId?: string;
          };
          /**
           * SOLE-OWNER-APPROVAL-1 (ruling 5): a change approved by its own
           * author as the sole owner (the reason says when).
           */
          readonly ownApproval?: { readonly label: string };
          /** GO-LIVE-WAIT-1: the author's requests could not be read. */
          readonly requestsUnread?: true;
        }[];
        /** BUILDER-SUPPLIER-REOPEN-UI-1: plain 'ready' only; prefill only. */
        savedPayable?: StaffPayableChoice & { readonly label: string };
        /** BUILDER-EXISTING-1: plain 'ready' only; prefill only. */
        savedAdditions?: StaffRecordAdditions;
      }
    | {
        status: 'preview';
        headerReferenceAvailable?: true;
        progressAvailable?: true;
        progressRateAvailable?: true;
        progressBaseUnitAvailable?: true;
        enteredUnitsAvailable?: true;
        stockLimitAvailable?: true;
        openApprovalAvailable?: true;
        partReturnsAvailable?: true;
        recordCostAvailable?: true;
        timeEntriesAvailable?: true;
        invoiceAvailable?: true;
        chargeAvailable?: true;
        bookingAvailable?: true;
        chainAvailable?: true;
        receiptAvailable?: true;
        payableAvailable?: true;
        stockAvailable?: true;
        stockCostAvailable?: true;
        costSourceMissing?: true;
        plans?: readonly StaffStockPlan[];
        entityLabel: string;
        referenceChoices?: readonly StaffLineReference[];
        chargeChoices?: readonly StaffChargeTarget[];
        bookingOffered?: true;
        chainChoices?: readonly StaffChainTarget[];
        receiptChoices?: readonly StaffReceiptTarget[];
        payableChoices?: readonly StaffLineReference[];
        additionOffers?: readonly RecordAdditionOffers[];
        starter?: StarterScreen;
        activationGiveUps?: readonly {
          readonly reason: string;
          readonly failures: number;
          /** HARDEN-1 (review L1): which change, and its attempt id. */
          readonly attempt?: string;
          readonly change?: string | null;
          /** BATCH-250C (S5, D2): closed by the worker, not refused. */
          readonly closed?: true;
          /** OWNER-ACTIVATION-3: still being retried, not given up. */
          readonly waiting?: { readonly swapped: boolean };
          /** OWNER-SEAT-3: a platform upgrade the worker could not stage. */
          readonly staging?: true;
          /**
           * STAFF-APPROVAL-MERGE-1: one of the author's own review requests
           * (the reason is its status sentence).
           */
          readonly request?: {
            readonly label: string;
            readonly status: string;
            /** Review M2: an open request carries a Withdraw button. */
            readonly patchId?: string;
          };
          /**
           * SOLE-OWNER-APPROVAL-1 (ruling 5): a change approved by its own
           * author as the sole owner (the reason says when).
           */
          readonly ownApproval?: { readonly label: string };
          /** GO-LIVE-WAIT-1: the author's requests could not be read. */
          readonly requestsUnread?: true;
        }[];
        fieldType?: StaffLineValueType;
        document?: DocumentLabels;
        charge?: StaffChargeChoice;
        booking?: StaffBookingChoice;
        chain?: StaffChainChoice;
        receipt?: StaffReceiptChoice;
        payable?: StaffPayableChoice;
        additionsAvailable?: true;
        additions?: StaffRecordAdditions;
        label: string;
        draft?: {
          token: string;
          save: (token: string) => Promise<FieldDraftOutcome>;
          submit?: (token: string) => Promise<FieldReviewOutcome>;
        };
      }
  >;
  readonly recordApprovals?: RecordApprovalGateway;
  /** STOCK-ACCOUNT-SETUP-1: a Task's optional input review step. */
  readonly taskInputReview?: TaskInputReviewGateway;
  /** RENTAL-FORMS-1: the price form of a record a rate plan bills. */
  readonly ratePrices?: RatePriceGateway;
  /** RUNNING-CHARGE-2: the charge so far of the records a page shows. */
  readonly chargesSoFar?: ChargeSoFarGateway;
  /** REPEAT-BILL-1: the drafts the daily run prepared. */
  readonly preparedBills?: PreparedBillsGateway;
  /** MARK-SENT-1: what was recorded about sending an issued document. */
  readonly documentSends?: DocumentSendGateway;
  /** MONEY-ASKS-1: what a void said, and what it makes due again. */
  readonly itemVoids?: ItemVoidsGateway;
  /** SEND-MAIL-1: the emails of a document, and what hands them over. */
  readonly documentEmails?: DocumentEmailGateway;
  /** TASKS-SURVIVE-1: confirmed Tasks' journals, finished after a restart. */
  readonly taskJournal?: TaskJournalGateway;
  /** TIME-CLOCK: the viewer's own clock (indicator and own clock-out). */
  readonly timeClock?: TimeClockPageGateway;
  /** AGEING-STATEMENTS-1: who owes what at a day, and one account. */
  readonly openAccounts?: OpenAccountsPageGateway;
  /** SERVICE-DUE-1: what is due again, worked out when read. */
  readonly dueAgain?: DuePageGateway;
  /** FIRST-PAGE-1: what is late, and which roles this person holds. */
  readonly stepLate?: LatePageGateway;
  /** OUTSIDE-1: which records a view of “Show outside” shows. */
  readonly outsideRecords?: OutsideRecordsPageGateway;
  readonly heldRoles?: HeldRolesPageGateway;
  /** ONE-SHOP-ROLE-1: the result of the one shop that names this person. */
  readonly ownResult?: MyResultPageGateway;
  /** HISTORY-1: who changed what on a record; null where nobody asked for it. */
  readonly recordChanges?: RecordChangesGateway;
  /** LOST-UNIT-2: who was faster, and which roles may. */
  readonly pressTold?: PressToldGateway;
  /** MERGE-RECORDS-1: one duplicate record becomes another. */
  readonly recordMerges?: RecordMergePageGateway;
  /** BUTTON-ACTS-1: every engine action behind a company's own button. */
  readonly stepButtons?: StepButtonGateway;
  readonly linkChanges?: LinkChangePageGateway;
  /** WORK-LOG: the signed-in person's display name (the viewer value). */
  readonly viewer?: ViewerPageGateway;
  readonly hostedCards?: HostedCardGateway;
  readonly recordImports?: RecordImportGateway;
  /** IMPORT-FILE-1: a list takes a file of records, where its design says so. */
  readonly fileImport?: RecordFileImportGateway;
  readonly viewportNavigation?: boolean;
  readonly applicationExtension?: SurfaceRuntimeApplicationExtension;
  readonly draftRecordTemplate?: (
    binding: RecordTemplateBinding,
    request: string,
  ) => Promise<RecordTemplateContent>;
  readonly recordTemplates?: RecordTemplateLibrary;
  readonly addresses?: AddressGateway;
  readonly documents?: DocumentGateway;
  readonly contactStaffOrigin?: string;
  /** STAFF-PICKERS-1: the "Linked to" fact of records this view has read. */
  readonly accountLinkStates?: (
    view: RuntimeViewContract.RequestRuntimeView,
    entityId: string,
    recordIds: readonly string[],
  ) => Promise<readonly (string | null)[]>;
  /** X14: the pinned receipt root key ids (deployment configuration). */
  readonly receiptRootKids?: readonly string[];
  /**
   * The request clock, read once per request: a List's "before today" views,
   * their counts and its overdue dates all use the same instant, as do a
   * draft editor's declared defaults (a date days from today, or now).
   * Injectable so a test fixes the day; the wall clock when absent.
   */
  readonly clock?: () => Date;
  readonly companyCivilDays?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
    instant: Date,
    offsets: readonly number[],
  ) => Promise<CompanyCivilDays>;
  readonly operationMediation: SemanticOperationMediationAuthority;
  readonly operationGateway: SemanticOperationGateway;
  readonly queryGateway: SemanticQueryGateway;
}

type ReadySurfaceData = Extract<SurfaceDataRenderState, { status: 'READY' }>;

export interface SurfaceRuntimeApplicationExtension {
  augmentRecordData(context: {
    readonly binding: CompiledSurfaceDataBinding;
    readonly data: ReadySurfaceData;
    readonly legalEntitySelection: readonly string[];
    readonly queryGateway: SemanticQueryGateway;
    readonly surface: CompiledSurfaceDefinition;
    readonly surfaces: readonly CompiledSurfaceDefinition[];
    readonly view: RuntimeViewContract.RequestRuntimeView;
  }): Promise<ReadySurfaceData>;
  refreshAfterOperation(context: {
    readonly binding: CompiledSurfaceDataBinding;
    readonly intent: SurfaceOperationIntent;
    readonly surface: CompiledSurfaceDefinition;
    readonly surfaces: readonly CompiledSurfaceDefinition[];
  }): boolean;
}

export type SurfaceRuntimeSubmission = Readonly<Record<string, string>>;

interface SelectedSurface {
  readonly navigation: CompiledNavigationTree | null;
  readonly selected: CompiledSurfaceDefinition;
  readonly surfaces: readonly CompiledSurfaceDefinition[];
}

interface WorkspaceContextOption {
  readonly label: string;
  readonly recordId: string;
}

interface WorkspaceContextBar {
  readonly options: readonly WorkspaceContextOption[];
  readonly parameterId: string;
  readonly preservedParameters: readonly (readonly [string, string])[];
  readonly selectedRecordId: string | null;
  readonly targetSurfaceId: string;
}

/**
 * The sole browser renderer. Its only application-definition input is one
 * issued RequestRuntimeView; it has no loader, pointer, release, or cache port.
 */
export function renderSurfaceRuntime(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
): SurfaceRuntimeResponse {
  assertRequestRuntimeView(view);
  const selection = selectSurface(view, requestUrl);
  if ('statusCode' in selection) return selection;
  return renderSelectedSurface(
    view,
    selection,
    { status: 'UNBOUND' },
    null,
    [],
    200,
    [],
    null,
  );
}

/** Whether the release says anything of this type is, or is about what is, due. */
const dueOnType = (
  view: RuntimeViewContract.RequestRuntimeView,
  entityId: string,
) =>
  dueAgainOf(view.projections.surface.payload).rules.some(
    (rule) => rule.entityId === entityId || rule.about?.entityId === entityId,
  );

/**
 * What stands on a record's page beside its own values: what is due, and
 * beside its margin what was invoiced from it, and the
 * figures of the records linked to it. Only where the margin panel is this
 * person's to see; nothing is asked where it is not.
 */
/** REPORT-OPENS-1: the papers a report is of, or whose lines it is of, as the
 * live issue of such a paper names them. */
function paperOf(
  view: RuntimeViewContract.RequestRuntimeView,
  report: RegisteredReport,
) {
  const { entityId } = report.revision.body.source;
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const issue = 'openItem' in operation ? operation.openItem : undefined;
    if (
      isOpenItemIssue(issue) &&
      [issue.item.entityId, issue.item.lines?.entityId].includes(entityId)
    )
      return issue.item;
  }
  return undefined;
}

/** REPORT-OPENS-1: the records behind a figure by name, each read as its own
 * page reads it, so a name nobody may see is not shown here either. */
async function openedRecords(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  report: RegisteredReport,
  company: string,
  records: readonly { readonly recordId: string }[],
): Promise<OpenedRecord[]> {
  const entityId = reportOpensEntity(report);
  const active = surfaces.filter(
    (s) =>
      s.lifecycle === 'active' && surfaceSourceEntityId(view, s) === entityId,
  );
  const page = active.find((s) => s.surfaceRole === 'record');
  const title = active
    .flatMap((s) => s.list?.columns ?? [])
    .find((c) => c.role === 'title' && !c.reference)?.field;
  const number = paperOf(view, report)?.numberFieldId;
  const queryId = `${entityId.replace(':entity.', ':query.')}_get`;
  const scope = registeredSemanticQueryFromPinnedView(
    view,
    queryId,
  )?.legalEntityScope;
  const ids = [...new Set(records.map(({ recordId }) => recordId))];
  const named = new Map<string, OpenedRecord>();
  // A few at a time: a page never takes every connection of the pool.
  for (let at = 0; at < ids.length; at += 5)
    await Promise.all(
      ids.slice(at, at + 5).map(async (recordId) => {
        const row = await gateways.queryGateway
          .invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
              recordId,
              includeArchived: false,
              ...(scope && { [scope.operand.parameterId]: company }),
            },
          })
          .then(
            (read) => (read.outcome === 'exact' ? read.records[0] : undefined),
            () => undefined,
          );
        const text = (id: string | undefined) => {
          const value = id === undefined ? undefined : row?.values[id];
          return typeof value === 'string' && value.trim() ? value : undefined;
        };
        named.set(recordId, {
          href:
            row && page
              ? surfaceHref(page, recordId, false, {
                  view,
                  legalEntitySelection: [company],
                })
              : null,
          title: !row
            ? null
            : (text(title) ?? text(number) ?? 'Without a name'),
        });
      }),
    );
  return records.map(
    ({ recordId }) => named.get(recordId) ?? { href: null, title: null },
  );
}

async function besideMargin(
  gateways: SurfaceRuntimeGateways,
  view: RuntimeViewContract.RequestRuntimeView,
  company: string,
  page: SemanticRecordDto,
) {
  // SERVICE-DUE-1: what is due on, or about, this record. A part this person
  // may not be told, or that cannot be read, never stops the page.
  const due =
    !page.archived && gateways.dueAgain && dueOnType(view, page.entityId)
      ? await gateways.dueAgain.read(view as never, {
          company,
          record: { entityId: page.entityId, id: page.recordId },
        })
      : undefined;
  const beside = due && due.kind !== 'undeclared' ? { due } : {};
  if (!page.costObjectProfitAndLoss) return beside;
  const invoiced = await gateways
    .recordInvoiced?.(view, company, page)
    .catch(() => ({ status: 'withheld' }) as const);
  const ordered = await gateways
    .recordOrdered?.(view, company, page)
    .catch(() => ({ status: 'withheld' }) as const);
  const linkedFigures = await gateways.linkedFigures?.(view, company, page);
  return {
    ...beside,
    ...(invoiced && { invoiced }),
    ...(ordered && { ordered }),
    ...(linkedFigures?.types.length && { linkedFigures }),
  };
}

/** PART-FOR-JOB-1: offered only to somebody who may make such an order and its
 * lines here; saving it is decided again by those very rights. */
async function mayMakeOrder(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  orderEntityId: string,
  company: string,
): Promise<boolean> {
  const create = (entityId: string) =>
    entityId.replace(':entity.', ':operation.') + '_create';
  return gateways.operationGateway
    .previewEligibility(
      view,
      [create(orderEntityId), create(orderEntityId + '_lines')],
      company,
    )
    .then(
      (answer) => answer === 'eligible',
      () => false,
    );
}

/** What the page offers beside the figures: an order only to somebody who may
 * make one, "Let go" only to somebody who may release a reservation. */
async function supplyForPerson(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  supply: RecordSupply,
  company: string,
): Promise<RecordSupply> {
  const offered =
    supply.offered &&
    (await mayMakeOrder(view, gateways, supply.orderEntityId, company));
  if (supply.status === 'withheld') return { ...supply, offered };
  const lets =
    supply.lines.some((line) => line.letGo.length) &&
    (await gateways.operationGateway
      .previewTaskEligibility(
        view,
        [
          `${supply.orderEntityId.split(':')[0]!}:operation.reservation_release`,
        ],
        company,
      )
      .then(
        (answer) => answer === 'eligible',
        () => false,
      ));
  if (lets) return { ...supply, offered };
  return supply.status === 'ready'
    ? {
        ...supply,
        offered,
        lines: supply.lines.map((line) => ({ ...line, letGo: [] })),
      }
    : {
        ...supply,
        offered,
        lines: supply.lines.map((line) => ({ ...line, letGo: [] })),
      };
}

async function documentEditorPage(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  scope: string | null,
  gateways: SurfaceRuntimeGateways,
  submission: SurfaceRuntimeSubmission | null = null,
): ReturnType<typeof documentEditor> {
  const page = await documentEditor(
    view,
    surface,
    surfaces,
    url,
    scope,
    gateways,
    submission,
  );
  if (
    !page?.slots ||
    !surface.slots.some((slot) => slot.slot === 'childTables')
  )
    return page;
  const editor = surface.documentEditor!;
  const recordSurface = surfaces.find(
    (s) => s.surfaceId === editor.recordSurfaceId,
  );
  const composition = recordSurface?.composition;
  if (!recordSurface || !composition) return page;
  // Bind the read-only lists to the record page's declared relations. Only
  // the editor's primary grid participates in its buffered save.
  const children = composition.children
    .filter(
      (child) =>
        child.parent?.ownership === 'parentScopedChild' &&
        child.parent.value.source === 'record' &&
        child.parent.value.field === 'recordId' &&
        child.parent.relationId !== editor.parentRelationId,
    )
    .map((child) => ({
      ...child,
      presentation: {
        compact: 'scrollTable' as const,
        selection: 'none' as const,
      },
    }));
  if (!children.length) return page;
  let childTables: string;
  if (page.record) {
    const related = {
      ...recordSurface,
      composition: { ...composition, fields: [], actions: [], children },
    };
    const data = await loadSurfaceComposition(
      view,
      related,
      page.record,
      url.href,
      scope,
      gateways,
    );
    childTables = renderCompositionChildren(data, related, view);
  } else {
    childTables = children
      .map(
        (child) =>
          `<section class="panel"><h2>${escapeHtml(child.label)}</h2><p>Save the record to view related rows.</p></section>`,
      )
      .join('');
  }
  return { ...page, slots: { ...page.slots, childTables } };
}

/** Loads live DTOs through the semantic read gateway for one pinned surface. */
export async function renderSurfaceRuntimeWithData(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
  feedback: SurfaceOperationFeedback | null = null,
  /**
   * SPEED-1: the page's read snapshot. Its reads are finished before the
   * page is rendered, so the snapshot is never held across rendering.
   */
  reads: {
    readonly finishReads: () => Promise<void>;
    readonly preview?: FieldPreviewRequest;
    readonly ask?: AssistantRequest;
  } | null = null,
): Promise<SurfaceRuntimeResponse> {
  return withAddressEditor(view, requestUrl, gateways.addresses, () =>
    renderSurfaceRuntimeWithDataInContext(
      view,
      requestUrl,
      gateways,
      feedback,
      reads,
    ),
  );
}
async function renderSurfaceRuntimeWithDataInContext(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
  feedback: SurfaceOperationFeedback | null = null,
  /**
   * SPEED-1: the page's read snapshot. Its reads are finished before the
   * page is rendered, so the snapshot is never held across rendering.
   */
  reads: {
    readonly finishReads: () => Promise<void>;
    readonly preview?: FieldPreviewRequest;
    readonly ask?: AssistantRequest;
  } | null = null,
): Promise<SurfaceRuntimeResponse> {
  assertRequestRuntimeView(view);
  const rendered = async (
    render: () => SurfaceRuntimeResponse,
  ): Promise<SurfaceRuntimeResponse> => {
    await reads?.finishReads();
    return render();
  };
  const first = await renderFirstPage(
    view,
    new URL(requestUrl, 'http://surface.local'),
    gateways,
    reads?.finishReads,
  );
  if (first) return first;
  const chosen = selectSurface(view, requestUrl);
  const selection =
    'statusCode' in chosen
      ? chosen
      : await withoutBookedDates(
          view,
          requestUrl,
          gateways,
          await withoutWithheldFields(
            view,
            gateways.queryGateway,
            chosen,
            new URL(
              requestUrl,
              'http://surface-runtime.local',
            ).searchParams.has('record'),
            requestUrl,
          ),
        );
  // BATCH-249D: a record page's unfinished Tasks, first in its snapshot.
  if (!('statusCode' in selection))
    await readTaskJournalsFirst(
      view,
      selection.selected,
      new URL(requestUrl, 'http://surface-runtime.local').searchParams.get(
        'record',
      ),
      gateways,
    );
  if ('statusCode' in selection) {
    if (selection.statusCode !== 404) return selection;
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const id = url.searchParams.get('surface');
    if (
      !id ||
      !/:surface\.custom_(?:report|board|calendar|timeline)_/u.test(id)
    )
      return selection;
    const manifest = readCompiledSurfaceManifest(view);
    const retired = manifest.surfaces.find(
      (surface) => surface.surfaceId === id,
    );
    const ownerId =
      retired?.report?.body.source.listSurfaceId ??
      retired?.calendarResourceRows?.body.listSurfaceId ??
      retired?.calendar?.body.listSurfaceId ??
      retired?.board?.body.listSurfaceId ??
      url.searchParams.get('collection');
    const owner = manifest.surfaces.find(
      (surface) =>
        surface.surfaceId === ownerId &&
        surface.archetype === 'list' &&
        surface.lifecycle === 'active',
    );
    let back = '';
    if (owner) {
      const binding = readCompiledSurfaceDataBinding(view, owner);
      const scope = binding.query.legalEntityScope;
      const company = scope ? url.searchParams.get('collectionCompany') : null;
      if (
        (await gateways.queryGateway.previewEligibility(
          view,
          owner.dataSourceQueryId,
          company,
        )) === 'eligible'
      ) {
        const href = surfaceHref(owner, undefined, false, {
          view,
          legalEntitySelection: company ? [company] : [],
        });
        back =
          '<a href="' +
          escapeHtml(href) +
          '">Open ' +
          escapeHtml(owner.label) +
          '</a>';
      }
    }
    return {
      statusCode: 404,
      html: shellDocument(
        view,
        manifest.surfaces.filter((s) => s.lifecycle === 'active'),
        manifest.navigation,
        null,
        '<section role="alert"><h1>View not available</h1>' +
          back +
          '</section>',
      ),
    };
  }
  const building = selection.selected.archetype === 'builder';
  if (
    (building && (!reads || !gateways.fieldPreview)) ||
    ((reads?.preview || reads?.ask) && !building)
  )
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  let binding: CompiledSurfaceDataBinding;
  try {
    binding = readCompiledSurfaceDataBinding(view, selection.selected);
  } catch {
    return Object.freeze({
      html: diagnosticDocument(view, { code: 'INVALID_SURFACE_BINDING' }),
      statusCode: 422,
    });
  }

  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const legalEntitySelection = legalEntitySelectionForSurface(binding, url);
  if (
    building &&
    (!url.searchParams.get('record') ||
      [...url.searchParams.keys()].some(
        (key) => url.searchParams.getAll(key).length !== 1,
      ))
  )
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  // A saved report link is authorized for its one named company by the grouped
  // gateway, including active company status. Opening it needs no directory-wide grant.
  const explicitReport =
    (selection.selected.report || selection.selected.openItemAccount) &&
    (binding.query.legalEntityScope
      ? legalEntitySelection.length === 1
      : url.searchParams.getAll('collectionCompany').length === 1);
  // SHARED-NAMES-1: a person who may see only the names of this type reads a
  // page of its own. It names no company, so none is asked for; the ordinary
  // page and its sections are never built.
  const ownPage =
    !building &&
    !explicitReport &&
    (selection.selected.surfaceRole === 'list' ||
      selection.selected.surfaceRole === 'record');
  let names = ownPage
    ? await sharedNamesPage(
        view,
        gateways.queryGateway,
        binding.query,
        url,
        // The ordinary page asks again, and says what is wrong.
      ).catch(() => null)
    : null;
  const entry =
    explicitReport || names
      ? null
      : await resolveWorkspaceEntry(
          view,
          selection.selected,
          url,
          gateways.queryGateway,
        );
  // ROLE-CHOICES-1: the page asks for a company this person cannot name for
  // its sections; the shared record itself is shown on a page of its own.
  if (ownPage && !names && entry && (entry.invalid || !entry.options.length))
    names = await sharedNamesPage(
      view,
      gateways.queryGateway,
      binding.query,
      url,
      true,
    ).catch(() => null);
  if (entry?.redirect)
    return { html: '', statusCode: 303, location: entry.redirect };
  if (entry?.closed && !names)
    return notYoursPage(view, selection, gateways, url);
  if (entry?.invalid && !names)
    return renderApplicationDiagnostic(422, {
      code: 'WORKSPACE_COMPANY_UNAVAILABLE',
    });
  const offeredOperations = await withoutPricedCommands(
    view,
    gateways,
    binding,
    legalEntitySelection,
    await offeredSurfaceOperations(
      view,
      binding.operations,
      selection.selected,
      gateways.operationGateway,
      legalEntitySelection,
      selection.selected.surfaceRole === 'list' &&
        !selection.selected.report &&
        !selection.selected.openItemAccount,
    ),
  );
  const queryParameterValues = queryParameterValuesForSurface(binding, url);
  const pageContext = await loadWorkspaceContextBar(
    view,
    selection,
    binding,
    gateways.queryGateway,
    legalEntitySelection,
    url,
    entry,
  );
  // A page with no company of its own -- a record every company shares, a
  // tenant's record type -- keeps the company the day's work is in (LOOK-1
  // round 4): resolved by the landing launcher's declared entry, so the
  // sidebar's head, its links and its queues stay in that company.
  const landingContext =
    pageContext || legalEntitySelection.length > 0 || entry
      ? null
      : await landingCompanyContext(
          view,
          selection,
          gateways.queryGateway,
          url,
        );
  const workspaceContext = pageContext ?? landingContext;
  await loadShellMenu(view, gateways);
  // The sidebar's queue counts, read with the page's other reads (SPEED-1).
  await loadQueueCounts(
    view,
    selection.navigation,
    selection.surfaces,
    gateways.queryGateway,
    legalEntitySelection.length === 1
      ? legalEntitySelection[0]!
      : (entry?.selected ?? landingContext?.selectedRecordId ?? null),
    gateways.clock?.() ?? new Date(),
  );
  if (names) {
    const recordSurface = selection.surfaces.find(
      (surface) =>
        surface.surfaceRole === 'record' &&
        surface.lifecycle === 'active' &&
        surfaceSourceEntityId(view, surface) === binding.query.sourceEntityId,
    );
    return rendered(() => ({
      statusCode: 200,
      html: shellDocument(
        view,
        selection.surfaces,
        selection.navigation,
        selection.selected,
        renderSharedNames(
          selection.selected.label,
          names,
          url,
          pageFieldLabels(view),
          (recordId) =>
            recordSurface
              ? surfaceHref(recordSurface, recordId, false, {
                  view,
                  legalEntitySelection: [],
                })
              : null,
        ),
        workspaceContext,
      ),
    }));
  }
  // A record every company shares reads its company-owned sections in the
  // company its entry settled on; its own record and commands stay unscoped.
  const compositionScope = binding.query.legalEntityScope
    ? (legalEntitySelection[0] ?? null)
    : entry?.shared
      ? entry.selected
      : null;
  if (binding.query.legalEntityScope && legalEntitySelection.length === 0) {
    return renderSelectedSurface(
      view,
      selection,
      {
        code:
          entry?.options.length === 0
            ? 'WORKSPACE_COMPANY_UNAVAILABLE'
            : 'QUERY_LEGAL_ENTITY_SCOPE_REQUIRED',
        status: 'DIAGNOSTIC',
      },
      feedback,
      offeredOperations,
      422,
      legalEntitySelection,
      workspaceContext,
      queryParameterValues,
      binding.relationInputs,
    );
  }
  if (
    url.searchParams.has('templates') &&
    selection.selected.recordTemplateBinding &&
    legalEntitySelection.length === 1
  ) {
    return renderRecordTemplates(
      view,
      selection,
      gateways,
      legalEntitySelection[0]!,
      workspaceContext,
    );
  }
  if (
    selection.selected.documentEditor &&
    selection.selected.surfaceRole === 'form' &&
    legalEntitySelection.length ===
      (selection.selected.documentEditor.scope === 'tenantShared' ? 0 : 1)
  ) {
    let editor: Awaited<ReturnType<typeof documentEditor>>;
    try {
      editor = await documentEditorPage(
        view,
        selection.selected,
        selection.surfaces,
        url,
        legalEntitySelection[0] ?? null,
        gateways,
      );
    } catch (error) {
      return renderApplicationDiagnostic(422, {
        code: queryMessageCode(error),
      });
    }
    // Finishing the reads is outside the editor's catch: a policy change seen
    // then is the page's to retry or refuse, never an editor diagnostic
    // (SPEED-1 S7).
    if (editor) {
      const libraryUrl = new URL(url);
      libraryUrl.searchParams.set('templates', '');
      const slots =
        editor.slots && selection.selected.recordTemplateBinding
          ? {
              ...editor.slots,
              commandBar:
                editor.slots.commandBar +
                '<a href="' +
                escapeHtml(libraryUrl.pathname + libraryUrl.search) +
                '">Templates</a>',
            }
          : editor.slots;
      const record = editor.record;
      const statusCode = editor.statusCode;
      return slots
        ? await rendered(() =>
            renderSelectedSurface(
              view,
              selection,
              {
                status: 'READY',
                records: record ? [record] : [],
                documentEditorSlots: slots,
              },
              null,
              offeredOperations,
              statusCode,
              legalEntitySelection,
              workspaceContext,
            ),
          )
        : editor;
    }
  }
  if (selection.selected.recordImport) {
    const company =
      legalEntitySelection.length === 1
        ? legalEntitySelection[0]
        : (entry?.selected ?? workspaceContext?.selectedRecordId);
    if (!company || !gateways.recordImports)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    try {
      const state = await gateways.recordImports.read(
        view,
        selection.selected.surfaceId,
        company,
        url.searchParams.get('importJob'),
        url.searchParams.get('importStage') === 'map',
      );
      return rendered(() =>
        renderSelectedSurface(
          view,
          selection,
          { status: 'READY', records: [], importTask: { company, state } },
          null,
          [],
          200,
          [company],
          workspaceContext,
        ),
      );
    } catch (error) {
      if (error instanceof RecordImportRefusal)
        return renderImportRefusal(error);
      throw error;
    }
  }
  // A launcher Task (WAREHOUSE-MODE) asks its tiles' List counts and resolves
  // a scanned code; it never asks the lookup its archetype binds.
  const launcher = selection.selected.launcher;
  if (launcher) {
    const company =
      legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null;
    const code = url.searchParams.get('scan') ?? '';
    let scan: LauncherRenderData['scan'] = null;
    if (code.trim() !== '') {
      const resolved = await resolveLauncherScan(
        view,
        launcher,
        selection.surfaces,
        company,
        gateways.queryGateway,
        code,
      );
      if ('location' in resolved)
        return { html: '', statusCode: 303, location: resolved.location };
      scan = { code, outcome: resolved.outcome };
    }
    const scopeParameterId =
      binding.query.legalEntityScope?.operand.parameterId;
    // Today (the landing launcher) leaves out a queue the person may not
    // open; another launcher keeps its tile, uncounted. Neither reads it.
    const now = gateways.clock?.() ?? new Date();
    const tiles = await launcherTiles(
      view,
      launcher,
      selection.surfaces,
      company,
      gateways.queryGateway,
      now,
      null,
      landingSurface(selection.navigation, selection.surfaces)?.surfaceId ===
        selection.selected.surfaceId,
      true,
    );
    // UI-POLISH-1: Today is never blank -- when no queue has work waiting,
    // the newest documents and the work due this week, from its tiles' own
    // Lists. A Today with work waiting reads nothing more.
    const landing =
      landingSurface(selection.navigation, selection.surfaces)?.surfaceId ===
      selection.selected.surfaceId;
    const nothingWaits =
      tiles.length > 0 && tiles.every((tile) => tile.count === 0);
    const digest =
      landing && nothingWaits
        ? await launcherDigest(
            view,
            launcher,
            selection.surfaces,
            company,
            gateways.queryGateway,
            now,
            (list) =>
              findRelatedSurface(view, list, selection.surfaces, 'record'),
            (record, fieldId, value) =>
              displayFieldValue(view, record, fieldId, value),
          )
        : undefined;
    const starter =
      gateways.starterInvite &&
      digest &&
      digest.recent !== null &&
      !digest.recent?.length
        ? // Optional: Today opens without the link when it cannot be read.
          await starterInvitation(
            view,
            gateways,
            selection.surfaces,
            now,
          ).catch(() => undefined)
        : undefined;
    // Optional: Today opens without the notice when it cannot be read.
    const reversals = landing
      ? await gateways.journalReversals?.waiting(view).catch(() => undefined)
      : undefined;
    const metrics = launcher.metrics
      ? await launcherMetrics(
          view,
          launcher.metrics,
          selection.surfaces,
          company,
          gateways.queryGateway,
          now,
        )
      : undefined;
    return rendered(() =>
      renderSelectedSurface(
        view,
        selection,
        {
          launcher: {
            scan,
            scope:
              scopeParameterId && company
                ? { parameterId: scopeParameterId, value: company }
                : null,
            tiles,
            ...(metrics ? { metrics } : {}),
            ...(digest ? { digest } : {}),
            ...(starter ? { starter } : {}),
            ...(reversals?.total ? { reversals } : {}),
          },
          status: 'LAUNCHER_READY',
        },
        feedback,
        offeredOperations,
        scan ? 422 : 200,
        legalEntitySelection,
        workspaceContext,
      ),
    );
  }
  if (url.searchParams.has('emailReminders')) {
    const reminders = await remindersPage(
      view,
      gateways,
      selection,
      binding,
      legalEntitySelection,
    );
    if (reminders) return reminders;
  }
  if (selection.selected.map) {
    try {
      const company =
        compositionScope ??
        url.searchParams.get('mapCompany') ??
        workspaceContext?.selectedRecordId ??
        null;
      const slots = await readMapSlots(
        view,
        selection.selected,
        selection.surfaces,
        url,
        legalEntityScopeArguments(binding, url),
        company,
        gateways,
      );
      return rendered(() =>
        renderSelectedSurface(
          view,
          selection,
          { status: 'READY', records: [], mapSlots: slots },
          feedback,
          offeredOperations,
          200,
          legalEntitySelection,
          workspaceContext,
        ),
      );
    } catch (error) {
      return renderApplicationDiagnostic(422, {
        code: queryMessageCode(error),
      });
    }
  }
  const reportCompany =
    legalEntitySelection.length === 1
      ? legalEntitySelection[0]
      : !binding.query.legalEntityScope
        ? (url.searchParams.get('collectionCompany') ??
          entry?.selected ??
          workspaceContext?.selectedRecordId)
        : null;
  if (selection.selected.openItemAccount) {
    await reads?.finishReads();
    const result =
      reportCompany &&
      !url.searchParams.has('asOf') &&
      !url.searchParams.has('export')
        ? await gateways.queryGateway.invokeOpenItemDetail(
            view,
            openItemDetailQueryId(selection.selected.surfaceId),
            reportCompany,
            url.searchParams.get('account'),
          )
        : ({ kind: 'unavailable' } as const);
    const declaration = selection.selected.openItemAccount;
    let partyPage;
    if (result.kind === 'narrow' && reportCompany) {
      try {
        const page = await workspaceSearch(
          view,
          gateways.queryGateway,
          declaration.partyQueryId,
          reportCompany,
          url.searchParams.get('q') ?? '',
          url.searchParams.get('cursor'),
        );
        partyPage = {
          options: page.records.map((r) => ({
            id: r.recordId,
            label: String(r.values[declaration.titleFieldId] ?? r.recordId),
          })),
          next: page.nextCursor,
        };
      } catch {
        // The governed customer list can independently refuse this read.
      }
    }
    const party = result.kind === 'accounts' && result.selectedParty;
    let statementActions = '';
    if (
      party &&
      reportCompany &&
      gateways.documents?.statements &&
      result.kind === 'accounts'
    ) {
      const currency = url.searchParams.get('currency');
      const statements = gateways.documents.statements;
      const history = await statements
        .history(
          view,
          reportCompany,
          declaration.counterpartyEntityId,
          party.id,
          currency,
        )
        .catch(() => []);
      const docs = view.projections.documents;
      const templates =
        docs && DocumentsProjectionSchema.parse(docs.payload).templates;
      const offers = templates
        ? templates.revisions.filter(
            (template) =>
              template.documentKind === 'customerStatement' &&
              template.statementSource?.accountSurfaceId ===
                selection.selected.surfaceId &&
              template.statementSource.companies.includes(reportCompany) &&
              template.format.currency === currency &&
              templates.pointers.some(
                (pointer) =>
                  pointer.templateId === template.templateId &&
                  pointer.activeRevisionId === template.revisionId,
              ),
          )
        : [];
      const template = offers.find(
        (offer) => offer.templateId === url.searchParams.get('statementReview'),
      );
      const statement = {
        surfaceId: selection.selected.surfaceId,
        companyId: reportCompany,
        partyId: party.id,
        currency: currency ?? '',
      };
      const review = template
        ? await statements
            .review(view, { ...statement, templateId: template.templateId })
            .catch((error: unknown) =>
              error instanceof DocumentRequestError
                ? error.message
                : 'This customer statement is unavailable.',
            )
        : null;
      statementActions = statementAccountActionsHtml(
        url,
        statement,
        result.horizon.businessDate,
        history,
        offers,
        template?.templateId ?? null,
        review,
      );
      statementActions += await statementEmailPanel(
        view,
        gateways,
        selection.selected.surfaceId,
        reportCompany,
        history,
        url,
      );
    }
    const companyOption = workspaceContext?.options.find(
      (option) => option.recordId === reportCompany,
    );
    const accountContext =
      workspaceContext && companyOption
        ? {
            ...workspaceContext,
            selectedRecordId: companyOption.recordId,
            targetSurfaceId: selection.selected.surfaceId,
            parameterId:
              binding.query.legalEntityScope?.operand.parameterId ??
              'collectionCompany',
            preservedParameters: [],
          }
        : null;
    return renderSelectedSurface(
      view,
      selection,
      {
        status: 'READY',
        records: [],
        reportHtml:
          openItemAccountsHtml(
            result,
            url,
            (entity, id) => {
              const target = selection.surfaces.find(
                (s) =>
                  s.surfaceRole === 'record' &&
                  s.lifecycle === 'active' &&
                  surfaceSourceEntityId(view, s) === entity,
              );
              return target && reportCompany
                ? surfaceHref(target, id, false, {
                    view,
                    legalEntitySelection: [reportCompany],
                  })
                : null;
            },
            companyOption?.label,
            partyPage,
          ) + statementActions,
      },
      feedback,
      [],
      result.kind === 'accounts' ? 200 : result.kind === 'narrow' ? 422 : 404,
      legalEntitySelection,
      accountContext,
    );
  }
  if (selection.selected.report) {
    const report = selection.selected.report;
    const payload = view.projections.query.payload as unknown as {
      groupedReports?: RegisteredReport[];
    };
    const registered = payload.groupedReports?.find(
      (r) => r.queryId === reportQueryId(report.reportId),
    );
    const unavailable = () => ({
      statusCode: 404,
      html: shellDocument(
        view,
        selection.surfaces.filter((s) => !s.report),
        selection.navigation,
        null,
        '<section role="alert"><h1>View not available</h1></section>',
      ),
    });
    if (!registered || !reportCompany) return unavailable();
    const canExport = await gateways.queryGateway.previewReport(
      view,
      registered.queryId,
      reportCompany,
      true,
    );
    // A download is issued once under a fresh fence after the shell releases its page snapshot.
    await reads?.finishReads();
    const request = reportRequest(registered, url, reportCompany);
    const note = voidPapersNote(
      registered,
      request,
      url,
      paperOf(view, registered)?.stateFieldId,
    );
    if (url.searchParams.has('open')) {
      const asked = openedFigure(url);
      const opened = asked
        ? await gateways.queryGateway.invokeReportRecords(view, {
            company: request.company,
            queryId: request.queryId,
            parameters: request.parameters,
            ...(request.voidPapers && { voidPapers: request.voidPapers }),
            ...asked,
            pageSize: RECORDS_PER_PAGE,
          })
        : ({ kind: 'narrow' } as const);
      if (opened.kind === 'unavailable') return unavailable();
      return renderSelectedSurface(
        view,
        selection,
        {
          status: 'READY',
          records: [],
          reportLinks: [registered.surfaceId],
          reportCompany,
          reportHtml: reportRecordsHtml(
            registered,
            url,
            asked,
            opened,
            opened.kind === 'records'
              ? await openedRecords(
                  view,
                  gateways,
                  selection.surfaces,
                  registered,
                  reportCompany,
                  opened.records,
                )
              : [],
            note,
          ),
        },
        feedback,
        [],
        opened.kind === 'records' ? 200 : opened.kind === 'narrow' ? 422 : 403,
        legalEntitySelection,
        workspaceContext,
      );
    }
    const answer = await gateways.queryGateway.invokeGrouped(view, request);
    if (answer.kind === 'unavailable') return unavailable();
    if (answer.kind === 'csv')
      return {
        statusCode: 200,
        html: '',
        download: {
          body: answer.bytes,
          contentType: 'text/csv; charset=utf-8',
          fileName: exportFileName(selection.selected.label, new Date()),
        },
      };
    return renderSelectedSurface(
      view,
      selection,
      {
        status: 'READY',
        records: [],
        reportLinks: [registered.surfaceId],
        reportCompany,
        reportHtml: groupedReportHtml(
          registered,
          url,
          reportCompany,
          answer,
          canExport,
          note,
        ),
      },
      feedback,
      [],
      answer.kind === 'refresh' ? 409 : answer.kind === 'narrow' ? 422 : 200,
      legalEntitySelection,
      workspaceContext,
    );
  }
  if (selection.selected.archetype === 'calendar') {
    try {
      const { listState, slots } = await calendarSlots(
        view,
        selection.selected,
        selection.surfaces,
        url,
        legalEntityScopeArguments(binding, url),
        reportCompany ?? null,
        gateways,
      );
      return rendered(() =>
        renderSelectedSurface(
          view,
          selection,
          {
            status: 'READY',
            records: [],
            calendarSlots: slots,
            boardListState: listState,
          },
          feedback,
          [],
          200,
          legalEntitySelection,
          workspaceContext,
        ),
      );
    } catch (error) {
      return renderApplicationDiagnostic(422, {
        code: queryMessageCode(error),
      });
    }
  }
  if (selection.selected.board) {
    try {
      const context = boardContext(
        view,
        selection.selected,
        selection.surfaces,
        binding,
        url,
        legalEntityScopeArguments(binding, url),
        gateways,
      );
      const slots = await boardSlots(
        context,
        feedback && 'record' in feedback ? feedback.record.recordId : undefined,
      );
      return rendered(() =>
        renderSelectedSurface(
          view,
          selection,
          {
            status: 'READY',
            records: [],
            boardSlots: slots,
            boardListState: readDeclaredListState(context.owner.list!, url),
          },
          feedback,
          offeredOperations,
          200,
          legalEntitySelection,
          workspaceContext,
        ),
      );
    } catch (error) {
      return renderApplicationDiagnostic(422, {
        code: queryMessageCode(error),
      });
    }
  }
  if (binding.query.queryType === 'aggregate') {
    const scopeParameterId =
      binding.query.legalEntityScope?.operand.parameterId;
    const missingParameterIds = binding.query.parameters
      .map((parameter) => parameter.parameterId)
      .filter(
        (parameterId) =>
          parameterId !== scopeParameterId &&
          (queryParameterValues[parameterId] ?? '').trim() === '',
      );
    if (missingParameterIds.length > 0) {
      return renderSelectedSurface(
        view,
        selection,
        { code: 'QUERY_PARAMETER_REQUIRED', status: 'DIAGNOSTIC' },
        feedback,
        offeredOperations,
        422,
        legalEntitySelection,
        workspaceContext,
        queryParameterValues,
        binding.relationInputs,
      );
    }
  }
  const relationPickers = await loadRelationPickers(
    view,
    selection,
    binding,
    gateways.queryGateway,
    legalEntitySelection,
    url,
  );
  const formReferences = await loadFormReferences(
    view,
    selection.selected,
    gateways.queryGateway,
  );
  const declaredList =
    selection.selected.list && binding.query.queryType === 'list'
      ? {
          list: selection.selected.list,
          // One instant for the whole request: the page, each tab count, the
          // export and every overdue date agree on what "today" is.
          now: gateways.clock?.() ?? new Date(),
          state: readDeclaredListState(selection.selected.list, url),
        }
      : null;
  if (declaredList && url.searchParams.get('export') === 'csv') {
    return exportDeclaredList(
      view,
      selection.selected,
      binding,
      declaredList.list,
      declaredList.state,
      url,
      gateways.queryGateway,
      declaredList.now,
    );
  }
  if (declaredList && url.searchParams.get(LINKS_TO_SEND) === '1') {
    const links = await linksToSend(view, gateways, binding, url);
    if (!links)
      return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
    const { selected, surfaces, navigation } = selection;
    const context = { view, legalEntitySelection: [links.company] };
    const detail = surfaces.find(
      (surface) =>
        surface.surfaceRole === 'record' &&
        surface.lifecycle === 'active' &&
        surfaceSourceEntityId(view, surface) === binding.query.sourceEntityId,
    );
    return {
      statusCode: 200,
      html: shellDocument(
        view,
        surfaces,
        navigation,
        selected,
        renderLinksToSend(links.ended.links, {
          next: links.ended.next
            ? `${surfaceHref(selected, undefined, false, context)}&${LINKS_TO_SEND}=1&after=${links.ended.next}`
            : null,
          record: (recordId) =>
            detail
              ? surfaceHref(detail, recordId, false, context)
              : surfaceHref(selected, undefined, false, context),
          send: (link) =>
            links.staffOrigin +
            '/customer-links#' +
            new URLSearchParams({
              company: links.company,
              record: link.recordId,
              definition: link.definitionId,
              action: 'issue',
              version: link.versionId,
            }).toString(),
          list: {
            href: surfaceHref(selected, undefined, false, context),
            label: selected.label,
          },
        }),
        workspaceContext,
      ),
    };
  }
  if (url.searchParams.has(BOOKS))
    return booksPage(
      view,
      gateways,
      selection,
      binding,
      url,
      workspaceContext,
      null,
    );
  if (declaredList && url.searchParams.get(READY_TO_CHECK) === '1')
    return readyToCheck(
      view,
      gateways,
      selection,
      binding,
      url,
      workspaceContext,
    );
  if (declaredList && url.searchParams.get(OPENING_BILLS) === '1')
    return bringInBills(
      view,
      gateways,
      selection,
      binding,
      url,
      workspaceContext,
      null,
    );
  if (declaredList && url.searchParams.has(ORDER_FROM_LIST))
    return orderFromList(
      view,
      gateways,
      selection,
      binding,
      url,
      workspaceContext,
      null,
    );
  if (declaredList && url.searchParams.get(READY_TO_BILL) === '1')
    return readyToBill(
      view,
      gateways,
      selection,
      binding,
      url,
      workspaceContext,
    );
  const queryArguments = declaredList
    ? declaredListArguments(declaredList.list, declaredList.state, {
        mode: 'page',
        now: declaredList.now,
        pageOffset: (declaredList.state.page - 1) * declaredList.list.pageSize,
        queryId: binding.query.queryId,
        scopeArguments: legalEntityScopeArguments(binding, url),
      })
    : withCompositionRelations(
        view,
        selection.selected,
        argumentsForSurface(binding, url),
      );
  if (queryArguments === null) {
    const state: SurfaceDataRenderState =
      selection.selected.surfaceRole === 'form'
        ? { status: 'EMPTY' }
        : { code: 'QUERY_NOT_FOUND', status: 'DIAGNOSTIC' };
    return rendered(() =>
      renderSelectedSurface(
        view,
        selection,
        state,
        feedback,
        offeredOperations,
        200,
        legalEntitySelection,
        workspaceContext,
        queryParameterValues,
        binding.relationInputs,
        relationPickers,
        formReferences,
      ),
    );
  }

  let data: SurfaceDataRenderState;
  let statusCode = 200;
  try {
    const request = {
      arguments: queryArguments,
      queryId: selection.selected.dataSourceQueryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    } as const;
    if (binding.query.queryType === 'aggregate') {
      const result = await gateways.queryGateway.invokeAggregate(view, request);
      data = { aggregate: result, status: 'AGGREGATE_READY' };
    } else if (declaredList) {
      data = await declaredListData(
        view,
        binding,
        declaredList.list,
        declaredList.state,
        url,
        gateways.queryGateway,
        declaredList.now,
        selection.selected.surfaceId,
        gateways.chargesSoFar,
        gateways.documentSends,
        gateways.documentEmails,
      );
      if (data.status === 'READY') {
        const stepButtons = await pageStepButtons(
          view,
          selection.selected,
          url.pathname + url.search,
          compositionScope ?? null,
          null,
          gateways.stepButtons,
        );
        if (stepButtons) data = { ...data, stepButtons };
      }
      if (
        gateways.bookedStock &&
        compositionScope &&
        data.status === 'READY' &&
        showsBookedStock(binding.query.queryId)
      ) {
        const bookedStock = await gateways.bookedStock(
          view,
          compositionScope,
          null,
        );
        if (bookedStock) data = { ...data, bookedStock };
      }
      if (
        gateways.bookingPlaces &&
        compositionScope &&
        data.status === 'READY' &&
        data.records.length
      ) {
        const places = await gateways
          .bookingPlaces(
            view,
            compositionScope,
            binding.query.sourceEntityId,
            data.records.map(({ recordId }) => recordId),
          )
          // The list itself still shows.
          .catch(() => null);
        if (places) data = { ...data, places };
      }
      if (
        data.status === 'READY' &&
        legalEntitySelection.length === 1 &&
        selection.selected.surfaceRole === 'list' &&
        gateways.preparedBills?.generatesFor(view, binding.query.sourceEntityId)
          .length
      )
        data = {
          ...data,
          readyToCheck: checkPath(
            view,
            selection.selected,
            legalEntitySelection,
          ),
        };
      if (
        data.status === 'READY' &&
        legalEntitySelection.length === 1 &&
        selection.selected.surfaceRole === 'list' &&
        gateways.buyingOrders &&
        ordersFrom(view, selection.selected)
      )
        data = {
          ...data,
          orderFromList: orderFromListPath(
            view,
            selection.selected,
            legalEntitySelection,
          ),
          ...(madePlanDeclared(view.projections.surface.payload) && {
            planForMade: orderFromListPath(
              view,
              selection.selected,
              legalEntitySelection,
              PLAN_FOR_MADE,
            ),
          }),
        };
      if (
        data.status === 'READY' &&
        legalEntitySelection.length === 1 &&
        selection.selected.surfaceRole === 'list'
      ) {
        const into = await gateways.openingBills?.into(
          view,
          binding.query.sourceEntityId,
        );
        if (
          into &&
          (await gateways.operationGateway.previewTaskEligibility(
            view,
            into.operationIds,
            legalEntitySelection[0]!,
          )) === 'eligible'
        )
          data = {
            ...data,
            openingBills: openingBillsPath(
              view,
              selection.selected,
              legalEntitySelection,
            ),
          };
      }
      if (
        data.status === 'READY' &&
        legalEntitySelection.length === 1 &&
        selection.selected.surfaceRole === 'list' &&
        // A line is billed with its record, on that record's list.
        (billsAlone(
          view,
          gateways.chargesSoFar,
          binding.query.sourceEntityId,
        ) ||
          readyButtonsOf(view, gateways, binding.query.sourceEntityId).length >
            0)
      )
        data = {
          ...data,
          readyToBill: readyPath(
            view,
            selection.selected,
            legalEntitySelection,
            1,
          ),
        };
      if (
        data.status === 'READY' &&
        gateways.kindShort &&
        legalEntitySelection.length === 1 &&
        selection.selected.surfaceRole === 'list'
      ) {
        const kindShort = await gateways
          .kindShort(view, legalEntitySelection[0]!, {
            entityId: binding.query.sourceEntityId,
          })
          .catch(() => null);
        if (kindShort) data = { ...data, kindShort };
      }
      if (
        data.status === 'READY' &&
        selection.selected.surfaceRole === 'list'
      ) {
        const at = linksToSendAt(gateways, binding, url);
        const count = at
          ? ((await gateways.documents?.contactLinksEndedCount?.(view, {
              companyId: at.company,
              entityId: binding.query.sourceEntityId,
            })) ?? 0)
          : 0;
        if (at && count)
          data = {
            ...data,
            linksToSend: {
              count,
              href: `${surfaceHref(selection.selected, undefined, false, { view, legalEntitySelection: [at.company] })}&${LINKS_TO_SEND}=1`,
            },
          };
      }
    } else {
      const result = await gateways.queryGateway.invoke(view, request);
      data = dataState(result);
      // LINE-HOST-1: a composed line page states this in its composition.
      if (
        data.status === 'READY' &&
        data.records[0] &&
        selection.selected.surfaceRole === 'record' &&
        !selection.selected.composition
      ) {
        const lineOf = await lineRecordOf(
          view,
          gateways,
          selection.selected,
          data.records[0],
          compositionScope,
        );
        if (lineOf) data = { ...data, lineOf };
      }
      // WAITING-STOCK-1: a hold that was let go says who has the goods now,
      // also right after its Release.
      if (
        data.status === 'READY' &&
        data.records[0]?.entityId.endsWith(':entity.reservation') &&
        selection.selected.surfaceRole === 'record' &&
        compositionScope &&
        !url.searchParams.has('print')
      ) {
        const given = await gateways.orderedFor
          ?.forArrival?.(view, compositionScope, data.records[0])
          .catch(() => null);
        if (given) data = { ...data, given };
      }
      if (
        data.status === 'READY' &&
        selection.selected.composition &&
        data.records[0]
      ) {
        data = {
          ...data,
          composition: await loadSurfaceComposition(
            view,
            selection.selected,
            data.records[0],
            requestUrl,
            compositionScope,
            gateways,
          ),
        };
        if (
          gateways.bookedStock &&
          compositionScope &&
          selection.selected.surfaceRole === 'record' &&
          data.records[0]!.entityId.endsWith(':entity.item') &&
          !url.searchParams.has('print')
        ) {
          const bookedStock = await gateways.bookedStock(
            view,
            compositionScope,
            data.records[0]!.recordId,
          );
          if (bookedStock) data = { ...data, bookedStock };
        }
        if (
          gateways.stockTracking &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const note = await gateways.stockTracking
            .itemNote(view, data.records[0]!)
            .catch(() => null);
          if (note) data = { ...data, recordNote: note };
          // Part C: where a number of this item went, for a followed item.
          const itemRecord = data.records[0]!;
          if (
            note &&
            Object.entries(itemRecord.values).some(
              ([field, value]) =>
                field.endsWith(':field.item_tracking') &&
                /:option\.item_tracking_(?:batch|unit)$/u.test(String(value)),
            )
          )
            data = {
              ...data,
              recordNoteHref: stockNumberHref(itemRecord.recordId),
            };
          // SHOP-STOCK-1: only where it leads somewhere for this reader; a
          // serial number has no date.
          const daily =
            note &&
            Object.entries(itemRecord.values).some(
              ([field, value]) =>
                field.endsWith(':field.item_tracking') &&
                String(value).endsWith(':option.item_tracking_batch'),
            )
              ? await gateways.dailyStock
                  ?.shown(view as never)
                  .catch(() => undefined)
              : undefined;
          const dates = daily?.added.find(
            (one) =>
              one.item === itemRecord.recordId &&
              (!compositionScope || one.company === compositionScope),
          );
          if (daily?.lotExpiry && (daily.owner || dates))
            data = {
              ...data,
              recordNoteExpiry: lotExpiryHref(
                dates?.company ?? compositionScope,
                itemRecord.recordId,
              ),
            };
        }
        if (
          gateways.lineStockPosition &&
          compositionScope &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const linePosition = await gateways
            .lineStockPosition(view, compositionScope, data.records[0]!)
            .catch(() => []);
          if (linePosition.length) data = { ...data, linePosition };
          const slipPosition = await gateways
            .slipStockPosition?.(view, compositionScope, data.records[0]!)
            .catch(() => null);
          if (slipPosition) data = { ...data, slipPosition };
        }
        if (
          gateways.whoHas &&
          compositionScope &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const { entityId, recordId } = data.records[0]!;
          const hasNow = await gateways
            .whoHas(view, compositionScope, { entityId, recordId })
            .catch(() => null);
          if (hasNow) data = { ...data, hasNow };
        }
        if (
          gateways.kindShort &&
          compositionScope &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const { entityId, recordId } = data.records[0]!;
          const kindShort = await gateways
            .kindShort(view, compositionScope, { entityId, recordId })
            .catch(() => null);
          if (kindShort) data = { ...data, kindShort };
        }
        if (
          gateways.taxReasons &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const taxReasons = await gateways
            .taxReasons(
              view,
              data.records[0]!,
              selection.selected.dataSourceQueryId,
            )
            .catch(() => null);
          if (taxReasons) data = { ...data, taxReasons };
        }
        if (
          gateways.draftProofs &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const draftProofs = await gateways
            .draftProofs(
              view,
              data.records[0]!,
              selection.selected.dataSourceQueryId,
            )
            .catch(() => []);
          if (draftProofs.length) data = { ...data, draftProofs };
        }
        if (
          gateways.orderedFor &&
          compositionScope &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const page = data.records[0]!;
          const [heldInPart, withoutItem, supply, purposes, given] =
            await Promise.all([
              gateways.orderedFor
                .heldInPart(view, compositionScope, page)
                .catch(() => []),
              gateways.orderedFor
                .withoutItem?.(view, compositionScope, page)
                .catch(() => []),
              gateways.orderedFor
                .forRecord(view, compositionScope, page)
                .catch(() => null),
              gateways.orderedFor
                .forOrder(view, compositionScope, page)
                .catch(() => null),
              gateways.orderedFor
                .forArrival?.(view, compositionScope, page)
                .catch(() => null),
            ]);
          data = {
            ...data,
            ...(heldInPart.length && { heldInPart }),
            ...(withoutItem?.length && { withoutItem }),
            ...(supply && {
              supply: await supplyForPerson(
                view,
                gateways,
                supply,
                compositionScope,
              ),
            }),
            ...(purposes && { purposes }),
            ...(given && { given }),
          };
        }
        if (
          compositionScope &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const page = data.records[0]!;
          const [margin, accountsAsked, raisedFrom] = await Promise.all([
            besideMargin(gateways, view, compositionScope, page),
            gateways.operationGateway
              .lineAccountsToChoose(view, page, compositionScope)
              .catch(() => null),
            gateways
              .raisedFrom?.(view, compositionScope, page)
              .catch(() => undefined),
          ]);
          const dueBooked = await dueBeforeBookingsEnd(
            gateways,
            view,
            compositionScope,
            data.composition?.bookings,
          );
          data = {
            ...data,
            ...margin,
            ...(dueBooked.length && { dueBooked }),
            ...(accountsAsked && { accountsAsked }),
            ...(raisedFrom?.records.length && { raisedFrom }),
          };
        }
        if (
          reads &&
          gateways.chargeSources &&
          compositionScope &&
          data.status === 'READY' &&
          data.composition &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const page = data.composition;
          const lines = page.children.find(
            (child) =>
              child.status === 'ready' &&
              !child.namesWithheld &&
              child.definition.parent?.ownership === 'parentScopedChild' &&
              child.definition.parent.value.source === 'record' &&
              child.definition.columns.filter((column) => column.reference)
                .length >= 2 &&
              child.rows[0]?.record.entityId ===
                page.record.entityId + '_lines',
          );
          const choices = lines
            ? url.searchParams.getAll('select:' + lines.definition.datasetId)
            : [];
          const row =
            lines &&
            (choices.length === 1
              ? page.selections[lines.definition.datasetId]
              : choices.length === 0 && lines.rows.length === 1
                ? lines.rows[0]!.record
                : undefined);
          if (row && lines) {
            const sources = await gateways
              .chargeSources(
                view,
                compositionScope,
                page.record,
                row,
                lines.rows.map(({ record }) => record),
              )
              .catch(() => null);
            if (sources) data = { ...data, chargeSources: sources };
          }
        }
        if (
          url.searchParams.get('print') === 'document' &&
          selection.selected.composition.presentation?.print &&
          data.status === 'READY' &&
          data.composition
        ) {
          const printed = renderCompositionPrintDocument(
            selection.selected,
            data.composition,
            new Date(),
          );
          return printDocumentPage(
            view,
            selection.selected.composition.presentation.print.label,
            printed.html,
            printed.complete ? 200 : 422,
          );
        }
      } else if (
        // COST-MANY-1: a plain page (a type with fields only) has the same
        // margin panel, so it says the same beside it.
        data.status === 'READY' &&
        data.records[0] &&
        compositionScope &&
        selection.selected.surfaceRole === 'record' &&
        !url.searchParams.has('print')
      )
        data = {
          ...data,
          ...(await besideMargin(
            gateways,
            view,
            compositionScope,
            data.records[0],
          )),
        };
      // IMPORT-FILE-1: which file this record came from, where its type's list
      // takes one.
      if (
        data.status === 'READY' &&
        gateways.fileImport &&
        data.records[0] &&
        selection.selected.surfaceRole === 'record' &&
        !url.searchParams.has('print')
      ) {
        const { entityId, recordId } = data.records[0];
        const fileOrigin = await gateways.fileImport
          .origin(
            view,
            entityId,
            recordId,
            compositionScope ??
              legalEntitySelection[0] ??
              entry?.selected ??
              null,
          )
          .catch(() => null);
        if (fileOrigin) data = { ...data, fileOrigin };
      }
      if (
        data.status === 'READY' &&
        gateways.recordChanges &&
        data.records[0] &&
        selection.selected.surfaceRole === 'record' &&
        !url.searchParams.has('print') &&
        changeHistoryOf(
          view.projections.surface.payload,
          data.records[0].entityId,
        )
      ) {
        const { entityId, recordId } = data.records[0];
        const allChanges = url.searchParams.get(CHANGES_PARAMETER) === 'all';
        const recordChanges = await gateways
          .recordChanges(
            view,
            compositionScope ??
              legalEntitySelection[0] ??
              entry?.selected ??
              null,
            { entityId, recordId },
            allChanges,
          )
          .catch(() => 'withheld' as const);
        if (recordChanges)
          data = {
            ...data,
            recordChanges,
            ...(allChanges && { allChanges }),
          };
      }
      if (
        data.status === 'READY' &&
        data.records[0] &&
        !data.records[0].archived &&
        selection.selected.surfaceRole === 'record'
      ) {
        const company =
          legalEntitySelection[0] ??
          entry?.selected ??
          workspaceContext?.selectedRecordId;
        // A supplier belongs to every company, so its page asks for the one
        // company chosen; with several chosen there is none to answer for.
        const waitingFor =
          compositionScope ??
          (legalEntitySelection.length <= 1 ? company : undefined);
        const journalReversal =
          waitingFor && !url.searchParams.has('print')
            ? await gateways.journalReversals
                ?.ofJournal(view, waitingFor, data.records[0])
                .catch(() => null)
            : undefined;
        const reversalsWaiting =
          !url.searchParams.has('print') &&
          data.records[0].entityId.endsWith(':entity.legal_entity')
            ? await gateways.journalReversals
                ?.waiting(view, data.records[0].recordId)
                .catch(() => undefined)
            : undefined;
        const creditsWaiting =
          waitingFor && !url.searchParams.has('print')
            ? await gateways
                .creditsWaiting?.(view, waitingFor, data.records[0])
                .catch(() => 'unread' as const)
            : undefined;
        if (company)
          data = {
            ...data,
            ...(creditsWaiting && { creditsWaiting }),
            ...(journalReversal && { journalReversal }),
            ...(reversalsWaiting?.total && { reversalsWaiting }),
            openBalances:
              legalEntitySelection.length === 1
                ? (await openBalances(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection.selected.surfaceId,
                    selection.surfaces,
                    url.searchParams.get('openBalances'),
                  )) +
                  (await billedSharesPanel(
                    view,
                    gateways.unbilledLines,
                    data.records[0],
                    company,
                  )) +
                  (await heldMoneyDetails(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection.surfaces,
                  ))
                : '',
            // One company's figure: with several chosen there is none.
            chargeSoFar:
              legalEntitySelection.length <= 1
                ? await chargeSoFarPanel(
                    view,
                    selection.surfaces,
                    gateways,
                    data.records[0],
                    company,
                  )
                : '',
            documentSent:
              legalEntitySelection.length === 1
                ? (await itemVoidPanels(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection.selected,
                    selection.surfaces,
                  )) +
                  (await documentSentPanel(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection.selected,
                    url,
                  )) +
                  (await placeChangePanel(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection,
                  )) +
                  (await linkChangePanel(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                  )) +
                  (await documentEmailPanel(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection.selected,
                  ))
                : '',
            ratePrices:
              legalEntitySelection.length === 1
                ? await ratePricePanel(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection.selected.surfaceId,
                    url.searchParams.get('prices'),
                  )
                : '',
            bookingSetActions: await bookingSetActions(
              view,
              entityLabel(selection.selected),
              data.records[0].entityId,
              data.records[0].recordId,
              company,
              gateways,
            ),
            linkedStepRuns:
              (await linkedStepRunsSection(
                view,
                selection.surfaces,
                data.records[0].entityId,
                data.records[0].recordId,
                company,
                gateways,
              )) +
              (await stepUndoSection(
                view,
                selection.surfaces,
                data.records[0],
                company,
                gateways,
              )),
          };
      }
      if (
        data.status === 'READY' &&
        data.records[0] &&
        selection.selected.surfaceRole === 'record' &&
        gateways.hostedCards &&
        legalEntitySelection.length === 1
      ) {
        data = {
          ...data,
          hostedCardActions: await hostedActions(
            gateways.hostedCards,
            view,
            legalEntitySelection[0]!,
            data.records[0],
          ),
        };
      }
      if (
        data.status === 'READY' &&
        data.records[0] &&
        selection.selected.popupActions
      ) {
        data = {
          ...data,
          popupButtons: await recordPopupButtons(
            view,
            selection.selected,
            data.records[0],
            url.pathname + url.search,
            compositionScope,
            gateways,
            data.composition,
          ),
        };
      }
      if (
        data.status === 'READY' &&
        !selection.selected.composition &&
        selection.selected.surfaceRole === 'record' &&
        gateways.applicationExtension
      ) {
        data = await gateways.applicationExtension.augmentRecordData({
          binding,
          data,
          legalEntitySelection,
          queryGateway: gateways.queryGateway,
          surface: selection.selected,
          surfaces: selection.surfaces,
          view,
        });
      }
      if (
        data.status === 'READY' &&
        data.records[0] &&
        selection.selected.surfaceRole === 'record' &&
        view.projections.connector &&
        gateways.addresses
      ) {
        const definition = AddressProjectionSchema.parse(
          view.projections.connector.payload,
        );
        const record = data.records[0],
          company =
            workspaceContext?.selectedRecordId ?? legalEntitySelection[0];
        const maps: Record<string, string> = {};
        const layout = definition.layouts.find(
          (l) => l.surfaceId === selection.selected.surfaceId,
        );
        for (const p of definition.placements.filter(
          (p) => p.surfaceId === selection.selected.surfaceId,
        )) {
          const binding = definition.bindings.find(
            (b) => b.fieldId === p.fieldId,
          )!;
          const value = SavedAddressSchema.safeParse(
            record.values[p.fieldId],
          ).data;
          if (!value) continue;
          const pin = value.pin
            ? {
                status: 'ready' as const,
                pin: value.pin,
                attribution: 'User pin',
                image: null,
              }
            : company
              ? await gateways.addresses
                  .pin(
                    view,
                    {
                      fieldId: p.fieldId,
                      recordId: record.recordId,
                      companyId: company,
                    },
                    binding.mapQueryId,
                  )
                  .catch(() => ({ status: 'unavailable' as const }))
              : { status: 'unavailable' as const };
          const message =
            pin.status === 'ready'
              ? `${pin.pin.latitude}, ${pin.pin.longitude} · ${pin.attribution}`
              : pin.status === 'locating'
                ? 'Address saved · locating'
                : 'Address saved · map unavailable';
          const img =
            pin.status === 'ready' && pin.image
              ? `<img width="240" height="120" alt="${escapeHtml(message)}" src="data:image/svg+xml;base64,${Buffer.from(pin.image).toString('base64')}">`
              : '';
          maps[p.sectionId] =
            (maps[p.sectionId] ?? '') +
            `<figure>${img}<figcaption>${escapeHtml(value.text)} · ${escapeHtml(message)}</figcaption></figure>`;
        }
        if (layout)
          data = { ...data, addressLayout: layout, addressMaps: maps };
      }
      if (
        data.status === 'READY' &&
        selection.selected.surfaceRole === 'form' &&
        gateways.documents &&
        data.records[0] &&
        !data.records[0].archived
      ) {
        data = {
          ...data,
          documentsUploads: gateways.documents.scannerLabel !== null,
        };
      }
      if (
        data.status === 'READY' &&
        selection.selected.surfaceRole === 'record' &&
        gateways.documents &&
        data.records[0] &&
        !data.records[0].archived
      ) {
        const record = data.records[0];
        const company = legalEntitySelection[0] ?? null;
        if (
          company &&
          gateways.contactStaffOrigin &&
          gateways.documents.contactAccess &&
          selection.selected.slots.some((s) => s.slot === 'activity')
        ) {
          const target = {
            surfaceId: selection.selected.surfaceId,
            recordId: record.recordId,
            companyId: company,
          };
          const access: ContactRecordAccess = await gateways.documents
            .contactAccess(view, target)
            .catch((error: unknown) => {
              if (
                error instanceof DocumentRequestError &&
                (error.status === 403 || error.status === 404)
              )
                return { commands: [], events: [] };
              throw error;
            });
          const actions = access.commands.flatMap((command) =>
            contactCommandButtons(command, (action, version, predecessor) => {
              const params = new URLSearchParams({
                company,
                record: record.recordId,
                definition: command.definitionId,
                action,
              });
              if (version) params.set('version', version);
              if (predecessor) params.set('predecessor', predecessor);
              return (
                gateways.contactStaffOrigin +
                '/customer-links#' +
                params.toString()
              );
            }),
          );
          data = {
            ...data,
            contactCommands: actions.join(' '),
            contactEvents: access.events,
            ...(access.notices?.length && {
              contactNotices: access.notices,
            }),
          };
        }
        let signaturesSection = '';
        if (company && gateways.documents.signatures) {
          const target = {
            surfaceId: selection.selected.surfaceId,
            recordId: record.recordId,
            companyId: company,
          };
          const signatures = await gateways.documents
            .signatures(view, target, gateways.receiptRootKids ?? [])
            .catch((error: unknown) => {
              if (
                error instanceof DocumentRequestError &&
                (error.status === 403 || error.status === 404)
              )
                return null;
              throw error;
            });
          if (signatures?.lines.length)
            signaturesSection = renderSignaturesSection(
              signatures,
              target,
              gateways.contactStaffOrigin,
              (await gateways.pressTold?.zoneOf(view, company)) ?? null,
            );
        }
        data = {
          ...data,
          documentsSection:
            signaturesSection +
            renderDocumentSection(
              view,
              {
                surfaceId: selection.selected.surfaceId,
                entityId: record.entityId,
                recordId: record.recordId,
                companyId: legalEntitySelection[0] ?? null,
              },
              gateways.documents.scannerLabel,
            ),
        };
      }
    }
    // BOOKS-MONTH-1: the parts beside a List or a record.
    if (
      data.status === 'READY' &&
      declaresMonthlyBooks(view.projections.surface.payload) &&
      !url.searchParams.has('print')
    ) {
      const books = await booksLinks(
        view,
        gateways,
        selection,
        legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null,
        data.records[0],
      );
      if (books.length) data = { ...data, books };
    }
  } catch (error) {
    const code = queryMessageCode(error);
    data = { code, status: 'DIAGNOSTIC' };
    if (code === 'QUERY_LEGAL_ENTITY_SCOPE_REQUIRED') {
      statusCode = 422;
    }
  }
  if (
    data.status === 'READY' &&
    selection.selected.surfaceRole === 'record' &&
    data.records.length === 1 &&
    !data.records[0]!.archived &&
    (!workspaceContext?.selectedRecordId ||
      workspaceContext.selectedRecordId === data.records[0]!.recordId)
  ) {
    data = {
      ...data,
      inquirySection: await recordInquirySection(
        view,
        gateways.queryGateway,
        binding.query.queryId,
        data.records[0]!.recordId,
        url,
      ),
    };
  }
  let writeDraft:
    (() => Promise<FieldDraftOutcome | FieldReviewOutcome>) | undefined;
  let askAssistant: (() => Promise<AssistantAnswer>) | undefined;
  if (
    reads &&
    gateways.fieldPreview &&
    (building || selection.selected.surfaceRole === 'record')
  ) {
    const pair = fieldPreviewPair(selection.surfaces, selection.selected);
    if (
      pair &&
      data.status === 'READY' &&
      data.records.length === 1 &&
      !data.records[0]!.archived &&
      data.records[0]!.recordId === url.searchParams.get('record')
    ) {
      const record = data.records[0]!;
      const destination = building ? pair.record : pair.builder;
      const href = new URL(
        surfaceHref(destination, record.recordId, false, {
          view,
          legalEntitySelection,
        }),
        url,
      );
      if (!legalEntitySelection.length && workspaceContext?.selectedRecordId)
        href.searchParams.set(
          workspaceContext.parameterId,
          workspaceContext.selectedRecordId,
        );
      const link = href.pathname + href.search;
      if (building) {
        // A stale-page guard only. The current record read and the author's
        // live grant are independently required on every request.
        const base = createHash('sha256')
          .update(
            JSON.stringify([
              view.tenantId,
              view.environmentId,
              view.principalId,
              view.entryPolicyVersion,
              view.release.releaseId,
              view.release.contentHash,
              view.pointer.pointerId,
              view.pointer.fence,
              pair.builder.surfaceId,
              record.recordId,
              record.revision,
              link,
            ]),
          )
          .digest('hex');
        if (reads.preview && base !== reads.preview.base)
          return renderApplicationDiagnostic(409, {
            code: 'FIELD_PREVIEW_STALE',
          });
        if (reads.ask && base !== reads.ask.base)
          return renderApplicationDiagnostic(409, {
            code: 'FIELD_PREVIEW_STALE',
          });
        const result = await gateways.fieldPreview(view, {
          recordSurfaceId: pair.record.surfaceId,
          builderSurfaceId: pair.builder.surfaceId,
          queryId: binding.query.queryId,
          entityId: record.entityId,
          // A refund, role or approval previews no field: the field gateway
          // checks access only.
          ...(reads.preview &&
            !reads.preview.refund &&
            !reads.preview.approval &&
            !reads.preview.design &&
            !reads.preview.role && {
              label: reads.preview.label,
              ...(reads.preview.starter && { starter: reads.preview.starter }),
              ...(reads.preview.document && {
                document: reads.preview.document,
              }),
              ...(reads.preview.assisted && { assisted: true as const }),
              ...(reads.preview.charge && { charge: reads.preview.charge }),
              ...(reads.preview.booking && { booking: reads.preview.booking }),
              ...(reads.preview.chain && { chain: reads.preview.chain }),
              ...(reads.preview.receipt && { receipt: reads.preview.receipt }),
              ...(reads.preview.payable && { payable: reads.preview.payable }),
              ...(reads.preview.additions && {
                additions: reads.preview.additions,
              }),
              previewBase: base,
              fieldType: reads.preview.fieldType ?? 'text',
            }),
        });
        if (result && result.status !== 'eligible') {
          // STARTER-INSTALL-1: a starter's step names no choices of its own;
          // the ones the gateway made from the starter are what is shown.
          const step = reads.preview?.starter;
          const asked: FieldPreviewRequest | undefined =
            step && reads.preview && result.status === 'preview'
              ? {
                  ...reads.preview,
                  ...(result.fieldType && { fieldType: result.fieldType }),
                  ...(result.document && { document: result.document }),
                  ...(result.charge && { charge: result.charge }),
                  ...(result.receipt && { receipt: result.receipt }),
                }
              : reads.preview;
          const fieldType = asked?.fieldType ?? 'text';
          const columns = asked?.document?.columns ?? [];
          const headerReference = asked?.document?.headerReference;
          const stock = asked?.document?.stock;
          const invoice = asked?.document?.invoice;
          const charge = asked?.charge;
          const options =
            charge &&
            staffChargeOptions(result.chargeChoices, result.referenceChoices);
          const booking = asked?.booking;
          const chain = asked?.chain;
          const receipt = asked?.receipt;
          const payable = asked?.payable;
          const additions = asked?.additions;
          // A gateway must both offer and preview the selected reference.
          // An older gateway may just echo the submitted document.
          if (
            result.status === 'preview' &&
            ((result.fieldType ?? 'text') !== fieldType ||
              // BUILDER-EXISTING-1: exactly the ticked boxes, all offered.
              !isDeepStrictEqual(result.additions, additions) ||
              (additions !== undefined &&
                (result.additionsAvailable !== true ||
                  result.additionOffers?.filter(
                    (offer) =>
                      offer.entityId === additions.target &&
                      offer.label === result.label,
                  ).length !== 1)) ||
              result.charge?.target !== charge?.target ||
              result.charge?.account !== charge?.account ||
              result.charge?.product !== charge?.product ||
              result.charge?.prefix !== charge?.prefix ||
              result.charge?.comparison?.orderAccountRelationId !==
                charge?.comparison?.orderAccountRelationId ||
              result.charge?.comparison?.orderUnitPriceFieldId !==
                charge?.comparison?.orderUnitPriceFieldId ||
              (charge?.comparison !== undefined &&
                (!charge.prefix ||
                  !options?.deliveries.some(
                    (d) =>
                      d.target === charge.target &&
                      d.comparisons?.some(
                        (o) =>
                          o.account === charge.account &&
                          o.target ===
                            charge.comparison?.orderAccountRelationId +
                              '|' +
                              charge.comparison?.orderUnitPriceFieldId,
                      ),
                  ))) ||
              (charge?.prefix !== undefined &&
                (!charge.product ||
                  !/^[A-Z][A-Z0-9]{0,7}$/u.test(charge.prefix) ||
                  !options?.deliveries.some(
                    (d) =>
                      d.target === charge.target &&
                      d.suppliers?.includes(charge.account),
                  ))) ||
              (charge?.product !== undefined &&
                (!options?.accounts.some((o) => o.target === charge.product) ||
                  !options.deliveries.some(
                    (d) =>
                      d.target === charge.target &&
                      d.product === charge.product,
                  ))) ||
              (charge !== undefined &&
                (result.chargeAvailable !== true ||
                  fieldType !== 'text' ||
                  result.document !== undefined ||
                  asked?.document !== undefined ||
                  chain !== undefined ||
                  receipt !== undefined ||
                  payable !== undefined ||
                  result.label !== asked?.label.trim() ||
                  !options?.deliveries.some(
                    (choice) => choice.target === charge.target,
                  ) ||
                  !options.accounts.some(
                    (choice) => choice.target === charge.account,
                  ))) ||
              JSON.stringify(result.booking) !== JSON.stringify(booking) ||
              (booking !== undefined &&
                (result.bookingAvailable !== true ||
                  result.bookingOffered !== true ||
                  fieldType !== 'text' ||
                  result.document !== undefined ||
                  asked?.document !== undefined ||
                  charge !== undefined ||
                  chain !== undefined ||
                  receipt !== undefined ||
                  payable !== undefined ||
                  result.label !== asked?.label.trim())) ||
              result.chain?.target !== chain?.target ||
              result.chain?.nextLabel !== chain?.nextLabel ||
              (chain !== undefined &&
                (result.chainAvailable !== true ||
                  fieldType !== 'text' ||
                  result.document !== undefined ||
                  asked?.document !== undefined ||
                  receipt !== undefined ||
                  payable !== undefined ||
                  result.label !== asked?.label.trim() ||
                  result.chainChoices?.filter(
                    (choice) => choice.target === chain.target,
                  ).length !== 1)) ||
              result.payable?.target !== payable?.target ||
              result.payable?.prefix !== payable?.prefix ||
              result.payable?.paymentLabel !== payable?.paymentLabel ||
              result.payable?.paymentPrefix !== payable?.paymentPrefix ||
              result.payable?.applicationLabel !== payable?.applicationLabel ||
              result.payable?.stockCosts !== payable?.stockCosts ||
              (payable !== undefined &&
                (result.payableAvailable !== true ||
                  fieldType !== 'text' ||
                  result.document !== undefined ||
                  asked?.document !== undefined ||
                  receipt !== undefined ||
                  result.label !== asked?.label.trim() ||
                  result.payableChoices?.filter(
                    (choice) => choice.target === payable.target,
                  ).length !== 1)) ||
              result.receipt?.target !== receipt?.target ||
              result.receipt?.prefix !== receipt?.prefix ||
              result.receipt?.applicationLabel !== receipt?.applicationLabel ||
              result.receipt?.creditRole !== receipt?.creditRole ||
              result.receipt?.goesTo !== receipt?.goesTo ||
              (receipt !== undefined &&
                (result.receiptAvailable !== true ||
                  fieldType !== 'text' ||
                  result.document !== undefined ||
                  asked?.document !== undefined ||
                  result.label !== asked?.label.trim() ||
                  result.receiptChoices?.filter(
                    (choice) => choice.target === receipt.target,
                  ).length !== 1)) ||
              result.document?.stock !== stock ||
              result.document?.invoice?.label !== invoice?.label ||
              result.document?.invoice?.amountLabel !== invoice?.amountLabel ||
              result.document?.invoice?.priceLabel !== invoice?.priceLabel ||
              result.document?.invoice?.prefix !== invoice?.prefix ||
              !isDeepStrictEqual(
                result.document?.invoice?.stages,
                invoice?.stages,
              ) ||
              (['label', 'prefix', 'applicationLabel'] as const).some(
                (key) =>
                  result.document?.invoice?.receipt?.[key] !==
                  invoice?.receipt?.[key],
              ) ||
              (invoice !== undefined &&
                (result.invoiceAvailable !== true ||
                  !headerReference ||
                  (stock !== 'demandAndTake' &&
                    stock !== 'demandAndTakeWithCost') ||
                  !columns.some(
                    (column) =>
                      column.format === 'money' &&
                      column.label === invoice.amountLabel,
                  ))) ||
              result.document?.stockLimitLabel !==
                asked?.document?.stockLimitLabel ||
              (result.document?.stockLimitLabel !== undefined &&
                (result.stockLimitAvailable !== true ||
                  fieldType !== 'exactDecimal' ||
                  (stock !== 'demandAndTake' &&
                    stock !== 'demandAndTakeWithCost'))) ||
              // OWNER-REPAIR-1: each ticked box must be echoed and offered.
              (
                [
                  ['openApproval', 'openApprovalAvailable'],
                  ['partReturns', 'partReturnsAvailable'],
                  ['recordCost', 'recordCostAvailable'],
                  ['timeEntries', 'timeEntriesAvailable'],
                ] as const
              ).some(
                ([option, available]) =>
                  result.document?.[option] !== asked?.document?.[option] ||
                  (result.document?.[option] !== undefined &&
                    (result.document[option] !== true ||
                      result[available] !== true)),
              ) ||
              (result.document?.openApproval &&
                stock !== 'supply' &&
                stock !== 'demand' &&
                stock !== 'demandAndTake' &&
                stock !== 'demandAndTakeWithCost') ||
              (result.document?.partReturns && !takesStaffStock(stock)) ||
              (result.document?.recordCost &&
                stock !== 'demandAndTakeWithCost') ||
              // INVENTORY-FOR-CUSTOM-APPS-1: lines entered in any unit, only
              // on a receipt or on lines that take stock.
              result.document?.enteredUnits !== asked?.document?.enteredUnits ||
              (result.document?.enteredUnits !== undefined &&
                (result.document.enteredUnits !== true ||
                  result.enteredUnitsAvailable !== true ||
                  fieldType !== 'exactDecimal' ||
                  !(
                    stock === true ||
                    stock === 'withCost' ||
                    isStaffStockReceipt(stock)
                  ))) ||
              result.document?.progressBaseUnit !==
                asked?.document?.progressBaseUnit ||
              (result.document?.progressBaseUnit !== undefined &&
                (result.document.progressBaseUnit !== true ||
                  result.progressBaseUnitAvailable !== true ||
                  !result.document.progressLabel ||
                  fieldType !== 'exactDecimal' ||
                  (stock !== 'supply' && stock !== 'demand'))) ||
              result.document?.progressRateLabel !==
                asked?.document?.progressRateLabel ||
              (result.document?.progressRateLabel !== undefined &&
                (result.progressRateAvailable !== true ||
                  !result.document.progressLabel ||
                  fieldType !== 'exactDecimal' ||
                  (stock !== 'supply' && stock !== 'demand'))) ||
              result.document?.progressLabel !==
                asked?.document?.progressLabel ||
              (result.document?.progressLabel !== undefined &&
                result.progressAvailable !== true) ||
              (isStaffStockReceipt(stock) &&
                (fieldType !== 'exactDecimal' ||
                  !headerReference ||
                  !result.document?.reference ||
                  result.document.progressLabel !== undefined)) ||
              (stock && result.stockAvailable !== true) ||
              ((stock === 'withCost' ||
                stock === 'demandAndTakeWithCost' ||
                stock === 'receiveAgainstSupplyWithCost') &&
                result.stockCostAvailable !== true) ||
              (isStaffStockPlan(stock) && !result.plans?.includes(stock)) ||
              (headerReference && result.headerReferenceAvailable !== true) ||
              (['headerReference', 'reference'] as const).some((role) => {
                const requested = asked?.document?.[role];
                const offered = result.document?.[role];
                return (
                  offered?.label !== requested?.label ||
                  offered?.target !== requested?.target ||
                  (requested !== undefined &&
                    result.referenceChoices?.filter(
                      (choice) => choice.target === requested.target,
                    ).length !== 1)
                );
              }) ||
              (result.document?.columns?.length ?? 0) !== columns.length ||
              columns.some(
                (column, index) =>
                  column.label !== result.document?.columns?.[index]?.label ||
                  column.format !== result.document?.columns?.[index]?.format,
              ) ||
              result.document?.linesLabel !== asked?.document?.linesLabel ||
              result.document?.valueLabel !== asked?.document?.valueLabel ||
              (result.document && result.label !== asked?.label.trim()))
          )
            return renderApplicationDiagnostic(409, {
              code: 'FIELD_PREVIEW_STALE',
            });
          // AI-NEW-RECORD-1: a proposal has no Save, whatever the gateway
          // offers. Only the person's own Preview of the form brings one.
          const proposed = reads.preview?.proposed;
          const draft =
            result.status === 'preview' && !proposed ? result.draft : undefined;
          const propose =
            result.status === 'ready' ? result.propose : undefined;
          const ask = reads.ask;
          if (ask) {
            if (!propose)
              return renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              });
            askAssistant = () => propose(ask.request);
          }
          const own =
            reads.preview?.refund ||
            reads.preview?.role ||
            reads.preview?.approval ||
            reads.preview?.design;
          const save = own ? undefined : reads.preview?.save;
          const review = own ? undefined : reads.preview?.review;
          if (review !== undefined) {
            const submit = draft?.submit;
            if (!submit || save !== undefined)
              return renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              });
            writeDraft = () => submit(review);
          } else if (save !== undefined) {
            if (!draft)
              return renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              });
            writeDraft = () => draft.save(save);
          }
          // BUILDER-SUPPLIER-REOPEN-UI-1: never on a submitted request.
          const savedPayable = asked ? undefined : savedPayablePrefill(result);
          data = {
            ...data,
            fieldPreview: {
              back: link,
              base,
              ...(gateways.customizePage && { page: true as const }),
              ...(gateways.customizePage && {
                pickChoice: pickChoiceFor(
                  (await gateways.dailyStock?.shown(view as never)) ?? null,
                ),
              }),
              entityLabel: result.entityLabel,
              ...((proposed || asked?.assisted) && {
                assisted: true as const,
              }),
              ...((propose || proposed) && {
                assistant: {
                  ...(ask && { request: ask.request }),
                  ...(proposed && {
                    request: proposed.request,
                    proposed: true as const,
                  }),
                },
              }),
              ...(result.status === 'preview' &&
                result.stockAvailable === true && {
                  stockAvailable: true as const,
                  ...(result.plans && { plans: result.plans }),
                  ...(result.stockCostAvailable === true && {
                    stockCostAvailable: true as const,
                    ...(result.costSourceMissing === true && {
                      costSourceMissing: true as const,
                    }),
                  }),
                  ...(result.recordCostAvailable === true && {
                    recordCostAvailable: true as const,
                  }),
                }),
              ...(result.referenceChoices && {
                referenceChoices: result.referenceChoices,
              }),
              fieldType,
              ...(result.chargeChoices && {
                chargeChoices: result.chargeChoices,
              }),
              ...(charge &&
                asked && {
                  charge,
                  label: asked.label,
                }),
              ...(result.bookingOffered && { bookingOffered: true as const }),
              ...(asked?.booking && {
                booking: asked.booking,
                label: asked.label,
              }),
              ...(result.chainChoices && {
                chainChoices: result.chainChoices,
              }),
              ...(asked?.chain && {
                chain: asked.chain,
                label: asked.label,
              }),
              ...(result.payableChoices && {
                payableChoices: result.payableChoices,
              }),
              ...(asked?.payable && {
                payable: asked.payable,
                label: asked.label,
              }),
              ...(savedPayable && { savedPayable }),
              ...(result.additionOffers && {
                additionOffers: result.additionOffers,
              }),
              ...(additions
                ? { additions, label: asked!.label }
                : !asked &&
                  result.status === 'ready' &&
                  result.savedAdditions && {
                    savedAdditions: result.savedAdditions,
                  }),
              ...(result.activationGiveUps && {
                activationGiveUps: result.activationGiveUps,
              }),
              ...(result.receiptChoices && {
                receiptChoices: result.receiptChoices,
              }),
              ...(asked?.receipt && {
                receipt: asked.receipt,
                label: asked.label,
              }),
              ...(asked?.document && {
                document: asked.document,
                label: asked.label,
              }),
              ...(result.status === 'preview' ? { label: result.label } : {}),
              ...(draft &&
                asked &&
                !writeDraft && {
                  offer: { token: draft.token, label: asked.label },
                }),
              ...(result.starter && { starter: result.starter }),
              ...(step && {
                starterRequest: step,
                ...(result.status === 'invalid' &&
                  result.starterRefusal !== undefined && {
                    starterRefusal: result.starterRefusal,
                  }),
              }),
              invalid: result.status === 'invalid',
            },
          };
          if (result.status === 'invalid') statusCode = 422;
        }
        // BUILDER-REFUND-SCREEN-1: the refund is rebuilt by its provider for
        // this record's active Builder pair, after the record read and the
        // stale-page check above. Only its own token can save it.
        const refundRequest = reads.preview?.refund;
        if (
          gateways.refundDraft &&
          data.status === 'READY' &&
          data.fieldPreview &&
          (!reads.preview || refundRequest)
        ) {
          const shown = await gateways.refundDraft(
            view,
            {
              recordSurfaceId: pair.record.surfaceId,
              builderSurfaceId: pair.builder.surfaceId,
              queryId: binding.query.queryId,
              entityId: record.entityId,
            },
            refundRequest,
          );
          if (refundRequest) {
            if (
              !shown ||
              (shown.status === 'preview' &&
                (shown.refund.credit !== refundRequest.credit ||
                  shown.refund.label !== refundRequest.label ||
                  shown.refund.applicationLabel !==
                    refundRequest.applicationLabel ||
                  shown.refund.prefix !== refundRequest.prefix ||
                  shown.refund.heldFor !== refundRequest.heldFor))
            )
              return renderApplicationDiagnostic(409, {
                code: 'FIELD_PREVIEW_STALE',
              });
            const refundSave = reads.preview?.save;
            const refundReview = reads.preview?.review;
            const refundDraft =
              shown.status === 'preview' ? shown.draft : undefined;
            // BUILDER-REFUND-SUBMIT-1: only the refund's own review token,
            // checked again against this request's rebuilt refund, submits.
            const submitRefund = refundDraft?.submit;
            if (refundReview !== undefined) {
              if (!submitRefund || refundSave !== undefined)
                return renderApplicationDiagnostic(403, {
                  code: 'OPERATION_PERMISSION_DENIED',
                });
              writeDraft = () => submitRefund(refundReview);
            } else if (refundSave !== undefined) {
              if (!refundDraft)
                return renderApplicationDiagnostic(403, {
                  code: 'OPERATION_PERMISSION_DENIED',
                });
              writeDraft = () => refundDraft.save(refundSave);
            }
            data = {
              ...data,
              fieldPreview: {
                ...data.fieldPreview,
                invalid: shown.status === 'invalid',
                refund: {
                  choices: shown.choices,
                  ...(shown.heldTargets && { heldTargets: shown.heldTargets }),
                  request: refundRequest,
                  ...(shown.status === 'preview' && { terms: shown.refund }),
                  ...(refundDraft &&
                    refundSave === undefined &&
                    refundReview === undefined && {
                      offer: refundDraft.token,
                    }),
                },
              },
            };
            statusCode = shown.status === 'invalid' ? 422 : statusCode;
          } else if (shown?.choices.length) {
            data = {
              ...data,
              fieldPreview: {
                ...data.fieldPreview,
                refund: {
                  choices: shown.choices,
                  ...(shown.heldTargets && { heldTargets: shown.heldTargets }),
                  ...(shown.status === 'ready' &&
                    shown.saved && { saved: shown.saved }),
                },
              },
            };
          }
        }
        // ROLE-PUBLISH-SIGNED-1: a role is rebuilt by its provider for this
        // record's active Builder pair. Only its own token can save it.
        const roleRequest = reads.preview?.role;
        if (
          gateways.roleDraft &&
          data.status === 'READY' &&
          data.fieldPreview &&
          (!reads.preview || roleRequest)
        ) {
          const shown = await gateways.roleDraft(
            view,
            {
              recordSurfaceId: pair.record.surfaceId,
              builderSurfaceId: pair.builder.surfaceId,
              queryId: binding.query.queryId,
              entityId: record.entityId,
            },
            roleRequest,
          );
          if (roleRequest) {
            if (
              !shown ||
              (shown.status === 'preview' &&
                (shown.role.label !== roleRequest.label ||
                  (shown.role.sharedNames?.on === true) !==
                    (roleRequest.sharedNames === true) ||
                  JSON.stringify(
                    (shown.role.ticks ?? []).map(({ tick }) => tick).sort(),
                  ) !== JSON.stringify([...(roleRequest.ticks ?? [])].sort()) ||
                  JSON.stringify(
                    shown.role.permissions.map((p) => p.permissionId),
                  ) !== JSON.stringify([...roleRequest.permissionIds].sort())))
            )
              return renderApplicationDiagnostic(409, {
                code: 'FIELD_PREVIEW_STALE',
              });
            const roleSave = reads.preview?.save;
            const roleReview = reads.preview?.review;
            const roleDraft =
              shown.status === 'preview' ? shown.draft : undefined;
            const submitRole = roleDraft?.submit;
            if (roleReview !== undefined) {
              if (!submitRole || roleSave !== undefined)
                return renderApplicationDiagnostic(403, {
                  code: 'OPERATION_PERMISSION_DENIED',
                });
              writeDraft = () => submitRole(roleReview);
            } else if (roleSave !== undefined) {
              if (!roleDraft)
                return renderApplicationDiagnostic(403, {
                  code: 'OPERATION_PERMISSION_DENIED',
                });
              writeDraft = () => roleDraft.save(roleSave);
            }
            data = {
              ...data,
              fieldPreview: {
                ...data.fieldPreview,
                invalid: shown.status === 'invalid',
                role: {
                  choices: shown.choices,
                  ...(shown.unread?.length && { unread: shown.unread }),
                  ticksOpen: shown.ticksOpen === true,
                  ...(shown.ticksOffered && {
                    ticksOffered: shown.ticksOffered,
                  }),
                  anyTicked: shown.anyTicked === true,
                  ownFields: shown.ownFields ?? null,
                  ...(shown.waiting?.length && { waiting: shown.waiting }),
                  request: roleRequest,
                  ...(shown.status === 'preview' && { terms: shown.role }),
                  ...(roleDraft &&
                    roleSave === undefined &&
                    roleReview === undefined && {
                      offer: roleDraft.token,
                    }),
                },
              },
            };
            statusCode = shown.status === 'invalid' ? 422 : statusCode;
          } else if (shown?.choices.length) {
            data = {
              ...data,
              fieldPreview: {
                ...data.fieldPreview,
                role: {
                  choices: shown.choices,
                  ticksOpen: shown.ticksOpen === true,
                  ...(shown.ticksOffered && {
                    ticksOffered: shown.ticksOffered,
                  }),
                  anyTicked: shown.anyTicked === true,
                  ownFields: shown.ownFields ?? null,
                  ...(shown.waiting?.length && { waiting: shown.waiting }),
                  ...(shown.unread?.length && { unread: shown.unread }),
                  ...(shown.status === 'ready' &&
                    shown.saved && { saved: shown.saved }),
                },
              },
            };
          }
        }
        // APPROVAL-FORM-1: the approval of a move is rebuilt by its provider
        // for this record's active Builder pair. Only its own token saves it.
        const approvalRequest = reads.preview?.approval;
        if (
          gateways.approvalDraft &&
          data.status === 'READY' &&
          data.fieldPreview &&
          (!reads.preview || approvalRequest)
        ) {
          const shown = await gateways.approvalDraft(
            view,
            {
              recordSurfaceId: pair.record.surfaceId,
              builderSurfaceId: pair.builder.surfaceId,
              queryId: binding.query.queryId,
              entityId: record.entityId,
            },
            approvalRequest,
          );
          // The settings shown and saved are the ones the change stores.
          if (
            approvalRequest &&
            (!shown ||
              shown.status === 'ready' ||
              (shown.status === 'preview' &&
                !sameApproval(shown.stored, approvalRequest)))
          )
            return renderApplicationDiagnostic(409, {
              code: 'FIELD_PREVIEW_STALE',
            });
          const approvalSave = approvalRequest && reads.preview?.save;
          const approvalReview = approvalRequest && reads.preview?.review;
          if (approvalReview !== undefined) {
            const submitApproval =
              shown?.status === 'preview' ? shown.draft.submit : undefined;
            if (!submitApproval || approvalSave !== undefined)
              return renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              });
            writeDraft = () => submitApproval(approvalReview);
          } else if (approvalSave !== undefined) {
            if (shown?.status !== 'preview')
              return renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              });
            const { draft } = shown;
            writeDraft = () => draft.save(approvalSave);
          }
          if (shown)
            data = {
              ...data,
              fieldPreview: {
                ...data.fieldPreview,
                approval: {
                  types: shown.types,
                  roles: shown.roles,
                  ...(approvalRequest && { request: approvalRequest }),
                  ...(shown.status === 'ready' &&
                    shown.saved && { saved: shown.saved }),
                  ...(shown.status === 'invalid' && { refusal: shown.refusal }),
                  ...(shown.stockQuestion && {
                    stockQuestion: shown.stockQuestion,
                  }),
                  ...(shown.status === 'preview' && {
                    sentences: shown.sentences,
                    ...(approvalSave === undefined &&
                      approvalReview === undefined && {
                        offer: shown.draft.token,
                      }),
                  }),
                },
              },
            };
          if (shown?.status === 'invalid') statusCode = 422;
        }
        // RENTAL-FORMS-1: the two forms are rebuilt by their provider for
        // this record's active Builder pair. Only its own token can save.
        const designRequest = reads.preview?.design;
        if (
          gateways.designDraft &&
          data.status === 'READY' &&
          data.fieldPreview &&
          (!reads.preview || designRequest)
        ) {
          const shown = await gateways.designDraft(
            view,
            {
              recordSurfaceId: pair.record.surfaceId,
              builderSurfaceId: pair.builder.surfaceId,
              queryId: binding.query.queryId,
              entityId: record.entityId,
            },
            designRequest,
          );
          if (
            designRequest &&
            (!shown ||
              shown.status === 'ready' ||
              (shown.status === 'preview' &&
                JSON.stringify(shown.request) !==
                  JSON.stringify(designRequest)))
          )
            return renderApplicationDiagnostic(409, {
              code: 'FIELD_PREVIEW_STALE',
            });
          const draft = shown?.status === 'preview' ? shown.draft : undefined;
          const designSave = designRequest && reads.preview?.save;
          const designReview = designRequest && reads.preview?.review;
          const submitDesign = draft?.submit;
          if (designReview !== undefined) {
            if (!submitDesign)
              return renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              });
            writeDraft = () => submitDesign(designReview);
          } else if (designSave !== undefined) {
            if (!draft)
              return renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              });
            writeDraft = () => draft.save(designSave);
          }
          if (shown)
            data = {
              ...data,
              fieldPreview: {
                ...data.fieldPreview,
                ...(designRequest && { invalid: shown.status === 'invalid' }),
                design: {
                  offers: shown.offers,
                  ...(designRequest && { request: designRequest }),
                  ...(shown.status === 'preview' && {
                    sentences: shown.sentences,
                  }),
                  ...(shown.status === 'invalid' && {
                    refusal: shown.message,
                  }),
                  ...(draft &&
                    designSave === undefined &&
                    designReview === undefined && { offer: draft.token }),
                },
              },
            };
          if (shown?.status === 'invalid') statusCode = 422;
        }
      } else if ((await gateways.fieldPreview(view))?.status === 'eligible') {
        data = { ...data, customizeHref: link };
      }
    }
    if (building && (data.status !== 'READY' || !data.fieldPreview))
      return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  }
  if (data.status === 'READY' && selection.selected.list && reportCompany) {
    const reportLinks: string[] = [];
    for (const s of selection.surfaces) {
      if (
        s.lifecycle === 'active' &&
        s.report?.body.source.listSurfaceId === selection.selected.surfaceId &&
        (await gateways.queryGateway.previewReport(
          view,
          reportQueryId(s.report.reportId),
          reportCompany,
        ))
      )
        reportLinks.push(s.surfaceId);
    }
    if (reportLinks.length) data = { ...data, reportLinks, reportCompany };
  }
  // IMPORT-FILE-1: beside New, for the record type's own list.
  if (
    (data.status === 'READY' || data.status === 'EMPTY') &&
    gateways.fileImport &&
    selection.selected.surfaceRole === 'list'
  ) {
    const company =
      legalEntitySelection.length === 1
        ? legalEntitySelection[0]
        : workspaceContext?.selectedRecordId;
    const target =
      company &&
      fileImportTarget(view, selection, binding.query.queryId, company);
    if (target && gateways.fileImport.supports(view, target))
      data = {
        ...data,
        fileImportHref: fileImportHref(selection.selected, target.company),
      };
  }
  // Finish every page read and check the policy epoch before the writer
  // rechecks the live release and author grant in its own transaction.
  await reads?.finishReads();
  if (
    askAssistant &&
    reads?.ask &&
    data.status === 'READY' &&
    data.fieldPreview
  ) {
    const answer = await askAssistant();
    if (answer.status === 'proposed')
      reads.ask.proposed({
        label: answer.label,
        fieldType: answer.fieldType,
        document: answer.document,
      });
    else {
      data = {
        ...data,
        fieldPreview: {
          ...data.fieldPreview,
          assistant: {
            request: reads.ask.request,
            refusal: answer.status,
          },
        },
      };
      statusCode = answer.status === 'unavailable' ? 503 : 422;
    }
  }
  if (
    writeDraft &&
    reads?.preview &&
    data.status === 'READY' &&
    data.fieldPreview
  ) {
    const result = await writeDraft();
    const outcome = typeof result === 'string' ? result : result.status;
    if (outcome === 'stale')
      return renderApplicationDiagnostic(409, { code: 'FIELD_PREVIEW_STALE' });
    if (typeof result === 'object' && result.status === 'notSent') {
      // Review r2 R4: nothing was sent; the author reads why on this page.
      // FIELD-ID-CHOICE-1 (review F4): a save refused with the label-key
      // sentence (nothing saved) is shown the same way.
      if (
        reads.preview.review === undefined &&
        reads.preview.save === undefined
      )
        return renderApplicationDiagnostic(403, {
          code: 'OPERATION_PERMISSION_DENIED',
        });
      data = {
        ...data,
        fieldPreview: {
          ...data.fieldPreview,
          reviewRefusal: result.message,
          saveRefused: reads.preview.review === undefined,
        },
      };
      statusCode = 409;
    } else if (
      (outcome !== 'saved' &&
        outcome !== 'reused' &&
        outcome !== 'submitted') ||
      (outcome === 'submitted') !== (reads.preview.review !== undefined)
    )
      return renderApplicationDiagnostic(403, {
        code: 'OPERATION_PERMISSION_DENIED',
      });
    else
      data = {
        ...data,
        fieldPreview: {
          ...data.fieldPreview,
          outcome,
          ...(typeof result === 'object' &&
            'reviewToken' in result && {
              reviewOffer: {
                token: result.reviewToken,
                label: reads.preview.label,
              },
            }),
          ...(typeof result === 'object' &&
            'withheld' in result && { reviewWithheld: result.withheld }),
        },
      };
  }
  return renderSelectedSurface(
    view,
    selection,
    data,
    feedback,
    offeredOperations,
    statusCode,
    legalEntitySelection,
    workspaceContext,
    queryParameterValues,
    binding.relationInputs,
    relationPickers,
    formReferences,
  );
}

/** STARTER-INSTALL-1: Today's link to the Builder that installs a starter. */
async function starterInvitation(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  now: Date,
): Promise<StarterInvitation | undefined> {
  const invite = await gateways.starterInvite!(
    view,
    surfaces[0]!.surfaceId.split(':')[0]!,
  );
  if (!invite) return undefined;
  const of = surfaces.filter(
    (surface) =>
      surface.lifecycle === 'active' &&
      (surface.archetype === 'builder' ||
        ['list', 'record', 'form'].includes(surface.surfaceRole ?? '')) &&
      readCompiledSurfaceDataBinding(view, surface).query.sourceEntityId ===
        invite.on,
  );
  const builder = of.find((surface) => surface.archetype === 'builder');
  const list = of.find((surface) => surface.surfaceRole === 'list');
  const form = of.find((surface) => surface.surfaceRole === 'form');
  if (!builder || !list) return undefined;
  const { label, live, total } = invite;
  const record = await firstListRecord(view, list, gateways.queryGateway, now);
  const context = { view, legalEntitySelection: [] };
  if (record)
    return {
      label,
      live,
      total,
      href: surfaceHref(builder, record, false, context),
    };
  return form
    ? {
        label,
        live,
        total,
        href: surfaceHref(form, undefined, false, context),
        first: form.label.replace(/ form$/iu, '').toLowerCase(),
      }
    : undefined;
}

export async function offeredSurfaceOperations(
  view: RuntimeViewContract.RequestRuntimeView,
  operations: CompiledSurfaceDataBinding['operations'],
  surface: CompiledSurfaceDefinition,
  gateway: Pick<SemanticOperationGateway, 'previewTaskEligibility'>,
  legalEntitySelection: readonly string[],
  previewListCreate = false,
): Promise<CompiledSurfaceDataBinding['operations']> {
  // Payment applications require the balance picker and a signed review.
  operations = operations.filter((operation) => !operation.paymentApplication);
  const presentation = surface.composition?.presentation;
  const previewTransitions =
    surface.surfaceRole === 'record' &&
    (presentation?.progression ||
      presentation?.recordActions === 'progressive');
  const needsPreview = (
    operation: CompiledSurfaceDataBinding['operations'][number],
  ) =>
    operation.roleRestricted ||
    (previewListCreate && operation.intent === 'create') ||
    Boolean(previewTransitions && operation.transition);
  if (!operations.some(needsPreview)) return operations;
  const company =
    legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null;
  const decisions = await Promise.all(
    operations.map(async (operation) => {
      if (!needsPreview(operation)) return operation;
      try {
        return (await gateway.previewTaskEligibility(
          view,
          [operation.operationId],
          company,
        )) === 'eligible'
          ? operation
          : null;
      } catch {
        return null;
      }
    }),
  );
  return decisions.filter((operation) => operation !== null);
}

/**
 * A Record form's references (`surface.form`): each field's choices read
 * through its declared list query for this request, labelled by the declared
 * label field and sorted by it. A read the gateway refuses, or one that does
 * not fit a single page, leaves the field `unavailable`: it keeps its plain
 * control, so the stored id is never lost or replaced by a partial choice.
 */
async function loadFormReferences(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  queryGateway: SemanticQueryGateway,
): Promise<Readonly<Record<string, SurfaceFormReferenceChoices>> | null> {
  if (surface.surfaceRole !== 'form' || !surface.form?.references) return null;
  const unavailable = Object.freeze({ status: 'unavailable' as const });
  const choices = await Promise.all(
    surface.form.references.map(async (reference) => {
      const query = registeredSemanticQueryFromPinnedView(
        view,
        reference.query.targetId,
      );
      if (!query || query.queryType !== 'list' || query.legalEntityScope)
        return [reference.field, unavailable] as const;
      try {
        const result = await queryGateway.invoke(
          view,
          {
            arguments: {
              includeArchived: false,
              list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: query.maximumResultCount,
                relationLabels: [],
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
              },
            },
            queryId: query.queryId,
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          },
          { acceptNamesOnly: true },
        );
        if (result.outcome !== 'exact')
          return [reference.field, unavailable] as const;
        const shared = requireSharedListResult(result);
        if (shared.listCoverage.hasMore)
          return [reference.field, unavailable] as const;
        const labelFieldId = reference.labelField.targetId;
        if (!labelShown(shared.records, labelFieldId))
          return [reference.field, unavailable] as const;
        const options = shared.records
          .map((record) => {
            const label = labelOrName(
              view.projections.query.payload,
              record,
              labelFieldId,
              record.displayValues?.[labelFieldId] ??
                record.values[labelFieldId] ??
                null,
            );
            return Object.freeze({
              label:
                typeof label === 'string' && label.trim() !== ''
                  ? label
                  : shortIdentity(record.recordId),
              recordId: record.recordId,
            });
          })
          .sort((left, right) => left.label.localeCompare(right.label));
        return [
          reference.field,
          Object.freeze({
            options: Object.freeze(options),
            status: 'ready' as const,
          }),
        ] as const;
      } catch {
        return [reference.field, unavailable] as const;
      }
    }),
  );
  return Object.freeze(Object.fromEntries(choices));
}

/**
 * What current policy withheld from a List whose figures are supplementary:
 * its progress (and so its supply, which extends it), or its supply alone.
 */
interface WithheldFigures {
  /** The label queries whose names are withheld (SHARED-LISTS-2). */
  readonly labels: ReadonlySet<string>;
  readonly progress: string | null;
  readonly supply: string | null;
}

/**
 * What is withheld after one more refusal, or `null` when the refusal names
 * nothing the List can be read without -- its own query, or figures that are
 * its purpose -- and must stand. A name is withheld before the first read;
 * one refused only by the read itself is withheld here.
 */
function withholding(
  list: SurfaceList,
  withheld: WithheldFigures,
  error: unknown,
  queryId: string,
): WithheldFigures | null {
  if (
    error instanceof SemanticQueryPolicyDeniedError &&
    error.queryId !== queryId &&
    !withheld.labels.has(error.queryId) &&
    list.columns.some(
      (column) => column.reference?.query.targetId === error.queryId,
    )
  )
    return {
      ...withheld,
      labels: new Set([...withheld.labels, error.queryId]),
    };
  if (withheld.progress !== null) return null;
  const progress = withheldProgressQuery(list, error);
  if (progress !== null) return { ...withheld, progress };
  const supply =
    withheld.supply === null ? withheldSupplyQuery(list, error) : null;
  return supply === null ? null : { ...withheld, supply };
}

/** Whether a view can be read with what is withheld: never one needing it. */
function viewServes(
  list: SurfaceList,
  withheld: WithheldFigures,
  state: DeclaredListState,
  viewId: string | null,
  sorted = false,
): boolean {
  return !(
    needsWithheldName(list, state, viewId, withheld.labels, sorted) ||
    (withheld.progress !== null && viewNeedsProgress(list, viewId)) ||
    (withheld.supply !== null && viewNeedsSupply(list, viewId))
  );
}

/** The request options that leave out what is withheld. */
function withoutWithheld(withheld: WithheldFigures) {
  return {
    withoutLabels: withheld.labels,
    ...(withheld.progress !== null ? { withoutProgress: true } : {}),
    ...(withheld.supply !== null ? { withoutSupply: true } : {}),
  };
}

/** What the rendered List says it reads without. */
function withheldRenderData(withheld: WithheldFigures) {
  return {
    ...(withheld.labels.size === 0 ? {} : { labelsWithheld: withheld.labels }),
    ...(withheld.progress === null
      ? {}
      : { progressWithheld: withheld.progress }),
    ...(withheld.supply === null ? {} : { supplyWithheld: withheld.supply }),
  };
}

/**
 * A declared List's page, plus a server count for every saved view under the
 * same search and filters. A page number past the end is answered with the
 * last page rather than an empty window that claims records exist. A view
 * count that cannot be read is omitted, never guessed.
 *
 * A List whose progress is supplementary (`whenDenied: 'omit'`) is read
 * without it when current policy withholds either summed query: its figures
 * read "—", its other views still serve and count, and a view that keeps only
 * open rows -- which only the figures can judge -- is refused and uncounted.
 * Its supply (SUPPLY-WARNINGS) is withheld the same way, alone: the progress
 * still serves, and only the views that keep covered or short rows refuse.
 * A linked record's name the person may not read is not asked for: its column
 * says so, and a request that sorts, searches or narrows by it is refused.
 */
async function declaredListData(
  view: RuntimeViewContract.RequestRuntimeView,
  binding: CompiledSurfaceDataBinding,
  list: SurfaceList,
  state: DeclaredListState,
  url: URL,
  queryGateway: SemanticQueryGateway,
  now: Date,
  surfaceId: string,
  chargesSoFar?: ChargeSoFarGateway,
  documentSends?: DocumentSendGateway,
  documentEmails?: DocumentEmailGateway,
): Promise<SurfaceDataRenderState> {
  // MARK-SENT-1: only a list that shows the state of documents we send.
  const send = documentSends
    ? sendOperation(view, binding.query.sourceEntityId)?.documentSend
    : undefined;
  const sendable =
    send &&
    binding.query.queryType === 'list' &&
    binding.query.selections.some(
      ({ fieldId }) => fieldId === send.stateFieldId,
    )
      ? send
      : null;
  if (!sendable && state.sending) state = { ...state, sending: undefined };
  const scopeArguments = legalEntityScopeArguments(binding, url);
  const argumentsFor = (
    mode: 'count' | 'page',
    listState: DeclaredListState,
    withheld: WithheldFigures,
    viewId?: string | null,
    viewCounts?: Parameters<typeof declaredListArguments>[2]['viewCounts'],
  ) =>
    declaredListArguments(list, listState, {
      mode,
      now,
      ...(mode === 'page'
        ? { pageOffset: (listState.page - 1) * list.pageSize }
        : {}),
      queryId: binding.query.queryId,
      scopeArguments,
      ...(viewId === undefined ? {} : { viewId }),
      ...(viewCounts ? { viewCounts } : {}),
      ...withoutWithheld(withheld),
    });
  const readPage = (listState: DeclaredListState, withheld: WithheldFigures) =>
    queryGateway.invoke(view, {
      arguments: argumentsFor('page', listState, withheld),
      queryId: binding.query.queryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    });
  const viewCounts = async (withheld: WithheldFigures) => {
    const counts: Record<string, number> = {};
    const manifest = readCompiledSurfaceManifest(view);
    const launcher = landingSurface(
      manifest.navigation,
      manifest.surfaces,
    )?.launcher;
    const queues = queueCountsFor(view);
    const countedQueues = launcher
      ? countedQueueTileIds(launcher)
      : new Set<string>();
    const unfiltered =
      !state.search &&
      !state.includeArchived &&
      !state.sending &&
      Object.keys(state.filterValues).length === 0;
    const cachedViews = new Set<string>();
    for (const listView of list.views) {
      if (!viewServes(list, withheld, state, listView.viewId)) continue;
      const queue = unfiltered
        ? launcher?.tiles.find(
            (tile) =>
              countedQueues.has(tile.tileId) &&
              tile.surface === surfaceId &&
              tile.view === listView.viewId,
          )
        : undefined;
      const queueCount = queue ? queues?.get(queue.tileId) : undefined;
      if (queueCount === undefined) continue;
      // A withheld queue count stays unknown; it is not read a second time.
      cachedViews.add(listView.viewId);
      if (queueCount !== null) counts[listView.viewId] = queueCount;
    }
    const savedViews = list.views.filter(
      (candidate) =>
        candidate.layout &&
        !cachedViews.has(candidate.viewId) &&
        !needsWithheldName(
          list,
          state,
          candidate.viewId,
          withheld.labels,
          false,
        ),
    );
    if (savedViews.length > 0) {
      try {
        const groups = savedViews.map((candidate) => ({
          viewId: candidate.viewId,
          filters: declaredViewFilters(list, state, candidate, true),
          ...(declaredViewerFilters(candidate).length > 0
            ? { viewerFilters: declaredViewerFilters(candidate) }
            : {}),
          ...(candidate.linked
            ? { linkedFilters: declaredLinkedFilters(list, candidate) }
            : {}),
        }));
        const args = argumentsFor(
          'count',
          { ...state, filterValues: {} },
          withheld,
          null,
          groups,
        );
        const counted = await loadDeclaredListCounts(
          view,
          queryGateway,
          binding.query.queryId,
          args,
        );
        for (const count of counted?.viewCounts ?? [])
          counts[count.viewId] = count.totalCount;
      } catch {
        // An unavailable batch leaves the tabs navigable, without a guessed count.
      }
    }
    for (const listView of list.views) {
      // A view needing withheld figures is never counted without them: its
      // tab shows no count, and its own page refuses.
      if (
        listView.layout ||
        cachedViews.has(listView.viewId) ||
        !viewServes(list, withheld, state, listView.viewId)
      )
        continue;
      try {
        const args = argumentsFor('count', state, withheld, listView.viewId);
        const counted = await loadDeclaredListCounts(
          view,
          queryGateway,
          binding.query.queryId,
          args,
        );
        if (counted) counts[listView.viewId] = counted.totalCount;
      } catch {
        // Omitted: the tab still navigates, and its own page reports its count.
      }
    }
    return counts;
  };
  let withheld: WithheldFigures = {
    labels: await withheldListNames(
      view,
      queryGateway,
      list,
      legalEntitySelectionForSurface(binding, url),
    ),
    progress: null,
    supply: null,
  };
  let result: SemanticQueryResultEnvelope | undefined;
  while (result === undefined) {
    if (!viewServes(list, withheld, state, state.viewId, true))
      return {
        code: 'QUERY_PERMISSION_DENIED',
        declaredList: {
          counts: await viewCounts(withheld),
          now,
          ...withheldRenderData(withheld),
          state,
        },
        status: 'DIAGNOSTIC',
      };
    try {
      result = await readPage(state, withheld);
    } catch (error) {
      const next = withholding(list, withheld, error, binding.query.queryId);
      if (next === null) throw error;
      withheld = next;
    }
  }
  const coverage = result.listCoverage;
  if (
    coverage &&
    coverage.returnedCount === 0 &&
    coverage.totalCount > 0 &&
    coverage.pageOffset > 0
  ) {
    const lastPage = Math.ceil(coverage.totalCount / list.pageSize);
    state = { ...state, page: lastPage };
    result = await readPage(state, withheld);
  }
  const counts = await viewCounts(withheld);
  const data = dataState(result);
  return data.status === 'READY'
    ? {
        ...data,
        declaredList: {
          counts,
          now,
          ...withheldRenderData(withheld),
          ...(sendable && documentSends
            ? {
                sending: await listSending(
                  view,
                  documentSends,
                  sendable,
                  result.records,
                  legalEntitySelectionForSurface(binding, url),
                  state.sending === 'notSent',
                  () =>
                    loadDeclaredListCounts(
                      view,
                      queryGateway,
                      binding.query.queryId,
                      argumentsFor(
                        'count',
                        { ...state, ...NOT_SENT_STATE },
                        withheld,
                      ),
                    ).then((counted) => counted?.totalCount ?? null),
                  await listReminders(
                    view,
                    documentEmails,
                    queryGateway,
                    binding,
                    surfaceId,
                    legalEntitySelectionForSurface(binding, url),
                  ),
                ),
              }
            : {}),
          ...(await runningCharges(
            view,
            binding,
            list,
            state.viewId,
            result,
            url,
            chargesSoFar,
          )),
          ...(await listTotals(
            view,
            binding,
            orderedColumns(list, state.viewId),
            result.records,
            url,
            queryGateway,
          )),
          state,
        },
      }
    : data;
}

/** SEND-MAIL-1: the link to the reminders of this type, or undefined. */
async function listReminders(
  view: RuntimeViewContract.RequestRuntimeView,
  documentEmails: DocumentEmailGateway | undefined,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  binding: CompiledSurfaceDataBinding,
  surfaceId: string,
  companies: readonly string[],
): Promise<ListSending['reminders']> {
  const email = documentEmailOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    binding.query.sourceEntityId,
  )?.documentEmail;
  const scope = binding.query.legalEntityScope?.operand.parameterId;
  const [company, ...others] = companies;
  if (
    !email?.reminders ||
    !documentEmails?.reminders ||
    !scope ||
    !company ||
    others.length
  )
    return undefined;
  return {
    href: remindersHref(surfaceId, scope, company),
    due: await (async () => {
      for await (const _ of readableReminders(
        view,
        queries,
        documentEmails.reminders!,
        email,
        company,
      ))
        return true;
      return false;
    })().catch(() => null),
  };
}

/** At most this many reminders are shown at once, the latest first. */
const REMINDERS_SHOWN = 25;
/** At most this many are looked at to find those a person may read. */
const REMINDERS_READ = 200;

/**
 * The reminders that are due, the latest first, each read under this person's
 * own rights: a document they may not read is no row and is not counted.
 */
async function* readableReminders(
  view: RuntimeViewContract.RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  reminders: NonNullable<DocumentEmailGateway['reminders']>,
  email: DocumentEmailBinding,
  company: string,
) {
  const query = registeredSemanticQueryFromPinnedView(
    view,
    email.entityId.replace(':entity.', ':query.') + '_get',
  );
  const scope = query?.legalEntityScope?.operand.parameterId;
  const link = email.customerRelationId;
  if (!query || !scope || !link) return;
  for (const due of await reminders(view, email, company, REMINDERS_READ)) {
    const record = (
      await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: due.recordId,
          [scope]: company,
          relationTargets: [link],
        },
      })
    ).records[0];
    if (record) yield { ...due, record, scope };
  }
}

/** SEND-MAIL-1: the page behind that link; null: this list has none. */
async function remindersPage(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  companies: readonly string[],
): Promise<SurfaceRuntimeResponse | null> {
  const { documentEmails } = gateways;
  const operation = documentEmailOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    binding.query.sourceEntityId,
  );
  const email = operation?.documentEmail;
  const listScope = binding.query.legalEntityScope?.operand.parameterId;
  const [company, ...others] = companies;
  const detail = findRelatedSurface(
    view,
    selection.selected,
    selection.surfaces,
    'record',
  );
  if (
    !email?.reminders ||
    !email.customerRelationId ||
    !documentEmails?.reminders ||
    !listScope ||
    !company ||
    others.length ||
    !detail
  )
    return null;
  const link = email.customerRelationId;
  const customerQuery = registeredSemanticQueryFromPinnedView(
    view,
    email.counterpartyEntityId.replace(':entity.', ':query.') + '_get',
  );
  const may = async (one: DocumentEmailOperation | null) =>
    one !== null &&
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [one.operationId],
      company,
    )) === 'eligible';
  const mayAsBefore = await may(operation);
  // ROLE-SEND-1: or by the tick of a role.
  const byRole =
    !mayAsBefore &&
    (await may(
      documentEmailOf(
        parsePinnedOperationCatalog(view.projections.operation.payload),
        email.entityId,
        true,
      ),
    ));
  const addressShown = await mayReadAddress(
    view,
    gateways.queryGateway,
    email,
    [company],
  );
  const rows: ReminderRow[] = [];
  let more = false;
  for await (const { recordId, days, late, record, scope } of readableReminders(
    view,
    gateways.queryGateway,
    documentEmails.reminders,
    email,
    company,
  )) {
    if (rows.length === REMINDERS_SHOWN) {
      more = true;
      break;
    }
    const customer = record.relationLabels?.[link];
    const customerScope = customerQuery?.legalEntityScope;
    const read =
      customer?.recordId && customerQuery
        ? await gateways.queryGateway
            .invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: customerQuery.queryId,
              arguments: {
                recordId: customer.recordId,
                ...(customerScope && {
                  [customerScope.operand.parameterId]:
                    customerScope.cardinality === 'exactlyOne'
                      ? company
                      : [company],
                }),
              },
            })
            .then(
              ({ records }) => records[0]?.values,
              () => undefined,
            )
        : undefined;
    const own = email.addressFieldId && read?.[email.addressFieldId];
    const name =
      email.counterpartyNameFieldId && read?.[email.counterpartyNameFieldId];
    const shown = (fieldId: string | undefined) => {
      const value = fieldId && record.values[fieldId];
      return fieldId && value
        ? displayFieldValue(view, record, fieldId, value)
        : '';
    };
    rows.push({
      name: shown(email.names.number) || 'Document',
      customer: typeof name === 'string' ? name : null,
      owed: shown(email.reminders.balanceFieldId),
      due: shown(email.reminders.dueDateFieldId),
      late,
      days,
      path: sentPath(detail.surfaceId, recordId, scope, company),
      revision: record.revision,
      noAddress:
        typeof own === 'string' && isEmailAddress(own.trim())
          ? null
          : !addressShown
            ? 'Its email address is not shown to you.'
            : 'No email address to fill in; you type it.',
      last: lastReminder(
        (await documentEmails.read(view, email, [company], [recordId])).get(
          recordId,
        ) ?? [],
      ),
    });
  }
  return {
    statusCode: 200,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reminders to send · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card">${renderReminders(
      {
        label: selection.selected.label,
        rows,
        more,
        back: `/?${new URLSearchParams({ surface: selection.selected.surfaceId, [listScope]: company }).toString()}`,
        may: mayAsBefore || byRole,
        sender: documentEmails.sender,
      },
    )}</main></body></html>`,
  };
}

/**
 * MARK-SENT-1: the list's own answer about sending. The count is of every
 * issued document of the company not marked as sent, whatever else the page is
 * narrowed by, because that is what its link opens. What cannot be read is
 * said, never guessed.
 */
async function listSending(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: DocumentSendGateway,
  send: Parameters<typeof sentTexts>[0],
  records: readonly SemanticRecordDto[],
  companies: readonly string[],
  active: boolean,
  count: () => Promise<number | null>,
  reminders: ListSending['reminders'],
): Promise<ListSending> {
  return {
    ...(reminders && { reminders }),
    active,
    after: send.stateFieldId,
    notSent: await count().catch(() => null),
    texts: await gateway(
      view,
      send.entityId,
      companies,
      records.map(({ recordId }) => recordId),
    ).then(
      (sends) => sentTexts(send, records, sends),
      () => null,
    ),
  };
}

export function documentSendPanel(input: {
  readonly state: SendingState;
  /** Null: what was recorded could not be read. */
  readonly sending: DocumentSending | null;
  readonly may: Readonly<Record<DocumentSendAction, boolean>>;
  readonly path: string;
  readonly revision: number;
  /** Today, and whether that is the company's own day: only then is it offered. */
  readonly today: SendingToday;
  /** The document's own date: it was not sent before that. */
  readonly documentDay: string | null;
  readonly print: { readonly href: string; readonly label: string } | null;
}): string {
  const { sending, state, today } = input;
  const section = (body: string) =>
    `<section class="panel" aria-label="Sent" data-document-sent="${escapeHtml(state)}"><h2>Sent</h2>${body}</section>`;
  if (state === 'draft' || state === 'unknown') return '';
  if (sending === null)
    return section(
      '<p>Whether this document was sent cannot be shown now. Try again.</p>',
    );
  const { sends } = sending;
  const now = standingSend(sends);
  if (state === 'void' && !sends.length) return '';
  const hidden = (action: DocumentSendAction) =>
    `<input type="hidden" name="sendAction" value="review"><input type="hidden" name="sendKind" value="${action}"><input type="hidden" name="expectedRevision" value="${String(input.revision)}">`;
  const fact = now
    ? `<p data-sent-fact>Sent on ${escapeHtml(now.sentOn)}, ${escapeHtml(howSent(now))}, to ${escapeHtml(sentTo(now))}. Recorded by ${escapeHtml(recordedBy(now.recordedBy))} on ${escapeHtml(now.recordedOn)}.</p>`
    : state === 'issued'
      ? sending.carriedIn
        ? `<p data-carried-in>${CARRIED_IN_SENDING}. If you send it again, you can record that here.</p>`
        : '<p data-not-sent><strong>Not sent yet.</strong> The app does not send it for you. Send it, then record it here.</p>'
      : '<p>Not sent.</p>';
  const voided =
    state === 'void' && now
      ? '<p data-void-after-send><strong>This document was voided after it was sent.</strong> Tell whoever received it.</p>'
      : '';
  const print =
    input.print && state === 'issued'
      ? `<p><a class="secondary-action" href="${escapeHtml(input.print.href)}">${escapeHtml(input.print.label)}</a></p>`
      : '';
  const mark =
    state === 'issued' && !now
      ? input.may.sent
        ? `<form method="post" action="${escapeHtml(input.path)}">${hidden('sent')}<div class="form-fields"><label><span>Sent on</span><input type="date" name="sentOn"${today.own ? ` value="${escapeHtml(today.day)}" max="${escapeHtml(today.day)}"` : ''}${input.documentDay ? ` min="${escapeHtml(input.documentDay)}"` : ''} required></label><label><span>How it was sent</span><select name="way" required><option value="">Choose</option>${Object.entries(
            DOCUMENT_SEND_WAYS,
          )
            .map(
              ([way, label]) =>
                `<option value="${way}">${escapeHtml(label)}</option>`,
            )
            .join(
              '',
            )}</select></label><label><span>Sent to</span><input name="sentTo" maxlength="${String(DOCUMENT_SEND_TO_MAXIMUM)}" autocomplete="off" required></label></div>${today.own ? '' : `<p data-no-calendar>This company’s own day is not known here (it may have no business calendar yet), so enter the day yourself. By UTC it is ${escapeHtml(today.day)} now; where you are it may be another day.</p>`}<button type="submit">${DOCUMENT_SEND_LABEL.sent}</button></form>`
        : '<p>Only somebody who may issue this document can record that it was sent.</p>'
      : '';
  const undo =
    now && input.may.notSent && !sendIsShown(now)
      ? `<p data-undo-withheld>${escapeHtml(DOCUMENT_SEND_REFUSALS['openItem.sendNotShown']!)}</p>`
      : now && input.may.notSent
        ? `<details><summary>${DOCUMENT_SEND_LABEL.notSent}</summary><form method="post" action="${escapeHtml(input.path)}">${hidden('notSent')}<input type="hidden" name="sendNo" value="${String(now.sendNo)}"><div class="form-fields"><label><span>Why it was not sent</span><input name="reason" maxlength="${String(DOCUMENT_SEND_REASON_MAXIMUM)}" autocomplete="off" required></label></div><button type="submit">Review ${DOCUMENT_SEND_LABEL.notSent.toLowerCase()}</button></form></details>`
        : '';
  const earlier = sends.filter((send) => send.withdrawn !== null);
  const history = earlier.length
    ? `<details><summary>Recorded earlier and taken back</summary><ul>${earlier
        .map(
          (send) =>
            `<li>${escapeHtml(`Sent on ${send.sentOn}, ${howSent(send)}, to ${sentTo(send)}, recorded by ${recordedBy(send.recordedBy)} on ${send.recordedOn}. Taken back by ${recordedBy(send.withdrawn!.recordedBy)} on ${send.withdrawn!.recordedOn}: ${send.withdrawn!.reason}`)}</li>`,
        )
        .join('')}</ul></details>`
    : '';
  return section(voided + fact + print + mark + undo + history);
}

/** MARK-SENT-1: "Sent" on the page of an issued document. */
async function documentSentPanel(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  url: URL,
): Promise<string> {
  const read = gateways.documentSends;
  const mark = sendOperation(view, record.entityId);
  const undo = sendOperation(view, record.entityId, 'notSent');
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  if (!read || !mark || !undo || !scope) return '';
  const state = sendingState(mark.documentSend, record);
  if (state === 'draft' || state === 'unknown') return '';
  const may = async (operationId: string) =>
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [operationId],
      company,
    )) === 'eligible';
  const print = surface.composition?.presentation?.print;
  const printUrl = new URL(url);
  printUrl.searchParams.set('print', 'document');
  return documentSendPanel({
    state,
    sending: await read(
      view,
      record.entityId,
      [company],
      [record.recordId],
    ).then(
      (sendings) => sendings.get(record.recordId) ?? NO_SENDING,
      () => null,
    ),
    documentDay: documentDay(mark.documentSend, record),
    may: {
      sent: await may(mark.operationId),
      notSent: await may(undo.operationId),
    },
    path: sentPath(surface.surfaceId, record.recordId, scope, company),
    revision: record.revision,
    today: await sendingToday(view, gateways, company),
    print: print
      ? { href: printUrl.pathname + printUrl.search, label: print.label }
      : null,
  });
}

/** MOVE-IN-BOOKS-1: what a place is called, and the places there are, as this
 * person's own reads show them. */
async function placesOf(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  relationId: string,
  company: string,
): Promise<RecordPickerEnumeration | null> {
  // A stock place is always a location (INVENTORY_STOCK_TRANSFER_ENGINE).
  const list = pickerListSurfaceFor(
    view,
    selection.surfaces,
    `${relationId.split(':')[0]!}:entity.location`,
  );
  const names =
    list &&
    (await recordPickerOptions(view, list, gateways.queryGateway, [company]));
  return names && !names.hasMore ? names : null;
}

async function placeChangePanel(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  selection: SelectedSurface,
): Promise<string> {
  const change = placeChangeOf(view, record.entityId);
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  if (
    !change ||
    !scope ||
    record.archived ||
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [change.operationId],
      company,
    )) !== 'eligible'
  )
    return '';
  const now = record.relationLabels?.[change.relationId];
  const names = await placesOf(
    view,
    gateways,
    selection,
    change.relationId,
    company,
  );
  return placePanel({
    label: linkName(selection.surfaces, change.relationId),
    now: now?.recordId
      ? {
          id: now.recordId,
          name:
            names?.options.find((one) => one.recordId === now.recordId)
              ?.label ?? NAME_NOT_SHOWN,
        }
      : null,
    places: names?.options ?? null,
    path: sentPath(
      selection.selected.surfaceId,
      record.recordId,
      scope,
      company,
    ),
    revision: record.revision,
  });
}

/** Reviewed with both places named, then confirmed. */
async function submitPlaceChange(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  selection: SelectedSurface,
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const surface = selection.selected;
  const change = placeChangeOf(view, detail.query.sourceEntityId);
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  const companies = legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const form = readPlaceForm(submission);
  if (
    !change ||
    !scope ||
    !company ||
    !recordId ||
    others.length ||
    !form ||
    surface.surfaceRole !== 'record'
  )
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const label = `Change ${linkName(selection.surfaces, change.relationId)}`;
  const path = sentPath(surface.surfaceId, recordId, scope, company);
  const input = {
    recordId,
    expectedRevision: form.expectedRevision,
    target: form.target,
  };
  try {
    if (form.confirm) {
      const operation = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((op) => op.operationId === change.operationId)!;
      const grant = submission.confirmationGrant ?? '';
      await gateways.operationMediation.resolveConfirmationGrant(view, grant);
      gateways.operationMediation.assertConfirmationGrant(
        view,
        operation,
        input,
        grant,
      );
      const result = await gateways.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: change.operationId,
          input,
          confirmationGrant: grant,
          idempotencyKey: randomUUID(),
        },
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      return result.outcome === 'succeeded'
        ? { statusCode: 303, location: path, html: '' }
        : operationDiagnostic('OPERATION_UNAVAILABLE', 503);
    }
    const read = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: detail.query.queryId,
      arguments: {
        recordId,
        [scope]: company,
        relationTargets: [change.relationId],
      },
    });
    const record = read.records.find((one) => one.recordId === recordId);
    const names = await placesOf(
      view,
      gateways,
      selection,
      change.relationId,
      company,
    );
    const nameOf = (id: string | null | undefined) =>
      names?.options.find((one) => one.recordId === id)?.label;
    const goes = nameOf(form.target);
    if (!record || !goes)
      return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
    const now = record.relationLabels?.[change.relationId]?.recordId;
    // LINK-SET-LATER S2: what customers hold and would stop working.
    const stops = await gateways.documents?.linkSetDisclosure?.(
      view,
      { surfaceId: surface.surfaceId, recordId, companyId: company },
      change.operationId,
    );
    return renderConfirmationTransition(
      surface,
      { label: label.toLowerCase(), capabilityId: null },
      {
        placeAction: 'confirm',
        expectedRevision: String(form.expectedRevision),
        newPlace: form.target,
      },
      await gateways.operationMediation.renderConfirmationGrant(
        view,
        gateways.operationMediation.issueOrdinaryGrant(
          view,
          change.operationId,
          input,
        ),
      ),
      path,
      {
        input,
        summary: `From ${now ? (nameOf(now) ?? NAME_NOT_SHOWN) : 'no place'} to ${goes}. No stock moves: its stock has to be there already.`,
        columns: [],
        rows: [],
      },
      false,
      stops?.sentence ?? undefined,
    );
  } catch (error) {
    const said = placeRefusal(error) ?? plainRefusalSentence(error);
    if (said)
      return {
        statusCode: 422,
        html: plainRefusalPage(`${label}: not done`, said, path),
      };
    const { code } = operationMessageRef(error);
    if (code === 'OPERATION_PERMISSION_DENIED')
      return operationDiagnostic(code, 403);
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    return operationDiagnostic(
      code === 'OPERATION_CONFIRMATION_STALE' ? code : 'OPERATION_UNAVAILABLE',
      422,
      error,
    );
  }
}

const sentPath = (
  surface: string,
  record: string,
  scope: string,
  company: string,
) =>
  '/?' + new URLSearchParams({ surface, record, [scope]: company }).toString();

interface SendingToday {
  readonly day: string;
  /** False: the company has no calendar, and this is the UTC day. */
  readonly own: boolean;
}

/** The company's day now, by its own calendar. */
export async function sendingToday(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'clock' | 'companyCivilDays'>,
  company: string,
): Promise<SendingToday> {
  const now = gateways.clock?.() ?? new Date();
  const days = await gateways
    .companyCivilDays?.(view, company, now, [0])
    .catch(() => undefined);
  const day = days?.get(0)?.day;
  return day
    ? { day, own: true }
    : { day: now.toISOString().slice(0, 10), own: false };
}

/**
 * MARK-SENT-1: review, then confirm. The write is the derived operation's,
 * through the same gateway, permission and single-use confirmation as Issue.
 */
async function submitDocumentSend(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const invalid = () => operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const denied = () => operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const stale = () => operationDiagnostic('OPERATION_CONFIRMATION_STALE', 422);
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  const companies = legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const action = submission.sendKind === 'notSent' ? 'notSent' : 'sent';
  const operation = sendOperation(view, detail.query.sourceEntityId, action);
  if (
    !operation ||
    !scope ||
    !company ||
    !recordId ||
    others.length ||
    surface.surfaceRole !== 'record'
  )
    return invalid();
  const path = sentPath(surface.surfaceId, recordId, scope, company);
  const refusedPage = (message: string): SurfaceRuntimeResponse => ({
    statusCode: 422,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not recorded · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card"><h1>Not recorded</h1><p role="alert">${escapeHtml(message)}</p><a class="secondary-action" href="${escapeHtml(path)}">Back to record</a></main></body></html>`,
  });
  let form = readSendForm(submission);
  if (!form) return refusedPage(DOCUMENT_SEND_REFUSALS['openItem.sendInput']!);
  const inputOf = ({
    expectedRevision,
    arguments: said,
  }: NonNullable<typeof form>) => ({
    recordId,
    expectedRevision,
    arguments: { ...said },
  });
  try {
    if (
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) !== 'eligible'
    )
      return denied();
    if (form.confirm) {
      const input = inputOf(form);
      const grant = submission.confirmationGrant ?? '';
      await gateways.operationMediation.resolveConfirmationGrant(view, grant);
      const releaseKey = gateways.operationMediation.assertConfirmationGrant(
        view,
        operation,
        input,
        grant,
      );
      if (!releaseKey) return stale();
      const result = await gateways.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: operation.operationId,
          input,
          confirmationGrant: grant,
          idempotencyKey: releaseKey,
        },
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      if (result.outcome !== 'succeeded')
        return operationDiagnostic('OPERATION_UNAVAILABLE', 503);
      return { statusCode: 303, location: path, html: '' };
    }
    const read = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: detail.query.queryId,
      arguments: { recordId, [scope]: company },
    });
    const record = read.records[0];
    if (read.outcome !== 'exact' || record?.recordId !== recordId)
      return denied();
    const state = sendingState(operation.documentSend, record);
    if (record.revision !== form.expectedRevision)
      return refusedPage(DOCUMENT_SEND_REFUSALS['openItem.recordChanged']!);
    if (action === 'sent' && state !== 'issued')
      return refusedPage(
        DOCUMENT_SEND_REFUSALS[
          state === 'void' ? 'openItem.sendVoid' : 'openItem.sendDraft'
        ]!,
      );
    // The database decides again behind the document's lock; saying it here
    // spares the person a confirmation that could only be refused.
    let standing: ShownDocumentSend | null = null;
    if (action === 'sent') {
      const { sentOn } = form.arguments;
      const dated = documentDay(operation.documentSend, record);
      if (dated && String(sentOn) < dated)
        return refusedPage(
          DOCUMENT_SEND_REFUSALS['openItem.sendBeforeDocument']!,
        );
      const today = await sendingToday(view, gateways, company);
      if (today.own && String(sentOn) > today.day)
        return refusedPage(DOCUMENT_SEND_REFUSALS['openItem.sendFuture']!);
    } else {
      const sendings = await gateways.documentSends?.(
        view,
        record.entityId,
        [company],
        [recordId],
      );
      const stands = standingSend(sendings?.get(recordId)?.sends ?? []);
      if (!stands)
        return refusedPage(DOCUMENT_SEND_REFUSALS['openItem.sendNone']!);
      if (!sendIsShown(stands))
        return refusedPage(DOCUMENT_SEND_REFUSALS['openItem.sendNotShown']!);
      standing = stands;
      form = takeBack(form, standing);
      if (!form)
        return refusedPage(DOCUMENT_SEND_REFUSALS['openItem.sendChanged']!);
    }
    const input = inputOf(form);
    const review = sendReview(form, standing);
    const confirmation =
      await gateways.operationMediation.renderConfirmationGrant(
        view,
        gateways.operationMediation.issueOrdinaryGrant(
          view,
          operation.operationId,
          input,
        ),
      );
    return renderConfirmationTransition(
      surface,
      {
        label: operation.label!.toLowerCase(),
        capabilityId: operation.effect.capability.targetId,
      },
      {
        sendAction: 'confirm',
        sendKind: action,
        expectedRevision: String(form.expectedRevision),
        ...Object.fromEntries(
          Object.entries(form.arguments).map(([name, value]) => [
            name,
            String(value),
          ]),
        ),
      },
      confirmation,
      path,
      {
        input,
        summary:
          action === 'sent'
            ? `Record that this ${entityLabel(surface).toLowerCase()} was sent? The app sends nothing itself.`
            : `Record that this ${entityLabel(surface).toLowerCase()} was not sent after all? What was recorded before stays in its history.`,
        columns: review.columns,
        rows: [review.row],
      },
    );
  } catch (error) {
    const refusal = personFacingRefusal(error);
    if (refusal) return refusedPage(refusal.sentence);
    const { code } = operationMessageRef(error);
    if (code === 'OPERATION_PERMISSION_DENIED') return denied();
    if (code === 'OPERATION_CONFIRMATION_STALE') return stale();
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    if (submission.sendAction !== 'confirm') return invalid();
    return operationDiagnostic('OPERATION_UNAVAILABLE', 503, error);
  }
}

/**
 * MONEY-ASKS-1: what its void said on a voided document's page, and on the
 * page of a record the work that a void left as not to be billed.
 */
async function itemVoidPanels(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
): Promise<string> {
  const read = gateways.itemVoids;
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  if (!read || !scope) return '';
  const own = voidOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    record.entityId,
  );
  let html = '';
  if (own && record.values[own.item.stateFieldId] === own.item.states.void) {
    const said = await read
      .said(view, record.entityId, [company], [record.recordId])
      .catch(() => null);
    html += said
      ? voidSaidPanel({
          said: said.get(record.recordId),
          mayBillAgain:
            !!own.again &&
            (await gateways.operationGateway.previewTaskEligibility(
              view,
              [own.again.operationId],
              company,
            )) === 'eligible',
          path: sentPath(surface.surfaceId, record.recordId, scope, company),
          revision: record.revision,
        })
      : '<section class="panel" aria-label="Void"><h2>Void</h2><p>Why this was voided cannot be shown now. Try again.</p></section>';
  }
  if (own && isHeldMoney(own.item))
    html += await read
      .heldAbove(view, company, record)
      .then(heldAbovePanel)
      .catch(() => heldAbovePanel(undefined));
  if (own?.item.credits)
    html += await read
      .freed(view, company, record.recordId)
      .then(creditFreedPanel)
      .catch(() => '');
  const letGo = await read.letGo(view, company, record).catch(() => undefined);
  return (
    html +
    letGoPanel(
      letGo,
      (one) => recordPageHref(view, surfaces, one, company) ?? null,
    )
  );
}

/** MONEY-ASKS-1: "Bill it again", reviewed and then confirmed, through the
 * same gateway, permission and single-use confirmation as the Void itself. */
async function submitBillAgain(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  const companies = legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const entityId = detail.query.sourceEntityId;
  const operation = voidOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    entityId,
  )?.again;
  const expectedRevision = Number(submission.expectedRevision);
  if (
    !operation ||
    !gateways.itemVoids ||
    !scope ||
    !company ||
    !recordId ||
    others.length ||
    surface.surfaceRole !== 'record' ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 1
  )
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const path = sentPath(surface.surfaceId, recordId, scope, company);
  const refusedPage = (message: string): SurfaceRuntimeResponse => ({
    statusCode: 422,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not changed · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card"><h1>Not changed</h1><p role="alert">${escapeHtml(message)}</p><a class="secondary-action" href="${escapeHtml(path)}">Back to record</a></main></body></html>`,
  });
  const answer = BillAgainArguments.safeParse({
    reason: submission[VOID_REASON_FIELD] ?? '',
  });
  if (!answer.success)
    return refusedPage(
      'Say in one line why it is billed after all, in plain text without hidden characters. Nothing was changed.',
    );
  const input = { recordId, expectedRevision, arguments: { ...answer.data } };
  try {
    if (
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) !== 'eligible'
    )
      return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
    if (submission.voidAction === 'confirm') {
      const grant = submission.confirmationGrant ?? '';
      await gateways.operationMediation.resolveConfirmationGrant(view, grant);
      const releaseKey = gateways.operationMediation.assertConfirmationGrant(
        view,
        operation,
        input,
        grant,
      );
      if (!releaseKey)
        return operationDiagnostic('OPERATION_CONFIRMATION_STALE', 422);
      const result = await gateways.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: operation.operationId,
          input,
          confirmationGrant: grant,
          idempotencyKey: releaseKey,
        },
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      return result.outcome === 'succeeded'
        ? { statusCode: 303, location: path, html: '' }
        : operationDiagnostic('OPERATION_UNAVAILABLE', 503);
    }
    const said = (
      await gateways.itemVoids.said(view, entityId, [company], [recordId])
    ).get(recordId);
    if (!isLetGo(said))
      return refusedPage(VOID_REFUSALS['openItem.billAgainNone']!);
    const due = await gateways.itemVoids.due(view, entityId, company, recordId);
    const grant = await gateways.operationMediation.renderConfirmationGrant(
      view,
      gateways.operationMediation.issueOrdinaryGrant(
        view,
        operation.operationId,
        input,
      ),
    );
    return renderConfirmationTransition(
      surface,
      {
        label: BILL_AGAIN_LABEL.toLowerCase(),
        capabilityId: operation.effect.capability.targetId,
      },
      {
        voidAction: 'confirm',
        expectedRevision: String(expectedRevision),
        [VOID_REASON_FIELD]: answer.data.reason,
      },
      grant,
      path,
      {
        input,
        summary: `The document stays voided. Its lines become due, and the next press of the billing button bills them. Reason: ${answer.data.reason}.`,
        columns: [],
        rows: [],
      },
      false,
      undefined,
      voidDueHtml(due),
    );
  } catch (error) {
    const refusal = personFacingRefusal(error);
    if (refusal) return refusedPage(refusal.sentence);
    const { code } = operationMessageRef(error);
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    if (
      code === 'OPERATION_PERMISSION_DENIED' ||
      code === 'OPERATION_CONFIRMATION_STALE'
    )
      return operationDiagnostic(
        code,
        code === 'OPERATION_PERMISSION_DENIED' ? 403 : 422,
      );
    return operationDiagnostic('OPERATION_UNAVAILABLE', 503, error);
  }
}

/**
 * ROLE-SEND-1: the email of a record's paper by the right this person has. Who
 * holds the tick of a role, and may not issue the document or does not open
 * its paper without that tick, sends by the tick. Everybody else as before.
 */
async function emailOperationFor(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  entityId: string,
  target: { surfaceId: string; recordId: string; companyId: string },
): Promise<DocumentEmailOperation | null> {
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const ordinary = documentEmailOf(operations, entityId);
  const byRole = documentEmailOf(operations, entityId, true);
  const may = async (operation: DocumentEmailOperation) =>
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [operation.operationId],
      target.companyId,
    )) === 'eligible';
  return ordinary &&
    byRole &&
    (await may(byRole)) &&
    (!(await may(ordinary)) ||
      (await gateways.documents
        ?.papersByTick?.(view, target)
        // A record this person may not read is refused by the read itself.
        .catch(() => true)))
    ? byRole
    : ordinary;
}

/** SEND-MAIL-1: "Email" on the page of a document this app sends. */
async function documentEmailPanel(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
): Promise<string> {
  const { documentEmails } = gateways;
  const operation = await emailOperationFor(view, gateways, record.entityId, {
    surfaceId: surface.surfaceId,
    recordId: record.recordId,
    companyId: company,
  });
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  if (!documentEmails || !operation || !scope) return '';
  const { stateFieldId, stateIds } = operation.documentEmail;
  return renderEmailPanel({
    emails: await documentEmails
      .read(view, operation.documentEmail, [company], [record.recordId])
      .then(
        (found) => found.get(record.recordId) ?? [],
        () => null,
      ),
    sendable:
      !record.archived &&
      stateIds.includes(String(record.values[stateFieldId])),
    may:
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) === 'eligible',
    path: sentPath(surface.surfaceId, record.recordId, scope, company),
    revision: record.revision,
    sender: documentEmails.sender,
  });
}

/** The document an email is about, as this person may read it. */
interface EmailSubject {
  readonly operation: DocumentEmailOperation;
  readonly recordId: string;
  /** Where the page is; every form of the email posts there. */
  readonly path: string;
  /** A statement's edition is named in the forms; a record is in the path. */
  readonly statement: string | null;
  /** Read only for the pages before the yes; a sentence refuses it. */
  readonly load: () => Promise<
    | string
    | {
        readonly revision: number;
        readonly customerId: string;
        readonly names: Readonly<Partial<Record<EmailName, string>>>;
        /** What is still to pay, exactly as stored; null: no such figure. */
        readonly owed: string | null;
        /** The file, made now or as it was issued. */
        readonly file: () => Promise<{
          readonly linkId: string;
          readonly versionId: string;
        }>;
        readonly bytes: (
          linkId: string,
          versionId: string,
        ) => Promise<{ readonly fileName: string; readonly digest: string }>;
        readonly href: (linkId: string, versionId: string) => string;
      }
  >;
}

const storedAmount = (value: unknown): string | null =>
  typeof value === 'string' && /^\d+(?:\.\d+)?$/u.test(value) ? value : null;
const sha256Of = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

/** SEND-MAIL-1: the record of the page. The PDF is made by the press. */
async function recordEmailSubject(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  url: URL,
  company: string,
): Promise<EmailSubject | null> {
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const operation =
    recordId === undefined
      ? null
      : await emailOperationFor(view, gateways, detail.query.sourceEntityId, {
          surfaceId: surface.surfaceId,
          recordId,
          companyId: company,
        });
  const link = operation?.documentEmail.customerRelationId;
  if (
    !operation ||
    !link ||
    !scope ||
    !recordId ||
    others.length ||
    surface.surfaceRole !== 'record'
  )
    return null;
  const email = operation.documentEmail;
  const { documents } = gateways;
  const target = { surfaceId: surface.surfaceId, recordId, companyId: company };
  return {
    operation,
    recordId,
    path: sentPath(surface.surfaceId, recordId, scope, company),
    statement: null,
    async load() {
      const read = await gateways.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: detail.query.queryId,
        arguments: { recordId, [scope]: company, relationTargets: [link] },
      });
      const record = read.records[0];
      if (read.outcome !== 'exact' || record?.recordId !== recordId)
        return DOCUMENT_SEND_REFUSALS['openItem.recordChanged']!;
      if (!email.stateIds.includes(String(record.values[email.stateFieldId])))
        return DOCUMENT_EMAIL_REFUSALS['openItem.emailStage']!;
      const customerId = record.relationLabels?.[link]?.recordId;
      if (!customerId)
        return DOCUMENT_EMAIL_REFUSALS['openItem.emailCustomer']!;
      return {
        revision: record.revision,
        customerId,
        names: Object.fromEntries(
          Object.entries(email.names).flatMap(([name, fieldId]) => {
            const value = fieldId && record.values[fieldId];
            return fieldId && value
              ? [[name, displayFieldValue(view, record, fieldId, value)]]
              : [];
          }),
        ),
        owed: storedAmount(email.names.owed && record.values[email.names.owed]),
        file: () =>
          documents!.generate!(
            view,
            target,
            email.templateId,
            randomUUID(),
            AbortSignal.timeout(DOCUMENT_RESPONSE_MILLISECONDS),
          ),
        async bytes(linkId, versionId) {
          let found = { fileName: '', digest: '' };
          await documents!.read(
            view,
            target,
            linkId,
            versionId,
            ({ fileName }, bytes) => {
              found = { fileName, digest: sha256Of(bytes) };
            },
          );
          return found;
        },
        href: (link, version) =>
          '/documents?' +
          new URLSearchParams({
            mode: 'preview',
            surface: surface.surfaceId,
            record: recordId,
            company,
            link,
            version,
          }).toString(),
      };
    },
  };
}

/** SEND-MAIL-1: an issued edition of a statement; its file is never remade. */
function statementEmailSubject(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surface: CompiledSurfaceDefinition,
  url: URL,
  company: string,
  id: string,
): EmailSubject | null {
  const operation = statementEmailOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    surface.surfaceId,
  );
  const statements = gateways.documents?.statements;
  const party = url.searchParams.get('account');
  if (!operation || !statements || !party) return null;
  const bytes = async () => {
    let found = { fileName: '', digest: '', linkId: '', versionId: '' };
    await statements.download(
      view,
      company,
      id,
      ({ fileName, linkId, versionId }, content) => {
        found = { fileName, linkId, versionId, digest: sha256Of(content) };
      },
      documentDeadline(),
    );
    return found;
  };
  return {
    operation,
    recordId: id,
    path: url.pathname + url.search,
    statement: id,
    async load() {
      const editions = await statements.history(
        view,
        company,
        operation.documentEmail.counterpartyEntityId,
        party,
        null,
      );
      const edition = editions.find((entry) => entry.id === id);
      if (!edition?.issued)
        return DOCUMENT_EMAIL_REFUSALS['openItem.emailStage']!;
      if (editions.some(({ predecessor }) => predecessor === id))
        return EMAIL_REASONS.statementReplaced!;
      return {
        revision: 1,
        customerId: party,
        names: {
          number: `${edition.date} - Edition ${String(edition.edition)}`,
        },
        owed: null,
        file: bytes,
        bytes,
        href: () =>
          '/documents?' +
          new URLSearchParams({
            mode: 'statement-download',
            company,
            record: id,
          }).toString(),
      };
    },
  };
}

/**
 * SEND-MAIL-1: prepare (the PDF is made here, by this press), read, then the
 * yes. The database compares all of it again behind the document's lock.
 */
async function submitDocumentEmail(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const invalid = () => operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const denied = () => operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const stale = () => operationDiagnostic('OPERATION_CONFIRMATION_STALE', 422);
  const { documentEmails, documents } = gateways;
  // An account page shows customers all companies share: it names its company.
  const companies = submission.statement
    ? url.searchParams.getAll('collectionCompany')
    : legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const subject =
    company &&
    (submission.statement
      ? statementEmailSubject(
          view,
          gateways,
          surface,
          url,
          company,
          submission.statement,
        )
      : await recordEmailSubject(
          view,
          gateways,
          detail,
          surface,
          url,
          company,
        ));
  if (!company || !subject || !documentEmails) return invalid();
  const { operation, path, recordId, statement } = subject;
  const email = operation.documentEmail;
  const page = (statusCode: number, body: string): SurfaceRuntimeResponse => ({
    statusCode,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${DOCUMENT_EMAIL_LABEL} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card">${body}</main></body></html>`,
  });
  const refusedPage = (message: string) =>
    page(
      422,
      `<h1>Not sent</h1><p role="alert">${escapeHtml(message)}</p><a class="secondary-action" href="${escapeHtml(path)}">Back to record</a>`,
    );
  const form = readEmailForm(submission);
  if (!form)
    return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailInput']!);
  try {
    if (
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) !== 'eligible'
    )
      return denied();
    if (form.action === 'confirm') {
      const input = {
        recordId,
        expectedRevision: form.expectedRevision,
        arguments: { ...form.arguments },
      };
      await gateways.operationMediation.resolveConfirmationGrant(
        view,
        form.grant,
      );
      const releaseKey = gateways.operationMediation.assertConfirmationGrant(
        view,
        operation,
        input,
        form.grant,
      );
      if (!releaseKey) return stale();
      const result = await gateways.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: operation.operationId,
          input,
          confirmationGrant: form.grant,
          idempotencyKey: releaseKey,
        },
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      if (result.outcome !== 'succeeded')
        return operationDiagnostic('OPERATION_UNAVAILABLE', 503);
      return { statusCode: 303, location: path, html: '' };
    }

    if (!documents?.generate)
      return refusedPage(
        'The PDF cannot be made here, so this document cannot be sent by email.',
      );
    const document = await subject.load();
    if (typeof document === 'string') return refusedPage(document);
    if (
      document.revision !==
      (form.action === 'prepare'
        ? form.expectedRevision
        : form.draft.expectedRevision)
    )
      return refusedPage(DOCUMENT_SEND_REFUSALS['openItem.recordChanged']!);

    // The document's own customer, read as this person may read it.
    const customerQuery = registeredSemanticQueryFromPinnedView(
      view,
      operation.documentEmail.counterpartyEntityId.replace(
        ':entity.',
        ':query.',
      ) + '_get',
    );
    if (!customerQuery)
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailCustomer']!);
    const customerScope = customerQuery.legalEntityScope;
    const customer = (
      await gateways.queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: customerQuery.queryId,
          arguments: {
            recordId: document.customerId,
            ...(customerScope && {
              [customerScope.operand.parameterId]:
                customerScope.cardinality === 'exactlyOne'
                  ? company
                  : [company],
            }),
          },
        })
        .catch((error: unknown) => {
          if (error instanceof SemanticQueryPolicyDeniedError) return null;
          throw error;
        })
    )?.records[0];
    const name =
      email.counterpartyNameFieldId &&
      customer?.values[email.counterpartyNameFieldId];
    if (!customer || customer.archived || typeof name !== 'string')
      return refusedPage(
        DOCUMENT_EMAIL_REFUSALS['openItem.emailCustomerNotShown']!,
      );
    const stored =
      email.addressFieldId && customer.values[email.addressFieldId];
    const own = typeof stored === 'string' ? stored.trim() : '';
    const field = email.addressLabel ?? null;
    // ROLE-SEND-1: by the tick of a role it goes to the address on the
    // customer's record and to no typed one. Who may not see that address is
    // told so; the database takes it from the record.
    const byRole = operation.emailByRole === true;
    const addressShown =
      !byRole ||
      (await mayReadAddress(view, gateways.queryGateway, email, [company]));
    if (
      byRole &&
      (!email.addressFieldId || (addressShown && !isEmailAddress(own)))
    )
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailNoAddress']!);
    if (
      byRole &&
      form.action !== 'prepare' &&
      form.draft.to !== (addressShown ? own : '')
    )
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailTyped']!);

    const emails =
      (await documentEmails.read(view, email, [company], [recordId])).get(
        recordId,
      ) ?? [];
    if (emails.some((e) => e.outcome === 'waiting' || e.outcome === 'handing'))
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailWaiting']!);
    const standing = standingSend(
      (
        await gateways.documentSends?.(
          view,
          email.entityId,
          [company],
          [recordId],
        )
      )?.get(recordId)?.sends ?? [],
    );
    const notices = emailNotices({
      emails,
      standing,
      sender: documentEmails.sender,
    });
    const { reminders } = email;
    const reminding =
      form.action === 'prepare' ? form.remind : form.draft.reminder?.days;
    if (
      reminding &&
      (!reminders?.days.includes(reminding) || document.owed === null)
    )
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailReminder']!);
    const start = reminding && reminders ? reminders : email;
    // Words that name what is still to pay hold only for the amount of now.
    const namesOwed =
      !!reminding ||
      emailNamesIn(`${start.subject} ${start.words}`).names.includes('owed');
    if (namesOwed && document.owed === null)
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailAmount']!);
    const customerRevision = addressShown ? null : customer.revision;
    if (
      byRole &&
      form.action !== 'prepare' &&
      form.draft.customerRevision !== customerRevision
    )
      return refusedPage(
        DOCUMENT_EMAIL_REFUSALS['openItem.emailCustomerChanged']!,
      );
    let draft: EmailDraft;
    let fileName: string;
    if (form.action === 'prepare') {
      const { linkId, versionId } = await document.file();
      const file = await document.bytes(linkId, versionId);
      ({ fileName } = file);
      const values = { ...document.names, customer: name };
      draft = {
        expectedRevision: document.revision,
        to: addressShown && isEmailAddress(own) ? own : '',
        // Held to one line and to the limit; the person reads and may change it.
        subject: fillEmailNames(start.subject, values)
          .replace(/\s+/gu, ' ')
          .slice(0, EMAIL_SUBJECT_MAXIMUM),
        words: fillEmailNames(start.words, values).slice(
          0,
          EMAIL_WORDS_MAXIMUM,
        ),
        linkId,
        versionId,
        digest: file.digest,
        earlier: emails.length,
        earlierGone: emails.filter(emailGone).length,
        standingSend: standing?.sendNo ?? 0,
        reminder: reminding ? { days: reminding } : null,
        owed: namesOwed ? document.owed : null,
        customerRevision,
      };
    } else {
      ({ draft } = form);
      const file = await document.bytes(draft.linkId, draft.versionId);
      ({ fileName } = file);
      if (file.digest !== draft.digest)
        return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailFile']!);
    }
    const fileHref = document.href(draft.linkId, draft.versionId);
    if (form.action !== 'review')
      return page(
        200,
        renderEmailForm({
          statement,
          draft,
          path,
          fileHref,
          fileName,
          customer: name,
          byRole,
          address: byRole
            ? addressShown
              ? `It goes to ${own}, the address on this customer’s record.`
              : `It goes to ${ADDRESS_NOT_SHOWN}.`
            : !field
              ? 'This app has no field for its address, so type it.'
              : isEmailAddress(own)
                ? `Its address is taken from “${field}”.`
                : own
                  ? `“${field}” of this customer reads “${own}”, which is not one email address. Correct it there, or type one address here.`
                  : `“${field}” of this customer is empty or not shown to you, so type the address.`,
          notices,
        }),
      );
    const said = (
      byRole ? DocumentPaperEmailArguments : DocumentEmailArguments
    ).safeParse({
      to: byRole ? draft.to || null : draft.to,
      toFieldId:
        email.addressFieldId && (byRole || draft.to === own)
          ? email.addressFieldId
          : null,
      subject: draft.subject,
      words: draft.words,
      versionId: draft.versionId,
      digest: draft.digest,
      earlier: draft.earlier,
      earlierGone: draft.earlierGone,
      standingSend: draft.standingSend,
      reminder: draft.reminder,
      owed: draft.owed,
      sender: documentEmails.sender.id,
      ...(byRole && { customerRevision }),
    });
    if (!said.success)
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailInput']!);
    if (
      draft.earlier !== emails.length ||
      draft.earlierGone !== emails.filter(emailGone).length ||
      draft.standingSend !== (standing?.sendNo ?? 0)
    )
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailEarlier']!);
    const input = {
      recordId,
      expectedRevision: draft.expectedRevision,
      arguments: { ...said.data },
    };
    return page(
      200,
      renderEmailReview({
        statement,
        draft,
        said: said.data,
        path,
        fileHref,
        fileName,
        source: byRole
          ? `The address on the record of ${name}.`
          : addressSource(said.data.toFieldId ? field : null, name),
        notices,
        grant: await gateways.operationMediation.renderConfirmationGrant(
          view,
          gateways.operationMediation.issueOrdinaryGrant(
            view,
            operation.operationId,
            input,
          ),
        ),
      }),
    );
  } catch (error) {
    // The PDF's own refusal, written for a person.
    if (error instanceof DocumentRequestError)
      return refusedPage(
        error.status === 404
          ? 'The PDF of this document cannot be made or read now. A field it prints is empty, or you may not see one of them or make files here. Open the PDF on the record to see which.'
          : error.message,
      );
    const refusal = personFacingRefusal(error);
    if (refusal) return refusedPage(refusal.sentence);
    const { code } = operationMessageRef(error);
    if (code === 'OPERATION_PERMISSION_DENIED') return denied();
    if (code === 'OPERATION_CONFIRMATION_STALE') return stale();
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    return operationDiagnostic('OPERATION_UNAVAILABLE', 503, error);
  }
}

/** SEND-MAIL-1: "Email" of the newest issued statement of an account. */
async function statementEmailPanel(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaceId: string,
  company: string,
  history: readonly StatementEdition[],
  url: URL,
): Promise<string> {
  const { documentEmails } = gateways;
  const operation = statementEmailOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    surfaceId,
  );
  const issued = history.filter((edition) => edition.issued);
  const own = new URL(url);
  own.searchParams.delete('statementReview');
  own.searchParams.set('collectionCompany', company);
  if (!documentEmails || !operation || !issued.length) return '';
  const emails = await documentEmails
    .read(
      view,
      operation.documentEmail,
      [company],
      issued.map(({ id }) => id),
    )
    .catch(() => null);
  const may =
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [operation.operationId],
      company,
    )) === 'eligible';
  return issued
    .map((edition) =>
      renderEmailPanel({
        emails: emails && (emails.get(edition.id) ?? []),
        // The newest of each currency, never one that was corrected.
        sendable:
          issued.find(({ currency }) => currency === edition.currency) ===
          edition,
        statement: {
          id: edition.id,
          label: `Statement ${edition.date}, edition ${String(edition.edition)}`,
        },
        may,
        path: own.pathname + own.search,
        revision: 1,
        sender: documentEmails.sender,
      }),
    )
    .join('');
}

/**
 * RUNNING-CHARGE-2: each charge so far column of the page, read after paging
 * for the records the page shows, under the viewer's own view. A page read in
 * more than one company, or a server without the reader, shows no column.
 */
async function runningCharges(
  view: RuntimeViewContract.RequestRuntimeView,
  binding: CompiledSurfaceDataBinding,
  list: SurfaceList,
  viewId: string | null,
  result: SemanticQueryResultEnvelope,
  url: URL,
  gateway: ChargeSoFarGateway | undefined,
): Promise<{ charges?: Readonly<Record<string, ChargesSoFar>> }> {
  const columns = orderedColumns(list, viewId).filter(
    (column) => column.charge,
  );
  if (columns.length === 0 || !gateway) return {};
  const records = result.records.map(({ recordId, revision }) => ({
    recordId,
    revision,
  }));
  const selection = legalEntitySelectionForSurface(binding, url);
  const company = selection.length === 1 ? selection[0]! : null;
  const charges: Record<string, ChargesSoFar> = {};
  for (const column of columns)
    charges[column.columnId] = await gateway
      .read(view, {
        quoteQueryId: column.charge!.query.targetId,
        records,
        company,
      })
      // Every row says so; the list itself still shows.
      .catch(() => ({
        status: 'read' as const,
        cells: Object.fromEntries(
          records.map(({ recordId }) => [
            recordId,
            {
              status: 'refused' as const,
              reason: 'The charge so far cannot be shown now.',
            },
          ]),
        ),
      }));
  return { charges: Object.freeze(charges) };
}

/**
 * TOTALS-SHOWN-1: each total column of the page, read after paging through the
 * record type's own get, so a row and its record page state one figure under
 * the viewer's own rights. The page is held to LIST_TOTAL_PAGE_LIMIT rows.
 */
async function listTotals(
  view: RuntimeViewContract.RequestRuntimeView,
  binding: CompiledSurfaceDataBinding,
  columns: readonly SurfaceList['columns'][number][],
  records: readonly SemanticRecordDto[],
  url: URL,
  queryGateway: SemanticQueryGateway,
): Promise<{ totals?: ListTotals }> {
  const shown = columns.filter((column) => column.total);
  if (!shown.length) return {};
  const queryId = shown[0]!.total!.query.targetId;
  const get = registeredSemanticQueryFromPinnedView(view, queryId);
  const scope = get?.legalEntityScope;
  const companies = legalEntitySelectionForSurface(binding, url);
  const one = scope?.cardinality === 'exactlyOne';
  const fields = shown.map((column) => column.field);
  // One read a row: a total this list does not show is not worked out for it.
  const onlyTotals = totalsRead(get?.queryType === 'get' ? get : {}, fields);
  return {
    totals: await totalsForRole(view, {
      fields,
      records,
      // Clocked time is allowed or withheld record by record.
      byRecord:
        get?.queryType === 'get' &&
        !!get.rollups?.some(
          (total) =>
            onlyTotals.has(total.fieldId) &&
            (total.source === 'timeEntries' ||
              total.aggregandTotal?.source === 'timeEntries'),
        ),
      read: async ({ recordId, archived }) => {
        if (one && companies.length !== 1)
          return 'Choose one company to see this total.';
        const result = await queryGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
              recordId,
              includeArchived: archived,
              ...(scope && {
                [scope.operand.parameterId]: one
                  ? companies[0]!
                  : [...companies],
              }),
            },
          },
          { onlyTotals },
        );
        // Shown, compared and coloured by one figure: with the running clock.
        const [record] = result.records;
        return result.outcome === 'exact' && record
          ? withRunningClocks(record)
          : undefined;
      },
      text: (record, field) =>
        displayFieldValue(view, record, field, record.values[field]!) +
        runningBeside(record.runningTime?.[field]),
    }),
  };
}

/** READ-SCOPE-1: with the totals that are missing because of the role. */
async function totalsForRole(
  view: RuntimeViewContract.RequestRuntimeView,
  asked: Parameters<typeof readListTotals>[0],
): Promise<ListTotals> {
  return {
    ...(await readListTotals(asked)),
    keptFromRole: keptFromRoles(view),
  };
}

/**
 * The totals of one page of records. A right the viewer lacks is the same for
 * every row, so it is asked for once, and its columns are left out; a figure
 * that cannot be read says so and is never shown as zero.
 */
export async function readListTotals({
  fields,
  records,
  byRecord,
  read,
  text,
}: {
  readonly fields: readonly string[];
  readonly records: readonly SemanticRecordDto[];
  readonly byRecord: boolean;
  readonly read: (
    record: SemanticRecordDto,
  ) => Promise<SemanticRecordDto | string | undefined>;
  readonly text: (record: SemanticRecordDto, field: string) => string;
}): Promise<ListTotals> {
  const rows = new Map<string, Record<string, string | { missing: string }>>();
  const figures = new Map<string, SemanticRecordDto['values']>();
  for (const listed of records) {
    let record: SemanticRecordDto | undefined;
    let why = 'This total cannot be shown now.';
    try {
      const answer = await read(listed);
      if (typeof answer === 'string') why = answer;
      else record = answer;
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError)
        return { hidden: new Set(fields), rows: new Map() };
    }
    const withheld = (field: string) =>
      record?.withheldFieldIds?.includes(field) ?? false;
    if (record && !rows.size && !byRecord && fields.every(withheld))
      return { hidden: new Set(fields), rows: new Map() };
    const cell = (field: string) => {
      if (withheld(field)) return { missing: NAME_NOT_SHOWN };
      if (!record || !Object.hasOwn(record.values, field))
        return { missing: why };
      const unread = record.unreadTotals?.[field];
      if (unread) return { missing: UNREAD_TOTALS[unread] };
      return text(record, field);
    };
    rows.set(
      listed.recordId,
      Object.fromEntries(fields.map((field) => [field, cell(field)])),
    );
    // A figure that is kept from this person or not whole judges nothing.
    figures.set(
      listed.recordId,
      Object.fromEntries(
        fields.flatMap((field) =>
          typeof cell(field) === 'string'
            ? [[field, record!.values[field]!] as const]
            : [],
        ),
      ),
    );
  }
  const hidden = fields.filter(
    (field) =>
      rows.size > 0 &&
      [...rows.values()].every((row) => {
        const cell = row[field];
        return typeof cell === 'object' && cell.missing === NAME_NOT_SHOWN;
      }),
  );
  return { hidden: new Set(hidden), rows, figures };
}

const readyPath = (
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  legalEntitySelection: readonly string[],
  page: number,
  rest: readonly string[] = [],
) =>
  `${surfaceHref(surface, undefined, false, { view, legalEntitySelection })}&${READY_TO_BILL}=1${page > 1 ? `&page=${String(page)}` : ''}${rest.length ? `&${REST}=${rest.join(',')}` : ''}`;

/** In the zone the reason beside it names its days in. */
const readyAt = (due: Due['due']) =>
  due?.since ? reading(due.zone, true)(due.since) : '';
const readyTable = (heads: readonly string[], rows: readonly string[]) =>
  `<table><thead><tr>${heads.map((head) => `<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
/** A cell with its column's name, which a phone shows beside the value. */
const readyCell = (label: string, html: string) =>
  `<td data-label="${label}">${html}</td>`;

/** SMALL-GAPS-275: said in place of a part whose amounts are not this person's. */
export const NO_PRICES =
  'This list shows prices and invoices, and you may not see both. Ask an owner of the business.';
/** What is done and still to bill, by each button that bills it. */
export function renderReadyLines(
  label: string,
  parts: readonly ReadyPart[],
  title: string | undefined,
  links: {
    readonly record: (recordId: string) => string;
    /** One part from a place on, or from its first record. */
    readonly at: (part: number, after: string | null) => string;
    readonly list: string;
    readonly day: (zone: string, instant: string) => string;
  },
): string {
  const heads = [
    'Record',
    'Customer',
    'Still to bill, before tax',
    'Done since',
  ];
  const part = ({ label: button, read }: ReadyPart, index: number) => {
    if (read.status === 'withheld')
      return `<section class="panel" aria-label="${escapeHtml(button)}"><h2>${escapeHtml(button)}</h2><p>${NO_PRICES}</p></section>`;
    const rows = read.rows.map(
      ({ record, customer, since, amount, unchosen, waits }) => {
        return `<tr>${[
          readyCell(
            heads[0]!,
            `<a href="${escapeHtml(links.record(record.recordId))}">${escapeHtml(readyName(record, title))}</a>`,
          ),
          readyCell(heads[1]!, escapeHtml(customer ?? 'See the record')),
          readyCell(
            heads[2]!,
            [
              ...(amount === null
                ? []
                : [amount.replace(/\d+\.\d+/gu, (one) => moneyText(one))]),
              // LINES-FOLLOW-1: why some of it cannot be billed yet.
              ...(unchosen ? [chooseItems(unchosen)] : []),
            ]
              .map(escapeHtml)
              .join('<br>') +
              // STAGE-BILLS-1: what of it waits, and for what.
              (waits ?? []).map((why) => `<p>${escapeHtml(why)}</p>`).join(''),
          ),
          readyCell(
            heads[3]!,
            escapeHtml(since ? links.day(read.zone, since) : 'See the record'),
          ),
        ].join('')}</tr>`;
      },
    );
    const looked = rows.length
      ? 'Done, and not billed or billed only in part: the one that was done first on top. A draft invoice counts as billed while it stands.'
      : `${
          read.next || read.unread
            ? 'Nothing this page looked at is known to be left to bill.'
            : read.later
              ? 'Nothing further on is left to bill.'
              : 'Nothing that is done is left to bill.'
        }${read.later ? ' There may be some on earlier pages.' : ''}`;
    const more = [
      ...(read.later
        ? [
            `<a class="secondary-action" href="${escapeHtml(links.at(index, null))}">Look from the first one again</a>`,
          ]
        : []),
      ...(read.next
        ? [
            `<a class="secondary-action" href="${escapeHtml(links.at(index, read.next))}">Look at the next ones</a>`,
          ]
        : []),
    ].join(' ');
    return `<section class="panel" aria-label="${escapeHtml(button)}"><h2>${escapeHtml(button)}</h2><p>${looked}${read.unread ? ` ${String(read.unread)} more ${read.unread === 1 ? 'is' : 'are'} done, but what is left to bill cannot be told to you here.` : ''}</p>${rows.length ? readyTable(heads, rows) : ''}${more ? `<p>${more}</p>` : ''}</section>`;
  };
  return `<header class="surface-heading"><div><h1>Ready to bill: ${escapeHtml(label)}</h1></div></header>${parts.map(part).join('')}<p><a href="${escapeHtml(links.list)}">Back to ${escapeHtml(label)}</a></p>`;
}

export function renderReadyPage(
  label: string,
  page: ReadyPage,
  links: {
    readonly record: (recordId: string) => string;
    readonly at: (page: number, rest?: readonly string[]) => string;
    readonly list: string;
    /** A draft invoice's own page, when it has one. */
    readonly draft: (entityId: string, documentId: string) => string | null;
  },
  mayBill: boolean,
  outcomes: readonly PressOutcome[] = [],
): string {
  const due = page.rows.filter((row) => isDue(row.charge));
  const amount = (charge: Due) =>
    escapeHtml(`${charge.currency} ${moneyText(charge.unbilled)}`);
  /** A draft that stands already: the amount can hold a part of it anew. */
  const drafted = (charge: Due) =>
    (charge.due?.drafts ?? [])
      .map((draft) => {
        const words = escapeHtml(
          `draft invoice of ${charge.currency} ${moneyText(centsAmount(BigInt(draft.cents)))} made on ${reading(charge.due!.zone)(draft.madeAt)}`,
        );
        const href = links.draft(draft.entityId, draft.documentId);
        return ` A ${href === null ? words : `<a href="${escapeHtml(href)}">${words}</a>`} stands already; what is out of date on it is replaced.`;
      })
      .join('');
  const cells = (row: ReadyRow, charge: Due, last: string) =>
    readyCell(
      'Record',
      `<a href="${escapeHtml(links.record(row.recordId))}">${escapeHtml(row.name)}</a>`,
    ) +
    readyCell('Customer', escapeHtml(row.customer)) +
    readyCell('Amount before tax', amount(charge)) +
    readyCell(
      'Why',
      escapeHtml(last) + (charge.due?.touched ? '' : drafted(charge)),
    ) +
    readyCell('Due since', escapeHtml(readyAt(charge.due)));
  const heads = ['Record', 'Customer', 'Amount before tax', 'Why', 'Due since'];
  const ready: string[] = [],
    held: string[] = [],
    left: string[] = [],
    stopped: string[] = [],
    unknown: string[] = [];
  const key = randomUUID();
  let cents = 0n;
  for (const row of due) {
    const charge = row.charge as Due;
    const why = charge.due?.why.join(' ') || 'A billing period is due.';
    if (charge.due?.touched)
      left.push(`<tr>${cells(row, charge, charge.due.touched)}</tr>`);
    else if (charge.due?.hold)
      held.push(
        `<tr>${cells(row, charge, charge.due.hold)}${mayBill ? readyCell('Bill again', `<form method="post"><input type="hidden" name="billPress" value="again"><input type="hidden" name="billKey" value="${key}"><button type="submit" class="secondary-action" name="${PICK}${row.recordId}" value="${charge.unbilled}">Bill this again</button></form>`) : ''}</tr>`,
      );
    else {
      // What another rule of the record billed too much is said here too.
      const over =
        charge.overBilled?.map((words) => ` ${words}`).join('') ?? '';
      cents += BigInt(charge.unbilled.replace('.', ''));
      ready.push(
        `<tr>${mayBill ? readyCell('Pick', `<input type="checkbox" name="${PICK}${row.recordId}" value="${charge.unbilled}" aria-label="Bill ${escapeHtml(row.name)}" checked>`) : ''}${cells(row, charge, why + over)}</tr>`,
      );
    }
  }
  const over: string[] = [];
  for (const row of page.rows) {
    const { charge } = row;
    if (charge.status !== 'charge') continue;
    if (charge.overBilled)
      over.push(
        `<tr>${readyCell('Record', `<a href="${escapeHtml(links.record(row.recordId))}">${escapeHtml(row.name)}</a>`)}${readyCell('Customer', escapeHtml(row.customer))}${readyCell('Billed so far, before tax', escapeHtml(`${charge.currency} ${moneyText(charge.billed)}`))}${readyCell('What is too much', escapeHtml(charge.overBilled.join(' ')))}</tr>`,
      );
    if (charge.byHand)
      left.push(`<tr>${cells(row, charge, charge.byHand.join(' '))}</tr>`);
    if (charge.due?.outdated)
      left.push(
        `<tr>${cells(row, charge, 'Its draft invoice was made before a correction and is not owed as it stands. Open the record and generate its charges there before anybody issues it.')}</tr>`,
      );
  }
  for (const row of page.rows)
    if (row.charge.status === 'refused')
      (row.charge.kind === 'stopped' ? stopped : unknown).push(
        `<tr>${readyCell('Record', `<a href="${escapeHtml(links.record(row.recordId))}">${escapeHtml(row.name)}</a>`)}${readyCell('Customer', escapeHtml(row.customer))}${readyCell('Amount before tax', 'No figure')}${readyCell('Why', escapeHtml(row.charge.reason))}${readyCell('Due since', '')}</tr>`,
      );
  const later = leftOver(page);
  const to = page.from + page.rows.length;
  const currencies = new Set(due.map((row) => (row.charge as Due).currency));
  const looked = page.rows.length
    ? `${page.rest ? `This page looked only at the ${String(page.rows.length)} left over before.` : `This page looked at records ${String(page.from + 1)} to ${String(to)} of ${String(page.total)}. Archived records are left out.`} Something is due now on ${String(due.length)} of them.`
    : 'There is no record to look at.';
  const more = [
    ...(later.length
      ? [
          `<a class="secondary-action" href="${escapeHtml(links.at(page.page, later))}">Work out the rest: ${String(later.length)}</a>`,
        ]
      : []),
    ...(page.rest
      ? [
          `<a class="secondary-action" href="${escapeHtml(links.at(page.page))}">Look at the whole page again</a>`,
        ]
      : []),
    ...(page.page > 1
      ? [
          `<a class="secondary-action" href="${escapeHtml(links.at(page.page - 1))}">Look at the records before these</a>`,
        ]
      : []),
    ...(!page.rest && to < page.total
      ? [
          `<a class="secondary-action" href="${escapeHtml(links.at(page.page + 1))}">Look at the next records: ${String(page.total - to)} not looked at yet</a>`,
        ]
      : []),
  ].join(' ');
  const section = (title: string, html: string) =>
    `<section class="panel" aria-label="${title}"><h2>${title}</h2>${html}</section>`;
  return (
    `<header class="surface-heading"><div><h1>Ready to bill: ${escapeHtml(label)}</h1></div></header>` +
    (outcomes.length
      ? `<section class="panel" role="status" aria-label="What was billed"><h2>What was billed</h2><ul>${outcomes
          .map(
            (o) =>
              `<li><strong>${escapeHtml(o.name)}</strong>: ${o.billed === null ? 'not billed. ' : `draft invoice of ${escapeHtml(o.billed)} made. `}${escapeHtml(o.reason)}${o.notes ? pressNotesHtml(o.notes) : ''}</li>`,
          )
          .join('')}</ul></section>`
      : '') +
    `<p>${looked}${unknown.length ? ` ${String(unknown.length)} could not be worked out here: open them${later.length ? ', or work out the rest' : ''}.` : ''}${stopped.length ? ` ${String(stopped.length)} may not be charged as they stand now.` : ''}${over.length ? ` ${String(over.length)} ${over.length === 1 ? 'is' : 'are'} billed too much so far.` : ''}</p><p>${more}</p>` +
    (ready.length
      ? section(
          'Due now',
          mayBill
            ? `<form method="post"><input type="hidden" name="billPress" value="pick"><input type="hidden" name="billKey" value="${key}">${readyTable(['Pick', ...heads], ready)}<p>Each picked record gets a draft of its own with everything due on it. Nothing is issued or sent.${currencies.size === 1 ? ` All rows here: ${escapeHtml(`${[...currencies][0]!} ${moneyText(centsAmount(cents))}`)}.` : ''}</p><button type="submit">Make the draft invoices of the picked records</button></form>`
            : readyTable(heads, ready) +
                '<p>You may see these charges but not generate them.</p>',
        )
      : section('Due now', '<p>Nothing to bill on these records.</p>')) +
    (over.length
      ? section(
          'Billed too much so far',
          readyTable(
            [
              'Record',
              'Customer',
              'Billed so far, before tax',
              'What is too much',
            ],
            over,
          ),
        )
      : '') +
    (held.length
      ? section(
          'Held',
          '<p>These are never billed with the others. Bill one again only when that is meant.</p>' +
            readyTable([...heads, ...(mayBill ? ['Bill again'] : [])], held),
        )
      : '') +
    (left.length
      ? section('Not billed from here', readyTable(heads, left))
      : '') +
    (unknown.length
      ? section('Not worked out here', readyTable(heads, unknown))
      : '') +
    (stopped.length
      ? section('Not charged now', readyTable(heads, stopped))
      : '') +
    `<p><a href="${escapeHtml(links.list)}">Back to ${escapeHtml(label)}</a></p>`
  );
}

const billsAlone = (
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: ChargeSoFarGateway | undefined,
  entityId: string,
): boolean => {
  const quote = gateway?.quoteFor(view, entityId);
  return !!quote && gateway!.generateFor(view, quote) !== null;
};

/** BILL-AT-CAP-1: who may bill here, and what the page reads by. */
async function readyRoute(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  { selected }: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
) {
  const gateway = gateways.chargesSoFar;
  const companies = legalEntitySelectionForSurface(binding, url);
  const quoteQueryId = gateway?.quoteFor(view, binding.query.sourceEntityId);
  const generate =
    quoteQueryId && gateway && gateway.generateFor(view, quoteQueryId);
  if (
    !gateway ||
    !quoteQueryId ||
    !generate ||
    !selected.list ||
    selected.surfaceRole !== 'list' ||
    companies.length !== 1
  )
    return null;
  const company = companies[0]!;
  return {
    gateway,
    quoteQueryId,
    company,
    list: selected.list,
    generate,
    mayBill:
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [generate],
        company,
      )) === 'eligible',
  };
}

/**
 * LINK-DAYS-1, "Links to send again": beside the list of a record type whose
 * customers may answer for days, every link a published change ended before the
 * customer answered. Nothing is sent by itself: each button opens the staff
 * page for that one link, filled in, where the sender confirms it.
 */
const LINKS_TO_SEND = 'linksEnded';
const LINKS_TO_SEND_TITLE = 'Links to send again';

function renderLinksToSend(
  links: readonly EndedCustomerLink[],
  at: {
    readonly record: (recordId: string) => string;
    readonly send: (link: EndedCustomerLink & { versionId: string }) => string;
    readonly list: { readonly href: string; readonly label: string };
    readonly next: string | null;
  },
): string {
  // READ-LINK-90-1: sent again it takes an answer again; the sender reads that.
  const lapsed = (link: EndedCustomerLink) =>
    link.lapsed && link.again
      ? `The time to answer was over on ${link.lapsed}; sending it again lets the customer answer until ${link.again}. `
      : '';
  const row = (link: EndedCustomerLink) =>
    `<li><a href="${escapeHtml(at.record(link.recordId))}">${escapeHtml(link.record)}</a> · ${escapeHtml(link.recipient)} · ${escapeHtml(link.label)} ${
      link.versionId
        ? `${escapeHtml(lapsed(link))}<a class="secondary-action" href="${escapeHtml(at.send({ ...link, versionId: link.versionId }))}">Send a new link</a>`
        : 'It has changed since. Open it, make the document again, then send that.'
    }</li>`;
  return `<section class="panel"><h1>${LINKS_TO_SEND_TITLE}</h1>${
    links.length
      ? `<p>A change that went live ended these links before the customer answered, or while the customer could still read. The customer gets nothing until you hand over the new link.</p><ul>${links.map(row).join('')}</ul>`
      : `<p>${at.next ? 'What stood here is settled.' : 'No link has to be sent again.'}</p>`
  }${at.next ? `<p><a href="${escapeHtml(at.next)}">Show older links</a></p>` : ''}<p><a href="${escapeHtml(at.list.href)}">Back to ${escapeHtml(at.list.label)}</a></p></section>`;
}

/** LINK-DAYS-1: null where this list, company or installation has none. */
function linksToSendAt(
  gateways: SurfaceRuntimeGateways,
  binding: CompiledSurfaceDataBinding,
  url: URL,
) {
  const companies = legalEntitySelectionForSurface(binding, url);
  const staffOrigin = gateways.contactStaffOrigin;
  if (
    companies.length !== 1 ||
    !staffOrigin ||
    !gateways.documents?.contactLinksEnded
  )
    return null;
  return { company: companies[0]!, staffOrigin };
}
async function linksToSend(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  binding: CompiledSurfaceDataBinding,
  url: URL,
) {
  const at = linksToSendAt(gateways, binding, url);
  return at
    ? {
        ...at,
        ended: await gateways.documents!.contactLinksEnded!(view, {
          companyId: at.company,
          entityId: binding.query.sourceEntityId,
          after: url.searchParams.get('after') ?? undefined,
        }),
      }
    : null;
}

/** SMALL-GAPS-275: the buttons whose owner said what is ready to bill. */
const readyButtonsOf = (
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  entityId: string,
) =>
  gateways.unbilledLines?.ready
    ? billButtonsOf(view, entityId).filter((b) => b.readyStateIds?.length)
    : [];

/** What is done and not billed in full, for a type a button bills. */
async function readyLines(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  { selected, surfaces, navigation }: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
): Promise<SurfaceRuntimeResponse> {
  const entityId = binding.query.sourceEntityId;
  const buttons = readyButtonsOf(view, gateways, entityId);
  const companies = legalEntitySelectionForSurface(binding, url);
  if (
    !buttons.length ||
    companies.length !== 1 ||
    selected.surfaceRole !== 'list'
  )
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const context = { view, legalEntitySelection: [companies[0]!] };
  // Each button's part stands at its own place in its own records.
  const places = buttons.map((_, part) =>
    url.searchParams.get(`after${String(part)}`),
  );
  const parts: ReadyPart[] = [];
  for (const [part, button] of buttons.entries())
    parts.push({
      operationId: button.operationId,
      label: button.label,
      read: await gateways.unbilledLines!.ready!(
        view,
        companies[0]!,
        button,
        places[part] ?? null,
      ),
    });
  const detail = surfaces.find(
    (surface) =>
      surface.surfaceRole === 'record' &&
      surface.lifecycle === 'active' &&
      surfaceSourceEntityId(view, surface) === entityId,
  );
  const list = surfaceHref(selected, undefined, false, context);
  return {
    statusCode: parts.every(({ read }) => read.status === 'withheld')
      ? 403
      : 200,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      renderReadyLines(
        selected.label,
        parts,
        selected.list?.columns.find((column) => column.role === 'title')?.field,
        {
          record: (recordId) =>
            detail ? surfaceHref(detail, recordId, false, context) : list,
          at: (part, after) =>
            `${readyPath(view, selected, companies, 1)}${places
              .map((place, n) => {
                const from = n === part ? after : place;
                return from
                  ? `&after${String(n)}=${encodeURIComponent(from)}`
                  : '';
              })
              .join('')}`,
          list,
          day: (zone, instant) => reading(zone, true)(instant),
        },
      ),
      workspaceContext,
    ),
  };
}

async function readyToBill(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  outcomes: readonly PressOutcome[] = [],
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const route = await readyRoute(view, gateways, selection, binding, url);
  if (!route)
    return readyLines(
      view,
      gateways,
      selection,
      binding,
      url,
      workspaceContext,
    );
  const shell = (body: string, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
    ),
  });
  const context = { view, legalEntitySelection: [route.company] };
  const page = await readReadyPage(
    view,
    {
      list: route.list,
      queryId: binding.query.queryId,
      scopeArguments: legalEntityScopeArguments(binding, url),
      url,
      now: gateways.clock?.() ?? new Date(),
      company: route.company,
      quoteQueryId: route.quoteQueryId,
    },
    gateways.queryGateway,
    route.gateway,
  );
  const detail = surfaces.find(
    (surface) =>
      surface.surfaceRole === 'record' &&
      surface.lifecycle === 'active' &&
      surfaceSourceEntityId(view, surface) === binding.query.sourceEntityId,
  );
  const recordHref = (recordId: string) =>
    detail
      ? surfaceHref(detail, recordId, false, context)
      : surfaceHref(selected, undefined, false, context);
  if ('overBilled' in page)
    return shell(
      `<section class="panel" role="alert"><h1>Ready to bill</h1><p>This list shows prices and invoices, and you may not see both. Ask an owner of the business.</p>${page.overBilled.length ? `<h2>Billed too much so far</h2><p>${escapeHtml(OVER_BILLED_UNSEEN)}</p><ul>${page.overBilled.map(({ recordId, name }) => `<li><a href="${escapeHtml(recordHref(recordId))}">${escapeHtml(name)}</a></li>`).join('')}</ul>` : ''}<p><a href="${escapeHtml(surfaceHref(selected, undefined, false, context))}">Back to ${escapeHtml(selected.label)}</a></p></section>`,
      403,
    );
  return shell(
    renderReadyPage(
      selected.label,
      page,
      {
        record: recordHref,
        at: (n, rest) => readyPath(view, selected, [route.company], n, rest),
        draft: (entityId, documentId) => {
          const surface = surfaces.find(
            (s) =>
              s.surfaceRole === 'record' &&
              s.lifecycle === 'active' &&
              surfaceSourceEntityId(view, s) === entityId,
          );
          return surface
            ? surfaceHref(surface, documentId, false, context)
            : null;
        },
        list: surfaceHref(selected, undefined, false, context),
      },
      route.mayBill,
      outcomes,
    ),
  );
}

/** One press: each picked record is its own Generate, all or nothing, and a
 * refused one is named with its reason while the others go through. */
async function submitReadyToBill(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const route = await readyRoute(view, gateways, selection, binding, url);
  const { billPress, billKey } = submission;
  const picked = Object.entries(submission).filter(([key]) =>
    key.startsWith(PICK),
  );
  const again = billPress === 'again';
  if (
    !route ||
    (billPress !== 'pick' && !again) ||
    !billKey ||
    !UUID_PATTERN.test(billKey) ||
    picked.length > (again ? 1 : RUNNING_CHARGE_PAGE_LIMIT) ||
    picked.some(
      ([key, amount]) =>
        !UUID_PATTERN.test(key.slice(PICK.length)) ||
        !/^\d{1,130}\.\d{2}$/u.test(amount),
    ) ||
    Object.keys(submission).some(
      (key) =>
        key !== 'billPress' && key !== 'billKey' && !key.startsWith(PICK),
    )
  )
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  if (!route.mayBill)
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === route.generate);
  const { list, company, gateway } = route;
  const read = pinnedRecordReadQuery(view, binding.query.sourceEntityId);
  if (!operation || !read?.legalEntityScope)
    return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
  const title = list.columns.find((column) => column.role === 'title')?.field;
  const outcomes: PressOutcome[] = [];
  for (const [key, shown] of picked) {
    const recordId = key.slice(PICK.length);
    let name = 'A record';
    const refused = (reason: string) =>
      outcomes.push({ name, billed: null, reason });
    try {
      const { records } = await gateways.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: read.queryId,
        arguments: {
          recordId,
          [read.legalEntityScope!.operand.parameterId]: company,
        },
      });
      const record = records.find((r) => r.recordId === recordId);
      const named = title === undefined ? null : record?.values[title];
      if (typeof named === 'string' && named) name = named;
      const charges = record
        ? await gateway.read(view, {
            quoteQueryId: route.quoteQueryId,
            records: [{ recordId, revision: record.revision }],
            company,
            due: true,
          })
        : null;
      const charge =
        charges?.status === 'read' ? charges.cells[recordId] : undefined;
      const why = pressRefusal(charge, shown, again);
      if (why !== null || !record || charge?.status !== 'charge') {
        refused(why ?? 'It cannot be read now.');
        continue;
      }
      const input = { recordId, expectedRevision: record.revision };
      const pressed = await gateway.pressedOnList(
        { again, amount: shown },
        () =>
          gateways.operationGateway.invoke(
            view,
            semanticOperationRequestFor(
              operation,
              input,
              operation.confirmation === 'humanRequired'
                ? gateways.operationMediation.issueOrdinaryGrant(
                    view,
                    operation.operationId,
                    input,
                  )
                : null,
              pressKey(billKey, recordId),
            ),
            gateways.operationMediation.issueInvocation(view, 'UI', company),
          ),
      );
      if ('refused' in pressed) refused(pressed.refused);
      else if (pressed.done.outcome !== 'succeeded')
        refused('You may not generate its charges.');
      else
        outcomes.push({
          name,
          billed: `${charge.currency} ${moneyText(shown)}`,
          reason: '',
          notes: pressNotes(pressed.done.capabilityResult),
        });
    } catch {
      refused(
        'This could not be finished. Open the record and look at its invoices before you try again.',
      );
    }
  }
  return readyToBill(
    view,
    gateways,
    selection,
    binding,
    url,
    workspaceContext,
    picked.length
      ? outcomes
      : [
          {
            name: 'No record',
            billed: null,
            reason: 'Pick the records to bill first.',
          },
        ],
  );
}

// ---- BUY-FROM-LIST-1: the pages of "Order from this list" -----------------
const buyingHidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
const buyingCount = (row: Pick<BuyingItem, 'unit'>, quantity: string) =>
  `${quantity}${row.unit ? ` ${row.unit}` : ''}`;
const buyingOptions = (choices: readonly Named[], chosen: string | null) =>
  `<option value="">Choose…</option>${choices
    .map(
      ({ recordId, name }) =>
        `<option value="${recordId}"${recordId === chosen ? ' selected' : ''}>${escapeHtml(name)}</option>`,
    )
    .join('')}`;
const buyingItemCell = (row: BuyingItem) =>
  escapeHtml(row.sku ? `${row.sku} · ${row.name}` : row.name);
/** Lines of orders, each in its own unit and what it is in the item's. */
const buyingLines = (
  links: BuyingLinks,
  row: BuyingRow,
  lines: readonly CountedLine[],
) =>
  lines
    .map(
      (l) =>
        `${escapeHtml(l.unit === null ? lineCount(l, row.unit) : `${lineCount(l, l.unit)} (${buyingCount(row, l.counted)})`)} on ${buyingOrderLink(links, l.orderId, l.order)}`,
    )
    .join('<br>');
/** How what will be there is made up, so the proposal can be followed. */
const buyingThere = (links: BuyingLinks, row: BuyingRow) =>
  escapeHtml(
    `${buyingCount(row, row.projected)} (${row.usable} usable, ${row.onOrder} on order, ${row.promised} promised)`,
  ) +
  (row.facts.openInOther.length
    ? `<br>${buyingLines(links, row, row.facts.openInOther)}`
    : '');

interface BuyingLinks {
  readonly list: string;
  readonly order: (recordId: string) => string | null;
}
const buyingOrderLink = (links: BuyingLinks, id: string, name: string) => {
  const href = links.order(id);
  return href === null
    ? escapeHtml(name)
    : `<a href="${escapeHtml(href)}">${escapeHtml(name)}</a>`;
};
const buyingDrafts = (links: BuyingLinks, row: BuyingRow) =>
  buyingLines(links, row, row.facts.drafts) || 'None';
const buyingNotes = (sentences: readonly string[], title: string) =>
  sentences.length
    ? `<section class="panel" role="alert" aria-label="${title}"><h2>${title}</h2><ul>${sentences.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></section>`
    : '';
const buyingHeading = (title: string) =>
  `<header class="surface-heading"><div><h1>${escapeHtml(title)}</h1></div></header>`;

/** Step 1: what must be bought, a tick and a supplier for each. */
function renderPicks(
  rows: readonly BuyingRow[],
  suppliers: readonly Named[],
  names: ReadonlyMap<string, string>,
  words: {
    readonly orderLabel: string;
    readonly mayMake: boolean;
    /** Not every row, or not every name, could be listed. */
    readonly cut: readonly string[];
    readonly links: BuyingLinks;
    readonly problems?: readonly string[];
    /** Ticks and suppliers as they were sent. */
    readonly chosen?: ReadonlyMap<string, string>;
  },
): string {
  const { links, chosen } = words;
  const open = rows.filter((r) => r.proposed !== '0');
  const unknown = rows.filter((r) => r.facts.uncounted.length);
  const covered = rows.filter(
    (r) => r.proposed === '0' && !r.facts.uncounted.length,
  );
  const heads = [
    'Item',
    'Will be there',
    'Minimum',
    'Up to',
    'On drafts already',
  ];
  const figures = (row: BuyingRow) =>
    readyCell('Item', buyingItemCell(row)) +
    readyCell('Will be there', buyingThere(links, row)) +
    readyCell('Minimum', escapeHtml(row.minimum ?? '—')) +
    readyCell('Up to', escapeHtml(row.upTo ?? '—')) +
    readyCell('On drafts already', buyingDrafts(links, row));
  const supplierCell = (row: BuyingRow) => {
    const first = [
      ...(row.facts.preferredSupplierId ? [row.facts.preferredSupplierId] : []),
      ...row.facts.suppliers.map((s) => s.supplierId),
    ];
    const known = [...new Set(first)].flatMap((recordId) => {
      const name = names.get(recordId);
      return name === undefined ? [] : [{ recordId, name }];
    });
    const others = suppliers.filter(
      (s) => !known.some((k) => k.recordId === s.recordId),
    );
    return `<select name="${PICK_SUPPLIER}${row.itemId}" aria-label="Supplier of ${escapeHtml(row.name)}">${buyingOptions([...known, ...others], chosen?.get(row.itemId) ?? row.supplierId)}</select>`;
  };
  const body = open.length
    ? words.mayMake
      ? `<form method="post">${buyingHidden(BUY_STEP, 'review')}${readyTable(
          ['Order', ...heads, 'To order', 'Supplier'],
          open.map(
            (row) =>
              `<tr>${readyCell('Order', `<input type="checkbox" name="${PICK_ITEM}${row.itemId}" value="yes" aria-label="Order ${escapeHtml(row.name)}"${chosen?.has(row.itemId) ? ' checked' : ''}>`)}${figures(row)}${readyCell('To order', escapeHtml(buyingCount(row, row.proposed)))}${readyCell('Supplier', supplierCell(row))}</tr>`,
          ),
        )}<p>Tick up to ${String(MOST_PICKS)} items. Next you read one draft for each supplier and can change it. Nothing is made yet.</p><button type="submit">Read the orders</button></form>`
      : `${readyTable(
          [...heads, 'To order'],
          open.map(
            (row) =>
              `<tr>${figures(row)}${readyCell('To order', escapeHtml(buyingCount(row, row.proposed)))}</tr>`,
          ),
        )}<p>You may read this list but not make “${escapeHtml(words.orderLabel)}”.</p>`
    : '<p>Nothing has to be ordered now.</p>';
  return `${buyingHeading('Order from this list')}${buyingNotes(words.problems ?? [], 'Not yet')}<p>What is below its minimum or short for open orders. “To order” brings it up to its level, or to its minimum without one, less what will be there and what stands on a draft already. Only drafts of “${escapeHtml(words.orderLabel)}” are looked at: what stands on a draft of any other kind of order is not seen here.</p>${words.cut.map((s) => `<p>${escapeHtml(s)}</p>`).join('')}<section class="panel" aria-label="To order"><h2>To order</h2>${body}</section>${
    covered.length
      ? `<section class="panel" aria-label="Nothing more to order"><h2>Nothing more to order</h2><p>These are at their minimum, or a draft covers them. Open the draft to order more.</p>${readyTable(
          heads,
          covered.map((row) => `<tr>${figures(row)}</tr>`),
        )}</section>`
      : ''
  }${
    unknown.length
      ? `<section class="panel" aria-label="Not proposed"><h2>Not proposed</h2><p>An order for these is in a unit nobody said how many of the item’s own it is, so what is missing is not known. Change that line to the item’s own unit, or add a Unit conversion where your business keeps them.</p>${readyTable(
          [...heads, 'Cannot be counted'],
          unknown.map(
            (row) =>
              `<tr>${figures(row)}${readyCell('Cannot be counted', row.facts.uncounted.map((l) => `${escapeHtml(lineCount(l, l.unit))} on ${buyingOrderLink(links, l.orderId, l.order)}`).join('<br>'))}</tr>`,
          ),
        )}</section>`
      : ''
  }<p><a href="${escapeHtml(links.list)}">Back to the list</a></p>`;
}

/** Step 2: one draft for each supplier, every figure a person may change. */
function renderReview(
  orders: readonly ReviewedOrder[],
  into: OrdersInto,
  places: readonly Named[],
  key: string,
  words: {
    readonly orderLabel: string;
    readonly back: string;
    readonly problems?: readonly string[];
    readonly title?: string;
    /** MADE-PLAN-1: drafts that make something, before those for suppliers. */
    readonly works?: {
      readonly html: string;
      readonly making: number;
      readonly label: string;
    };
  },
): string {
  const input = (name: string, value: string, label: string, more = '') =>
    `<input name="${name}" value="${escapeHtml(value)}" aria-label="${escapeHtml(label)}"${more}>`;
  const decimal = ' inputmode="decimal" autocomplete="off"';
  const { works } = words;
  const buying = keptOrders(orders).length;
  const making = buying + (works?.making ?? 0);
  const made = [
    ...(works?.making ? [`“${escapeHtml(works.label)}”`] : []),
    ...(buying || !works ? [`“${escapeHtml(words.orderLabel)}”`] : []),
  ].join(' and ');
  return `${buyingHeading(works ? 'Read the drafts' : 'Read the orders')}${buyingNotes(words.problems ?? [], words.title ?? 'Not yet')}<form method="post">${buyingHidden(BUY_KEY, key)}${works?.html ?? ''}${orders
    .map((order) => {
      const { supplier, head, lines } = order;
      const at = `${ORDER_FIELD}${supplier.recordId}`;
      const total = into.priced ? orderTotal(order, into.amountByLine) : null;
      const labelled = (label: string, html: string) =>
        `<p><label>${escapeHtml(label)} ${html}</label></p>`;
      return `<section class="panel" aria-label="${escapeHtml(`Order for ${supplier.name}`)}"><h2>${escapeHtml(supplier.name)}</h2>${labelled('Name', input(`${at}_name`, head.name, `Name of the order for ${supplier.name}`, ' maxlength="240"'))}${
        into.currency
          ? labelled(
              'Currency',
              input(
                `${at}_currency`,
                head.currency,
                `Currency of the order for ${supplier.name}`,
                ' maxlength="3" size="4"',
              ),
            )
          : ''
      }${
        into.placeEntityId
          ? labelled(
              'Deliver to',
              `<select name="${at}_place" aria-label="${escapeHtml(`Where the order for ${supplier.name} is delivered`)}">${buyingOptions(places, head.placeId)}</select>`,
            )
          : ''
      }${
        into.expected
          ? labelled(
              'Expected on',
              input(
                `${at}_expected`,
                head.expected,
                `Day the order for ${supplier.name} is expected`,
                ' type="date"',
              ),
            )
          : ''
      }${readyTable(
        [
          'Item',
          'Quantity',
          'Unit',
          ...(into.priced ? ['Price of one', 'Where from', 'Amount'] : []),
        ],
        lines.map(({ row, quantity, price, priceNote, asked }) => {
          const own = `${LINE_FIELD}${row.itemId}`;
          const amount = typedAmount(quantity, price, into.amountByLine);
          return `<tr>${readyCell('Item', `${buyingHidden(`${own}_supplier`, supplier.recordId)}${buyingHidden(`${own}_basis`, basisOf(row))}${asked === undefined ? '' : buyingHidden(`${own}_asked`, asked)}${buyingItemCell(row)}`)}${readyCell('Quantity', input(`${own}_quantity`, quantity, `Quantity of ${row.name}`, decimal))}${readyCell('Unit', escapeHtml(row.unit))}${
            into.priced
              ? readyCell(
                  'Price of one',
                  input(
                    `${own}_price`,
                    price,
                    `Price of one ${row.name}`,
                    decimal,
                  ),
                ) +
                readyCell('Where from', escapeHtml(priceNote)) +
                readyCell(
                  'Amount',
                  amount === null ? '—' : escapeHtml(moneyText(amount)),
                )
              : ''
          }</tr>`;
        }),
      )}${total === null ? '' : `<p>Total before tax: <strong>${escapeHtml(`${head.currency} ${moneyText(total)}`.trim())}</strong></p>`}</section>`;
    })
    .join(
      '',
    )}<p>${making === 0 ? 'Every line is 0, so Confirm makes nothing' : `Confirm makes ${making === 1 ? 'one draft' : `${String(making)} drafts, all of them or none`} of ${made}`}. Nothing is ${works ? 'started, ' : ''}sent to a supplier, received or posted. A quantity of 0 leaves the line out, and a supplier with only such lines gets no order.</p><p><button type="submit" name="${BUY_STEP}" value="make">Confirm: make the drafts</button> <button type="submit" class="secondary-action" name="${BUY_STEP}" value="again">Work out the amounts again</button></p></form><p><a href="${escapeHtml(words.back)}">Choose other items</a></p>`;
}

/** Step 3: what was made, each a link. */
function renderMade(
  orders: Extract<BuyingPress, { status: 'made' }>['orders'],
  names: ReadonlyMap<string, string>,
  links: BuyingLinks & { readonly again: string },
  /** MADE-PLAN-1: each draft that makes something, as its own line. */
  works: readonly string[] = [],
  againLabel = 'Order more from this list',
): string {
  return `${buyingHeading('Drafts made')}<section class="panel" role="status" aria-label="Drafts made"><ul>${works.map((w) => `<li>${w}</li>`).join('')}${orders
    .map(
      (o) =>
        `<li>${buyingOrderLink(links, o.orderId, o.name)} for ${escapeHtml(names.get(o.supplierId) ?? 'its supplier')}: ${String(o.lines)} ${o.lines === 1 ? 'line' : 'lines'}</li>`,
    )
    .join(
      '',
    )}</ul><p>They are drafts. Nothing was sent. Open one to check it and move it on.</p></section><p><a href="${escapeHtml(links.again)}">${againLabel}</a></p>`;
}

/** The same form sent once more: nothing new was made of it. */
function renderMadeBefore(
  orders: readonly Named[],
  links: BuyingLinks & { readonly again: string },
): string {
  return `${buyingHeading('Made before')}<section class="panel" role="status" aria-label="Made before"><p>This form was sent before and made these drafts then. Nothing new was made now; what you changed since is not taken over. Change it on the draft itself.</p><ul>${orders
    .map((o) => `<li>${buyingOrderLink(links, o.recordId, o.name)}</li>`)
    .join(
      '',
    )}</ul></section><p><a href="${escapeHtml(links.again)}">Order more from this list</a></p>`;
}

/** BUY-FROM-LIST-1: whether this List makes orders in this release. */
const ordersFrom = (
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
) =>
  surface.surfaceId.endsWith(`:surface.${BUYING_ORDER_LIST}`) &&
  buyingOrdersDeclared(view.projections.surface.payload) !== null;
const orderFromListPath = (
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  legalEntitySelection: readonly string[],
  what: '1' | typeof PLAN_FOR_MADE = '1',
) =>
  `${surfaceHref(surface, undefined, false, { view, legalEntitySelection })}&${ORDER_FROM_LIST}=${what}`;

const openingBillsPath = (
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  legalEntitySelection: readonly string[],
) =>
  `${surfaceHref(surface, undefined, false, { view, legalEntitySelection })}&${OPENING_BILLS}=1`;

interface BillsLinks {
  readonly list: string;
  readonly again: string;
  readonly bill: (recordId: string) => string | null;
}
const billsHeading = (label: string) =>
  `<header class="page-header"><h1>Open bills at the start day</h1><p>${escapeHtml(label)}</p></header>`;
const NO_TAX =
  'Tax inside an open bill is not worked out here: it was reported from the old system, so it does not come onto a tax return of this one.';

/** What was brought in so far, and whether the books say the same. */
function broughtInPanel(
  read: OpeningBillsRead,
  into: OpeningBillsInto,
  names: ReadonlyMap<string, string>,
  links: BillsLinks,
  /** What the page “Who owes us” or “What we owe” says of that day. */
  agrees: readonly string[],
): string {
  if (!read.bills.length)
    return `<section class="panel" aria-label="Brought in so far"><h2>Brought in so far</h2><p>Nothing yet.</p></section>`;
  const sums = new Map<string, bigint>();
  for (const bill of read.bills)
    sums.set(
      bill.currency,
      (sums.get(bill.currency) ?? 0n) + openingCents(bill.amount)!,
    );
  return `<section class="panel" aria-label="Brought in so far"><h2>Brought in so far</h2><div class="data-table-wrap"><table><thead><tr><th scope="col">${BILLS_WORDS[into.direction].who}</th><th scope="col">Number</th><th scope="col">Date</th><th scope="col">Amount left at the start</th></tr></thead><tbody>${read.bills
    .map((bill) => {
      const href = links.bill(bill.recordId);
      const number = escapeHtml(bill.number);
      return `<tr><td>${escapeHtml(names.get(bill.partyId ?? '') ?? '—')}</td><td>${href ? `<a href="${escapeHtml(href)}">${number}</a>` : number}</td><td>${escapeHtml(bill.date)}</td><td>${escapeHtml(bill.currency)} ${billMoney(openingCents(bill.amount)!)}</td></tr>`;
    })
    .join('')}</tbody></table></div>${[...sums]
    .map(
      ([currency, cents]) =>
        `<p><strong>${escapeHtml(currency)} ${billMoney(cents)}</strong> on ${String(read.bills.filter((b) => b.currency === currency).length)} open bills.</p>`,
    )
    .join(
      '',
    )}${agrees.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}<p>A wrong one is taken back with Void on its own page, while nothing is paid on it. Its number is free again then.</p></section>`;
}

const billsField = (name: string, value: string, label: string, more = '') =>
  `<input name="${name}" value="${escapeHtml(value)}" aria-label="${escapeHtml(label)}" autocomplete="off"${more}>`;
const problemList = (problems: readonly string[]) =>
  problems.length
    ? `<section class="panel" role="alert" aria-label="What to change"><p>Nothing was entered. Change this first:</p><ul>${problems.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></section>`
    : '';

function renderBillsForm(
  label: string,
  into: OpeningBillsInto,
  read: OpeningBillsRead,
  links: BillsLinks,
  soFar: string,
  typed: TypedBills | null,
  problems: readonly string[],
): string {
  const { who } = BILLS_WORDS[into.direction];
  if (!read.start || !read.open)
    return `${billsHeading(label)}<section class="panel" role="status"><p>${
      read.start
        ? `Your books start on ${read.start}. Open bills are booked on ${read.day!}, the day before, and that day is not over yet or is closed.`
        : 'The books of this company have not started yet. Set the day they start on the company page first.'
    }</p><p><a href="${escapeHtml(links.list)}">Back to the list</a></p></section>${soFar}`;
  const rows = typed?.rows ?? [];
  const count = Math.min(MOST_OPENING_BILLS, rows.length) + BLANK_BILLS;
  return `${billsHeading(label)}${problemList(problems)}<form method="post" class="panel" data-opening-bills="read"><input type="hidden" name="${BILLS_STEP}" value="read"><p>Bills that were still open when your books start, on ${read.start}. Enter what is left to pay on each, not its whole amount. Each becomes an ordinary open document: it ages from its own due date, and is paid and credited like any other. It is booked on ${read.day!} against opening balances; no sale, cost or tax is counted again.</p><p role="note">${NO_TAX}</p><div class="form-grid"><label class="field">Currency of these bills ${billsField('billsCurrency', typed?.currency ?? '', 'Currency of these bills', ' maxlength="3" required')}</label><label class="field">Total in the old system ${billsField('billsTotal', typed?.total ?? '', 'Total in the old system', ' inputmode="decimal"')}</label></div><p class="hint">With a total, nothing is entered unless the rows add up to it.</p><div class="data-table-wrap"><table><thead><tr>${[who, 'Number', 'Date', 'Due date', 'Amount left'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${Array.from(
    { length: count },
    (_, at) =>
      `<tr>${BILLS_COLUMNS.map((name, column) => `<td>${billsField(`bill_${String(at)}_${name}`, rows[at]?.[name] ?? '', `${[who, 'Number', 'Date', 'Due date', 'Amount left'][column]!}, row ${String(at + 1)}`, name === 'date' || name === 'due' ? ' placeholder="2026-01-31"' : '')}</td>`).join('')}</tr>`,
  ).join(
    '',
  )}</tbody></table></div><label class="field">Or paste rows from a spreadsheet, with these five columns in this order<textarea name="billsPasted" rows="6"></textarea></label><button class="primary-action">Read the bills</button> <a href="${escapeHtml(links.list)}">Back to the list</a></form>${soFar}`;
}

const billsHidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;

function renderBillsReview(
  label: string,
  into: OpeningBillsInto,
  read: OpeningBillsRead,
  typed: TypedBills,
  checked: { readonly cents: bigint; readonly bills: readonly OpeningBill[] },
  key: string,
  grants: readonly string[],
): string {
  const { who, entry } = BILLS_WORDS[into.direction];
  const kept = `${billsHidden('billsCurrency', typed.currency)}${billsHidden('billsTotal', typed.total)}${typed.rows
    .map((row, at) =>
      BILLS_COLUMNS.map((name) =>
        billsHidden(`bill_${String(at)}_${name}`, row[name]),
      ).join(''),
    )
    .join('')}`;
  const sum = `${typed.currency} ${billMoney(checked.cents)}`;
  return `${billsHeading(label)}<section class="panel" aria-label="Read before you confirm"><h2>Read before you confirm</h2><div class="data-table-wrap"><table><thead><tr>${[who, 'Number', 'Date', 'Due date', 'Amount left'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${typed.rows
    .map(
      (row, at) =>
        `<tr><td>${escapeHtml(row.who)}</td><td>${escapeHtml(row.number)}</td><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.due || '—')}</td><td>${billMoney(openingCents(checked.bills[at]!.amount)!)}</td></tr>`,
    )
    .join(
      '',
    )}</tbody></table></div><p><strong>${escapeHtml(sum)}</strong> on ${String(checked.bills.length)} ${checked.bills.length === 1 ? 'bill' : 'bills'}${typed.total ? ', the total of the old system' : ''}.</p><p>${escapeHtml(sum)} ${entry}, against opening balances, on ${read.day!}. Each bill is one entry. No sale, cost or tax is counted.</p><p>If you have a workflow that starts when such a document is new, it starts for each of these too. One that waits for it to become Open does not.</p><p role="note">${NO_TAX}</p><form method="post" data-opening-bills="enter">${billsHidden(BILLS_STEP, 'enter')}${billsHidden(BILLS_KEY, key)}${kept}${grants.map((grant, at) => billsHidden(`grant_${String(at)}`, grant)).join('')}<button class="primary-action">Confirm: bring in ${String(checked.bills.length)} ${checked.bills.length === 1 ? 'bill' : 'bills'}</button></form><form method="post" data-opening-bills="change">${billsHidden(BILLS_STEP, 'change')}${kept}<button class="secondary-action">Change</button></form></section>`;
}

function renderBillsResult(
  label: string,
  typed: TypedBills,
  results: readonly SaidBillResult[],
  links: BillsLinks,
  soFar: string,
): string {
  const entered = results.filter((r) => r.status === 'entered').length;
  const open = results.some((r) => r.status === 'unknown');
  return `${billsHeading(label)}<section class="panel" role="${entered === results.length ? 'status' : 'alert'}" aria-label="What happened"><h2>${
    entered === results.length
      ? `Brought in: ${String(entered)} ${entered === 1 ? 'bill' : 'bills'}`
      : `Brought in: ${String(entered)} of ${String(results.length)}`
  }</h2><ul>${results
    .map((result, at) => {
      const { number, who } = typed.rows[at]!;
      const name = `${escapeHtml(who)}, ${escapeHtml(number)}`;
      if (result.status === 'entered') {
        const href = links.bill(result.recordId);
        return `<li>${href ? `<a href="${escapeHtml(href)}">${name}</a>` : name}: brought in.</li>`;
      }
      return `<li>${name}: ${escapeHtml(
        result.status === 'refused'
          ? `not brought in. ${result.said}`
          : 'whether it was brought in is not known.',
      )}</li>`;
    })
    .join('')}</ul>${
    open
      ? '<p>Look at the table below before you type anything again. A number that is there already is never brought in a second time.</p>'
      : entered < results.length
        ? `<p>The others stand. Enter only the ones that were not brought in again${typed.total ? '. The total you typed was for all of them: leave it empty, or type the total of the rest' : ''}.</p>`
        : ''
  }<p><a href="${escapeHtml(links.again)}">Enter more</a> · <a href="${escapeHtml(links.list)}">Back to the list</a></p></section>${soFar}`;
}

/** Pages of names one search is read through before it says it cannot tell. */
const MOST_NAME_PAGES = 20;

/**
 * MOVE-IN-1: the steps of "Open bills at the start day": type or paste, read,
 * confirm. Every step reads again what is there, with the person's own rights;
 * each bill's yes is the page's own confirmation of its number and amount.
 */
async function bringInBills(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission | null,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const gateway = gateways.openingBills;
  const { sourceEntityId } = binding.query;
  const companies = legalEntitySelectionForSurface(binding, url);
  const into =
    gateway && selected.surfaceRole === 'list' && companies.length === 1
      ? await gateway.into(view, sourceEntityId)
      : null;
  if (!gateway || !into)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const company = companies[0]!;
  const context = { view, legalEntitySelection: [company] };
  const shell = (body: string, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
    ),
  });
  if (
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      into.operationIds,
      company,
    )) !== 'eligible'
  )
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const page = surfaces.find(
    (s) =>
      s.surfaceRole === 'record' &&
      s.lifecycle === 'active' &&
      surfaceSourceEntityId(view, s) === sourceEntityId,
  );
  const links = {
    list: surfaceHref(selected, undefined, false, context),
    again: openingBillsPath(view, selected, [company]),
    bill: (recordId: string) =>
      page ? surfaceHref(page, recordId, false, context) : null,
  };
  const partyList = pickerListSurfaceFor(
    view,
    surfaces.filter((s) => s.lifecycle === 'active'),
    into.partyEntityId,
  );
  const read = await gateway.read(view, company, sourceEntityId);
  if (read === 'withheld')
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  /** What is there now, with what the ledger holds of the same day. */
  const soFar = async (now: typeof read) => {
    const names = new Map<string, string>();
    for (const id of new Set(now.bills.flatMap((b) => b.partyId ?? []))) {
      const name = await recordDisplayName(
        view,
        surfaces,
        gateways,
        into.partyEntityId,
        id,
        company,
      );
      if (name) names.set(id, name);
    }
    const asked =
      now.bills.length && now.day && gateways.openAccounts
        ? await gateways.openAccounts.read(view as never, {
            direction: into.direction,
            company,
            day: now.day,
          })
        : null;
    const { owed, account } = BILLS_WORDS[into.direction];
    const agrees =
      asked?.kind === 'accounts' && asked.ledger?.kind === 'compared'
        ? asked.ledger.rows.map((row) =>
            row.difference !== null && openingZero(row.difference)
              ? `On ${asked.day}, ${row.currency ?? ''} ${groupedAmount(row.listed)} is ${owed} in all, and ${account} holds the same.`
              : `On ${asked.day}, ${row.currency ?? ''} ${groupedAmount(row.listed)} is ${owed} in all, but ${account} holds ${row.ledger === null ? 'nothing it can compare' : groupedAmount(row.ledger)}. Open “${OPEN_ACCOUNTS_WORDS[into.direction].title}” for that day to see why.`,
          )
        : now.bills.length
          ? [
              `It was not compared with ${account}: that needs the right to read the books.`,
            ]
          : [];
    return broughtInPanel(now, into, names, links, agrees);
  };
  const typed = submission ? typedBills(submission) : null;
  const form = async (problems: readonly string[] = []) =>
    shell(
      renderBillsForm(
        selected.label,
        into,
        read,
        links,
        await soFar(read),
        typed,
        problems,
      ),
      problems.length ? 422 : 200,
    );
  const step = submission?.[BILLS_STEP];
  if (!submission || !typed || step === 'change' || !read.start || !read.open)
    return form();
  if (step !== 'read' && step !== 'enter')
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);

  const named = new Map<string, readonly string[] | 'withheld' | 'unread'>();
  for (const { who } of typed.rows.slice(0, MOST_OPENING_BILLS)) {
    const key = foldedName(who);
    if (!key || named.has(key)) continue;
    if (!partyList) {
      named.set(key, 'withheld');
      continue;
    }
    // Every page of what the search finds: a second one of exactly this name
    // may stand on the last.
    const same: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const found = await recordNames(
        view,
        partyList,
        gateways.queryGateway,
        [company],
        cleanOldNumber(who),
        cursor,
      );
      if (found === 'withheld' || !found) {
        named.set(key, found ?? 'unread');
        break;
      }
      for (const option of found.options)
        if (foldedName(option.label) === key) same.push(option.recordId);
      cursor = found.nextCursor;
      pages += 1;
      if (cursor && pages === MOST_NAME_PAGES) {
        named.set(key, 'unread');
        break;
      }
    } while (cursor);
    if (!named.has(key)) named.set(key, same);
  }
  // Sent once more: what this very form made must not stand in its own way.
  const own = new Set(
    step === 'enter'
      ? await gateway.made(view, typed.key, typed.rows.length)
      : [],
  );
  const checked = checkedBills(
    typed,
    into,
    { ...read, bills: read.bills.filter((b) => !own.has(b.recordId)) },
    named,
  );
  if (checked.problems.length) return form(checked.problems);
  if (step === 'read') {
    const key = randomUUID();
    const grants = await gateway.confirmations(
      view,
      sourceEntityId,
      key,
      checked.bills,
    );
    const long = tooLongForOnePress(typed, grants);
    if (long) return form([long]);
    return shell(
      renderBillsReview(
        selected.label,
        into,
        read,
        typed,
        checked,
        key,
        grants,
      ),
    );
  }
  if (!UUID_PATTERN.test(typed.key))
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const results = await gateway.enter(
    view,
    company,
    sourceEntityId,
    typed.key,
    checked.bills.map((bill, at) => ({
      ...bill,
      grant: submission[`grant_${String(at)}`] ?? '',
    })),
  );
  const now = await gateway.read(view, company, sourceEntityId);
  return shell(
    renderBillsResult(
      selected.label,
      typed,
      results.map((result) =>
        result.status === 'entered'
          ? result
          : uncertainFailure(result.error)
            ? { status: 'unknown' as const }
            : {
                status: 'refused' as const,
                said:
                  plainRefusalSentence(result.error) ??
                  (typeof (result.error as { sentence?: unknown }).sentence ===
                  'string'
                    ? (result.error as { sentence: string }).sentence
                    : (into.operationIds
                        .map(
                          (id) =>
                            validationRefusalForOperation(
                              view,
                              id,
                              result.error,
                            )?.message,
                        )
                        .find(Boolean) ??
                      'Something changed since you read it. Read it again.')),
              },
      ),
      links,
      now === 'withheld' ? '' : await soFar(now),
    ),
    results.every((r) => r.status === 'entered') ? 200 : 422,
  );
}
const openingZero = (amount: string) => /^-?0(?:\.0+)?$/u.test(amount);

/** Every row a List's view keeps, up to a bound, with that List's figures. */
async function listViewRows(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  surface: CompiledSurfaceDefinition,
  viewLocal: string,
  company: string,
  now: Date,
  most = MOST_ROWS,
): Promise<{ readonly rows: SemanticRecordDto[]; readonly total: number }> {
  const list = surface.list!;
  const { query } = readCompiledSurfaceDataBinding(view, surface);
  const kept = list.views.find((v) => v.viewId.endsWith(viewLocal));
  if (!kept) return { rows: [], total: 0 };
  const state = {
    ...readDeclaredListState(list, new URL('http://surface-runtime.local')),
    viewId: kept.viewId,
  };
  const withoutLabels = await withheldListNames(view, queryGateway, list, [
    company,
  ]);
  const rows: SemanticRecordDto[] = [];
  // A whole list is read by the largest page a List may have.
  const paged = most > MOST_ROWS ? { ...list, pageSize: 100 } : list;
  for (let total = 0, offset = 0; ; offset += paged.pageSize) {
    const result = await queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: declaredListArguments(paged, state, {
        mode: 'page',
        now,
        pageOffset: offset,
        queryId: query.queryId,
        scopeArguments: query.legalEntityScope
          ? { [query.legalEntityScope.operand.parameterId]: company }
          : {},
        withoutLabels,
      }),
    });
    total = result.listCoverage?.totalCount ?? result.records.length;
    rows.push(...result.records);
    if (!result.records.length || rows.length >= total || rows.length >= most)
      return { rows, total };
  }
}

/** SHOP-PLAN-2: old and new dates of the ticked work, then the one yes. */
async function useWorkPlanDates(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const [company, ...others] = legalEntitySelectionForSurface(binding, url);
  const rows = selected.calendarResourceRows;
  const record = surfaces.find(
    (s) =>
      s.lifecycle === 'active' && s.surfaceId === rows?.body.recordSurfaceId,
  );
  if (!gateways.workPlanDates || !company || others.length || !record)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const answer = await gateways.workPlanDates.use(
    view,
    {
      surfaceId: selected.surfaceId,
      company,
      recordIds: pickedWork(submission),
      withoutQuoted: url.searchParams.get('quoted') === 'out',
    },
    submission[PLAN_DATES_STEP] === 'write'
      ? {
          digest: submission.planRead ?? '',
          follows: submission.planFollows ?? '',
        }
      : null,
  );
  if (answer.status === 'notAllowed')
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  // Nobody knows whether it was written: not a word that nothing was.
  if (answer.status === 'refused' && uncertainFailure(answer.error))
    throw answer.error;
  return {
    statusCode:
      answer.status === 'review' || answer.status === 'written'
        ? 200
        : answer.status === 'changed'
          ? 409
          : 422,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      planDatesPage(answer, {
        back: url.pathname + url.search,
        href: (recordId) =>
          surfaceHref(record, recordId, false, {
            view,
            legalEntitySelection: [company],
          }),
        refusal: (error) =>
          plainRefusalSentence(error) ??
          'It could not be changed. It may stand in a stage in which it is not edited, or wait for an approval. Open it to see why.',
      }),
    ),
  };
}

/**
 * BUY-FROM-LIST-1: the three steps of "Order from this list". Every step reads
 * the figures again with the person's own rights; the press compares them with
 * what the person read, and the gateway asks once more under its lock.
 */
async function orderFromList(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission | null,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const gateway = gateways.buyingOrders;
  const companies = legalEntitySelectionForSurface(binding, url);
  const into =
    gateway && ordersFrom(view, selected) && companies.length === 1
      ? await gateway.into(view)
      : null;
  if (!gateway || !into)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const company = companies[0]!;
  // MADE-PLAN-1: the same steps over what the open orders need.
  const planning = url.searchParams.get(ORDER_FROM_LIST) === PLAN_FOR_MADE;
  const plans = planning ? await gateway.plans(view) : null;
  if (planning && !plans)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const context = { view, legalEntitySelection: [company] };
  const shell = (body: string, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
    ),
  });
  const typeSurface = (role: 'record' | 'list', type = into.entityId) =>
    surfaces.find(
      (s) =>
        s.surfaceRole === role &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(view, s) === type,
    );
  const page = typeSurface('record');
  const links = {
    list: surfaceHref(selected, undefined, false, context),
    again: orderFromListPath(
      view,
      selected,
      [company],
      planning ? PLAN_FOR_MADE : '1',
    ),
    order: (recordId: string) =>
      page ? surfaceHref(page, recordId, false, context) : null,
  };
  const orderLabel = typeSurface('list')?.label ?? 'orders';
  const workPage = plans && typeSurface('record', plans.entityId);
  const workLabel =
    (plans && typeSurface('list', plans.entityId)?.label) ?? 'records';
  const workLink = (recordId: string, name: string) =>
    workPage
      ? `<a href="${escapeHtml(surfaceHref(workPage, recordId, false, context))}">${escapeHtml(name)}</a>`
      : escapeHtml(name);
  const mayMake =
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      into.createOperationIds,
      company,
    )) === 'eligible';
  const mayWork =
    plans !== null &&
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      plans.createOperationIds,
      company,
    )) === 'eligible';
  const picks = submission ? pickedItems(submission) : [];
  const sentWorks = plans && submission ? typedWorks(submission) : [];
  const typed = submission
    ? (typedOrders(submission) ??
      (sentWorks.length ? { lines: [], orders: [] } : null))
    : null;
  /** The supplier whose last price is wanted for an item. */
  const priceOf = new Map(
    [...picks, ...(typed?.lines ?? [])].map((p) => [p.itemId, p.supplierId]),
  );

  // Below its minimum, or short for open orders whatever its minimum.
  const now = gateways.clock?.() ?? new Date();
  const namespace = selected.surfaceId.split(':')[0]!;
  const short = surfaces.find((s) =>
    s.surfaceId.endsWith(`:surface.${SHORT_ITEM_LIST}`),
  );
  const reads = planning
    ? short?.list
      ? [[short, SHORT_ITEM_LIST, '_all'] as const]
      : []
    : ([
        [selected, BUYING_ORDER_LIST, '_to_buy'],
        ...(short?.list
          ? [[short, SHORT_ITEM_LIST, '_shortage'] as const]
          : []),
      ] as const);
  const cut: string[] = [];
  let cutOff = false;
  const items = new Map<
    string,
    NonNullable<ReturnType<typeof buyingItem>> & { readonly stocked: boolean }
  >();
  for (const [surface, local, viewLocal] of reads) {
    const { rows, total } = await listViewRows(
      view,
      gateways.queryGateway,
      surface,
      viewLocal,
      company,
      now,
      planning ? MOST_ITEMS : MOST_ROWS,
    );
    if (planning && rows.length < total)
      return shell(
        `<section class="panel" role="alert"><h1>Plan for made parts</h1><p>This company has ${String(total)} items, more than the ${String(MOST_ITEMS)} one plan reads, so there is no plan: a part of it could be wrong. Archive items you no longer use.</p><p><a href="${escapeHtml(links.list)}">Back to the list</a></p></section>`,
      );
    if (rows.length < total) {
      cutOff = true;
      cut.push(
        `Only ${String(rows.length)} of ${String(total)} items of ${surface.label} are shown. The others come up once these are on order: a draft does not move an item off this list until it is opened.`,
      );
    }
    for (const record of rows) {
      const item = record.archived
        ? null
        : buyingItem(record, local, namespace);
      if (item && !items.has(item.itemId))
        items.set(item.itemId, {
          ...item,
          stocked:
            record.values[`${namespace}:list_figure.${local}_status`] !==
            `${namespace}:list_band.${local}_not_stocked`,
        });
    }
  }
  const read = await gateway.read(
    view,
    company,
    [...items.values()].map(({ itemId, unit }) => {
      const supplierId = priceOf.get(itemId);
      return { itemId, unit, ...(supplierId && { priceOf: supplierId }) };
    }),
  );
  if (read === 'withheld')
    return shell(
      `<section class="panel" role="alert"><h1>${planning ? 'Plan for made parts' : 'Order from this list'}</h1><p>What is on order already is part of this page, and you may not see “${escapeHtml(orderLabel)}”. Ask an owner of the business.</p><p><a href="${escapeHtml(links.list)}">Back to the list</a></p></section>`,
      403,
    );
  let made: MadePage | null = null;
  let making: Extract<
    Awaited<ReturnType<typeof gateway.plan>>,
    { makes: unknown }
  >['makes'] = [];
  if (plans) {
    const answer = await gateway.plan(
      view,
      company,
      new Map([...items.values()].map((i) => [i.itemId, i.unit])),
    );
    const planned =
      answer === 'withheld'
        ? {
            refused:
              'You may not read all of the orders, the parts lists and the records this plan is made from, so it would leave something out. Ask an owner of the business.',
          }
        : madePage(items, read.facts, answer, plans);
    if ('refused' in planned)
      return shell(
        `<section class="panel" role="alert"><h1>Plan for made parts</h1><p>There is no plan now. ${escapeHtml(planned.refused)}</p><p><a href="${escapeHtml(links.list)}">Back to the list</a></p></section>`,
        answer === 'withheld' ? 403 : 200,
      );
    made = planned;
    if (answer !== 'withheld' && 'makes' in answer) making = answer.makes;
  }
  const rows = new Map<string, BuyingRow>(
    [...items.values()].map((item) => [
      item.itemId,
      buyingRow(item, read.facts.get(item.itemId)!),
    ]),
  );
  if (made) {
    rows.clear();
    for (const [itemId, row] of made.rows)
      rows.set(itemId, plannedRow(row, made));
  }
  if (!planning && read.leftOut.length)
    cut.push(
      `Not looked at here, though it may have to be ordered: ${read.leftOut
        .slice(0, 10)
        .map((l) => `${l.item} (${uncountedWords(l.lines)})`)
        .join(
          '; ',
        )}${read.leftOut.length > 10 ? `; and ${String(read.leftOut.length - 10)} more` : ''}.`,
    );
  if (
    read.leftOut.length ||
    [...rows.values()].some(
      ({ facts }) => facts.openInOther.length > 0 || facts.uncounted.length > 0,
    )
  )
    cut.push(
      'The Buying worklist itself counts a line in another unit as if it were the item’s own, so its figures can differ from these.',
    );

  const namesOf = async (entityId: string) => {
    const target = pickerListSurfaceFor(
      view,
      surfaces.filter((s) => s.lifecycle === 'active'),
      entityId,
    );
    const found =
      target &&
      (await recordPickerOptions(view, target, gateways.queryGateway, [
        company,
      ]));
    return {
      more: found?.hasMore ?? false,
      list: (found?.options ?? []).map(({ recordId, label }): Named => ({
        recordId,
        name: label,
      })),
    };
  };
  const suppliers = await namesOf(into.supplierEntityId);
  const names = new Map(suppliers.list.map((s) => [s.recordId, s.name]));
  const nameSupplier = async (recordId: string) => {
    if (names.has(recordId)) return;
    const name = await recordDisplayName(
      view,
      surfaces,
      gateways,
      into.supplierEntityId,
      recordId,
      company,
    );
    if (name) names.set(recordId, name);
  };

  const supplierSelect = (row: BuyingRow) => {
    const chosen = picks.find((p) => p.itemId === row.itemId)?.supplierId;
    const known = [
      ...new Set([
        ...(row.facts.preferredSupplierId
          ? [row.facts.preferredSupplierId]
          : []),
        ...row.facts.suppliers.map((s) => s.supplierId),
      ]),
    ].flatMap((recordId) => {
      const name = names.get(recordId);
      return name === undefined ? [] : [{ recordId, name }];
    });
    return `<select name="${PICK_SUPPLIER}${row.itemId}" aria-label="Supplier of ${escapeHtml(row.name)}">${buyingOptions(
      [
        ...known,
        ...suppliers.list.filter(
          (s) => !known.some((k) => k.recordId === s.recordId),
        ),
      ],
      chosen ?? row.supplierId,
    )}</select>`;
  };
  const pick = async (problems: readonly string[] = []) => {
    for (const { facts } of rows.values())
      for (const id of [
        ...(facts.preferredSupplierId ? [facts.preferredSupplierId] : []),
        ...facts.suppliers.map((s) => s.supplierId),
      ])
        await nameSupplier(id);
    if (made && plans)
      return shell(
        renderPlan(made, {
          today: read.today,
          workLabel,
          orderLabel,
          mayMake: mayWork,
          mayOrder: mayMake,
          neededOn: plans.neededOn,
          cut,
          problems,
          chosen: picks.length ? new Set(picks.map((p) => p.itemId)) : null,
          links: { list: links.list },
          supplier: (row) => supplierSelect(rows.get(row.item.itemId)!),
          step: BUY_STEP,
          pick: PICK_ITEM,
          making: new Map(
            [...Map.groupBy(making, (m) => m.itemId)].map(([itemId, all]) => [
              itemId,
              all.map((m) => ({
                html: `${escapeHtml(m.left)} on ${workLink(m.recordId, m.name)}${m.draft ? ' (draft)' : ''}`,
                draft: m.draft === true,
              })),
            ]),
          ),
        }),
        problems.length ? 422 : 200,
      );
    return shell(
      renderPicks([...rows.values()], suppliers.list, names, {
        orderLabel,
        mayMake,
        cut: [
          ...cut,
          ...(suppliers.more
            ? [
                `Only the first ${String(suppliers.list.length)} names can be chosen as a supplier. For another one, make it the preferred supplier of the item.`,
              ]
            : []),
        ],
        links,
        problems,
        ...(picks.length && {
          chosen: new Map(picks.map((p) => [p.itemId, p.supplierId])),
        }),
      }),
      problems.length ? 422 : 200,
    );
  };
  if (!submission) return pick();
  if (!mayMake && !mayWork)
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const step = submission[BUY_STEP];

  const places = into.placeEntityId
    ? (await namesOf(into.placeEntityId)).list
    : [];
  const currencyOf = (row: BuyingRow, supplierId: string) =>
    row.facts.suppliers.find((s) => s.supplierId === supplierId);
  const workPlaces = plans?.placeEntityId
    ? plans.placeEntityId === into.placeEntityId
      ? places
      : (await namesOf(plans.placeEntityId)).list
    : [];
  const worksIn = (works: readonly ReviewedWork[]) =>
    made && plans
      ? {
          works: {
            html: renderWorks(works, made, plans, workPlaces, workLabel),
            making: keptWorks(works).length,
            label: workLabel,
          },
        }
      : {};
  /** What a line starts with, and where its price comes from. */
  const priced = (row: BuyingRow, supplierId: string, currency: string) => {
    const last = currencyOf(row, supplierId)?.last;
    if (!last)
      return { price: '', note: noPriceWords(currencyOf(row, supplierId)) };
    const said = `${last.currency ? `${last.currency} ` : ''}${moneyText(last.price)}${last.madeOn ? ` on ${last.madeOn}` : ''}, ${last.order}`;
    return last.currency !== null && last.currency !== currency
      ? { price: '', note: `Last ${said}: another currency` }
      : { price: last.price, note: `Last ${said}` };
  };

  /** PRICE-LIST-ANY-1: what the supplier asks for so many, where the order's
   * price starts from that; the last order's price otherwise, as before. */
  const askPrices = async (
    asks: readonly {
      readonly row: BuyingRow;
      readonly supplierId: string;
      readonly currency: string;
      readonly quantity: string;
    }[],
  ): Promise<
    readonly {
      readonly price: string;
      readonly note: string;
      readonly currency: string;
      readonly asked?: string;
    }[]
  > => {
    const readable = asks.flatMap(({ row, supplierId, currency, quantity }) =>
      /^\d{1,20}(?:\.\d{1,9})?$/u.test(quantity)
        ? [{ itemId: row.itemId, supplierId, currency, quantity }]
        : [],
    );
    const found =
      readable.length === asks.length && gateway.asked
        ? await gateway.asked(view, company, readable)
        : null;
    return asks.map(({ row, supplierId, currency, quantity }, index) => {
      const one = found?.[index];
      return one
        ? {
            price: one.price ?? '',
            note: one.note,
            currency: one.currency,
            asked: askedFor(quantity, one.price ?? '', one.currency),
          }
        : { ...priced(row, supplierId, currency), currency };
    });
  };

  if (step === 'review') {
    const problems = [
      ...(picks.length ? [] : ['Tick what to order first.']),
      ...(picks.length > MOST_PICKS
        ? [`Tick at most ${String(MOST_PICKS)} items at a time.`]
        : []),
    ];
    for (const { itemId, supplierId } of picks) {
      const row = rows.get(itemId);
      const planned = made?.rows.get(itemId);
      if (planned?.plan.act === 'make' && row?.proposed !== '0') {
        if (!mayWork)
          problems.push(`You may not make “${workLabel}” for ${row!.name}.`);
        continue;
      }
      if (planned && !mayMake) {
        problems.push(`You may not make “${orderLabel}” for ${row!.name}.`);
        continue;
      }
      const unknown = row && notProposed(row);
      if (unknown) problems.push(unknown);
      else if (!row || row.proposed === '0')
        problems.push(
          row || !cutOff
            ? `${row?.name ?? 'An item you ticked'} need not be ordered any more. It is not ticked now.`
            : goneWords(cutOff),
        );
      else if (!isRecordId(supplierId))
        problems.push(`Choose a supplier for ${row.name}.`);
      else await nameSupplier(supplierId);
      if (row && isRecordId(supplierId) && !names.has(supplierId))
        problems.push(`Choose another supplier for ${row.name}.`);
    }
    if (problems.length) return pick(problems);
    const isMade = (itemId: string) =>
      made?.rows.get(itemId)?.plan.act === 'make';
    const works = picks
      .filter((p) => isMade(p.itemId))
      .map((p) =>
        startWork(
          made!.rows.get(p.itemId)!,
          made!,
          plans!,
          read.today,
          workPlaces,
          rows.get(p.itemId)!.facts.mark,
        ),
      );
    const grouped = Map.groupBy(
      picks.filter((p) => !isMade(p.itemId)),
      (p) => p.supplierId,
    );
    const orders: ReviewedOrder[] = [];
    for (const [supplierId, chosen] of grouped) {
      const own = chosen.map((p) => rows.get(p.itemId)!);
      const bought = own.flatMap((row) => currencyOf(row, supplierId) ?? []);
      const known = bought.find((b) => b.currency)?.currency ?? '';
      const lead = own.map((row) => row.facts.leadTimeDays);
      // Known only when it is known of every line: the slowest one counts.
      const expected = lead.every((days) => days !== null)
        ? new Date(Date.parse(read.today) + Math.max(...lead) * 86_400_000)
            .toISOString()
            .slice(0, 10)
        : '';
      const placed = bought.find(
        (b) => b.placeId && places.some((p) => p.recordId === b.placeId),
      )?.placeId;
      const name = names.get(supplierId)!;
      const prices = await askPrices(
        own.map((row) => ({
          row,
          supplierId,
          currency: known,
          quantity: row.proposed,
        })),
      );
      const currency =
        known || (prices.find((p) => p.currency)?.currency ?? '');
      orders.push({
        supplier: { recordId: supplierId, name },
        head: {
          supplierId,
          name: `${name.slice(0, 200)} ${read.today}`,
          currency,
          placeId: placed ?? (places.length === 1 ? places[0]!.recordId : ''),
          expected,
        },
        lines: own.map((row, index) => {
          const { price, note, asked } = prices[index]!;
          return {
            row,
            quantity: row.proposed,
            price,
            priceNote: note,
            ...(asked !== undefined && { asked }),
          };
        }),
      });
    }
    return shell(
      renderReview(orders, into, places, randomUUID(), {
        orderLabel,
        back: links.again,
        ...worksIn(works),
      }),
    );
  }

  const key = submission[BUY_KEY] ?? '';
  if ((step !== 'make' && step !== 'again') || !typed || !isRecordId(key))
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  for (const { supplierId } of typed.orders) await nameSupplier(supplierId);
  const gone = typed.lines.filter((l) => !rows.has(l.itemId));
  const stale = typed.lines.filter((l) => {
    const row = rows.get(l.itemId);
    return row && basisOf(row) !== l.basis;
  });
  const workMark = (itemId: string) => {
    const row = made?.rows.get(itemId);
    return row && made
      ? `${planBasis(row, made)}|${row.facts.mark}`
      : undefined;
  };
  const staleWorks = sentWorks.filter((w) => workMark(w.itemId) !== w.basis);
  const works = sentWorks.flatMap((w): ReviewedWork[] => {
    const row = made?.rows.get(w.itemId);
    if (!row || row.plan.act !== 'make' || row.plan.unclear) return [];
    return [
      {
        made: row,
        typed: staleWorks.includes(w)
          ? {
              ...w,
              quantity: startWork(row, made!, plans!, '', [], '').typed
                .quantity,
              basis: workMark(w.itemId)!,
            }
          : w,
      },
    ];
  });
  // PRICE-LIST-ANY-1: for another quantity the supplier may ask another price.
  // A proposed price nobody typed over follows, and is read before the press.
  const toAsk = typed.lines.flatMap((l) => {
    const row = rows.get(l.itemId);
    const head = typed.orders.find((o) => o.supplierId === l.supplierId);
    if (!row || !head) return [];
    const quantity = stale.includes(l) ? row.proposed : l.quantity;
    return [
      {
        line: l,
        row,
        supplierId: l.supplierId,
        currency: head.currency,
        quantity,
      },
    ];
  });
  const answers = new Map(
    (await askPrices(toAsk)).map((one, at) => [toAsk[at]!.line, one] as const),
  );
  const follows = new Map(
    toAsk.flatMap(({ line, quantity, currency }) => {
      const one = answers.get(line);
      return one?.asked !== undefined &&
        priceToAsk({ ...line, quantity }, currency)
        ? [[line, one] as const]
        : [];
    }),
  );
  const review = (): ReviewedOrder[] =>
    typed.orders.flatMap((head) => {
      const lines = typed.lines.flatMap((l) => {
        const row = rows.get(l.itemId);
        return row && l.supplierId === head.supplierId
          ? [
              {
                row,
                // Read before something changed: what is still missing now,
                // so that a second Confirm never orders the old need.
                quantity: stale.includes(l) ? row.proposed : l.quantity,
                price: follows.get(l)?.price ?? l.price,
                priceNote:
                  answers.get(l)?.note ??
                  priced(row, head.supplierId, head.currency).note,
                ...(answers.get(l)?.asked !== undefined && {
                  asked: answers.get(l)!.asked!,
                }),
              },
            ]
          : [];
      });
      return lines.length
        ? [
            {
              supplier: {
                recordId: head.supplierId,
                name: names.get(head.supplierId) ?? 'Supplier: name not shown',
              },
              head,
              lines,
            },
          ]
        : [];
    });
  const orders = review();
  const reviewed = (
    problems: readonly string[],
    title?: string,
    nextKey = key,
  ) =>
    orders.length || works.length
      ? shell(
          renderReview(orders, into, places, nextKey, {
            orderLabel,
            back: links.again,
            problems,
            ...worksIn(works),
            ...(title !== undefined && { title }),
          }),
          problems.length ? 422 : 200,
        )
      : pick(problems);
  /** What changed since the person read it: the new figures, in words. */
  const changedWords = (row: BuyingRow | undefined) =>
    row
      ? `${row.name}: ${row.projected} will be there now${row.facts.drafts.length ? `, and ${row.facts.drafted} stands on ${row.facts.drafts.map((d) => d.order).join(', ')}` : ''}. ${row.facts.uncounted.length ? `${notProposed(row)!} Its quantity is 0 now.` : row.proposed === '0' ? 'Nothing more has to be ordered, so its quantity is 0 now.' : `${row.proposed} still has to be ordered, and that is its quantity now.`}`
      : goneWords(cutOff);
  const CHANGED = 'Something changed while you read. Nothing was made';
  // The same form sent again names the drafts it made, as they are called now:
  // what was typed since is not taken over, and the page says so.
  const madeIds = typed.orders.length
    ? await gateway.made(view, key, typed.orders.length)
    : null;
  const workedIds = await gateway.worked(view, key, sentWorks.length);
  if (madeIds || workedIds) {
    const before: Named[] = [];
    for (const [type, recordId] of [
      ...(workedIds ?? []).map((id) => [plans!.entityId, id] as const),
      ...(madeIds ?? []).map((id) => [into.entityId, id] as const),
    ]) {
      const name = await recordDisplayName(
        view,
        surfaces,
        gateways,
        type,
        recordId,
        company,
      );
      if (name) before.push({ recordId, name });
    }
    return shell(
      renderMadeBefore(before, {
        ...links,
        order: (recordId) =>
          workPage && workedIds?.includes(recordId)
            ? surfaceHref(workPage, recordId, false, context)
            : links.order(recordId),
      }),
    );
  }
  if (gone.length || stale.length || staleWorks.length)
    return reviewed(
      [
        ...new Set([
          ...[...gone, ...stale].map((l) => {
            const planned = made?.rows.get(l.itemId);
            return planned
              ? `${itemName(planned)}: ${planned.plan.missing} still missing now, and that is its quantity now.`
              : changedWords(rows.get(l.itemId));
          }),
          ...staleWorks.map((w) => {
            const planned = made?.rows.get(w.itemId);
            return planned
              ? `${itemName(planned)}: ${planned.plan.missing} still to make now, and that is its quantity now.`
              : 'An item you chose is not needed any more and was taken off.';
          }),
        ]),
      ],
      CHANGED,
    );
  const problems = [
    ...(plans ? workProblems(works, plans) : []),
    ...(orders.length && (!plans || keptOrders(orders).length)
      ? orderProblems(orders, into)
      : []),
    ...(plans && !keptOrders(orders).length && !keptWorks(works).length
      ? ['Every line is 0, so there is no draft to make.']
      : []),
  ];
  // What a person confirms is what they read.
  const otherPrices = [...follows]
    .filter(([line, { price }]) => price !== line.price)
    .map(([line, { price }]) => {
      const { name } = rows.get(line.itemId)!;
      return price
        ? `${name}: for ${line.quantity} the price of one is ${moneyText(price)}${line.price ? `, not ${moneyText(line.price)}` : ''}. Read the amounts and confirm again.`
        : `${name}: there is no price for ${line.quantity} in the currency of this order. Type the price of one.`;
    });
  if (step === 'again') return reviewed(problems);
  if (problems.length) return reviewed([...problems, ...otherPrices]);
  if (otherPrices.length)
    return reviewed(
      otherPrices,
      'The price is another one for this quantity. Nothing was made',
    );
  try {
    const pressed = await gateway.make(
      view,
      company,
      key,
      new Map(
        [...typed.lines, ...sentWorks].map((l) => [
          l.itemId,
          l.basis.split('|').at(-1)!,
        ]),
      ),
      ordersToMake(orders, into),
      made && plans ? worksToMake(works, made, plans) : [],
    );
    if (pressed.status === 'withheld')
      return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
    if (pressed.status === 'changed')
      // Read again from the start: the figures above are the old ones.
      return orderFromList(
        view,
        gateways,
        selection,
        binding,
        url,
        workspaceContext,
        submission,
      );
    return shell(
      renderMade(
        pressed.orders,
        names,
        links,
        (pressed.works ?? []).map(
          (w) =>
            `${workLink(w.recordId, w.name)}: ${String(w.lines)} ${w.lines === 1 ? 'part' : 'parts'}`,
        ),
        planning ? 'Back to the plan' : undefined,
      ),
    );
  } catch (error) {
    if (uncertainFailure(error)) throw error;
    const said =
      plainRefusalSentence(error) ??
      [...into.createOperationIds, ...(plans?.createOperationIds ?? [])]
        .map((id) => validationRefusalForOperation(view, id, error)?.message)
        .find(Boolean) ??
      ((error as { code?: unknown }).code === 'MODULE_FIELD_VALUE_INVALID'
        ? 'Something you typed does not fit its field on the order, for example a price with too many decimal places.'
        : undefined) ??
      refusalWords(error)?.sentence ??
      'One of the orders was refused. Look at what you typed, or make this order on its own form to see why.';
    return reviewed([`Nothing was made. ${said}`]);
  }
}

// ---- BOOKS-MONTH-1: the parts of a normal month in the books ---------------
/** Whether this List or record page has the part, in this release. */
const booksPart = (
  view: RuntimeViewContract.RequestRuntimeView,
  part: MonthlyBookPart,
  surface: CompiledSurfaceDefinition,
) => {
  const entityId = surfaceSourceEntityId(view, surface);
  return (
    entityId !== null &&
    hasMonthlyBook(view.projections.surface.payload, part, entityId)
  );
};
const booksPath = (
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  company: string,
  rest: Readonly<Record<string, string>>,
  recordId?: string,
) =>
  `${surfaceHref(surface, recordId, false, { view, legalEntitySelection: [company] })}&${new URLSearchParams(rest).toString()}`;
const booksPanel = (title: string, body: string) =>
  `<section class="panel" aria-label="${escapeHtml(title)}"><h2>${escapeHtml(title)}</h2>${body}</section>`;
const booksList = (sentences: readonly string[]) =>
  `<ul>${sentences.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`;

/** The form that sets a repeating journal up, or changes it from a month on. */
function renderRepeatForm(form: {
  readonly step: 'setUp' | 'change';
  readonly hidden: Readonly<Record<string, string>>;
  readonly from: string;
  readonly until: string;
  readonly day: string;
  readonly journal: RepeatedJournal;
  readonly button: string;
  /** Whether the daily run prepares its drafts. */
  readonly byRun: boolean;
  /** It repeats already: a second one needs its own yes. */
  readonly twice?: boolean;
}): string {
  const input = (name: string, label: string, value: string, more: string) =>
    `<p><label>${escapeHtml(label)} <input name="${name}" value="${escapeHtml(value)}" ${more}></label></p>`;
  return `<form method="post">${Object.entries(form.hidden)
    .map(([name, value]) => buyingHidden(name, value))
    .join(
      '',
    )}${input('repeatFrom', form.step === 'setUp' ? 'First month' : 'From this month on', form.from, 'type="month" required')}${input('repeatUntil', 'Last month', form.until, 'type="month" required')}${input('repeatDay', 'Day of the month', form.day, 'type="number" min="1" max="31" required')}${input('repeatMemo', 'Memo', form.journal.memo, 'maxlength="1000"')}${readyTable(
    ['Account', 'Side', `Amount ${escapeHtml(form.journal.currency)}`],
    form.journal.lines.map(
      (line, at) =>
        `<tr>${readyCell('Account', escapeHtml(line.account))}${readyCell('Side', line.side === 'D' ? 'Debit' : 'Credit')}${readyCell('Amount', `<input name="repeatAmount_${String(at)}" value="${escapeHtml(line.amount)}" inputmode="decimal" autocomplete="off" aria-label="Amount of line ${String(at + 1)}, ${escapeHtml(line.account)}">`)}</tr>`,
    ),
  )}<p>On its day each month stands ready as a journal. A person makes the draft, or the daily run does if you ask for it below; a person posts it. The 31st is the last day of a shorter month. Nothing is posted by itself.</p><p><label><input type="checkbox" name="repeatByRun" value="yes"${form.byRun ? ' checked' : ''}> Prepare the draft by itself on its day</label></p><p class="hint">From this month on the daily run then makes the draft you would make by a press, in this company only and as long as you may make it yourself. A month before this one stays ready for a press. Whoever saves with this tick is the one who asks for it. Nothing is marked ready or posted.</p>${form.twice ? '<p><label><input type="checkbox" name="repeatTwice" value="yes" required> Yes, set up another one: while the other one runs, each month gets a second draft</label></p>' : ''}<p><button type="submit" name="${BOOKS_STEP}" value="${form.step}">${escapeHtml(form.button)}</button></p></form>`;
}

/**
 * "Journals that repeat", beside the list of journal drafts: what is due, the
 * press that makes the drafts, and what is set up. Each month is its own draft,
 * so one that is refused is named and does not stop the others.
 */
async function repeatingJournalsPage(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission | null,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const gateway = gateways.repeatingJournals;
  const companies = legalEntitySelectionForSurface(binding, url);
  const beside =
    gateway &&
    selected.surfaceRole === 'list' &&
    booksPart(view, 'repeatingJournal', selected) &&
    companies.length === 1
      ? await gateway.beside(view)
      : null;
  if (!gateway || !beside)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const company = companies[0]!;
  const shell = (body: string, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
    ),
  });
  const here = (rest: Readonly<Record<string, string>> = {}) =>
    booksPath(view, selected, company, { [BOOKS]: REPEAT, ...rest });
  const back = `<p><a href="${escapeHtml(here())}">Journals that repeat</a></p>`;
  const record = surfaces.find(
    (s) =>
      s.surfaceRole === 'record' &&
      s.lifecycle === 'active' &&
      surfaceSourceEntityId(view, s) === beside.entityId,
  );
  const draftLink = (draftId: string, label: string) =>
    record
      ? `<a href="${escapeHtml(surfaceHref(record, draftId, false, { view, legalEntitySelection: [company] }))}">${escapeHtml(label)}</a>`
      : escapeHtml(label);
  const all = await gateway.read(view, company);
  if (all === 'withheld')
    return shell(
      `<section class="panel" role="alert"><h1>Journals that repeat</h1><p>You may not see every journal of this company, so this page is not shown to you. Ask an owner of the business.</p></section>`,
      403,
    );
  const mayMake =
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      beside.createOperationIds,
      company,
    )) === 'eligible';
  const page = (
    said: readonly string[] = [],
    problems: readonly string[] = [],
    now = all,
  ) => {
    const due = dueMonths(now);
    const closed = now.repeats.flatMap((repeat) =>
      repeat.months
        .filter((m) => m.state === 'closed')
        .map((month) => closedWords(repeat, month, now.closedThrough!)),
    );
    const early = beforeWords(now);
    const waiting = waitingWords(now);
    const running = repeatRunWords(now);
    const shown = due.slice(0, MOST_MONTHS);
    return shell(
      `${buyingHeading('Journals that repeat')}${buyingNotes(problems, 'Not done')}${
        said.length
          ? `<section class="panel" role="status" aria-label="Done"><ul>${said.map((s) => `<li>${s}</li>`).join('')}</ul></section>`
          : ''
      }${booksPanel(
        'Ready now',
        shown.length
          ? `${mayMake ? '<form method="post">' : ''}${readyTable(
              ['Journal', 'Month', 'Date', 'Amount', 'Lines'],
              shown.map(
                ({ repeat, month }) =>
                  `<tr>${readyCell('Journal', `${mayMake ? buyingHidden(`month_${repeat.repeatId}_${month.month}`, String(month.version)) : ''}${escapeHtml(month.journal.memo || repeatName(repeat))}`)}${readyCell('Month', escapeHtml(monthWords(month.month)))}${readyCell('Date', escapeHtml(month.day))}${readyCell('Amount', `<strong>${escapeHtml(movedBy(month.journal))}</strong>`)}${readyCell('Lines', lineWords(month.journal).map(escapeHtml).join('<br>'))}</tr>`,
              ),
            )}${due.length > shown.length ? `<p>${String(due.length - shown.length)} more stand ready after these.</p>` : ''}${
              mayMake
                ? `<p>Each becomes one journal draft with these lines. Nothing is posted.</p><p><button type="submit" name="${BOOKS_STEP}" value="make">${shown.length === 1 ? 'Make this draft' : `Make these ${String(shown.length)} drafts`}</button></p></form>`
                : '<p>You may read this page but not make a journal draft.</p>'
            }`
          : '<p>No month is due that is not made already.</p>',
      )}${waiting.length ? booksPanel('Waiting', booksList(waiting)) : ''}${running.length ? booksPanel('Prepared by itself', booksList(running)) : ''}${closed.length ? booksPanel('Closed months', booksList(closed)) : ''}${early.length ? booksPanel('Before the books start', booksList(early)) : ''}${booksPanel(
        'What is set up',
        now.repeats.length
          ? `${now.repeats
              .map((repeat) => {
                const [made, removed] = [false, true].map((gone) =>
                  repeat.months.filter(
                    (m) =>
                      m.draftId !== undefined &&
                      repeat.removed.includes(m.draftId) === gone,
                  ),
                ) as [RepeatMonth[], RepeatMonth[]];
                return `<section aria-label="${escapeHtml(repeatName(repeat))}"><h3>${escapeHtml(repeatName(repeat))}</h3>${booksList([...setUpWords(repeat.versions), ...[byRunWords(repeat)].flatMap((said) => said ?? [])])}<p>${repeat.next ? `Next on ${escapeHtml(repeat.next)}.` : 'No month comes after these.'}${made.length ? ` Made: ${made.map((m) => `${draftLink(m.draftId!, monthWords(m.month))}${m.draftId! in repeat.prepared ? ' (by the daily run)' : ''}`).join(', ')}.` : ''}${removed.length ? ` Removed: ${removed.map((m) => draftLink(m.draftId!, monthWords(m.month))).join(', ')}. The draft was archived, and the month is not made again.` : ''}</p>${mayMake ? `<p><a class="secondary-action" href="${escapeHtml(here({ change: repeat.repeatId }))}">Change or stop</a></p>` : ''}</section>`;
              })
              .join(
                '',
              )}${now.total > now.repeats.length ? `<p>Only the newest ${String(now.repeats.length)} of ${String(now.total)} are shown.</p>` : ''}`
          : '<p>Nothing repeats yet. Open a journal and choose “Repeat this journal”.</p>',
      )}<p><a href="${escapeHtml(surfaceHref(selected, undefined, false, { view, legalEntitySelection: [company] }))}">Back to ${escapeHtml(selected.label)}</a></p>`,
      problems.length ? 422 : 200,
    );
  };

  const denied = () => operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const journalId = url.searchParams.get('journal');
  const changeId = url.searchParams.get('change');
  const step = submission?.[BOOKS_STEP];
  if (submission && !mayMake) return denied();

  if (journalId !== null) {
    if (!UUID_PATTERN.test(journalId) || !mayMake) return denied();
    const found = await gateway.journal(view, company, journalId);
    if (!found)
      return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
    const stop = cannotRepeat(found);
    const form = (
      typed: Submitted,
      problems: readonly string[],
      now = all,
      /** The database found one that this page does not list. */
      twice = false,
    ) => {
      const after = monthsOn(monthOf(found.date || all.today), 1).slice(0, 7);
      const already = repeatsAlready(now, journalId, typed.repeatKey);
      const notes = [
        ...(found.reverses
          ? [
              'This journal is reversed on a later day. The repeated ones are not: type “Reverse on” on each draft that needs it.',
            ]
          : []),
        ...(found.leftOut.length
          ? [
              `Not copied, so fill it in on each draft: ${found.leftOut.map(stepFieldLabels(view)).join(', ')}.`,
            ]
          : []),
      ];
      return shell(
        `${buyingHeading('Repeat this journal')}${buyingNotes(problems, 'Not yet')}${
          stop
            ? `<p>${escapeHtml(stop)}</p>`
            : `${already.map((one) => booksPanel('This journal is set up to repeat already', `${booksList(setUpWords(one.versions))}<p><a class="secondary-action" href="${escapeHtml(here({ change: one.repeatId }))}">Change or stop</a></p>`)).join('')}${notes.length ? booksList(notes) : ''}${renderRepeatForm(
                {
                  step: 'setUp',
                  byRun: typed.repeatByRun === 'yes',
                  twice: already.length > 0 || twice,
                  hidden: { repeatKey: typed.repeatKey ?? randomUUID() },
                  from: typed.repeatFrom ?? after,
                  until: typed.repeatUntil ?? '',
                  day: typed.repeatDay ?? dayOfMonth(found.date || all.today),
                  journal: retyped(found.journal, typed),
                  button: 'Repeat it each month',
                },
              )}`
        }${back}`,
        problems.length ? 422 : 200,
      );
    };
    if (!submission) return form({}, []);
    const key = submission.repeatKey ?? '';
    if (step !== 'setUp' || stop || !UUID_PATTERN.test(key))
      return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
    const typed = typedRepeat(submission, found.journal);
    if ('problems' in typed) return form(submission, typed.problems);
    if (
      repeatsAlready(all, journalId, key).length &&
      submission.repeatTwice !== 'yes'
    )
      return form(submission, [repeatRefusal(new Error('ledger.repeatTwice'))]);
    try {
      const put = await gateway.put(view, company, {
        repeatId: key,
        expected: 0,
        source: journalId,
        second: submission.repeatTwice === 'yes',
        byRun: submission.repeatByRun === 'yes',
        ...typed,
      });
      if (put === 'withheld') return denied();
    } catch (error) {
      if (uncertainFailure(error)) throw error;
      // Somebody else may have set it up since the page was read.
      const now = await gateway.read(view, company);
      return form(
        submission,
        [repeatRefusal(error)],
        now === 'withheld' ? all : now,
        String((error as Error).message).endsWith('ledger.repeatTwice'),
      );
    }
    return { statusCode: 303, html: '', location: here({ done: 'set' }) };
  }

  if (changeId !== null) {
    const repeat = all.repeats.find((r) => r.repeatId === changeId);
    const latest = repeat?.versions.at(-1);
    const words = repeat?.versions.findLast((v) => v.journal);
    if (!repeat || !latest || !words?.journal || !mayMake) return denied();
    const first = firstOpenMonth(repeat);
    const open = first.slice(0, 7);
    // The accounts are those of every version: a change types only the rest.
    const opens = spokenIn(repeat.versions, first) ?? words;
    const form = (typed: Submitted, problems: readonly string[]) =>
      shell(
        `${buyingHeading(repeatName(repeat))}${buyingNotes(problems, 'Not yet')}${booksPanel(
          'What is set up',
          booksList(setUpWords(repeat.versions)),
        )}${booksPanel(
          'Change it from a month on',
          renderRepeatForm({
            step: 'change',
            byRun: typed[BOOKS_STEP]
              ? typed.repeatByRun === 'yes'
              : repeat.byRun?.state === 'on',
            hidden: {
              repeatVersion: String(latest.version),
              repeatOpened: typed.repeatOpened ?? String(opens.version),
            },
            from: typed.repeatFrom ?? open,
            until: typed.repeatUntil ?? lastMonthOf(repeat.versions, first),
            day: typed.repeatDay ?? String(opens.day),
            journal: retyped(opens.journal!, typed),
            button: 'Change it from then on',
          }),
        )}${booksPanel(
          'Who makes the draft',
          `${booksList([byRunWords(repeat) ?? 'A person makes each draft by a press. The daily run leaves this journal alone.'])}<form method="post">${buyingHidden('repeatVersion', String(latest.version))}${repeat.byRun?.state === 'on' ? '' : buyingHidden('repeatByRun', 'yes')}<p><button type="submit" name="${BOOKS_STEP}" value="byRun">${repeat.byRun?.state === 'on' ? 'Do not prepare it by itself any more' : 'Prepare the draft by itself on its day'}</button></p></form>`,
        )}${booksPanel(
          'Stop it from a month on',
          `<form method="post">${buyingHidden('repeatVersion', String(latest.version))}<p><label>Stop from this month on <input name="stopFrom" type="month" value="${escapeHtml(typed.stopFrom ?? open)}" required></label></p><p>Months before it still stand ready. Drafts that are made stay.</p><p><button type="submit" name="${BOOKS_STEP}" value="stop">Stop it</button></p></form>`,
        )}${back}`,
        problems.length ? 422 : 200,
      );
    if (!submission) return form({}, []);
    const expected = Number(submission.repeatVersion);
    if (
      !['change', 'stop', 'byRun'].includes(step ?? '') ||
      !Number.isSafeInteger(expected) ||
      expected < 1
    )
      return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
    if (step === 'byRun') {
      try {
        const said = await gateway.prepareByRun(view, company, {
          repeatId: repeat.repeatId,
          version: expected,
          byRun: submission.repeatByRun === 'yes',
        });
        if (said === 'withheld') return denied();
        return {
          statusCode: 303,
          html: '',
          location: here({ done: said ? 'byRun' : 'byHand' }),
        };
      } catch (error) {
        if (uncertainFailure(error)) throw error;
        return form(submission, [repeatRefusal(error)]);
      }
    }
    const typed = typedRepeat(submission, words.journal);
    if (step === 'change' && 'problems' in typed)
      return form(submission, typed.problems);
    if (step === 'stop' && !isMonth(submission.stopFrom))
      return form(submission, ['Choose the month to stop from.']);
    if (
      !('problems' in typed) &&
      step === 'change' &&
      expected === latest.version &&
      submission.repeatYes !== 'yes'
    ) {
      // The figures typed over are those of the version the form showed.
      const opened = Number(submission.repeatOpened);
      const undone = undoneWords(
        repeat.versions,
        { ...typed, version: expected + 1 },
        Number.isSafeInteger(opened) ? opened : 0,
      );
      if (undone.length)
        return shell(
          `${buyingHeading(repeatName(repeat))}<section class="panel" role="alert" aria-label="This change undoes something"><h2>This change undoes something that is set up</h2>${booksList(undone)}</section><form method="post">${Object.entries(
            submission,
          )
            .filter(
              ([name]) => name === 'repeatVersion' || REPEAT_FIELD.test(name),
            )
            .map(([name, value]) => buyingHidden(name, value))
            .join(
              '',
            )}${buyingHidden('repeatYes', 'yes')}<p>Nothing is changed yet. To keep one of these months as it is, go back, end this change before it, and set the later months up again after it.</p><p><button type="submit" name="${BOOKS_STEP}" value="change">Yes, change these months too</button></p></form><p><a href="${escapeHtml(here({ change: repeat.repeatId }))}">Go back and change nothing</a></p>`,
          422,
        );
    }
    try {
      const put = await gateway.put(view, company, {
        repeatId: repeat.repeatId,
        expected,
        source: repeat.repeatId,
        ...(step === 'change' && !('problems' in typed)
          ? { ...typed, byRun: submission.repeatByRun === 'yes' }
          : {
              from: `${submission.stopFrom!}-01`,
              until: null,
              day: words.day,
              journal: null,
            }),
      });
      if (put === 'withheld') return denied();
    } catch (error) {
      if (uncertainFailure(error)) throw error;
      return form(submission, [repeatRefusal(error, undefined, true)]);
    }
    return { statusCode: 303, html: '', location: here({ done: step! }) };
  }

  if (!submission) {
    const done = url.searchParams.get('done');
    return page(
      done === 'set'
        ? ['It repeats from now on, as it stands below.']
        : done === 'change'
          ? ['It is changed, as it stands below. What was made stays.']
          : done === 'stop'
            ? ['It is stopped, as it stands below. What was made stays.']
            : done === 'byRun'
              ? ['Its draft is prepared by itself from now on.']
              : done === 'byHand'
                ? ['Its draft is not prepared by itself any more.']
                : [],
    );
  }
  const wanted = Object.entries(submission).flatMap(([name, version]) => {
    const match = /^month_([0-9a-f-]{36})_(\d{4}-\d{2}-01)$/u.exec(name);
    return match && /^\d{1,4}$/u.test(version)
      ? [{ repeatId: match[1]!, month: match[2]!, version: Number(version) }]
      : [];
  });
  if (step !== 'make' || !wanted.length || wanted.length > MOST_MONTHS)
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const said: string[] = [];
  const refused: string[] = [];
  for (const one of wanted.sort((a, b) => (a.month < b.month ? -1 : 1))) {
    const repeat = all.repeats.find((r) => r.repeatId === one.repeatId);
    const made = await gateway.make(view, company, one);
    if (made === 'withheld') return denied();
    if (made.status === 'refused' && uncertainFailure(made.error))
      throw made.error;
    const words = madeWords(
      repeat ? repeatName(repeat) : 'A journal',
      one.month,
      made,
    );
    if (made.status === 'refused') refused.push(words);
    else
      said.push(
        `${escapeHtml(words)} ${draftLink(made.draftId, 'Open the draft')}`,
      );
  }
  const after = await gateway.read(view, company);
  return page(said, refused, after === 'withheld' ? all : after);
}
type Submitted = Readonly<Record<string, string | undefined>>;
/** What a change form sends on to its second yes. */
const REPEAT_FIELD =
  /^repeat(?:From|Until|Day|Memo|Opened|ByRun|Amount_\d{1,2})$/u;
/** The lines with what was typed over them, for a form that is shown again. */
const retyped = (journal: RepeatedJournal, typed: Submitted) => ({
  ...journal,
  memo: typed.repeatMemo ?? journal.memo,
  lines: journal.lines.map((line, at) => ({
    ...line,
    amount: typed[`repeatAmount_${String(at)}`] ?? line.amount,
  })),
});
/**
 * "Pay several bills", beside the list of supplier payments: tick open bills,
 * read one payment for each supplier, confirm once. The review is the press
 * itself, undone (payment-run.ts); a bill that was paid or changed meanwhile is
 * left out in words, and the new totals need a new yes.
 */
async function paymentRunPage(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission | null,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const gateway = gateways.paymentRun;
  const companies = legalEntitySelectionForSurface(binding, url);
  const entityId = surfaceSourceEntityId(view, selected);
  const beside =
    gateway &&
    entityId !== null &&
    selected.surfaceRole === 'list' &&
    booksPart(view, 'paymentRun', selected) &&
    companies.length === 1
      ? await gateway.beside(view, entityId)
      : null;
  if (!gateway || !beside || entityId === null)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const company = companies[0]!;
  const context = { view, legalEntitySelection: [company] };
  const shell = (body: string, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
    ),
  });
  const here = booksPath(view, selected, company, { [BOOKS]: PAY });
  const list = `<p><a href="${escapeHtml(surfaceHref(selected, undefined, false, context))}">Back to ${escapeHtml(selected.label)}</a></p>`;
  const recordLink = (type: string, recordId: string, label: string) => {
    const page = surfaces.find(
      (s) =>
        s.surfaceRole === 'record' &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(view, s) === type,
    );
    return page
      ? `<a href="${escapeHtml(surfaceHref(page, recordId, false, context))}">${escapeHtml(label)}</a>`
      : escapeHtml(label);
  };
  const open = await gateway.bills(view, company, entityId);
  if (open === 'withheld')
    return shell(
      `<section class="panel" role="alert"><h1>Pay several bills</h1><p>You may not see every open bill of this company, so this page is not shown to you. Ask an owner of the business.</p></section>${list}`,
      403,
    );
  const mayPay =
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      beside.operationIds,
      company,
    )) === 'eligible';
  const names = new Map<string, string>();
  const nameSuppliers = async (ids: readonly string[]) => {
    for (const recordId of ids)
      if (!names.has(recordId))
        names.set(
          recordId,
          (await recordDisplayName(
            view,
            surfaces,
            gateways,
            beside.supplierEntityId,
            recordId,
            company,
          )) ?? 'Supplier: name not shown',
        );
  };
  const supplier = (id: string) => names.get(id) ?? 'A supplier';

  const pick = async (
    problems: readonly string[] = [],
    ticked: ReadonlySet<string> = new Set(),
    date = open.today,
  ) => {
    await nameSuppliers(open.bills.map((b) => b.supplierId));
    const due = open.bills.filter((b) => (dueBy(b) ?? '') <= open.today);
    const later = open.bills.filter((b) => (dueBy(b) ?? '') > open.today);
    const table = (bills: readonly OpenBill[]) =>
      readyTable(
        [
          ...(mayPay ? ['Pay'] : []),
          'Supplier',
          'Bill',
          'Due',
          'Billed',
          'Still to pay',
        ],
        bills.map(
          (bill) =>
            `<tr>${mayPay ? readyCell('Pay', `<input type="checkbox" name="${BILL}${bill.billId}" value="${String(bill.revision)}" aria-label="${escapeHtml(`Pay ${billName(bill)} of ${supplier(bill.supplierId)}, ${money(bill.currency, bill.balance)}`)}"${ticked.has(bill.billId) ? ' checked' : ''}>`) : ''}${readyCell('Supplier', escapeHtml(supplier(bill.supplierId)))}${readyCell('Bill', recordLink(bill.entityId, bill.billId, billName(bill)))}${readyCell('Due', escapeHtml(bill.due ?? (bill.date ? `${bill.date} (its own date; it names no due date)` : 'No date')))}${readyCell('Billed', escapeHtml(money(bill.currency, bill.total)))}${readyCell('Still to pay', `<strong>${escapeHtml(money(bill.currency, bill.balance))}</strong>`)}</tr>`,
        ),
      );
    const sum = (bills: readonly OpenBill[]) =>
      escapeHtml(
        sumWords(
          bills.map((b) => ({ currency: b.currency, amount: b.balance })),
        ),
      );
    return shell(
      `${buyingHeading('Pay several bills')}${buyingNotes(problems, 'Nothing was paid')}${
        open.bills.length
          ? `${mayPay ? '<form method="post">' : ''}${booksPanel(
              'Due now',
              due.length
                ? `${table(due)}<p>In all: ${sum(due)}.</p>`
                : '<p>No open bill is due today.</p>',
            )}${later.length ? booksPanel('Due later', `${table(later)}<p>In all: ${sum(later)}.</p>`) : ''}${open.total > open.bills.length ? `<p>Only the ${String(open.bills.length)} due first of ${String(open.total)} open bills are shown.</p>` : ''}${
              mayPay
                ? `<p><label>Payment date <input type="date" name="payDate" value="${escapeHtml(date)}" max="${escapeHtml(open.today)}" required></label></p><p>Tick what to pay. Each bill is paid whole. All payments of one press leave the same account: tick bills that are paid from another account in the next press. Next you read one payment for each supplier. Nothing is paid yet.</p><p><button type="submit" name="${BOOKS_STEP}" value="review">Read the payments</button></p></form>`
                : '<p>You may read this page but not make, issue and use a payment.</p>'
            }`
          : booksPanel('Due now', '<p>No supplier bill is open.</p>')
      }${list}`,
      problems.length ? 422 : 200,
    );
  };
  if (!submission) return pick();
  if (!mayPay) return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);

  const step = submission[BOOKS_STEP];
  const { payDate, payKey, payDigest, payAccount } = submission;
  const ticked = tickedBills(submission);
  const cashAccount =
    payAccount !== undefined && UUID_PATTERN.test(payAccount)
      ? payAccount
      : null;
  if (
    (step !== 'review' && step !== 'pay') ||
    (step === 'pay' &&
      (!payKey ||
        !UUID_PATTERN.test(payKey) ||
        !/^[0-9a-f]{64}$/u.test(payDigest ?? '')))
  )
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const again = (problems: readonly string[]) =>
    pick(
      problems,
      new Set(ticked.map((t) => t.billId)),
      isDay(payDate) ? payDate : open.today,
    );
  if (!ticked.length) return again(['Tick the bills to pay first.']);
  if (ticked.length > MOST_BILLS)
    return again([`Tick at most ${String(MOST_BILLS)} bills at a time.`]);
  const wrongDay = payDateProblem(payDate, open.today);
  if (wrongDay !== null || payDate === undefined)
    return again([wrongDay ?? '']);

  /** The rehearsed review of these bills, or why there is none. */
  const review = async (
    bills: readonly { readonly billId: string; readonly revision: number }[],
    left: readonly string[],
    title: string,
  ): Promise<SurfaceRuntimeResponse> => {
    const read = await gateway.review(view, company, entityId, {
      bills,
      date: payDate,
      cashAccount,
    });
    const hidden = (
      kept: readonly { readonly billId: string; readonly revision: number }[],
    ) =>
      `${buyingHidden('payDate', payDate)}${kept.map((b) => buyingHidden(`${BILL}${b.billId}`, String(b.revision))).join('')}`;
    if (read.status === 'account')
      return shell(
        `${buyingHeading('Choose the account')}${buyingNotes(left, title)}<form method="post">${hidden(bills)}<fieldset class="choice-list"><legend>This company has more than one cash account. Which one do these payments leave?</legend>${read.choices.map((c) => `<label><input type="radio" name="payAccount" value="${escapeHtml(c.accountId)}" required> ${escapeHtml(`${c.code} ${c.label}`)}</label>`).join('')}</fieldset><p><button type="submit" name="${BOOKS_STEP}" value="review">Read the payments</button></p></form><p><a href="${escapeHtml(here)}">Choose other bills</a></p>`,
      );
    if (read.status === 'left') {
      const gone = leftWords(read.billIds);
      const kept = bills.filter((b) => !read.billIds.includes(b.billId));
      return kept.length && !left.length
        ? review(kept, gone, 'Left out')
        : again([...left, ...gone]);
    }
    if (read.status === 'tooMany')
      return again([
        `These bills are of ${String(read.payments)} suppliers and currencies. One press pays at most ${String(MOST_PAYMENTS)}: tick fewer.`,
      ]);
    if (read.status === 'withheld')
      return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
    if (read.status === 'refused') return again([await refusedWords(read)]);
    if (read.status !== 'ready')
      return again(['The bills changed while they were read. Try again.']);
    await nameSuppliers(read.payments.map((p) => p.supplierId));
    return shell(
      `${buyingHeading('Read the payments')}${left.length ? `<section class="panel" role="alert" aria-label="${escapeHtml(title)}"><h2>${escapeHtml(title)}</h2>${booksList(left)}</section>` : ''}<section class="panel" data-confirmation-step="preview" aria-label="Totals"><h2>${escapeHtml(`${String(read.payments.length)} ${read.payments.length === 1 ? 'payment' : 'payments'}, ${sumWords(read.payments)}`)}</h2>${readyTable(
        ['Supplier', 'Bills', 'Payment'],
        read.payments.map(
          (p) =>
            `<tr>${readyCell('Supplier', escapeHtml(supplier(p.supplierId)))}${readyCell('Bills', p.bills.map((b) => escapeHtml(`${billName(b)}: ${money(b.currency, b.balance)}`)).join('<br>'))}${readyCell('Payment', `<strong>${escapeHtml(money(p.currency, p.amount))}</strong>`)}</tr>`,
        ),
      )}</section>${read.payments
        .map((p) =>
          booksPanel(
            `In the books: ${supplier(p.supplierId)}`,
            `<p>${escapeHtml(p.summary)}</p>${p.rows.length ? reviewPairs(p.columns, p.rows) : ''}`,
          ),
        )
        .join(
          '',
        )}<form method="post">${hidden(bills)}${cashAccount ? buyingHidden('payAccount', cashAccount) : ''}${buyingHidden('payKey', randomUUID())}${buyingHidden('payDigest', read.digest)}<p>${escapeHtml(`One payment for each supplier, dated ${payDate}, issued into the books and used on its bills. All of them are made, or none. No bank file is made and nothing is sent: move the money at your bank.`)}</p><p><button class="primary-action" type="submit" name="${BOOKS_STEP}" value="pay">${escapeHtml(`Confirm: pay ${sumWords(read.payments)}`)}</button></p></form><p><a href="${escapeHtml(here)}">Choose other bills</a></p>`,
      left.length ? 422 : 200,
    );
  };
  /** Bills that are not as they were read, by what stands there now. */
  const leftWords = (billIds: readonly string[]) =>
    billIds.map((id) => {
      const now = open.bills.find((b) => b.billId === id);
      return now
        ? `${billName(now)} changed since you read it: ${money(now.currency, now.balance)} is still to pay. It is left out; tick it again to pay it.`
        : 'A bill you ticked is not open any more: it was paid or voided meanwhile. It is left out.';
    });
  const refusedWords = async (read: {
    readonly supplierId: string | null;
    readonly error: unknown;
  }) => {
    if (uncertainFailure(read.error)) throw read.error;
    if (!read.supplierId)
      return `No payment was made: ${runRefusal(read.error)}`;
    await nameSuppliers([read.supplierId]);
    return `No payment was made. The one to ${supplier(read.supplierId)} was stopped: ${runRefusal(read.error)}`;
  };
  if (step === 'review') return review(ticked, [], 'Left out');

  const paid = await gateway.pay(
    view,
    company,
    entityId,
    payKey!,
    { bills: ticked, date: payDate, cashAccount },
    payDigest!,
  );
  switch (paid.status) {
    case 'paid':
      await nameSuppliers(paid.payments.map((p) => p.supplierId));
      return shell(
        `${buyingHeading('Paid')}<section class="panel" role="status" aria-label="Paid"><h2>${escapeHtml(`${String(paid.payments.length)} ${paid.payments.length === 1 ? 'payment' : 'payments'}, ${sumWords(paid.payments)}`)}</h2><ul>${paid.payments.map((p) => `<li>${recordLink(entityId, p.paymentId, `${supplier(p.supplierId)}: ${money(p.currency, p.amount)}`)} for ${escapeHtml(p.bills.map(billName).join('; '))}</li>`).join('')}</ul><p>They are in the books and used on their bills. Nothing was sent to a bank.</p></section><p><a href="${escapeHtml(here)}">Pay more bills</a></p>${list}`,
      );
    case 'before':
      return shell(
        `${buyingHeading('Paid before')}<section class="panel" role="status" aria-label="Paid before"><p>This form was sent before and made these payments then. Nothing was paid again.</p><ul>${paid.paymentIds.map((id, at) => `<li>${recordLink(entityId, id, `Payment ${String(at + 1)}`)}</li>`).join('')}</ul></section><p><a href="${escapeHtml(here)}">Pay more bills</a></p>${list}`,
      );
    case 'left': {
      const kept = ticked.filter((b) => !paid.billIds.includes(b.billId));
      const gone = leftWords(paid.billIds);
      return kept.length
        ? review(
            kept,
            [...gone, 'Read the new totals below, then confirm again.'],
            'Nothing was paid yet',
          )
        : again(gone);
    }
    case 'changed':
      return review(
        ticked,
        [
          'What the books would take changed since you read it. Read it again below, then confirm.',
        ],
        'Nothing was paid yet',
      );
    case 'refused':
      return again([await refusedWords(paid)]);
    case 'withheld':
      return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
    default:
      return again(['Choose the account and read the payments again.']);
  }
}

/** "Cash flow statement" of one company, beside its record page. */
async function cashFlowPage(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const gateway = gateways.cashFlow;
  const entityId = surfaceSourceEntityId(view, selected);
  const company = url.searchParams.get('record') ?? '';
  if (
    !gateway ||
    entityId === null ||
    selected.surfaceRole !== 'record' ||
    !booksPart(view, 'cashFlow', selected) ||
    !UUID_PATTERN.test(company)
  )
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const shell = (body: string, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
    ),
  });
  const back = `<p><a href="${escapeHtml(surfaceHref(selected, company, false, { view, legalEntitySelection: [] }))}">Back to the company</a></p>`;
  const [from, through] = ['from', 'through'].map(
    (name) => url.searchParams.get(name) || undefined,
  );
  const wrong =
    [from, through].some((day) => day !== undefined && !isDay(day)) ||
    (from !== undefined && through !== undefined && from > through);
  const flow = wrong
    ? null
    : await gateway.read(view, entityId, company, {
        ...(from !== undefined && { from }),
        ...(through !== undefined && { through }),
      });
  if (!wrong && flow === null)
    return shell(
      `<section class="panel" role="alert"><h1>Cash flow statement</h1><p>There is nothing to show: the books of this company have not started by that day, or you may not read them.</p></section>${back}`,
      (await gateway.mayRead(view, entityId, company)) ? 200 : 403,
    );
  const shown = flow === null || flow === 'narrow' ? null : flow;
  const form = `<form method="get" action="/">${[...url.searchParams]
    .filter(([name]) => name !== 'from' && name !== 'through')
    .map(([name, value]) => buyingHidden(escapeHtml(name), value))
    .join(
      '',
    )}<p><label>From <input type="date" name="from" value="${escapeHtml(shown?.from ?? from ?? '')}"></label> <label>Through <input type="date" name="through" value="${escapeHtml(shown?.through ?? through ?? '')}"></label> <button type="submit">Show</button></p></form>`;
  if (!shown)
    return shell(
      `${buyingHeading('Cash flow statement')}${buyingNotes([wrong ? 'Give the first and the last day, the first one not after the last.' : 'There are too many accounts to show at once. Choose a shorter period.'], 'Not shown')}${form}${back}`,
      422,
    );
  const table = (
    heads: readonly string[],
    rows: readonly (readonly string[])[],
  ) =>
    readyTable(
      heads,
      rows.map(
        (row, at) =>
          `<tr>${row
            .map((value, i) =>
              readyCell(
                heads[i]!,
                at === rows.length - 1
                  ? `<strong>${escapeHtml(value)}</strong>`
                  : escapeHtml(value),
              ),
            )
            .join('')}</tr>`,
      ),
    );
  const tables = cashFlowTables(shown);
  const mixed = mixedWords(shown);
  return shell(
    `${buyingHeading('Cash flow statement')}${form}<p>${escapeHtml(`${shown.from} to ${shown.through}. Books start ${shown.booksStart}, closed through ${shown.closedThrough ?? 'no day yet'}.`)}</p>${
      tables.length
        ? tables
            .map(
              (one) =>
                `${booksPanel(`Money in and out, ${one.currency}`, `${table(['Kind', 'In', 'Out', 'Together'], one.kinds)}<p${one.balanced ? '' : ' role="alert"'}>${escapeHtml(one.check)}</p>`)}${booksPanel(`The accounts, ${one.currency}`, table(['Account', 'At the start', 'Movement', 'At the end'], one.accounts))}`,
            )
            .join('')
        : '<p>No money moved up to this day.</p>'
    }${mixed.length ? booksPanel('Not sorted', `<p>These entries hold money for more than one kind, so nobody can say which part was for what. They are counted under their own name.</p>${booksList(mixed)}`) : ''}<p>From the entries of the company’s own cash, bank and undeposited accounts, by the day of each entry. Money received counts on the day it is received; banking it, or moving it between own accounts, counts nowhere. A voided payment is taken off on the day it was voided, on the side where it stood.</p>${back}`,
  );
}

const fileImportHref = (surface: CompiledSurfaceDefinition, company: string) =>
  '/?' +
  new URLSearchParams({
    importFile: surface.surfaceId,
    importCompany: company,
  }).toString();

/** The record type of a list and the fields its ordinary form shows. */
function fileImportTarget(
  view: RuntimeViewContract.RequestRuntimeView,
  { selected, surfaces }: SelectedSurface,
  listQueryId: string,
  company: string,
): FileImportTarget | null {
  const entityId = surfaceSourceEntityId(view, selected);
  const form = findRelatedSurface(view, selected, surfaces, 'form');
  if (
    !entityId ||
    !form?.fields ||
    form.documentEditor ||
    selected.surfaceRole !== 'list' ||
    selected.report ||
    selected.openItemAccount
  )
    return null;
  // A field that holds another record's ID (its form fills it by choosing a
  // record, or the platform names it `..._id`) never takes words from a file.
  // An owner's own field may be called "Site ID" and is ordinary text.
  const picked = new Set(
    (form.form?.references ?? []).map((reference) => String(reference.field)),
  );
  const shown = new Set(
    formFieldIds(form).filter(
      (id) =>
        !picked.has(id) && !(id.endsWith('_id') && !id.includes('custom_')),
    ),
  );
  const authority = readCompiledSurfaceDataBinding(
    view,
    selected,
  ).relationInputs;
  return {
    company,
    entityId,
    entityLabel: entityLabel(selected),
    listQueryId,
    fields: [
      ...form.fields
        .filter((field) => shown.has(field.fieldId))
        .map((field) => ({
          fieldId: field.fieldId,
          label: fieldLabel(field.fieldId, entityId, form),
          kind: field.kind,
          required: false,
          ...(field.kind === 'enumFieldType' ? { options: field.options } : {}),
          ...fileImportCurrency(field, form.fields ?? []),
        })),
      // A link is filled by the name of the record it is to.
      ...(authority.status === 'known' ? authority.relationInputs : []).map(
        (relation) => ({
          fieldId: relation.relationId,
          label: fieldLabel(relation.relationId, entityId, form),
          kind: 'link',
          required: relation.required,
        }),
      ),
    ],
  };
}

/**
 * The currency of a field that holds money, or that each record names its own
 * (null). A built-in price is a plain number whose currency stands in its name
 * ("Price (CAD)"), and a customer's credit limit is in the customer's currency:
 * they are money all the same, so the person says the currency there too.
 */
function fileImportCurrency(
  field: NonNullable<CompiledSurfaceDefinition['fields']>[number],
  all: NonNullable<CompiledSurfaceDefinition['fields']>,
): { currency?: string | null; currencyFieldId?: string } {
  const currency = field.logical?.currency;
  if (field.kind === 'moneyFieldType' || field.logical?.logicalType === 'money')
    return {
      currency: currency?.kind === 'fixed' ? currency.currencyCode : null,
      ...(currency?.kind === 'stored' && !currency.via
        ? { currencyFieldId: currency.fieldId }
        : {}),
    };
  if (field.kind !== 'exactDecimalFieldType') return {};
  const named = /:field\.item_(?:price|standard_cost)_(cad|usd|eur)$/u.exec(
    field.fieldId,
  )?.[1];
  if (named) return { currency: named.toUpperCase() };
  const own = field.fieldId.endsWith(':field.party_credit_limit')
    ? all.find((one) => one.fieldId.endsWith(':field.party_default_currency'))
    : undefined;
  return own ? { currency: null, currencyFieldId: own.fieldId } : {};
}

/**
 * AI-IMPORT-S1, IMPORT-FILE-1: one request of the import page. The address names the list and
 * the company; the form carries the file and the person's choices. Reading,
 * matching and checking save nothing. A proposed field goes through the
 * Builder's own draft and review; only Confirm adds records.
 */
export async function renderFileImport(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateway: RecordFileImportGateway,
  queryGateway: SemanticQueryGateway,
  form: Readonly<Record<string, string>> | null,
): Promise<SurfaceRuntimeResponse> {
  assertRequestRuntimeView(view);
  const missing = () =>
    renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const surfaceId = url.searchParams.get('importFile');
  const company = url.searchParams.get('importCompany');
  if (!surfaceId || !company || [...url.searchParams.keys()].length !== 2)
    return missing();
  const selection = selectSurface(
    view,
    '/?' + new URLSearchParams({ surface: surfaceId }).toString(),
  );
  if ('statusCode' in selection) return missing();
  const { selected, surfaces, navigation } = selection;
  const binding = readCompiledSurfaceDataBinding(view, selected);
  const target = fileImportTarget(
    view,
    selection,
    binding.query.queryId,
    company,
  );
  if (!target) return missing();
  const scope = binding.query.legalEntityScope;
  const base = {
    target,
    startHref: fileImportHref(selected, company),
    backHref: surfaceHref(selected, undefined, false, {
      view,
      legalEntitySelection: scope ? [company] : [],
    }),
  };
  const shown = async (page: Partial<FileImportPage>, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      renderFileImportPage({ ...base, ...page }),
      // The sidebar's company, as on the list this page belongs to.
      await loadWorkspaceContextBar(
        view,
        selection,
        binding,
        queryGateway,
        [company],
        new URL(base.backHref, url),
      ),
    ),
  });
  const { artifact = '', importAction } = form ?? {};
  try {
    const bytes = Buffer.from(artifact, 'base64');
    const choices: (string | null)[] = [];
    for (let i = 1; form && form['column-' + String(i)] !== undefined; i++) {
      const id = form['column-' + String(i)]!;
      choices.push(id === 'ignore' || id === '' ? null : id);
    }
    const repeats = (['each', 'one'] as const).find(
      (answer) => answer === form?.repeats,
    );
    const currencies = choices.map(
      (_, i) => form?.['currency-' + String(i + 1)] || null,
    );
    const kinds = Object.keys(form ?? {})
      .filter((key) => key.startsWith('kind:') && form?.[key] === 'yes')
      .map((key) => key.slice('kind:'.length));
    const name = (form?.fileName ?? '').trim().slice(0, 200) || 'file.csv';
    const file = {
      bytes,
      name,
      ...(choices.length ? { choices, currencies } : {}),
      ...(kinds.length ? { kinds } : {}),
      ...(repeats ? { repeats } : {}),
    };
    const carried = { artifact, name, choices, currencies, kinds };
    const probe = { label: 'Example', type: 'text' as const };
    const matching = async () => ({
      state: await gateway.match(view, target, file),
      ...carried,
      // Shown only to who may propose changes; every step asks again.
      mayPropose: (await gateway.field?.(view, target.entityId, probe)) != null,
    });
    if (!form) {
      // Opening the page asks for the same live rights as reading a file.
      const opened = await gateway.open(view, target);
      return shown({ ...opened, earlier: await gateway.imports(view, target) });
    }
    if (bytes.toString('base64') !== artifact) return missing();
    switch (importAction) {
      case 'takeBack': {
        const taken = await gateway.takeBack(view, target, form.importId ?? '');
        return shown({
          ...(await gateway.open(view, target)),
          taken,
          earlier: await gateway.imports(view, target),
        });
      }
      case 'upload':
      case 'match':
        return shown(await matching());
      case 'check':
      case 'confirm': {
        const state =
          importAction === 'check'
            ? await gateway.check(view, target, file)
            : await gateway.confirm(
                view,
                target,
                file,
                form.confirmToken ?? '',
              );
        return state.stage === 'match'
          ? shown({ ...(await matching()), state }, 422)
          : shown(
              {
                state,
                ...carried,
                ...(state.stage === 'done' && {
                  earlier: await gateway.imports(view, target),
                }),
              },
              (state.stage === 'check' && state.changed) ||
                (state.stage === 'done' && state.before)
                ? 409
                : 200,
            );
      }
      case 'fieldPreview':
      case 'fieldSave':
      case 'fieldSubmit': {
        const label = form.fieldLabel ?? '';
        const type = IMPORT_NEW_FIELD_TYPES.find((t) => t === form.fieldType);
        if (!type || !gateway.field || label.length > 80) return missing();
        // The file must still be this person's to import here.
        const opened = await gateway.open(view, target);
        const result = await gateway.field(view, target.entityId, {
          label,
          type,
        });
        if (!result) return missing();
        const at = (
          step: NonNullable<FileImportPage['field']>['step'],
          status = 200,
        ) =>
          shown(
            { ...opened, ...carried, field: { label, type, step } },
            status,
          );
        if (result.status === 'invalid') return at({ at: 'invalid' }, 422);
        if (importAction === 'fieldPreview')
          return at({ at: 'preview', token: result.token });
        const outcome =
          importAction === 'fieldSave'
            ? await result.save(form.fieldToken ?? '')
            : await result.submit(form.fieldToken ?? '');
        if (outcome === 'stale')
          return renderApplicationDiagnostic(409, {
            code: 'FIELD_PREVIEW_STALE',
          });
        if (outcome === 'submitted') return at({ at: 'sent' });
        if (typeof outcome === 'string')
          return renderApplicationDiagnostic(403, {
            code: 'OPERATION_PERMISSION_DENIED',
          });
        if (outcome.status === 'notSent')
          return at({ at: 'notSent', message: outcome.message }, 409);
        return at({
          at: 'saved',
          reused: outcome.status === 'reused',
          ...('reviewToken' in outcome
            ? { reviewToken: outcome.reviewToken }
            : { withheld: outcome.withheld }),
        });
      }
      default:
        return missing();
    }
  } catch (error) {
    if (error instanceof FileImportUnavailable) return missing();
    throw error;
  }
}

/** One address for each part; another word is no page. */
const booksPage: typeof repeatingJournalsPage = async (...at) => {
  const part = at[4].searchParams.get(BOOKS);
  return part === REPEAT
    ? repeatingJournalsPage(...at)
    : part === PAY
      ? paymentRunPage(...at)
      : part === CASH && at[6] === null
        ? cashFlowPage(at[0], at[1], at[2], at[4], at[5])
        : renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
};

/** The links a List or a record page gets for the parts beside it. */
async function booksLinks(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  /** The one company chosen; null with none or several. */
  company: string | null,
  record: SemanticRecordDto | undefined,
): Promise<readonly BooksLink[]> {
  const { selected, surfaces } = selection;
  const links: BooksLink[] = [];
  const entityId = surfaceSourceEntityId(view, selected);
  // The company's own page: its record is the company.
  if (
    gateways.cashFlow &&
    entityId !== null &&
    selected.surfaceRole === 'record' &&
    record &&
    !record.archived &&
    booksPart(view, 'cashFlow', selected) &&
    (await gateways.cashFlow.mayRead(view, entityId, record.recordId))
  )
    links.push({
      href: `${surfaceHref(selected, record.recordId, false, { view, legalEntitySelection: company === null ? [] : [company] })}&${BOOKS}=${CASH}`,
      label: 'Cash flow statement',
    });
  if (company === null) return links;
  if (
    gateways.repeatingJournals &&
    booksPart(view, 'repeatingJournal', selected)
  ) {
    const list = surfaces.find(
      (s) =>
        s.surfaceRole === 'list' &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(view, s) === entityId,
    );
    const all = await gateways.repeatingJournals
      .read(view, company)
      .catch(() => 'withheld' as const);
    if (list && all !== 'withheld') {
      const due = dueMonths(all).length;
      if (selected.surfaceRole === 'list')
        links.push({
          href: booksPath(view, list, company, { [BOOKS]: REPEAT }),
          label: `Journals that repeat${due ? ` (${String(due)} ready now)` : ''}`,
        });
      else if (record && !record.archived) {
        const note = repeatPreparedWords(all, record.recordId);
        links.push({
          ...(note !== null && { note }),
          href: booksPath(view, list, company, {
            [BOOKS]: REPEAT,
            journal: record.recordId,
          }),
          label: 'Repeat this journal',
        });
      }
    }
  }
  if (
    gateways.paymentRun &&
    entityId !== null &&
    selected.surfaceRole === 'list' &&
    booksPart(view, 'paymentRun', selected) &&
    (await gateways.paymentRun.beside(view, entityId))
  )
    links.push({
      href: booksPath(view, selected, company, { [BOOKS]: PAY }),
      label: 'Pay several bills',
    });
  return links;
}

const checkPath = (
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  legalEntitySelection: readonly string[],
  page = 1,
) =>
  `${surfaceHref(surface, undefined, false, { view, legalEntitySelection })}&${READY_TO_CHECK}=1${page > 1 ? `&page=${String(page)}` : ''}`;

/** What one invoice of a review or a press is called, and what became of it. */
interface CheckedInvoice {
  readonly customer: string;
  readonly said: string;
}

/** REPEAT-BILL-1: who may read the prepared drafts here, and who may issue. */
async function checkRoute(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  { selected, surfaces }: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
) {
  const entityId = binding.query.sourceEntityId;
  const companies = legalEntitySelectionForSurface(binding, url);
  const generates = gateways.preparedBills?.generatesFor(view, entityId) ?? [];
  const issue = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (op) =>
      op.lifecycle === 'active' &&
      'openItem' in op &&
      isOpenItemIssue(op.openItem) &&
      op.openItem.item.entityId === entityId,
  );
  const item =
    issue && 'openItem' in issue && isOpenItemIssue(issue.openItem)
      ? issue.openItem.item
      : undefined;
  const read = pinnedRecordReadQuery(view, entityId);
  if (
    !gateways.preparedBills ||
    !generates.length ||
    !issue ||
    !item ||
    !read?.legalEntityScope ||
    selected.surfaceRole !== 'list' ||
    companies.length !== 1
  )
    return null;
  const company = companies[0]!;
  return {
    gateway: gateways.preparedBills,
    generates,
    company,
    issue,
    /** An issue that also uses up a credit asks which one: on its own page. */
    alone:
      targetIssueSourceAuthority(view, surfaces, issue.operationId) !== null,
    mayIssue:
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [issue.operationId],
        company,
      )) === 'eligible',
    dateField: item.posting?.documentDateFieldId,
    /** The change of the invoice's own fields, for its date. */
    update: parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'updateRecordEffect' &&
        op.effect.entity.targetId === entityId,
    ),
    /** The Generate charges this person may press here. */
    mayPrepare: await Promise.all(
      generates.map(
        async (generate) =>
          (await gateways.operationGateway.previewTaskEligibility(
            view,
            [generate],
            company,
          )) === 'eligible',
      ),
    ).then((may) => generates.filter((_, k) => may[k])),
    /** The invoice as this person may read it: its customer by name, its date. */
    invoiceOf: async (documentId: string) => {
      const { records } = await gateways.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: read.queryId,
        arguments: {
          recordId: documentId,
          [read.legalEntityScope!.operand.parameterId]: company,
          relationTargets: [item.counterpartyRelationId],
        },
      });
      const record = records.find((r) => r.recordId === documentId);
      const party =
        record?.relationLabels?.[item.counterpartyRelationId]?.recordId;
      const type =
        party &&
        (await gateways.preparedBills!.customerType(
          view,
          item.counterpartyRelationId,
        ));
      const day =
        item.posting && record?.values[item.posting.documentDateFieldId];
      return {
        customer:
          (party &&
            type &&
            (await recordDisplayName(
              view,
              surfaces,
              gateways,
              type,
              party,
              company,
            ))) ||
          `Customer: ${NAME_NOT_SHOWN}`,
        day: typeof day === 'string' ? day.slice(0, 10) : null,
        revision: record?.revision,
      };
    },
  };
}

/** BATCH-268: a link to each drafted credit the words beside it name, for who
 * may read it; nobody else learns that there is one to open. */
async function creditDraftLinks(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: SurfaceRuntimeGateways,
  drafts:
    | readonly { readonly entityId: string; readonly recordId: string }[]
    | undefined,
  company: string,
): Promise<string> {
  const links: string[] = [];
  for (const { entityId, recordId } of drafts ?? []) {
    const surface = surfaces.find(
      (s) =>
        s.surfaceRole === 'record' &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(view, s) === entityId,
    );
    if (
      surface &&
      (await readShownRecord(
        view,
        surfaces,
        gateways,
        entityId,
        recordId,
        company,
      ))
    )
      links.push(
        ` <a href="${escapeHtml(surfaceHref(surface, recordId, false, { view, legalEntitySelection: [company] }))}">Open the drafted credit</a>`,
      );
  }
  return links.join('');
}

async function readyToCheck(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  outcomes: readonly CheckedInvoice[] = [],
  /** What was done, in one line, and where "Prepare what is due" goes on. */
  done: { readonly words?: string; readonly goOn?: string } = {},
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const route = await checkRoute(view, gateways, selection, binding, url);
  if (!route)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const shell = (body: string, statusCode = 200) => ({
    statusCode,
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
    ),
  });
  const context = { view, legalEntitySelection: [route.company] };
  const list = surfaceHref(selected, undefined, false, context);
  const asked = Number(url.searchParams.get('page') ?? '1');
  const page = Number.isSafeInteger(asked) && asked > 0 ? asked : 1;
  const reads = [];
  for (const generate of route.generates)
    reads.push(await route.gateway.read(view, generate, route.company, page));
  const shown = reads.flatMap((read) => read ?? []);
  if (!shown.length)
    return shell(
      `<section class="panel" role="alert"><h1>Ready to check</h1><p>This list shows prices and invoices, and you may not see both. Ask an owner of the business.</p><p><a href="${escapeHtml(list)}">Back to ${escapeHtml(selected.label)}</a></p></section>`,
      403,
    );
  const pageOf = (entityId: string, recordId: string) => {
    const surface = surfaces.find(
      (s) =>
        s.surfaceRole === 'record' &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(view, s) === entityId,
    );
    return surface ? surfaceHref(surface, recordId, false, context) : null;
  };
  const linked = (href: string | null, words: string) =>
    href === null
      ? escapeHtml(words)
      : `<a href="${escapeHtml(href)}">${escapeHtml(words)}</a>`;
  const nameOf = async (entityId: string, recordId: string) =>
    (await recordDisplayName(
      view,
      surfaces,
      gateways,
      entityId,
      recordId,
      route.company,
    )) ?? 'A record without a name';
  const rows: string[] = [];
  const drafts = shown.flatMap((read) =>
    read.drafts.map((draft) => ({ draft, today: read.today })),
  );
  let ticks = 0;
  for (const { draft, today } of drafts) {
    const { documentId, charges } = draft;
    const records = new Map(charges.map((c) => [c.recordId, c.entityId]));
    const names = [];
    for (const [recordId, entityId] of records)
      names.push(
        linked(pageOf(entityId, recordId), await nameOf(entityId, recordId)),
      );
    const { customer, day } = await route.invoiceOf(documentId);
    const later = notYet(draft, today);
    const tick = route.mayIssue && !route.alone && !later && !draft.stale;
    if (tick) ticks += 1;
    rows.push(
      `<tr>${route.mayIssue && !route.alone ? readyCell('Issue', tick ? `<label><input type="checkbox" name="${TICK}${documentId}" value="1" aria-label="Issue the invoice of ${escapeHtml(customer)}, ${escapeHtml(totalWords(charges))}">Issue</label>` : '') : ''}` +
        readyCell(
          'Customer',
          linked(pageOf(binding.query.sourceEntityId, documentId), customer),
        ) +
        readyCell('For', names.join(', ')) +
        readyCell(
          'Period',
          escapeHtml(
            [...new Set(charges.map((c) => periodWords(c, draft.zone)))].join(
              '; ',
            ),
          ),
        ) +
        readyCell('Amount before tax', escapeHtml(totalWords(charges))) +
        readyCell(
          'Why now',
          escapeHtml(
            [
              whyNow(draft),
              ...changedWords(draft),
              ...(later ? [later] : []),
            ].join(' '),
          ),
        ) +
        readyCell('Dated', escapeHtml(day ?? 'No date yet')) +
        readyCell('Prepared', escapeHtml(madeByWords(draft))) +
        '</tr>',
    );
  }
  const left: string[] = [];
  const byHand: string[] = [];
  for (const [k, read] of reads.entries()) {
    const entityId = read?.left.length
      ? billedTypeOf(view, route.generates[k]!)
      : undefined;
    for (const one of (entityId && read?.left) || []) {
      const { recordId, reason, day } = one;
      (one.byHand ? byHand : left).push(
        `<tr>${readyCell('Record', linked(pageOf(entityId!, recordId), await nameOf(entityId!, recordId)))}${readyCell(one.byHand ? 'What to do' : 'Why', escapeHtml(reason) + (await creditDraftLinks(view, surfaces, gateways, one.creditDrafts, route.company)))}${readyCell(one.byHand ? 'Found on' : 'Tried on', escapeHtml(day))}</tr>`,
      );
    }
  }
  const total = shown.reduce((sum, read) => sum + read.total, 0);
  const section = (title: string, html: string) =>
    `<section class="panel" aria-label="${title}"><h2>${title}</h2>${html}</section>`;
  const heads = [
    'Customer',
    'For',
    'Period',
    'Amount before tax',
    'Why now',
    'Dated',
    'Prepared',
  ];
  const all = drafts.flatMap(({ draft }) => draft.charges);
  const runs = shown.flatMap((read) => read.runs);
  const running = runs.filter((run) => run.stopped === null);
  const about = running.length ? running : runs.slice(0, 1);
  return shell(
    `<header class="surface-heading"><div><h1>Ready to check: ${escapeHtml(selected.label)}</h1></div></header>` +
      checkedHtml('What was done', outcomes, done.words) +
      (rows.length
        ? section(
            'Draft invoices to check',
            `${route.alone ? '<p>Issuing one of these also uses a credit, so open each one to issue it.</p>' : ''}<form method="post">${readyTable([...(route.mayIssue && !route.alone ? ['Issue'] : []), ...heads], rows)}<p>All rows here: ${escapeHtml(totalWords(all))}, before tax. Nothing is issued or sent until you have read the figures on the next page and confirmed them.</p>${ticks ? `<p>At most ${String(MOST_TOGETHER)} at a time.</p><button type="submit" name="checkPress" value="review">Check the ticked invoices</button>${route.update && route.dateField ? '<p><label>Another invoice date for the ticked ones<input type="date" name="checkDate"></label> <button type="submit" class="secondary-action" name="checkPress" value="date">Give them this date</button></p>' : ''}` : ''}</form>`,
          )
        : section(
            'Draft invoices to check',
            '<p>No prepared draft is waiting.</p>',
          )) +
      (route.mayPrepare.length
        ? section(
            'Prepare now',
            `<form method="post"><input type="hidden" name="checkKey" value="${randomUUID()}">${done.goOn ? `<input type="hidden" name="checkAfter" value="${escapeHtml(done.goOn)}">` : ''}<p>Makes the draft invoice of every period that is due and not billed yet, one for each period. Nothing is issued or sent.</p><button type="submit" name="checkPress" value="prepare">${done.goOn ? 'Go on with the next records' : 'Prepare what is due'}</button></form>`,
          )
        : '') +
      `<p>${[
        ...(page > 1
          ? [
              `<a class="secondary-action" href="${escapeHtml(checkPath(view, selected, [route.company], page - 1))}">The drafts before these</a>`,
            ]
          : []),
        ...(shown.some((read) => read.total > page * PREPARED_ON_A_PAGE)
          ? [
              `<a class="secondary-action" href="${escapeHtml(checkPath(view, selected, [route.company], page + 1))}">The next drafts, of ${String(total)}</a>`,
            ]
          : []),
      ].join(' ')}</p>` +
      (byHand.length
        ? section(
            'To do by hand',
            `<p>No charge does these: a person does. A record leaves this list once it is done.</p>${readyTable(['Record', 'What to do', 'Found on'], byHand)}`,
          )
        : '') +
      (left.length
        ? section(
            'Could not be prepared',
            `<p>Nothing was drafted for these. The daily run tries them again.</p>${readyTable(['Record', 'Why', 'Tried on'], left)}`,
          )
        : '') +
      section(
        'The daily run',
        about.length
          ? about
              .map(
                (run) =>
                  `<p>It prepares these drafts in the name of ${escapeHtml(run.holder ?? 'a person without a staff name')}, with that person’s rights in this company, once a day. What is due after its hour is prepared the next day.</p>${run.stopped ? `<p role="alert"><strong>It does not run now.</strong> ${escapeHtml(run.stopped)}</p>` : ''}${run.days.length ? `<ul>${run.days.map(({ day, words }) => `<li>${escapeHtml(day)}: ${escapeHtml(words)}</li>`).join('')}</ul>` : ''}`,
              )
              .join('')
          : '<p>No owner has switched it on yet, so nothing is prepared by itself. Press “Prepare what is due”.</p>',
      ) +
      `<p><a href="${escapeHtml(list)}">Back to ${escapeHtml(selected.label)}</a></p>`,
  );
}
const PREPARED_ON_A_PAGE = 25;
const checkedHtml = (
  title: string,
  outcomes: readonly CheckedInvoice[],
  first?: string,
) =>
  outcomes.length || first
    ? `<section class="panel" role="status" aria-label="${title}"><h2>${title}</h2>${first ? `<p>${escapeHtml(first)}</p>` : ''}<ul>${outcomes.map(({ customer, said }) => `<li><strong>${escapeHtml(customer)}</strong>: ${escapeHtml(said)}</li>`).join('')}</ul></section>`
    : '';
/** The record type one Generate charges bills. */
function billedTypeOf(
  view: RuntimeViewContract.RequestRuntimeView,
  generate: string,
): string | undefined {
  const readBack = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === generate)?.readBackQueryId;
  return readBack === undefined
    ? undefined
    : registeredSemanticQueryFromPinnedView(view, readBack)?.sourceEntityId;
}

/** Why one invoice of several was not issued, in words. */
function issueRefusalWords(error: unknown): string {
  if (error instanceof CashAccountChoiceNeeded)
    return 'More than one account could take it. Open it and issue it there.';
  const message = error instanceof Error ? error.message : '';
  if (
    [
      'openItem.totalChanged',
      'openItem.linesChanged',
      'openItemPost.previewChanged',
      'ledger.previewChanged',
      'openItem.recordChanged',
    ].includes(message)
  )
    return 'It changed since you looked at it. Tick it again to see it as it is now.';
  if (message === 'openItemPost.unearnedSuppliedLine')
    return 'Its period has not been earned by the date of the invoice.';
  if (reviewExpired(error))
    return 'The review is too old or was used already. Tick it again.';
  return (
    issueAccountGuidance(error) ??
    refusalSentence(error) ??
    'It could not be issued. Open it to see why.'
  );
}

/**
 * Review, then issue. The first press reads every ticked draft through its own
 * Issue review and shows them together; the second sends each its own confirmed
 * review, one after the other. One that is refused stays a draft and is named;
 * the others are issued.
 */
async function submitReadyToCheck(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const route = await checkRoute(view, gateways, selection, binding, url);
  const { checkPress, checkKey, checkAfter, checkDate } = submission;
  const confirm = checkPress === 'issue';
  const prefix = confirm ? YES : TICK;
  const named = Object.entries(submission).filter(([key]) =>
    key.startsWith(prefix),
  );
  const own: readonly string[] =
    checkPress === 'prepare'
      ? ['checkKey', 'checkAfter']
      : confirm
        ? ['checkKey']
        : ['checkDate'];
  if (
    !route ||
    !['prepare', 'date', 'review', 'issue'].includes(checkPress ?? '') ||
    ((confirm || checkPress === 'prepare') &&
      (!checkKey || !UUID_PATTERN.test(checkKey))) ||
    (checkAfter !== undefined &&
      (!/^\d{1,2}:/u.test(checkAfter) ||
        !UUID_PATTERN.test(checkAfter.replace(/^\d+:/u, '')))) ||
    named.some(([key]) => !UUID_PATTERN.test(key.slice(prefix.length))) ||
    Object.keys(submission).some(
      (key) =>
        key !== 'checkPress' && !own.includes(key) && !key.startsWith(prefix),
    ) ||
    (checkPress === 'prepare' && named.length)
  )
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const { issue, company } = route;
  const again = (
    outcomes: readonly CheckedInvoice[],
    done?: Parameters<typeof readyToCheck>[7],
  ) =>
    readyToCheck(
      view,
      gateways,
      selection,
      binding,
      url,
      workspaceContext,
      outcomes,
      done,
    );
  if (checkPress === 'prepare') {
    if (!route.mayPrepare.length)
      return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
    return prepareWhatIsDue(
      view,
      gateways,
      selection.surfaces,
      route,
      checkKey!,
      checkAfter ?? null,
      again,
    );
  }
  if (!route.mayIssue || route.alone)
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  if (!named.length)
    return again([
      { customer: 'No invoice', said: 'Tick the invoices to issue first.' },
    ]);
  if (named.length > MOST_TOGETHER)
    return again([
      {
        customer: 'Too many',
        said: `Tick at most ${String(MOST_TOGETHER)} at a time.`,
      },
    ]);
  const customerOf = (documentId: string) =>
    route.invoiceOf(documentId).then(
      ({ customer }) => customer,
      () => 'An invoice',
    );
  // Of one record the oldest period goes first.
  const asked = Number(url.searchParams.get('page') ?? '1');
  const drafts = new Map<
    string,
    { readonly records: readonly string[]; readonly from: string }
  >();
  for (const generate of route.generates)
    for (const { documentId, charges } of (
      await route.gateway.read(
        view,
        generate,
        company,
        Number.isSafeInteger(asked) && asked > 0 ? asked : 1,
      )
    )?.drafts ?? [])
      drafts.set(documentId, {
        records: [...new Set(charges.map((c) => c.recordId))],
        from: charges.map((c) => c.from).sort()[0]!,
      });
  const orderOf = ([key]: readonly [string, string]) =>
    drafts.get(key.slice(prefix.length))?.from ?? '';
  const picked = [...named].sort((x, y) => {
    const [a, b] = [orderOf(x), orderOf(y)];
    return a < b ? -1 : a > b ? 1 : 0;
  });
  if (checkPress === 'date') {
    const { update, dateField } = route;
    if (!update || !dateField)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    if (!checkDate || !/^\d{4}-\d{2}-\d{2}$/u.test(checkDate))
      return again([
        { customer: 'No date', said: 'Give the date of the invoices first.' },
      ]);
    const outcomes: CheckedInvoice[] = [];
    for (const [key] of picked) {
      const recordId = key.slice(prefix.length);
      const customer = await customerOf(recordId);
      try {
        const { revision } = await route.invoiceOf(recordId);
        const input = {
          recordId,
          expectedRevision: revision!,
          patch: { [dateField]: checkDate },
        };
        const { outcome } = await gateways.operationGateway.invoke(
          view,
          semanticOperationRequestFor(
            update,
            input,
            update.confirmation === 'humanRequired'
              ? gateways.operationMediation.issueOrdinaryGrant(
                  view,
                  update.operationId,
                  input,
                )
              : null,
            randomUUID(),
          ),
          gateways.operationMediation.issueInvocation(view, 'UI'),
        );
        outcomes.push({
          customer,
          said:
            outcome === 'succeeded'
              ? `dated ${checkDate}.`
              : 'not dated. You may not change it.',
        });
      } catch {
        outcomes.push({
          customer,
          said: 'not dated. Open the invoice and set its date there.',
        });
      }
    }
    return again(outcomes);
  }
  if (confirm) {
    const outcomes: CheckedInvoice[] = [];
    const issued: { currency: string; cents: string }[] = [];
    const reviewed: { currency: string; cents: string }[] = [];
    const stopped = new Set<string>();
    for (const [key, posted] of picked) {
      const recordId = key.slice(prefix.length);
      const customer = await customerOf(recordId);
      // The amount beside the yes is only for the words of the result.
      const [grant = '', currency = '', cents = ''] = posted.split(' ');
      const amount = { currency, cents: /^\d+$/u.test(cents) ? cents : '0' };
      reviewed.push(amount);
      const records = drafts.get(recordId)?.records ?? [];
      const refusedFor = (why: string) => {
        records.forEach((record) => stopped.add(record));
        outcomes.push({ customer, said: `not issued. ${why}` });
      };
      if (records.some((record) => stopped.has(record))) {
        refusedFor(WAITS);
        continue;
      }
      try {
        await gateways.operationMediation.resolveConfirmationGrant(view, grant);
        const input = gateways.operationMediation.reviewedInput(
          view,
          issue.operationId,
          recordId,
          grant,
        );
        const { outcome } = await gateways.operationGateway.invoke(
          view,
          semanticOperationRequestFor(
            issue,
            input,
            grant,
            pressKey(checkKey!, recordId),
          ),
          gateways.operationMediation.issueInvocation(view, 'UI'),
        );
        if (outcome !== 'succeeded') {
          refusedFor('You may not issue it.');
          continue;
        }
        const number = await issuedNumber(
          view,
          gateways,
          binding.query.sourceEntityId,
          recordId,
          company,
        );
        issued.push(amount);
        outcomes.push({
          customer,
          said: `issued${number ? ` as ${number}` : ''}. It was not sent.`,
        });
      } catch (error) {
        refusedFor(issueRefusalWords(error));
      }
    }
    return again(outcomes, {
      words: `Issued: ${issued.length ? `${String(issued.length)}, ${totalWords(issued)}` : 'none'}. You had checked ${String(reviewed.length)}, ${totalWords(reviewed)}.`,
    });
  }
  const reviews: string[] = [];
  const grants: string[] = [];
  const amounts: { currency: string; cents: string }[] = [];
  const refused: CheckedInvoice[] = [];
  const waits = new Set<string>();
  for (const [key] of picked) {
    const recordId = key.slice(prefix.length);
    const { customer, day } = await route
      .invoiceOf(recordId)
      .catch(() => ({ customer: 'An invoice', day: null }));
    const records = drafts.get(recordId)?.records ?? [];
    if (records.some((record) => waits.has(record))) {
      records.forEach((record) => waits.add(record));
      refused.push({ customer, said: `cannot be issued now. ${WAITS}` });
      continue;
    }
    try {
      const { review, grant } =
        await gateways.operationGateway.prepareIssueConfirmation(
          view,
          issue.operationId,
          recordId,
          company,
        );
      const exact = /^(\d+)(?:\.(\d{1,2})0*)?$/u.exec(
        review.money?.total ?? '',
      );
      if (!review.money || !exact) throw new Error('openItem.recordMissing');
      const { currency } = review.money;
      amounts.push({
        currency,
        cents: `${exact[1]!}${(exact[2] ?? '').padEnd(2, '0')}`,
      });
      grants.push(
        `<input type="hidden" name="${YES}${recordId}" value="${escapeHtml(`${grant} ${currency} ${amounts.at(-1)!.cents}`)}">`,
      );
      reviews.push(
        `<section aria-label="${escapeHtml(customer)}"><h2>${escapeHtml(customer)}: ${escapeHtml(moneyWords(currency, BigInt(amounts.at(-1)!.cents)))}</h2><p>${escapeHtml(`Dated ${day ?? 'nothing yet'}. ${review.summary}`)}</p>${review.rows.length ? reviewPairs(review.columns, review.rows) : ''}</section>`,
      );
    } catch (error) {
      records.forEach((record) => waits.add(record));
      refused.push({
        customer,
        said: `cannot be issued now. ${issueRefusalWords(error)}`,
      });
    }
  }
  if (!grants.length) return again(refused);
  const back = `${url.pathname}${url.search}`;
  return {
    statusCode: 200,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Confirm ${String(grants.length)} invoices · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="preview"><p class="eyebrow">${escapeHtml(entityLabel(selection.selected))}</p><h1>Issue ${String(grants.length)} ${grants.length === 1 ? 'invoice' : 'invoices'}</h1><p>Check every one, then confirm once. Each is issued by itself, with its own entry in the books, the oldest first. They are not sent. To give one another date, go back to the list.</p>${readyTable(
      ['Currency', 'Invoices', 'Total'],
      totalsOf(amounts).map(
        ([currency, cents]) =>
          `<tr>${readyCell('Currency', escapeHtml(currency))}${readyCell('Invoices', String(amounts.filter((a) => a.currency === currency).length))}${readyCell('Total', `<strong>${escapeHtml(moneyWords(currency, cents))}</strong>`)}</tr>`,
      ),
    )}${checkedHtml('Left out', refused)}${reviews.join('')}<form method="post" action="${escapeHtml(back)}"><input type="hidden" name="checkPress" value="issue"><input type="hidden" name="checkKey" value="${randomUUID()}">${grants.join('')}<button class="primary-action" type="submit">Issue ${grants.length === 1 ? 'this invoice' : `these ${String(grants.length)} invoices`}</button><a class="secondary-action" href="${escapeHtml(back)}">Back to the list</a></form></main></body></html>`,
  };
}

/**
 * "Prepare what is due": what the daily run does, pressed by a person and under
 * that person's own rights. It goes through the records in the order of their IDs
 * for a bounded time and says how far it came. The same press twice drafts nothing
 * twice: each record's Generate looks at what is charged already, under its lock.
 */
async function prepareWhatIsDue(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  route: NonNullable<Awaited<ReturnType<typeof checkRoute>>>,
  key: string,
  from: string | null,
  again: (
    outcomes: readonly CheckedInvoice[],
    done?: Parameters<typeof readyToCheck>[7],
  ) => Promise<SurfaceRuntimeResponse>,
): Promise<SurfaceRuntimeResponse> {
  const { gateway, company } = route;
  const outcomes: CheckedInvoice[] = [];
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const started = performance.now();
  let prepared = 0;
  // The place is which record type, and after which of its records.
  const [at = '0', record] = from?.split(':') ?? [];
  for (const [k, generate] of route.mayPrepare.entries()) {
    if (k < Number(at)) continue;
    const operation = catalog.find((op) => op.operationId === generate)!;
    const entityId = billedTypeOf(view, generate);
    let after = k === Number(at) ? (record ?? null) : null;
    for (;;) {
      const page = await gateway.due(view, generate, company, after);
      for (const due of page.due) {
        const name =
          (entityId &&
            (await recordDisplayName(
              view,
              surfaces,
              gateways,
              entityId,
              due.recordId,
              company,
            ))) ||
          'A record without a name';
        const ready = await gateway.input(view, generate, company, due);
        if ('nothing' in ready) continue;
        if ('refused' in ready) {
          outcomes.push({
            customer: name,
            said: `not prepared. ${ready.refused}`,
          });
          continue;
        }
        const pressed = await gateway.pressed(() =>
          gateways.operationGateway.invoke(
            view,
            semanticOperationRequestFor(
              operation,
              ready.input as Record<
                string,
                RuntimeViewContract.ImmutableJsonValue
              >,
              gateways.operationMediation.issueOrdinaryGrant(
                view,
                generate,
                ready.input,
              ),
              pressKey(key, due.recordId),
            ),
            gateways.operationMediation.issueInvocation(view, 'UI', company),
          ),
        );
        if ('refused' in pressed)
          outcomes.push({
            customer: name,
            said: `not prepared. ${pressed.refused}`,
          });
        else if (pressed.done.outcome === 'succeeded') prepared += 1;
        else
          outcomes.push({
            customer: name,
            said: 'not prepared. You may not generate its charges.',
          });
      }
      after = page.next;
      if (after === null) break;
      if (performance.now() - started >= PREPARE_MS)
        return again(outcomes, {
          words: `Drafts were prepared for ${String(prepared)} ${prepared === 1 ? 'record' : 'records'} so far. There are more records to look at: go on below.`,
          goOn: `${String(k)}:${after}`,
        });
    }
  }
  return again(outcomes, {
    words: preparedWords(prepared, outcomes.length),
  });
}

/** RUNNING-CHARGE-2: the same figure on the record's own page. */
async function chargeSoFarPanel(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
): Promise<string> {
  const gateway = gateways.chargesSoFar;
  const quoteQueryId = gateway?.quoteFor(view, record.entityId);
  if (!gateway || !quoteQueryId) return '';
  // A figure that cannot be read never takes the record page down with it.
  const read = await gateway
    .read(view, {
      quoteQueryId,
      records: [{ recordId: record.recordId, revision: record.revision }],
      company,
    })
    .catch(() => null);
  if (!read)
    return '<section class="panel" aria-label="Charge so far"><h2>Charge so far</h2><p>The charge so far cannot be shown now. Try again.</p></section>';
  if (read.status === 'withheld' && read.overBilled?.length)
    return `<section class="panel" aria-label="Billed too much so far"><h2>Billed too much so far</h2><p>${escapeHtml(OVER_BILLED_UNSEEN)}</p></section>`;
  const charge =
    read.status === 'read' ? read.cells[record.recordId] : undefined;
  if (!charge) return '';
  const links =
    charge.status === 'charge'
      ? await creditDraftLinks(
          view,
          surfaces,
          gateways,
          charge.creditDrafts,
          company,
        )
      : '';
  const drafted = links && `<p>${links.trim()}</p>`;
  const body =
    charge.status === 'refused'
      ? `<p>No figure can be shown. ${escapeHtml(charge.reason)}</p>`
      : `<table><tbody><tr><th scope="row">Already on an invoice, drafts included</th><td>${escapeHtml(`${charge.currency} ${charge.billed}`)}</td></tr><tr><th scope="row">Not yet billed</th><td>${escapeHtml(`${charge.currency} ${charge.unbilled}`)}</td></tr><tr><th scope="row">Charge so far</th><td><strong>${escapeHtml(`${charge.currency} ${charge.total}`)}</strong></td></tr></tbody></table>` +
        [...(charge.overBilled ?? []), ...(charge.byHand ?? [])]
          .map(
            (words) =>
              `<p role="note"><strong>${escapeHtml(words)}</strong></p>`,
          )
          .join('') +
        drafted +
        (charge.reasons?.length
          ? `<p>How the part not yet billed is worked out:</p><ul>${charge.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join('')}</ul>`
          : '') +
        `<p class="muted">As of ${escapeHtml(companyMomentWords(charge.asOf, (await gateways.pressTold?.zoneOf(view, company)) ?? null))}. Before tax. Generate charges drafts the part not yet billed, one billing period at a time.${escapeHtml(dueNote(charge).replace(/^(?=.)/u, ' '))}</p>`;
  return `<section class="panel" aria-label="Charge so far"><h2>Charge so far</h2>${body}</section>`;
}

/**
 * One export statement, bounded by the query's declared export limit. A set
 * larger than the limit is refused with a page, never written as a partial
 * file, and nothing is fetched page by page.
 */
async function exportDeclaredList(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  binding: CompiledSurfaceDataBinding,
  list: SurfaceList,
  state: DeclaredListState,
  url: URL,
  queryGateway: SemanticQueryGateway,
  now: Date,
): Promise<SurfaceRuntimeResponse> {
  const exportMaximumResultCount =
    'exportMaximumResultCount' in binding.query
      ? binding.query.exportMaximumResultCount
      : undefined;
  if (!list.export || exportMaximumResultCount === undefined)
    return renderApplicationDiagnostic(404, { code: 'QUERY_UNSUPPORTED' });
  const exported = (withheld: WithheldFigures) =>
    queryGateway.invoke(view, {
      arguments: declaredListArguments(list, state, {
        exportMaximumResultCount,
        mode: 'export',
        now,
        queryId: binding.query.queryId,
        scopeArguments: legalEntityScopeArguments(binding, url),
        ...withoutWithheld(withheld),
      }),
      queryId: binding.query.queryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    });
  let result: SemanticQueryResultEnvelope | undefined;
  let withheld: WithheldFigures = {
    labels: await withheldListNames(
      view,
      queryGateway,
      list,
      legalEntitySelectionForSurface(binding, url),
    ),
    progress: null,
    supply: null,
  };
  if (!viewServes(list, withheld, state, state.viewId, true))
    return renderApplicationDiagnostic(422, {
      code: 'QUERY_PERMISSION_DENIED',
    });
  try {
    while (result === undefined) {
      try {
        result = await exported(withheld);
      } catch (error) {
        // Supplementary figures withheld: the file keeps their columns empty,
        // as the page reads "—"; a view only they judge refuses.
        const next = withholding(list, withheld, error, binding.query.queryId);
        if (next === null || !viewServes(list, next, state, state.viewId, true))
          throw error;
        withheld = next;
      }
    }
  } catch (error) {
    return renderApplicationDiagnostic(422, { code: queryMessageCode(error) });
  }
  const coverage = result.listCoverage;
  if (!coverage || coverage.outputMode !== 'export')
    return renderApplicationDiagnostic(422, { code: 'QUERY_UNAVAILABLE' });
  if (coverage.hasMore || coverage.returnedCount !== coverage.totalCount)
    return renderApplicationDiagnostic(422, { code: 'LIST_EXPORT_OVER_LIMIT' });
  return Object.freeze({
    download: Object.freeze({
      body: declaredListCsv(
        list,
        result.records,
        (record, fieldId, value) => {
          // A band's value is a code; its declared label is what it means.
          const band = figureBandLabel(list, fieldId, value);
          if (band !== null) return band;
          const presented = displayFieldValue(view, record, fieldId, value);
          // Only an enumeration's label replaces its stored value in a file.
          return typeof value === 'string' &&
            presented !== value &&
            !Number.isFinite(Date.parse(value)) &&
            !/^-?\d+(\.\d+)?$/u.test(value)
            ? presented
            : typeof value === 'string'
              ? value
              : JSON.stringify(value);
        },
        state.viewId,
        new Set(
          AddressProjectionSchema.safeParse(
            view.projections.connector?.payload,
          ).data?.bindings.map((b) => b.fieldId),
        ),
        withheld.labels,
      ),
      contentType: 'text/csv; charset=utf-8' as const,
      fileName: exportFileName(surface.label, now),
    }),
    html: '',
    statusCode: 200,
  });
}

/** Sent by the owned script only; a cross-site form cannot set a header. */
export const FRAGMENT_REQUEST_HEADER = 'x-rain-fragment';

export interface SurfaceRuntimeFragmentResponse extends SurfaceRuntimeResponse {
  /** Repeat the action as the ordinary full-page submit instead. */
  readonly fallback?: true;
}

/**
 * ADR-0036 behaviour 7: one draft-editor reference field answered in place.
 * The same selection, binding, company scope and continuation checks as the
 * page decide it; the answer is escaped server HTML naming the one element it
 * replaces. Anything that is not an in-place answer -- an unknown surface, no
 * draft session, an expired buffer, a withheld save -- becomes `fallback`, and
 * the script then performs the ordinary submit, which answers it as a page.
 */
export async function submitSurfaceRuntimeFragment(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  submission: SurfaceRuntimeSubmission,
  gateways: SurfaceRuntimeGateways,
): Promise<SurfaceRuntimeFragmentResponse> {
  return withAddressEditor(view, requestUrl, gateways.addresses, () =>
    submitSurfaceRuntimeFragmentInContext(
      view,
      requestUrl,
      submission,
      gateways,
    ),
  );
}
async function submitSurfaceRuntimeFragmentInContext(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  submission: SurfaceRuntimeSubmission,
  gateways: SurfaceRuntimeGateways,
): Promise<SurfaceRuntimeFragmentResponse> {
  assertRequestRuntimeView(view);
  const fallback = Object.freeze({
    html: '',
    statusCode: 409,
    fallback: true as const,
  });
  const selection = selectSurface(view, requestUrl);
  if (
    'statusCode' in selection ||
    !selection.selected.documentEditor ||
    !submission.draftSession
  )
    return fallback;
  let binding: CompiledSurfaceDataBinding;
  try {
    binding = readCompiledSurfaceDataBinding(view, selection.selected);
  } catch {
    return fallback;
  }
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const scope = legalEntitySelectionForSurface(binding, url);
  if (
    scope.length !==
    (selection.selected.documentEditor.scope === 'tenantShared' ? 0 : 1)
  )
    return fallback;
  try {
    const editor = await documentEditor(
      view,
      selection.selected,
      selection.surfaces,
      url,
      scope[0] ?? null,
      gateways,
      submission,
      'fragment',
    );
    return editor?.fragment
      ? Object.freeze({ html: editor.html, statusCode: editor.statusCode })
      : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Resolves a submission to one pinned operation, SELECTED by the posted id and
 * AUTHORIZED only by the compiled binding.
 *
 * The distinction is the whole change, so it is stated rather than implied.
 * This used to resolve `intent -> the one operation carrying it`, which made
 * the one-operation-per-intent limit in `surface-contract.ts` load-bearing on
 * the write path: two commands would both post `intent=command` and the
 * `find` would return whichever sorted first, so pressing Cancel could
 * release. The set of reachable operations is UNCHANGED -- it is
 * `binding.operations`, exactly as before, and an id absent from it is
 * refused. Only the selection within that already-authorized set moved from
 * the server's sort order to the control the user actually pressed.
 */
export async function submitSurfaceRuntimeIntent(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  submission: SurfaceRuntimeSubmission,
  gateways: SurfaceRuntimeGateways,
  transport: 'page' | 'task-fragment' = 'page',
  sameOrigin = true,
): Promise<SurfaceRuntimeResponse> {
  return withAddressEditor(view, requestUrl, gateways.addresses, () =>
    submitSurfaceRuntimeIntentInContext(
      view,
      requestUrl,
      submission,
      gateways,
      transport,
      sameOrigin,
    ),
  );
}
/** Task stages whose request writes (BATCH-249D). */
const TASK_WRITING_STAGES: ReadonlySet<string> = new Set([
  'apply',
  'confirm',
  'dismissConfirm',
  'finish',
  'requestApproval',
  'retry',
]);

async function submitSurfaceRuntimeIntentInContext(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  submission: SurfaceRuntimeSubmission,
  gateways: SurfaceRuntimeGateways,
  transport: 'page' | 'task-fragment' = 'page',
  sameOrigin = true,
): Promise<SurfaceRuntimeResponse> {
  assertRequestRuntimeView(view);
  const chosen = selectSurface(view, requestUrl);
  if ('statusCode' in chosen) return chosen;
  const selection = await withoutBookedDates(
    view,
    requestUrl,
    gateways,
    await withoutWithheldFields(
      view,
      gateways.queryGateway,
      chosen,
      submission.expectedRevision !== undefined ||
        new URL(requestUrl, 'http://surface-runtime.local').searchParams.has(
          'record',
        ),
      requestUrl,
    ),
  );
  if (selection.selected.archetype === 'builder')
    return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
  // BATCH-249D: a Task step that only reads (open, Review, Edit) reads the
  // record's unfinished Tasks first in its snapshot. A step that writes
  // reads them after its writes, in the page it draws then.
  if (
    submission.compositionAction &&
    !TASK_WRITING_STAGES.has(submission.taskStage ?? '')
  )
    await readTaskJournalsFirst(
      view,
      selection.selected,
      new URL(requestUrl, 'http://surface-runtime.local').searchParams.get(
        'record',
      ),
      gateways,
    );
  const popup = selection.selected.popupActions?.find(
    (p) => p.task && p.revision.actionId === submission.compositionAction,
  );
  const fragment = transport === 'task-fragment';
  if (
    fragment &&
    (!submission.compositionAction ||
      (!popup &&
        selection.selected.composition?.presentation?.task?.mode !==
          'nativeDialog'))
  )
    return { statusCode: 409, html: '' };
  let binding: CompiledSurfaceDataBinding;
  try {
    binding = readCompiledSurfaceDataBinding(view, selection.selected);
  } catch {
    return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
  }
  // Existing continuations carry their own pinned authority and reauthorization.
  // Entry must not turn a committed, redacted Task/draft replay into a new failure.
  const entry =
    ((selection.selected.composition || popup) &&
      submission.compositionAction &&
      submission.taskToken) ||
    (selection.selected.documentEditor && submission.draftSession)
      ? null
      : await resolveWorkspaceEntry(
          view,
          selection.selected,
          new URL(requestUrl, 'http://surface-runtime.local'),
          gateways.queryGateway,
        );
  if (entry && 'closed' in entry && entry.closed)
    return {
      statusCode: 422,
      html: plainRefusalPage('Not yours to open', notYours(selection)),
    };
  if (entry?.invalid)
    return renderApplicationDiagnostic(422, {
      code: 'WORKSPACE_COMPANY_UNAVAILABLE',
    });
  const offeredOperations = await offeredSurfaceOperations(
    view,
    binding.operations,
    selection.selected,
    gateways.operationGateway,
    legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    ),
  );
  if (Object.hasOwn(submission, 'paymentAction')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const selected = boundOperation(binding, submission.operationId);
    if (!selected?.paymentApplication)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    return submitPayment(
      selected,
      view,
      gateways,
      binding,
      selection.selected,
      selection.surfaces,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  if (Object.hasOwn(submission, 'sendAction')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    return submitDocumentSend(
      view,
      gateways,
      binding,
      selection.selected,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  if (Object.hasOwn(submission, 'placeAction')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    return submitPlaceChange(
      view,
      gateways,
      binding,
      selection,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  if (Object.hasOwn(submission, 'voidAction')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    return submitBillAgain(
      view,
      gateways,
      binding,
      selection.selected,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  // BUTTON-ACTS-1: a button of this page that starts an engine's action.
  if (Object.hasOwn(submission, 'stepButton')) {
    if (!sameOrigin || fragment)
      return renderApplicationDiagnostic(400, {
        code: 'UNTRUSTED_CONTEXT_REJECTED',
      });
    return submitStepButton(
      view,
      gateways,
      selection,
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  if (Object.hasOwn(submission, 'checkPress')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    return submitReadyToCheck(
      view,
      gateways,
      selection,
      binding,
      url,
      await loadWorkspaceContextBar(
        view,
        selection,
        binding,
        gateways.queryGateway,
        legalEntitySelectionForSurface(binding, url),
        url,
        entry,
      ),
      submission,
    );
  }
  if (Object.hasOwn(submission, 'emailAction')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    return submitDocumentEmail(
      view,
      gateways,
      binding,
      selection.selected,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  if (Object.hasOwn(submission, BILLS_STEP)) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    return bringInBills(
      view,
      gateways,
      selection,
      binding,
      url,
      await loadWorkspaceContextBar(
        view,
        selection,
        binding,
        gateways.queryGateway,
        legalEntitySelectionForSurface(binding, url),
        url,
        entry,
      ),
      submission,
    );
  }
  if (Object.hasOwn(submission, BOOKS_STEP)) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    return booksPage(
      view,
      gateways,
      selection,
      binding,
      url,
      await loadWorkspaceContextBar(
        view,
        selection,
        binding,
        gateways.queryGateway,
        legalEntitySelectionForSurface(binding, url),
        url,
        entry,
      ),
      submission,
    );
  }
  if (Object.hasOwn(submission, PLAN_DATES_STEP)) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    return useWorkPlanDates(
      view,
      gateways,
      selection,
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  if (Object.hasOwn(submission, BUY_STEP)) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    return orderFromList(
      view,
      gateways,
      selection,
      binding,
      url,
      await loadWorkspaceContextBar(
        view,
        selection,
        binding,
        gateways.queryGateway,
        legalEntitySelectionForSurface(binding, url),
        url,
        entry,
      ),
      submission,
    );
  }
  if (Object.hasOwn(submission, 'billPress')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    return submitReadyToBill(
      view,
      gateways,
      selection,
      binding,
      url,
      await loadWorkspaceContextBar(
        view,
        selection,
        binding,
        gateways.queryGateway,
        legalEntitySelectionForSurface(binding, url),
        url,
        entry,
      ),
      submission,
    );
  }
  if (Object.hasOwn(submission, 'priceAction')) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    return submitRatePrice(
      view,
      gateways,
      binding,
      selection.selected,
      new URL(requestUrl, 'http://surface-runtime.local'),
      submission,
    );
  }
  if (selection.selected.recordImport) {
    if (!sameOrigin) return { statusCode: 403, html: '' };
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const companies = legalEntitySelectionForSurface(binding, url);
    const company =
      companies.length === 1
        ? companies[0]
        : (entry?.selected ??
          (
            await landingCompanyContext(
              view,
              selection,
              gateways.queryGateway,
              url,
            )
          )?.selectedRecordId);
    if (!company || !gateways.recordImports || !submission.importAction)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    try {
      const result = await gateways.recordImports.submit(
        view,
        selection.selected.surfaceId,
        company,
        submission,
        gateways.operationMediation.issueInvocation(view, 'UI'),
      );
      url.searchParams.set('importJob', result.jobId);
      url.searchParams.delete('importStage');
      return { statusCode: 303, html: '', location: url.pathname + url.search };
    } catch (error) {
      if (error instanceof RecordImportRefusal)
        return renderImportRefusal(error);
      throw error;
    }
  }
  if (
    submission.cardPrepare ||
    submission.cardReveal ||
    submission.cardQueue ||
    submission.cardMerchant ||
    submission.cardRecover
  ) {
    const gateway = gateways.hostedCards;
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const [company] = legalEntitySelectionForSurface(binding, url);
    const invoice = submission.cardInvoice;
    if (
      !gateway ||
      !company ||
      !invoice ||
      selection.selected.surfaceRole !== 'record'
    )
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    const args = argumentsForSurface(binding, url);
    if (!args) return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    const visible = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: binding.query.queryId,
      arguments: args,
    });
    if (!visible.records.some((r) => r.recordId === invoice && !r.archived))
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    try {
      const cardPage = (title: string, content: string) => ({
        statusCode: 200,
        html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(title)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card"><h1>${escapeHtml(title)}</h1>${content}${back}</main></body></html>`,
      });
      const back =
        '<p><a href="' +
        escapeHtml(url.pathname + url.search) +
        '">Return to invoice</a></p>';
      if (submission.cardReveal) {
        const link = await gateway.reveal(
          view,
          company,
          invoice,
          submission.cardReveal,
          binding.query.sourceEntityId,
        );
        return cardPage(
          'Hosted pay link',
          '<p>Share this link with the payer.</p><a rel="noreferrer" href="' +
            escapeHtml(link) +
            '">' +
            escapeHtml(link) +
            '</a>',
        );
      }
      if (submission.cardQueue) {
        const more = /^next-([0-9]{1,9})$/u.exec(submission.cardQueue);
        const offset = more ? Number(more[1]) : 0;
        const rows = await gateway.queue(view, company, offset);
        return cardPage(
          'Payment review queue',
          (rows.length
            ? '<ul>' +
              rows
                .slice(0, 64)
                .map(
                  (r) =>
                    '<li>' +
                    escapeHtml(
                      hostedCaptureAmount(r.currency, r.minor, r.scale),
                    ) +
                    ' · ' +
                    escapeHtml(hostedReviewReason(r.reason)) +
                    ' · ' +
                    escapeHtml(r.reference) +
                    (r.inbox
                      ? '<form method="post"><input type="hidden" name="cardInvoice" value="' +
                        escapeHtml(invoice) +
                        '"><button name="cardRecover" value="' +
                        escapeHtml(r.inbox) +
                        '">Review this capture</button></form>'
                      : '') +
                    '</li>',
                )
                .join('') +
              '</ul>'
            : '<p>No payments need review.</p>') +
            (rows.length > 64
              ? '<form method="post"><input type="hidden" name="cardInvoice" value="' +
                escapeHtml(invoice) +
                '"><button name="cardQueue" value="next-' +
                String(offset + 64) +
                '">Next payments</button></form>'
              : ''),
        );
      }
      if (
        !submission.cardMerchant &&
        !submission.cardRecover &&
        !hostedBindings(view, binding.query.sourceEntityId).some(
          (r) => r.operation === submission.cardPrepare,
        )
      )
        return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
      const reference = submission.cardRecover
        ? await gateway.recover(view, company, submission.cardRecover)
        : submission.cardMerchant
          ? await gateway.proposeMerchant(view, company)
          : await gateway.prepare(
              view,
              company,
              submission.cardPrepare!,
              invoice,
              Number(submission.cardRevision),
              submission.cardKey!,
            );
      return cardPage(
        'Review ' +
          (submission.cardMerchant ? 'merchant enablement' : 'card collection'),
        '<p>Decision reference ' +
          escapeHtml(reference) +
          '</p><a rel="noreferrer" href="' +
          escapeHtml(gateway.reviewOrigin + '/decisions') +
          '">Review and confirm</a>',
      );
    } catch (error) {
      if (operationMessageRef(error).code === 'OPERATION_RELEASE_MOVED')
        return operationDiagnostic('OPERATION_RELEASE_MOVED', 409);
      if (error instanceof Error) {
        if (
          error.message === 'card.debtChanged' ||
          error.message === 'card.revisionChanged'
        )
          return renderApplicationDiagnostic(409, {
            code: 'CARD_DEBT_CHANGED',
          });
        if (error.message === 'card.collectionPending')
          return renderApplicationDiagnostic(409, {
            code: 'CARD_COLLECTION_PENDING',
          });
      }
      return operationDiagnostic('OPERATION_UNSUPPORTED', 409);
    }
  }
  if (submission.bookingSet) {
    if (!sameOrigin || selection.selected.surfaceRole !== 'record')
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const recordId = url.searchParams.get('record'),
      company =
        legalEntitySelectionForSurface(binding, url)[0] ??
        entry?.selected ??
        url.searchParams.get('collectionCompany');
    if (!recordId || !company)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    try {
      const task = await bookingSetTask(
        view,
        selection.surfaces,
        entityLabel(selection.selected),
        binding.query.sourceEntityId,
        recordId,
        company,
        submission,
        gateways,
      );
      return {
        statusCode: 200,
        html: shellDocument(
          view,
          selection.surfaces,
          selection.navigation,
          selection.selected,
          '<section><h1>' +
            escapeHtml(task.title) +
            '</h1>' +
            task.html +
            '<p><a href="' +
            escapeHtml(url.pathname + url.search) +
            '">Return to ' +
            escapeHtml(entityLabel(selection.selected)) +
            '</a></p></section>',
        ),
      };
    } catch {
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    }
  }
  if (submission.lineFill) {
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const recordId = url.searchParams.get('record');
    const fill = recordFills(view, binding.query.sourceEntityId).find(
      (f) => f.id === submission.lineFill,
    );
    if (!fill || !recordId || selection.selected.surfaceRole !== 'record')
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    try {
      if (submission.confirmationGrant) {
        const result = await gateways.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: fill.id,
            idempotencyKey: submission.idempotencyKey,
            confirmationGrant: submission.confirmationGrant,
            input: {
              recordId,
              expectedRevision: Number(submission.expectedRevision),
              arguments: { previewDigest: submission.previewDigest },
            },
          },
          gateways.operationMediation.issueInvocation(
            view,
            'UI',
            undefined,
            undefined,
            followsReadOf(submission),
          ),
        );
        if (result.outcome !== 'succeeded')
          return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
        // RECORD-FOLLOWS-1: what was left alone is said once, on this page.
        const said = pressNotes(result.capabilityResult);
        if (said.notes.length)
          return {
            statusCode: 200,
            html: shellDocument(
              view,
              selection.surfaces,
              selection.navigation,
              selection.selected,
              `<section class="panel" role="status"><h1>Lines added</h1>${pressNotesHtml(said)}<a class="primary-action" href="${escapeHtml(url.pathname + url.search)}">Open the record</a></section>`,
            ),
          };
        return {
          statusCode: 303,
          location: url.pathname + url.search,
          html: '',
        };
      }
      const preview = await gateways.operationGateway.previewLineFill(
        view,
        fill.id,
        recordId,
      );
      const ordinary = gateways.operationMediation.issueConfirmationGrant(
        view,
        fill.id,
        preview.input,
      );
      // RECORD-FOLLOWS-1: the lines may need records that follow them. A
      // refusal of theirs is said below; any other is the confirmation's own.
      const follows = await gateways.operationGateway
        .previewFollows(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: fill.id,
            idempotencyKey: randomUUID(),
            confirmationGrant: ordinary,
            input: preview.input,
          },
          gateways.operationMediation.issueInvocation(view, 'UI'),
        )
        .catch((error: unknown) => {
          if (error instanceof RecordFollowsRefusal) throw error;
          return null;
        });
      const grant = await gateways.operationMediation.renderConfirmationGrant(
        view,
        ordinary,
      );
      const editor = selection.surfaces.find(
        (s) => s.documentEditor?.parentRelationId === fill.targetLines,
      )?.documentEditor;
      const fields = [
        ...(editor?.lineFields ?? []),
        ...(editor?.lineRelations ?? []),
      ];
      const label = (id: string) =>
        fields.find((f) => f.fieldId === id)?.label ??
        id.split('.').at(-1)!.replaceAll('_', ' ');
      const filled = [...fill.map, ...(fill.amounts ?? [])];
      const table = reviewPairs(
        filled.map((p) => ('label' in p ? p.label : label(p.to))),
        preview.rows.map((row) =>
          filled.map((p) =>
            String(row.values[p.to] ?? row.relations[p.to] ?? ''),
          ),
        ),
      );
      const hidden = Object.entries({
        lineFill: fill.id,
        confirmationGrant: grant,
        expectedRevision: preview.input.expectedRevision,
        previewDigest: preview.input.arguments.previewDigest,
        idempotencyKey: randomUUID(),
      })
        .map(
          ([k, v]) =>
            '<input type="hidden" name="' +
            k +
            '" value="' +
            escapeHtml(String(v)) +
            '">',
        )
        .join('');
      return {
        statusCode: 200,
        html: shellDocument(
          view,
          selection.surfaces,
          selection.navigation,
          selection.selected,
          '<section class="panel"><h1>Review lines to add</h1>' +
            table +
            pressNotesHtml({
              notes: preview.notes ?? [],
              nothingDrafted: false,
            }) +
            '<form method="post">' +
            hidden +
            (follows ? followsFields(follows.sentences, follows.digest) : '') +
            '<button>Confirm fill</button></form></section>',
        ),
      };
    } catch (error) {
      if (error instanceof RecordFollowsReview)
        return renderFollowsQuestion(
          'the lines to add',
          submission,
          requestUrl,
          error,
        );
      const messages: Record<string, string> = {
        'lineFill.stalePreview': 'The records changed. Review the lines again.',
        'lineFill.targetNotEmpty':
          'This fill already has live lines on the record.',
        'lineFill.sourceAlreadyFilled':
          'These lines were already added from this source. Remove them first, or add again after the source changes.',
        'lineFill.unknownSourceFilled':
          'This record has lines from an earlier fill that did not record its source. Remove the lines that fill added first.',
        'lineFill.stateRefused':
          'The record is no longer in an editable state.',
        'lineFill.roundsToZero': 'A nonzero quantity would round to zero.',
        'lineFill.nonpositiveBatch': 'The template batch must be positive.',
        'lineFill.missingOperand':
          'A quantity needed for this fill is missing.',
      };
      const message =
        error instanceof LineFillRefusal
          ? messages[error.code]
          : error instanceof RecordFollowsRefusal
            ? plainRefusalSentence(error)
            : undefined;
      return {
        statusCode: 422,
        html: shellDocument(
          view,
          selection.surfaces,
          selection.navigation,
          selection.selected,
          '<p role="alert">' +
            escapeHtml(message ?? 'The lines are unavailable for this fill.') +
            '</p>',
        ),
      };
    }
  }
  if (submission.templateAction) {
    const scope = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    if (scope.length !== 1 || !selection.selected.recordTemplateBinding)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
    return renderRecordTemplates(
      view,
      selection,
      gateways,
      scope[0]!,
      null,
      submission,
    );
  }
  if (
    (selection.selected.composition || popup) &&
    submission.compositionAction
  ) {
    if (submission.taskStage === 'requestApproval' && !sameOrigin)
      return { statusCode: 403, html: '' };
    const workspaceContext = await loadWorkspaceContextBar(
      view,
      selection,
      binding,
      gateways.queryGateway,
      legalEntitySelectionForSurface(
        binding,
        new URL(requestUrl, 'http://surface-runtime.local'),
      ),
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    // The step's page is rendered after the step's reads and writes, with
    // the sidebar's queue counts read last (SPEED-1): after a Confirm they
    // count what it committed.
    const renderStep = async (
      html: string,
      data: Parameters<Parameters<typeof submitCompositionAction>[5]>[1],
      statusCode: number,
      outcome?: Parameters<Parameters<typeof submitCompositionAction>[5]>[3],
    ) => {
      if (fragment && (!data || outcome === undefined))
        return { statusCode, html: recordTaskRegion(html) };
      return data
        ? renderSelectedSurface(
            view,
            selection,
            {
              status: 'READY',
              records: [data.record],
              ...(selection.selected.composition ? { composition: data } : {}),
              ...(fragment && outcome?.inline
                ? {
                    popupButtons: await recordPopupButtons(
                      view,
                      selection.selected,
                      data.record,
                      data.url,
                      data.scope,
                      gateways,
                      data,
                    ),
                  }
                : { compositionTask: html }),
            },
            null,
            offeredOperations,
            statusCode,
            data.scope ? [data.scope] : [],
            workspaceContext,
            undefined,
            null,
            null,
            null,
            fragment
              ? { outcome: outcome?.inline ? outcome.html : '' }
              : undefined,
          )
        : {
            statusCode,
            html: shellDocument(
              view,
              selection.surfaces,
              selection.navigation,
              selection.selected,
              html,
            ),
          };
    };
    const step: { render?: () => ReturnType<typeof renderStep> } = {};
    const deferred = Object.freeze({ html: '', statusCode: 0 });
    const effects = {
      cookies: new Map<string, { value: string; maxAge: number }>(),
    };
    const withCookies = (
      response: SurfaceRuntimeResponse,
    ): SurfaceRuntimeResponse =>
      effects.cookies.size
        ? {
            ...response,
            cookies: [...effects.cookies].map(([name, cookie]) => ({
              name,
              ...cookie,
            })),
          }
        : response;
    const base = selection.selected.composition;
    const taskSurface = popup?.task
      ? {
          ...selection.selected,
          composition: {
            kind: 'surfaceComposition' as const,
            schemaVersion: 'v6' as const,
            fields: [],
            children: [],
            ...base,
            actions: [...(base?.actions ?? []), popup.task],
          },
        }
      : selection.selected;
    const answered = await submitCompositionAction(
      view,
      taskSurface,
      requestUrl,
      submission,
      gateways,
      (html, data, statusCode, outcome) => {
        step.render = () => renderStep(html, data, statusCode, outcome);
        return deferred;
      },
      effects,
    );
    if (answered !== deferred || !step.render) return withCookies(answered);
    await loadPostedQueueCounts(view, selection, binding, requestUrl, gateways);
    return withCookies(await step.render());
  }
  if (selection.selected.documentEditor && submission.draftSession) {
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const scope = legalEntitySelectionForSurface(binding, url);
    if (
      scope.length !==
      (selection.selected.documentEditor.scope === 'tenantShared' ? 0 : 1)
    )
      return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
    try {
      const editor = await documentEditorPage(
        view,
        selection.selected,
        selection.surfaces,
        url,
        scope[0] ?? null,
        gateways,
        submission,
      );
      if (!editor) return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
      await loadPostedQueueCounts(
        view,
        selection,
        binding,
        requestUrl,
        gateways,
      );
      const context = await loadWorkspaceContextBar(
        view,
        selection,
        binding,
        gateways.queryGateway,
        scope,
        url,
      );
      return editor.slots
        ? renderSelectedSurface(
            view,
            selection,
            {
              status: 'READY',
              records: editor.record ? [editor.record] : [],
              documentEditorSlots: editor.slots,
            },
            null,
            offeredOperations,
            editor.statusCode,
            scope,
            context,
          )
        : editor;
    } catch (error) {
      return renderApplicationDiagnostic(422, {
        code: queryMessageCode(error),
      });
    }
  }
  // OWNER-DEPOSIT-1: a move of a record that still holds money says so,
  // on this page's confirmation, a capability's own review and the board's.
  // BOOKING-EDGES-1 (N8): what the owner wants looked at before this move, then
  // money still held for the record; BOOKED-STAGES-1: and, for a move that ends
  // it, what it has not billed.
  const heldWarning = async (
    operationId: string,
    /** COMPANY-RULES-1: the steps this press does not do. */
    without: readonly string[] = [],
  ) => {
    const company = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    )[0];
    const looked = submission.recordId
      ? await gateways.operationGateway.previewMoveWarnings(
          view,
          operationId,
          submission.recordId,
          company ?? null,
          without,
        )
      : [];
    // JOB-RIGHT-1: a second action into the stage that posts, in an app that
    // has had one since before it was refused.
    const unposted = unpostedMoveSentence(
      view.projections.query.payload,
      view.projections.operation.payload,
      operationId,
    );
    // JOB-RIGHT-1: parts still out or not billed, where the owner lets this
    // move wait for them: said before the press that would be refused.
    const stop =
      submission.recordId && company
        ? await gateways.operationGateway.previewMoveStop(
            view,
            operationId,
            submission.recordId,
            company,
          )
        : null;
    // Nothing else is worth saying before a press that will be refused.
    if (stop) return stop.replace(/ Nothing was changed\.$/u, '');
    const [held, unbilled, lines] = await Promise.all([
      moveHeldMoneyWarning(
        view,
        gateways,
        binding,
        selection.surfaces,
        submission.recordId,
        company,
      ),
      moveUnbilledWarning(view, gateways.chargesSoFar, {
        entityId: binding.query.sourceEntityId,
        operationId: boundOperation(binding, submission.operationId)
          ?.operationId,
        recordId: submission.recordId,
        revision: Number(submission.expectedRevision),
        company,
      }),
      moveBillStopWarning(view, gateways.unbilledLines, {
        entityId: binding.query.sourceEntityId,
        operationId: boundOperation(binding, submission.operationId)
          ?.operationId,
        recordId: submission.recordId,
        company,
      }),
    ]);
    // GREEN-TAG-1: and the record the move opens beside itself.
    const opens = opensSentence(view, [operationId], (entityId) =>
      resourceLabel(view, entityId),
    );
    // SEVERAL-UNITS-1: what a removed line takes with it.
    const removed =
      submission.recordId &&
      company &&
      parsePinnedOperationCatalog(view.projections.operation.payload).some(
        (o) =>
          o.operationId === operationId &&
          o.effect.kind === 'archiveRecordEffect',
      )
        ? await gateways.chargesSoFar?.removalWords?.(view, {
            entityId: binding.query.sourceEntityId,
            recordId: submission.recordId,
            company,
          })
        : null;
    const words = [
      ...(removed ? [removed] : []),
      ...(unposted ? [unposted] : []),
      ...(opens ? [opens] : []),
      ...(looked.length
        ? [MOVE_CONDITION_SENTENCES.warned(looked.join(' '))]
        : []),
      ...(held ? [held] : []),
      ...(unbilled ? [unbilled] : []),
      ...(lines ? [lines] : []),
    ];
    return words.length ? words.join(' ') : undefined;
  };
  // TAKEN-LINE-1: what is still on order for a record this press ends.
  const ending = (operationId: string) => ({
    operationId,
    recordId: submission.recordId,
    company: legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    )[0],
  });
  const stillToComeFields = async (operationId: string) =>
    renderStillToCome(
      await stillToComeQuestion(view, gateways, ending(operationId)),
    );
  // SUPPLIER-RETURN-1: what a step's own review has to say before it is
  // confirmed from the record's page.
  const operationNotice = async (operationId: string) => {
    const company = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    )[0];
    return submission.recordId && company
      ? gateways.taskInputReview?.operationNotice?.(
          view,
          operationId,
          submission.recordId,
          company,
        )
      : undefined;
  };
  let boardOperation: CompiledSurfaceDataBinding['operations'][number] | null =
    null;
  if (selection.selected.board) {
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    try {
      const context = boardContext(
        view,
        selection.selected,
        selection.surfaces,
        binding,
        url,
        legalEntityScopeArguments(binding, url),
        gateways,
      );
      const task = await boardTask(
        context,
        submission,
        heldWarning,
        stillToComeFields,
      );
      if ('html' in task)
        return {
          statusCode: task.statusCode,
          html: shellDocument(
            view,
            selection.surfaces,
            selection.navigation,
            selection.selected,
            task.html,
          ),
        };
      boardOperation = task.operation;
    } catch (error) {
      return renderApplicationDiagnostic(422, {
        code: queryMessageCode(error),
      });
    }
  }
  const operation = boundOperation(binding, submission.operationId);
  if (
    !operation ||
    operation.paymentApplication ||
    (boardOperation && boardOperation !== operation) ||
    !surfaceSupportsRuntimeIntent(
      view,
      selection.selected,
      selection.surfaces,
      operation.intent,
    )
  ) {
    return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
  }
  const intent = operation.intent;
  const issue = requiresIssueReview(view, operation.operationId);
  // OPEN-ITEM-TARGET-CHOICE-1: an issue that also applies an existing credit
  // to the issued record asks for that credit first, from the credits this
  // person may list in the record's company. Every other issue is unchanged.
  const targetIssue = issue
    ? targetIssueSourceAuthority(
        view,
        selection.surfaces,
        operation.operationId,
      )
    : null;
  // BILL-LINES-STAGE-1: the records a draft bills that are not billed in the
  // stage they are in now, asked before its Issue and when that is refused.
  const stoppedOfDraft = async (
    company: string | undefined,
    refused = false,
    told = false,
  ) => {
    const issued = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((o) => o.operationId === operation.operationId);
    const item = issued && 'openItem' in issued ? issued.openItem : undefined;
    if (!isOpenItemIssue(item) || !company || !submission.recordId)
      return undefined;
    const invoice = {
      entityId: item.item.entityId,
      recordId: submission.recordId,
    };
    const drafted = await gateways.unbilledLines
      ?.sources(view, company, invoice, refused)
      .catch(() => undefined);
    if (!drafted?.records.length) return undefined;
    // Named only when this person may open it.
    const raised = await gateways
      .raisedFrom?.(view, company, invoice)
      .catch(() => undefined);
    const records = await Promise.all(
      drafted.records.map(async (source) => ({
        ...source,
        name: raised?.records.some(
          ({ record }) => record?.recordId === source.recordId,
        )
          ? await recordDisplayName(
              view,
              selection.surfaces,
              gateways,
              source.entityId,
              source.recordId,
              company,
            ).then((name) => name ?? 'A record this bills')
          : null,
      })),
    );
    return stoppedSources(
      view,
      invoice.entityId,
      { ...drafted, records },
      refused,
      told,
    );
  };
  /**
   * LOST-UNIT-2: somebody did this, or something else, between the page the
   * person had and their press. Null: nothing is known of it.
   */
  const changedMeanwhile = async (
    revision: unknown,
    /** Only where it was this very action. */
    same = false,
    reference?: string,
  ): Promise<SurfaceRuntimeResponse | null> => {
    // An issue's yes sends back only what was reviewed, with its revision.
    const read = Number(
      revision ??
        submission.expectedRevision ??
        (input as SurfaceOperationInput | undefined)?.expectedRevision,
    );
    if (!submission.recordId || !Number.isSafeInteger(read) || read < 1)
      return null;
    const since = await gateways.pressTold
      ?.changedSince(
        view,
        legalEntitySelectionForSurface(
          binding,
          new URL(requestUrl, 'http://surface-runtime.local'),
        )[0] ?? null,
        {
          entityId: binding.query.sourceEntityId,
          recordId: submission.recordId,
        },
        operation.operationId,
        read,
      )
      .catch(() => null);
    return since && (since.same || !same)
      ? {
          statusCode: 409,
          html: plainRefusalPage(
            `${operation.label}: ${since.same ? 'done already' : 'not done'}`,
            meanwhileWords(since, await movedNames(since)),
            backHere(requestUrl),
            reference,
          ),
        }
      : null;
  };
  /** LOST-SAYS-1: the records a press moved, by name, that this person may
   * open. */
  const movedNames = async (since: ChangedSince) =>
    (
      await Promise.all(
        (since.moved ?? []).map(async ({ entityId, recordId, stage }) => ({
          name: await linkedName(entityId, recordId),
          stage,
        })),
      )
    ).flatMap(({ name, stage }) => (name ? [{ name, stage }] : []));
  const linkedName = (entityId: string, recordId: string) =>
    recordDisplayName(
      view,
      selection.surfaces,
      gateways,
      entityId,
      recordId,
      legalEntitySelectionForSurface(
        binding,
        new URL(requestUrl, 'http://surface-runtime.local'),
      )[0] ?? '',
    ).catch(() => null);
  /** LOST-SAYS-1: a list that was refused because a record it acts on moved on
   * since the person read it: who did what there. Null: nothing is known, or
   * it is not for this person; then today's words stand. */
  const linkedMeanwhile = async (steps: unknown): Promise<string | null> => {
    const company =
      legalEntitySelectionForSurface(
        binding,
        new URL(requestUrl, 'http://surface-runtime.local'),
      )[0] ?? null;
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const own = catalog.find(
      ({ operationId }) => operationId === operation.operationId,
    )?.effect;
    for (const told of ReviewedLinkedSteps.safeParse(steps).data ?? []) {
      const step =
        own?.kind === 'transitionStateEffect'
          ? own.linkedSteps?.find(({ stepId }) => stepId === told.stepId)
          : undefined;
      if (
        !step?.relationId ||
        !('targetRecordId' in told) ||
        !('targetRevision' in told) ||
        typeof told.targetRevision !== 'number'
      )
        continue;
      const { targetEntityId: entityId } = step;
      const since = await gateways.pressTold
        ?.changedSince(
          view,
          company,
          { entityId, recordId: told.targetRecordId },
          step.operationId,
          told.targetRevision,
        )
        .catch(() => null);
      const name = since && (await linkedName(entityId, told.targetRecordId));
      if (name)
        return linkedMeanwhileWords(
          since,
          `${resourceLabel(view, entityId)} ${name}`,
        );
    }
    return null;
  };
  /** A review that could not be drawn: why. That access is denied is said for a
   * missing right alone. */
  const reviewRefused = async (
    error: unknown,
  ): Promise<SurfaceRuntimeResponse> => {
    const ref = operationMessageRef(error);
    if (ref.code === 'OPERATION_PERMISSION_DENIED')
      return operationDiagnostic(ref.code, 403);
    const plain = plainRefusalSentence(error);
    if (plain)
      return {
        statusCode: 422,
        html: plainRefusalPage(
          `${operation.label}: not done`,
          plain,
          backHere(requestUrl),
        ),
      };
    // The books ask for a right of their own, and their one word for a missing
    // right does not tell whether the thing is there (BATCH-276).
    const withoutRight =
      error instanceof Error &&
      /^(?:ledger\.unavailable|[A-Za-z]+\.(?:denied|permissionDenied))$/u.test(
        error.message,
      );
    return (
      (await changedMeanwhile(undefined)) ??
      (withoutRight
        ? operationDiagnostic('OPERATION_PERMISSION_DENIED', 403)
        : renderApplicationDiagnostic(422, ref, error))
    );
  };
  // LOT-EXPIRY-1: the lots this document brings in, where the company gives
  // them a day; each is asked for its day beside the yes.
  const lotsArriving = async () => {
    const [company] = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    return gateways.dailyStock &&
      company &&
      submission.recordId &&
      operation.capabilityId
      ? {
          company,
          lots: await gateways.dailyStock.arriving(view as never, company, {
            operationIds: [operation.operationId],
            recordId: submission.recordId,
            typed: [],
          }),
        }
      : { company: '', lots: [] };
  };
  const arrivalFields = async () =>
    renderArrivingLots((await lotsArriving()).lots, submission);
  /** Keeps the days that were typed, before anything is posted; why not, when
   * one could not be kept. */
  const keepLotDays = async (): Promise<string | null> => {
    if (
      !Object.entries(submission).some(
        ([name, value]) => name.startsWith(ARRIVAL_DAY) && value.trim(),
      )
    )
      return null;
    const { company, lots } = await lotsArriving();
    const typed = typedLotDays(lots, submission);
    return 'problem' in typed
      ? typed.problem
      : typed.days.length
        ? gateways.dailyStock!.setDates(view as never, company, typed.days)
        : null;
  };
  const showIssue = async (
    changed = false,
    rechoose?: string,
    note?: string,
  ) => {
    // PREPAID-SPREAD-1: a company's own page names no company beside it; the
    // months of a company are reviewed on its record, so the record is it.
    const ofCompany = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).some(
      (one) =>
        one.operationId === operation.operationId && reviewsRecognition(one),
    );
    const company = ofCompany
      ? submission.recordId
      : legalEntitySelectionForSurface(
          binding,
          new URL(requestUrl, 'http://surface-runtime.local'),
        )[0];
    let application:
      | {
          readonly source: string;
          readonly applicationId: string;
          readonly sourceRevision: number;
        }
      | undefined;
    let offered: TargetIssueSourceChoices | null = null;
    const chosenId = submission[TARGET_ISSUE_SOURCE_FIELD];
    if (targetIssue) {
      if (
        !company ||
        (await gateways.operationGateway.previewTaskEligibility(
          view,
          [operation.operationId, targetIssue.applyOperationId],
          company,
        )) !== 'eligible'
      )
        return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
      offered = await targetIssueSourceOptions(
        view,
        targetIssue,
        gateways.queryGateway,
        company,
      );
      if (!offered) return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
      const chosen = rechoose
        ? undefined
        : offered.options.find((option) => option.recordId === chosenId);
      const revision = chosen
        ? await targetIssueSourceRevision(
            view,
            gateways.queryGateway,
            targetIssue.readQueryId,
            company,
            chosen.recordId,
          )
        : null;
      if (!chosen || revision === null)
        return renderTargetIssueSourceChoice(
          selection.selected,
          operation,
          submission,
          requestUrl,
          entityLabel(targetIssue.list.surface),
          offered,
          changed,
          rechoose ??
            (chosen
              ? 'That credit could not be read just now. Choose it again or choose another.'
              : chosenId
                ? 'That credit is no longer available to choose. Choose another.'
                : changed
                  ? 'Something changed since you chose a credit. Choose one again.'
                  : undefined),
        );
      // A fresh application per review; the reviewed input the grant binds
      // carries it, so a confirmation can only apply what was reviewed.
      application = Object.freeze({
        source: chosen.recordId,
        applicationId: randomUUID(),
        sourceRevision: revision,
      });
    }
    try {
      const { review, grant } =
        await gateways.operationGateway.prepareIssueConfirmation(
          view,
          operation.operationId,
          submission.recordId ?? '',
          company ?? '',
          application,
          submission[CASH_ACCOUNT_FIELD] || undefined,
          true,
          submission[SPREAD_END_FIELD] || undefined,
          creditAgainOf(submission) ?? 'ask',
        );
      // CREDIT-FREES-1: the lines that become due, as the void shows them.
      const dueLines = (
        review.input.arguments as { readonly dueLines?: readonly string[] }
      ).dueLines;
      const freed = dueLines?.length
        ? await dueOfCredit(
            view,
            gateways,
            operation.operationId,
            company ?? '',
            dueLines,
          )
        : null;
      const credit = await creditUse(
        view,
        gateways,
        binding,
        selection.surfaces,
        operation.operationId,
        company ?? '',
        review.input,
        review.otherCreditNamed === true,
      );
      return renderConfirmationTransition(
        selection.selected,
        operation,
        {
          ...credit?.fields,
          operationId: operation.operationId,
          recordId: submission.recordId ?? '',
          idempotencyKey: changed
            ? randomUUID()
            : (submission.idempotencyKey ?? randomUUID()),
          // The chosen credit rides along so a changed review returns to
          // it; the confirmation itself posts only the grant-bound input.
          ...(application
            ? { [TARGET_ISSUE_SOURCE_FIELD]: application.source }
            : {}),
          // So does the picked cash account: a changed review keeps it.
          ...(submission[CASH_ACCOUNT_FIELD]
            ? { [CASH_ACCOUNT_FIELD]: submission[CASH_ACCOUNT_FIELD] }
            : {}),
          ...(submission[SPREAD_END_FIELD]
            ? { [SPREAD_END_FIELD]: submission[SPREAD_END_FIELD] }
            : {}),
          // And the answer about what a credit takes back whole.
          ...(creditAgainOf(submission)
            ? { [VOID_AGAIN_FIELD]: creditAgainOf(submission)! }
            : {}),
        },
        grant,
        requestUrl,
        credit
          ? { ...review, summary: `${review.summary} ${credit.words}` }
          : review,
        changed,
        [
          note,
          await heldWarning(operation.operationId),
          await stoppedOfDraft(company),
        ]
          .filter(Boolean)
          .join(' ') || undefined,
        freed ? voidDueHtml(freed) : '',
        await arrivalFields(),
      );
    } catch (error) {
      // CREDIT-FREES-1: the question a void asks too, before any yes.
      if (error instanceof CreditAgainChoiceNeeded)
        return renderVoidQuestion(
          selection.selected,
          operation,
          submission,
          requestUrl,
          voidQuestionHtml({
            due: await dueOfCredit(
              view,
              gateways,
              operation.operationId,
              company ?? '',
              error.lineIds,
              error.invoiceId,
            ),
            reason: '',
            again: null,
            problem: null,
            credit: { earlier: error.earlier },
          }),
          'Nothing is issued yet.',
        );
      // MONEY-TO-BANK-1: several cash accounts could take this. The person
      // picks one; the review then names it before anything is posted.
      if (error instanceof CashAccountChoiceNeeded)
        return renderCashAccountChoice(
          selection.selected,
          operation,
          {
            operationId: operation.operationId,
            recordId: submission.recordId ?? '',
            idempotencyKey: changed
              ? randomUUID()
              : (submission.idempotencyKey ?? randomUUID()),
            ...(application
              ? { [TARGET_ISSUE_SOURCE_FIELD]: application.source }
              : {}),
          },
          requestUrl,
          error.choices,
        );
      // PREPAID-SPREAD-1: nothing is due; the person may end one bill early.
      if (error instanceof SpreadEndChoiceNeeded)
        return renderSpreadEndChoice(
          selection.selected,
          operation,
          submission.recordId ?? '',
          requestUrl,
          error.choices,
        );
      const guidance = issueAccountGuidance(error);
      if (guidance)
        return {
          statusCode: 422,
          html: `<main role="alert"><h1>Account setup needed</h1><p>${escapeHtml(guidance)}</p></main>`,
        };
      if (error instanceof ReceiptCostRefusal) {
        const cost = error.cost;
        const detail = cost
          ? '<p>The saved ' +
            (cost.lines === 1
              ? 'line matches '
              : cost.lines + ' lines match ') +
            escapeHtml(cost.currency) +
            ' ' +
            escapeHtml(cost.amount) +
            ' of receipt cost. Check the supplier and order separately.</p>'
          : '';
        return {
          statusCode: 422,
          html:
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">' +
            `<title>Bill remains a draft · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head>` +
            '<body class="standalone"><main class="standalone__card" role="alert"><h1>Bill remains a draft</h1>' +
            detail +
            '<p>Received stock cannot be charged to expense again. Posting against the receipt is unavailable. Nothing was posted.</p>' +
            // OWNER-PURCHASE-2: the draft's own page names the differences.
            '<p>A bill can be issued only for all of an arrival that is not billed yet, at the quantity and price received, with the same supplier, order line, unit and currency. The bill page compares one line at a time with the order, the receipt and the other issued bills you may read. A price difference cannot be posted: no account has been chosen for it.</p>' +
            '<p><a href="' +
            escapeHtml(backHere(requestUrl)) +
            '">Back to the bill</a></p></main></body></html>',
        };
      }
      if (
        targetIssue &&
        offered &&
        error instanceof Error &&
        TARGET_ISSUE_SOURCE_REFUSALS.has(error.message)
      )
        return renderTargetIssueSourceChoice(
          selection.selected,
          operation,
          submission,
          requestUrl,
          entityLabel(targetIssue.list.surface),
          offered,
          changed,
          'That credit cannot pay this in full now. Choose another.',
        );
      if (
        error instanceof Error &&
        /^(?:openItem(?:Post)?|ledger|tax)\.[a-zA-Z]+$/u.test(error.message) &&
        !/unavailable/iu.test(error.message)
      ) {
        // What stopped it speaks first; a stage it bills in is added to it.
        const why = await stoppedOfDraft(company);
        return {
          statusCode: 422,
          html: `<main role="alert"><h1>Issue unavailable</h1><p>${escapeHtml(refusalSentence(error) ?? 'It was refused, and nothing was issued. Open the document again to see how it stands.')}</p>${why ? `<p data-bill-stop>${escapeHtml(why)}</p>` : ''}</main>`,
        };
      }
      // UI-GAPS-1: a review the provider refused in words says those words.
      const plainSentence = plainRefusalSentence(error);
      if (plainSentence)
        return {
          statusCode: 422,
          html: plainRefusalPage(`${operation.label}: not done`, plainSentence),
        };
      // LEDGER-ENTRIES-1: this person had the review and said yes; in between
      // somebody else issued it (an action that bills and issues, say).
      if (
        changed &&
        error instanceof Error &&
        error.message === 'openItem.unavailable'
      )
        return (
          (await changedMeanwhile(undefined)) ?? {
            statusCode: 422,
            html: plainRefusalPage(
              `${operation.label}: not done`,
              'This changed while you confirmed it, so nothing was done here. Somebody else may have issued it just now. Open it again to see how it stands; if it is still a draft, try again.',
              backHere(requestUrl),
            ),
          }
        );
      return reviewRefused(error);
    }
  };
  // LINKED-STEP S1 (A6): a move that also does a linked step is reviewed by
  // prepareMoveReview, never by prepareIssueConfirmation (which serves
  // registered capability operations only); confirm posts the reviewed token.
  const linked = moveDeclaresLinkedStep(view, operation.operationId);
  // OWNER-REPAIR-1: a move that needs an approval is asked for where it is
  // pressed. Asking stores a request and moves nothing; who may decide it, and
  // that the asker may not, is the approval service's rule, not this page's.
  // ONE-DOOR-1: a move that also does a linked step is asked for the same way.
  const approvalMove =
    (!issue || linked) && !boardOperation && gateways.recordApprovals
      ? moveNeedingApproval(view, operation.operationId)
      : undefined;
  // LOST-UNIT-1B: an action that asks opens its fields first. One that waits
  // for an approval is asked for with its values by the approval's own page.
  const asks =
    operation.transition && !approvalMove
      ? askedFields(view, operation.inputFields, stepFieldLabels(view))
      : null;
  const questions = () =>
    asks
      ? moveQuestions(asks, operation, submission, backHere(requestUrl))
      : '';
  if (
    asks &&
    typeof submission.confirmationGrant !== 'string' &&
    !wasAsked(asks, submission)
  )
    return {
      statusCode: 200,
      html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-move-questions><h1>${escapeHtml(operation.label)}</h1>${questions()}</main></body></html>`,
    };
  const approvalCompany = approvalMove
    ? (legalEntitySelectionForSurface(
        binding,
        new URL(requestUrl, 'http://surface-runtime.local'),
      )[0] ?? null)
    : null;
  const targetLabel = (entityId: string) => {
    const surface = selection.surfaces.find((candidate) => {
      try {
        return (
          readCompiledSurfaceDataBinding(view, candidate).query
            .sourceEntityId === entityId
        );
      } catch {
        return false;
      }
    });
    return surface ? entityLabel(surface) : 'linked record';
  };
  /** Stores the request; `confirm`: go on, one for this version exists. */
  const askApproval = async (
    asked: SurfaceOperationInput,
  ): Promise<SurfaceRuntimeResponse | 'confirm'> => {
    let step: MoveApprovalStep = 'asked';
    try {
      await gateways.recordApprovals!.submit(
        view,
        operation.operationId,
        asked as Readonly<
          Record<string, RuntimeViewContract.ImmutableJsonValue>
        >,
        approvalCompany,
        // STEPS-2: what the list drafts, as this person's own page reads it.
        stepDraftPages(
          view,
          selection.surfaces,
          gateways,
          approvalCompany ?? '',
          targetLabel,
        ).describe,
      );
    } catch (error) {
      const ref = operationMessageRef(error);
      // This version is already asked for or approved, perhaps by someone
      // whose request this person is not shown: go on to the confirmation,
      // which moves nothing without a usable approval.
      // APPROVE-BY-AMOUNT-1: the amount changed since the page: nobody is asked.
      if (ref.subject === MOVE_APPROVAL_NOT_NEEDED) return 'confirm';
      if (ref.subject === MOVE_APPROVAL_AMOUNT_UNKNOWN)
        return renderMoveApproval(
          selection.selected,
          operation,
          submission,
          requestUrl,
          'amountUnknown',
        );
      if (ref.subject !== MOVE_APPROVAL_ALREADY_REQUESTED)
        return renderApplicationDiagnostic(
          ref.code === 'OPERATION_PERMISSION_DENIED' ? 403 : 422,
          ref,
          error,
        );
      if (operation.confirmation === 'humanRequired') return 'confirm';
      step = 'unusable';
    }
    return renderMoveApproval(
      selection.selected,
      operation,
      submission,
      requestUrl,
      step,
    );
  };
  /** What this person's requests for this record say, newest open one first. */
  const approvalStep = async (): Promise<{
    readonly step: MoveApprovalStep | null;
    readonly declined: string | null;
  }> => {
    // APPROVE-BY-AMOUNT-1: asked of the record as it is now. A small amount goes
    // on to the ordinary confirmation, where the press asks once more.
    const needed = approvalMove!.byAmount
      ? await gateways.recordApprovals!.stepsNeeded?.(
          view,
          operation.operationId,
          submission.recordId ?? '',
          approvalCompany,
        )
      : undefined;
    if (needed === 0) return { step: null, declined: null };
    if (needed === null) return { step: 'amountUnknown', declined: null };
    let declined: string | null = null;
    const step = await gateways
      .recordApprovals!.history(view, {
        entityId: approvalMove!.entityId,
        recordId: submission.recordId ?? '',
        companyId: approvalCompany,
      })
      .then((requests): MoveApprovalStep | null => {
        const own = requests.filter(
          (request) => request.operationId === operation.operationId,
        );
        // Oldest first. Which version each is for is not shown here, so
        // the newest open one decides what the page says: an old approval
        // never hides a newer request. An approval goes on to the ordinary
        // confirmation, which uses it only if it is for this version.
        const open = openApproval(own);
        if (open) return open.status === 'APPROVED' ? null : 'waiting';
        const last = own.at(-1);
        if (last?.status === 'DECLINED') declined = last.decisionReason ?? '';
        return 'ask';
      })
      // Unread requests: the ordinary confirmation, which still refuses.
      .catch(() => null);
    return { step, declined };
  };
  // BILLED-STANDS-1: a move that closes work billed in part asks first, on a
  // page of its own; the answer goes along with the yes.
  let restYes: BilledRestYes | undefined;
  if (operation.transition && !submission.confirmationGrant) {
    const rest = await restBeforeMove(
      view,
      gateways.unbilledLines,
      operation.operationId,
      submission.recordId,
      legalEntitySelectionForSurface(
        binding,
        new URL(requestUrl, 'http://surface-runtime.local'),
      )[0],
    );
    if (rest.status === 'open') {
      restYes =
        submission[REST_SEEN_FIELD] === rest.seen
          ? (typedRestOf(submission) ?? undefined)
          : undefined;
      if (!restYes)
        return {
          statusCode: 200,
          html: restQuestion(operation.label, submission, requestUrl, rest),
        };
    }
  }
  /** RECORD-FOLLOWS-1: what the confirmation will do to records that follow,
   * read with everything else; the words of a refusal; or null. */
  const followsBefore = async (
    asked: SurfaceOperationInput,
    grant: string | null,
  ) => {
    try {
      return await gateways.operationGateway.previewFollows(
        view,
        semanticOperationRequestFor(operation, asked, grant, randomUUID()),
        gateways.operationMediation.issueInvocation(view, 'UI'),
      );
    } catch (error) {
      // Any other refusal is the confirmation's own, and is said there.
      return error instanceof RecordFollowsRefusal
        ? plainRefusalSentence(error)
        : null;
    }
  };
  const showMoveReview = async (
    note?: string,
    moveArguments?: Readonly<
      Record<string, RuntimeViewContract.ImmutableJsonValue>
    >,
    /** DELIVER-UNIT-1: which step the booking or its stock refused. */
    refusedAt?: ReturnType<typeof linkedStepEngineRefusal>,
    /** When its units really left or came back: already read, or as typed. */
    stated?: StatedMoment,
  ) => {
    const company = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    )[0];
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const ownMove = catalog.find(
      (op) => op.operationId === operation.operationId,
    )?.effect;
    const ownSteps =
      ownMove?.kind === 'transitionStateEffect'
        ? (ownMove.linkedSteps ?? [])
        : [];
    const zone =
      (await gateways.pressTold?.zoneOf(view, company ?? null)) ?? null;
    // STEPS-1 (c): the drafts of the engine actions, read in the rehearsal.
    const drafts = stepDraftPages(
      view,
      selection.surfaces,
      gateways,
      company ?? '',
      targetLabel,
      new Set(ownSteps.flatMap(({ rule, stepId }) => (rule ? [stepId] : []))),
      new Set(
        ownSteps.flatMap(({ madeBy, setField, stepId }) =>
          madeBy || setField ? [] : [stepId],
        ),
      ),
    );
    const reviewAt = (at: StatedMoment | undefined) =>
      gateways.operationGateway.prepareMoveReview(
        view,
        gateways.operationMediation.issueInvocation(view, 'UI'),
        operation.operationId,
        submission.recordId ?? '',
        company ?? '',
        moveArguments,
        drafts.describe,
        at,
        restYes,
      );
    try {
      let prepared = await reviewAt(stated);
      // DELIVER-UNIT-1: a typed time is read in the calendar the review names.
      const timed = prepared.review.lines.find(({ moment }) => moment);
      const when = timed && {
        operation:
          timed.operation === 'return'
            ? ('return' as const)
            : ('start' as const),
        zone: timed.moment!.zone,
        at: (submission[WHEN_AT] ?? '').trim(),
        offset: (submission[WHEN_OFFSET] ?? '').trim(),
        note: (submission[WHEN_NOTE] ?? '').trim(),
        lateDays: timed.moment!.lateDays,
        problem: '',
      };
      if (when && !when.at && when.note)
        when.problem =
          'The note goes with an earlier time. Enter that time too, or empty the note.';
      if (when?.at && !stated) {
        const read = resolveWhen(when.at, when.offset, when.zone);
        if (read.kind === 'problem') when.problem = read.problem;
        else if (read.kind === 'value') {
          const at = new Date(read.instant).toISOString();
          if (!when.note && Date.parse(at) < Date.parse(timed!.moment!.now))
            when.problem = LATE_RECORD_NOTE;
          else prepared = await reviewAt({ at, reason: when.note || null });
        }
      }
      // A role that takes no earlier time is not asked for one.
      const asked = when && when.lateDays !== null ? when : undefined;
      const whenForm = asked
        ? statedTimeForm(submission, requestUrl, asked)
        : '';
      // STEPS-1 (c): the action's own rule refused in the rehearsal: its words.
      if (prepared.review.stopped) {
        const words =
          companyRuleStop(prepared.review.stopped) ??
          moveRefusalOf(prepared.review.stopped)?.message ??
          plainRefusalSentence(prepared.review.stopped);
        if (!words) throw prepared.review.stopped;
        return {
          statusCode: 422,
          html: `<main role="alert" data-linked-step="refused"><h1>${escapeHtml(operation.label)} unavailable</h1><p>${escapeHtml(words)}</p></main>`,
        };
      }
      // Note §4: the line names B (its display name, under the viewer's own
      // read), the unit and who will be recorded.
      const names = await Promise.all(
        prepared.review.lines.map(async (line) => {
          const step = catalog.find(
            (op) => op.operationId === line.operationId,
          );
          const resource =
            step && 'booking' in step && step.booking
              ? (step.booking as { resourceEntity?: unknown }).resourceEntity
              : undefined;
          const own = catalog.find(
            (op) => op.operationId === operation.operationId,
          );
          const sourceEntity =
            own?.effect.kind === 'transitionStateEffect'
              ? own.effect.entity.targetId
              : null;
          // DELIVER-UNIT-1: the item and both places by name, each under the
          // person's own read of it, as the booking's own button shows them.
          const nameOf = async (of: UnitStockRecord) => {
            const get = registeredSemanticQueryFromPinnedView(view, of.queryId);
            return get
              ? await recordTitle(
                  view,
                  get,
                  of.recordId,
                  company ?? null,
                  gateways.queryGateway.invoke.bind(gateways.queryGateway),
                  (fieldId) => isTextField(view, fieldId),
                ).catch(() => null)
              : null;
          };
          const stock = line.stock && {
            item: await nameOf(line.stock.item),
            from: await nameOf(line.stock.from),
            to: await nameOf(line.stock.to),
          };
          const kept = line.kept && {
            state: keptWords(view, line.kept),
            heldBy: await Promise.all(
              line.kept.heldBy.map(async ({ entityId, recordId }) => {
                const name =
                  recordId &&
                  (await recordDisplayName(
                    view,
                    selection.surfaces,
                    gateways,
                    entityId,
                    recordId,
                    company ?? '',
                  ));
                return name ? `${targetLabel(entityId)} ${name}` : null;
              }),
            ),
          };
          const leaves = await Promise.all(
            (line.leaves ?? []).map(({ entityId, recordId }) =>
              recordDisplayName(
                view,
                selection.surfaces,
                gateways,
                entityId,
                recordId,
                company ?? '',
              ),
            ),
          );
          // EXCHANGE-ASKS-1: a hand-over by another record says it too.
          const unsigned =
            line.outcome === 'handOver' && line.targetRecordId
              ? await unsignedSentence(
                  view,
                  gateways.documents,
                  gateways.receiptRootKids ?? [],
                  {
                    entityId: line.targetEntityId,
                    recordId: line.targetRecordId,
                    companyId: company ?? null,
                  },
                ).catch(
                  () =>
                    'whether it is signed could not be read just now. Look at its page first.',
                )
              : null;
          return {
            ...(unsigned ? { unsigned } : {}),
            ...(leaves.length ? { leaves } : {}),
            ...(line.opening
              ? { opens: resourceLabel(view, line.opening.entityId) }
              : {}),
            ...(stock ? { stock } : {}),
            ...(kept ? { kept } : {}),
            zone,
            unitRole:
              typeof resource === 'string'
                ? targetLabel(resource)
                    .replace(/^linked record$/u, 'unit')
                    .toLowerCase()
                : 'unit',
            source: (sourceEntity
              ? targetLabel(sourceEntity)
              : 'record'
            ).toLowerCase(),
            move: operation.label.toLowerCase(),
            step: (step && 'label' in step && typeof step.label === 'string'
              ? step.label
              : 'hand over'
            ).toLowerCase(),
            target: targetLabel(line.targetEntityId),
            targetName: line.targetRecordId
              ? await recordDisplayName(
                  view,
                  selection.surfaces,
                  gateways,
                  line.targetEntityId,
                  line.targetRecordId,
                  company ?? '',
                )
              : null,
            unitName:
              typeof resource === 'string' && line.resourceRecordId
                ? await recordDisplayName(
                    view,
                    selection.surfaces,
                    gateways,
                    resource,
                    line.resourceRecordId,
                    company ?? '',
                  )
                : null,
          };
        }),
      );
      // BATCH-266: a return refused because the unit is recorded as down
      // later than the time given; the engine's code does not say so.
      const downAfter = await Promise.all(
        prepared.review.lines.map(async (line) => {
          const code =
            line.stepId === refusedAt?.stepId
              ? refusedAt.engineCode
              : line.engineCode;
          const step = catalog.find(
            (op) => op.operationId === line.operationId,
          );
          const role = step && linkableBooking(step as never);
          if (
            code !== 'booking.inconsistentTimeline' ||
            line.operation !== 'return' ||
            !line.moment?.stated ||
            !line.targetRecordId ||
            !role
          )
            return null;
          const live = await ownerLive(
            view,
            line.targetEntityId,
            line.targetRecordId,
            company ?? null,
            (...asked) => gateways.queryGateway.invoke(...asked),
          ).catch(() => null);
          return returnProblem(
            live?.pauses?.find(({ slotId }) => slotId === role.slotId),
            line.moment.stated,
            live?.zone ?? null,
          );
        }),
      );
      // DELIVER-UNIT-1: a refusal of the booking or its stock, with the names.
      const saidBy = (at: number, code: string): string | null => {
        const down = downAfter[at];
        if (down) return `${down} Nothing was changed.`;
        const line = prepared.review.lines[at]!;
        const step = catalog.find((op) => op.operationId === line.operationId);
        const own = names[at]!;
        return step && linkableBooking(step as never)?.stockOperationId
          ? (bookingRefusal(
              code,
              line.operation ?? 'start',
              {
                unit: own.unitName ?? 'The unit',
                owner: own.target.toLowerCase(),
                role: own.unitRole,
                zone: null,
                pinnedDeadline: null,
                verb: line.operation === 'return' ? 'return' : 'hand over',
                states: null,
              },
              Date.now(),
            )?.sentence ?? null)
          : null;
      };
      const refusedLine = prepared.review.lines.findIndex(
        ({ stepId }) => stepId === refusedAt?.stepId,
      );
      if (refusedAt && refusedLine >= 0)
        note = saidBy(refusedLine, refusedAt.engineCode) ?? note;
      // LINKED-STEP-MOVE: a move step's line names B, its move and states.
      const moveNames = await Promise.all(
        (prepared.review.moveLines ?? []).map(async (line) => {
          const step = catalog.find(
            (op) => op.operationId === line.operationId,
          );
          return {
            step:
              step && 'label' in step && typeof step.label === 'string'
                ? step.label
                : 'Move',
            target: targetLabel(line.targetEntityId),
            targetName: line.targetRecordId
              ? await recordDisplayName(
                  view,
                  selection.surfaces,
                  gateways,
                  line.targetEntityId,
                  line.targetRecordId,
                  company ?? '',
                )
              : null,
            state: (stateId: string | null | undefined) =>
              stateLabelFromId(stateId, line.targetEntityId),
            heldBy: await Promise.all(
              (line.heldBy ?? []).map(async (holder) => {
                const name = holder.recordId
                  ? await recordDisplayName(
                      view,
                      selection.surfaces,
                      gateways,
                      holder.entityId,
                      holder.recordId,
                      company ?? '',
                    )
                  : null;
                return name ? `${targetLabel(holder.entityId)} ${name}` : null;
              }),
            ),
          };
        }),
      );
      // STEPS-1 (c): an engine action's line, in the words of its button.
      const actionLines = prepared.review.actionLines ?? [];
      const ownEntity = catalog.find(
        (op) => op.operationId === operation.operationId,
      )?.effect;
      const stepNameOf = (operationId: string) =>
        catalog.find((op) => op.operationId === operationId)?.label ??
        'This step';
      const kindOf = (line: (typeof actionLines)[number]) =>
        // LOST-UNIT-1B: what one button does differs by its step.
        ownSteps.find(({ stepId }) => stepId === line.stepId)?.acts ??
        actionKind(
          {
            ...line,
            operationKind: 'action',
            time: 'confirmation',
            whenLinkEmpty: 'stop',
          },
          catalog,
          (
            view.projections.surface.payload as {
              readonly documentGenerations?: unknown;
            }
          ).documentGenerations,
        );
      // LOST-UNIT-1B: a note names a record by its ID; the page says its name to
      // who may open it, and only that there is one to anybody else.
      const withNames = async (
        line: (typeof actionLines)[number],
      ): Promise<(typeof actionLines)[number]> => {
        const names = async (text: string): Promise<string> => {
          let said = text;
          for (const [token, entityId, recordId] of text.matchAll(
            /\u2039(\S+) ([0-9a-f-]{36})\u203a/gu,
          )) {
            const name = await recordDisplayName(
              view,
              selection.surfaces,
              gateways,
              entityId!,
              recordId!,
              company ?? '',
            );
            said = said.replace(
              token,
              name
                ? `${targetLabel(entityId!)} ${name}`
                : `a ${targetLabel(entityId!).toLowerCase()} that is not shown to you`,
            );
          }
          return said;
        };
        const refusal = line.refusal;
        if (refusal instanceof Error && refusal.name === 'StepNothingToPost')
          refusal.message = await names(refusal.message);
        return line.notes
          ? { ...line, notes: await Promise.all(line.notes.map(names)) }
          : line;
      };
      /** LOST-UNIT-2: the roles that may do the whole of this press. */
      const whoMay = (needs: readonly string[] = []) =>
        company
          ? gateways.pressTold
              ?.rolesFor(view, company, [
                operation.operationId,
                ...ownSteps.flatMap(({ acts, operationId }) =>
                  acts === 'takeBack' ? [] : [operationId],
                ),
                ...needs,
              ])
              .catch(() => undefined)
          : undefined;
      const actionTexts = await Promise.all(
        actionLines.map(async (line) => {
          const step = catalog.find(
            (op) => op.operationId === line.operationId,
          );
          const kind = kindOf(line);
          const typeLabel = targetLabel(line.targetEntityId);
          const own =
            ownEntity?.kind === 'transitionStateEffect' &&
            ownEntity.entity.targetId === line.targetEntityId;
          const name =
            own || !line.targetRecordId
              ? null
              : await recordDisplayName(
                  view,
                  selection.surfaces,
                  gateways,
                  line.targetEntityId,
                  line.targetRecordId,
                  company ?? '',
                );
          // LOST-UNIT-2: which button of an undo was refused, and who may do
          // the whole of it, by role.
          const refusedId =
            line.refusal instanceof Error &&
            line.refusal.name === 'SemanticOperationPolicyDeniedError'
              ? String(
                  (line.refusal as Error & { operationId?: unknown })
                    .operationId,
                )
              : null;
          const refused =
            line.needs && refusedId
              ? catalog.find((op) => op.operationId === refusedId)
              : undefined;
          const refusedOn =
            refused?.readBackQueryId &&
            registeredSemanticQueryFromPinnedView(view, refused.readBackQueryId)
              ?.sourceEntityId;
          const forRight =
            line.outcome === 'permission' ||
            plainRefusalSentence(line.refusal) === COSTS_NOT_SEEN;
          const roles = forRight ? await whoMay(line.needs) : undefined;
          const said = stepActionLine(await withNames(line), {
            ...(refused
              ? {
                  denied: `“${refused.label ?? 'a button'}”${refusedOn ? ` on ${targetLabel(refusedOn).toLowerCase()}` : ''}`,
                }
              : {}),
            kind: kind ?? 'makeRecord',
            zone,
            step: step?.label ?? 'A step',
            target: own
              ? `this ${typeLabel.toLowerCase()}`
              : name
                ? `${typeLabel} ${name}`
                : line.madeBy
                  ? `the ${typeLabel.toLowerCase()} it makes`
                  : `a ${typeLabel.toLowerCase()} you cannot see`,
            made: drafts.made.get(line.stepId) ?? null,
            typeLabel,
            ...(actionLines.some(
              ({ madeBy, sets, targetEntityId }) =>
                !sets &&
                (madeBy === line.stepId ||
                  // The time stands on the invoice the lines' step issues.
                  (!!madeBy &&
                    targetEntityId ===
                      ownSteps.find(({ stepId }) => stepId === line.stepId)
                        ?.makes)),
            )
              ? { postedAfter: true as const }
              : {}),
            ...(ownEntity?.kind === 'transitionStateEffect'
              ? {
                  press: {
                    action: operation.label,
                    record: targetLabel(
                      ownEntity.entity.targetId,
                    ).toLowerCase(),
                    // Asked only where a refusal may name them.
                    instead:
                      line.outcome === 'run'
                        ? []
                        : await actionsWithout(
                            view,
                            gateways,
                            company ?? '',
                            catalog,
                            operation.operationId,
                            line.operationId,
                            actionLines.flatMap((one) => {
                              const leaves = LEFT_UNDONE[kindOf(one) ?? ''];
                              return leaves
                                ? [{ operationId: one.operationId, leaves }]
                                : [];
                            }),
                          ),
                  },
                }
              : {}),
            ...(line.madeBy
              ? {
                  inList: {
                    maker: stepNameOf(
                      actionLines.find(({ stepId }) => stepId === line.madeBy)
                        ?.operationId ?? '',
                    ),
                    dated: actionLines.some(
                      ({ madeBy, sets }) =>
                        madeBy === line.madeBy && sets !== undefined,
                    ),
                  },
                }
              : {}),
            ...(kind === 'setField'
              ? { sets: setFieldNames(line, catalog, stepFieldLabels(view)) }
              : {}),
          });
          return roles ? `${said} ${rolesWords(roles, operation.label)}` : said;
        }),
      );
      const summary = linkedStepSummary(
        prepared.review,
        (line) => {
          const at = prepared.review.lines.indexOf(line);
          const refused = line.engineCode && saidBy(at, line.engineCode);
          return { ...names[at]!, ...(refused ? { refused } : {}) };
        },
        (line) => moveNames[(prepared.review.moveLines ?? []).indexOf(line)]!,
        (line) => actionTexts[actionLines.indexOf(line)]!,
      );
      // DELIVER-UNIT-1: a Return done here may open a record, as by hand.
      const opens = opensSentence(
        view,
        prepared.review.lines.flatMap(({ outcome, operationId }) =>
          outcome === 'return' ? [operationId] : [],
        ),
        (entityId) => resourceLabel(view, entityId),
      );
      // COMPANY-RULES-1: the rules first, and what stands from before.
      const raised =
        ownMove?.kind === 'transitionStateEffect'
          ? await raisedWords(
              view,
              selection.surfaces,
              gateways,
              company ?? '',
              {
                entityId: ownMove.entity.targetId,
                recordId: submission.recordId ?? '',
              },
              prepared.review.raised ?? [],
              targetLabel,
              stepNameOf,
            )
          : [];
      const text = [
        note,
        ruleSentences(
          prepared.review,
          ownSteps.map((step) => ({
            stepId: step.stepId,
            label: stepNameOf(step.operationId),
            rule: step.rule,
          })),
          raised,
        ),
        summary.text,
        [...prepared.review.lines, ...(prepared.review.moveLines ?? [])].some(
          ({ outcome }) => outcome === 'permission',
        )
          ? await whoMay()?.then(
              (roles) => roles && rolesWords(roles, operation.label),
            )
          : '',
        opens && summary.confirmable ? opens : '',
      ]
        .filter(Boolean)
        .join(' ');
      const standing = raised
        .flatMap(({ href, record }) =>
          href && record
            ? [
                `<p data-rule-raised><a class="secondary-action" href="${escapeHtml(href)}">Open ${escapeHtml(record)}</a></p>`,
              ]
            : [],
        )
        .join('');
      // ONE-DOOR-1: the action itself needs an approval and none covers the
      // record and its step as they are: asked for here, never confirmed.
      // STEPS-2: whoever asks for an approval of figures, or uses one, reads
      // until when it holds.
      const day = approvalMove
        ? actionLines.find(({ figures }) => figures?.day)?.figures?.day
        : null;
      const until = [text, ...(day ? [approvalDayWords(day)] : [])].join(' ');
      if (prepared.review.needsApproval && approvalMove) {
        const { step, declined } = await approvalStep();
        return renderMoveApproval(
          selection.selected,
          operation,
          submission,
          requestUrl,
          step ?? 'unusable',
          declined,
          until,
          await heldWarning(operation.operationId),
          drafts.html() + stepFiguresHtml(actionLines, stepNameOf, reviewPairs),
        );
      }
      if (!prepared.grant || !summary.confirmable)
        return (
          (await changedMeanwhile(undefined, true)) ?? {
            statusCode: 422,
            html: `<main role="alert" data-linked-step="refused"><h1>${escapeHtml(operation.label)} unavailable</h1><p>${escapeHtml(text)}</p>${whenForm}${questions()}</main>`,
          }
        );
      // A time that cannot be used is put right before there is a yes.
      if (when?.problem)
        return {
          statusCode: 422,
          html: `<main data-linked-step="time"><h1>${escapeHtml(operation.label)}</h1>${whenForm}</main>`,
        };
      const follows = await followsBefore(prepared.input ?? {}, prepared.grant);
      if (typeof follows === 'string')
        return {
          statusCode: 422,
          html: plainRefusalPage(`${operation.label}: not done`, follows),
        };
      return renderConfirmationTransition(
        selection.selected,
        operation,
        {
          // One form with the time: what the page posted goes along with it.
          ...(asked ? withoutStatedTime(submission) : {}),
          operationId: operation.operationId,
          recordId: submission.recordId ?? '',
          idempotencyKey: note
            ? randomUUID()
            : (submission.idempotencyKey ?? randomUUID()),
        },
        prepared.grant,
        requestUrl,
        { input: prepared.input ?? {}, summary: until, columns: [], rows: [] },
        false,
        await heldWarning(
          operation.operationId,
          (prepared.review.linkedSteps ?? []).flatMap((entry) =>
            runsStep(entry) ? [] : [entry.stepId],
          ),
        ),
        standing +
          drafts.html() +
          stepFiguresHtml(actionLines, stepNameOf, reviewPairs),
        (asked ? statedTimeFields(asked) : '') +
          (await stillToComeFields(operation.operationId)) +
          (follows ? followsFields(follows.sentences, follows.digest) : ''),
      );
    } catch (error) {
      return reviewRefused(error);
    }
  };
  let input: SurfaceOperationInput;
  if (issue) {
    if (!submission.confirmationGrant) {
      if (!linked) return showIssue();
      if (approvalMove && submission[ASK_APPROVAL_FIELD] === 'yes') {
        const asked = await askApproval({
          recordId: submission.recordId ?? '',
          expectedRevision: Number(submission.expectedRevision),
        });
        if (asked !== 'confirm') return asked;
      }
      // A move with argument fields carries the values the page posted into
      // the reviewed input (the token binds them; admission keeps them off
      // the link the step follows).
      let moveArguments:
        | Readonly<Record<string, RuntimeViewContract.ImmutableJsonValue>>
        | undefined;
      if (asks) moveArguments = askedArguments(asks, submission);
      else if (operation.inputFields?.length) {
        try {
          const [company] = legalEntitySelectionForSurface(
            binding,
            new URL(requestUrl, 'http://surface-runtime.local'),
          );
          moveArguments = linkedMoveArguments(
            fieldInput(
              selection.selected,
              operation,
              intent,
              submission,
              dateTimeBindings(view.projections.surface.payload),
              company,
            ),
            operation.inputFields,
          );
        } catch (error) {
          if (error instanceof InvalidSurfaceSubmissionError)
            return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
          throw error;
        }
      }
      return showMoveReview(undefined, moveArguments);
    }
    try {
      // TASKS-SURVIVE-2: a stored (`g2.`) grant is read before its input.
      await gateways.operationMediation.resolveConfirmationGrant(
        view,
        submission.confirmationGrant,
      );
      input = gateways.operationMediation.reviewedInput(
        view,
        operation.operationId,
        submission.recordId ?? '',
        submission.confirmationGrant,
      );
    } catch (error) {
      if (reviewExpired(error))
        return renderReviewExpired(
          selection.selected,
          operation,
          submission,
          requestUrl,
        );
      return operationDiagnostic('OPERATION_CONFIRMATION_REQUIRED', 422);
    }
    restYes = billedRestYes(input[BILLED_REST]) ?? undefined;
    // DELIVER-UNIT-1: a time that is typed is never dropped: Confirm does what
    // was reviewed only when that is what the page still says.
    const asked = linked && unreviewedTime(submission, input.linkedSteps);
    if (asked)
      return showMoveReview(
        asked === 'typed'
          ? 'Nothing was confirmed yet: the time you entered had not been checked. It is used below; check it and confirm again.'
          : undefined,
        moveArgumentsOf(input),
      );
  } else {
    try {
      input = operationInput(
        selection.selected,
        operation,
        intent,
        submission,
        legalEntitySelectionForSurface(
          binding,
          new URL(requestUrl, 'http://surface-runtime.local'),
        ),
        dateTimeBindings(view.projections.surface.payload),
      );
    } catch (error) {
      if (error instanceof InvalidSurfaceSubmissionError) {
        return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
      }
      throw error;
    }
  }
  // LOST-UNIT-1B: what an action without steps asked goes with it.
  if (asks && !linked) {
    const given = askedArguments(asks, submission);
    if (Object.keys(given).length) input = { ...input, arguments: given };
  }
  // UX-FORM-QUIET: a required text field left blank on create is refused
  // beside the field before anything is invoked; the provider refuses the same
  // input by name for every other caller (validateMutationInput).
  const blankRequired =
    selection.selected.surfaceRole === 'form' && intent === 'create'
      ? blankRequiredTextRefusal(operation, input)
      : null;
  if (blankRequired) {
    const page = await renderSurfaceRuntimeWithData(
      view,
      requestUrl,
      gateways,
      { validation: blankRequired },
    );
    return { ...page, statusCode: 422 };
  }
  // LINK-START-1: a link that is only suggested is shown before it is saved.
  const suggested =
    selection.selected.surfaceRole === 'form' && intent === 'create'
      ? await suggestionsFor(
          view,
          gateways,
          selection,
          binding,
          operation,
          input,
          submission,
        )
      : null;
  if (suggested) {
    const page = await renderSurfaceRuntimeWithData(
      view,
      requestUrl,
      gateways,
      { validation: suggested },
    );
    return { ...page, statusCode: 422 };
  }
  if (approvalMove && typeof submission.confirmationGrant !== 'string') {
    if (submission[ASK_APPROVAL_FIELD] === 'yes') {
      const asked = await askApproval(input);
      if (asked !== 'confirm') return asked;
    } else {
      const { step, declined } = await approvalStep();
      if (step)
        return renderMoveApproval(
          selection.selected,
          operation,
          submission,
          requestUrl,
          step,
          declined,
          undefined,
          step === 'asked'
            ? undefined
            : await heldWarning(operation.operationId),
        );
    }
  }
  // MONEY-ASKS-1: Void asks why, and shows what becomes due again, line by
  // line, before there is a yes. The yes is to exactly that answer.
  let voidReview: { readonly summary: string; readonly due: string } | null =
    null;
  if (
    intent === 'command' &&
    operation.capabilityId === OPEN_ITEM_VOID_CAPABILITY &&
    typeof submission.confirmationGrant !== 'string'
  ) {
    const [company] = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    if (
      !company ||
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) !== 'eligible'
    )
      return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
    // Unread is never "nothing": the choice is asked all the same.
    const due = gateways.itemVoids
      ? await gateways.itemVoids
          .due(
            view,
            binding.query.sourceEntityId,
            company,
            submission.recordId ?? '',
          )
          .catch(() => ({ status: 'notShown' as const }))
      : { status: 'none' as const };
    const answer = voidArguments(submission);
    if (!answer || (due.status !== 'none' && !answer.again))
      return renderVoidQuestion(
        selection.selected,
        operation,
        submission,
        requestUrl,
        voidQuestionHtml({
          due,
          reason: submission[VOID_REASON_FIELD] ?? '',
          again:
            submission[VOID_AGAIN_FIELD] === 'bill' ||
            submission[VOID_AGAIN_FIELD] === 'notBilled'
              ? submission[VOID_AGAIN_FIELD]
              : null,
          problem: Object.hasOwn(submission, VOID_REASON_FIELD)
            ? VOID_REFUSALS['openItem.voidInput']!
            : null,
        }),
      );
    voidReview = {
      summary: voidAnswerWords(due, answer.reason, answer.again ?? 'bill'),
      due: answer.again === 'notBilled' ? '' : voidDueHtml(due),
    };
  }
  if (
    operation.confirmation === 'humanRequired' &&
    typeof submission.confirmationGrant !== 'string'
  ) {
    try {
      // CREDIT-LIMIT-2: a yes that lets a record through is a yes to the
      // figures it shows, so what stands on the page and what is confirmed are
      // one reading.
      let warned = operation.transition
        ? await heldWarning(operation.operationId)
        : undefined;
      const figures = async () =>
        operation.transition
          ? await gateways.operationGateway.previewCreditFigures(
              view,
              operation.operationId,
              submission.recordId ?? '',
              legalEntitySelectionForSurface(
                binding,
                new URL(requestUrl, 'http://surface-runtime.local'),
              )[0] ?? null,
            )
          : null;
      let credit = await figures();
      for (
        let turn = 0;
        turn < 3 && credit?.sentence && !warned?.includes(credit.sentence);
        turn += 1
      ) {
        warned = await heldWarning(operation.operationId);
        credit = await figures();
      }
      if (credit) {
        submission = { ...submission, [FIGURES_SEEN]: credit.seen };
        input = { ...input, [FIGURES_SEEN]: credit.seen };
      }
      const ordinary = gateways.operationMediation.issueOrdinaryGrant(
        view,
        operation.operationId,
        input,
      );
      const follows = await followsBefore(input, ordinary);
      if (typeof follows === 'string')
        return {
          statusCode: 422,
          html: plainRefusalPage(`${operation.label}: not done`, follows),
        };
      const grant = await gateways.operationMediation.renderConfirmationGrant(
        view,
        ordinary,
      );
      return renderConfirmationTransition(
        selection.selected,
        operation,
        submission,
        grant,
        requestUrl,
        voidReview
          ? { input, summary: voidReview.summary, columns: [], rows: [] }
          : undefined,
        false,
        operation.transition
          ? warned
          : operation.intent === 'archive'
            ? await heldWarning(operation.operationId)
            : await operationNotice(operation.operationId),
        voidReview?.due ?? '',
        (operation.transition
          ? await stillToComeFields(operation.operationId)
          : await arrivalFields()) +
          (follows ? followsFields(follows.sentences, follows.digest) : ''),
      );
    } catch {
      // TASKS-SURVIVE-3 (review 2 item 6): the review could not be kept (a
      // stored grant's cap, size or the database): said as such, with what
      // was typed kept for Review again -- never "confirmation required".
      return renderReviewExpired(
        selection.selected,
        operation,
        submission,
        requestUrl,
        'unsaved',
      );
    }
  }

  if (typeof submission.confirmationGrant === 'string') {
    const problem = await keepLotDays().catch(
      () => 'The days could not be saved, so nothing was done. Try again.',
    );
    if (problem !== null)
      return issue && !linked
        ? showIssue(false, undefined, problem)
        : {
            statusCode: 422,
            html: plainRefusalPage(
              `${operation.label}: not done`,
              problem,
              backHere(requestUrl),
            ),
          };
  }

  let result;
  // ROLE-SHARED-1: the company whose own page this is, for a press by a tick.
  const tickCompany = tickCompanyOf(
    {
      entityId: binding.query.sourceEntityId,
      recordId: submission.recordId ?? '',
    },
    operation.operationId,
  );
  const invokeReviewed = () =>
    gateways.operationGateway.invoke(
      view,
      semanticOperationRequestFor(
        operation,
        input,
        submission.confirmationGrant ?? null,
        submission.idempotencyKey ?? '',
      ),
      tickCompany
        ? gateways.operationMediation.issueTickPress(view, tickCompany)
        : gateways.operationMediation.issueInvocation(
            view,
            'UI',
            undefined,
            undefined,
            followsReadOf(submission),
          ),
    );
  try {
    const used =
      issue && submission.creditApplyGrant
        ? creditUseStep(binding, input, submission)
        : undefined;
    if (issue && submission.creditApplyGrant && !used)
      return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
    // CREDIT-PART-1: a credit is issued and used on its invoice together.
    result = used
      ? (
          await gateways.operationGateway.invokeTogether(
            view,
            [
              {
                operationId: operation.operationId,
                input,
                confirmationGrant: submission.confirmationGrant!,
              },
              used,
            ],
            gateways.operationMediation.issueInvocation(view, 'UI'),
          )
        )[0]!
      : await invokeReviewed().catch((error: unknown) => {
          // LOST-UNIT-2: the other half of a double click was faster. The same
          // request again reads the answer of the first; any other press is
          // refused as before.
          if (
            submission.idempotencyKey &&
            (recordMovedOn(error) ||
              ['stale', 'tryAgain'].includes(
                linkedStepRefusalReason(error) ?? '',
              ))
          )
            return invokeReviewed();
          throw error;
        });
  } catch (error) {
    // RECORD-FOLLOWS-1: nothing is saved until the person read all of it. A
    // board has no form to come back to: its card says where to do it.
    if (error instanceof RecordFollowsReview && !boardOperation)
      return renderFollowsQuestion(
        operation.label,
        submission,
        requestUrl,
        error,
      );
    // No approval can be used: none was given yet, or it is out of date.
    if (
      approvalMove &&
      error instanceof Error &&
      'code' in error &&
      error.code === MOVE_APPROVAL_REQUIRED
    )
      return renderMoveApproval(
        selection.selected,
        operation,
        submission,
        requestUrl,
        'unusable',
      );
    // COMPANY-RULES-1: the press itself changed what the rule had read.
    const stopped = companyRuleStop(error);
    if (stopped)
      return {
        statusCode: 422,
        html: plainRefusalPage(`${operation.label}: not done`, stopped),
      };
    // LINKED-STEP S1: the move and its step rolled back together; the page
    // reviews again and says why (a stale review mints a fresh key).
    const stepRefusal = linked ? linkedStepRefusalReason(error) : null;
    // LOST-SAYS-1: the record itself moved on: that is told before what became
    // of a record it is linked to.
    if (
      stepRefusal &&
      ['stale', 'wrongState'].includes(stepRefusal) &&
      !linkedStepRefusalMessage(error)
    ) {
      const own = await changedMeanwhile(input.expectedRevision);
      if (own) return own;
    }
    if (stepRefusal)
      return showMoveReview(
        stepRefusal === 'stale'
          ? (linkedStepRefusalMessage(error) ??
              (await linkedMeanwhile(input.linkedSteps)) ??
              'Something changed since you checked; check and confirm again.')
          : stepRefusal === 'tryAgain'
            ? (passingWords(refusedPassing(error)) ??
              (await linkedMeanwhile(input.linkedSteps)) ??
              'Something changed while you confirmed; try again.')
            : stepRefusal === 'rule'
              ? (linkedStepRefusalMessage(error) ?? undefined)
              : stepRefusal === 'wrongState'
                ? ((await linkedMeanwhile(input.linkedSteps)) ?? undefined)
                : undefined,
        moveArgumentsOf(input),
        linkedStepEngineRefusal(error),
        statedIn(input.linkedSteps),
      );
    if (
      issue &&
      error instanceof Error &&
      [
        'openItem.totalChanged',
        'openItem.linesChanged',
        'openItemPost.previewChanged',
        'ledger.previewChanged',
        'openItem.recordChanged',
        // The invoice was paid or used up since the review said what it owes.
        ...(submission.creditApplyGrant
          ? ['openItem.targetNotOpen', 'openItem.exceedsBalance']
          : []),
      ].includes(error.message)
    )
      return showIssue(true);
    if (
      targetIssue &&
      error instanceof Error &&
      TARGET_ISSUE_SOURCE_REFUSALS.has(error.message)
    )
      return showIssue(
        true,
        'That credit cannot pay this in full now. Choose another.',
      );
    if (
      issue &&
      error instanceof Error &&
      error.message === 'openItemPost.unearnedSuppliedLine'
    )
      return {
        statusCode: 422,
        html: '<main role="alert"><h1>This line has not been earned</h1><p>openItemPost.unearnedSuppliedLine</p></main>',
      };
    // BILL-LINES-STAGE-1: refused for the stage of a record it bills, or for
    // a line that is no longer as it was drafted: which, and the way out.
    if (
      issue &&
      error instanceof Error &&
      error.message === 'openItem.lineSourceChanged'
    ) {
      const own = plainRefusalSentence(error);
      const why = await stoppedOfDraft(
        legalEntitySelectionForSurface(
          binding,
          new URL(requestUrl, 'http://surface-runtime.local'),
        )[0],
        true,
        own !== null,
      );
      // INVOICE-WORDS-1: the refusal that stopped it speaks first. A stage is
      // said once: by the words that name the record, where there are some.
      const first = why && 'stageRefusal' in error ? null : own;
      if (first ?? why)
        return {
          statusCode: 422,
          html: `<main role="alert"><h1>${escapeHtml(operation.label)}: not done</h1>${first ? `<p>${escapeHtml(first)}</p>` : ''}${why ? `<p data-bill-stop>${escapeHtml(why)}</p>` : ''}</main>`,
        };
    }
    const entry = dateTimeEntryRefusal(error, input);
    if (selection.selected.surfaceRole === 'form' && entry) {
      const page = await renderSurfaceRuntimeWithData(
        view,
        requestUrl,
        gateways,
        { validation: entry },
      );
      return { ...page, statusCode: 422 };
    }
    const rule = validationRefusalForOperation(
      view,
      operation.operationId,
      error,
    );
    if (selection.selected.surfaceRole === 'form' && rule) {
      const proposedValues = input.values ?? input.patch;
      if (
        proposedValues &&
        typeof proposedValues === 'object' &&
        !Array.isArray(proposedValues)
      ) {
        const page = await renderSurfaceRuntimeWithData(
          view,
          requestUrl,
          gateways,
          {
            validation: {
              fieldIds: rule.fieldAnchors,
              message: rule.message,
              proposedValues: proposedValues as Readonly<
                Record<string, unknown>
              >,
              ...(input.relations &&
              typeof input.relations === 'object' &&
              !Array.isArray(input.relations)
                ? {
                    proposedRelations: input.relations as Readonly<
                      Record<string, unknown>
                    >,
                  }
                : {}),
              ...leftEmptyShown(input),
            },
          },
        );
        return { ...page, statusCode: 422 };
      }
    }
    // CROSS-RECORD-RULES S1 (review FIX 1): a move a rule refused shows the
    // rule's own sentence on the page it was pressed on (record page, board,
    // form), escaped, with the code as its reference line.
    const moveRefusal = moveRefusalOf(error);
    if (moveRefusal) {
      const url = new URL(requestUrl, 'http://surface-runtime.local');
      if (boardOperation) url.searchParams.delete('cards');
      const page = await renderSurfaceRuntimeWithData(
        view,
        `${url.pathname}${url.search}`,
        gateways,
        { refusal: moveRefusal },
      ).catch(() => null);
      if (page && page.statusCode === 200) return { ...page, statusCode: 422 };
    }
    // REVERSE-1 fix round 3: a ledger refusal a person can act on is said in
    // plain words, never by its name. UI-GAPS-1: so is every other refusal
    // the provider already words (plain-refusals.ts), one mechanism.
    const dependent = dependentEntity(error);
    // A type is named to a person who may read it; anyone else reads that
    // something still depends on this record.
    const named =
      dependent !== null &&
      (await gateways.queryGateway
        .previewEligibility(
          view,
          pinnedRecordReadQuery(view, dependent)?.queryId ?? '',
          legalEntitySelectionForSurface(
            binding,
            new URL(requestUrl, 'http://surface-runtime.local'),
          )[0] ?? null,
        )
        .catch(() => 'ineligible')) === 'eligible'
        ? resourceLabel(view, dependent)
        : null;
    // CLOSED-WORDS-1: which kinds stand in the way, and the first of each that
    // this person may see.
    const links = submission.recordId ? blockingLinks(error) : [];
    const [company] = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    const companies = !links.length
      ? []
      : company
        ? [company]
        : ((await openCompanies(
            view,
            gateways.queryGateway,
            selection.surfaces,
          )) ?? []);
    const inTheWay = [];
    for (const link of links)
      inTheWay.push({
        ...link,
        label: resourceLabel(view, link.entityId),
        found: await linkedRecords(
          view,
          gateways.queryGateway,
          { ...link, recordId: submission.recordId! },
          companies,
          (entityId) => displayFieldOf(view, entityId),
        ),
      });
    const plainSentence =
      plainRefusalSentence(error) ??
      blockedBySentence(inTheWay) ??
      dependentsSentence(error, named === 'unit' ? null : named);
    if (plainSentence) {
      const title = ledgerRefusalSentence(error)
        ? 'Not posted'
        : `${operation.label}: not done`;
      const from = new URL(requestUrl, 'http://surface-runtime.local');
      return {
        statusCode: 422,
        html: plainRefusalPage(
          title,
          plainSentence,
          from.pathname + from.search,
        ),
      };
    }
    // TASKS-SURVIVE-1 S0: a review drawn by another server, or before a
    // restart, says so and offers a fresh review with what was typed.
    if (
      reviewExpired(error) &&
      typeof submission.confirmationGrant === 'string' &&
      !boardOperation
    )
      return renderReviewExpired(
        selection.selected,
        operation,
        submission,
        requestUrl,
      );
    const ref = operationMessageRef(error);
    if (boardOperation && ref.code !== 'OPERATION_PERMISSION_DENIED') {
      const url = new URL(requestUrl, 'http://surface-runtime.local');
      const context = boardContext(
        view,
        selection.selected,
        selection.surfaces,
        binding,
        url,
        legalEntityScopeArguments(binding, url),
        gateways,
      );
      const html = await changedBoardCard(context, submission).catch(
        () => null,
      );
      if (html)
        return {
          statusCode: 409,
          html: shellDocument(
            view,
            selection.surfaces,
            selection.navigation,
            selection.selected,
            html,
          ),
        };
    }
    // LOST-UNIT-2: who did it already, or what they did meanwhile.
    const meanwhile = [
      'OPERATION_RECORD_CHANGED',
      'OPERATION_REFUSED',
    ].includes(ref.code)
      ? await changedMeanwhile(
          input.expectedRevision,
          false,
          ref.code === 'OPERATION_RECORD_CHANGED' ? ref.subject : undefined,
        )
      : null;
    if (meanwhile) return meanwhile;
    return renderApplicationDiagnostic(
      ref.code === 'OPERATION_PERMISSION_DENIED' ? 403 : 422,
      ref,
      error,
    );
  }
  if (result.outcome !== 'succeeded') {
    return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
  }
  const takenOff = await takeOffOrders(
    view,
    gateways,
    ending(operation.operationId),
    submission,
  );
  if (!result.readBack) {
    const ref = { code: 'OPERATION_COMMITTED_READBACK_WITHHELD' } as const;
    const evidence = result.trust
      ? Object.entries(result.trust)
          .map(
            ([name, id]) =>
              `<dt>${escapeHtml(name)}</dt><dd><code>${escapeHtml(id)}</code></dd>`,
          )
          .join('')
      : '';
    // A committed result with withheld data is not a failed command. Render
    // neither stale record values nor a form that could resubmit the effect.
    return Object.freeze({
      statusCode: 200,
      html: shellDocument(
        view,
        selection.surfaces,
        selection.navigation,
        selection.selected,
        `<section class="panel operation-feedback" role="status" data-operation-committed="true" ${messageAttributes(ref)}>${messageBody(ref, operation.label, 'h1')}${pressNotesHtml({ notes: [...pressNotes(result.capabilityResult).notes, ...takenOff], nothingDrafted: false })}<dl data-operation-trust>${evidence}</dl></section>`,
      ),
    });
  }

  const pressed = pressNotes(result.capabilityResult);
  const feedback = {
    intent,
    label: operation.label,
    record: result.readBack,
    trustLinked: result.trust !== null,
    press: { ...pressed, notes: [...pressed.notes, ...takenOff] },
  };
  const request = new URL(requestUrl, 'http://surface-runtime.local');
  const pageRecordId = request.searchParams.get('record');
  if (boardOperation && selection.selected.board) {
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const body = selection.selected.board.body;
    const stage = result.readBack.values[body.grouping.state.fieldId];
    if (
      typeof stage === 'string' &&
      body.grouping.stages.some((s) => s.stateId === stage)
    )
      url.searchParams.set('stage', stage);
    url.searchParams.delete('cards');
    return renderSurfaceRuntimeWithData(view, url.href, gateways, feedback);
  }
  if (
    gateways.applicationExtension?.refreshAfterOperation({
      binding,
      intent,
      surface: selection.selected,
      surfaces: selection.surfaces,
    }) === true ||
    // WAITING-STOCK-1: and a hold's, which says who has the goods now.
    (intent === 'command' &&
      (selection.selected.composition ||
        result.readBack.entityId.endsWith(':entity.reservation')) &&
      pageRecordId === result.readBack.recordId)
  )
    // A composed record page refreshes its bound reads. Commands sent without
    // a record in the URL and archive responses use the operation read-back.
    return renderSurfaceRuntimeWithData(view, requestUrl, gateways, feedback);

  const companyContext =
    selection.selected.surfaceRole === 'form' && !binding.query.legalEntityScope
      ? await landingCompanyContext(
          view,
          selection,
          gateways.queryGateway,
          request,
        )
      : null;
  return renderSelectedSurface(
    view,
    selection,
    { records: [result.readBack], status: 'READY' },
    feedback,
    offeredOperations,
    200,
    legalEntitySelectionForSurface(binding, request),
    companyContext,
    Object.freeze({}),
    binding.relationInputs,
  );
}

async function renderRecordTemplates(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  gateways: SurfaceRuntimeGateways,
  company: string,
  context: WorkspaceContextBar | null,
  form?: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const binding = selection.selected.recordTemplateBinding;
  if (!binding || !gateways.recordTemplates)
    return operationDiagnostic('OPERATION_UNSUPPORTED', 422);
  try {
    const labels = new Map(
      selection.selected.documentEditor?.lineFields.map((f) => [
        f.fieldId,
        f.label,
      ]),
    );
    const sections = await templateLibraryPanel(
      view,
      gateways.recordTemplates,
      { form: binding.body.formId, company },
      binding,
      labels,
      new Map(
        [
          ...(selection.selected.documentEditor?.headerFields ?? []),
          ...(selection.selected.documentEditor?.lineFields ?? []),
        ].flatMap((f) =>
          f.presentation?.kind === 'choice'
            ? [[f.fieldId, f.presentation.options] as const]
            : [],
        ),
      ),
      form,
      gateways.draftRecordTemplate,
    );
    return renderSelectedSurface(
      view,
      selection,
      { status: 'READY', records: [], documentEditorSlots: { sections } },
      null,
      [],
      200,
      [company],
      context,
    );
  } catch {
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  }
}

/** Behaviour seven: authorize and read this Map alone, without the workspace shell. */
export async function mapFragment(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
) {
  const selection = selectSurface(view, requestUrl);
  if ('statusCode' in selection || !selection.selected.map)
    return { statusCode: 404, html: '' };
  const { selected, surfaces } = selection;
  const url = new URL(requestUrl, 'http://surface-runtime.local'),
    binding = readCompiledSurfaceDataBinding(view, selected);
  const legalEntitySelection = legalEntitySelectionForSurface(binding, url);
  const company = legalEntitySelection[0] ?? url.searchParams.get('mapCompany');
  const mapSlots = await readMapSlots(
    view,
    selected,
    surfaces,
    url,
    legalEntityScopeArguments(binding, url),
    company,
    gateways,
  );
  const content = selected.slots
    .map(
      (slot) =>
        renderRegisteredSurfaceComponent({
          data: { status: 'READY', records: [], mapSlots },
          feedback: null,
          legalEntitySelection,
          operations: [],
          queryParameterValues: {},
          slot,
          surface: selected,
          surfaces,
          view,
        }).html,
    )
    .join('');
  return {
    statusCode: 200,
    html:
      '<div class="surface-grid" data-surface-archetype="map">' +
      content +
      '</div>',
  };
}

/**
 * BUTTON-ACTS-1: the form, the review and the yes of any engine action, on the
 * page its button stands on. The page says what it was pressed on; which action
 * it is, whether this person may and what is read is the gateway's.
 */
async function submitStepButton(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const asked = readStepSubmission(submission);
  const steps = gateways.stepButtons;
  if (!asked || !steps)
    return renderApplicationDiagnostic(400, {
      code: 'UNTRUSTED_CONTEXT_REJECTED',
    });
  const missing = () =>
    renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = legalEntitySelectionForSurface(binding, url);
  if (companies.length > 1) return missing();
  const company = companies[0] ?? null;
  const press = pressOf(asked, {
    surfaceId: selection.selected.surfaceId,
    company,
    recordId: url.searchParams.get('record'),
  });
  const answer =
    asked.step === 'confirm'
      ? await steps.confirm(view, press, asked.answers, asked.yes)
      : await steps.read(
          view,
          press,
          asked.step === 'open' ? null : asked,
          asked.step === 'edit',
          asked.yes.requestKey ? asked.yes : undefined,
        );
  if (!answer) return missing();
  await loadShellMenu(view, gateways);
  const { title, html, status } = stepPage(answer, asked, {
    url: url.pathname + url.search,
    link: (entityId, recordId, own) =>
      mergeRecordLink(
        view,
        selection.surfaces,
        own ?? company,
      )(entityId, recordId),
    // A form keeps its key until it has done its work, so that it is never done
    // twice; the button on a page starts another one.
    requestKey: UUID_PATTERN.test(asked.yes.requestKey)
      ? asked.yes.requestKey
      : randomUUID(),
  });
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      selection.selected,
      `<section class="panel step-page">${html}</section>`,
      null,
      true,
      null,
      title,
    ),
    statusCode: status,
  });
}

/** The page's buttons that act on what the page shows. */
async function pageStepButtons(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  url: string,
  company: string | null,
  recordId: string | null,
  actions: SurfaceRuntimeGateways['stepButtons'],
): Promise<string> {
  if (
    !actions ||
    !surface.popupActions?.some(
      ({ revision }) => revision.target.kind === 'engineAction',
    )
  )
    return '';
  const offered = await actions
    .offered(view, {
      surfaceId: surface.surfaceId,
      company,
      recordId,
    })
    // The page itself still shows.
    .catch(() => []);
  return offered
    .filter(({ place }) => place !== 'row')
    .map((button) => stepButton(url, button))
    .join('');
}

async function recordPopupButtons(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  url: string,
  scope: string | null,
  gateways: Pick<SurfaceRuntimeGateways, 'operationGateway' | 'stepButtons'>,
  composition?: CompositionData,
) {
  if (!surface.popupActions) return '';
  const gateway = gateways.operationGateway;
  const offered = await availablePopups(
    view,
    surface.popupActions,
    record,
    scope,
    gateway,
    compositionValueResolver(composition),
  );
  const engines = record.archived
    ? ''
    : await pageStepButtons(
        view,
        surface,
        url,
        scope,
        record.recordId,
        gateways.stepButtons,
      );
  const tasks = offered
    .map(
      ({ revision }) =>
        `<form method="post" action="${escapeHtml(url)}"><input type="hidden" name="compositionAction" value="${escapeHtml(revision.actionId)}"><button class="secondary-action" data-action-id="${escapeHtml(revision.actionId)}">${escapeHtml(revision.label.text)}</button></form>`,
    )
    .join('');
  const buttons = tasks + engines;
  return buttons
    ? `<details class="action-overflow"><summary>Custom actions</summary><div class="action-overflow__menu">${buttons}</div></details>`
    : '';
}

function renderImportRefusal(
  error: RecordImportRefusal,
): SurfaceRuntimeResponse {
  return {
    statusCode: error.code === 'import.notFound' ? 404 : 409,
    html:
      '<p role="alert">' +
      escapeHtml(error.code) +
      (error.receiptId ? ' · Receipt ' + escapeHtml(error.receiptId) : '') +
      '</p>',
  };
}

async function hostedActions(
  gateway: HostedCardGateway,
  view: RuntimeViewContract.RequestRuntimeView,
  company: string,
  record: SemanticRecordDto,
) {
  const bindings = hostedBindings(view, record.entityId);
  if (record.archived) return '';
  const status = await gateway.statuses(
    view,
    company,
    record.recordId,
    record.entityId,
  );
  const button = (name: string, value: string, title: string, extra = '') =>
    '<form method="post"><input type="hidden" name="cardInvoice" value="' +
    escapeHtml(record.recordId) +
    '">' +
    extra +
    '<button type="submit" name="' +
    name +
    '" value="' +
    escapeHtml(value) +
    '">' +
    escapeHtml(title) +
    '</button></form>';
  if (!bindings.length && !status.length) return '';
  const actions = await Promise.all(
    bindings.map(async (b) => ({
      ...b,
      allowed: await gateway.options(
        view,
        company,
        b.operation,
        record.recordId,
      ),
    })),
  );
  const menu =
    (status.length || actions.some((a) => a.allowed.queue)
      ? button('cardQueue', '1', 'Payment review queue')
      : '') +
    (actions.some((a) => a.allowed.merchant)
      ? button('cardMerchant', '1', 'Enable hosted checkout')
      : '');

  if (status.length)
    return (
      status
        .map((s) => {
          const title = {
            draft: 'Awaiting clerk confirmation',
            confirmed: 'Preparing pay link',
            sending: 'Preparing pay link',
            awaiting: 'Awaiting payment',
            captured: 'Capture received · recording receipt',
            review: 'Payment needs review',
            booked: s.applied
              ? 'Card receipt applied'
              : 'Card receipt unapplied',
          }[s.status];
          return (
            '<p>' +
            title +
            (s.reason ? ' · ' + escapeHtml(hostedReviewReason(s.reason)) : '') +
            (s.number ? ' · ' + escapeHtml(s.number) : '') +
            '</p>' +
            (s.status === 'draft'
              ? '<a href="' +
                escapeHtml(gateway.reviewOrigin + '/decisions') +
                '">Review and confirm payment</a>'
              : '') +
            (s.revealable
              ? button('cardReveal', s.occurrence, 'Show pay link')
              : '')
          );
        })
        .join('') + menu
    );
  return (
    actions
      .filter(({ allowed }) => allowed.prepare)
      .map(({ operation }) =>
        button(
          'cardPrepare',
          operation,
          'Collect by pay link',
          '<input type="hidden" name="cardRevision" value="' +
            String(record.revision) +
            '"><input type="hidden" name="cardKey" value="' +
            randomUUID() +
            '">',
        ),
      )
      .join('') + menu
  );
}

function recordFills(
  view: RuntimeViewContract.RequestRuntimeView,
  entityId: string,
) {
  return parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((op) =>
    'lineFill' in op && op.lineFill?.targetEntity === entityId
      ? [op.lineFill]
      : [],
  );
}

function renderSelectedSurface(
  view: RuntimeViewContract.RequestRuntimeView,
  { navigation, selected, surfaces }: SelectedSurface,
  data: SurfaceDataRenderState,
  feedback: SurfaceOperationFeedback | null,
  operations: CompiledSurfaceDataBinding['operations'],
  statusCode = 200,
  legalEntitySelection: readonly string[] = [],
  workspaceContext: WorkspaceContextBar | null = null,
  queryParameterValues: Readonly<Record<string, string>> = Object.freeze({}),
  relationInputs: EntityRelationAuthority | null = null,
  relationPickers: SurfaceRelationPickerState | null = null,
  formReferences: Readonly<
    Record<string, SurfaceFormReferenceChoices>
  > | null = null,
  fragment?: { readonly outcome: string },
): SurfaceRuntimeResponse {
  // Compact and full layouts are alternative renderings of these same slots;
  // a responsive implementation must never mount both at once.
  const renderedSlots = selected.slots.map((slot) =>
    renderRegisteredSurfaceComponent({
      data,
      feedback,
      ...(formReferences ? { formReferences } : {}),
      ...(workspaceContext?.selectedRecordId
        ? {
            workingCompany: {
              parameterId: workspaceContext.parameterId,
              recordId: workspaceContext.selectedRecordId,
            },
          }
        : {}),
      legalEntitySelection,
      operations,
      queryParameterValues,
      ...(relationInputs ? { relationInputs } : {}),
      ...(relationPickers ? { relationPickers } : {}),
      slot,
      surface: selected,
      surfaces,
      view,
    }),
  );
  const record =
    data.status === 'READY' && selected.surfaceRole === 'record'
      ? data.records[0]
      : null;
  const fills =
    record && !record.archived
      ? recordFills(view, record.entityId).filter((f) =>
          f.allowedStates.some((s) => s === record.values[f.stateField]),
        )
      : [];
  const fillActions = fills
    .map(
      (f) =>
        '<form method="post"><button class="secondary-action" name="lineFill" value="' +
        escapeHtml(f.id) +
        '">Fill lines from ' +
        escapeHtml(f.sourceLink.split('.').at(-1)!.replaceAll('_', ' ')) +
        '</button></form>',
    )
    .join('');
  const pageHeading =
    selected.archetype === 'map' ||
    selected.archetype === 'calendar' ||
    selected.archetype === 'board' ||
    selected.archetype === 'list' ||
    selected.archetype === 'record'
      ? ''
      : `<header class="surface-heading">
      <div>
        <h1>${escapeHtml(selected.label)}</h1>
      </div>
      <div class="surface-status" aria-label="Surface status roles">
        ${selected.statusRoles.map((role) => `<span data-status-role="${escapeHtml(role)}">${escapeHtml(role)}</span>`).join('')}
      </div>
    </header>`;
  const nativeTask =
    selected.composition?.presentation?.task?.mode === 'nativeDialog' ||
    !!selected.popupActions;
  const billing =
    (data.status === 'READY' && selected.surfaceRole === 'list'
      ? renderKindShort({ view, data, legalEntitySelection })
      : '') +
    (data.status === 'READY' && data.readyToBill
      ? `<p><a class="secondary-action" href="${escapeHtml(data.readyToBill)}">Ready to bill</a></p>`
      : '') +
    (data.status === 'READY' && data.readyToCheck
      ? `<p><a class="secondary-action" href="${escapeHtml(data.readyToCheck)}">Ready to check</a></p>`
      : '') +
    (data.status === 'READY' && data.linksToSend
      ? `<p><a class="secondary-action" href="${escapeHtml(data.linksToSend.href)}">${LINKS_TO_SEND_TITLE} (${String(data.linksToSend.count)})</a></p>`
      : '') +
    (data.status === 'READY' && data.openingBills
      ? `<p><a class="secondary-action" href="${escapeHtml(data.openingBills)}">Open bills at the start day</a></p>`
      : '') +
    (data.status === 'READY' && data.books
      ? `<p>${data.books.map((one) => `<a class="secondary-action" href="${escapeHtml(one.href)}">${escapeHtml(one.label)}</a>`).join(' ')}</p>${data.books.map((one) => (one.note ? `<p role="note">${escapeHtml(one.note)}</p>` : '')).join('')}`
      : '') +
    (data.status === 'READY' && data.orderFromList
      ? `<p><a class="secondary-action" href="${escapeHtml(data.orderFromList)}">Order from this list</a></p>`
      : '') +
    (data.status === 'READY' && data.planForMade
      ? `<p><a class="secondary-action" href="${escapeHtml(data.planForMade)}">Plan for made parts</a></p>`
      : '');
  const body = `${nativeTask ? recordTaskRegion(fragment?.outcome ?? (data.status === 'READY' && (!selected.composition || !selected.slots.some((s) => s.slot === 'childTables')) ? (data.compositionTask ?? '') : '')) : ''}${pageHeading}${withheldFieldsNote(view, selected)}${ownStartNote(selected)}${bookedDatesNote(view, selected)}${billing}
    <div class="surface-grid" data-surface-archetype="${escapeHtml(selected.archetype)}" data-surface-id="${escapeHtml(selected.surfaceId)}">
      ${renderedSlots.map((result, index) => result.html + (selected.slots[index]?.slot === 'commandBar' ? fillActions + (data.status === 'READY' ? (data.documentSent ?? '') + (data.openBalances ?? '') + (data.chargeSoFar ?? '') + (data.ratePrices ?? '') + (data.hostedCardActions ?? '') + (data.bookingSetActions ?? '') + (data.linkedStepRuns ?? '') : '') : '')).join('')}
    </div>`;
  // The one hash-pinned script also enhances draft-editor reference controls and
  // their create dialog, and is emitted only when this response renders one.
  // Matched inside a tag: escaped record text can never form `<... data-...`.
  if (fragment) {
    const launcher = landingSurface(navigation, surfaces);
    const queues = launcher
      ? renderWorkQueues(
          view,
          launcher,
          surfaces,
          selected,
          workspaceContext,
          queueCountsFor(view),
        )
      : '';
    return { statusCode, html: surfaceContent(body) + queues };
  }
  const enhanceTaskDialog =
    /<[a-z]+\s[^>]*\bdata-(?:reference-control|editor-create|documents|files-fields|address-editor|record-form-save|page-header)\b/u.test(
      body,
    ) ||
    (data.status === 'READY' && (nativeTask || selected.archetype === 'map'));

  // The launcher page already read its tiles' counts; the sidebar's queues
  // show them rather than asking again.
  // Only the landing launcher's own page (Today) answers for its queues; the
  // Warehouse's tiles are other queues (SPEED-1).
  const queueCounts =
    data.status === 'LAUNCHER_READY' &&
    landingSurface(navigation, surfaces)?.surfaceId === selected.surfaceId
      ? new Map(data.launcher.tiles.map((tile) => [tile.tileId, tile.count]))
      : null;

  return Object.freeze({
    ...(selected.archetype === 'map' &&
      data.status === 'READY' && { mapPage: true as const }),
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      body,
      workspaceContext,
      enhanceTaskDialog,
      queueCounts,
    ),
    statusCode,
  });
}

/** A link's name, as a list's column or a form's field shows it. */
function linkName(
  surfaces: readonly CompiledSurfaceDefinition[],
  relationId: string,
): string {
  for (const { list, documentEditor } of surfaces) {
    const found =
      documentEditor?.headerRelations?.find(
        ({ fieldId }) => fieldId === relationId,
      ) ?? list?.columns.find(({ field }) => field === relationId);
    if (found) return found.label;
  }
  return 'the person';
}

/** READ-SCOPE-1: said on a new record's form, before anything is saved. */
const ownStartNote = ({
  ownStart: start,
}: CompiledSurfaceDefinition): string =>
  start
    ? `<p role="note" data-own-records>${escapeHtml(start.sentence)}</p>`
    : '';

/** The company a page is about; none when its address does not say. */
function companiesOfPage(
  view: RuntimeViewContract.RequestRuntimeView,
  selected: CompiledSurfaceDefinition,
  requestUrl: string,
): readonly string[] {
  try {
    return legalEntitySelectionForSurface(
      readCompiledSurfaceDataBinding(view, selected),
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
  } catch {
    return [];
  }
}

/**
 * COST-HIDDEN-1: the selected page as this person sees it. A form keeps every
 * field for a new record, whose figures the person types; for a stored one a
 * hidden field is not offered, so saving never clears a figure nobody showed.
 */
async function withoutWithheldFields(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: Partial<
    Pick<SemanticQueryGateway, 'previewWithheldFields' | 'previewOwnStart'>
  >,
  selection: SelectedSurface,
  stored: boolean,
  requestUrl: string,
): Promise<SelectedSurface> {
  const { selected } = selection;
  // READ-SCOPE-1: a field hidden from the person's role is on no form at all,
  // because nobody may fill in what they are not shown.
  const fresh = selected.surfaceRole === 'form' && !stored;
  const forRole = roleHiddenFieldIds(view);
  const restricted = hasOwnRecords(view);
  if (fresh && forRole.size === 0 && !restricted) return selection;
  // Advisory: the read decides again, and withholds.
  const companies =
    forRole.size || restricted
      ? companiesOfPage(view, selected, requestUrl)
      : [];
  // A document's form holds its lines as well: their own hidden fields too.
  const lines = selected.documentEditor?.lineQueryId;
  const withheld = new Set<string>();
  for (const queryId of [
    selected.dataSourceQueryId,
    ...(lines && forRole.size ? [lines] : []),
  ])
    for (const id of (await gateway
      .previewWithheldFields?.(view, queryId, companies)
      .catch(() => null)) ?? [])
      withheld.add(id);
  const hidden = fresh
    ? new Set([...withheld].filter((id) => forRole.has(id)))
    : withheld;
  const start =
    fresh && restricted
      ? await ownStart(
          view,
          gateway,
          selected.dataSourceQueryId,
          companies,
          (id) => linkName(selection.surfaces, id),
        )
      : null;
  if (!hidden.size && !start) return selection;
  const shown = hidden.size ? surfaceWithoutFields(selected, hidden) : selected;
  return {
    ...selection,
    selected: shownInsteadOf(
      selected,
      start ? { ...shown, ownStart: start } : shown,
    ),
  };
}

/**
 * HIRE-RIGHT-1: a stored record's form without the dates a live booking has
 * (`periodFrom`): they change with the booking, never beside it. Advisory, for
 * a person who may read the bookings; the state writer refuses for everybody.
 */
async function withoutBookedDates(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
): Promise<SelectedSurface> {
  const { selected } = selection;
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const recordId = url.searchParams.get('record');
  if (selected.surfaceRole !== 'form' || !recordId) return selection;
  const entityId = surfaceSourceEntityId(view, selected);
  const periods = new Map<string, readonly string[]>();
  const pages = selection.surfaces.filter(
    (page) =>
      page.composition && surfaceSourceEntityId(view, page) === entityId,
  );
  for (const page of pages)
    for (const action of page.composition!.actions) {
      const from = action.inputs.find((input) => input.periodFrom)?.periodFrom;
      const slotId = from && holdInputs(view, action)?.slotId;
      if (slotId) periods.set(slotId, [from.start, from.end]);
    }
  const page = pages.find(({ composition }) => usesBookingValues(composition!));
  if (!periods.size || !page?.composition) return selection;
  const scope =
    legalEntitySelectionForSurface(
      readCompiledSurfaceDataBinding(view, selected),
      url,
    )[0] ?? null;
  const bookings = await loadLiveBookings(
    view,
    page.composition,
    recordId,
    scope,
    (v, request) => gateways.queryGateway.invoke(v, request),
    () => false,
  );
  if (bookings.status !== 'ready') return selection;
  // Dates that already differ from what is booked stay on the form: they may
  // be put to it, and to nothing else.
  const record = await pageRecord(view, page, recordId, scope, gateways);
  if (!record) return selection;
  const booked = [...bookings.slots, ...(bookings.lapsed?.slots ?? [])];
  const kept = new Set(
    booked.flatMap(([slotId, { agreed }]) => {
      const dates = periods.get(slotId);
      const { period } = dates
        ? recordHours(
            { start: dates[0]!, end: dates[1]! },
            (fieldId) => record.values[fieldId],
            bookings.zone,
          )
        : { period: null };
      return dates && period && samePeriod(period, agreed) ? dates : [];
    }),
  );
  if (!kept.size) return selection;
  const { withheldFieldIds, ...shown } = surfaceWithoutFields(selected, kept);
  return {
    ...selection,
    selected: shownInsteadOf(selected, {
      ...shown,
      ...(selected.withheldFieldIds && {
        withheldFieldIds: selected.withheldFieldIds,
      }),
      bookedDateFieldIds: withheldFieldIds ?? [],
      bookedDateTasks: pages.flatMap(({ composition }) =>
        composition!.actions.flatMap((action) =>
          action.inputs.some((input) => input.periodOf?.record)
            ? [action.label]
            : [],
        ),
      ),
    }),
  };
}

/** Says why the two dates are not on the form, and what to do instead. */
function bookedDatesNote(
  view: RuntimeViewContract.RequestRuntimeView,
  { bookedDateFieldIds, bookedDateTasks }: CompiledSurfaceDefinition,
): string {
  return bookedDateFieldIds?.length
    ? `<p role="note" data-booked-dates>${escapeHtml(
        `${bookedDateFieldIds.map(pageFieldLabels(view)).join(' and ')} cannot be changed here while this record is booked: they are the hours of its booking. To book other hours, ${bookedDateTasks?.length ? `press ${bookedDateTasks.map((task) => `“${task}”`).join(' or ')}: it changes both together` : 'cancel the booking, change them and hold again'}. If its hours are over and nothing was handed over, record the hand-over or hold it for the new hours first.`,
      )}</p>`
    : '';
}

/** COST-HIDDEN-1: said once for the page, naming what is left out. */
function withheldFieldsNote(
  view: RuntimeViewContract.RequestRuntimeView,
  { withheldFieldIds }: CompiledSurfaceDefinition,
): string {
  if (!withheldFieldIds?.length) return '';
  // READ-SCOPE-1: what the company keeps from the role is said as such.
  const forRole = keptFromRoles(view);
  const said = (ids: readonly string[], words: string) =>
    ids.length
      ? [`${ids.map(pageFieldLabels(view)).join(', ')}: ${words}.`]
      : [];
  return `<p class="muted" role="note" data-withheld-fields>${escapeHtml(
    [
      ...said(
        withheldFieldIds.filter((id) => !forRole.has(id)),
        NAME_NOT_SHOWN,
      ),
      ...said(
        withheldFieldIds.filter((id) => forRole.has(id)),
        NOT_SHOWN_FOR_ROLE,
      ),
      // The company shows this price to some role; here is why not to them.
      ...said(
        withheldFieldIds.filter((id) => tickedPrices(view).has(id)),
        'shown to a chosen role without its cost, but not to somebody who also sees the mark-up it is made with, or who has another role that reads it',
      ),
    ].join(' '),
  )}</p>`;
}

function recordTaskRegion(body: string): string {
  return `<div id="record-task-region">${taskTransportError}${body}</div>`;
}

function surfaceContent(body: string): string {
  return `<main id="surface-content" tabindex="-1">${body}</main>`;
}

/**
 * Where a person lands with no page asked for (LOOP-1): the first launcher in
 * navigation order -- a page of the day's work with its counts, never an
 * empty list -- else navigation's first destination, else the first surface.
 */
function landingSurface(
  navigation: CompiledNavigationTree | null,
  surfaces: readonly CompiledSurfaceDefinition[],
): CompiledSurfaceDefinition | undefined {
  const destinations: CompiledSurfaceDefinition[] = [];
  const visit = (entry: CompiledNavigationEntry): void => {
    if (entry.kind === 'navigationGroup') entry.children.forEach(visit);
    else {
      const surface = surfaces.find(
        (candidate) => candidate.surfaceId === entry.surfaceId,
      );
      if (surface) destinations.push(surface);
    }
  };
  navigation?.entries.forEach(visit);
  return (
    destinations.find((surface) => surface.launcher) ??
    destinations[0] ??
    surfaces[0]
  );
}

export function isRecordImportSurface(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
) {
  const selection = selectSurface(view, requestUrl);
  return (
    !('statusCode' in selection) && Boolean(selection.selected.recordImport)
  );
}

function selectSurface(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
): SelectedSurface | SurfaceRuntimeResponse {
  let surfaces: readonly CompiledSurfaceDefinition[];
  let navigation: CompiledNavigationTree | null;
  try {
    const manifest = readCompiledSurfaceManifest(view);
    navigation = manifest.navigation;
    surfaces = manifest.surfaces.filter(
      (surface) => surface.lifecycle === 'active',
    );
  } catch (error) {
    // Five codes that shared one sentence before ADR-0048. Each now resolves
    // its own entry; the shared string was why a repeated surface id and an
    // unreadable navigation tree read identically to an operator.
    const code =
      error instanceof SurfaceProjectionError
        ? error.code
        : 'INVALID_SURFACE_MANIFEST';
    return Object.freeze({
      html: diagnosticDocument(view, { code }),
      statusCode: 422,
    });
  }
  if (surfaces.length === 0) {
    return Object.freeze({
      html: diagnosticDocument(view, { code: 'NO_ACTIVE_SURFACE' }),
      statusCode: 422,
    });
  }
  const requestedSurfaceId = new URL(
    requestUrl,
    'http://surface-runtime.local',
  ).searchParams.get('surface');
  const selected = requestedSurfaceId
    ? surfaces.find((surface) => surface.surfaceId === requestedSurfaceId)
    : landingSurface(navigation, surfaces);
  if (!selected) {
    return Object.freeze({
      html: shellDocument(
        view,
        surfaces,
        navigation,
        null,
        pageMessageSection({ code: 'UNKNOWN_SURFACE' }),
      ),
      statusCode: 404,
    });
  }
  return { navigation, selected, surfaces };
}

/**
 * A composed record page's get also states the relations its composition
 * names -- an invoice's sales order -- so a column can label it and a link
 * open it (`relationTargets`); a page naming none asks for none.
 */
function withCompositionRelations(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  args: RuntimeViewContract.ImmutableJsonValue | null,
): RuntimeViewContract.ImmutableJsonValue | null {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return args;
  const relationTargets = compositionRelationTargets(view, surface);
  return relationTargets.length
    ? { ...args, relationTargets: [...relationTargets] }
    : args;
}

function argumentsForSurface(
  binding: CompiledSurfaceDataBinding,
  url: URL,
): RuntimeViewContract.ImmutableJsonValue | null {
  const includeArchived = url.searchParams.get('archived') === 'yes';
  const scopeArguments = legalEntityScopeArguments(binding, url);
  switch (binding.query.queryType) {
    case 'aggregate':
      return Object.freeze({
        ...Object.fromEntries(
          binding.query.parameters
            .filter(
              (parameter) =>
                parameter.parameterId !==
                binding.query.legalEntityScope?.operand.parameterId,
            )
            .map((parameter) => [
              parameter.parameterId,
              url.searchParams.get(parameter.parameterId) ?? '',
            ]),
        ),
        ...scopeArguments,
      });
    case 'get': {
      const recordId = url.searchParams.get('record');
      return recordId ? { includeArchived, recordId, ...scopeArguments } : null;
    }
    case 'list':
      return {
        includeArchived,
        list: {
          cursor: url.searchParams.get('cursor'),
          matchMode: 'substring',
          pageSize: binding.query.maximumResultCount,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: url.searchParams.get('q') ?? '',
          sort: [],
        },
        ...scopeArguments,
      };
    case 'resolve':
    case 'search': {
      const text = url.searchParams.get('q');
      return text
        ? {
            includeArchived,
            limit: binding.query.maximumResultCount,
            text,
            ...scopeArguments,
          }
        : null;
    }
  }
}

function queryParameterValuesForSurface(
  binding: CompiledSurfaceDataBinding,
  url: URL,
): Readonly<Record<string, string>> {
  if (
    binding.query.queryType === 'search' ||
    binding.query.queryType === 'list'
  )
    return {
      q: url.searchParams.get('q') ?? '',
      archived: url.searchParams.get('archived') ?? '',
    };
  if (binding.query.queryType !== 'aggregate') return Object.freeze({});
  return Object.freeze(
    Object.fromEntries(
      binding.query.parameters.flatMap((parameter) => {
        const value = url.searchParams.get(parameter.parameterId);
        return value === null ? [] : [[parameter.parameterId, value]];
      }),
    ),
  );
}

function legalEntityScopeArguments(
  binding: CompiledSurfaceDataBinding,
  url: URL,
): Readonly<Record<string, RuntimeViewContract.ImmutableJsonValue>> {
  const scope = binding.query.legalEntityScope;
  if (!scope) return {};
  const parameterId = scope.operand.parameterId;
  const selections = url.searchParams.getAll(parameterId);
  return {
    [parameterId]:
      scope.cardinality === 'exactlyOne' && selections.length <= 1
        ? (selections[0] ?? '')
        : selections,
  };
}

function legalEntitySelectionForSurface(
  binding: CompiledSurfaceDataBinding,
  url: URL,
): readonly string[] {
  const scope = binding.query.legalEntityScope;
  return scope ? url.searchParams.getAll(scope.operand.parameterId) : [];
}

/** The landing launcher's company, for a page that has none of its own. */
/** CLOSED-WORDS-1: the page is there and the person's company too, only the
 * right is not. It names the page, and tells of no record. */
const notYours = (selection: SelectedSurface): string =>
  `You may not open ${selection.selected.label}. Ask who gives out roles here.`;

async function notYoursPage(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  gateways: SurfaceRuntimeGateways,
  url: URL,
): Promise<SurfaceRuntimeResponse> {
  await loadShellMenu(view, gateways);
  return {
    statusCode: 422,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      selection.selected,
      `<section class="panel" role="alert" data-not-yours><h1>Not yours to open</h1><p>${escapeHtml(notYours(selection))}</p></section>`,
      await landingCompanyContext(view, selection, gateways.queryGateway, url),
    ),
  };
}

async function landingCompanyContext(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  queryGateway: SemanticQueryGateway,
  currentUrl: URL,
): Promise<WorkspaceContextBar | null> {
  const landing = landingSurface(selection.navigation, selection.surfaces);
  if (!landing?.launcher || !landing.workspace?.entry) return null;
  if (landing.surfaceId === selection.selected.surfaceId) return null;
  const resolved = await resolveWorkspaceEntry(
    view,
    landing,
    new URL(currentUrl),
    queryGateway,
  );
  if (!resolved?.selected) return null;
  return Object.freeze({
    options: resolved.options,
    parameterId: resolved.parameter,
    preservedParameters: Object.freeze([]),
    selectedRecordId: resolved.selected,
    targetSurfaceId: landing.surfaceId,
  });
}

async function loadWorkspaceContextBar(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  selectedBinding: CompiledSurfaceDataBinding,
  queryGateway: SemanticQueryGateway,
  legalEntitySelection: readonly string[],
  currentUrl: URL,
  /** The entry the page already resolved, so it is not proved twice. */
  resolved?: WorkspaceEntry | null,
): Promise<WorkspaceContextBar | null> {
  if (!selectedBinding.query.legalEntityScope) {
    // A record every company shares (an item) offers the companies its entry
    // admits; each choice opens the same record in that company.
    const recordId = currentUrl.searchParams.get('record');
    if (
      !recordId ||
      selection.selected.surfaceRole !== 'record' ||
      !selection.selected.workspace?.entry
    )
      return null;
    const entry =
      resolved !== undefined
        ? resolved
        : await resolveWorkspaceEntry(
            view,
            selection.selected,
            new URL(currentUrl),
            queryGateway,
          );
    if (!entry?.shared) return null;
    return Object.freeze({
      options: entry.options,
      parameterId: entry.parameter,
      preservedParameters: Object.freeze([['record', recordId] as const]),
      selectedRecordId: entry.selected,
      targetSurfaceId: selection.selected.surfaceId,
    });
  }
  const entityNamespace = selectedBinding.query.sourceEntityId.split(
    ':entity.',
    1,
  )[0];
  if (!entityNamespace) return null;
  const legalEntityId = `${entityNamespace}:entity.legal_entity`;
  const legalEntityList = pickerListSurfaceFor(
    view,
    selection.surfaces,
    legalEntityId,
  );
  if (!legalEntityList || legalEntityList.binding.query.legalEntityScope) {
    return null;
  }
  const owner = selection.selected.workspace?.ownerSurfaceId
    ? selection.surfaces.find(
        (surface) =>
          surface.surfaceId === selection.selected.workspace!.ownerSurfaceId,
      )
    : null;
  const targetSurface = owner
    ? { surface: owner, binding: readCompiledSurfaceDataBinding(view, owner) }
    : selection.selected.surfaceRole === 'list' ||
        selectedBinding.query.queryType === 'aggregate'
      ? { binding: selectedBinding, surface: selection.selected }
      : selection.surfaces
          .filter((surface) => surface.surfaceRole === 'list')
          .flatMap((surface) => {
            try {
              const binding = readCompiledSurfaceDataBinding(view, surface);
              return binding.query.sourceEntityId ===
                selectedBinding.query.sourceEntityId
                ? [{ binding, surface }]
                : [];
            } catch {
              return [];
            }
          })[0];
  const parameterId =
    targetSurface?.binding.query.legalEntityScope?.operand.parameterId;
  if (!targetSurface || !parameterId) return null;

  const entry =
    resolved !== undefined
      ? resolved
      : await resolveWorkspaceEntry(
          view,
          selection.selected,
          currentUrl,
          queryGateway,
        );
  const enumeration = entry
    ? { options: entry.options }
    : await recordPickerOptions(view, legalEntityList, queryGateway, []);
  if (!enumeration) return null;
  return Object.freeze({
    options: enumeration.options,
    parameterId,
    preservedParameters: Object.freeze(
      targetSurface.binding.query.queryType === 'aggregate'
        ? targetSurface.binding.query.parameters.flatMap((parameter) => {
            if (parameter.parameterId === parameterId) return [];
            const value = currentUrl.searchParams.get(parameter.parameterId);
            return value === null
              ? []
              : ([[parameter.parameterId, value]] as const);
          })
        : [],
    ),
    selectedRecordId:
      legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null,
    targetSurfaceId: targetSurface.surface.surfaceId,
  });
}

interface PickerListSurface {
  readonly binding: CompiledSurfaceDataBinding;
  readonly surface: CompiledSurfaceDefinition;
}

interface RecordPickerEnumeration {
  readonly hasMore: boolean;
  readonly options: readonly SurfaceRelationPickerOption[];
}

/**
 * Exactly one active list surface is the candidate authority for one entity.
 * A worklist may read the same records beside the entity's own List; the
 * authority is then the List that owns the entity's Record workspace, and two
 * Lists with no such owner still refuse rather than one being chosen by order.
 */
function pickerListSurfaceFor(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  targetEntityId: string,
): PickerListSurface | null {
  const candidates = surfaces.flatMap((surface) => {
    if (surface.surfaceRole !== 'list') return [];
    try {
      const binding = readCompiledSurfaceDataBinding(view, surface);
      return binding.query.lifecycle === 'active' &&
        binding.query.queryType === 'list' &&
        binding.query.sourceEntityId === targetEntityId
        ? [{ binding, surface }]
        : [];
    } catch {
      return [];
    }
  });
  if (candidates.length <= 1) return candidates[0] ?? null;
  const owners = recordWorkspaceOwners(view, surfaces, targetEntityId);
  const owned = candidates.filter((candidate) =>
    owners.has(candidate.surface.surfaceId),
  );
  return owned.length === 1 ? owned[0]! : null;
}

/**
 * STAFF-PICKERS-1: the List a relation picker reads for one entity, and the
 * field it shows as the name, for a page that offers its records by name.
 */
function namedListFor(
  view: RuntimeViewContract.RequestRuntimeView,
  entityId: string,
) {
  const target = pickerListSurfaceFor(
    view,
    readCompiledSurfaceManifest(view).surfaces.filter(
      (surface) => surface.lifecycle === 'active',
    ),
    entityId,
  );
  const nameField = target?.binding.displayFieldId;
  if (!target || !nameField || target.binding.query.queryType === 'aggregate')
    return null;
  return {
    nameField,
    query: pickerEnumerationQuery(view, target.surface, target.binding.query),
  };
}

/** STAFF-PICKERS-1: names on one page of staff-names-screen.ts. */
const STAFF_NAMES_PAGE = 25;

/** The entity a sign-in may be linked to, or the companies' own. */
function staffNamesEntity(
  view: RuntimeViewContract.RequestRuntimeView,
  kind: StaffNameKind,
) {
  const payload = view.projections.query.payload as unknown as {
    queries: { queryId: string }[];
  };
  for (const { queryId } of payload.queries) {
    const query = registeredSemanticQueryFromPinnedView(view, queryId);
    if (
      query &&
      query.queryType !== 'aggregate' &&
      (kind === 'contact'
        ? query.readModel?.resultFields[ACCOUNT_LINK_READ_OUTPUT]
        : queryId.endsWith(':query.legal_entity_list'))
    )
      return query.sourceEntityId;
  }
  throw new Error('No list of names in this release.');
}

export async function loadStaffNames(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway' | 'accountLinkStates'>,
  kind: StaffNameKind,
  search: string,
): Promise<StaffNameList> {
  const entityId = staffNamesEntity(view, kind);
  const list = namedListFor(view, entityId);
  if (!list) throw new Error('No list of names in this release.');
  const { nameField, query } = list;
  const text = search.trim().slice(0, 64);
  const { records, listCoverage } = requireSharedListResult(
    await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        includeArchived: false,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          pageSize: Math.min(STAFF_NAMES_PAGE, query.maximumResultCount),
          search: text,
          matchMode: 'substring',
          sort: [{ fieldId: nameField, direction: 'ascending' }],
          relationLabels: [],
        },
      },
    }),
  );
  const usable = records.filter(
    (record) =>
      !record.archived &&
      // As the address settings page: a company that is no longer active.
      !Object.entries(record.values).some(
        ([field, value]) =>
          field.endsWith('legal_entity_status') &&
          typeof value === 'string' &&
          !value.endsWith('_active'),
      ),
  );
  const states =
    kind === 'contact' && gateways.accountLinkStates
      ? await gateways.accountLinkStates(
          view,
          entityId,
          usable.map((record) => record.recordId),
        )
      : [];
  const rows = usable.map((record, index): StaffNameRow => {
    const shown = (field: string) => {
      const value = record.displayValues?.[field] ?? record.values[field];
      return typeof value === 'string' &&
        value.trim() &&
        !record.withheldFieldIds?.includes(field)
        ? value.trim()
        : null;
    };
    return {
      id: record.recordId,
      name: shown(nameField) ?? 'Name not shown',
      // Two of the same name: the number or code, then any other short text.
      detail: query.selections
        .map(({ fieldId }) => fieldId)
        .filter((field) => /_(?:number|code|contact_summary)$/u.test(field))
        .flatMap((field) => shown(field) ?? [])
        .join(' · ')
        .slice(0, 120),
      state: states[index] ?? null,
    };
  });
  return { kind, search: text, rows, more: listCoverage.hasMore };
}

/** The words the release's own pages use for a field, first a list's. */
function pageFieldLabels(
  view: RuntimeViewContract.RequestRuntimeView,
): (fieldId: string) => string {
  const words = new Map<string, string>();
  for (const { composition, list } of readCompiledSurfaceManifest(view)
    .surfaces)
    for (const { field, label } of [
      ...(list?.columns ?? []),
      ...(composition?.fields ?? []),
    ])
      if (!words.has(field)) words.set(field, label);
  return (fieldId) => {
    const local = fieldId.split('.').at(-1)!.replaceAll('_', ' ');
    return words.get(fieldId) ?? local.charAt(0).toUpperCase() + local.slice(1);
  };
}

/**
 * SHARED-NAMES-1: whether a choice list can name its records. One whose label
 * is a hidden field offers no choice, never the records' IDs in its place.
 */
function labelShown(
  records: readonly SemanticRecordDto[],
  labelFieldId: string | null | undefined,
): boolean {
  return records.every(
    (record) =>
      !record.namesOnly ||
      (typeof labelFieldId === 'string' && labelFieldId in record.values),
  );
}

async function recordPickerOptions(
  ...asked: Parameters<typeof recordNames>
): Promise<RecordPickerEnumeration | null> {
  const names = await recordNames(...asked);
  return names === 'withheld' ? null : names;
}

/** One page of the names of a list; 'withheld' when this person may see the
 * records but not what they are called, or none at all. */
async function recordNames(
  view: RuntimeViewContract.RequestRuntimeView,
  target: PickerListSurface,
  queryGateway: SemanticQueryGateway,
  legalEntitySelection: readonly string[],
  search = '',
  cursor: string | null = null,
): Promise<
  (RecordPickerEnumeration & { nextCursor: string | null }) | 'withheld' | null
> {
  if (target.binding.query.queryType === 'aggregate') return null;
  // Labels only: a List read with per-row figures is enumerated through the
  // entity's plain list query, under that query's own company operand.
  const query = pickerEnumerationQuery(
    view,
    target.surface,
    target.binding.query,
  );
  const scope = query.legalEntityScope;
  if (scope && legalEntitySelection.length !== 1) return null;
  try {
    const result = await queryGateway.invoke(
      view,
      {
        arguments: {
          includeArchived: false,
          list: {
            cursor,
            matchMode: 'substring',
            pageSize: query.maximumResultCount,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search,
            sort: [],
          },
          ...(scope
            ? { [scope.operand.parameterId]: legalEntitySelection[0]! }
            : {}),
        },
        queryId: query.queryId,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      },
      { acceptNamesOnly: true },
    );
    if (result.outcome !== 'exact') return null;
    const shared = requireSharedListResult(result);
    const displayFieldId = target.binding.displayFieldId;
    if (!labelShown(shared.records, displayFieldId)) return 'withheld';
    const options = shared.records
      .map((record) => {
        const displayValue = displayFieldId
          ? labelOrName(
              view.projections.query.payload,
              record,
              displayFieldId,
              record.displayValues?.[displayFieldId] ??
                record.values[displayFieldId] ??
                null,
            )
          : null;
        return Object.freeze({
          label:
            typeof displayValue === 'string' && displayValue.trim() !== ''
              ? displayValue
              : shortIdentity(record.recordId),
          recordId: record.recordId,
        });
      })
      .sort((left, right) => left.label.localeCompare(right.label));
    return Object.freeze({
      hasMore: shared.listCoverage.hasMore,
      nextCursor: shared.listCoverage.nextCursor,
      options: Object.freeze(options),
    });
  } catch (error) {
    return error instanceof SemanticQueryPolicyDeniedError ? 'withheld' : null;
  }
}

async function loadRelationPickers(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  selectedBinding: CompiledSurfaceDataBinding,
  queryGateway: SemanticQueryGateway,
  legalEntitySelection: readonly string[],
  currentUrl: URL,
): Promise<SurfaceRelationPickerState | null> {
  if (
    selection.selected.surfaceRole !== 'form' ||
    currentUrl.searchParams.has('record')
  ) {
    return null;
  }
  const authority = selectedBinding.relationInputs;
  if (authority.status === 'unavailable') {
    return Object.freeze({ status: 'unavailable' });
  }
  const pickers: SurfaceRelationPicker[] = [];
  for (const relation of authority.relationInputs) {
    // A generation-1 optional relation without a target cannot offer a false
    // choice. A required one makes the form unsatisfiable and refuses by name.
    if (relation.targetEntityId === null) {
      if (relation.required) {
        return Object.freeze({
          relationId: relation.relationId,
          status: 'refused',
        });
      }
      continue;
    }
    const target = pickerListSurfaceFor(
      view,
      selection.surfaces,
      relation.targetEntityId,
    );
    if (!target) {
      return Object.freeze({
        relationId: relation.relationId,
        status: 'refused',
      });
    }
    const enumeration = await recordPickerOptions(
      view,
      target,
      queryGateway,
      legalEntitySelection,
    );
    // `hasMore` is the completeness boundary. `truncatedByMaximum` is not an
    // independent refusal: a complete result remains complete even where the
    // request was clamped to the list's declared maximum.
    if (!enumeration || enumeration.hasMore) {
      return Object.freeze({
        relationId: relation.relationId,
        status: 'refused',
      });
    }
    pickers.push(
      Object.freeze({
        options: enumeration.options,
        relationId: relation.relationId,
        required: relation.required,
        ...(selection.selected.ownStart?.recordId &&
          selection.selected.ownStart.relationIds.includes(
            relation.relationId,
          ) && { startsAs: selection.selected.ownStart.recordId }),
      }),
    );
  }
  return Object.freeze({ pickers: Object.freeze(pickers), status: 'ready' });
}

function dataState(
  result: SemanticQueryResultEnvelope,
): SurfaceDataRenderState {
  switch (result.outcome) {
    case 'exact':
      return result.records.length === 0 && !result.listCoverage
        ? { status: 'EMPTY' }
        : { records: result.records, result, status: 'READY' };
    case 'ambiguous':
      return { code: 'QUERY_AMBIGUOUS', status: 'DIAGNOSTIC' };
    case 'not-found':
      return { code: 'QUERY_NOT_FOUND', status: 'DIAGNOSTIC' };
    case 'unsupported':
      return { code: 'QUERY_UNSUPPORTED', status: 'DIAGNOSTIC' };
  }
}

/** Namespaces relation controls so they cannot collide with `value:` fields. */
const RELATION_SUBMISSION_PREFIX = 'relation:';

function relationInput(
  submission: SurfaceRuntimeSubmission,
): Readonly<Record<string, string>> {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(submission)
        .filter(
          (entry): entry is [string, string] =>
            entry[0].startsWith(RELATION_SUBMISSION_PREFIX) &&
            typeof entry[1] === 'string' &&
            entry[1] !== '',
        )
        .map(
          (entry) =>
            [
              entry[0].slice(RELATION_SUBMISSION_PREFIX.length),
              entry[1],
            ] as const,
        ),
    ),
  );
}

function operationInput(
  surface: CompiledSurfaceDefinition,
  operation: CompiledSurfaceDataBinding['operations'][number],
  intent: SurfaceOperationIntent,
  submission: SurfaceRuntimeSubmission,
  legalEntitySelection: readonly string[],
  dateTime: ReadonlyMap<string, unknown> = new Map(),
): SurfaceOperationInput {
  // A company-sourced dateTime on a shared record resolves through the one
  // company the writer is working in; the gateway authorizes it.
  const values = fieldInput(
    surface,
    operation,
    intent,
    submission,
    dateTime,
    legalEntitySelection.length === 1 ? legalEntitySelection[0] : undefined,
  );
  if (intent === 'create') {
    // ADR-0052: relations travel as a sibling of `values`, keyed by relation id
    // and carrying record ids as strings. `parseMutationInput` reads them
    // through `uuidRecord`, so a string is the native form and no coercion is
    // owed -- unlike field values, whose typed-wire question is `U7`'s.
    //
    // An unselected relation is OMITTED rather than sent as "". That keeps the
    // refusal for a missing REQUIRED relation where it is already declared and
    // discriminating -- on the provider, by name -- instead of turning it into
    // a uuid-parse failure on an empty string.
    const systemInput = createSystemInput(operation, legalEntitySelection);
    // LINK-START-1: blank is filled in; ticked "leave empty" is not.
    const leftEmpty = leftEmptyOf(submission);
    return {
      recordId: submission.recordId ?? '',
      ...(leftEmpty.length ? { [LEFT_EMPTY_INPUT]: leftEmpty } : {}),
      relations: relationInput(submission),
      ...systemInput,
      values,
    };
  }
  const recordId = submission.recordId ?? '';
  const expectedRevision = Number.parseInt(
    submission.expectedRevision ?? '',
    10,
  );
  // The open-item void contract takes an explicit argument object, with the
  // words the person gave (MONEY-ASKS-1). Construct the same command for
  // preview and confirmation.
  if (
    intent === 'command' &&
    operation.capabilityId === OPEN_ITEM_VOID_CAPABILITY
  )
    return {
      expectedRevision,
      recordId,
      arguments: voidArguments(submission) ?? {},
    };
  return intent === 'update'
    ? { expectedRevision, patch: values, recordId }
    : {
        expectedRevision,
        recordId,
        // BILLED-STANDS-1: why the rest will never be billed, with the yes.
        ...(operation.transition && typedRestOf(submission)
          ? { [BILLED_REST]: { ...typedRestOf(submission)! } }
          : {}),
        // CREDIT-LIMIT-2: the figures the page showed go along with the yes.
        ...(operation.transition &&
        typeof submission[FIGURES_SEEN] === 'string' &&
        submission[FIGURES_SEEN]
          ? { [FIGURES_SEEN]: submission[FIGURES_SEEN] }
          : {}),
      };
}

/** CREDIT-FREES-1: the posted answer at a credit; null: not answered yet. */
const creditAgainOf = (submission: SurfaceRuntimeSubmission) => {
  const said = submission[VOID_AGAIN_FIELD];
  return said === 'bill' || said === 'notBilled' ? said : null;
};

/** CREDIT-FREES-1: these lines of the invoice a credit names, with their words
 * and amounts, under the person's own right to read them. */
async function dueOfCredit(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  operationId: string,
  company: string,
  lineIds: readonly string[],
  invoiceId?: string,
): Promise<VoidDue> {
  const unread = { status: 'notShown' as const };
  const own = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((one) => one.operationId === operationId);
  const binding = own && 'openItem' in own ? own.openItem : undefined;
  const credits = isOpenItemIssue(binding) ? binding.item.credits : undefined;
  if (!credits || !gateways.itemVoids) return unread;
  const due = await gateways.itemVoids
    .due(view, credits.invoice.entityId, company, invoiceId ?? null, lineIds)
    .catch(() => unread);
  // Never "nothing": the question is asked all the same.
  return due.status === 'none' ? unread : due;
}

/** MONEY-ASKS-1: the posted answer of a void, or null: not answered yet. */
function voidArguments(
  submission: SurfaceRuntimeSubmission,
): { readonly reason: string; readonly again?: 'bill' | 'notBilled' } | null {
  const answer = VoidArguments.safeParse({
    reason: submission[VOID_REASON_FIELD] ?? '',
    ...(submission[VOID_AGAIN_FIELD]
      ? { again: submission[VOID_AGAIN_FIELD] }
      : {}),
  });
  return answer.success && 'reason' in answer.data
    ? {
        reason: answer.data.reason,
        ...(answer.data.again && { again: answer.data.again }),
      }
    : null;
}

function createSystemInput(
  operation: CompiledSurfaceDataBinding['operations'][number],
  legalEntitySelection: readonly string[],
): Readonly<Record<string, string>> {
  const argumentKey = operation.systemInputArgumentKey;
  if (argumentKey === null) {
    if (legalEntitySelection.length !== 0) {
      throw new InvalidSurfaceSubmissionError(
        'an unscoped create cannot accept a legal-entity operand',
      );
    }
    return Object.freeze({});
  }
  if (legalEntitySelection.length !== 1) {
    throw new InvalidSurfaceSubmissionError(
      'a scoped create requires exactly one legal-entity operand',
    );
  }
  return Object.freeze({ [argumentKey]: legalEntitySelection[0]! });
}

type SurfaceOperationInput = Record<
  string,
  RuntimeViewContract.ImmutableJsonValue
>;

type FormFieldMutation =
  | { readonly kind: 'clear' }
  | { readonly kind: 'nothing' }
  | {
      readonly kind: 'set';
      readonly value: boolean | string;
    };

const EMPTY_INTENTS = Object.freeze(['clear', 'emptyText', 'nothing'] as const);
type EmptyIntent = (typeof EMPTY_INTENTS)[number];

class InvalidSurfaceSubmissionError extends Error {
  override readonly name = 'InvalidSurfaceSubmissionError';
}

/**
 * The form body is strings only. This is the single seam that turns those
 * validated strings into the provider's JSON value domain.
 *
 * Its result is discriminated before the object is built, so `nothing`,
 * `clear`, and `set` cannot collapse into the same provider input. The raw
 * request still needs runtime validation because it is untrusted bytes; a
 * malformed boolean or empty-intent spelling is refused before invocation.
 */
function fieldInput(
  surface: CompiledSurfaceDefinition,
  operation: CompiledSurfaceDataBinding['operations'][number],
  intent: SurfaceOperationIntent,
  submission: SurfaceRuntimeSubmission,
  dateTime: ReadonlyMap<string, unknown> = new Map(),
  workingCompany?: string,
): Readonly<Record<string, RuntimeViewContract.ImmutableJsonValue>> {
  const fields = new Map(
    (operation.inputFields ?? []).map((field) => [field.fieldId, field]),
  );
  const entries: Array<
    readonly [string, RuntimeViewContract.ImmutableJsonValue]
  > = [];
  // An omitted field is never rendered and never read: a submission naming
  // one changes nothing, as a key naming no form field never does.
  for (const fieldId of formFieldIds(surface)) {
    const field = fields.get(fieldId);
    const mutation = formFieldMutation(
      field,
      intent,
      enumChoiceFromWords(surface, fieldId, submission[`value:${fieldId}`]),
      submission[`${FORM_EMPTY_INTENT_PREFIX}${fieldId}`],
    );
    if (mutation.kind === 'nothing') continue;
    if (dateTime.has(fieldId) && mutation.kind === 'set') {
      const entered = dateTimeFromForm(`value:${fieldId}`, submission);
      const binding = dateTime.get(fieldId) as
        { zoneSource?: { kind?: string } } | undefined;
      if (entered.kind === 'set') {
        const company =
          workingCompany ?? submission[`value:${fieldId}:company`];
        entries.push([
          fieldId,
          binding?.zoneSource?.kind === 'companyBusinessCalendar' && company
            ? { ...entered.value, companyId: company }
            : entered.value,
        ]);
      }
      continue;
    }
    if (field?.kind === 'addressFieldType' && mutation.kind === 'set') {
      try {
        entries.push([
          fieldId,
          addressFromForm('value:' + fieldId, submission),
        ]);
      } catch {
        invalidFormSubmission();
      }
      continue;
    }
    entries.push([fieldId, mutation.kind === 'clear' ? null : mutation.value]);
  }
  return Object.freeze(Object.fromEntries(entries));
}

/**
 * OWNER-JOURNEYS-5: a long closed list is a box with suggestions that show
 * each option's words (`renderEnumControl`). Words that name exactly one
 * option become that option; an option id is kept as posted (an older page),
 * and anything else goes on to the provider, which refuses it by name.
 */
export function enumChoiceFromWords(
  surface: Pick<CompiledSurfaceDefinition, 'fields'>,
  fieldId: string,
  raw: string | undefined,
): string | undefined {
  if (raw === undefined || raw === '') return raw;
  const field = surface.fields?.find((entry) => entry.fieldId === fieldId);
  if (field?.kind !== 'enumFieldType') return raw;
  if (field.options.some((option) => option.optionId === raw)) return raw;
  const words = raw.trim();
  const named = field.options.filter((option) => option.label === words);
  return named.length === 1 ? named[0]!.optionId : raw;
}

function formFieldMutation(
  field: CompiledSurfaceInputField | undefined,
  intent: SurfaceOperationIntent,
  rawValue: string | undefined,
  rawEmptyIntent: string | undefined,
): FormFieldMutation {
  // Every required-text update has a two-member wire subject. Refuse complete
  // subject erasure before the generic absent-primary return can interpret it
  // as “leave alone.” The absent-primary branch below owns primary-only
  // erasure; readEmptyIntent owns companion-only erasure and invalid values.
  if (
    intent === 'update' &&
    field?.required === true &&
    field.kind === 'textFieldType' &&
    rawValue === undefined &&
    rawEmptyIntent === undefined
  ) {
    invalidFormSubmission();
  }
  if (rawValue === undefined) {
    if (rawEmptyIntent !== undefined || (field && !field.required)) {
      invalidFormSubmission();
    }
    return { kind: 'nothing' };
  }

  if (!field) {
    if (rawEmptyIntent !== undefined) invalidFormSubmission();
    return { kind: 'set', value: rawValue };
  }

  const emptyIntent = readEmptyIntent(field, intent, rawEmptyIntent);
  if (rawValue !== '') {
    // CUSTOMIZE-6: an exact decimal posts in canonical form ("1250.00" is
    // 1250), and a text area's CRLF line breaks are one character each.
    if (DECIMAL_KINDS.includes(field.kind))
      return { kind: 'set', value: canonicalDecimal(rawValue) ?? rawValue };
    if (field.kind === 'textFieldType')
      return { kind: 'set', value: rawValue.replace(/\r\n?/gu, '\n') };
    if (field.kind !== 'booleanFieldType') {
      return { kind: 'set', value: rawValue };
    }
    if (rawValue === 'true') return { kind: 'set', value: true };
    if (rawValue === 'false') return { kind: 'set', value: false };
    invalidFormSubmission();
  }

  if (field.required) {
    // Every required text update carries a companion: `nothing` preserves an
    // unavailable historical value, while `emptyText` states the real value
    // "". Requiring that companion makes its deletion a refusal rather than an
    // accidental empty-text write. A non-empty replacement returns above as
    // `set` regardless of the companion's conditional blank meaning.
    if (emptyIntent === 'nothing') {
      return { kind: 'nothing' };
    }
    if (field.kind === 'textFieldType') {
      return { kind: 'set', value: '' };
    }
    invalidFormSubmission();
  }
  switch (emptyIntent) {
    case 'nothing':
      return { kind: 'nothing' };
    case 'clear':
      return { kind: 'clear' };
    case 'emptyText':
      return { kind: 'set', value: '' };
  }
  invalidFormSubmission();
}

function readEmptyIntent(
  field: CompiledSurfaceInputField,
  operationIntent: SurfaceOperationIntent,
  value: string | undefined,
): EmptyIntent | null {
  if (field.required) {
    if (operationIntent !== 'update') {
      if (value !== undefined) invalidFormSubmission();
      return null;
    }
    if (field.kind === 'textFieldType') {
      if (value === 'nothing' || value === 'emptyText') return value;
      invalidFormSubmission();
    }
    if (value === undefined) return null;
    if (value === 'nothing') return 'nothing';
    invalidFormSubmission();
  }
  if (!EMPTY_INTENTS.includes(value as EmptyIntent)) {
    invalidFormSubmission();
  }
  if (
    (value === 'clear' && operationIntent !== 'update') ||
    (value === 'emptyText' && field.kind !== 'textFieldType')
  ) {
    invalidFormSubmission();
  }
  return value as EmptyIntent;
}

type FormFieldRefusal = {
  fieldIds: readonly string[];
  message: string;
  proposedValues: Readonly<Record<string, unknown>>;
  proposedRelations?: Readonly<Record<string, unknown>>;
  leftEmpty?: readonly string[];
  suggested?: Readonly<Record<string, string>>;
  suggestedOptions?: Readonly<Record<string, SurfaceRelationPickerOption>>;
};

function formFieldRefusal(
  fieldIds: readonly string[],
  input: SurfaceOperationInput,
): FormFieldRefusal {
  // The existing catalog entry for a form input the contract refuses; the
  // field itself is named by aria-invalid beside its control.
  const message = surfaceMessage('OPERATION_INPUT_INVALID');
  const values = (input.values ?? input.patch) as
    Readonly<Record<string, unknown>> | undefined;
  const relations = input.relations;
  return {
    fieldIds,
    message: `${message.sentence}.${message.nextAction ? ` ${message.nextAction}` : ''}`,
    proposedValues: values ?? {},
    ...(relations && typeof relations === 'object' && !Array.isArray(relations)
      ? { proposedRelations: relations as Readonly<Record<string, unknown>> }
      : {}),
    ...leftEmptyShown(input),
  };
}

/** The name of a record a link may be set to, read by this person's own right;
 * null where they may not see it, or not what it is called. */
async function linkedOption(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  binding: CompiledSurfaceDataBinding,
  company: string | null,
  relationId: string,
  recordId: string,
): Promise<SurfaceRelationPickerOption | null> {
  const { relationInputs } = binding;
  const target =
    relationInputs.status === 'known'
      ? relationInputs.relationInputs.find(
          (one) => one.relationId === relationId,
        )?.targetEntityId
      : null;
  const list = target && pickerListSurfaceFor(view, surfaces, target);
  if (!list) return null;
  const record = await workspaceGet(
    view,
    gateways.queryGateway,
    `${target.replace(':entity.', ':query.')}_get`,
    company,
    recordId,
  ).catch(() => null);
  const name = list.binding.displayFieldId;
  if (!record || !name || !labelShown([record], name)) return null;
  const label = labelOrName(
    view.projections.query.payload,
    record,
    name,
    record.displayValues?.[name] ?? record.values[name] ?? null,
  );
  return typeof label === 'string' && label.trim() !== ''
    ? { label, recordId }
    : null;
}

/** The form again, with what it suggests for the links left blank; null when
 * there is nothing to suggest, or the person has seen it already. */
async function suggestionsFor(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  operation: CompiledSurfaceDataBinding['operations'][number],
  input: SurfaceOperationInput,
  submission: SurfaceRuntimeSubmission,
): Promise<FormFieldRefusal | null> {
  const relations = (input.relations ?? {}) as Readonly<Record<string, string>>;
  const company = operation.systemInputArgumentKey
    ? input[operation.systemInputArgumentKey]
    : null;
  const left = leftEmptyShown(input).leftEmpty ?? [];
  const asked = (
    await gateways.operationGateway.suggestLinks(
      view,
      operation.operationId,
      relations,
      typeof company === 'string' ? company : null,
    )
  ).filter(
    ({ relationId }) =>
      submission[`${SUGGESTION_SEEN}${relationId}`] !== 'yes' &&
      !left.includes(relationId),
  );
  // Only somebody the form can show already chosen is suggested.
  const found: (SuggestedLink & { option: SurfaceRelationPickerOption })[] = [];
  for (const one of asked) {
    const option = await linkedOption(
      view,
      gateways,
      selection.surfaces,
      binding,
      typeof company === 'string' ? company : null,
      one.relationId,
      one.recordId,
    );
    if (option) found.push({ ...one, option });
  }
  if (!found.length) return null;
  return {
    ...formFieldRefusal([], input),
    suggestedOptions: Object.fromEntries(
      found.map(({ relationId, option }) => [relationId, option]),
    ),
    message: SUGGESTED_FIRST,
    proposedRelations: {
      ...relations,
      ...Object.fromEntries(
        found.map(({ relationId, recordId }) => [relationId, recordId]),
      ),
    },
    suggested: Object.fromEntries(
      found.map(({ relationId, from }) => [relationId, from]),
    ),
  };
}

/** LINK-START-1: a refused form comes back with its boxes as they were. */
const leftEmptyShown = (
  input: SurfaceOperationInput,
): { readonly leftEmpty?: readonly string[] } =>
  Array.isArray(input[LEFT_EMPTY_INPUT])
    ? { leftEmpty: input[LEFT_EMPTY_INPUT] as readonly string[] }
    : {};

/** The required text fields a create states as blank, refused by name. */
function blankRequiredTextRefusal(
  operation: CompiledSurfaceDataBinding['operations'][number],
  input: SurfaceOperationInput,
): FormFieldRefusal | null {
  const values = input.values as Readonly<Record<string, unknown>> | undefined;
  const blank = (operation.inputFields ?? [])
    .filter(
      (field) =>
        field.required &&
        field.kind === 'textFieldType' &&
        typeof values?.[field.fieldId] === 'string' &&
        (values[field.fieldId] as string).trim() === '',
    )
    .map((field) => field.fieldId);
  return blank.length ? formFieldRefusal(blank, input) : null;
}

/**
 * A refused date-time entry (ADR-0087) comes back as a field error on the
 * same form with the typed values preserved; a repeated hour carries both
 * offsets so the control asks for one.
 */
function dateTimeEntryRefusal(
  error: unknown,
  input: SurfaceOperationInput,
): {
  fieldIds: readonly string[];
  message: string;
  proposedValues: Readonly<Record<string, unknown>>;
  leftEmpty?: readonly string[];
} | null {
  if (
    !(error instanceof Error) ||
    !('code' in error) ||
    error.code !== 'MODULE_FIELD_VALUE_INVALID' ||
    !('details' in error) ||
    !('subjectId' in error) ||
    typeof error.subjectId !== 'string'
  )
    return null;
  const details = error.details as Record<string, string>;
  if (!details.reason?.startsWith('DATE_TIME_')) return null;
  const values = (input.values ?? input.patch) as
    Record<string, unknown> | undefined;
  if (!values || typeof values !== 'object') return null;
  const entered = values[error.subjectId] as Record<string, unknown> | null;
  return {
    fieldIds: [error.subjectId],
    message: error.message,
    proposedValues: {
      ...values,
      [error.subjectId]: {
        ...(entered ?? {}),
        ...(details.offsets
          ? { offsets: details.offsets.split(',').map(Number) }
          : {}),
      },
    },
    ...leftEmptyShown(input),
  };
}

function invalidFormSubmission(): never {
  throw new InvalidSurfaceSubmissionError(
    'form field submission does not match its pinned input contract',
  );
}

// The wire's `intent` parser is deliberately gone rather than kept alongside
// the id. It was a SECOND spelling of the closed vocabulary already declared
// in surface-contract.ts, and with the operation resolved from the binding the
// intent is read off that operation -- one authority, and a posted `intent`
// can no longer disagree with the operation it accompanies.

/**
 * Selection, and it can select from nothing else. `binding.operations` and one
 * posted string are the whole input, so there is no second axis to branch on
 * and no submission in scope to reach for.
 */
function boundOperation(
  binding: CompiledSurfaceDataBinding,
  postedOperationId: string | undefined,
): CompiledSurfaceDataBinding['operations'][number] | undefined {
  return binding.operations.find(
    (candidate) => candidate.operationId === postedOperationId,
  );
}

/**
 * The ONE construction site for a gateway request, and the argument list is
 * the control rather than a convention.
 *
 * `submission` is deliberately absent. A source scan asserting "the posted id
 * is only ever compared against the binding" is still a source scan: it stays
 * green against
 *
 *   submission.selectorBypass === '1' ? binding.operations[0] : find(...)
 *
 * because the compliant comparison is still written, and identically against a
 * spread that overrides the compliant member. Neither is expressible in here,
 * because the wire is not a parameter. That is ADR-0048 §2's `keyof typeof`
 * move applied one layer over: make the wrong thing INEXPRESSIBLE, not
 * detectable.
 *
 * The envelope is built member by member with no spread, so `input` -- which
 * does legitimately come from the wire -- cannot reach `operationId` either.
 *
 * **What this does not do**, stated rather than left to be discovered: it does
 * not constrain how the caller obtained `operation`. It guarantees that the id
 * the gateway receives is the id of whatever operation was resolved, never a
 * posted one. That the resolution itself reads only the binding is what
 * `boundOperation` above and the architecture ratchet hold.
 */
export function semanticOperationRequestFor(
  operation:
    | CompiledSurfaceDataBinding['operations'][number]
    | RegisteredOperationDefinition,
  input: SurfaceOperationInput,
  confirmationGrant: string | null,
  idempotencyKey: string,
): {
  readonly confirmationGrant: string | null;
  readonly idempotencyKey: string;
  readonly input: SurfaceOperationInput;
  readonly operationId: string;
  readonly schemaVersion: typeof SEMANTIC_OPERATION_REQUEST_VERSION;
} {
  return Object.freeze({
    confirmationGrant,
    idempotencyKey,
    input,
    operationId: operation.operationId,
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
  });
}

function operationDiagnostic(
  code: Exclude<
    OperationDiagnosticCode,
    | 'OPERATION_COST_RECORD_UNAVAILABLE'
    | 'OPERATION_LEGAL_ENTITY_INACTIVE'
    | 'OPERATION_RECORD_CHANGED'
    | 'OPERATION_REFUSED'
    | 'OPERATION_SLIP_WAITING'
    | 'OPERATION_STOCK_NOT_PREPARED'
    | 'OPERATION_STOCK_SHORT'
    | 'OPERATION_TRACKING_NUMBER'
  >,
  statusCode: number,
  refusal?: unknown,
): SurfaceRuntimeResponse {
  return renderApplicationDiagnostic(statusCode, { code }, refusal);
}

/** OPEN-ITEM-TARGET-CHOICE-1: the posted field naming the chosen credit. */
const TARGET_ISSUE_SOURCE_FIELD = 'targetIssueSource';

/** MONEY-TO-BANK-1: the posted field naming the picked cash account. */
const CASH_ACCOUNT_FIELD = 'cashAccount';

/** PREPAID-SPREAD-1: the posted field naming the bill to end early. */
const SPREAD_END_FIELD = 'endsRecord';

/** Refusals that mean the chosen credit cannot pay the issued record now. */
const TARGET_ISSUE_SOURCE_REFUSALS: ReadonlySet<string> = new Set([
  'openItem.sourceNotOpen',
  'openItem.exceedsBalance',
  'openItem.counterpartyMismatch',
  'openItem.currencyMismatch',
  'openItem.companyMismatch',
  'openItem.recordMissing',
]);

/**
 * OPEN-ITEM-TARGET-CHOICE-1: where a target issue's credits are listed and
 * read, all from this request's release: the apply operation the binding
 * names, the one list surface for the credit type, and the credit type's own
 * issue read. Null for every other operation, or when any is missing.
 */
function targetIssueSourceAuthority(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  operationId: string,
): {
  readonly applyOperationId: string;
  readonly list: PickerListSurface;
  readonly numberFieldId: string;
  readonly readQueryId: string;
} | null {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  // Only a registered capability operation carries an open-item binding.
  const openItemOf = (op: (typeof catalog)[number]) =>
    'openItem' in op
      ? (op as { readonly openItem?: OpenItemOperationBinding }).openItem
      : undefined;
  const own = catalog.find((op) => op.operationId === operationId);
  const binding = own ? openItemOf(own) : undefined;
  if (!isOpenItemTargetIssue(binding)) return null;
  const sourceEntityId = binding.apply.source.entityId;
  const reads = catalog.filter((op) => {
    const issue = openItemOf(op);
    return (
      op.lifecycle === 'active' &&
      isOpenItemIssue(issue) &&
      issue.item.entityId === sourceEntityId
    );
  });
  const list = pickerListSurfaceFor(view, surfaces, sourceEntityId);
  const read = reads.length === 1 ? reads[0] : undefined;
  if (!list || !read || !('readBackQueryId' in read)) return null;
  return {
    applyOperationId: binding.applyOperationId,
    list,
    numberFieldId: binding.apply.source.numberFieldId,
    readQueryId: read.readBackQueryId,
  };
}

/** OPEN-ITEM-TARGET-CHOICE-1: credits the picker can tell apart. */
export interface TargetIssueSourceChoices {
  readonly options: readonly SurfaceRelationPickerOption[];
  /** Credits left out because nothing visible tells them apart. */
  readonly withheld: number;
}

/**
 * One distinct visible reference per credit, from the list's own visible
 * values only: its name with its issued number when the list shows the
 * number, else the name alone. Two credits whose references still match
 * cannot be told apart, so neither is offered; a credit with no visible
 * name or number is not offered either (no record ID stands in).
 */
export function targetIssueSourceChoices(
  records: readonly Pick<
    SemanticRecordDto,
    'recordId' | 'values' | 'displayValues'
  >[],
  displayFieldId: string | null,
  numberFieldId: string,
): TargetIssueSourceChoices {
  const visible = (
    record: (typeof records)[number],
    fieldId: string | null,
  ) => {
    if (!fieldId) return null;
    const value =
      record.displayValues?.[fieldId] ?? record.values[fieldId] ?? null;
    // Treat an invisible field as absent. Keep joiners in displayed names
    // where they shape text, but never rely on them to distinguish choices.
    if (
      typeof value !== 'string' ||
      !value.replace(/\p{Default_Ignorable_Code_Point}/gu, '').trim()
    )
      return null;
    return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
  };
  const named = records.flatMap((record) => {
    const name = visible(record, displayFieldId);
    const number = visible(record, numberFieldId);
    const label =
      name && number && name !== number
        ? `${name} · ${number}`
        : (number ?? name);
    return label ? [{ target: record.recordId, label }] : [];
  });
  // The shared guard needs the whole list to withhold both a reordered
  // name and the ordinary reference it could mimic.
  const options = distinctStaffReferences(named)
    .map(({ target, label }) => Object.freeze({ recordId: target, label }))
    .sort((left, right) => left.label.localeCompare(right.label));
  return Object.freeze({
    options: Object.freeze(options),
    withheld: records.length - options.length,
  });
}

// No amount arithmetic or currency conversion. The issuer's own state and
// exact, visible residual determine whether a row belongs in this view.
function outstanding(
  item: OpenItemTypeBinding,
  row: SemanticRecordDto,
  currency: string,
) {
  const v = row.values;
  const state = v[item.stateFieldId];
  const balance = v[item.balanceFieldId];
  if (
    row.entityId !== item.entityId ||
    row.archived ||
    (state !== item.states.open && state !== item.states.partiallySettled) ||
    v[item.currencyFieldId] !== currency ||
    typeof balance !== 'string' ||
    !/^[0-9]+(?:\.[0-9]+)?$/u.test(balance) ||
    !/[1-9]/u.test(balance) ||
    (balance.split('.')[1]?.length ?? 0) > item.scale
  )
    return null;
  return balance;
}

export function openBalanceRows(
  item: OpenItemTypeBinding,
  currency: string,
  display: string | null,
  records: readonly SemanticRecordDto[],
) {
  const allowed = new Map<string, string>();
  for (const r of records) {
    const amount = outstanding(item, r, currency);
    if (amount) allowed.set(r.recordId, amount);
  }
  // Check ambiguity against every document on the list, including settled ones.
  return targetIssueSourceChoices(
    records,
    display,
    item.numberFieldId,
  ).options.flatMap(({ recordId, label }) => {
    const balance = allowed.get(recordId);
    return balance ? [{ recordId, label, balance }] : [];
  });
}

const balancesUnavailable =
  '<p role="status">Open balances could not be shown. Check the document list.</p>';

// Resolve the one ordinary application from the pinned release. A form
// cannot choose an operation, a party, a company or the direction of payment.
// DEPOSIT-HOLD-1: `held` names a held-money application instead; it is only
// ever released, so it never hides or replaces the ordinary one.
function paymentRoute(
  detail: CompiledSurfaceDataBinding,
  held?: CompiledSurfaceDataBinding['operations'][number],
) {
  const holds = held?.paymentApplication?.holds;
  const get = detail.query;
  if (
    get.queryType !== 'get' ||
    get.readModel ||
    get.lifecycle !== 'active' ||
    get.legalEntityScope?.cardinality !== 'exactlyOne'
  )
    return null;
  const candidates = detail.operations.filter(
    (op) => op.paymentApplication && op.paymentApplication.holds === holds,
  );
  const operation = held ? candidates.find((op) => op === held) : candidates[0];
  if ((!held && candidates.length !== 1) || !operation?.paymentApplication)
    return null;
  return {
    operation,
    operationId: operation.operationId,
    ...operation.paymentApplication,
    get,
    scope: get.legalEntityScope.operand.parameterId,
  };
}
/** DEPOSIT-HOLD-1: one route per type of held money this receipt can fund. */
const heldRoutes = (detail: CompiledSurfaceDataBinding) =>
  detail.operations.flatMap((op) => {
    if (!op.paymentApplication?.holds) return [];
    const route = paymentRoute(detail, op);
    return route ? [route] : [];
  });
type PaymentRoute = NonNullable<ReturnType<typeof paymentRoute>>;
type PaymentGateways = Pick<
  SurfaceRuntimeGateways,
  'queryGateway' | 'operationGateway'
>;

async function paymentAccess(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  route: PaymentRoute,
  company: string,
  surfaces: readonly CompiledSurfaceDefinition[],
) {
  const {
    operationId,
    item: { target },
  } = route;
  if (
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [operationId],
      company,
    )) !== 'eligible'
  )
    return null;
  return paymentList(view, surfaces, target.entityId);
}

function paymentList(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  entityId: string,
) {
  const list = pickerListSurfaceFor(view, surfaces, entityId);
  if (!list || list.binding.query.queryType !== 'list') return null;
  const query = pickerEnumerationQuery(view, list.surface, list.binding.query);
  if (
    query.queryType !== 'list' ||
    query.readModel ||
    query.sourceEntityId !== entityId ||
    !query.legalEntityScope
  )
    return null;
  return {
    list,
    query,
    companyParameter: query.legalEntityScope.operand.parameterId,
    single: query.legalEntityScope.cardinality === 'exactlyOne',
  };
}

async function readPayment(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  route: PaymentRoute,
  company: string,
  recordId: string,
) {
  const {
    item: { source },
    get,
    scope,
  } = route;
  const result = await gateways.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: get.queryId,
    arguments: {
      [scope]: company,
      recordId,
      relationTargets: [source.counterpartyRelationId],
    },
  });
  const current = result.records[0];
  if (
    result.outcome !== 'exact' ||
    result.records.length !== 1 ||
    current?.recordId !== recordId ||
    current.entityId !== source.entityId ||
    current.archived
  )
    return null;
  const party =
    current.relationLabels?.[source.counterpartyRelationId]?.recordId;
  if (!party) return null;
  return { current, party };
}

async function paymentTargets(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  access: NonNullable<Awaited<ReturnType<typeof paymentAccess>>>,
  route: PaymentRoute,
  company: string,
  party: string,
  currency: string,
) {
  const { target } = route.item;
  const referenceScope = {
    relationId: target.counterpartyRelationId,
    recordId: party,
  };
  const records = await scopedPaymentRows(
    view,
    gateways,
    access,
    company,
    referenceScope,
  );
  if (!records) return null;
  const rows = openBalanceRows(
    target,
    currency,
    access.list.binding.displayFieldId,
    records,
  );
  return rows;
}

async function scopedPaymentRows(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  access: NonNullable<ReturnType<typeof paymentList>>,
  company: string,
  referenceScope: { relationId: string; recordId: string },
  relationLabels: {
    relationId: string;
    queryId: string;
    fieldId: string;
  }[] = [],
) {
  const { query, single, companyParameter } = access;
  const page = await gateways.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: query.queryId,
    arguments: {
      [companyParameter]: single ? company : [company],
      includeArchived: false,
      list: {
        cursor: null,
        matchMode: 'substring',
        pageSize: query.maximumResultCount,
        relationLabels,
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        search: '',
        sort: [],
        referenceScope,
      },
    },
  });
  if (page.outcome !== 'exact') return null;
  const { records, listCoverage } = requireSharedListResult(page);
  if (!coversParty(listCoverage, referenceScope)) return null;
  return records;
}

// A partial list could look just like a fully explained payment. Disclose no
// lines unless every label is readable and the exact sum agrees with the
// payment. The same document can legitimately receive multiple applications.
export function appliedPaymentRows(
  item: PaymentRoute['item'],
  applied: string,
  currency: string,
  documents: readonly SemanticRecordDto[],
  records: readonly SemanticRecordDto[],
) {
  return (
    appliedPaymentLines(item, applied, currency, documents, records)?.map(
      ({ number, amount }) => ({ number, amount }),
    ) ?? null
  );
}

/**
 * BUILDER-UNAPPLY-FORM-1: the same verified rows with each application's own
 * record ID, so one shown row can be released and nothing else can.
 */
export function appliedPaymentLines(
  item: PaymentRoute['item'],
  applied: string,
  currency: string,
  documents: readonly SemanticRecordDto[],
  records: readonly SemanticRecordDto[],
  /** DEPOSIT-HOLD-1: applied through this payment's other application types,
   * read whole, so the lines and it must still make the exact sum. */
  elsewhere = 0n,
) {
  const { application, source, target } = item;
  const visible = new Map(
    documents
      .filter(
        (row) =>
          row.entityId === target.entityId &&
          !row.archived &&
          row.values[target.currencyFieldId] === currency,
      )
      .map((row) => [row.recordId, row.values[target.numberFieldId]]),
  );
  const seen = new Set<string>();
  const numbers = new Map<string, string>();
  const rows: { recordId: string; number: string; amount: string }[] = [];
  let total = elsewhere;
  try {
    for (const record of records) {
      const link = record.relationLabels?.[application.targetRelationId];
      const value = link?.recordId && visible.get(link.recordId);
      const number = typeof value === 'string' ? value.trim() : null;
      const amount = record.values[application.amountFieldId];
      if (
        record.archived ||
        record.entityId !== application.entityId ||
        !record.recordId ||
        seen.has(record.recordId) ||
        !number ||
        !link?.recordId ||
        link.label?.trim() !== number ||
        (numbers.has(number) && numbers.get(number) !== link.recordId) ||
        typeof amount !== 'string'
      )
        return null;
      const units = openItemUnits(amount, source.scale);
      if (units <= 0n) return null;
      seen.add(record.recordId);
      numbers.set(number, link.recordId);
      total += units;
      rows.push({ recordId: record.recordId, number, amount });
    }
    if (total === 0n || total !== openItemUnits(applied, source.scale))
      return null;
  } catch {
    return null;
  }
  return rows;
}

/**
 * The payment's verified application rows under this person's own reads, or
 * null when they cannot be shown whole. Shared by the applied amounts and the
 * release review, so both see exactly the same rows.
 */
async function verifiedApplications(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  route: PaymentRoute,
  company: string,
  record: SemanticRecordDto,
  surfaces: readonly CompiledSurfaceDefinition[],
  currency: string,
) {
  const { application, source, target } = route.item;
  const applied = record.values[source.appliedFieldId];
  const lines = paymentList(view, surfaces, application.entityId);
  const documents = paymentList(view, surfaces, target.entityId);
  if (!lines || !documents || typeof applied !== 'string') return null;
  const read = await readPayment(
    view,
    gateways,
    route,
    company,
    record.recordId,
  );
  if (!read || read.current.revision !== record.revision) return null;
  // List the documents under their own read policy. A relation label
  // alone does not establish that a document is visible to this user.
  const visible = await scopedPaymentRows(view, gateways, documents, company, {
    relationId: target.counterpartyRelationId,
    recordId: read.party,
  });
  if (!visible) return null;
  const records = await scopedPaymentRows(
    view,
    gateways,
    lines,
    company,
    { relationId: application.sourceRelationId, recordId: record.recordId },
    [
      {
        relationId: application.targetRelationId,
        fieldId: target.numberFieldId,
        queryId: documents.query.queryId,
      },
    ],
  );
  if (!records) return null;
  // The document each shown line names, as this person's own list read it.
  const named = (rows: ReturnType<typeof appliedPaymentLines>) =>
    rows?.map((row) => {
      const id = records.find((line) => line.recordId === row.recordId)
        ?.relationLabels?.[application.targetRelationId]?.recordId;
      const document = visible.find((one) => one.recordId === id);
      return { ...row, document };
    }) ?? null;
  // The other application types are read only when these lines leave part of
  // the applied amount unexplained, so their access is not needed otherwise.
  const own = appliedPaymentLines(
    route.item,
    applied,
    currency,
    visible,
    records,
  );
  if (own) return named(own);
  let elsewhere = 0n;
  for (const other of route.item.sourceLedger) {
    if (other.entityId === application.entityId) continue;
    const list = paymentList(view, surfaces, other.entityId);
    const rows =
      list &&
      (await scopedPaymentRows(view, gateways, list, company, {
        relationId: other.relationId,
        recordId: record.recordId,
      }));
    if (!rows) return null;
    for (const row of rows) {
      const amount = row.values[other.amountFieldId];
      if (row.archived || typeof amount !== 'string') return null;
      elsewhere += openItemUnits(amount, source.scale);
    }
  }
  return named(
    appliedPaymentLines(
      route.item,
      applied,
      currency,
      visible,
      records,
      elsewhere,
    ),
  );
}

/**
 * CREDIT-PART-1: the operations one press on a held amount runs together: the
 * release, the void of the hold it was for and, when a document is chosen,
 * the receipt's ordinary application. Each is the released operation itself.
 */
function heldUse(
  view: RuntimeViewContract.RequestRuntimeView,
  detail: CompiledSurfaceDataBinding,
  route: PaymentRoute,
) {
  if (!route.holds || !route.unapply) return null;
  const voids = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter(
    (op) =>
      op.lifecycle === 'active' &&
      op.confirmation === 'humanRequired' &&
      'openItem' in op &&
      op.openItem?.bindingVersion === 'openItem.void/v1' &&
      op.openItem.item.entityId === route.item.target.entityId,
  );
  if (voids.length !== 1) return null;
  return {
    release: route.unapply.definition,
    void: voids[0]!,
    pay: paymentRoute(detail),
  };
}

/** The documents a held amount could pay now; none when it may not or they
 * cannot be read whole. */
async function heldUseTargets(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  pay: PaymentRoute | null,
  company: string,
  recordId: string,
  surfaces: readonly CompiledSurfaceDefinition[],
  currency: string,
) {
  if (!pay || pay.holds) return [];
  const access = await paymentAccess(view, gateways, pay, company, surfaces);
  const read =
    access && (await readPayment(view, gateways, pay, company, recordId));
  return (
    (access &&
      read &&
      (await paymentTargets(
        view,
        gateways,
        access,
        pay,
        company,
        read.party,
        currency,
      ))) ||
    []
  );
}

async function appliedPaymentDetails(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  detail: CompiledSurfaceDataBinding,
  route: PaymentRoute,
  company: string,
  record: SemanticRecordDto,
  surfaces: readonly CompiledSurfaceDefinition[],
  currency: string,
  surfaceId: string,
) {
  const unavailable =
    '<p role="status">Applied amounts could not be verified. Check the payment and the application list.</p>';
  try {
    const rows = await verifiedApplications(
      view,
      gateways,
      route,
      company,
      record,
      surfaces,
      currency,
    );
    if (!rows) return unavailable;
    // BUILDER-UNAPPLY-FORM-1: offer a release per row only to a person the
    // released unapply admits in this company; the review re-reads it all.
    const release =
      route.unapply &&
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [route.unapply.definition.operationId],
        company,
      )) === 'eligible'
        ? escapeHtml(
            paymentPath(
              surfaceId,
              record.recordId,
              route.scope,
              company,
              route.holds ? 'held' : 'applied',
            ),
          )
        : null;
    const use = release ? heldUse(view, detail, route) : null;
    const targets =
      use &&
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [use.void.operationId],
        company,
      )) === 'eligible'
        ? await heldUseTargets(
            view,
            gateways,
            use.pay,
            company,
            record.recordId,
            surfaces,
            currency,
          )
        : null;
    const title = route.holds ? 'Held amounts' : 'Applied amounts';
    if (!rows.length)
      return `<section aria-label="${title}"><h2>${title}</h2><p>None now.</p></section>`;
    return (
      `<section aria-label="${title}"><h2>${title}</h2>` +
      (route.holds
        ? '<p>This money is held for a record and owed back. Release it, then void the hold it was for. After that it can be refunded or applied to an invoice.</p>'
        : '') +
      '<table><thead><tr><th scope="col">Document</th><th scope="col">Amount applied</th>' +
      (release ? '<th scope="col">Correction</th>' : '') +
      '</tr></thead><tbody>' +
      rows
        .map(
          (row) =>
            '<tr><td>' +
            escapeHtml(row.number) +
            '</td><td>' +
            escapeHtml(currency + ' ' + row.amount) +
            '</td>' +
            (release
              ? '<td><form method="post" action="' +
                release +
                '"><input type="hidden" name="operationId" value="' +
                escapeHtml(route.operationId) +
                '"><input type="hidden" name="paymentAction" value="unapplyReview"><input type="hidden" name="expectedRevision" value="' +
                String(record.revision) +
                '"><input type="hidden" name="applicationId" value="' +
                escapeHtml(row.recordId) +
                '"><button type="submit">Release</button></form></td>'
              : '') +
            '</tr>',
        )
        .join('') +
      '</tbody></table>' +
      (targets && release
        ? '<h3>Use held money in one step</h3><p>This releases the amount, voids its hold and, if you choose a document, applies it there. Whatever is left stays the customer’s credit: refund it, apply it or hold it again.</p>' +
          rows
            .map(
              (row) =>
                `<form method="post" action="${release}"><input type="hidden" name="operationId" value="${escapeHtml(route.operationId)}"><input type="hidden" name="paymentAction" value="heldUseReview"><input type="hidden" name="expectedRevision" value="${String(record.revision)}"><input type="hidden" name="heldApplicationId" value="${escapeHtml(row.recordId)}"><p>${escapeHtml(row.number)} · ${escapeHtml(currency + ' ' + row.amount)}</p>` +
                (targets.length
                  ? '<label>Apply it to<select name="balanceTarget"><option value="">Nothing now, keep it as credit</option>' +
                    targets
                      .map(
                        (target) =>
                          `<option value="${escapeHtml(target.recordId)}">${escapeHtml(`${target.label} · ${currency} ${target.balance}`)}</option>`,
                      )
                      .join('') +
                    `</select></label><label>Amount to apply (${escapeHtml(currency)})<input name="balanceAmount" inputmode="decimal"></label>`
                  : '<p>No open document of this customer can be paid from it now.</p>') +
                '<button type="submit" class="primary-action">Review held money</button></form>',
            )
            .join('')
        : '') +
      '</section>'
    );
  } catch {
    return unavailable;
  }
}

function paymentPath(
  surface: string,
  record: string,
  scope: string,
  company: string,
  openBalances = '1',
) {
  return (
    '/?' +
    new URLSearchParams({
      surface,
      record,
      [scope]: company,
      openBalances,
    })
  );
}

/**
 * DEPOSIT-HOLD-1: the money held for this record, read from the holds that
 * link to it under this person's own access. Money released from a hold that
 * is not voided is no longer held but still booked, so it is its own line and
 * never in the total; the two together are what the liability account carries.
 * Nothing is shown in part: an unreadable list says so.
 */
async function heldMoneyDetails(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surfaces: readonly CompiledSurfaceDefinition[],
): Promise<string> {
  if (!detail.heldMoney) return '';
  const shown = await readHeldMoney(
    view,
    gateways,
    record.recordId,
    company,
    detail.heldMoney,
    surfaces,
  );
  if (!shown)
    return '<p role="status">Money held for this record could not be shown. Check the held money list before you close it.</p>';
  if (!shown.length) return '';
  const held = escapeHtml(heldTotal(shown, (row) => row.held));
  const unvoided = escapeHtml(heldTotal(shown, (row) => !row.funded));
  return (
    '<section class="panel" aria-label="Held money"><h2>Held money</h2>' +
    (held
      ? `<p><strong>${held} still held for this record and owed back.</strong> Release it from the receipt and void the hold before you close or cancel this record.</p>`
      : unvoided
        ? ''
        : '<p>Nothing is held for this record now.</p>') +
    (unvoided
      ? `<p><strong>${unvoided} was released but is still booked as held.</strong> Void the hold to correct the books. Until then the receipt cannot be used.</p>`
      : '') +
    '<table><thead><tr><th scope="col">Hold</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead><tbody>' +
    shown
      .map(
        (row) =>
          `<tr><td>${escapeHtml(row.number)}</td><td>${escapeHtml(heldAmount(row.currency, row.units))}</td><td>${row.held ? 'Held' : row.funded ? 'Given back to the customer’s credit' : 'Released, not voided yet'}</td></tr>`,
      )
      .join('') +
    '</tbody></table></section>'
  );
}

/** Every hold naming one record, whole, or undefined when any is unread. */
async function readHeldMoney(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  recordId: string,
  company: string,
  heldMoney: NonNullable<CompiledSurfaceDataBinding['heldMoney']>,
  surfaces: readonly CompiledSurfaceDefinition[],
) {
  try {
    const lines: NonNullable<ReturnType<typeof heldMoneyRows>> = [];
    for (const { item, relationId } of heldMoney) {
      const list = paymentList(view, surfaces, item.entityId);
      const rows =
        list &&
        (await scopedPaymentRows(view, gateways, list, company, {
          relationId,
          recordId,
        }));
      const read = rows && heldMoneyRows(item, rows);
      if (!read) return undefined;
      lines.push(...read);
    }
    return lines;
  } catch {
    return undefined;
  }
}

const heldAmount = (currency: string, units: bigint) =>
  `${currency} ${String(units / 100n)}.${String(units % 100n).padStart(2, '0')}`;

/** The rows that count, added up per currency, in words; empty for none. */
function heldTotal(
  rows: NonNullable<ReturnType<typeof heldMoneyRows>>,
  counts: (row: (typeof rows)[number]) => boolean,
) {
  const totals = new Map<string, bigint>();
  for (const row of rows)
    if (counts(row))
      totals.set(row.currency, (totals.get(row.currency) ?? 0n) + row.units);
  return [...totals]
    .map(([currency, units]) => heldAmount(currency, units))
    .join(' and ');
}

/**
 * OWNER-DEPOSIT-1: what a person reads when they confirm a move, on the
 * record's page or a board, of a record the books still owe money back for,
 * whether held or released from a hold that is not voided. Every such move, not only one named Close or Cancel:
 * the owner names the moves, and no closing move is then missed. It warns and
 * never refuses; the person may confirm.
 */
export function heldMoneyWarning(
  rows: ReturnType<typeof heldMoneyRows> | undefined,
): string | undefined {
  if (!rows)
    return 'Money held for this record could not be shown. Check the held money list before you close or cancel it.';
  const booked = heldTotal(rows, (row) => row.held || !row.funded);
  const first = rows.some((row) => row.held)
    ? 'release the money from the receipt and void the hold'
    : 'void the hold, whose money is already released';
  return booked
    ? `Still booked as held for this record and owed back: ${booked}. If this closes or cancels it, first ${first}. You can still confirm.`
    : undefined;
}

/** The warning for one move, read under this person's own access. The page a
 * move starts from may carry no holds (a board); the record page does. */
async function moveHeldMoneyWarning(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  binding: CompiledSurfaceDataBinding,
  surfaces: readonly CompiledSurfaceDefinition[],
  recordId: string | undefined,
  company: string | undefined,
): Promise<string | undefined> {
  const entity = binding.query.sourceEntityId;
  const heldMoney =
    binding.heldMoney ??
    surfaces.flatMap((surface) => {
      if (surface.surfaceRole !== 'record') return [];
      try {
        const own = readCompiledSurfaceDataBinding(view, surface);
        return own.query.sourceEntityId === entity && own.heldMoney
          ? [own.heldMoney]
          : [];
      } catch {
        return [];
      }
    })[0];
  if (!heldMoney || !recordId) return undefined;
  return heldMoneyWarning(
    company
      ? await readHeldMoney(
          view,
          gateways,
          recordId,
          company,
          heldMoney,
          surfaces,
        )
      : undefined,
  );
}

/** DEPOSIT-HOLD-1: issued holds only; null when any figure is missing. */
export function heldMoneyRows(
  item: OpenItemTypeBinding,
  records: readonly SemanticRecordDto[],
) {
  const rows: {
    number: string;
    currency: string;
    units: bigint;
    held: boolean;
    funded: boolean;
  }[] = [];
  for (const { values, archived, entityId } of records) {
    const state = values[item.stateFieldId];
    if (entityId !== item.entityId || archived) return null;
    if (state === item.states.draft) continue;
    const total = values[item.totalFieldId];
    const balance = values[item.balanceFieldId];
    const number = values[item.numberFieldId];
    const currency = values[item.currencyFieldId];
    if (
      typeof total !== 'string' ||
      typeof balance !== 'string' ||
      typeof number !== 'string' ||
      typeof currency !== 'string' ||
      item.scale !== 2 ||
      !Object.values(item.states).includes(String(state))
    )
      return null;
    try {
      const units = openItemUnits(total, item.scale);
      const released = openItemUnits(balance, item.scale);
      if (released > units) return null;
      const live = state !== item.states.void;
      // A hold is held as far as its credit still funds it. The rest was
      // released and stays booked as held until the hold is voided.
      if (!live || released < units)
        rows.push({
          number,
          currency,
          units: units - released,
          held: live,
          funded: true,
        });
      if (live && released > 0n)
        rows.push({
          number,
          currency,
          units: released,
          held: false,
          funded: false,
        });
    } catch {
      return null;
    }
  }
  return rows;
}

async function openBalances(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surfaceId: string,
  surfaces: readonly CompiledSurfaceDefinition[],
  show: string | null,
): Promise<string> {
  const holds = heldRoutes(detail);
  const route = paymentRoute(detail) ?? holds[0];
  if (!route) return '';
  const { source } = route.item;
  const currency = record.values[source.currencyFieldId];
  if (typeof currency !== 'string' || !currency.trim()) return '';
  const available = outstanding(source, record, currency);
  const applied = record.values[source.appliedFieldId];
  const state = record.values[source.stateFieldId];
  const hasApplications =
    (state === source.states.partiallySettled ||
      state === source.states.settled) &&
    typeof applied === 'string' &&
    /^[0-9]+(?:\.[0-9]+)?$/u.test(applied) &&
    /[1-9]/u.test(applied);
  if (hasApplications && show === 'held' && holds.length)
    return (
      await Promise.all(
        holds.map((held) =>
          appliedPaymentDetails(
            view,
            gateways,
            detail,
            held,
            company,
            record,
            surfaces,
            currency,
            surfaceId,
          ),
        ),
      )
    ).join('');
  if (hasApplications && show === 'applied' && !route.holds)
    return appliedPaymentDetails(
      view,
      gateways,
      detail,
      route,
      company,
      record,
      surfaces,
      currency,
      surfaceId,
    );
  const linkTo = (mode: 'applied' | 'held', text: string) =>
    '<a href="' +
    escapeHtml(
      paymentPath(surfaceId, record.recordId, route.scope, company, mode),
    ) +
    '">' +
    text +
    '</a>';
  const link = hasApplications
    ? (route.holds ? '' : linkTo('applied', 'Show applied amounts')) +
      (holds.length ? linkTo('held', 'Show held amounts') : '')
    : '';
  if (!available || route.holds) return link;
  try {
    const access = await paymentAccess(
      view,
      gateways,
      route,
      company,
      surfaces,
    );
    if (!access) return link;
    const href = escapeHtml(
      paymentPath(surfaceId, record.recordId, route.scope, company),
    );
    if (show !== '1')
      return link + '<a href="' + href + '">Show open balances</a>';
    const read = await readPayment(
      view,
      gateways,
      route,
      company,
      record.recordId,
    );
    if (
      !read ||
      read.current.revision !== record.revision ||
      outstanding(source, read.current, currency) !== available
    )
      return balancesUnavailable;
    const rows = await paymentTargets(
      view,
      gateways,
      access,
      route,
      company,
      read.party,
      currency,
    );
    if (!rows) return balancesUnavailable;
    const code = escapeHtml(currency);
    const body = rows.length
      ? '<form method="post" action="' +
        href +
        '">' +
        '<input type="hidden" name="operationId" value="' +
        escapeHtml(route.operationId) +
        '">' +
        '<input type="hidden" name="paymentAction" value="review">' +
        '<input type="hidden" name="expectedRevision" value="' +
        String(record.revision) +
        '">' +
        '<label>Document<select required name="balanceTarget"><option value="">Choose a document</option>' +
        rows
          .map(
            (row) =>
              '<option value="' +
              escapeHtml(row.recordId) +
              '">' +
              escapeHtml(row.label) +
              ' · ' +
              code +
              ' ' +
              escapeHtml(row.balance) +
              '</option>',
          )
          .join('') +
        '</select></label><label>Amount to apply (' +
        code +
        ')<input name="balanceAmount" inputmode="decimal" required></label>' +
        '<button type="submit" class="primary-action">Review payment</button></form>'
      : '<p>No distinct open documents to show in ' + code + '.</p>';
    return (
      '<section class="panel" aria-label="Open balances"><h2>Open balances</h2><p>Available to apply · ' +
      code +
      ' ' +
      escapeHtml(available) +
      '</p>' +
      body +
      '<p>Only matching documents with distinct references are shown. Review before confirming.</p></section>'
    );
  } catch {
    return show === '1' ? balancesUnavailable : link;
  }
}

// Same scale on both ends by the published application binding. Never round
// an entered amount or send a floating point value to the operation.
export function paymentAmountFits(
  amount: string,
  available: string,
  owed: string,
  scale: number,
) {
  if (
    !/^(?:0|[1-9]\d{0,19})(?:\.\d{1,18})?$/u.test(amount) ||
    (amount.split('.')[1]?.length ?? 0) > scale
  )
    return false;
  const units = openItemUnits(amount, scale);
  return (
    units > 0n &&
    units <= openItemUnits(available, scale) &&
    units <= openItemUnits(owed, scale)
  );
}

async function submitPayment(
  selectedOperation: CompiledSurfaceDataBinding['operations'][number],
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  if (
    submission.paymentAction === 'heldUseReview' ||
    submission.paymentAction === 'heldUse'
  )
    return submitHeldUse(
      selectedOperation,
      view,
      gateways,
      detail,
      surface,
      surfaces,
      url,
      submission,
    );
  if (
    submission.paymentAction === 'unapplyReview' ||
    submission.paymentAction === 'unapply'
  )
    return submitUnapply(
      selectedOperation,
      view,
      gateways,
      detail,
      surface,
      surfaces,
      url,
      submission,
    );
  const invalid = () => operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const denied = () => operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const stale = () => operationDiagnostic('OPERATION_CONFIRMATION_STALE', 422);
  const route = paymentRoute(detail);
  const companies = legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const {
    paymentAction,
    balanceTarget: target,
    balanceAmount: amount,
    expectedRevision: revision,
    confirmationGrant: grant,
  } = submission;
  const confirm = paymentAction === 'apply';
  const allowed = [
    'operationId',
    'paymentAction',
    'balanceTarget',
    'balanceAmount',
    'expectedRevision',
    ...(confirm ? ['confirmationGrant', 'applicationId'] : []),
  ];
  if (
    !route ||
    route.operation !== selectedOperation ||
    surface.surfaceRole !== 'record' ||
    !company ||
    !recordId ||
    others.length ||
    (paymentAction !== 'review' && !confirm) ||
    !target ||
    !amount ||
    !revision ||
    !/^[1-9]\d*$/u.test(revision) ||
    !Number.isSafeInteger(Number(revision)) ||
    Object.keys(submission).some((key) => !allowed.includes(key))
  )
    return invalid();
  const {
    operationId,
    item: { source },
  } = route;
  const applicationId = confirm ? submission.applicationId : randomUUID();
  if (!applicationId || (confirm && !grant)) return invalid();
  const input = {
    recordId,
    expectedRevision: Number(revision),
    arguments: { lines: [{ applicationId, target, amount }] },
  };
  try {
    const access = await paymentAccess(
      view,
      gateways,
      route,
      company,
      surfaces,
    );
    if (!access) return denied();
    const read = await readPayment(view, gateways, route, company, recordId);
    if (!read) return denied();
    const path = paymentPath(surface.surfaceId, recordId, route.scope, company);
    if (confirm) {
      // The signed line ID is also the retry key. Let the gateway recover an
      // accepted result even when that application has settled the payment.
      await gateways.operationMediation.resolveConfirmationGrant(view, grant);
      gateways.operationMediation.assertConfirmationGrant(
        view,
        route.definition,
        input,
        grant!,
      );
      const result = await gateways.operationGateway.invoke(
        view,
        semanticOperationRequestFor(
          selectedOperation,
          input,
          grant!,
          applicationId,
        ),
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      if (result.outcome !== 'succeeded')
        return operationDiagnostic('OPERATION_UNAVAILABLE', 503);
      return { statusCode: 303, location: path, html: '' };
    }
    const { current } = read;
    if (current.revision !== input.expectedRevision) return stale();
    const currency = current.values[source.currencyFieldId];
    const number = current.values[source.numberFieldId];
    if (
      typeof currency !== 'string' ||
      !currency.trim() ||
      typeof number !== 'string' ||
      !number.trim()
    )
      return invalid();
    const available = outstanding(source, current, currency);
    if (!available) return stale();
    const rows = await paymentTargets(
      view,
      gateways,
      access,
      route,
      company,
      read.party,
      currency,
    );
    if (!rows) return denied();
    const selected = rows.find((row) => row.recordId === target);
    if (
      !selected ||
      !paymentAmountFits(amount, available, selected.balance, source.scale)
    )
      return invalid();
    const confirmation =
      await gateways.operationMediation.renderConfirmationGrant(
        view,
        gateways.operationMediation.issueOrdinaryGrant(
          view,
          operationId,
          input,
        ),
      );
    return renderConfirmationTransition(
      surface,
      {
        label: 'payment application',
        capabilityId: OPEN_ITEM_APPLY_CAPABILITY,
      },
      {
        operationId,
        paymentAction: 'apply',
        expectedRevision: revision,
        balanceTarget: target,
        balanceAmount: amount,
        applicationId,
      },
      confirmation,
      path,
      {
        input,
        summary:
          'Apply ' +
          currency +
          ' ' +
          amount +
          ' from ' +
          number +
          ' to ' +
          selected.label +
          '?' +
          // CREDIT-LINE-ACCOUNT-1: using a credit posts nothing, so the
          // accounts of the lines stay as they are.
          (route.item.target.posting?.counterRole.lineRoleFieldId &&
          countsAsCredit(source) &&
          !source.credits
            ? ' The lines of this document chose their accounts. This credit lowered one account when it was issued, and using it here moves nothing between them.'
            : ''),
        columns: ['Payment available', 'Document balance', 'Amount to apply'],
        rows: [
          [available, selected.balance, amount].map(
            (value) => currency + ' ' + value,
          ),
        ],
      },
    );
  } catch (error) {
    const code = operationMessageRef(error).code;
    if (code === 'OPERATION_PERMISSION_DENIED') return denied();
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    // The allocation may have committed before its readback failed. Never
    // suggest another preview (and new line ID) for an unknown outcome.
    if (!confirm) return invalid();
    if (code === 'OPERATION_CONFIRMATION_STALE') return stale();
    // DEPOSIT-HOLD-1: a refusal in words rolled back, and says what to do.
    const refusedBecause = plainRefusalSentence(error);
    if (refusedBecause)
      return {
        statusCode: 422,
        html: `<main role="alert" data-plain-refusal><h1>Payment not applied</h1><p>${escapeHtml(refusedBecause)}</p></main>`,
      };
    return operationDiagnostic('OPERATION_UNAVAILABLE', 503, error);
  }
}

/**
 * RENTAL-FORMS-1: the price form. A price rule on this record type is priced
 * from any of its records: the typed amount is stored as the record's own
 * proposal with its ordinary Edit action, read back, shown, and published by
 * the plan's Publish action from exactly that record revision. The database
 * publishes only the text stored at that revision, so the amount confirmed is
 * the amount published. A published price is never edited; a later one
 * follows it.
 */
function ratePriceRoute(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: RatePriceGateway,
  detail: CompiledSurfaceDataBinding,
) {
  const get = detail.query;
  if (
    get.queryType !== 'get' ||
    get.readModel ||
    get.legalEntityScope?.cardinality !== 'exactlyOne'
  )
    return null;
  const update = detail.operations.find((op) => op.intent === 'update');
  const plans = gateway.plans(view, get.queryId);
  if (!update || !plans.length) return null;
  return {
    get,
    update,
    plans,
    scope: get.legalEntityScope.operand.parameterId,
  };
}
type RatePricePlan = ReturnType<RatePriceGateway['plans']>[number];

/** Both actions are the person's own: Edit stores it, Publish publishes it. */
const mayPublishPrice = async (
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'operationGateway'>,
  update: { readonly operationId: string },
  operationId: string,
  company: string,
) =>
  (await gateways.operationGateway.previewTaskEligibility(
    view,
    [update.operationId, operationId],
    company,
  )) === 'eligible';

/** The plan's own action for each kind of price a person can enter. */
const PRICE_KINDS = ['base', 'own', 'list', 'assign', ...PRICED_KINDS] as const;
type PriceKind = (typeof PRICE_KINDS)[number];
const isPricedKind = (kind: PriceKind | undefined): kind is PricedKind =>
  PRICED_KINDS.some((one) => one === kind);
/** Which action stores it: a price for everybody is published, one for a
 * customer, a list or one record is that customer's, list's or record's own. */
const PRICE_ACTIONS = {
  base: 'publishOperationId',
  item: 'publishOperationId',
  group: 'publishOperationId',
  own: 'overrideOperationId',
  list: 'overrideOperationId',
  record: 'overrideOperationId',
  customerItem: 'overrideOperationId',
  customerGroup: 'overrideOperationId',
  listGroup: 'overrideOperationId',
  assign: 'assignmentOperationId',
} as const satisfies Record<PriceKind, keyof RatePricePlan>;
const priceOperation = (plan: RatePricePlan, kind: PriceKind) =>
  plan[PRICE_ACTIONS[kind]];

/**
 * A person who has the price forms is not also offered the bare Publish,
 * Override and Assign commands beside them: those publish the stored proposal
 * without showing its amount or whom it is for. Someone who may publish but not edit keeps it, as before.
 */
async function withoutPricedCommands(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  companies: readonly string[],
  operations: CompiledSurfaceDataBinding['operations'],
): Promise<CompiledSurfaceDataBinding['operations']> {
  const route =
    gateways.ratePrices && ratePriceRoute(view, gateways.ratePrices, detail);
  if (!route || companies.length !== 1) return operations;
  const priced = new Set<string>();
  for (const plan of route.plans)
    for (const operationId of new Set(
      PRICE_KINDS.map((kind) => priceOperation(plan, kind)),
    ))
      if (
        await mayPublishPrice(
          view,
          gateways,
          route.update,
          operationId,
          companies[0]!,
        )
      )
        priced.add(operationId);
  return operations.filter((op) => !priced.has(op.operationId));
}

const pricePath = (
  surface: string,
  record: string,
  scope: string,
  company: string,
) =>
  '/?' +
  new URLSearchParams({
    surface,
    record,
    [scope]: company,
    prices: '1',
  }).toString();

const priceTable = (rows: readonly RatePriceRow[]) =>
  '<table><thead><tr><th scope="col">From</th><th scope="col">Price</th></tr></thead><tbody>' +
  rows
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row.from)}</td><td>${escapeHtml(row.prices.join(', '))}</td></tr>`,
    )
    .join('') +
  '</tbody></table>';

async function ratePricePanel(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surfaceId: string,
  show: string | null,
): Promise<string> {
  const gateway = gateways.ratePrices;
  const route = gateway && ratePriceRoute(view, gateway, detail);
  if (!gateway || !route) return '';
  const path = pricePath(surfaceId, record.recordId, route.scope, company);
  if (show !== '1') return `<a href="${escapeHtml(path)}">Show prices</a>`;
  const sections: string[] = [];
  for (const plan of route.plans) {
    const published = await gateway
      .published(view, route.get.queryId, plan.planId, company, record.recordId)
      .catch(() => null);
    const allowed = new Set<PriceKind>();
    for (const kind of PRICE_KINDS)
      if (
        await mayPublishPrice(
          view,
          gateways,
          route.update,
          priceOperation(plan, kind),
          company,
        )
      )
        allowed.add(kind);
    const read = await gateway
      .forCustomer(
        view,
        gateways.queryGateway,
        route.get.queryId,
        plan.planId,
        record.recordId,
        company,
      )
      .catch(() => 'unread' as const);
    const own = read === 'unread' ? null : read;
    const history =
      published === null
        ? '<p>You cannot see the published prices.</p>'
        : published.length
          ? priceTable(published)
          : '<p>No price is published yet, so nothing can be charged by this rule.</p>';
    const amounts = (words: string) =>
      plan.slots
        .map(
          (slot, index) =>
            `<label>${escapeHtml(plan.planId)} ${words}${escapeHtml(slot.label)}<input name="priceAmount${String(index)}" inputmode="decimal" autocomplete="off"${slot.optional ? '' : ' required'}></label>`,
        )
        .join('');
    const form = (kind: PriceKind, controls: string, words: string) =>
      `<form method="post" action="${escapeHtml(path)}"><input type="hidden" name="priceAction" value="review"><input type="hidden" name="pricePlan" value="${escapeHtml(plan.planId)}">${kind === 'base' ? '' : `<input type="hidden" name="priceKind" value="${kind}">`}<input type="hidden" name="expectedRevision" value="${String(record.revision)}">${controls}<button type="submit">Review ${escapeHtml(plan.planId)} ${words}</button></form>`;
    const day = (words: string, required: boolean) =>
      `<label>${escapeHtml(plan.planId)} ${words}<input type="date" name="${required ? 'priceFrom' : 'priceUntil'}"${required ? ' required' : ''}></label>`;
    const list = (words: string) =>
      `<label>${escapeHtml(plan.planId)} ${words}<input name="priceList" autocomplete="off" maxlength="80" required></label>`;
    const everyone = allowed.has('base')
      ? form('base', amounts('') + day('applies from', true), 'price')
      : '<p>Publishing a price needs a permission you do not have.</p>';
    const who = escapeHtml(own?.customerName ?? 'this customer');
    const priced = own?.priced;
    const pricedForms = priced
      ? pricedPriceForms(plan, priced, allowed, { form, amounts, day })
      : '';
    const ownForms = own
      ? (allowed.has('own') && !plan.pricedBy
          ? `<h4>A price for ${who} only</h4>` +
            (plan.slots.length > 1
              ? '<p>Enter every price of the rule, also the ones that stay the same: this customer’s prices replace the whole set.</p>'
              : '') +
            form(
              'own',
              amounts('customer price ') +
                day('customer price from', true) +
                day('customer price last day (optional)', false),
              'customer price',
            )
          : '') +
        (allowed.has('list')
          ? '<h4>A price on a price list</h4><p>It is used for every customer the list is given to.</p>' +
            form(
              'list',
              list('list with this price') +
                amounts('list price ') +
                day('list price from', true) +
                day('list price last day (optional)', false),
              'list price',
            )
          : '') +
        (allowed.has('assign')
          ? `<h4>Give ${who} a price list</h4><p>The list given last comes first.</p>` +
            form(
              'assign',
              list('list for this customer') +
                day('list given from', true) +
                day('list given last day (optional)', false),
              'list for this customer',
            )
          : '')
      : read === 'unread'
        ? `<p>${UNREAD_CUSTOMER_PRICES}</p>`
        : '<p>This record names no customer yet. A price for one customer can be entered once it does.</p>';
    const customer = own
      ? `<p data-price-reason>${escapeHtml(own.now)}</p>${own.others ? `<p data-price-others>${escapeHtml(own.others)}</p>` : ''}${
          own.rows.length
            ? `<table><thead><tr><th scope="col">For</th><th scope="col">Starts</th><th scope="col">Last day</th><th scope="col">What it says</th></tr></thead><tbody>${own.rows
                .map(
                  (row) =>
                    `<tr>${[row.whom, row.from, row.until ?? '', row.prices].map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
                )
                .join('')}</tbody></table>`
            : ''
        }`
      : '';
    sections.push(
      `<section data-price-rule><h3>${escapeHtml(plan.planId)}</h3>${history}${plan.reaches && published?.length ? `<p data-price-reach>${escapeHtml(plan.reaches)}</p>` : ''}${plan.pricedBy ? `<p>${PRICED_BY_ORDER}${plan.slots.some((slot) => slot.optional) ? ` Leave a price empty when there is none. ${plan.pricedBy.gaps ? GAPS_WORDS.fromList : GAPS_WORDS.leave}` : ''}</p>` : ''}${everyone}${customer}${pricedForms}${ownForms}</section>`,
    );
  }
  return (
    '<section class="panel" aria-label="Prices"><h2>Prices</h2><p>These prices are used for every record of this type in this company, not only this one. A customer can have their own price or a price list instead. A published price is never changed. Publish a new one to follow it.</p><p>“Applies from” is compared with the day the billed time opens, not with each day in it. Once a rule has a price, it says below when a new one reaches time that is already charged. A once-only price goes by the start or end it is charged at.</p>' +
    sections.join('') +
    '</section>'
  );
}

const countsFromWords = (through: string) =>
  `This record is billed through ${through}, and billed time keeps its price: one agreed now counts from the time after that.`;

/** PRICE-KIND-1: a form for each thing this record's prices can be for. What
 * it is for is read from the record again when it is sent, never posted. */
function pricedPriceForms(
  plan: RatePricePlan,
  priced: NonNullable<CustomerRatePrices['priced']>,
  allowed: ReadonlySet<PriceKind>,
  make: {
    readonly form: (kind: PriceKind, controls: string, words: string) => string;
    readonly amounts: (words: string) => string;
    readonly day: (words: string, required: boolean) => string;
  },
): string {
  const { selectors, names, before, agreed, billed } = priced;
  const words = {
    record: 'agreed',
    item: 'one',
    group: 'kind',
    customerItem: 'customer one',
    customerGroup: 'customer kind',
    listGroup: 'list kind',
  } as const satisfies Record<PricedKind, string>;
  const forms = PRICED_KINDS.flatMap((kind) => {
    const selector = selectors[kind];
    if (!selector || kind === 'record' || !allowed.has(kind)) return [];
    return [
      `<h4>${escapeHtml(
        selector.kind === 'listGroup'
          ? `A price on a price list for ${names.group ?? 'its kind'}`
          : pricedForWords(selector, names),
      )}</h4>` +
        make.form(
          kind,
          (kind === 'listGroup'
            ? `<label>${escapeHtml(plan.planId)} list with this kind price<input name="priceList" autocomplete="off" maxlength="80" required></label>`
            : '') +
            make.amounts(`${words[kind]} price `) +
            make.day(`${words[kind]} price from`, true) +
            make.day(`${words[kind]} price last day (optional)`, false),
          `${words[kind]} price`,
        ),
    ];
  });
  const own = `<h4>A price agreed for this record</h4><p>It holds for the whole record and for no other one.${agreed.length ? ` Agreed now: ${escapeHtml(agreed.map((one) => one.words).join('; '))}.` : ''}${billed ? ` ${escapeHtml(countsFromWords(billed.through))}` : ''}</p>`;
  if (!allowed.has('record')) return forms.join('');
  return [
    own,
    make.form('record', make.amounts('agreed price '), 'agreed price'),
    before
      ? make.form(
          'record',
          `<label>${escapeHtml(plan.planId)} agreed percentage off<input name="pricePercent" inputmode="decimal" autocomplete="off" required></label>`,
          'agreed percentage',
        )
      : '',
    ...agreed.map((one) =>
      make.form(
        'record',
        `<p>${escapeHtml(one.words)}</p><input type="hidden" name="priceEnd" value="${escapeHtml(one.version)}">`,
        agreed.length === 1
          ? 'without the agreed price'
          : `without the price agreed ${one.words.slice(one.words.lastIndexOf(', ') + 2)}`,
      ),
    ),
    ...forms,
  ].join('');
}

/** What the confirmation says of a price for this record, one item or group,
 * or a customer's for one: what the STORED proposal is for, which price then
 * applies, and what applies after it. One for anything else is never shown. */
export function pricedPriceReview(
  planId: string,
  kind: PricedKind,
  row: ReturnType<RatePriceGateway['storedScoped']>,
  own: CustomerRatePrices,
  stored: unknown,
  reaches: string | null = null,
) {
  const mine = own.priced?.selectors[kind];
  // The list of a list's price is the one that was typed.
  const selector =
    mine?.kind === 'listGroup' && row?.selector?.kind === 'listGroup'
      ? { ...mine, listId: row.selector.listId }
      : mine;
  if (
    !row?.selector ||
    !own.priced ||
    typeof stored !== 'string' ||
    !isDeepStrictEqual(row.selector, selector)
  )
    return null;
  const whom = pricedForWords(row.selector, own.priced.names);
  const price = row.prices.join(', ');
  const { words: after, lastDay } = own.after(stored);
  // A price agreed on the record says from when it counts by itself.
  const always = `It cannot be changed afterwards, only followed by a new one.${kind === 'record' ? '' : reachWords({ reaches })} Time already billed keeps its price until its invoices are voided.`;
  const days = `from ${row.from}${row.until ? ` until ${row.until}` : ''}`;
  const ends = row.takenBack === true;
  return {
    summary:
      (kind === 'record'
        ? ends
          ? `Take back the price agreed for this record under ${planId}? ${after}`
          : `Publish ${row.percentOff === undefined ? price : `${row.percentOff}% off, which is ${price},`} for ${planId}, agreed for this record? It is for no other one. ${after}`
        : `Publish ${price} for ${planId}, ${days}? ${whom}. It is used for every record of this type in this company it fits, not only this one. ${after}`) +
      ` ${always}${ends ? '' : priceNotes(row)}`,
    columns: ['Price rule', 'For', 'Price', 'Applies from', 'Last day'],
    rows: [
      kind === 'record'
        ? [
            planId,
            whom,
            ends ? 'Taken back' : price,
            row.from,
            row.until ?? 'No end',
          ]
        : [planId, whom, price, row.from, lastDay ?? 'No end'],
    ],
  };
}

const CHARGED_MEANWHILE =
  'The charges of this record changed while you looked, so nothing was published yet. Look at it again. ';
const UNREAD_CUSTOMER_PRICES =
  'The prices for this record’s customer could not be read, or you may not see them.';

/** When a published price reaches time that is already charged. */
const reachWords = (plan: Pick<RatePricePlan, 'reaches'>) =>
  plan.reaches ? ` ${plan.reaches}` : '';
const priceNotes = (row: { readonly notes?: readonly string[] }) =>
  (row.notes ?? []).map((note) => ` ${note}`).join('');

/**
 * What the confirmation says of a price for everyone, as stored. One already
 * published from a later day takes over on that day, which is said too.
 */
const basePriceReview = (
  plan: Pick<RatePricePlan, 'planId' | 'reaches'>,
  row: RatePriceRow | null,
  published: readonly RatePriceRow[] | null,
) => {
  if (!row) return null;
  const { planId } = plan;
  // Latest first, so the last later day is the next one, and the first row
  // of that day is the one in force.
  const day = published?.filter((other) => other.from > row.from).at(-1)?.from;
  const next = published?.find((other) => other.from === day);
  const then = next
    ? ` For a period that starts on or after ${next.from}, the price already published for that day takes over: ${next.prices.join(', ')}.`
    : published
      ? ''
      : ' The prices already published could not be read, so one of them may take over on a later day.';
  return {
    summary: `Publish ${row.prices.join(', ')} for ${planId}, from ${row.from}?${then} It is used for every record of this type in this company. It cannot be changed afterwards, only followed by a new price.${reachWords(plan)} Issued charges stay as they are.${priceNotes(row)}`,
    columns: ['Price rule', 'Price', 'Applies from'],
    rows: [[planId, row.prices.join(', '), row.from]],
  };
};

/**
 * PRICE-FORMS-2: what the confirmation says of a price for one customer, a
 * price on a list, or a list given to a customer: whom the STORED proposal is
 * for, which price then applies and why, and what applies after it. A stored
 * proposal for another customer than this record's is never shown as one.
 */
export function customerPriceReview(
  planId: string,
  kind: 'own' | 'list' | 'assign',
  row: ReturnType<RatePriceGateway['storedScoped']>,
  own: CustomerRatePrices,
  stored: unknown,
  reaches: string | null = null,
) {
  if (
    !row ||
    typeof stored !== 'string' ||
    (kind !== 'list' && row.customerId !== own.customerId)
  )
    return null;
  const who = own.customerName ?? 'this record’s customer';
  const days = `from ${row.from}${row.until ? ` until ${row.until}` : ''}`;
  const price = row.prices.join(', ');
  const list = `price list ${row.list ?? ''}`;
  const { words: after, lastDay } = own.after(stored);
  const always = `It cannot be changed afterwards, only followed by a new one.${reachWords({ reaches })} Periods already charged keep their price.`;
  const has = own.lists.includes(row.list ?? '');
  const summary =
    kind === 'own'
      ? `Publish ${price} for ${planId}, for ${who} only, ${days}? It is used for every record of this type this customer has in this company, not only this one, and for no other customer. ${after} ${always}`
      : kind === 'list'
        ? `Publish ${price} for ${planId} on ${list}, ${days}? It is used for every customer the list is given to. ${has ? `${who} has been given this list.` : `${who} has not been given this list.`} ${after}${has ? '' : ` Prices already on ${list} are shown only once ${who} has the list, so a later one there may take over sooner.`} ${always}`
        : `Give ${who} ${list} for ${planId}, ${days}? It is used for every record of this type this customer has in this company. ${has ? '' : 'The prices on a list new to this customer are shown here after it is given. '}${after} ${always}`;
  return {
    summary: summary + priceNotes(row),
    columns: ['Price rule', 'For', 'Price', 'Applies from', 'Last day'],
    rows: [
      [
        planId,
        kind === 'list' ? `Price list ${row.list ?? ''}` : who,
        kind === 'assign' ? `Price list ${row.list ?? ''}` : price,
        row.from,
        lastDay ?? 'No end',
      ],
    ],
  };
}

const digestOf = (shown: unknown) =>
  createHash('sha256').update(JSON.stringify(shown)).digest('hex');
/** What a review said, with the standing a list was given, to compare. The
 * second part, of a price for the record: every charge that stood on it. */
const shownDigest = (
  shown: unknown,
  own: CustomerRatePrices,
  percentage: boolean,
  kind: PriceKind,
) =>
  digestOf([
    shown,
    own.nextPriority,
    // PRICE-KIND-1: a percentage is off these prices and no later ones.
    ...(percentage ? [own.priced?.before] : []),
  ]) +
  (kind === 'record' && own.priced ? `.${digestOf(own.priced.charges)}` : '');

/**
 * PRICE-KIND-1: what a record comes to with a price agreed on it, before
 * anybody says yes, by the review Generate charges itself makes; and that a
 * draft made at the prices before has to be made again.
 */
async function agreedAmounts(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: ChargeSoFarGateway | undefined,
  record: SemanticRecordDto,
  company: string,
  planId: string,
  price: object,
): Promise<string> {
  const quoteQueryId = gateway?.quoteFor(view, record.entityId);
  if (!gateway || !quoteQueryId) return '';
  const comesTo = async (price?: object) => {
    const read = await gateway
      .read(view, {
        quoteQueryId,
        records: [{ recordId: record.recordId, revision: record.revision }],
        company,
        comesTo: { planId, ...(price && { price }) },
      })
      .catch(() => null);
    const cell = read?.status === 'read' && read.cells[record.recordId];
    return cell && cell.status === 'charge' ? cell : null;
  };
  const now = await comesTo(price);
  if (!now?.comesTo) return ` ${AGREED_AMOUNT_UNKNOWN}`;
  const without = await comesTo();
  return ` ${agreedAmountWords(now.currency, now.comesTo, without?.comesTo?.total ?? null)}${now.comesTo.drafts ? ` ${DRAFT_REMADE_WORDS}` : ''}`;
}

async function submitRatePrice(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const invalid = () => operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const denied = () => operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const stale = () => operationDiagnostic('OPERATION_CONFIRMATION_STALE', 422);
  const gateway = gateways.ratePrices;
  const route = gateway && ratePriceRoute(view, gateway, detail);
  const companies = legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const {
    priceAction,
    pricePlan,
    priceFrom,
    priceUntil,
    priceList,
    priceKind,
    pricePercent,
    priceEnd,
    priceShown,
    expectedRevision: revision,
    confirmationGrant: grant,
    idempotencyKey,
  } = submission;
  const confirm = priceAction === 'publish';
  const plan = route?.plans.find((p) => p.planId === pricePlan);
  // Absent for the price for everyone; a named kind is one of the other three.
  const kind = PRICE_KINDS.find((k) => k === (priceKind ?? 'base'));
  const allowed = [
    'priceAction',
    'pricePlan',
    'expectedRevision',
    ...(kind === 'base' ? [] : ['priceKind']),
    ...(confirm
      ? [
          'confirmationGrant',
          'idempotencyKey',
          ...(kind === 'base' ? [] : ['priceShown']),
        ]
      : [
          ...(kind === 'record' ? ['pricePercent', 'priceEnd'] : ['priceFrom']),
          ...(kind === 'base' || kind === 'record' ? [] : ['priceUntil']),
          ...(kind === 'list' || kind === 'assign' || kind === 'listGroup'
            ? ['priceList']
            : []),
          ...(kind === 'assign'
            ? []
            : (plan?.slots ?? []).map((_, i) => `priceAmount${i}`)),
        ]),
  ];
  if (
    !gateway ||
    !route ||
    !plan ||
    !kind ||
    // A rule prices by something or by customer, never both ways.
    (isPricedKind(kind) && !plan.pricedBy) ||
    (kind === 'own' && plan.pricedBy) ||
    (priceEnd !== undefined && !UUID_PATTERN.test(priceEnd)) ||
    surface.surfaceRole !== 'record' ||
    !company ||
    !recordId ||
    others.length ||
    (priceAction !== 'review' && !confirm) ||
    !revision ||
    !/^[1-9]\d*$/u.test(revision) ||
    !Number.isSafeInteger(Number(revision)) ||
    Object.keys(submission).some((key) => !allowed.includes(key))
  )
    return invalid();
  const publish = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === priceOperation(plan, kind));
  if (!publish) return invalid();
  const path = pricePath(surface.surfaceId, recordId, route.scope, company);
  const refusedPage = (message: string): SurfaceRuntimeResponse => ({
    statusCode: 422,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Price not published · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card"><h1>Price not published</h1><p role="alert">${escapeHtml(message)}</p><a class="secondary-action" href="${escapeHtml(path)}">Back to record</a></main></body></html>`,
  });
  try {
    if (
      !(await mayPublishPrice(
        view,
        gateways,
        route.update,
        publish.operationId,
        company,
      ))
    )
      return denied();
    // Every record is read in its own company: one that is not found under
    // the address's company is another's, and the page would name the wrong
    // company beside its price.
    const read = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: route.get.queryId,
      arguments: { recordId, [route.scope]: company },
    });
    if (read.outcome !== 'exact' || read.records[0]?.recordId !== recordId)
      return refusedPage(
        'This record does not belong to the company in this address. Open the record again and enter the price there.',
      );
    const customerPrices = () =>
      gateway
        .forCustomer(
          view,
          gateways.queryGateway,
          route.get.queryId,
          plan.planId,
          recordId,
          company,
        )
        .catch(() => 'unread' as const);
    const reviewOf = (
      as: Exclude<PriceKind, 'base'>,
      text: unknown,
      prices: CustomerRatePrices,
    ) =>
      isPricedKind(as)
        ? pricedPriceReview(
            plan.planId,
            as,
            storedFor(as, text),
            prices,
            text,
            plan.reaches,
          )
        : customerPriceReview(
            plan.planId,
            as,
            storedFor(as, text),
            prices,
            text,
            plan.reaches,
          );
    const storedFor = (as: Exclude<PriceKind, 'base'>, text: unknown) =>
      gateway.storedScoped(view, route.get.queryId, plan.planId, as, text);
    /** The review of the stored price, never of what was typed. */
    const askConfirmation = async (
      record: SemanticRecordDto,
      stored: unknown,
      own: CustomerRatePrices | null,
      notice = '',
    ): Promise<SurfaceRuntimeResponse> => {
      const shown =
        kind === 'base'
          ? basePriceReview(
              plan,
              gateway.stored(view, route.get.queryId, plan.planId, stored),
              await gateway
                .published(
                  view,
                  route.get.queryId,
                  plan.planId,
                  company,
                  recordId,
                )
                .catch(() => null),
            )
          : reviewOf(kind, stored, own!);
      if (!shown) return stale();
      const amounts =
        kind === 'record'
          ? await agreedAmounts(
              view,
              gateways.chargesSoFar,
              record,
              company,
              plan.planId,
              JSON.parse(String(stored)) as object,
            )
          : '';
      const input = { recordId, expectedRevision: record.revision };
      const confirmation =
        await gateways.operationMediation.renderConfirmationGrant(
          view,
          gateways.operationMediation.issueOrdinaryGrant(
            view,
            publish.operationId,
            input,
          ),
        );
      return renderConfirmationTransition(
        surface,
        { label: 'price', capabilityId: null },
        {
          priceAction: 'publish',
          pricePlan: plan.planId,
          ...(kind !== 'base' && {
            priceKind: kind,
            priceShown: shownDigest(
              shown,
              own!,
              storedFor(kind, stored)?.percentOff !== undefined,
              kind,
            ),
          }),
          expectedRevision: String(record.revision),
          idempotencyKey: randomUUID(),
        },
        confirmation,
        path,
        { input, ...shown, summary: notice + shown.summary + amounts },
      );
    };
    if (confirm) {
      if (!grant || !idempotencyKey || !UUID_PATTERN.test(idempotencyKey))
        return invalid();
      const input = { recordId, expectedRevision: Number(revision) };
      await gateways.operationMediation.resolveConfirmationGrant(view, grant);
      gateways.operationMediation.assertConfirmationGrant(
        view,
        publish,
        input,
        grant,
      );
      // What this price would do was worked out from the prices published by
      // then. When another one came in between, it is said again first.
      const [held] = read.records;
      const text = held?.values[plan.termsFieldId];
      if (
        kind !== 'base' &&
        held?.revision === input.expectedRevision &&
        typeof text === 'string'
      ) {
        const now = await customerPrices();
        if (now === 'unread' || !now)
          return refusedPage(UNREAD_CUSTOMER_PRICES);
        const still = shownDigest(
          reviewOf(kind, text, now),
          now,
          storedFor(kind, text)?.percentOff !== undefined,
          kind,
        );
        // Only a draft came in between: the same price, looked at again.
        if (
          !now.published(text) &&
          still !== priceShown &&
          still.split('.')[0] === priceShown?.split('.')[0]
        )
          return await askConfirmation(held, text, now, CHARGED_MEANWHILE);
        if (!now.published(text) && still !== priceShown)
          return refusedPage(
            'Another price or price list was published since this review, so what it said may no longer hold. Nothing was published. Enter it again and review it.',
          );
      }
      const result = await gateways.operationGateway.invoke(
        view,
        semanticOperationRequestFor(publish, input, grant, idempotencyKey),
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      if (result.outcome !== 'succeeded')
        return operationDiagnostic('OPERATION_UNAVAILABLE', 503);
      return { statusCode: 303, location: path, html: '' };
    }
    // The customer is this record's own, read now; it is never posted.
    const customer = kind === 'base' ? null : await customerPrices();
    if (customer === 'unread') return refusedPage(UNREAD_CUSTOMER_PRICES);
    const own = customer;
    if (kind !== 'base' && !own)
      return refusedPage(
        'This record names no customer yet. Enter its customer first.',
      );
    const selector = isPricedKind(kind) && own?.priced?.selectors[kind];
    const { item, group } = own?.priced?.selectors ?? {};
    const thing =
      item || group
        ? {
            ...(item && 'itemId' in item && { itemId: item.itemId }),
            ...(group && 'groupId' in group && { groupId: group.groupId }),
          }
        : null;
    if (isPricedKind(kind) && !selector)
      return refusedPage(
        'What this price is for is not on this record any more, or never was. Open the record again and look at its prices.',
      );
    // A percentage is of what the thing on this record costs: with nothing on
    // it, only the list's price is known, and another one may be booked.
    if (pricePercent !== undefined && !thing)
      return refusedPage(
        'Nothing is on this record yet that has a price of its own, so a percentage has nothing to be taken off. Book or choose it first, or type the agreed prices.',
      );
    if (pricePercent !== undefined && !own?.priced?.before)
      return refusedPage(
        'No price applies to this record yet, so there is nothing to take a percentage off.',
      );
    const ended = own?.priced?.agreed.find((one) => one.version === priceEnd);
    if (priceEnd && !ended)
      return refusedPage(
        'That agreed price does not count any more for time not billed yet. Open the record again and look at its prices.',
      );
    const scope: RatePriceScope =
      selector && kind === 'listGroup'
        ? {
            kind: 'list',
            list: priceList ?? '',
            groupId: group && 'groupId' in group ? group.groupId : '',
          }
        : selector
          ? {
              kind: 'for',
              selector,
              ...(pricePercent !== undefined && {
                off: {
                  percent: pricePercent.trim(),
                  before: own!.priced!.before!,
                },
              }),
              ...(ended && { end: { from: ended.from, until: ended.until } }),
              ...(kind === 'record' && thing && { thing }),
              ...(kind === 'record' &&
                own?.priced?.billed && { from: own.priced.billed.from }),
            }
          : kind === 'own'
            ? { kind, customerId: own!.customerId }
            : kind === 'list'
              ? { kind, list: priceList ?? '' }
              : kind === 'assign'
                ? {
                    kind,
                    customerId: own!.customerId,
                    list: priceList ?? '',
                    priority: own!.nextPriority,
                  }
                : { kind: 'base' };
    const proposal = gateway.propose(
      view,
      route.get.queryId,
      plan.planId,
      ended
        ? ended.values
        : Object.fromEntries(
            plan.slots.map((slot, index) => [
              slot.id,
              submission[`priceAmount${index}`]?.trim() ?? '',
            ]),
          ),
      priceFrom ?? '',
      randomUUID(),
      scope,
      priceUntil?.trim() ?? '',
    );
    if ('refusal' in proposal) return refusedPage(proposal.refusal);
    const saved = await gateways.operationGateway.invoke(
      view,
      semanticOperationRequestFor(
        route.update,
        {
          recordId,
          expectedRevision: Number(revision),
          patch: { [plan.termsFieldId]: proposal.text },
        },
        null,
        randomUUID(),
      ),
      gateways.operationMediation.issueInvocation(view, 'UI'),
    );
    const record = saved.readBack;
    if (saved.outcome !== 'succeeded' || !record) return stale();
    return await askConfirmation(record, record.values[plan.termsFieldId], own);
  } catch (error) {
    const code = operationMessageRef(error).code;
    if (code === 'OPERATION_PERMISSION_DENIED') return denied();
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    if (!confirm) return stale();
    if (code === 'OPERATION_CONFIRMATION_STALE') return stale();
    // The price may have been published before its readback failed; the
    // record's price list says so.
    return operationDiagnostic('OPERATION_UNAVAILABLE', 503, error);
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

/**
 * BUILDER-UNAPPLY-FORM-1: release one shown application of this payment with
 * the released unapply. The form names only the payment's route, its revision
 * and one application ID; the operation, party, company and amount come from
 * the release and fresh reads. The verified single-use grant ID is
 * also the retry key. The browser cannot supply a second key.
 */
async function submitUnapply(
  selectedOperation: CompiledSurfaceDataBinding['operations'][number],
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const invalid = () => operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const denied = () => operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const stale = () => operationDiagnostic('OPERATION_CONFIRMATION_STALE', 422);
  const route = selectedOperation.paymentApplication?.holds
    ? paymentRoute(detail, selectedOperation)
    : paymentRoute(detail);
  const unapply = route?.unapply;
  const companies = legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const {
    paymentAction,
    applicationId,
    expectedRevision: revision,
    confirmationGrant: grant,
  } = submission;
  const confirm = paymentAction === 'unapply';
  const allowed = [
    'operationId',
    'paymentAction',
    'applicationId',
    'expectedRevision',
    ...(confirm ? ['confirmationGrant'] : []),
  ];
  if (
    !route ||
    !unapply ||
    route.operation !== selectedOperation ||
    surface.surfaceRole !== 'record' ||
    !company ||
    !recordId ||
    others.length ||
    (paymentAction !== 'unapplyReview' && !confirm) ||
    !applicationId ||
    !UUID_PATTERN.test(applicationId) ||
    !revision ||
    !/^[1-9]\d*$/u.test(revision) ||
    !Number.isSafeInteger(Number(revision)) ||
    (confirm && !grant) ||
    Object.keys(submission).some((key) => !allowed.includes(key))
  )
    return invalid();
  const { source } = route.item;
  const operationId = unapply.definition.operationId;
  const input = {
    recordId,
    expectedRevision: Number(revision),
    arguments: { applicationIds: [applicationId] },
  };
  try {
    if (
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operationId],
        company,
      )) !== 'eligible'
    )
      return denied();
    const read = await readPayment(view, gateways, route, company, recordId);
    if (!read) return denied();
    const path = paymentPath(
      surface.surfaceId,
      recordId,
      route.scope,
      company,
      route.holds ? 'held' : 'applied',
    );
    if (confirm) {
      await gateways.operationMediation.resolveConfirmationGrant(view, grant);
      const releaseKey = gateways.operationMediation.assertConfirmationGrant(
        view,
        unapply.definition,
        input,
        grant!,
      );
      if (!releaseKey) return stale();
      const result = await gateways.operationGateway.invoke(
        view,
        semanticOperationRequestFor(
          unapply.definition,
          input,
          grant!,
          releaseKey,
        ),
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      if (result.outcome !== 'succeeded')
        return operationDiagnostic('OPERATION_UNAVAILABLE', 503);
      return { statusCode: 303, location: path, html: '' };
    }
    const { current } = read;
    if (current.revision !== input.expectedRevision) return stale();
    const currency = current.values[source.currencyFieldId];
    const number = current.values[source.numberFieldId];
    if (
      typeof currency !== 'string' ||
      !currency.trim() ||
      typeof number !== 'string' ||
      !number.trim()
    )
      return invalid();
    const rows = await verifiedApplications(
      view,
      gateways,
      route,
      company,
      current,
      surfaces,
      currency,
    );
    if (!rows) return denied();
    const line = rows.find((row) => row.recordId === applicationId);
    if (!line) return invalid();
    const confirmation =
      await gateways.operationMediation.renderConfirmationGrant(
        view,
        gateways.operationMediation.issueOrdinaryGrant(
          view,
          operationId,
          input,
        ),
      );
    return renderConfirmationTransition(
      surface,
      {
        label: 'release of an applied amount',
        capabilityId: OPEN_ITEM_UNAPPLY_CAPABILITY,
      },
      {
        operationId: route.operationId,
        paymentAction: 'unapply',
        expectedRevision: revision,
        applicationId,
      },
      confirmation,
      path,
      {
        input,
        summary:
          'Release ' +
          currency +
          ' ' +
          line.amount +
          ' applied from ' +
          number +
          ' to ' +
          line.number +
          '?',
        columns: ['Document', 'Amount to release'],
        rows: [[line.number, currency + ' ' + line.amount]],
      },
    );
  } catch (error) {
    const code = operationMessageRef(error).code;
    if (code === 'OPERATION_PERMISSION_DENIED') return denied();
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    // The release may have committed before its readback failed. Never
    // suggest another review for an unknown outcome.
    if (!confirm) return invalid();
    if (code === 'OPERATION_CONFIRMATION_STALE') return stale();
    return operationDiagnostic('OPERATION_UNAVAILABLE', 503, error);
  }
}

/**
 * CREDIT-PART-1: what issuing a credit of invoice lines also does in the same
 * press: it lowers what that invoice still owes, as far as it owes anything.
 * The use is the credit's ordinary application under its own confirmation.
 * Undefined for every other issue; words alone when nothing can be used now.
 */
async function creditUse(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surfaces: readonly CompiledSurfaceDefinition[],
  operationId: string,
  company: string,
  input: Readonly<Record<string, RuntimeViewContract.ImmutableJsonValue>>,
  /** The review above names credit of this customer on no invoice. */
  otherCredit: boolean,
): Promise<
  | { readonly words: string; readonly fields?: SurfaceRuntimeSubmission }
  | undefined
> {
  const own = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => op.operationId === operationId);
  const binding = own && 'openItem' in own ? own.openItem : undefined;
  const credits = isOpenItemIssue(binding) ? binding.item.credits : undefined;
  if (!credits || !isOpenItemIssue(binding)) return undefined;
  const say = (words: string) => ofDirection(binding.item.direction, words);
  // A refund is never suggested as if none of the customer's had gone back.
  const afterwards = otherCredit
    ? 'use the credit from its page afterwards. Before you refund it, check the other credit named above.'
    : 'use the credit from its page afterwards, or refund it.';
  const keeps = otherCredit
    ? '. Before you refund it or use it on another invoice, check the other credit named above: it may have been given for the same thing.'
    : ': refund it or use it on another invoice.';
  const apart = {
    words: say(`This does not lower an invoice by itself: ${afterwards}`),
  };
  // Never "owes nothing" for an invoice whose balance was not read.
  const unread = {
    words: say(
      `What the invoice owes could not be read here, so it is not lowered by this credit: ${afterwards}`,
    ),
  };
  const recordId = String(input.recordId);
  const args = input.arguments as { readonly total?: unknown };
  const route = paymentRoute(detail);
  const { scale, currencyFieldId } = binding.item;
  if (
    !route ||
    route.item.target.entityId !== credits.invoice.entityId ||
    typeof args.total !== 'string'
  )
    return apart;
  try {
    const access = await paymentAccess(
      view,
      gateways,
      route,
      company,
      surfaces,
    );
    if (!access) return apart;
    const read = await readPayment(view, gateways, route, company, recordId);
    const linked =
      read &&
      (await gateways.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: route.get.queryId,
        arguments: {
          [route.scope]: company,
          recordId,
          relationTargets: [credits.invoiceRelationId],
        },
      }));
    const invoice =
      linked?.records[0]?.relationLabels?.[credits.invoiceRelationId]?.recordId;
    const currency = read?.current.values[currencyFieldId];
    if (!read || !invoice || typeof currency !== 'string') return unread;
    const { target } = route.item;
    const documents = await scopedPaymentRows(view, gateways, access, company, {
      relationId: target.counterpartyRelationId,
      recordId: read.party,
    });
    const balance = documents?.find((row) => row.recordId === invoice)?.values[
      target.balanceFieldId
    ];
    if (!documents || typeof balance !== 'string') return unread;
    if (openItemUnits(balance, scale) === 0n)
      return {
        words: say(
          `The invoice owes nothing now, so the whole credit stays the customer’s${keeps}`,
        ),
      };
    const owed = openBalanceRows(
      target,
      currency,
      access.list.binding.displayFieldId,
      documents,
    ).find((row) => row.recordId === invoice);
    if (!owed) return unread;
    const amount =
      openItemUnits(owed.balance, scale) < openItemUnits(args.total, scale)
        ? owed.balance
        : args.total;
    const rest =
      openItemUnits(args.total, scale) - openItemUnits(amount, scale);
    const fields = {
      creditInvoice: invoice,
      creditAmount: amount,
      creditApplicationId: randomUUID(),
    };
    const step = creditUseStep(detail, input, {
      ...fields,
      creditApplyGrant: 'pending',
    })!;
    return {
      words:
        `It lowers what ${owed.label} owes by ${currency} ${amount}, from ${currency} ${owed.balance}.` +
        (rest > 0n ? say(` The rest stays the customer’s credit${keeps}`) : ''),
      fields: {
        ...fields,
        creditApplyGrant:
          await gateways.operationMediation.renderConfirmationGrant(
            view,
            gateways.operationMediation.issueOrdinaryGrant(
              view,
              step.operationId,
              step.input,
            ),
          ),
      },
    };
  } catch (error) {
    if (operationMessageRef(error).code === 'OPERATION_RELEASE_MOVED')
      throw error;
    return unread;
  }
}

/** The application a reviewed credit's confirmation carries, rebuilt from the
 * page's fields; its own confirmation admits exactly the reviewed one. */
function creditUseStep(
  detail: CompiledSurfaceDataBinding,
  input: SurfaceOperationInput,
  submission: SurfaceRuntimeSubmission,
) {
  const route = paymentRoute(detail);
  const { creditInvoice, creditAmount, creditApplicationId, creditApplyGrant } =
    submission;
  const { recordId, expectedRevision } = input as {
    readonly recordId?: unknown;
    readonly expectedRevision?: unknown;
  };
  if (
    !route ||
    !creditInvoice ||
    !creditAmount ||
    !creditApplicationId ||
    !creditApplyGrant ||
    typeof recordId !== 'string' ||
    typeof expectedRevision !== 'number'
  )
    return undefined;
  return {
    operationId: route.operationId,
    input: {
      recordId,
      expectedRevision: expectedRevision + 1,
      arguments: {
        lines: [
          {
            applicationId: creditApplicationId,
            target: creditInvoice,
            amount: creditAmount,
          },
        ],
      },
    },
    confirmationGrant: creditApplyGrant,
  };
}

/** The core's keys that say a figure or state moved since the review. */
const HELD_USE_CHANGED: ReadonlySet<string> = new Set([
  'openItem.recordChanged',
  'openItem.sourceNotOpen',
  'openItem.targetNotOpen',
  'openItem.exceedsBalance',
  'openItem.notOpen',
  'openItem.applied',
  'openItem.alreadyUnapplied',
  'openItem.notApplied',
  // The held line or a record was released, archived or used up meanwhile.
  'openItem.recordMissing',
]);
/** The keys that say the right to press, not a figure, no longer holds. */
const HELD_USE_NOT_ALLOWED: ReadonlySet<string> = new Set([
  'openItem.policyChanged',
  'openItem.approvalRequired',
  'openItem.approvalExpired',
  'openItem.approvalSpent',
]);

/** CREDIT-PART-1: why a press on held money did nothing, by the core's key. */
export function heldUseRefusal(error: unknown): string | null {
  if (
    !(error instanceof Error) ||
    !/^openItem\.[a-zA-Z]+$/u.test(error.message)
  )
    return null;
  if (HELD_USE_CHANGED.has(error.message))
    return 'The held money or the document changed since this was reviewed, for example because somebody else used it. Nothing was done. Open the record again to see what is held now.';
  if (HELD_USE_NOT_ALLOWED.has(error.message))
    return 'What you are allowed to do was changed, or your confirmation is no longer accepted. Nothing was done. Open the record again; if you can no longer use held money there, ask the person who manages roles.';
  return 'The held money could not be used in this way. Nothing was done. Open the record again to see what is held now.';
}

/**
 * CREDIT-PART-1: one confirmed press for a held amount. The review reads the
 * receipt, the held line, the hold and the document afresh and writes one
 * confirmation per step, each for its exact input at the revision the step
 * before it will leave; Confirm runs them in one transaction or not at all.
 */
async function submitHeldUse(
  selectedOperation: CompiledSurfaceDataBinding['operations'][number],
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  url: URL,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const invalid = () => operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const denied = () => operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const stale = () => operationDiagnostic('OPERATION_CONFIRMATION_STALE', 422);
  const route = selectedOperation.paymentApplication?.holds
    ? paymentRoute(detail, selectedOperation)
    : null;
  const use = route && heldUse(view, detail, route);
  const companies = legalEntitySelectionForSurface(detail, url);
  const company = companies.length === 1 ? companies[0] : null;
  const [recordId, ...others] = url.searchParams.getAll('record');
  const {
    paymentAction,
    heldApplicationId,
    balanceTarget: target = '',
    balanceAmount = '',
    expectedRevision: revision,
    confirmationGrant: releaseGrant,
    voidGrant,
    applyGrant,
    heldRecord,
    heldRevision,
    applicationId,
  } = submission;
  const amount = balanceAmount.trim();
  const confirm = paymentAction === 'heldUse';
  const allowed = [
    'operationId',
    'paymentAction',
    'heldApplicationId',
    'balanceTarget',
    'balanceAmount',
    'expectedRevision',
    ...(confirm
      ? [
          'confirmationGrant',
          'voidGrant',
          'heldRecord',
          'heldRevision',
          ...(target ? ['applyGrant', 'applicationId'] : []),
        ]
      : []),
  ];
  const revisionOf = (value: string | undefined) =>
    value && /^[1-9]\d{0,14}$/u.test(value) ? Number(value) : null;
  const at = revisionOf(revision);
  if (
    !route ||
    !use ||
    surface.surfaceRole !== 'record' ||
    !company ||
    !recordId ||
    others.length ||
    (paymentAction !== 'heldUseReview' && !confirm) ||
    !heldApplicationId ||
    !UUID_PATTERN.test(heldApplicationId) ||
    !at ||
    Boolean(target) !== Boolean(amount) ||
    (target && !use.pay) ||
    Object.keys(submission).some((key) => !allowed.includes(key))
  )
    return invalid();
  // Each step's input at the revision the step before it leaves behind.
  const stepsFor = (hold: string, holdAt: number, line: string) => [
    {
      operationId: use.release.operationId,
      input: {
        recordId,
        expectedRevision: at,
        arguments: { applicationIds: [heldApplicationId] },
      },
    },
    {
      operationId: use.void.operationId,
      input: { recordId: hold, expectedRevision: holdAt + 1, arguments: {} },
    },
    ...(target
      ? [
          {
            operationId: use.pay!.operationId,
            input: {
              recordId,
              expectedRevision: at + 1,
              arguments: { lines: [{ applicationId: line, target, amount }] },
            },
          },
        ]
      : []),
  ];
  const back = paymentPath(
    surface.surfaceId,
    recordId,
    route.scope,
    company,
    'held',
  );
  try {
    if (
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [
          use.release.operationId,
          use.void.operationId,
          ...(target ? [use.pay!.operationId] : []),
        ],
        company,
      )) !== 'eligible'
    )
      return denied();
    const read = await readPayment(view, gateways, route, company, recordId);
    if (!read) return denied();
    if (confirm) {
      const holdAt = revisionOf(heldRevision);
      const grants = [releaseGrant, voidGrant, ...(target ? [applyGrant] : [])];
      if (
        !heldRecord ||
        !UUID_PATTERN.test(heldRecord) ||
        !holdAt ||
        grants.some((grant) => !grant) ||
        (target && (!applicationId || !UUID_PATTERN.test(applicationId)))
      )
        return invalid();
      await gateways.operationGateway.invokeTogether(
        view,
        stepsFor(heldRecord, holdAt, applicationId ?? '').map(
          (step, index) => ({ ...step, confirmationGrant: grants[index]! }),
        ),
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      );
      return {
        statusCode: 303,
        location: paymentPath(
          surface.surfaceId,
          recordId,
          route.scope,
          company,
          target ? 'applied' : '1',
        ),
        html: '',
      };
    }
    const { current } = read;
    const { source } = route.item;
    if (current.revision !== at) return stale();
    const currency = current.values[source.currencyFieldId];
    const number = current.values[source.numberFieldId];
    const balance = current.values[source.balanceFieldId];
    if (
      typeof currency !== 'string' ||
      !currency.trim() ||
      typeof number !== 'string' ||
      !number.trim() ||
      typeof balance !== 'string'
    )
      return invalid();
    const rows = await verifiedApplications(
      view,
      gateways,
      route,
      company,
      current,
      surfaces,
      currency,
    );
    if (!rows) return denied();
    const line = rows.find((row) => row.recordId === heldApplicationId);
    const hold = line?.document;
    if (!line || !hold) return invalid();
    const free =
      openItemUnits(balance, source.scale) +
      openItemUnits(line.amount, source.scale);
    const words = (units: bigint) => {
      const digits = String(units).padStart(source.scale + 1, '0');
      const whole = digits.slice(0, digits.length - source.scale);
      return source.scale
        ? `${whole}.${digits.slice(digits.length - source.scale)}`
        : whole;
    };
    const selected = target
      ? (
          await heldUseTargets(
            view,
            gateways,
            use.pay,
            company,
            recordId,
            surfaces,
            currency,
          )
        ).find((row) => row.recordId === target)
      : undefined;
    if (
      target &&
      (!selected ||
        !paymentAmountFits(amount, words(free), selected.balance, source.scale))
    )
      return invalid();
    const used = target ? openItemUnits(amount, source.scale) : 0n;
    const newLine = randomUUID();
    const steps = stepsFor(hold.recordId, hold.revision, newLine);
    const [grant, ...grants] = await Promise.all(
      steps.map(({ operationId, input }) =>
        gateways.operationMediation.renderConfirmationGrant(
          view,
          gateways.operationMediation.issueOrdinaryGrant(
            view,
            operationId,
            input,
          ),
        ),
      ),
    );
    return renderConfirmationTransition(
      surface,
      { label: 'use of held money', capabilityId: null },
      {
        operationId: route.operationId,
        paymentAction: 'heldUse',
        expectedRevision: String(at),
        heldApplicationId,
        heldRecord: hold.recordId,
        heldRevision: String(hold.revision),
        voidGrant: grants[0]!,
        ...(target
          ? {
              balanceTarget: target,
              balanceAmount: amount,
              applicationId: newLine,
              applyGrant: grants[1]!,
            }
          : {}),
      },
      grant!,
      back,
      {
        input: steps[0]!.input,
        summary: `Release ${currency} ${line.amount} held on ${line.number}, void ${line.number}${
          selected
            ? ` and apply ${currency} ${words(used)} from ${number} to ${selected.label}`
            : ''
        }? ${currency} ${words(free - used)} of ${number} is then the customer’s credit. All of it happens, or none of it.`,
        columns: ['Step', 'Document', 'Amount'],
        rows: [
          [
            'Release and void the hold',
            line.number,
            `${currency} ${line.amount}`,
          ],
          ...(selected
            ? [['Apply', selected.label, `${currency} ${words(used)}`]]
            : []),
          ['Left as credit', number, `${currency} ${words(free - used)}`],
        ],
      },
    );
  } catch (error) {
    const code = operationMessageRef(error).code;
    if (code === 'OPERATION_PERMISSION_DENIED') return denied();
    if (code === 'OPERATION_RELEASE_MOVED')
      return operationDiagnostic(code, 409);
    if (!confirm) return invalid();
    if (code === 'OPERATION_CONFIRMATION_STALE') return stale();
    // A step the core refused (it names a key, not a sentence) undid the whole
    // press: somebody else used the money or paid the document meanwhile.
    const because = plainRefusalSentence(error) ?? heldUseRefusal(error);
    if (because)
      return {
        statusCode: 422,
        html: `<main role="alert" data-plain-refusal><h1>Held money not used</h1><p>${escapeHtml(because)}</p></main>`,
      };
    return operationDiagnostic('OPERATION_UNAVAILABLE', 503, error);
  }
}

export function coversParty(
  coverage: Pick<
    SharedListCoverage,
    | 'hasMore'
    | 'pageOffset'
    | 'includeArchived'
    | 'referenceScope'
    | 'nextCursor'
  >,
  expected: { relationId: string; recordId: string },
) {
  return (
    coverage.hasMore === false &&
    coverage.nextCursor === null &&
    coverage.pageOffset === 0 &&
    coverage.includeArchived === false &&
    coverage.referenceScope?.relationId === expected.relationId &&
    coverage.referenceScope.recordId === expected.recordId
  );
}

/**
 * The credits of one company, in one list read under this person's own list
 * access (no read per credit). Null when the list cannot be read whole.
 */
async function targetIssueSourceOptions(
  view: RuntimeViewContract.RequestRuntimeView,
  authority: NonNullable<ReturnType<typeof targetIssueSourceAuthority>>,
  queryGateway: SemanticQueryGateway,
  company: string,
): Promise<TargetIssueSourceChoices | null> {
  const target = authority.list;
  if (target.binding.query.queryType === 'aggregate') return null;
  const query = pickerEnumerationQuery(
    view,
    target.surface,
    target.binding.query,
  );
  const scope = query.legalEntityScope;
  try {
    const result = await queryGateway.invoke(view, {
      arguments: {
        includeArchived: false,
        list: {
          cursor: null,
          matchMode: 'substring',
          pageSize: query.maximumResultCount,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: '',
          sort: [],
        },
        ...(scope ? { [scope.operand.parameterId]: company } : {}),
      },
      queryId: query.queryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    });
    if (result.outcome !== 'exact') return null;
    const shared = requireSharedListResult(result);
    if (shared.listCoverage.hasMore) return null;
    return targetIssueSourceChoices(
      shared.records,
      target.binding.displayFieldId ?? null,
      authority.numberFieldId,
    );
  } catch {
    return null;
  }
}

/**
 * The chosen credit's current revision, read under this person's own read
 * of the credit in the company; null when the read shows no such credit.
 */
async function targetIssueSourceRevision(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  queryId: string,
  company: string,
  recordId: string,
): Promise<number | null> {
  const query = registeredSemanticQueryFromPinnedView(view, queryId);
  const scope = query?.legalEntityScope;
  if (!query || query.queryType !== 'get' || !scope) return null;
  try {
    const result = await queryGateway.invoke(view, {
      arguments: { [scope.operand.parameterId]: company, recordId },
      queryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    });
    const records = result.records.filter(
      (record) => record.recordId === recordId && !record.archived,
    );
    return result.outcome === 'exact' && records.length === 1
      ? records[0]!.revision
      : null;
  } catch {
    return null;
  }
}

/**
 * The choice before a target issue's review: one credit, by its listed
 * label, from this company. Posting it reviews again; no grant is minted
 * here and nothing typed by the person reaches the operation.
 */
export function renderTargetIssueSourceChoice(
  surface: CompiledSurfaceDefinition,
  operation: Pick<
    CompiledSurfaceDataBinding['operations'][number],
    'label' | 'operationId'
  >,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  sourceLabel: string,
  choices: TargetIssueSourceChoices,
  changed: boolean,
  notice?: string,
): SurfaceRuntimeResponse {
  const { options, withheld } = choices;
  const previous = submission[TARGET_ISSUE_SOURCE_FIELD];
  const requestLocation = new URL(requestUrl, 'http://surface-runtime.local');
  const action = `${requestLocation.pathname}${requestLocation.search}`;
  const kept = {
    operationId: operation.operationId,
    recordId: submission.recordId ?? '',
    idempotencyKey: changed
      ? randomUUID()
      : (submission.idempotencyKey ?? randomUUID()),
  };
  const preserved = Object.entries(kept)
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const label = escapeHtml(sourceLabel.toLowerCase());
  const radios = options
    .map(
      (option) =>
        `<li><label><input type="radio" name="${TARGET_ISSUE_SOURCE_FIELD}" value="${escapeHtml(option.recordId)}" required${option.recordId === previous ? ' checked' : ''}> ${escapeHtml(option.label)}</label></li>`,
    )
    .join('');
  const hidden = withheld
    ? `<p>${withheld === 1 ? 'One more is' : `${String(withheld)} more are`} not listed: nothing you can see tells ${withheld === 1 ? 'it' : 'them'} apart. Give each a distinct name to choose it here.</p>`
    : '';
  const body = options.length
    ? `<form method="post" action="${escapeHtml(action)}">${preserved}<fieldset><legend>Choose a ${label}</legend><ul class="choice-list">${radios}</ul></fieldset><button class="primary-action" type="submit">Review</button><a class="secondary-action" href="${escapeHtml(action)}">Back to record</a></form>`
    : `<p>No ${label} in this company can be applied.</p><a class="secondary-action" href="${escapeHtml(action)}">Back to record</a>`;
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="choose-source"><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>${escapeHtml(operation.label)}</h1>${notice ? `<p role="alert">${escapeHtml(notice)}</p>` : ''}<p>The ${label} you choose pays this in full when you confirm. You review the amounts before anything is posted.</p>${body}${hidden}</main></body></html>`,
    statusCode: options.length ? 200 : 422,
  });
}

/**
 * MONEY-TO-BANK-1: which cash account the money moves through, asked before
 * the review whenever several could take it. No account is preselected, and
 * the review that follows names the picked one.
 */
export function renderCashAccountChoice(
  surface: CompiledSurfaceDefinition,
  operation: Pick<
    CompiledSurfaceDataBinding['operations'][number],
    'label' | 'operationId'
  >,
  kept: SurfaceRuntimeSubmission,
  requestUrl: string,
  choices: readonly CashAccountChoice[],
): SurfaceRuntimeResponse {
  const requestLocation = new URL(requestUrl, 'http://surface-runtime.local');
  const action = `${requestLocation.pathname}${requestLocation.search}`;
  const preserved = Object.entries(kept)
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const radios = choices
    .map(
      (choice) =>
        `<li><label><input type="radio" name="${CASH_ACCOUNT_FIELD}" value="${escapeHtml(choice.accountId)}" required> ${escapeHtml(`${choice.code} ${choice.label}`)}</label></li>`,
    )
    .join('');
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="choose-cash-account"><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>${escapeHtml(operation.label)}</h1><p>This company has more than one cash account. Choose the one the money goes through. You review the posting before anything is posted.</p><form method="post" action="${escapeHtml(action)}">${preserved}<fieldset><legend>Choose the account</legend><ul class="choice-list">${radios}</ul></fieldset><button class="primary-action" type="submit">Review</button><a class="secondary-action" href="${escapeHtml(action)}">Back to record</a></form></main></body></html>`,
    statusCode: 200,
  });
}

/**
 * PREPAID-SPREAD-1: no month is due. The bills whose cost still has months to
 * book, and one way to end each early: its review comes next, nothing is booked
 * by choosing.
 */
export function renderSpreadEndChoice(
  surface: CompiledSurfaceDefinition,
  operation: Pick<
    CompiledSurfaceDataBinding['operations'][number],
    'label' | 'operationId'
  >,
  recordId: string,
  requestUrl: string,
  choices: readonly SpreadCost[],
): SurfaceRuntimeResponse {
  const requestLocation = new URL(requestUrl, 'http://surface-runtime.local');
  const action = escapeHtml(
    `${requestLocation.pathname}${requestLocation.search}`,
  );
  const radios = choices
    .map(
      (choice) =>
        `<li><label><input type="radio" name="${SPREAD_END_FIELD}" value="${escapeHtml(choice.recordId)}" required> ${escapeHtml(choice.words)}</label></li>`,
    )
    .join('');
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="choose-spread-end"><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>No month is due now</h1><p>These costs still have months to book. Each month can be booked from its last day. If a cost ends early, choose it: you review one entry for everything that is left before anything is booked.</p><form method="post" action="${action}"><input type="hidden" name="operationId" value="${escapeHtml(operation.operationId)}"><input type="hidden" name="recordId" value="${escapeHtml(recordId)}"><input type="hidden" name="idempotencyKey" value="${randomUUID()}"><fieldset><legend>End one early</legend><ul class="choice-list">${radios}</ul></fieldset><button class="primary-action" type="submit">Review the rest</button><a class="secondary-action" href="${action}">Back to record</a></form></main></body></html>`,
    statusCode: 200,
  });
}

/** RECORD-FOLLOWS-1: what the person read of it goes along with the yes. */
const FOLLOWS_READ = 'followsRead';
const followsReadOf = (
  submission: Readonly<Record<string, string | undefined>>,
): string | undefined =>
  /^[0-9a-f]{64}$/u.test(submission[FOLLOWS_READ] ?? '')
    ? submission[FOLLOWS_READ]
    : undefined;
const followsFields = (sentences: readonly string[], digest: string): string =>
  `<section data-follows><p>This also changes records that follow:</p><ul>${sentences.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul></section><input type="hidden" name="${FOLLOWS_READ}" value="${escapeHtml(digest)}">`;
/** A save that does more than itself: read it, then say yes to all of it. */
function renderFollowsQuestion(
  label: string,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  asked: RecordFollowsReview,
): SurfaceRuntimeResponse {
  const { pathname, search } = new URL(
    requestUrl,
    'http://surface-runtime.local',
  );
  const action = escapeHtml(pathname + search);
  const kept = Object.entries(submission)
    .filter(([key]) => key !== FOLLOWS_READ)
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const body = asked.sentences.length
    ? followsFields(asked.sentences, asked.digest)
    : '<p>It changes no other record now.</p>';
  return {
    statusCode: 200,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Confirm ${escapeHtml(label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="follows"><h1>Confirm ${escapeHtml(label)}</h1>${asked.changed ? `<p role="alert">${escapeHtml(FOLLOWS_AGAIN)}</p>` : ''}<p>Nothing is saved yet.</p><form method="post" action="${action}">${kept}${body}<button class="primary-action" type="submit">Confirm ${escapeHtml(label)}</button><a class="secondary-action" href="${action}">Cancel</a></form></main></body></html>`,
  };
}

function renderConfirmationTransition(
  surface: CompiledSurfaceDefinition,
  operation: Pick<
    CompiledSurfaceDataBinding['operations'][number],
    'label' | 'capabilityId'
  >,
  submission: SurfaceRuntimeSubmission,
  grant: string,
  requestUrl: string,
  review?: OperationReview,
  changed = false,
  warning?: string,
  /** STEPS-1 (c): the drafts the action also makes, already rendered. */
  drafts = '',
  /** DELIVER-UNIT-1: what is asked before the yes, sent along with it. */
  fields = '',
): SurfaceRuntimeResponse {
  const requestLocation = new URL(requestUrl, 'http://surface-runtime.local');
  const action = `${requestLocation.pathname}${requestLocation.search}`;
  const preserved = Object.entries(submission)
    .filter(
      ([key]) =>
        ![
          'confirmationGrant',
          'confirmed',
          ASK_APPROVAL_FIELD,
          STILL_TO_COME,
          STILL_TO_COME_SEEN,
          FOLLOWS_READ,
        ].includes(key) && !key.startsWith(ARRIVAL_DAY),
    )
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const reviewHtml = review
    ? `${changed ? '<p role="alert">The issue details changed. Review the updated figures and confirm again.</p>' : ''}<p>${escapeHtml(review.summary)}</p>${review.rows.length ? reviewPairs(review.columns, review.rows) : ''}${drafts}`
    : '';
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Confirm ${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="preview"><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>Confirm ${escapeHtml(operation.label)}</h1><p>Check the details, then confirm.</p>${warning ? `<p role="alert" data-held-money>${escapeHtml(warning)}</p>` : ''}${reviewHtml}${!review && operation.capabilityId ? `<section data-predicted-effects="registered-capability"><strong>Predicted effects</strong><p>The registered capability <code>${escapeHtml(operation.capabilityId)}</code> will validate this draft and append its declared business facts. The screen will wait for the committed result.</p></section>` : ''}<form method="post" action="${escapeHtml(action)}">${preserved}<input type="hidden" name="confirmationGrant" value="${escapeHtml(grant)}">${fields}<button class="primary-action" type="submit">Confirm ${escapeHtml(operation.label)}</button><a class="secondary-action" href="${escapeHtml(action)}">${review || warning ? 'Back to record' : 'Cancel'}</a></form></main></body></html>`,
    statusCode: 200,
  });
}

/** MONEY-ASKS-1: the question a void asks first. Nothing is confirmed by it. */
function renderVoidQuestion(
  surface: CompiledSurfaceDefinition,
  operation: Pick<CompiledSurfaceDataBinding['operations'][number], 'label'>,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  question: string,
  nothing = 'Nothing is voided yet.',
): SurfaceRuntimeResponse {
  const at = new URL(requestUrl, 'http://surface-runtime.local');
  const action = escapeHtml(`${at.pathname}${at.search}`);
  const preserved = Object.entries(submission)
    .filter(
      ([key]) =>
        ![
          'confirmationGrant',
          'confirmed',
          VOID_REASON_FIELD,
          VOID_AGAIN_FIELD,
        ].includes(key),
    )
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const label = escapeHtml(operation.label);
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${label} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-void-question><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>${label}</h1><p>${nothing}</p><form method="post" action="${action}">${preserved}${question}<button class="primary-action" type="submit">Continue</button><a class="secondary-action" href="${action}">Back to record</a></form></main></body></html>`,
    statusCode: 200,
  });
}

/** The button that asks for an approval posts this beside the move itself. */
const ASK_APPROVAL_FIELD = 'askApproval';

type MoveApprovalStep =
  | 'ask'
  | 'waiting'
  | 'asked'
  | 'unusable'
  /** APPROVE-BY-AMOUNT-1: nobody can say what the record adds up to. */
  | 'amountUnknown';

/** The approval service's refusal of a second request for one version. */
const MOVE_APPROVAL_ALREADY_REQUESTED =
  'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED';
const MOVE_APPROVAL_NOT_NEEDED = 'MODULE_MOVE_APPROVAL_NOT_NEEDED';
const MOVE_APPROVAL_AMOUNT_UNKNOWN = 'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN';

/** The record type of an active move that needs an approval, or undefined. */
function moveNeedingApproval(
  view: RuntimeViewContract.RequestRuntimeView,
  operationId: string,
): { readonly entityId: string; readonly byAmount: boolean } | undefined {
  const effect = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (candidate) =>
      candidate.operationId === operationId && candidate.lifecycle === 'active',
  )?.effect;
  return effect?.kind === 'transitionStateEffect' && effect.approval
    ? {
        entityId: effect.entity.targetId,
        byAmount: effect.approval.steps !== undefined,
      }
    : undefined;
}

/**
 * OWNER-REPAIR-1: what a person reads instead of "Confirm <move>" while the
 * move has no approval they can use: ask for one, or that one is waiting.
 */
function renderMoveApproval(
  surface: CompiledSurfaceDefinition,
  operation: Pick<CompiledSurfaceDataBinding['operations'][number], 'label'>,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  step: MoveApprovalStep,
  /** Why the last request was declined ('' when no reason is shown). */
  declined: string | null = null,
  /** ONE-DOOR-1: the linked step the action also does, as reviewed now. */
  about = '',
  /** BOOKING-EDGES-1: what the owner wants a person warned of before it. */
  warning?: string,
  /** STEPS-2: the tables of what it drafts and posts, as on its review. */
  tables = '',
): SurfaceRuntimeResponse {
  const requestLocation = new URL(requestUrl, 'http://surface-runtime.local');
  const action = escapeHtml(
    `${requestLocation.pathname}${requestLocation.search}`,
  );
  const label = escapeHtml(operation.label);
  const title =
    step === 'ask' || step === 'unusable' || step === 'amountUnknown'
      ? `${label} needs an approval`
      : step === 'asked'
        ? 'Approval asked for'
        : `${label} is waiting for approval`;
  const text =
    step === 'amountUnknown'
      ? 'Who must approve depends on the amount of this record, and that amount cannot be worked out yet. Fill in the missing price or amount on the record first. Nothing was changed.'
      : step === 'unusable'
        ? 'There is no approval that can be used for this record as it is now. The request may still be waiting for a decision. If the record or the application changed after it was approved, or whoever approved it may no longer do so, that approval does not count.'
        : step === 'ask'
          ? 'Someone who may approve it must say yes first. Asking changes nothing on the record. If the record changes before you use the approval, ask again.'
          : 'Nothing has changed on the record yet. Whoever may approve it finds the request under Record approvals in the account menu. Once it is approved, press the same button on the record again.';
  const more =
    step === 'waiting'
      ? '<p>If the record or the application changed after that request, it no longer counts. Ask again.</p>'
      : declined !== null
        ? `<p>The last request was declined${declined ? `: ${escapeHtml(declined)}` : '.'}</p>`
        : '';
  const preserved = Object.entries(submission)
    .filter(
      ([key]) =>
        !['confirmationGrant', 'confirmed', ASK_APPROVAL_FIELD].includes(key),
    )
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${title} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-move-approval="${step}"><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>${title}</h1>${warning ? `<p role="alert" data-move-warning>${escapeHtml(warning)}</p>` : ''}<p>${text}</p>${about ? `<p data-linked-step="review">The approval also covers its linked step. ${escapeHtml(about)}</p>` : ''}${tables}${more}${step !== 'asked' && step !== 'amountUnknown' ? `<form method="post" action="${action}">${preserved}<input type="hidden" name="${ASK_APPROVAL_FIELD}" value="yes"><button class="primary-action" type="submit">${step === 'waiting' ? 'Ask again' : 'Ask for approval'}</button><a class="secondary-action" href="${action}">Back to record</a></form>` : `<p><a class="primary-action" href="${action}">Back to record</a></p>`}</main></body></html>`,
    statusCode:
      step === 'unusable' ? 409 : step === 'amountUnknown' ? 422 : 200,
  });
}

/**
 * TASKS-SURVIVE-1 S0: the grant on the page is not one this server can read
 * (its envelope or signature): it was drawn by a server that has restarted
 * since, or by another server. Nothing was written. A grant this server
 * issued whose claims no longer match keeps the stale-confirmation answer.
 */
function reviewExpired(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'SemanticOperationConfirmationGrantError'
  );
}

/** The expired-review answer: a Review again form carrying every typed value. */
function renderReviewExpired(
  surface: CompiledSurfaceDefinition,
  operation: Pick<CompiledSurfaceDataBinding['operations'][number], 'label'>,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  /** `unsaved`: the review was never kept (review 2 item 6). */
  reason: 'expired' | 'unsaved' = 'expired',
): SurfaceRuntimeResponse {
  const requestLocation = new URL(requestUrl, 'http://surface-runtime.local');
  const action = `${requestLocation.pathname}${requestLocation.search}`;
  const preserved = Object.entries(submission)
    .filter(([key]) => key !== 'confirmationGrant' && key !== 'confirmed')
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const ref =
    reason === 'unsaved'
      ? ({ code: 'OPERATION_UNAVAILABLE' } as const)
      : ({ code: 'OPERATION_REVIEW_EXPIRED' } as const);
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="${reason}"><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><div role="alert" ${messageAttributes(ref)}>${messageBody(ref, '', 'h1')}</div><form method="post" action="${escapeHtml(action)}">${preserved}<button class="primary-action" type="submit">Review again</button><a class="secondary-action" href="${escapeHtml(action)}">Back to record</a></form></main></body></html>`,
    statusCode: reason === 'unsaved' ? 503 : 409,
  });
}

/**
 * Every message renderer in this file takes a `SurfaceMessageRef` and nothing
 * else — no title, no message, no free code string. That is ADR-0048 §5's
 * structural companion: a hardcoded sentence is not caught after the fact, it
 * has nowhere to be passed.
 */
/**
 * A declared printable document as its own page: no navigation, commands or
 * script, only the document and a print stylesheet. The browser's Print command
 * prints it or saves it as PDF (owner ruling G).
 */
/** A printable document; it names the release that printed it. */
function printDocumentPage(
  view: RuntimeViewContract.RequestRuntimeView,
  title: string,
  body: string,
  statusCode: number,
): SurfaceRuntimeResponse {
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(title)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone print-page"><main class="print-shell" data-release-id="${escapeHtml(view.release.releaseId)}" data-release-content-hash="${escapeHtml(view.release.contentHash)}" data-pointer-fence="${view.pointer.fence}">${body}</main></body></html>`,
    statusCode,
  });
}

/** A refusal said in words, as a page of its own like every other refusal, with a way back when it has one. */
function plainRefusalPage(
  title: string,
  sentence: string,
  back?: string,
  /** LOST-UNIT-2: the refusal's own code, for whoever looks into it. */
  reference?: string,
): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(title)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><div class="standalone__card"><main role="alert" data-plain-refusal><h1>${escapeHtml(title)}</h1><p>${escapeHtml(sentence)}</p>${reference ? `<p class="reference">Reference: <code>${escapeHtml(reference)}</code></p>` : ''}${back === undefined ? '' : `<a class="secondary-action" href="${escapeHtml(back)}">Back</a>`}</main></div></body></html>`;
}

export function renderApplicationDiagnostic(
  statusCode: number,
  ref: SurfaceMessageRef,
  /** CLOSED-WORDS-1: the refusal itself, where there is one: a listed one says
   * its own sentence instead of the general words. */
  refusal?: unknown,
): SurfaceRuntimeResponse {
  const said = saidForGeneral(ref, refusalWords(refusal)?.sentence);
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(said ? 'Not done' : surfaceMessage(ref.code).sentence)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" role="alert" ${messageAttributes(ref)}>${messageBody(ref, diagnosticEyebrow(), 'h1', true, said)}</main></body></html>`,
    statusCode,
  });
}

/**
 * GO-LIVE-WAIT-1: the page while a go-live is the reason it could not be
 * shown, with one plain way to ask for it again. `retry` is this app's own
 * path; it opens the page and never repeats a form that was posted.
 */
export function renderAppBeingUpdated(retry: string): SurfaceRuntimeResponse {
  const page = renderApplicationDiagnostic(503, { code: 'APP_BEING_UPDATED' });
  return Object.freeze({
    ...page,
    html: page.html.replace(
      '</main>',
      `<a class="secondary-action" data-try-again href="${escapeHtml(retry)}">Try again</a></main>`,
    ),
  });
}

export function renderWorkflowApprovals(
  view: RuntimeViewContract.RequestRuntimeView,
  { worklist, message, results }: WorkflowApprovalsData,
): SurfaceRuntimeResponse {
  assertRequestRuntimeView(view);
  const plans = worklist.approvals.map(renderApprovalPlan).join('');
  const waiting = (worklist.waitingStarts ?? [])
    .map(
      ({ instanceId, workflowId, disposition, notBefore }) =>
        `<li>${escapeHtml(workflowId)} · <code>${escapeHtml(instanceId)}</code> · ${disposition === 'rate-limit-overflow' ? 'Queue full. A platform operator must release or dismiss this start.' : `Waiting for capacity. Eligible from ${escapeHtml(notBefore.toISOString())}.`}</li>`,
    )
    .join('');
  const runs = worklist.suspended
    .map(
      ({ runId, workflowId, reason }) =>
        `<li><label><input name="run-${escapeHtml(runId)}" type="checkbox"> ${escapeHtml(workflowId)} · <code>${escapeHtml(runId)}</code></label> <span>${escapeHtml(reason)}</span></li>`,
    )
    .join('');
  const notice = message
    ? `<section class="panel" role="status" ${messageAttributes(message)}>${messageBody(message, '', 'h2')}</section>`
    : '';
  const outcome = results
    ? `<section class="panel" role="status"><h2>Run results</h2><ul>${results
        .map(
          ({ runId, outcome }) =>
            `<li><code>${escapeHtml(runId)}</code> · ${escapeHtml(outcome)}</li>`,
        )
        .join('')}</ul></section>`
    : '';
  const content = `<h1>Approvals</h1><div data-workflow-approvals>${notice}${outcome}
    <section class="panel"><h2>Pending plans</h2>
      ${plans || workflowWorklistEmpty('WORKFLOW_APPROVALS_EMPTY')}
    </section>
    ${waiting ? `<section class="panel"><h2>Waiting workflow starts</h2><ul>${waiting}</ul></section>` : ''}
    <section class="panel"><h2>Suspended runs</h2>
      ${
        runs
          ? `<form action="${WORKFLOW_APPROVALS_HREF}" method="post">
        <ul>${runs}</ul>
        <button name="action" value="retry">Retry selected</button>
        <button name="action" value="cancel">Cancel selected</button>
      </form>`
          : workflowWorklistEmpty('WORKFLOW_SUSPENDED_EMPTY')
      }
    </section></div>
  `;
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  return {
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      content,
      null,
      false,
      null,
      'Approvals',
    ),
    statusCode: 200,
  };
}

/** ONE-SHOP-ROLE-1: the result of the one shop that names this person. */
export async function renderMyResult(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'ownResult' | 'queryGateway' | 'taxSettings'
  >,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  await loadShellMenu(view, gateways);
  const asked = readMyResultAsk(url);
  const offers = (await gateways.ownResult?.offered(view as never)) ?? [];
  const only =
    asked && !asked.company && !asked.kind && offers.length === 1
      ? { company: offers[0]!.company, kind: offers[0]!.kind.id }
      : {};
  const ask = asked && { ...asked, ...only };
  const chosen =
    ask &&
    offers.find((o) => o.company === ask.company && o.kind.id === ask.kind);
  // Without the right, and for what is not theirs, as if there were no page.
  if (
    !ask ||
    !gateways.ownResult ||
    offers.length === 0 ||
    ((ask.company || ask.kind) && !chosen)
  )
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const found = !chosen
    ? null
    : ask.account
      ? await gateways.ownResult.entries(
          view as never,
          chosen.company,
          chosen.kind.id,
          {
            from: ask.from!,
            through: ask.through!,
            account: ask.account,
            currency: ask.currency!,
            after: ask.after,
          },
        )
      : await gateways.ownResult.read(
          view as never,
          chosen.company,
          chosen.kind.id,
          ask,
        );
  if (chosen && !found)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = new Map(
    offers.length > 1
      ? (await openAccountsCompanies(view, gateways.queryGateway)).map(
          ({ recordId, label }) => [recordId, label] as const,
        )
      : [],
  );
  const { title, html } = myResultBody(ask, offers, companies, found);
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<section class="panel open-accounts">${html}</section>`,
      null,
      false,
      null,
      title,
    ),
    statusCode: 200,
  });
}

/** AGEING-STATEMENTS-1: who owes what at a day, or one account's statement. */
export async function renderOpenAccounts(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'openAccounts' | 'queryGateway' | 'taxSettings'
  >,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  await loadShellMenu(view, gateways);
  const ask = readOpenAccountsAsk(url);
  if (!ask || !gateways.openAccounts)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = await openAccountsCompanies(view, gateways.queryGateway);
  const company =
    ask.company ?? (companies.length === 1 ? companies[0]!.recordId : null);
  const asked = { ...ask, company };
  const ends = askedBands(asked);
  const answer =
    company === null || ends === null
      ? null
      : await gateways.openAccounts.read(view as never, {
          direction: ask.direction,
          company,
          day: ask.day ?? undefined,
          ends,
          partyId: ask.party ?? undefined,
          since: ask.since ?? undefined,
        });
  const { title, html } = openAccountsBody(
    asked,
    answer,
    companies,
    (entityId, recordId) => {
      const target = ask.print
        ? undefined
        : selection.surfaces.find(
            (s) =>
              s.surfaceRole === 'record' &&
              s.lifecycle === 'active' &&
              surfaceSourceEntityId(view, s) === entityId,
          );
      return target && company
        ? surfaceHref(target, recordId, false, {
            view,
            legalEntitySelection: [company],
          })
        : null;
    },
  );
  const notice =
    ends === null
      ? '<p role="alert">Enter up to six rising numbers of days, for example 30, 60, 90.</p>'
      : '';
  const statusCode =
    ends === null
      ? 422
      : !answer || answer.kind === 'accounts' || answer.kind === 'undeclared'
        ? 200
        : answer.kind === 'unavailable'
          ? 404
          : answer.kind === 'failed'
            ? 503
            : 422;
  if (ask.print && answer?.kind === 'accounts')
    return printDocumentPage(view, title, html, statusCode);
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<section class="panel open-accounts">${notice}${html}</section>`,
      null,
      false,
      null,
      title,
    ),
    statusCode,
  });
}

/** SALES-TAX-T8: the tax of a period and its tie to the books; it only reads. */
export async function renderTaxReport(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: SurfaceRuntimeGateways,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  await loadShellMenu(view, gateways);
  const asked = readTaxReportAsk(url);
  if (!asked || !gateways.taxReport)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = await openAccountsCompanies(view, gateways.queryGateway);
  const company =
    asked.company ?? (companies.length === 1 ? companies[0]!.recordId : null);
  const ask = { ...asked, company };
  const answer =
    company === null
      ? null
      : await gateways.taxReport.read(view, {
          company,
          from: ask.from ?? undefined,
          through: ask.through ?? undefined,
          behind: ask.behind ?? undefined,
          page: ask.page,
          whole: ask.output !== 'page',
        });
  const recordSurface = (type: string) =>
    selection.surfaces.find(
      (s) =>
        s.surfaceRole === 'record' &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(view, s) === type,
    );
  const typeName = (type: string) => {
    const surface = recordSurface(type);
    return surface ? entityLabel(surface) : 'Document';
  };
  if (ask.output === 'csv' && answer?.kind === 'report')
    return Object.freeze({
      download: Object.freeze({
        body: taxReportCsv(
          answer,
          companies.find((c) => c.recordId === company)?.label ?? '',
          typeName,
          ask.behind,
        ),
        contentType: 'text/csv; charset=utf-8' as const,
        fileName: exportFileName(
          `${TAX_REPORT_TITLE} ${answer.meta.from} ${answer.meta.through}`,
          new Date(answer.meta.readInstant),
        ),
      }),
      html: '',
      statusCode: 200,
    });
  const { title, html } = taxReportBody(ask, answer, companies, {
    typeName,
    link: (type, recordId) => {
      const target = recordSurface(type);
      return target && company
        ? surfaceHref(target, recordId, false, {
            view,
            legalEntitySelection: [company],
          })
        : null;
    },
  });
  const statusCode =
    !answer || answer.kind === 'report' || answer.kind === 'booksNotStarted'
      ? 200
      : answer.kind === 'unavailable'
        ? 404
        : answer.kind === 'failed'
          ? 503
          : 422;
  if (ask.output === 'print' && answer?.kind === 'report')
    return printDocumentPage(view, title, html, statusCode);
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<section class="panel open-accounts" data-tax-report-page>${html}</section>`,
      null,
      false,
      null,
      title,
    ),
    statusCode,
  });
}

/** SALES-TAX-T5: customers by part of their name, under the person's own rights. */
async function findTaxCustomers(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: SemanticQueryGateway,
  types: readonly string[],
  search: string,
  company: string,
  archived = false,
): Promise<TaxCustomers> {
  const found: TaxCustomer[] = [];
  let more = false;
  for (const entityId of types) {
    const list = namedListFor(view, entityId);
    if (!list) continue;
    const { nameField, query } = list;
    // A list this person may not open offers no customer.
    const result = await gateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          includeArchived: archived,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            pageSize: Math.min(STAFF_NAMES_PAGE, query.maximumResultCount),
            search,
            matchMode: 'substring',
            sort: [{ fieldId: nameField, direction: 'ascending' }],
            relationLabels: [],
          },
          ...(query.legalEntityScope && {
            [query.legalEntityScope.operand.parameterId]: company,
          }),
        },
      })
      .catch(() => null);
    if (!result) continue;
    const { records, listCoverage } = requireSharedListResult(result);
    more ||= listCoverage.hasMore;
    const numbers = query.selections.filter(({ fieldId }) =>
      /_(?:number|code)$/u.test(fieldId),
    );
    for (const record of records) {
      const name = shownText(record, nameField);
      if ((record.archived && !archived) || name === null) continue;
      found.push({
        entityId,
        recordId: record.recordId,
        name,
        detail: numbers
          .flatMap(({ fieldId }) => shownText(record, fieldId) ?? [])
          .join(' · ')
          .slice(0, 120),
      });
    }
  }
  return { search, found, more };
}

const shownText = (record: SemanticRecordDto, field: string) => {
  const value = record.displayValues?.[field] ?? record.values[field];
  return typeof value === 'string' &&
    value.trim() &&
    !record.withheldFieldIds?.includes(field)
    ? value.trim()
    : null;
};

/** The names of these customers, each read as its own page reads it. */
async function taxCustomerNames(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: SemanticQueryGateway,
  customers: readonly Pick<TaxCustomer, 'entityId' | 'recordId'>[],
  company: string,
): Promise<ReadonlyMap<string, string>> {
  const names = new Map<string, string>();
  const payload = view.projections.query.payload as unknown as {
    queries: { queryId: string }[];
  };
  for (const entityId of new Set(customers.map((one) => one.entityId))) {
    const nameField = namedListFor(view, entityId)?.nameField;
    const get = payload.queries
      .map(({ queryId }) =>
        registeredSemanticQueryFromPinnedView(view, queryId),
      )
      .find(
        (query) =>
          query?.queryType === 'get' &&
          query.lifecycle === 'active' &&
          !query.readModel &&
          query.sourceEntityId === entityId,
      );
    if (!nameField || get?.queryType !== 'get') continue;
    const ids = customers.flatMap((one) =>
      one.entityId === entityId ? [one.recordId] : [],
    );
    // A few at a time: a page shows a hundred at most.
    for (let at = 0; at < ids.length; at += 5)
      await Promise.all(
        ids.slice(at, at + 5).map(async (recordId) => {
          const result = await gateway
            .invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: get.queryId,
              arguments: {
                includeArchived: true,
                recordId,
                ...(get.legalEntityScope && {
                  [get.legalEntityScope.operand.parameterId]: company,
                }),
              },
            })
            .catch(() => null);
          const record = result?.records[0];
          const name = record ? shownText(record, nameField) : null;
          if (name !== null) names.set(recordId, name);
        }),
      );
  }
  return names;
}

/** The idempotency key of one yes: the same grant is always the same change. */
const keyOfGrant = (grant: string) => {
  const hex = createHash('sha256').update(grant).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/**
 * SALES-TAX-T2: places, tax numbers, tax codes with their rates, and the
 * account of each tax. The catalog reviews and confirms; an account goes
 * through the application's own "Put account" with a grant for these inputs.
 */
export async function renderTaxSettings(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: SurfaceRuntimeGateways,
  submission: Readonly<Record<string, string>> | null,
): Promise<SurfaceRuntimeResponse> {
  const denied = () =>
    renderApplicationDiagnostic(403, { code: 'OPERATION_PERMISSION_DENIED' });
  const selection = selectSurface(view, '/');
  const { taxSettings: screens } = gateways;
  if ('statusCode' in selection || !screens) return denied();
  const mayPut = async (operationId: string, input: TaxAccountInput) =>
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [operationId],
      input.recordId,
    )) === 'eligible';
  const page = await taxSettingsPage(
    view,
    url,
    {
      screens,
      companies: await openAccountsCompanies(view, gateways.queryGateway),
      today: (company) => sendingToday(view, gateways, company),
      zone: async (company) =>
        (await gateways.pressTold?.zoneOf(view, company)) ?? null,
      customers: (types, search, company, archived) =>
        findTaxCustomers(
          view,
          gateways.queryGateway,
          types,
          search,
          company,
          archived,
        ),
      customerNames: (customers, company) =>
        taxCustomerNames(view, gateways.queryGateway, customers, company),
      accountReview: async (operationId, input) =>
        (await mayPut(operationId, input))
          ? gateways.operationMediation.renderConfirmationGrant(
              view,
              gateways.operationMediation.issueOrdinaryGrant(
                view,
                operationId,
                { ...input },
              ),
            )
          : null,
      accountConfirm: async (operationId, input, grant) => {
        if (!(await mayPut(operationId, input))) return false;
        await gateways.operationMediation.resolveConfirmationGrant(view, grant);
        const { outcome } = await gateways.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: { ...input },
            confirmationGrant: grant,
            // A second press of the same yes is the same change.
            idempotencyKey: keyOfGrant(grant),
          },
          gateways.operationMediation.issueInvocation(
            view,
            'UI',
            input.recordId,
          ),
        );
        return outcome === 'succeeded';
      },
    },
    submission,
  );
  if (page.kind === 'denied') return denied();
  if (page.kind === 'go')
    return { html: '', statusCode: 303, location: page.location };
  await loadShellMenu(view, gateways);
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      taxSettingsBody(page),
      null,
      false,
      null,
      TAX_TITLE,
    ),
    statusCode: 'status' in page ? page.status : 200,
  });
}

/** The record types something is due on, for the page's own choice. */
const dueTypes = (view: RuntimeViewContract.RequestRuntimeView) =>
  [
    ...new Map(
      dueAgainOf(view.projections.surface.payload).rules.map((rule) => [
        rule.entityId,
        rule.entityLabel,
      ]),
    ),
  ].map(([entityId, label]) => ({ entityId, label }));

/**
 * SERVICE-DUE-1: what falls due on a booked unit before its booking ends, by
 * unit. A note on the page of the record that books it; nothing is refused.
 */
async function dueBeforeBookingsEnd(
  gateways: SurfaceRuntimeGateways,
  view: RuntimeViewContract.RequestRuntimeView,
  company: string,
  bookings: LiveBookings | undefined,
) {
  const { dueAgain } = gateways;
  if (!dueAgain || bookings?.status !== 'ready') return [];
  const found = [];
  // One at a time: each read takes a database connection of its own.
  for (const [slotId, booking] of bookings.slots) {
    const until = bookingEndDay(booking.agreed.end, bookings.zone);
    if (!booking.resourceId || !until) continue;
    const booked = slotBinding(view, slotId)?.resourceEntity;
    if (booked === undefined || !dueOnType(view, booked)) continue;
    const answer = await dueAgain.read(view as never, {
      company,
      subjects: [booking.resourceId],
      until,
      // With the use not known a day may still fall inside the booking.
      show: ['overdue', 'soon', 'later', 'unknown'],
    });
    // Nothing due says nothing; an answer that is not whole is said.
    if (answer.kind !== 'due' || answer.rows.length || answer.withheld)
      found.push({
        until,
        unit: bookings.titles.get(booking.bookingId) ?? null,
        answer,
      });
  }
  return found;
}

/** SERVICE-DUE-1: everything that is due again in one company. */
export async function renderDue(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'dueAgain' | 'queryGateway' | 'taxSettings'
  >,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  await loadShellMenu(view, gateways);
  const ask = readDueAsk(url);
  if (!ask || !gateways.dueAgain)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = await openAccountsCompanies(view, gateways.queryGateway);
  const company =
    ask.company ?? (companies.length === 1 ? companies[0]!.recordId : null);
  const answer =
    company === null
      ? null
      : await gateways.dueAgain.read(view as never, {
          company,
          show: DUE_SHOWS[ask.show].statuses,
          ...(ask.type && { type: ask.type }),
        });
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      duePageBody({ ...ask, company }, answer, companies, dueTypes(view), {
        surfaces: selection.surfaces,
        view,
        ...(company && { legalEntitySelection: [company] }),
      }),
      null,
      false,
      null,
      'Due',
    ),
    statusCode:
      !answer || answer.kind === 'due' || answer.kind === 'undeclared'
        ? 200
        : answer.kind === 'unavailable'
          ? 404
          : 503,
  });
}

/** FIRST-PAGE-1: what is late in one company, the oldest first. */
export async function renderLate(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'stepLate' | 'queryGateway' | 'taxSettings'
  >,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  await loadShellMenu(view, gateways);
  if (!gateways.stepLate || url.searchParams.getAll('company').length > 1)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = await openAccountsCompanies(view, gateways.queryGateway);
  const company =
    url.searchParams.get('company')?.trim() ||
    (companies.length === 1 ? companies[0]!.recordId : null);
  const answer = company
    ? await gateways.stepLate.read(view as never, { company })
    : null;
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      latePageBody(company, answer, companies, {
        surfaces: selection.surfaces,
        view,
        ...(company && { legalEntitySelection: [company] }),
      }),
      null,
      false,
      null,
      'Late',
    ),
    statusCode:
      !answer || answer.kind === 'late' || answer.kind === 'undeclared'
        ? 200
        : answer.kind === 'unavailable'
          ? 404
          : 503,
  });
}

/** How long the reads of one looked-at page may take together. */
const OUTSIDE_READ_MS = 10_000;
/** Lines of one record that are shown; of more it is said. */
const OUTSIDE_LINES = 100;

/** A record through its type's own read, which decides about it again; null
 * when it is not this person's to see. */
async function outsideRecord(
  view: RuntimeViewContract.RequestRuntimeView,
  queryId: string,
  recordId: string,
  company: string,
  queryGateway: SemanticQueryGateway,
  shown: readonly string[],
): Promise<SemanticRecordDto | null> {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (definition?.queryType !== 'get') return null;
  const scope = definition.legalEntityScope;
  try {
    const read = await queryGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          recordId,
          ...(scope && { [scope.operand.parameterId]: company }),
        },
      },
      { onlyTotals: totalsRead(definition, shown) },
    );
    return read.outcome === 'exact' ? (read.records[0] ?? null) : null;
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}

/** What a files field for one picture keeps, as its address with us: null when
 * there is none, `kept` when its files are not this person's to see. Two are
 * there only when the field kept several before; none is chosen for them. */
async function outsidePicture(
  view: RuntimeViewContract.RequestRuntimeView,
  { queryId }: BoundOutsideView,
  recordId: string,
  company: string,
  fieldId: string,
  documents: DocumentGateway | undefined,
): Promise<string | null | 'kept' | 'several'> {
  const surfaceId = readCompiledSurfaceManifest(view).surfaces.find(
    (one) =>
      one.surfaceRole === 'record' &&
      one.lifecycle === 'active' &&
      one.dataSourceQueryId === queryId,
  )?.surfaceId;
  if (!documents || !surfaceId) return 'kept';
  const scoped = registeredSemanticQueryFromPinnedView(
    view,
    queryId,
  )?.legalEntityScope;
  const target = { surfaceId, recordId, companyId: scoped ? company : null };
  let after: string | null = null;
  let address: string | null = null;
  try {
    for (;;) {
      const files = await documents.list(view, target, {
        files: true,
        after,
        limit: DOCUMENT_PAGE_SIZE,
      });
      for (const one of files) {
        if (one.fieldId !== fieldId || !one.contentType.startsWith('image/'))
          continue;
        if (address) return 'several';
        address = `/documents?${new URLSearchParams({
          mode: 'picture',
          surface: surfaceId,
          record: recordId,
          ...(scoped && { company }),
          link: one.linkId,
          version: one.versionId,
        }).toString()}`;
      }
      if (files.length < DOCUMENT_PAGE_SIZE) return address;
      after = files.at(-1)!.linkId;
    }
  } catch (error) {
    if (
      error instanceof DocumentRequestError &&
      (error.status === 403 || error.status === 404)
    )
      return 'kept';
    throw error;
  }
}

/** The lines of one record by the ordinary list of them, with this person's
 * own rights and in the order of their numbers, but for a number that is hidden
 * from them (`unordered`): to order by it would tell it. Null when that list is
 * not theirs to open. Whatever goes wrong is thrown, never answered as no lines. */
async function outsideLines(
  view: RuntimeViewContract.RequestRuntimeView,
  {
    queryId,
    relationId,
    numberFieldId,
  }: NonNullable<BoundOutsideView['lines']>,
  recordId: string,
  company: string,
  queryGateway: SemanticQueryGateway,
): Promise<{
  readonly records: readonly SemanticRecordDto[];
  readonly more: boolean;
  readonly unordered: boolean;
} | null> {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (definition?.queryType !== 'list')
    throw new Error('The list of the lines is not in this release');
  const scope = definition.legalEntityScope;
  // Asked first without recording a denial.
  if (
    (await queryGateway.previewEligibility(
      view,
      queryId,
      scope ? company : null,
    )) !== 'eligible'
  )
    return null;
  const unordered =
    numberFieldId !== undefined &&
    (
      await queryGateway.previewWithheldFields(
        view,
        queryId,
        scope ? [company] : [],
      )
    ).has(numberFieldId);
  const parentScope = { relationId, recordId };
  try {
    const { records, listCoverage } = requireSharedListResult(
      await queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          ...(scope && { [scope.operand.parameterId]: company }),
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: OUTSIDE_LINES,
            search: '',
            sort:
              numberFieldId && !unordered
                ? [{ fieldId: numberFieldId, direction: 'ascending' }]
                : [],
            relationLabels: [],
            parentScope,
          },
        },
      }),
    );
    // A list that did not narrow to the record would show the lines of others.
    if (
      listCoverage.parentScope?.relationId !== relationId ||
      listCoverage.parentScope.recordId !== recordId
    )
      throw new Error('The lines were not narrowed to their record');
    return { records, more: listCoverage.hasMore, unordered };
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}

/**
 * OUTSIDE-1: a page for people outside, one view alone, or one record of a
 * view, as staff see it before anybody does. Each part is asked with this
 * person's own rights, so it never shows them more than the application does;
 * the note says so. Nothing is opened, stored or sent by looking.
 */
export async function renderOutsidePreview(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'documents' | 'outsideRecords' | 'queryGateway'
  >,
): Promise<SurfaceRuntimeResponse> {
  const { payload } = view.projections.surface;
  const asked = url.searchParams.get(OUTSIDE_PARAMETER);
  const views = boundOutsideViews(payload);
  const pages = outsidePagesOf(payload);
  const alone = views.find(({ viewId }) => viewId === asked);
  const page =
    pages.find(({ pageId }) => pageId === asked) ??
    (alone && {
      title: alone.title,
      audience: alone.audience.kind,
      parts: [{ kind: 'records', viewId: alone.viewId, as: 'cards' } as const],
    });
  const { outsideRecords, queryGateway } = gateways;
  const companies = await openAccountsCompanies(view, queryGateway);
  const wanted = url.searchParams.get('company');
  const company = wanted
    ? companies.find(({ recordId }) => recordId === wanted)
    : (companies.find(({ main }) => main) ?? companies[0]);
  if (!page || !outsideRecords || !company)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const customer = url.searchParams.get(CUSTOMER_PARAMETER);
  // One record of the view alone. A page has no records of its own.
  const only = url.searchParams.get('record');
  const none = () =>
    renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  if (only !== null && !alone) return none();
  const href = (
    target: string,
    with_: {
      readonly company?: string;
      readonly customer?: string | null;
      readonly record?: string;
    } = {},
  ) => {
    const chosen = with_.customer === undefined ? customer : with_.customer;
    return `/?${new URLSearchParams({
      [OUTSIDE_PARAMETER]: target,
      company: with_.company ?? company.recordId,
      ...(chosen && { [CUSTOMER_PARAMETER]: chosen }),
      ...(with_.record && { record: with_.record }),
    }).toString()}`;
  };
  /** What a customer is called, when this person may open them. */
  const nameOf = async (
    { customer: kind }: BoundOutsideView,
    id: string,
  ): Promise<string | null> => {
    const field = kind && displayFieldOf(view, kind.typeId);
    if (!kind?.queryId || !field) return null;
    const record = await outsideRecord(
      view,
      kind.queryId,
      id,
      company.recordId,
      queryGateway,
      [],
    );
    const name = record?.displayValues?.[field] ?? record?.values[field];
    return typeof name === 'string' && name.trim() ? name : null;
  };
  const customers = new Map<string, string>();
  let moreCustomers = false;
  // Something is kept from this person, and the note says so.
  let kept = false;
  const end = performance.now() + OUTSIDE_READ_MS;
  const late = () => performance.now() > end;
  /** The records that the links of these records name; asked for once. */
  const linkedOf = async (
    links: BoundOutsideLinks | undefined,
    records: readonly SemanticRecordDto[],
  ): Promise<OutsideLinked> =>
    links && records.length > 0
      ? outsideRecords.linked(view as never, {
          company: company.recordId,
          links,
          recordIds: records.map(({ recordId }) => recordId),
          customer,
          withinMs: end - performance.now(),
        })
      : new Map();
  /** A part as people read it, of the record itself or of one it names; of a
   * line, with the record it is a line of. */
  const valueOf = (
    one: BoundOutsideView,
    record: SemanticRecordDto,
    part: OutsideRecordPart,
    linked: OutsideLinked,
    header?: SemanticRecordDto,
  ): OutsideValue => {
    const { fieldId } = part;
    const label = one.labels[placeOf(part)] ?? fieldId;
    const from =
      part.kind === 'linked'
        ? linked.get(part.relationId)?.get(record.recordId)
        : record;
    // An empty link names nothing.
    if (from === null) return { label, text: null };
    const value =
      from === undefined || from === 'kept' ? undefined : from.values[fieldId];
    // Absent is not empty: it is kept from this person.
    if (value === undefined || from === undefined || from === 'kept') {
      kept = true;
      return { label, text: 'Not shown to you' };
    }
    return {
      label,
      text:
        value === null || value === ''
          ? null
          : displayFieldValue(view, from, fieldId, value, header),
    };
  };
  /** What a view shows; `unread` when it failed or took too long. Of `only`
   * one record that one, and none when the view does not show it. */
  const recordsOf = async (
    one: BoundOutsideView,
    only: string | null = null,
  ): Promise<{
    rows: OutsideValue[][] | 'unread' | 'whose';
    more: boolean;
    first?: SemanticRecordDto;
    linesKept?: true;
  }> => {
    const unread = { rows: 'unread' as const, more: false };
    if (late()) return unread;
    const answer = await outsideRecords.read(view as never, {
      company: company.recordId,
      viewId: one.viewId,
      customer,
      record: only,
    });
    if (answer.kind === 'customers') {
      moreCustomers ||= answer.more;
      for (const id of answer.customerIds) {
        if (customers.has(id)) continue;
        if (late()) return unread;
        const name = await nameOf(one, id);
        if (name) customers.set(id, name);
        else kept = true;
      }
      return { rows: 'whose', more: false };
    }
    if (answer.kind !== 'records') {
      kept ||= answer.kind === 'unavailable';
      // One that is not theirs to see is told as one that is not there.
      return only !== null && answer.kind === 'unavailable'
        ? { rows: [], more: false }
        : unread;
    }
    const fields = outsideRecordParts(one);
    const read: {
      readonly record: SemanticRecordDto;
      readonly pictures: ReadonlyMap<
        string,
        Awaited<ReturnType<typeof outsidePicture>>
      >;
    }[] = [];
    for (const recordId of answer.recordIds) {
      if (late()) return unread;
      const record = await outsideRecord(
        view,
        one.queryId,
        recordId,
        company.recordId,
        queryGateway,
        fields.flatMap(({ kind, fieldId }) =>
          kind === 'field' ? [fieldId] : [],
        ),
      );
      if (!record) {
        kept = true;
        continue;
      }
      const pictures = new Map<
        string,
        Awaited<ReturnType<typeof outsidePicture>>
      >();
      for (const { kind, fieldId } of fields) {
        if (kind !== 'picture') continue;
        if (late()) return unread;
        pictures.set(
          fieldId,
          await outsidePicture(
            view,
            one,
            recordId,
            company.recordId,
            fieldId,
            gateways.documents,
          ),
        );
      }
      read.push({ record, pictures });
    }
    if (late()) return unread;
    const linked = await linkedOf(
      one.links,
      read.map(({ record }) => record),
    );
    if (late()) return unread;
    // As the drawing calls it: the first that is no picture (`outsideName`).
    const name = fields.find(({ kind }) => kind !== 'picture');
    const rows = read.map(({ record, pictures }) =>
      fields.map((part): OutsideValue => {
        const { kind, fieldId } = part;
        if (kind === 'picture') {
          const label = one.labels[fieldId] ?? fieldId;
          const picture = pictures.get(fieldId)!;
          kept ||= picture === 'kept';
          if (picture === 'kept')
            return { label, text: 'Not shown to you', picture: null };
          if (picture === 'several')
            return {
              label,
              text: 'More than one is kept. Take one off.',
              picture: null,
            };
          return { label, text: null, picture };
        }
        return {
          ...valueOf(one, record, part, linked),
          // Its lines are read there, and never for a list.
          ...(one.lines &&
            only === null &&
            part === name && {
              href: href(one.viewId, { record: record.recordId }),
            }),
        };
      }),
    );
    return {
      rows,
      more: answer.more,
      ...(read[0] && { first: read[0].record }),
      ...(answer.linesKept && { linesKept: true }),
    };
  };
  const read = new Map<string, Awaited<ReturnType<typeof recordsOf>>>();
  const shown: OutsideShown[] = [];
  let { title } = page;
  if (alone && only !== null) {
    const { rows, first, linesKept } = await recordsOf(alone, only).catch(
      () => ({
        rows: 'unread' as const,
        first: undefined,
        linesKept: undefined,
      }),
    );
    if (typeof rows === 'string')
      shown.push({
        kind: 'records',
        as: 'cards',
        title,
        records: 'unread',
        more: false,
      });
    else {
      const [values] = rows;
      if (!values || !first) return none();
      title = outsideName(values)?.text ?? NAMELESS;
      shown.push({ kind: 'record', values });
      const { lines } = alone;
      if (lines) {
        const linesOf = async () => {
          if (linesKept) return null;
          const read = await outsideLines(
            view,
            lines,
            only,
            company.recordId,
            queryGateway,
          );
          if (read && late()) return undefined;
          if (!read) return null;
          const linked = await linkedOf(lines.links, read.records);
          return late() ? undefined : { ...read, linked };
        };
        const read = late()
          ? undefined
          : await linesOf().catch(() => undefined);
        kept ||= read === null || read?.unordered === true;
        shown.push({
          kind: 'lines',
          title: lines.label,
          lines:
            read?.records.map((line) =>
              lines.parts.map((part) =>
                valueOf(alone, line, part, read.linked, first),
              ),
            ) ?? 'unread',
          more: read?.more ?? false,
        });
      }
    }
  }
  // One at a time: each read takes a connection.
  for (const part of only === null ? page.parts : []) {
    if (part.kind === 'words') {
      shown.push(part);
      continue;
    }
    if (part.kind === 'page') {
      const to = pages.find(({ pageId }) => pageId === part.pageId);
      if (to)
        shown.push({ kind: 'page', title: to.title, href: href(to.pageId) });
      continue;
    }
    const one = views.find(({ viewId }) => viewId === part.viewId);
    if (!one) continue;
    let answer = read.get(one.viewId);
    if (!answer) {
      answer = await recordsOf(one).catch(() => ({
        rows: 'unread' as const,
        more: false,
      }));
      read.set(one.viewId, answer);
    }
    shown.push({
      kind: 'records',
      as: part.as,
      title: one.title,
      records: answer.rows,
      more: answer.more,
    });
  }
  const target = asked!;
  // Whose page it is, for whoever may know it.
  const theirs = customer
    ? page.parts
        .flatMap((part) =>
          part.kind === 'records'
            ? views.filter((one) => one.viewId === part.viewId)
            : [],
        )
        .find((one) => one.customer)
    : undefined;
  const chosen = theirs && (await nameOf(theirs, customer!).catch(() => null));
  // What a view shows of a former cost is not seen in the value itself.
  const onPage = views.filter(({ viewId }) =>
    page.parts.some(
      (part) => part.kind === 'records' && part.viewId === viewId,
    ),
  );
  const once = onPage.length
    ? await outsideRecords
        .formerCosts(view as never)
        .then((former) =>
          formerCostsShown(onPage, former).map(
            ({ viewId, place, by }) =>
              `“${onPage.find((one) => one.viewId === viewId)?.labels[place] ?? place}” (by ${by})`,
          ),
        )
        .catch(() => null)
    : [];
  const costNote =
    once === null
      ? ' Whether a field here once held what an item costs could not be checked now.'
      : once.length
        ? ` Take off “Show outside”, for records may still hold what an item costs, or a value made of it: ${[...new Set(once)].join(', ')}.`
        : '';
  return Object.freeze({
    html: outsideDocument({ title }, company.label, shown, {
      note: `Preview. Nobody outside can open this page. You see it with your own rights${kept ? ', so not everything is shown' : ''}.${page.audience === 'customer' && !customer ? ' It is for a signed-in customer: choose whose page to look at.' : ''}${costNote}`,
      choices: [
        ...(companies.length > 1
          ? [
              {
                label: 'Company',
                options: companies.map(({ recordId, label }) => ({
                  label,
                  href: href(target, { company: recordId, customer: null }),
                  current: recordId === company.recordId,
                })),
              },
            ]
          : []),
        ...(customers.size
          ? [
              {
                label: moreCustomers ? 'As one of the first 50' : 'As',
                options: [...customers]
                  .sort(([, a], [, b]) => (a < b ? -1 : 1))
                  .map(([id, label]) => ({
                    label,
                    href: href(target, { customer: id }),
                    current: false,
                  })),
              },
            ]
          : customer
            ? [
                {
                  label: 'As',
                  options: [
                    ...(chosen
                      ? [
                          {
                            label: chosen,
                            href: href(target, only ? { record: only } : {}),
                            current: true,
                          },
                        ]
                      : []),
                    {
                      label: 'Another customer',
                      href: href(target, { customer: null }),
                      current: false,
                    },
                  ],
                },
              ]
            : []),
      ],
      back: '/?customize',
    }),
    statusCode: 200,
  });
}

interface FirstPageGateways {
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly stepLate?: LatePageGateway;
}

/** One part as this person meets it, null when it is not theirs to see, or
 * word that it belongs to a company and none is open to them. */
async function shownPart(
  view: RuntimeViewContract.RequestRuntimeView,
  part: FirstPagePart,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  gateways: FirstPageGateways,
  now: Date,
): Promise<FirstPageShown | 'noCompany' | null> {
  const key = firstPagePartKey(part);
  if (part.kind === 'late') {
    if (!gateways.stepLate) return null;
    if (!company) return 'noCompany';
    const answer = await gateways.stepLate.read(view as never, { company });
    return answer.kind === 'unavailable' || answer.kind === 'undeclared'
      ? null
      : { kind: 'late', key, href: lateHref(company), answer };
  }
  const surface = surfaces.find((one) => one.surfaceId === part.surface);
  if (!surface) return null;
  const { queryGateway } = gateways;
  const links = {
    view,
    ...(company && { legalEntitySelection: [company] }),
  };
  if (part.kind === 'report') {
    if (!surface.report) return null;
    if (!company) return 'noCompany';
    if (
      !(await queryGateway.previewReport(
        view,
        reportQueryId(surface.report.reportId),
        company,
      ))
    )
      return null;
    return {
      kind: 'report',
      key,
      label: surface.label,
      href: `/?${new URLSearchParams({ surface: surface.surfaceId, collectionCompany: company }).toString()}`,
    };
  }
  const binding = readCompiledSurfaceDataBinding(view, surface);
  if (part.kind === 'create') {
    const operation = binding.operations.find((one) => one.intent === 'create');
    if (
      !operation ||
      !surfaceSupportsRuntimeIntent(view, surface, surfaces, 'create') ||
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) !== 'eligible'
    )
      return null;
    return {
      kind: 'create',
      key,
      label: `New ${entityLabel(surface).toLowerCase()}`,
      href: surfaceHref(surface, undefined, false, links),
    };
  }
  if (binding.query.legalEntityScope && !company) return 'noCompany';
  // As the list page does: without the fields kept from this person, and
  // without a view that one of them narrows. What rests on such a value would
  // say something of it, if only that it is there.
  const withheld = await queryGateway.previewWithheldFields(
    view,
    binding.query.queryId,
    company ? [company] : [],
  );
  const own = withheld.size
    ? shownInsteadOf(surface, surfaceWithoutFields(surface, withheld))
    : surface;
  const { list } = own;
  const shown = list?.views.find((one) => one.viewId === part.view);
  if (
    !list ||
    (part.view !== undefined && !shown) ||
    (part.kind === 'card' &&
      part.sumField !== undefined &&
      withheld.has(part.sumField))
  )
    return null;
  const seen = surfaces.map((one) => (one === surface ? own : one));
  // Without a view all records are meant; a list opens its first view.
  const inView = part.view ?? (list.views.length ? 'all' : undefined);
  const name = shown ? `${surface.label}, ${shown.label}` : surface.label;
  if (part.kind === 'card') {
    const sum =
      part.sumField === undefined
        ? null
        : (list.columns.find((column) => column.field === part.sumField)
            ?.label ?? 'Sum');
    const [card] = await launcherMetrics(
      view,
      [
        {
          metricId: key,
          label: sum === null ? name : `${sum}: ${name}`,
          surface: part.surface,
          ...(inView && { view: inView }),
          ...(part.sumField && { sumField: part.sumField }),
        },
      ] as never,
      seen,
      company,
      queryGateway,
      now,
    );
    return card
      ? {
          kind: 'card',
          key,
          label: card.label,
          href: card.href,
          value: card.value,
        }
      : null;
  }
  const page = findRelatedSurface(view, surface, surfaces, 'record');
  const [tile] = await launcherTiles(
    view,
    {
      kind: 'surfaceLauncher',
      schemaVersion: 'v6',
      tiles: [
        {
          tileId: key,
          label: name,
          description: '',
          orderKey: 0,
          surface: part.surface,
          ...(inView && { view: inView }),
          ...(page && { preview: { recordSurface: page.surfaceId } }),
        },
      ],
    } as never,
    seen,
    company,
    queryGateway,
    now,
    null,
    true,
    true,
  );
  if (!tile) return null;
  if (page && !tile.preview) throw new Error('First page list unavailable');
  return { kind: 'list', key, tile };
}

/** The parts of a page, in the company's order, without those that are not
 * this person's to see. One at a time: each read takes a connection. */
async function firstPageParts(
  view: RuntimeViewContract.RequestRuntimeView,
  page: FirstPage,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  gateways: FirstPageGateways,
  now: Date,
): Promise<{
  readonly parts: readonly FirstPageShown[];
  /** A part could not be read; which one is not said. */
  readonly failed: boolean;
  /** A part belongs to a company, and none is open to this person. */
  readonly noCompany: boolean;
}> {
  const parts: FirstPageShown[] = [];
  let failed = false;
  let noCompany = false;
  for (const part of page.parts)
    try {
      const shown = await shownPart(
        view,
        part,
        surfaces,
        company,
        gateways,
        now,
      );
      if (shown === 'noCompany') noCompany = true;
      else if (shown) parts.push(shown);
    } catch {
      // It never takes the page with it, and is never left out without a word.
      failed = true;
    }
  return { parts, failed, noCompany };
}

/**
 * FIRST-PAGE-1: the page the company made for a role of this person, at `/`
 * and at its own address; null where Today is what opens: no role with a page,
 * or no part of it that is theirs to see.
 */
async function renderFirstPage(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: SurfaceRuntimeGateways,
  finishReads: (() => Promise<void>) | undefined,
): Promise<SurfaceRuntimeResponse | null> {
  const asked = url.searchParams.get(FIRST_PAGE_PARAMETER);
  if (
    !gateways.heldRoles ||
    (url.search !== '' && asked === null) ||
    !declaresFirstPages(view.projections.surface.payload)
  )
    return null;
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return null;
  const companies = await openAccountsCompanies(view, gateways.queryGateway);
  const known = (id: string | null | undefined) =>
    companies.find(({ recordId }) => recordId === id)?.recordId;
  const wanted = url.searchParams.get('company');
  if (wanted && !known(wanted))
    return renderApplicationDiagnostic(422, {
      code: 'WORKSPACE_COMPANY_UNAVAILABLE',
    });
  if (wanted) rememberCompany(view, wanted);
  const company =
    known(wanted) ??
    known(rememberedCompany(view)) ??
    (companies.find(({ main }) => main) ?? companies[0])?.recordId ??
    null;
  const pages = firstPagesFor(
    view,
    await gateways.heldRoles.read(view as never, company),
  );
  const person = workspacePrincipalKey(view);
  if (asked && pages.some((one) => one.roleKey === asked))
    rememberFirstPage(person, asked);
  const first =
    pages.find((one) => one.roleKey === asked) ??
    pages.find((one) => one.roleKey === rememberedFirstPage(person));
  // The page asked for, or chosen last; the next one when nothing on it is
  // this person's to see. One that has only word of what is missing is shown
  // when no other has a part.
  type Read = Awaited<ReturnType<typeof firstPageParts>>;
  let found: (Read & { readonly page: (typeof pages)[number] }) | undefined;
  let bare: typeof found;
  for (const page of new Set([...(first ? [first] : []), ...pages])) {
    const read = await firstPageParts(
      view,
      page,
      selection.surfaces,
      company,
      gateways,
      gateways.clock?.() ?? new Date(),
    );
    if (read.parts.length > 0) {
      found = { page, ...read };
      break;
    }
    if (read.failed || read.noCompany) bare ??= { page, ...read };
  }
  found ??= bare;
  if (!found) return null;
  const { page, parts } = found;
  await loadShellMenu(view, gateways);
  await finishReads?.();
  const href = (roleKey: string) =>
    '/?' +
    new URLSearchParams({
      [FIRST_PAGE_PARAMETER]: roleKey,
      ...(company && { company }),
    }).toString();
  const landing = landingSurface(selection.navigation, selection.surfaces);
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      firstPageBody(
        page.label,
        pages.map(({ roleKey, label }) => ({
          label,
          href: href(roleKey),
          current: roleKey === page.roleKey,
        })),
        parts,
        found,
        view,
      ),
      landing && company
        ? Object.freeze({
            options: companies,
            parameterId: 'company',
            preservedParameters: Object.freeze([
              Object.freeze([FIRST_PAGE_PARAMETER, page.roleKey] as const),
            ]),
            selectedRecordId: company,
            targetSurfaceId: landing.surfaceId,
          })
        : null,
      false,
      null,
      page.label,
    ),
    statusCode: 200,
  });
}

/** The record page of one record, for the merge page's links. */
function mergeRecordLink(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
) {
  return (entityId: string, recordId: string, archived = false) => {
    const target = surfaces.find(
      (s) =>
        s.surfaceRole === 'record' &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(view, s) === entityId,
    );
    return target
      ? surfaceHref(target, recordId, archived, {
          view,
          ...(company ? { legalEntitySelection: [company] } : {}),
        })
      : null;
  };
}

const MERGE_CHOICES = 20;

/** Live records of the duplicate's type that match, as the List names them. */
async function mergeChoices(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: SemanticQueryGateway,
  entityId: string,
  duplicateId: string,
  company: string | null,
  search: string,
) {
  const list = namedListFor(view, entityId);
  if (!list) return [];
  const { nameField, query } = list;
  const scope = query.legalEntityScope;
  const { records } = requireSharedListResult(
    await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        includeArchived: false,
        ...(scope && company
          ? {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }
          : {}),
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          pageSize: Math.min(MERGE_CHOICES, query.maximumResultCount),
          search,
          matchMode: 'substring',
          sort: [{ fieldId: nameField, direction: 'ascending' }],
          relationLabels: [],
        },
      },
    }),
  );
  return records
    .filter((record) => !record.archived && record.recordId !== duplicateId)
    .map((record) => {
      const shown = (field: string) => {
        const value = record.displayValues?.[field] ?? record.values[field];
        return typeof value === 'string' &&
          value.trim() &&
          !record.withheldFieldIds?.includes(field)
          ? value.trim()
          : null;
      };
      return {
        recordId: record.recordId,
        name: shown(nameField) ?? 'Name not shown',
        detail: query.selections
          .map(({ fieldId }) => fieldId)
          .filter(
            (field) =>
              field !== nameField && /_(?:number|code|sku|name)$/u.test(field),
          )
          .flatMap((field) => shown(field) ?? [])
          .join(' · ')
          .slice(0, 120),
      };
    });
}

/** LINK-SET-LATER S3: the links of this record that this person may change. */
async function linkChangePanel(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
): Promise<string> {
  const type = linkChangeTypeOf(
    view.projections.surface.payload,
    record.entityId,
  );
  if (!type || !gateways.linkChanges) return '';
  const at = detail.query.legalEntityScope ? company : null;
  const offered = await gateways.linkChanges.offered(
    view as never,
    record as never,
    at,
  );
  if (!offered.length) return '';
  // What each names now, as this person's own read of the record says it.
  const scope = detail.query.legalEntityScope?.operand.parameterId;
  const names = new Map<
    string,
    NonNullable<SemanticRecordDto['relationLabels']>[string]
  >();
  for (let from = 0; from < offered.length; from += MAXIMUM_RELATION_TARGETS) {
    const read = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: detail.query.queryId,
      arguments: {
        recordId: record.recordId,
        ...(scope && { [scope]: company }),
        relationTargets: offered.slice(from, from + MAXIMUM_RELATION_TARGETS),
      },
    });
    const now = read.records.find((one) => one.recordId === record.recordId);
    for (const [id, one] of Object.entries(now?.relationLabels ?? {}))
      names.set(id, one);
  }
  return linkChangesPanel(
    offered.map((relationId) => {
      const named = names.get(relationId);
      return {
        label: type.fields.find(({ id }) => id === relationId)?.label ?? 'Link',
        now: named?.recordId ? (named.label ?? NAME_NOT_SHOWN) : null,
        href: linkChangeHref({
          entityId: record.entityId,
          recordId: record.recordId,
          relationId,
          company: at,
        }),
      };
    }),
  );
}

/** LINK-SET-LATER S3: `?changeLink=<record>&type=&link=`, and its yes. */
export async function renderLinkChange(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'linkChanges' | 'queryGateway' | 'taxSettings'
  >,
  submission: Readonly<Record<string, string>> | null,
): Promise<SurfaceRuntimeResponse> {
  await loadShellMenu(view, gateways);
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const ask = readLinkChangeAsk(url);
  const changes = gateways.linkChanges;
  const type =
    ask && linkChangeTypeOf(view.projections.surface.payload, ask.entityId);
  if (!ask || !changes || !type || (submission && ask.to === undefined))
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const answer = submission
    ? await changes.confirm(view as never, {
        ...ask,
        token: submission.linkChangeToken ?? '',
        digest: submission.linkChangeDigest ?? '',
        revision: Number(submission.linkChangeRevision),
        follows: (submission.linkChangeFollows ?? '').split(','),
        takes: (submission.linkChangeTakes ?? '').split(',').filter(Boolean),
        requestKey: submission.linkChangeKey ?? '',
      })
    : await changes.preview(view as never, ask);
  const found =
    answer.kind === 'choose'
      ? await mergeChoices(
          view,
          gateways.queryGateway,
          answer.about.targetEntityId,
          answer.about.from?.recordId ?? '',
          ask.company,
          ask.search,
        ).catch((error: unknown) => {
          if (error instanceof SemanticQueryPolicyDeniedError) return [];
          throw error;
        })
      : [];
  const link = mergeRecordLink(view, selection.surfaces, ask.company);
  const linkLabel = (relationId: string) =>
    type.fields.find(({ id }) => id === relationId)?.label ?? 'Link';
  const { title, html } = linkChangeBody({
    ask,
    answer,
    label: linkLabel(ask.relationId),
    linkLabel,
    typeName: (entityId) =>
      entityId === ask.entityId
        ? type.label
        : recordTypeWords(selection.surfaces, view, entityId),
    link: (entityId, recordId) => link(entityId, recordId),
    found: found.filter((one) => one.recordId !== ask.recordId),
    moreFound: found.length >= MERGE_CHOICES,
    words:
      answer.kind === 'preview' && answer.changes
        ? changeWords(view, answer.changes, displayFieldValue)
        : null,
    requestKey: randomUUID(),
  });
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<section class="panel record-merge">${html}</section>`,
      null,
      false,
      null,
      title,
    ),
    statusCode:
      answer.kind !== 'refused'
        ? 200
        : answer.reason === 'notFound' || answer.reason === 'unavailable'
          ? 404
          : answer.reason === 'notAllowed'
            ? 403
            : 409,
  });
}

/** What a record type is called, from its own record page. */
const recordTypeWords = (
  surfaces: readonly CompiledSurfaceDefinition[],
  view: RuntimeViewContract.RequestRuntimeView,
  entityId: string,
): string => {
  const page = surfaces.find(
    (s) =>
      s.surfaceRole === 'record' && surfaceSourceEntityId(view, s) === entityId,
  );
  return page ? entityLabel(page) : 'Record';
};

/** MERGE-RECORDS-1: `?merge=<record>&type=<type>`, and its confirmation. */
export async function renderRecordMerge(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'recordMerges' | 'queryGateway' | 'taxSettings'
  >,
  submission: Readonly<Record<string, string>> | null,
): Promise<SurfaceRuntimeResponse> {
  await loadShellMenu(view, gateways);
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const ask = readRecordMergeAsk(url);
  const merges = gateways.recordMerges;
  if (!ask || !merges || (submission && !ask.keepId))
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const pair = ask.keepId
    ? {
        entityId: ask.entityId,
        duplicateId: ask.duplicateId,
        keepId: ask.keepId,
      }
    : null;
  const answer = !pair
    ? null
    : submission
      ? await merges.confirm(view as never, {
          ...pair,
          token: submission.mergeToken ?? '',
          digest: submission.mergeDigest ?? '',
          stockToken: submission.mergeStockToken ?? null,
          requestKey: submission.mergeKey ?? '',
        })
      : await merges.preview(view as never, pair);
  const standing = pair
    ? null
    : await merges.standing(view as never, ask.entityId, ask.duplicateId);
  const company =
    answer && answer.kind !== 'refused'
      ? answer.company
      : (standing?.company ?? null);
  const found = standing?.mayMerge
    ? await mergeChoices(
        view,
        gateways.queryGateway,
        ask.entityId,
        ask.duplicateId,
        company,
        ask.search,
      )
    : [];
  const link = mergeRecordLink(view, selection.surfaces, company);
  const gone =
    answer?.kind === 'merged' ? answer.duplicate.recordId : undefined;
  const { title, html } = recordMergeBody(
    ask,
    standing,
    answer,
    found,
    (entityId, recordId) => link(entityId, recordId, recordId === gone),
    randomUUID(),
  );
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<section class="panel record-merge">${html}</section>`,
      null,
      false,
      null,
      title,
    ),
    statusCode:
      answer?.kind === 'refused'
        ? answer.reason === 'notFound' || answer.reason === 'unavailable'
          ? 404
          : answer.reason === 'notAllowed'
            ? 403
            : 409
        : !pair && !standing
          ? 404
          : 200,
  });
}

/** How long one press goes on adding pasted rows, before it says "Go on". */
const BUDGET_PRESS_MS = 15_000;

/**
 * BUDGET-CHARTS-1: `?budgetRows=paste&company=<company>`: paste, read, yes.
 * Every step reads the text again and compares it with what is stored; the
 * rows are saved one by one through the type's ordinary create, with the
 * person's own rights, and one press never stores a row twice.
 */
export async function renderBudgetPaste(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'queryGateway' | 'operationGateway' | 'operationMediation'
  >,
  submission: Readonly<Record<string, string>> | null,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const ask = readBudgetPasteAsk(url);
  const budget = boundCompanyBudget(view.projections.surface.payload);
  if (!ask || !budget)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const { company } = ask;
  const text = submission?.budgetText ?? '';
  const style =
    submission?.budgetStyle === 'dot' || submission?.budgetStyle === 'comma'
      ? submission.budgetStyle
      : null;
  const key = submission?.budgetKey ?? randomUUID();
  const pasted = submission ? readBudgetPaste(text, budget, style) : null;
  const months = (pasted?.rows ?? []).map(({ month }) => month).sort();
  const mayAdd =
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [budget.createOperationId],
      company,
    )) === 'eligible';
  const readStored = () =>
    readBudgetRows(
      { gateway: gateways.queryGateway, view },
      budget,
      company,
      // Without rows to compare, one that cannot be there: rights only.
      (months[0] ?? '9999-12') + '-01',
    );
  const stored = mayAdd ? await readStored() : null;
  const list = selection.surfaces.find(
    (s) =>
      s.surfaceRole === 'list' &&
      s.lifecycle === 'active' &&
      surfaceSourceEntityId(view, s) === budget.entityId,
  );
  const answer = async (): Promise<BudgetPasteState> => {
    if (stored === null) return { kind: 'notAllowed' };
    if (!submission || !pasted) return { kind: 'start' };
    const already =
      stored === 'many'
        ? {
            done: new Set<string>(),
            problems: [
              'The budget has more rows than can be compared at once. Archive the rows of months you no longer compare.',
            ],
          }
        : budgetedAlready(pasted.rows, stored.rows, key);
    const problems = [...pasted.problems, ...already.problems];
    const changed = submission.budgetRelease !== view.release.releaseId;
    if (
      submission.budgetStep !== 'add' ||
      problems.length ||
      pasted.askStyle ||
      changed
    )
      return {
        kind: 'read',
        text,
        pasted,
        problems,
        ...(changed && submission.budgetStep === 'add' && { changed: true }),
      };
    const until = performance.now() + BUDGET_PRESS_MS;
    let stopped: string | undefined;
    let saved = already.done.size;
    for (const row of pasted.rows) {
      const recordId = pastedRowId(key, row);
      if (already.done.has(recordId)) continue;
      if (performance.now() > until) break;
      try {
        const result = await gateways.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: budget.createOperationId,
            idempotencyKey: recordId,
            confirmationGrant: null,
            input: {
              recordId,
              legalEntityId: company,
              values: {
                [budget.accountFieldId]: row.account,
                [budget.monthFieldId]: `${row.month}-01`,
                [budget.amountFieldId]: row.amount,
              },
              relations: {},
            },
          },
          gateways.operationMediation.issueInvocation(view, 'UI', company),
        );
        if (result.outcome !== 'succeeded') throw new Error(result.outcome);
        saved += 1;
      } catch {
        stopped = `It stopped at line ${String(row.line)} (account ${row.account}, ${row.month}): the record was not accepted.`;
        break;
      }
    }
    // What the page says is in the budget is what stands there now.
    return {
      kind: 'added',
      text,
      pasted,
      added: addedNow(pasted.rows, await readStored(), key, saved),
      ...(stopped && { stopped }),
    };
  };
  const state = await answer();
  const { title, html } = budgetPasteBody(
    ask,
    budget,
    (await openAccountsCompanies(view, gateways.queryGateway)).find(
      ({ recordId }) => recordId === company,
    )?.label ?? 'the chosen company',
    state,
    { key, releaseId: view.release.releaseId, style: style ?? '' },
    list
      ? surfaceHref(list, undefined, false, {
          view,
          legalEntitySelection: [company],
        })
      : null,
  );
  return Object.freeze({
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<section class="panel budget-paste">${html}</section>`,
      null,
      true,
      null,
      title,
    ),
    statusCode:
      state.kind === 'notAllowed'
        ? 403
        : state.kind === 'read' && (state.problems.length || pasted?.askStyle)
          ? 422
          : 200,
  });
}

/** MERGE-RECORDS-1: does this page show one record of a type whose goods are
 * put back? Asked of the page's own view, so no other page reads anything. */
export function returnShown(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
): { entityId: string; recordId: string; company: string | null } | null {
  const recordId = url.searchParams.get('record');
  if (!recordId) return null;
  const returns = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((op) => {
    const posting = DocumentPostingBinding.safeParse(
      'documentPosting' in op ? op.documentPosting : undefined,
    );
    return posting.success &&
      'effect' in posting.data &&
      !('custody' in posting.data) &&
      posting.data.effect === 'return'
      ? [posting.data.header.entity]
      : [];
  });
  if (!returns.length) return null;
  const selection = selectSurface(view, url.href);
  if ('statusCode' in selection || selection.selected.surfaceRole !== 'record')
    return null;
  const entityId = surfaceSourceEntityId(view, selection.selected);
  if (!entityId || !returns.includes(entityId)) return null;
  const query = registeredSemanticQueryFromPinnedView(
    view,
    selection.selected.dataSourceQueryId,
  );
  return {
    entityId,
    recordId,
    company: query?.legalEntityScope
      ? url.searchParams.get(query.legalEntityScope.operand.parameterId)
      : null,
  };
}

/** The page of goods to be put back says as what they come in. */
export async function withLandingNotice(
  view: RuntimeViewContract.RequestRuntimeView,
  page: SurfaceRuntimeResponse,
  shown: NonNullable<ReturnType<typeof returnShown>>,
  merges: RecordMergePageGateway,
): Promise<SurfaceRuntimeResponse> {
  const at = page.html.search(/<main\b[^>]*>/u);
  if (page.statusCode !== 200 || at < 0) return page;
  const parts = (await merges.landing(view as never, [shown])).get(
    shown.recordId,
  );
  if (!parts?.length) return page;
  const start = page.html.indexOf('>', at) + 1;
  return {
    ...page,
    html: `${page.html.slice(0, start)}<p class="panel" role="status" data-lands-as>${escapeHtml(landingWords(parts))}</p>${page.html.slice(start)}`,
  };
}

/** An archived record's page says where its duplicate went. */
export async function withMergedNotice(
  view: RuntimeViewContract.RequestRuntimeView,
  page: SurfaceRuntimeResponse,
  url: URL,
  merges: RecordMergePageGateway,
): Promise<SurfaceRuntimeResponse> {
  const recordId = url.searchParams.get('record');
  const at = page.html.search(/<main\b[^>]*>/u);
  if (page.statusCode !== 200 || !recordId || at < 0) return page;
  const selection = selectSurface(view, url.href);
  if ('statusCode' in selection || selection.selected.surfaceRole !== 'record')
    return page;
  const entityId = surfaceSourceEntityId(view, selection.selected);
  if (!entityId) return page;
  const standing = await merges
    .standing(view as never, entityId, recordId)
    .catch(() => null);
  if (!standing?.into) return page;
  const link = mergeRecordLink(view, selection.surfaces, standing.company);
  const start = page.html.indexOf('>', at) + 1;
  return {
    ...page,
    html:
      page.html.slice(0, start) +
      mergedNoticeHtml(standing, (id) => link(entityId, id)) +
      page.html.slice(start),
  };
}

/** The companies this person may open; none when they may not list them. */
async function openAccountsCompanies(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: SemanticQueryGateway,
): Promise<
  readonly {
    recordId: string;
    label: string;
    revision: number;
    /** The one the company list calls the default. */
    main: boolean;
  }[]
> {
  const { queryId } = COMPANY_LIST_QUERY;
  const field = (name: string) =>
    COMPANY_LIST_QUERY.sourceEntityId.replace(':entity.', ':field.') +
    '_' +
    name;
  try {
    return (await workspaceList(view, gateway, queryId, null)).flatMap(
      (record) => {
        const label = record.values[field('name')];
        return typeof label === 'string' &&
          String(record.values[field('status')]).endsWith('_active')
          ? [
              {
                recordId: record.recordId,
                label,
                revision: record.revision,
                main: record.values[field('is_default')] === true,
              },
            ]
          : [];
      },
    );
  } catch {
    return [];
  }
}

/**
 * BOOKING-EDGES-1: whoever is asked to approve a move reads the warning the
 * owner put on it, for a record they may read. Nothing said is not a "yes":
 * a warning that could not be worked out is said as that.
 */
export async function recordApprovalWarnings(
  view: RuntimeViewContract.RequestRuntimeView,
  requests: readonly RecordApprovalRequest[],
  gateway: Pick<
    SemanticOperationGateway,
    'previewMoveWarnings' | 'previewMoveStop'
  >,
): Promise<ReadonlyMap<string, string>> {
  const found = new Map<string, string>();
  for (const request of requests) {
    if (
      request.kind !== 'move' ||
      request.valuesHidden ||
      request.status !== 'PENDING'
    )
      continue;
    const asked = [
      view,
      request.operationId,
      request.recordId,
      request.companyId,
    ] as const;
    // SELL-HOME-1: what a yes could not bring about is said in its place.
    const said = await (
      request.companyId
        ? gateway.previewMoveStop(
            view,
            request.operationId,
            request.recordId,
            request.companyId,
            'nobodyHas',
          )
        : Promise.resolve(null)
    )
      .then(async (stop) =>
        stop ? [stop] : gateway.previewMoveWarnings(...asked),
      )
      .catch(() => [
        'What the business wants looked at before this could not be read just now.',
      ]);
    if (said.length) found.set(request.approvalId, said.join(' '));
  }
  return found;
}

export function renderRecordApprovals(
  view: RuntimeViewContract.RequestRuntimeView,
  requests: readonly RecordApprovalRequest[],
  outcome: string | { readonly receivedQuantity: string } | null,
  /** MERGE-RECORDS-1: goods to be put back that come in as another part. */
  landing: ReadonlyMap<string, readonly LandingPart[]> = new Map(),
  /** BOOKING-EDGES-1: the warnings of a waiting move, by approval. */
  warnings: ReadonlyMap<string, string> = new Map(),
): SurfaceRuntimeResponse {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const messages: Record<string, string> = {
    decided: `${surfaceMessage('WORKFLOW_APPROVAL_DECIDED').sentence}.`,
    stale:
      'The record changed after submission. Decline this request to clear it.',
    selfRefused: 'Another authorized person must decide this request.',
    alreadyDecided: 'This request already has a decision.',
    notDecidable: 'This request is no longer available to you.',
    readRequired:
      'You may not read this record, so you cannot approve this request. Someone who may read the record approves it.',
    valueHidden: APPROVAL_VALUE_HIDDEN_SENTENCE,
    readUnavailable: APPROVAL_READ_UNAVAILABLE_SENTENCE,
    readUndeclared: APPROVAL_READ_UNDECLARED_SENTENCE,
    linkedReadRequired: APPROVAL_STEP_READ_REQUIRED_SENTENCE,
    nextStep:
      'Your approval is saved. This amount also needs the next approver, who finds the request here now.',
    earlierStep:
      'An earlier step of this approval no longer counts. It is replaced first, on the record.',
    sameDecider: APPROVAL_DECIDED_BEFORE_SENTENCE,
    amountReadRequired: APPROVAL_AMOUNT_HIDDEN_SENTENCE,
    amountMissing: APPROVAL_AMOUNT_MISSING_SENTENCE,
    amountUnavailable: APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE,
    invalid: 'Choose a decision and enter a reason of up to 1,000 characters.',
  };
  const fieldLabels = recordApprovalFieldLabels(view);
  const cards = requests
    .map((request) => {
      const recordSurface = selection.surfaces.find(
        (surface) =>
          surface.surfaceRole === 'record' &&
          surfaceSourceEntityId(view, surface) === request.recordType,
      );
      const recordQuery =
        recordSurface &&
        registeredSemanticQueryFromPinnedView(
          view,
          recordSurface.dataSourceQueryId,
        );
      const recordHref = recordSurface
        ? new URLSearchParams({
            surface: recordSurface.surfaceId,
            record: request.recordId,
          })
        : null;
      if (recordHref && recordQuery?.legalEntityScope && request.companyId)
        recordHref.set(
          recordQuery.legalEntityScope.operand.parameterId,
          request.companyId,
        );
      const record =
        recordHref && !request.valuesHidden
          ? `<a href="/?${escapeHtml(recordHref.toString())}">${escapeHtml(request.recordId)}</a>`
          : escapeHtml(request.recordId);
      // OWNER-APPROVER-1: a named approver's asker who may not decide reads
      // who can, and is offered no button that is always refused.
      const form =
        request.approver && !request.viewerMayDecide
          ? ''
          : recordApprovalForm(operations, request);
      return `<article class="panel" data-record-approval><h2>${escapeHtml(recordApprovalLabel(operations, request))}</h2><dl class="record-fields"><div><dt>Record</dt><dd>${record}</dd></div><div><dt>Company</dt><dd>${escapeHtml(request.companyName ?? request.companyId ?? 'Tenant-wide')}</dd></div>${recordApprovalTarget(request)}${recordApprovalFacts(request, fieldLabels)}</dl>${warnings.has(request.approvalId) ? `<p role="alert" data-move-warning>${escapeHtml(warnings.get(request.approvalId)!)}</p>` : ''}${landing.has(request.recordId) ? `<p data-lands-as>${escapeHtml(landingWords(landing.get(request.recordId)!))}</p>` : ''}${recordApprovalSteps(operations, request, (id) => recordTypeLabel(view, id), stepFieldLabels(view), reviewPairs)}${recordApprovalDecider(request)}${form}</article>`;
    })
    .join('');
  const message =
    typeof outcome === 'string'
      ? (messages[outcome] ?? messages.invalid!)
      : outcome
        ? `Already received: ${outcome.receivedQuantity}. The ordered quantity cannot be lower. Decline this request to clear it.`
        : null;
  const notice = message ? `<p role="status">${escapeHtml(message)}</p>` : '';
  return {
    statusCode: 200,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<h1>Record approvals</h1>${notice}${cards || '<p>No requests are waiting for your decision.</p>'}`,
      null,
      false,
      null,
      'Record approvals',
    ),
  };
}

/** TIME-NOTES-1: My time, the viewer's own entries across record types. */
/** A record's own page in its company, when the release has one. */
function recordPageHref(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  record: { readonly entityId: string; readonly recordId: string },
  company: string | null,
): string | null {
  const surface = surfaces.find(
    (candidate) =>
      candidate.surfaceRole === 'record' &&
      surfaceSourceEntityId(view, candidate) === record.entityId,
  );
  if (!surface) return null;
  const query = registeredSemanticQueryFromPinnedView(
    view,
    surface.dataSourceQueryId,
  );
  const target = new URLSearchParams({
    surface: surface.surfaceId,
    record: record.recordId,
  });
  if (query?.legalEntityScope && company)
    target.set(query.legalEntityScope.operand.parameterId, company);
  return `/?${target.toString()}`;
}

/** COMPANY-RULES-1: the words of a press its rules stopped, or null. */
const companyRuleStop = (error: unknown): string | null =>
  error instanceof Error && error.name === 'CompanyRuleStop'
    ? error.message
    : null;

/**
 * COMPANY-RULES-1: the records an earlier press made for a rule, each through
 * this person's own read of it and of the pressed record. Of the fields its
 * button copies the numbers are told, there and as they would be copied now.
 */
async function raisedWords(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway'>,
  company: string,
  source: { readonly entityId: string; readonly recordId: string },
  raised: readonly RaisedBefore[],
  typeLabel: (entityId: string) => string,
  buttonOf: (operationId: string) => string,
): Promise<readonly (RaisedWords & { readonly href: string | null })[]> {
  if (!raised.length) return [];
  const read = (entityId: string, recordId: string) =>
    readShownRecord(view, surfaces, gateways, entityId, recordId, company);
  const own = await read(source.entityId, source.recordId);
  const labels = recordApprovalFieldLabels(view);
  return Promise.all(
    raised.map(async (one) => {
      const record = await read(one.entityId, one.recordId);
      const name =
        record &&
        (await recordDisplayName(
          view,
          surfaces,
          gateways,
          one.entityId,
          one.recordId,
          company,
        ));
      return {
        stepId: one.stepId,
        button: buttonOf(one.operationId),
        asked: one.asked,
        record: record && `${typeLabel(one.entityId)}${name ? ` ${name}` : ''}`,
        figures: one.copies.flatMap(({ from, to }) => {
          const [there, now] = [record?.values[to], own?.values[from]];
          return record &&
            own &&
            typeof there === 'string' &&
            /^-?\d+(?:\.\d+)?$/u.test(there) &&
            labels.has(to)
            ? [
                {
                  label: labels.get(to)!,
                  there: displayFieldValue(view, record, to, there),
                  now: displayFieldValue(view, own, to, now ?? null),
                },
              ]
            : [];
        }),
        href: record
          ? recordPageHref(
              view,
              surfaces,
              { entityId: one.entityId, recordId: one.recordId },
              company,
            )
          : null,
      };
    }),
  );
}

/**
 * CLOCKS-1: clocks the person in on work they named on a record. The record
 * type is all the form says; which operation, field and link it uses comes
 * from the release, and the gateway decides each part.
 */
export async function clockInNamed(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'operationGateway' | 'operationMediation'
  >,
  submission: Readonly<Record<string, string>>,
  back: string,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const refused = (sentence: string) => ({
    statusCode: 422,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<h1>Clock in</h1><div class="panel" role="alert"><p>${escapeHtml(sentence)}</p><p><a href="${escapeHtml(back)}">Back</a></p></div>`,
      null,
      false,
      null,
      'Clock in',
    ),
  });
  const words = (code: string) => timeClockSentence(code, { name: null });
  const rule = namedClockOf(view, submission.type ?? '');
  if (!rule) return refused(words('timeClock.inputRefused'));
  try {
    await gateways.operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: rule.operationId,
        input: {
          named: { on: submission.on ?? '', text: submission.text ?? '' },
        },
        idempotencyKey: submission.key ?? '',
        confirmationGrant: null,
      },
      gateways.operationMediation.issueInvocation(view, 'UI'),
    );
    return { statusCode: 303, location: back, html: '' };
  } catch (error) {
    const said = error instanceof Error ? error.message : '';
    if (/^(?:timeClock|worker)\.[A-Za-z]+$/u.test(said))
      return refused(words(said));
    if (
      (error as { code?: unknown }).code === 'SEMANTIC_OPERATION_INPUT_INVALID'
    )
      return refused(said);
    if (error instanceof SemanticOperationPolicyDeniedError)
      return refused('You have no permission to clock in there.');
    throw error;
  }
}

export function renderMyTime(
  view: RuntimeViewContract.RequestRuntimeView,
  mine: MyTimeView | null,
): SurfaceRuntimeResponse {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const hrefOf = (row: MyTimeRowView): string | null =>
    recordPageHref(view, selection.surfaces, row, row.companyId);
  return {
    statusCode: 200,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<h1>My time</h1>${renderMyTimeEntries(mine, hrefOf)}`,
      null,
      false,
      null,
      'My time',
    ),
  };
}

/** SHOP-STOCK-1: the pick list, or the expiry dates of lots. */
export async function renderDailyStock(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: SurfaceRuntimeGateways,
  form: Readonly<Record<string, string>> | null,
): Promise<SurfaceRuntimeResponse> {
  const denied = () =>
    renderApplicationDiagnostic(403, { code: 'OPERATION_PERMISSION_DENIED' });
  await loadShellMenu(view, gateways);
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection || !gateways.dailyStock) return denied();
  const page = await dailyStockPage(
    view as never,
    url,
    {
      gateway: gateways.dailyStock,
      zoneOf: async (company) =>
        (await gateways.pressTold?.zoneOf(view, company)) ?? null,
      companies: (await openAccountsCompanies(view, gateways.queryGateway)).map(
        ({ recordId, label }) => ({ id: recordId, name: label }),
      ),
      hrefOf: (record, company) =>
        recordPageHref(view, selection.surfaces, record, company),
      stageLabel: (stage, entityId) => {
        const said = stepFieldLabels(view)(stage);
        // Without words of its own, the type's name is left off.
        return said === stateLabelFromId(stage)
          ? stateLabelFromId(stage, entityId)
          : said;
      },
    },
    form,
  );
  if (page.kind === 'absent') return denied();
  if (page.kind === 'go')
    return { html: '', statusCode: 303, location: page.to };
  const body = renderDailyStockPage(page);
  if ((page.kind === 'pick' || page.kind === 'sheet') && page.print)
    return printDocumentPage(view, page.title, body, page.status);
  return {
    statusCode: page.status,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      body,
      null,
      false,
      null,
      page.title,
    ),
  };
}

/** LOT-SERIAL-2 part C: the page of one lot or serial number. */
export async function renderStockNumberPage(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  asked: { readonly number: string; readonly itemId: string | null },
): Promise<SurfaceRuntimeResponse> {
  await loadShellMenu(view, gateways);
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const companies = new Map(
    asked.number
      ? (await loadStaffNames(view, gateways, 'company', '')).rows.map(
          (row) => [row.id, row.name] as const,
        )
      : [],
  );
  const trace =
    asked.number && gateways.stockNumbers?.trace
      ? await gateways.stockNumbers
          .trace(view as never, { ...asked, companies: [...companies.keys()] })
          .catch(() => null)
      : null;
  return {
    statusCode: 200,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<h1>${escapeHtml(STOCK_NUMBER_TITLE)}</h1>${renderStockNumberTrace(asked, companies, trace, (record, company) => recordPageHref(view, selection.surfaces, record, company))}`,
      null,
      false,
      null,
      STOCK_NUMBER_TITLE,
    ),
  };
}

/**
 * BATCH-250A fix (review M2-b, M2-c): a workflow step on a record the
 * operator may not read, or that could not be read. No owner is named: who
 * else may approve a workflow step is not known here.
 */
export const WORKFLOW_READ_REQUIRED_SENTENCE =
  'You may not read this record, so you cannot approve this step. You can decline it; another person who may read the record and approve workflow steps approves it.';
export const WORKFLOW_READ_UNAVAILABLE_SENTENCE =
  'This record could not be read just now, so this step cannot be approved. Try again in a moment, or decline it.';

/** READ-RIGHT-1: nothing in the release reads a record of that type. */
export const WORKFLOW_READ_UNDECLARED_SENTENCE =
  'This application has nothing that reads a record of this type for a person, so nobody can approve this step. You can decline it.';
const WORKFLOW_READ_REFUSALS = {
  policy: [
    'A step on a record you may not read',
    'you may not read this record',
    WORKFLOW_READ_REQUIRED_SENTENCE,
  ],
  undeclared: [
    'A step on a record nobody can read here',
    'nobody can read this record here',
    WORKFLOW_READ_UNDECLARED_SENTENCE,
  ],
  unavailable: [
    'A step on a record that could not be read just now',
    'this record could not be read just now',
    WORKFLOW_READ_UNAVAILABLE_SENTENCE,
  ],
} as const;

function renderApprovalPlan(plan: ApprovalPlan): string {
  const [title, hidden, refusal] =
    WORKFLOW_READ_REFUSALS[plan.readRefused ?? 'policy'];
  const identity = {
    runId: plan.runId,
    cursor: String(plan.cursor),
    fence: plan.fence,
    digest: plan.digest,
  };
  return `<article class="panel" data-workflow-approval>
    <h3>${plan.valuesHidden ? title : escapeHtml(plan.summary || 'A step of a workflow')}</h3>
    <dl><dt>Company</dt><dd>${plan.companyId === null ? 'Tenant-wide' : `<code>${escapeHtml(plan.companyId)}</code>`}</dd>
        <dt>Operation</dt><dd><code>${escapeHtml(plan.operationId)}</code></dd></dl>
    <h4>Exact inputs</h4>
    ${plan.valuesHidden ? `<p data-approval-values-hidden>Not shown: ${hidden}.</p><p data-approval-read-required>${escapeHtml(refusal)}</p>${(plan.readRefused ?? 'policy') === 'policy' ? `<p data-approval-read-change>${escapeHtml(APPROVAL_READ_CHANGE_SENTENCE)}</p>` : ''}` : `<pre class="workflow-plan-input"><code>${escapeHtml(JSON.stringify(plan.input, null, 2))}</code></pre>${plan.withheldFieldIds ? `<p data-approval-value-hidden>${escapeHtml(APPROVAL_VALUE_HIDDEN_SENTENCE)}</p>` : ''}`}
    <form action="${WORKFLOW_APPROVALS_HREF}" method="post">
      ${Object.entries(identity)
        .map(
          ([key, value]) =>
            `<input type="hidden" name="${key}" value="${escapeHtml(value)}">`,
        )
        .join('')}
      ${plan.valuesHidden || plan.withheldFieldIds ? '' : '<button name="action" value="approve">Approve</button>'}
      <button name="action" value="decline">Decline</button>
    </form>
  </article>`;
}

function workflowWorklistEmpty(
  code: 'WORKFLOW_APPROVALS_EMPTY' | 'WORKFLOW_SUSPENDED_EMPTY',
): string {
  const ref = { code };
  return `<div ${messageAttributes(ref)}>${messageBody(ref, '', 'h2')}</div>`;
}

/**
 * SPEED-1 (fix read 3): a task's Confirm or retry stopped by a policy change
 * after some of its steps may have committed. Nothing of the record is shown
 * (the page it was assembled under is no longer current); the notice names
 * the uncertainty and offers the session's own retry, which reuses its inputs
 * and request keys and is bound to the session's actor.
 */
export function taskRecoveryNotice(
  requestUrl: string,
  submission: Readonly<Record<string, string>>,
  fragment = false,
): SurfaceRuntimeResponse {
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const ref: SurfaceMessageRef = { code: 'COMPOSITION_UNCERTAIN' };
  const keep = (name: string) =>
    typeof submission[name] === 'string'
      ? `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(submission[name])}">`
      : '';
  const content = `${messageBody(ref, 'Task', 'h1', !fragment)}<form method="post" action="${escapeHtml(url.pathname + url.search)}">${keep('taskToken')}${keep('compositionAction')}<button name="taskStage" value="retry">Retry same request</button></form>`;
  return Object.freeze({
    html: fragment
      ? surfaceContent(
          recordTaskRegion(
            `<section class="panel" role="alert" data-task-recovery ${messageAttributes(ref)}>${content}</section>`,
          ),
        )
      : `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(surfaceMessage(ref.code).sentence)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" role="alert" data-task-recovery ${messageAttributes(ref)}>${content}</main></body></html>`,
    statusCode: 409,
  });
}

function diagnosticDocument(
  view: RuntimeViewContract.RequestRuntimeView,
  ref: SurfaceMessageRef,
): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(surfaceMessage(ref.code).sentence)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" role="alert" ${messageAttributes(ref)}>${messageBody(ref, diagnosticEyebrow(), 'h1', true)}<p class="diagnostic-release">Release ${escapeHtml(shortIdentity(view.release.releaseId))} · fence ${view.pointer.fence}</p></main></body></html>`;
}

/**
 * Page-level message inside the shell, for faults that arise before slot
 * composition but after a navigable manifest exists — the `ux-grammar` rule
 * that page-level diagnostics survive.
 */
function pageMessageSection(ref: SurfaceMessageRef): string {
  return `<section class="diagnostic diagnostic--page" role="alert" ${messageAttributes(ref)}>
          <div class="diagnostic__mark" aria-hidden="true">?</div>
          <div>${messageBody(ref, diagnosticEyebrow(), 'h1', true)}</div>
        </section>`;
}

function shellDocument(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  compiledNavigation: CompiledNavigationTree | null,
  selected: CompiledSurfaceDefinition | null,
  body: string,
  workspaceContext: WorkspaceContextBar | null = null,
  enhanceTaskDialog = false,
  queueCounts: ReadonlyMap<string, number | null> | null = null,
  worklistTitle?: string,
): string {
  const title = worklistTitle ?? selected?.label ?? diagnosticEyebrow();
  const navigation = navigationEntries(surfaces, compiledNavigation);
  const activeDestination = currentNavigationDestination(
    view,
    navigation,
    surfaces,
    selected,
  );
  const landing = landingSurface(compiledNavigation, surfaces);
  const launcher = landing?.launcher ? landing : null;
  const shellCatalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const recordApprovals = shellCatalog.some(
    (operation) =>
      operation.lifecycle === 'active' &&
      (operation.effect.kind === 'transitionStateEffect'
        ? operation.effect.approval !== undefined
        : 'changeApproval' in operation &&
          operation.changeApproval !== undefined),
  );
  // TIME-CLOCK §6.4: the top bar asks for the viewer's clock only when the
  // release declares a time block, so other releases pay no read for it.
  const timeClock = shellCatalog.some(
    (operation) =>
      operation.lifecycle === 'active' &&
      'timeClock' in operation &&
      operation.timeClock !== undefined,
  );
  // Each side is offered once the release has a document that counts on it.
  const openAccounts = (['receivable', 'payable'] as const)
    .filter((direction) =>
      shellCatalog.some(
        (operation) =>
          operation.lifecycle === 'active' &&
          'openItem' in operation &&
          operation.openItem !== undefined &&
          'item' in operation.openItem &&
          operation.openItem.item.direction === direction,
      ),
    )
    .map(
      (direction) =>
        `<a href="${escapeHtml(openAccountsHref({ direction, company: workspaceContext?.selectedRecordId ?? null }))}">${OPEN_ACCOUNTS_WORDS[direction].title}</a>`,
    )
    .join('');
  const due = dueAgainOf(view.projections.surface.payload).rules.length
    ? `<a href="${escapeHtml(dueHref({ company: workspaceContext?.selectedRecordId ?? null }))}">Due</a>`
    : '';
  // FIRST-PAGE-1.
  const late = declaresStepDeadlines(view.projections.surface.payload)
    ? `<a href="${escapeHtml(lateHref(workspaceContext?.selectedRecordId ?? null))}">Late</a>`
    : '';
  // SALES-TAX-T2: named only for a person who may open it.
  const salesTax = loadedShellMenus.get(view)?.salesTax
    ? `<a href="${escapeHtml(taxHref())}">${TAX_TITLE}</a>`
    : '';
  const taxReport = loadedShellMenus.get(view)?.taxReport
    ? `<a href="${escapeHtml(taxReportHref({ company: workspaceContext?.selectedRecordId ?? null }))}">${TAX_REPORT_TITLE}</a>`
    : '';
  // ONE-SHOP-ROLE-1: named only for a person whose role has it.
  const myResult = loadedShellMenus.get(view)?.myResult
    ? `<a href="${escapeHtml(myResultHref())}">${MY_RESULT_TITLE}</a>`
    : '';
  // SHOP-STOCK-1: named only where they are open.
  const daily = loadedShellMenus.get(view)?.dailyStock;
  const dailyStock = `${daily && leadsTo(daily, 'pickList') ? `<a href="${escapeHtml(pickListHref())}">${PICK_LIST_TITLE}</a>` : ''}${daily && leadsTo(daily, 'lotExpiry') ? `<a href="${escapeHtml(lotExpiryHref(null))}">${LOT_EXPIRY_TITLE}</a>` : ''}`;
  const sidebarHtml = renderSidebarNavigation(
    view,
    withoutUnusedList(view, sidebarNavigation(navigation, launcher)),
    surfaces,
    selected,
    workspaceContext,
  );
  // UI-POLISH-1: collapsible sidebar groups remember their state per person
  // in this browser, through the pinned client script; without a script
  // every group stays open.
  const enhance =
    enhanceTaskDialog || sidebarHtml.includes('class="navigation-group"');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <link rel="icon" href="data:,">
    <title>${escapeHtml(title)} · 2rain</title>
    <link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}">${selected?.calendarResourceRows ? `<link rel="stylesheet" href="${selected.calendarResourceRows.body.sources[0]?.kind === 'plannedWork' ? workPlanStylesheetHref : timelineStylesheetHref}">` : ''}
  </head>
  <body>
    <a class="skip-link" href="#surface-content">Skip to content</a>
    <div class="app-shell" data-release-id="${escapeHtml(view.release.releaseId)}" data-release-content-hash="${escapeHtml(view.release.contentHash)}" data-pointer-fence="${view.pointer.fence}">
      <aside class="sidebar" id="shell-sidebar">
        <details class="shell-menu"><summary aria-label="Menu" aria-controls="shell-sidebar">${svgIcon('<path d="M4 7h16M4 12h16M4 17h16"/>')}</summary></details>
        ${workspaceContext ? renderWorkspaceContextBar(workspaceContext) : '<div class="brand"></div>'}
        <div class="sidebar-scroll">
        ${launcher ? renderWorkQueues(view, launcher, surfaces, selected, workspaceContext, queueCounts ?? queueCountsFor(view)) : ''}
        <nav aria-label="Release navigation" data-nav-memory data-principal="${escapeHtml(view.principalId)}">${sidebarHtml}</nav>
        </div>
        <div class="side-foot" data-shell-region="principal"><span class="principal__avatar" aria-hidden="true">${escapeHtml(initials('Signed in'))}</span><span class="side-foot__who"><strong>Signed in</strong></span></div>
      </aside>
      <div class="workspace">
        <header class="topbar"${timeClock ? ' data-time-clock' : ''}>
          <strong class="topbar__context">${escapeHtml(worklistTitle ?? activeDestination ?? selected?.label ?? 'Workspace')}</strong>
          ${launcher ? renderShellSearch(view, launcher, workspaceContext) : ''}
          <details class="shell-account"><summary aria-label="Account and diagnostics"><span class="principal__avatar" aria-hidden="true">${escapeHtml(initials('Signed in'))}</span></summary><div class="shell-account__menu">
          <div class="principal" aria-label="Signed-in principal">Signed in</div>
          ${recordApprovals ? '<a href="/?recordApprovals">Record approvals</a>' : ''}${timeClock ? '<a href="/?myTime">My time</a>' : ''}${openAccounts}${due}${late}${salesTax}${taxReport}${myResult}${dailyStock}
          <details class="shell-diagnostics"><summary>Diagnostics</summary><dl><dt>Tenant</dt><dd>${escapeHtml(view.tenantId)}</dd><dt>Environment</dt><dd>${escapeHtml(view.environmentId)}</dd><dt>Principal</dt><dd>${escapeHtml(view.principalId)}</dd><dt>Pinned release</dt><dd>${escapeHtml(view.release.releaseId)}</dd><dt>Release root</dt><dd>${escapeHtml(view.release.contentHash)}</dd><dt>Fence</dt><dd>${view.pointer.fence}</dd></dl></details>
          </div></details>
        </header>
        ${surfaceContent(body)}
      </div>
    </div>
    ${enhance ? `<script>${SURFACE_CLIENT_SCRIPT}</script>` : ''}
  </body>
</html>`;
}

/** Up to two capitals from a name's first words: the sidebar's mark. */
function initials(name: string): string {
  const letters = name
    .split(/\s+/u)
    .filter((word) => /^\p{L}/u.test(word))
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
  return letters || '2';
}

/**
 * The work queues at the top of the sidebar (LOOK-1, owner ruling): the
 * landing launcher itself ("Today"), then each of its declared tiles in their
 * fixed order -- a List at its view, in the page's company -- with that view's
 * count when the page's loader read it. A zero stays visible so positions
 * never move; an unread count renders no chip, never a guess.
 */
function renderWorkQueues(
  view: RuntimeViewContract.RequestRuntimeView,
  launcher: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  selected: CompiledSurfaceDefinition | null,
  workspaceContext: WorkspaceContextBar | null,
  counts: ReadonlyMap<string, number | null> | null,
): string {
  const currentView =
    workspaceContext?.preservedParameters.find(
      ([name]) => name === 'view',
    )?.[1] ?? null;
  const tiles = [...(launcher.launcher?.tiles ?? [])].sort(
    (left, right) =>
      left.orderKey - right.orderKey ||
      (left.tileId < right.tileId ? -1 : left.tileId > right.tileId ? 1 : 0),
  );
  const items = tiles
    .map((tile) => {
      const surface = surfaces.find(
        (candidate) => candidate.surfaceId === tile.surface,
      );
      if (!surface) return '';
      // Read counts list the queues the person may open (SPEED-1): one left
      // out is not shown.
      if (counts && !counts.has(tile.tileId)) return '';
      const href = scopedSurfaceHref(view, surface, workspaceContext, {
        ...(tile.view ? { view: tile.view } : {}),
      });
      const current =
        selected?.surfaceId === tile.surface && currentView === tile.view;
      const count = counts?.get(tile.tileId);
      return `<li><a href="${escapeHtml(href)}" data-queue="${escapeHtml(tile.tileId)}"${current ? ' aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${declaredIcon(tile.icon) ?? NAVIGATION_ICONS.queue}</span><span>${escapeHtml(tile.label)}</span>${typeof count === 'number' ? `<span class="queue-count">${String(count)}</span>` : ''}</a></li>`;
    })
    .join('');
  const home = `<li><a href="${escapeHtml(scopedSurfaceHref(view, launcher, workspaceContext, {}))}"${selected?.surfaceId === launcher.surfaceId ? ' aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${navigationIcon(launcher)}</span><span>${escapeHtml(launcher.label)}</span></a></li>`;
  return `<nav class="work-queues" id="shell-work-queues" aria-label="Work queues"><ul>${home}${items}</ul></nav>`;
}

/**
 * The top bar's search: the landing launcher's declared scan, submitted to
 * that launcher as its own scan box submits it (a GET with the code), so a
 * number or SKU typed here opens what the launcher would open.
 */
function renderShellSearch(
  view: RuntimeViewContract.RequestRuntimeView,
  launcher: CompiledSurfaceDefinition,
  workspaceContext: WorkspaceContextBar | null,
): string {
  const scan = launcher.launcher?.scan;
  if (!scan) return '';
  const href = new URL(
    scopedSurfaceHref(view, launcher, workspaceContext, {}),
    'http://shell.local',
  );
  const hidden = [...href.searchParams.entries()]
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return `<form class="shell-search" method="get" action="/" role="search">${hidden}<label><span class="sr-only">${escapeHtml(scan.label)}</span><span class="nav-icon" aria-hidden="true">${NAVIGATION_ICONS.search}</span><input name="scan" type="text" placeholder="${escapeHtml(shellSearchHint(scan.label))}" autocomplete="off" spellcheck="false" enterkeyhint="go" maxlength="120"></label></form>`;
}

/**
 * UI-POLISH-1: the top bar's visible hint fits its box; the declared scan
 * label stays the field's accessible name. A label of 32 characters or fewer
 * is its own hint.
 */
export function shellSearchHint(label: string): string {
  return label.length <= 32 ? label : 'Find by number or code';
}

/** A surface's link in the page's company, as navigation builds it. */
function scopedSurfaceHref(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  workspaceContext: WorkspaceContextBar | null,
  extra: Readonly<Record<string, string>>,
): string {
  const parameters = new URLSearchParams({ surface: surface.surfaceId });
  for (const [name, value] of Object.entries(extra))
    parameters.set(name, value);
  if (workspaceContext?.selectedRecordId) {
    try {
      const scope = surface.launcher
        ? companyParameterFor(view, surface)
        : readCompiledSurfaceDataBinding(view, surface).query.legalEntityScope
            ?.operand.parameterId;
      if (scope) parameters.set(scope, workspaceContext.selectedRecordId);
    } catch {
      // The binding validator renders the destination diagnostic; the shell
      // never guesses a parameter id when the pinned artifact is malformed.
    }
  }
  return `/?${parameters.toString()}`;
}

function navigationItem(
  view: RuntimeViewContract.RequestRuntimeView,
  entry: CompiledNavigationEntry,
  surfaces: readonly CompiledSurfaceDefinition[],
  selected: CompiledSurfaceDefinition | null,
  workspaceContext: WorkspaceContextBar | null,
): string {
  if (entry.kind === 'navigationGroup') {
    const current = navigationEntryIsCurrent(view, entry, surfaces, selected);
    const destination = currentNavigationDestination(
      view,
      entry.children,
      surfaces,
      selected,
    );
    // A one-destination group is shown as that destination, by the group's
    // name -- unless the destination was placed in the group from another
    // module (the Custom group's one record type): the group then keeps its
    // heading and the destination its own name (LOOK-1 round 2).
    const only =
      entry.children.length === 1 &&
      entry.children[0]?.kind === 'navigationSurface'
        ? surfaceForNavigation(surfaces, entry.children[0])
        : null;
    if (only && only.workspace?.navigationModuleId !== entry.navigationId)
      return `<li class="navigation-node navigation-node--direct">${navigationLink(view, only, selected, entry.label, workspaceContext, surfaces)}</li>`;
    const items = entry.children
      .map((child) =>
        navigationItem(view, child, surfaces, selected, workspaceContext),
      )
      .join('');
    return `<li class="navigation-node navigation-node--group"><details class="navigation-group"${current ? ' data-current="true"' : ''}><summary><span class="nav-icon" aria-hidden="true">${declaredIcon(entry.icon) ?? NAVIGATION_ICONS.group}</span><span class="nav-text"><span class="nav-group-label">${escapeHtml(entry.label)}</span>${destination && destination !== entry.label ? `<small>${escapeHtml(destination)}</small>` : ''}</span><span class="nav-arrow" aria-hidden="true">›</span></summary><ul class="navigation-children">${items}</ul></details></li>`;
  }
  const surface = surfaceForNavigation(surfaces, entry);
  return `<li class="navigation-node navigation-node--surface">${navigationLink(view, surface, selected, navigationLabel(surface), workspaceContext, surfaces)}</li>`;
}

/**
 * The navigation tree, and one "Settings" disclosure (LOOK-1 round 3) for
 * the occasional destinations -- declared `setup` members -- of groups that
 * also list day-to-day work, so the groups show the day's work. A group of
 * masters only (Contacts, Catalog) keeps its own. Outside the tree, so the
 * five-entry budget is unchanged.
 */
function renderSidebarNavigation(
  view: RuntimeViewContract.RequestRuntimeView,
  entries: readonly CompiledNavigationEntry[],
  surfaces: readonly CompiledSurfaceDefinition[],
  selected: CompiledSurfaceDefinition | null,
  workspaceContext: WorkspaceContextBar | null,
): string {
  const occasional = (entry: CompiledNavigationEntry): boolean =>
    entry.kind === 'navigationSurface' &&
    surfaceForNavigation(surfaces, entry).workspace?.membership === 'setup';
  const settings: CompiledNavigationEntry[] = [];
  const read = (
    list: readonly CompiledNavigationEntry[],
  ): CompiledNavigationEntry[] =>
    list.map((entry) => {
      if (entry.kind !== 'navigationGroup') return entry;
      const daily = entry.children.filter(
        (child) => child.kind === 'navigationSurface' && !occasional(child),
      );
      if (daily.length === 0)
        return { ...entry, children: read(entry.children) };
      settings.push(...entry.children.filter(occasional));
      return {
        ...entry,
        children: read(entry.children.filter((child) => !occasional(child))),
      };
    });
  const tree = read(entries);
  const item = (entry: CompiledNavigationEntry) =>
    navigationItem(view, entry, surfaces, selected, workspaceContext);
  const open = settings.some((entry) =>
    navigationEntryIsCurrent(view, entry, surfaces, selected),
  );
  return `<ul class="navigation-tree">${tree.map(item).join('')}</ul>${
    settings.length > 0
      ? `<details class="navigation-settings"${open ? ' open' : ''}><summary><span class="nav-icon" aria-hidden="true">${declaredIcon('settings') ?? NAVIGATION_ICONS.group}</span><span>Settings</span></summary><ul class="navigation-children">${settings.map(item).join('')}</ul></details>`
      : ''
  }`;
}

/**
 * The sidebar's reading of the compiled tree (LOOK-1 round 2): the landing
 * launcher heads the work queues, so its group does not repeat it.
 */
function sidebarNavigation(
  entries: readonly CompiledNavigationEntry[],
  launcher: CompiledSurfaceDefinition | null,
): readonly CompiledNavigationEntry[] {
  const read = (
    list: readonly CompiledNavigationEntry[],
  ): CompiledNavigationEntry[] =>
    list.flatMap((entry): CompiledNavigationEntry[] => {
      if (entry.kind === 'navigationSurface')
        return entry.surfaceId === launcher?.surfaceId ? [] : [entry];
      const children = read(entry.children);
      return children.length > 0 ? [{ ...entry, children }] : [];
    });
  return read(entries);
}

function navigationIcon(surface: CompiledSurfaceDefinition): string {
  const declared = declaredIcon(surface.workspace?.icon);
  return declared
    ? declared
    : surface.launcher
      ? NAVIGATION_ICONS.launcher
      : surface.surfaceRole === 'list'
        ? NAVIGATION_ICONS.list
        : NAVIGATION_ICONS.page;
}

function navigationLink(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  selected: CompiledSurfaceDefinition | null,
  label: string,
  workspaceContext: WorkspaceContextBar | null,
  surfaces: readonly CompiledSurfaceDefinition[],
): string {
  const current = selected?.workspace?.ownerSurfaceId
    ? selected.workspace.ownerSurfaceId === surface.surfaceId
    : selected
      ? surface.surfaceId === selected.surfaceId ||
        sharesSurfaceEntity(view, surface, selected, surfaces)
      : false;
  const parameters = new URLSearchParams({ surface: surface.surfaceId });
  if (workspaceContext?.selectedRecordId) {
    try {
      const scope = readCompiledSurfaceDataBinding(view, surface).query
        .legalEntityScope;
      if (scope) {
        parameters.set(
          scope.operand.parameterId,
          workspaceContext.selectedRecordId,
        );
      }
    } catch {
      // The binding validator renders the destination diagnostic; navigation
      // never guesses a parameter id when the pinned artifact is malformed.
    }
  }
  return `<a href="/?${parameters.toString()}"${current ? ' aria-current="page"' : ''} data-nav-id="${escapeHtml(surface.surfaceId)}"><span class="nav-icon" aria-hidden="true">${navigationIcon(surface)}</span><span>${escapeHtml(label)}</span><span class="nav-arrow" aria-hidden="true">›</span></a>`;
}

function renderWorkspaceContextBar(context: WorkspaceContextBar): string {
  // The sidebar's head (LOOK-1 round 3): the page's company as the brand,
  // any other authorized company a link beneath it -- the same links, so
  // switching is unchanged.
  const current = context.options.find(
    (option) => option.recordId === context.selectedRecordId,
  );
  const ordered = current
    ? [current, ...context.options.filter((option) => option !== current)]
    : context.options;
  return `<nav class="workspace-context-bar" aria-label="Company" data-shell-region="workspace-context-bar" data-scope-parameter-id="${escapeHtml(context.parameterId)}"><span class="brand__mark" aria-hidden="true">${escapeHtml(initials(current?.label ?? '2rain'))}</span><span class="workspace-context-bar__options">${
    context.options.length === 0
      ? '<span class="muted">No authorized active companies available. Contact your administrator for access or setup.</span>'
      : ordered
          .map((option) => {
            const parameters = new URLSearchParams(
              context.preservedParameters.map(([key, value]) => [key, value]),
            );
            parameters.set('surface', context.targetSurfaceId);
            parameters.set(context.parameterId, option.recordId);
            const selected = option.recordId === context.selectedRecordId;
            return `<a class="workspace-company" title="${escapeHtml(option.label)}" href="/?${parameters.toString()}" data-legal-entity-id="${escapeHtml(option.recordId)}"${selected ? ' aria-current="true"' : ''}>${escapeHtml(option.label)}</a>`;
          })
          .join('')
  }</span></nav>`;
}

function navigationEntries(
  surfaces: readonly CompiledSurfaceDefinition[],
  navigation: CompiledNavigationTree | null,
): readonly CompiledNavigationEntry[] {
  return (
    navigation?.entries ??
    surfaces.filter(isNavigationSurface).map((surface) => ({
      kind: 'navigationSurface' as const,
      surfaceId: surface.surfaceId,
    }))
  );
}

function currentNavigationDestination(
  view: RuntimeViewContract.RequestRuntimeView,
  entries: readonly CompiledNavigationEntry[],
  surfaces: readonly CompiledSurfaceDefinition[],
  selected: CompiledSurfaceDefinition | null,
): string | null {
  for (const entry of entries) {
    if (entry.kind === 'navigationGroup') {
      const label = currentNavigationDestination(
        view,
        entry.children,
        surfaces,
        selected,
      );
      if (label) return label;
    } else if (navigationEntryIsCurrent(view, entry, surfaces, selected))
      return navigationLabel(surfaceForNavigation(surfaces, entry));
  }
  return null;
}
function navigationEntryIsCurrent(
  view: RuntimeViewContract.RequestRuntimeView,
  entry: CompiledNavigationEntry,
  surfaces: readonly CompiledSurfaceDefinition[],
  selected: CompiledSurfaceDefinition | null,
): boolean {
  if (!selected) return false;
  return entry.kind === 'navigationSurface'
    ? sharesSurfaceEntity(
        view,
        surfaceForNavigation(surfaces, entry),
        selected,
        surfaces,
      ) || entry.surfaceId === selected.surfaceId
    : entry.children.some((child) =>
        navigationEntryIsCurrent(view, child, surfaces, selected),
      );
}

function surfaceForNavigation(
  surfaces: readonly CompiledSurfaceDefinition[],
  entry: Extract<CompiledNavigationEntry, { kind: 'navigationSurface' }>,
): CompiledSurfaceDefinition {
  const surface = surfaces.find(
    (candidate) => candidate.surfaceId === entry.surfaceId,
  );
  if (!surface) {
    throw new TypeError('validated navigation surface is unavailable');
  }
  return surface;
}

function navigationLabel(surface: CompiledSurfaceDefinition): string {
  return surface.surfaceRole === 'list'
    ? surface.label.replace(/\s+list$/i, '')
    : surface.label;
}

function isNavigationSurface(surface: CompiledSurfaceDefinition): boolean {
  return surface.workspace
    ? surface.workspace.membership !== 'contextual'
    : surface.surfaceRole === 'list' ||
        (surface.surfaceRole === null &&
          (surface.archetype === 'list' ||
            surface.archetype === 'home' ||
            surface.archetype === 'task'));
}

/**
 * Whether a navigation List stands for the selected surface's records. A
 * selected List is its own destination, so a worklist over the same records
 * beside it is not current; and where several Lists read one entity, only the
 * List that owns the entity's Record workspace stands for its records.
 */
function sharesSurfaceEntity(
  view: RuntimeViewContract.RequestRuntimeView,
  navigation: CompiledSurfaceDefinition,
  selected: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
): boolean {
  if (navigation.surfaceRole !== 'list') return false;
  // A launcher is a destination of its own, not a page of the records its
  // Task happens to read (LOOP-1: Today and Warehouse read stock movements).
  if (selected.launcher) return false;
  const entityId = surfaceSourceEntityId(view, selected);
  if (entityId === null || surfaceSourceEntityId(view, navigation) !== entityId)
    return false;
  if (selected.surfaceRole === 'list')
    return navigation.surfaceId === selected.surfaceId;
  const lists = surfaces.filter(
    (candidate) =>
      candidate.surfaceRole === 'list' &&
      surfaceSourceEntityId(view, candidate) === entityId,
  );
  return (
    lists.length <= 1 ||
    recordWorkspaceOwners(view, surfaces, entityId).has(navigation.surfaceId)
  );
}

const styles = `${DESIGN_TOKENS}${LEDGER_STYLES}`;
const timelineStylesheetHref = registerStaticAsset(
  'resource-timeline',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(RESOURCE_TIMELINE_STYLES, 'utf8'),
  true,
);
const workPlanStylesheetHref = registerStaticAsset(
  'work-plan',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(WORK_PLAN_STYLES, 'utf8'),
  true,
);

/** The runtime's own stylesheet, for standalone pages served beside it. */
export function surfaceRuntimeStyles(): string {
  return styles;
}

/**
 * SPEED-1: the stylesheet is served once from a same-origin route named by its
 * content hash (`app-server.ts`), so a page links it instead of carrying 58 KB,
 * and the CSP admits `style-src 'self'` with no inline style.
 */
export const SURFACE_STYLESHEET = Object.freeze({
  css: surfaceRuntimeStyles(),
  href: registerStaticAsset(
    'surface',
    'css',
    'text/css; charset=utf-8',
    Buffer.from(surfaceRuntimeStyles(), 'utf8'),
    true,
  ),
});

/**
 * The work queues' counts on every page (SPEED-1, owner ruling (a)): the
 * landing launcher's first three tiles -- Today's To receive, To ship and Not
 * yet paid -- each its declared List view's count, read with the page's other
 * reads (inside its read snapshot) and under current policy, keyed by tile.
 * LOOK-1's `renderWorkQueues` shows them; the launcher page shows its own
 * tiles' counts instead (the same reads, answered once). A count that could
 * not be read is `null` and shows no chip, never a guess. The map lists only
 * the queues the person may open: a tile current policy would refuse, asked
 * without reading or recording a denial, is absent and not shown.
 */
const QUEUE_COUNT_LIMIT = 3;

/** Each request view's queue counts, read once while the page reads. */
const loadedQueueCounts = new WeakMap<
  object,
  ReadonlyMap<string, number | null>
>();

/** The bounded queues whose counts the batched loader actually reads. */
function countedQueueTileIds(
  launcher: NonNullable<CompiledSurfaceDefinition['launcher']>,
): ReadonlySet<string> {
  return new Set(
    [...launcher.tiles]
      .sort(
        (left, right) =>
          left.orderKey - right.orderKey ||
          (left.tileId < right.tileId
            ? -1
            : left.tileId > right.tileId
              ? 1
              : 0),
      )
      .slice(0, QUEUE_COUNT_LIMIT)
      .map((tile) => tile.tileId),
  );
}

async function loadQueueCounts(
  view: RuntimeViewContract.RequestRuntimeView,
  navigation: CompiledNavigationTree | null,
  surfaces: readonly CompiledSurfaceDefinition[],
  queryGateway: SemanticQueryGateway,
  company: string | null,
  now: Date,
): Promise<void> {
  // The landing launcher (the first in navigation order: Today) declares the
  // day's queues. Without one, a page shows none.
  const launcher = landingSurface(navigation, surfaces)?.launcher;
  if (!launcher) return;
  const counted = countedQueueTileIds(launcher);
  // Every tile is checked for eligibility (without a read or a denial); the
  // first three are counted. A tile left out is a queue not shown.
  const tiles = await launcherTiles(
    view,
    launcher,
    surfaces,
    company,
    queryGateway,
    now,
    counted,
  );
  loadedQueueCounts.set(
    view,
    new Map(tiles.map((tile) => [tile.tileId, tile.count])),
  );
}

/** The queue counts of a posted step's page, in the company its URL names. */
async function loadPostedQueueCounts(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
): Promise<void> {
  const scope = legalEntitySelectionForSurface(
    binding,
    new URL(requestUrl, 'http://surface-runtime.local'),
  );
  await loadShellMenu(view, gateways);
  await loadQueueCounts(
    view,
    selection.navigation,
    selection.surfaces,
    gateways.queryGateway,
    scope.length === 1 ? scope[0]! : null,
    gateways.clock?.() ?? new Date(),
  );
}

/**
 * SALES-TAX-T2: what this person's menu names besides the release's own tree,
 * and which of its lists it leaves out. Asked once for each request.
 */
interface ShellMenu {
  readonly salesTax: boolean;
  /** SALES-TAX-T8: who may read the ledger reports, where tax is on. */
  readonly taxReport: boolean;
  readonly myResult: boolean;
  /** The built-in list of one-rate tax codes, where it has no record. */
  readonly unusedList: string | null;
  /** CLOSED-WORDS-1: the lists this person may not open. */
  readonly closedLists: ReadonlySet<string>;
  /** SHOP-STOCK-1: absent where neither is open. */
  readonly dailyStock?: DailyStockShown;
}
const loadedShellMenus = new WeakMap<object, ShellMenu>();
/**
 * Lists seen with a record, by the gateway that read them. No record is ever
 * deleted, so it stays so for as long as that gateway serves.
 */
const usedLists = new WeakMap<SemanticQueryGateway, Set<string>>();

export async function loadShellMenu(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'dailyStock' | 'ownResult' | 'queryGateway' | 'taxReport' | 'taxSettings'
  >,
): Promise<void> {
  if (loadedShellMenus.has(view)) return;
  const dailyStock = await gateways.dailyStock
    ?.shown(view as never)
    .catch(() => undefined);
  const manifest = readCompiledSurfaceManifest(view);
  loadedShellMenus.set(view, {
    // A menu that cannot be worked out names nothing new and hides nothing.
    salesTax:
      (await gateways.taxSettings?.offered(view).catch(() => false)) ?? false,
    taxReport:
      (await gateways.taxReport?.offered(view).catch(() => false)) ?? false,
    myResult:
      (await gateways.ownResult
        ?.offered(view as never)
        .then((offers) => offers.length > 0)
        .catch(() => false)) ?? false,
    // Where the new page is not offered the list is the only door, so it stays.
    unusedList: gateways.taxSettings
      ? await unusedTaxCodes(view, gateways.queryGateway).catch(() => null)
      : null,
    closedLists: await closedLists(
      view,
      gateways.queryGateway,
      manifest.surfaces,
      menuSurfaces(manifest.navigation?.entries ?? []),
    ).catch(() => new Set<string>()),
    ...(dailyStock && { dailyStock }),
  });
}

/** The list's surface when it has no record, archived ones included. */
async function unusedTaxCodes(
  view: RuntimeViewContract.RequestRuntimeView,
  gateway: SemanticQueryGateway,
): Promise<string | null> {
  const list = readCompiledSurfaceManifest(view).surfaces.find(
    (surface) =>
      surface.surfaceRole === 'list' &&
      surface.lifecycle === 'active' &&
      surfaceSourceEntityId(view, surface)?.endsWith(OLD_TAX_CODES) === true,
  );
  if (!list) return null;
  const queryId = list.dataSourceQueryId;
  const key = `${view.tenantId} ${view.environmentId} ${queryId}`;
  if (
    usedLists.get(gateway)?.has(key) ||
    // Who may not read the list cannot be told that it is empty.
    (await gateway.previewEligibility(view, queryId, null)) !== 'eligible'
  )
    return null;
  const { listCoverage } = requireSharedListResult(
    await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        includeArchived: true,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          pageSize: 1,
          search: '',
          matchMode: 'substring',
          sort: [],
          relationLabels: [],
        },
      },
    }),
  );
  if (listCoverage.totalCount === 0) return list.surfaceId;
  usedLists.set(gateway, (usedLists.get(gateway) ?? new Set()).add(key));
  return null;
}

const menuSurfaces = (
  entries: readonly CompiledNavigationEntry[],
): ReadonlySet<string> =>
  new Set(
    entries.flatMap((entry): string[] =>
      entry.kind === 'navigationSurface'
        ? [entry.surfaceId]
        : [...menuSurfaces(entry.children)],
    ),
  );

/** The menu without the lists that are left out of it. */
function withoutUnusedList(
  view: object,
  entries: readonly CompiledNavigationEntry[],
): readonly CompiledNavigationEntry[] {
  const menu = loadedShellMenus.get(view);
  if (!menu || (menu.unusedList === null && menu.closedLists.size === 0))
    return entries;
  const read = (
    list: readonly CompiledNavigationEntry[],
  ): CompiledNavigationEntry[] =>
    list.flatMap((entry): CompiledNavigationEntry[] => {
      if (entry.kind === 'navigationSurface')
        return entry.surfaceId === menu.unusedList ||
          menu.closedLists.has(entry.surfaceId)
          ? []
          : [entry];
      const children = read(entry.children);
      if (children.length === 0) return [];
      // The one page left for this person keeps its own name: the group's
      // name stood for more than it.
      return children.length === 1 && entry.children.length > 1
        ? children
        : [{ ...entry, children }];
    });
  return read(entries);
}

function queueCountsFor(
  view: object,
): ReadonlyMap<string, number | null> | null {
  return loadedQueueCounts.get(view) ?? null;
}

/**
 * The company an assistant conversation works in (end review X9): the one the
 * person's page settled on, proved the way the page proves it. The page's
 * own workspace entry decides when it declares one; a page without a
 * company of its own (a shared record, the Customize screen) takes the
 * landing launcher's, as its sidebar does. A company is accepted only when
 * it is one of the companies the entry offers this person now; the URL's
 * parameter alone is never trusted.
 */
export interface AssistantCompany {
  readonly companyId: string;
  /** The company's name as the entry offers it. */
  readonly label: string;
}

export async function assistantCompany(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  page: { readonly surfaceId: string | null; readonly search: string },
): Promise<AssistantCompany | null> {
  const manifest = readCompiledSurfaceManifest(view);
  // A fresh URL per resolution: resolving may write the default into it.
  const url = () =>
    new URL(
      `/${page.search.startsWith('?') ? page.search : `?${page.search}`}`,
      'http://assistant.local',
    );
  const settle = async (surface: CompiledSurfaceDefinition) => {
    const entry = await resolveWorkspaceEntry(
      view,
      surface,
      url(),
      queryGateway,
    );
    if (!entry) return undefined;
    if (entry.invalid) return null;
    const offered = entry.options.find(
      (option) => option.recordId === entry.selected,
    );
    return offered
      ? { companyId: offered.recordId, label: offered.label }
      : undefined;
  };
  const own = page.surfaceId
    ? manifest.surfaces.find((surface) => surface.surfaceId === page.surfaceId)
    : undefined;
  const landing = landingSurface(manifest.navigation, manifest.surfaces);
  if (page.surfaceId && !own) return null;
  if (own) {
    const query = registeredSemanticQueryFromPinnedView(
      view,
      own.dataSourceQueryId,
    );
    if (own.workspace?.entry) {
      const entry = await resolveWorkspaceEntry(view, own, url(), queryGateway);
      if (entry) {
        const offered = entry.options.find(
          (option) => option.recordId === entry.selected,
        );
        return !entry.invalid && offered
          ? { companyId: offered.recordId, label: offered.label }
          : null;
      }
    }
    if (query?.legalEntityScope) {
      const ids = url().searchParams.getAll(
        query.legalEntityScope.operand.parameterId,
      );
      const companyId = ids[0];
      const policy = landing?.workspace?.entry;
      if (
        ids.length !== 1 ||
        !companyId ||
        !policy ||
        (await queryGateway.previewEligibility(
          view,
          query.queryId,
          companyId,
        )) !== 'eligible'
      )
        return null;
      const companies = await workspaceList(
        view,
        queryGateway,
        policy.companyQueryId,
        null,
      );
      const row = companies.find(
        (r) =>
          r.recordId === companyId &&
          r.values[policy.companyStateFieldId] === policy.activeStateId,
      );
      const label = row?.values[policy.companyNameFieldId];
      return typeof label === 'string' && label.trim()
        ? { companyId, label }
        : null;
    }
  }
  if (!landing?.launcher || !landing.workspace?.entry) return null;
  return (await settle(landing)) ?? null;
}

// The record template library panel: authoring and publication controls
// for a declared template binding, rendered only through SurfaceRuntime.
const recordTemplatePanel = (() => {
  const h = escapeHtml;

  type Choices = ReadonlyMap<
    string,
    readonly { value: string; label: string }[]
  >;
  type Form = Readonly<Record<string, string>>;
  const hidden = (name: string, value: string | number) =>
    `<input type="hidden" name="${h(name)}" value="${h(String(value))}">`;
  const button = (value: string, caption: string) =>
    `<button name="templateAction" value="${value}">${caption}</button>`;
  const option = (value: string, label: string, selected: boolean) =>
    `<option value="${h(value)}"${selected ? ' selected' : ''}>${h(label)}</option>`;
  const key = () => 'm_' + randomUUID();
  function defaults(
    binding: RecordTemplateBinding,
    labels: Map<string, string>,
  ): RecordTemplateContent {
    return {
      version: 1,
      label: '',
      columns: binding.body.columns.map((c) => ({
        fieldId: c.fieldId,
        caption: labels.get(c.fieldId) ?? c.fieldId,
      })),
      members: [{ key: key(), kind: 'row', caption: '', cells: {} }],
    };
  }
  function parseForm(
    binding: RecordTemplateBinding,
    f: Form,
    options: Choices,
  ): RecordTemplateContent {
    const choices = binding.body.columns
      .flatMap((c, i) =>
        f['include' + i]
          ? [
              {
                fieldId: c.fieldId,
                caption: f['column' + i] ?? '',
                position: Number(f['position' + i]),
              },
            ]
          : [],
      )
      .sort((a, b) => a.position - b.position);
    const members = Array.from(
      { length: Math.min(100, Number(f.count) || 0) },
      (_, i) => {
        const prefix = 'row' + i + '_';
        const cells = Object.fromEntries(
          binding.body.columns.flatMap((col, j) => {
            const v = f[prefix + j];
            return v && choices.some((c) => c.fieldId === col.fieldId)
              ? [
                  [
                    col.fieldId,
                    col.fieldType === 'booleanFieldType' &&
                    (v === 'true' || v === 'false')
                      ? v === 'true'
                      : v,
                  ],
                ]
              : [];
          }),
        );
        return {
          key: f[prefix + 'key'],
          kind: f[prefix + 'kind'],
          caption: f[prefix + 'caption'],
          cells,
          ...(f[prefix + 'help']?.trim() && { help: f[prefix + 'help'] }),
          ...(f[prefix + 'kind'] === 'question' && {
            answer: {
              fieldId: f[prefix + 'answer'],
              required: f[prefix + 'required'] === 'on',
              ...(f[prefix + 'note'] && { noteFieldId: f[prefix + 'note'] }),
              choices: (options.get(f[prefix + 'answer'] ?? '') ?? []).flatMap(
                (o) => {
                  const name = prefix + o.value;
                  return f[name] === 'on'
                    ? [
                        {
                          id: o.value,
                          meaning: o.label,
                          requiresNote: f[name + '_note'] === 'on',
                          blocksTransition: f[name + '_block'] === 'on',
                        },
                      ]
                    : [];
                },
              ),
            },
          }),
          ...(f[prefix + 'source'] || f[prefix + 'parent']
            ? {
                source: {
                  rowId: f[prefix + 'source'],
                  parentId: f[prefix + 'parent'],
                },
              }
            : {}),
        };
      },
    );
    return RecordTemplateContentSchema.parse({
      version: 1,
      label: f.label,
      columns: choices.map(({ fieldId, caption }) => ({ fieldId, caption })),
      members,
    });
  }
  function editor(
    binding: RecordTemplateBinding,
    content: RecordTemplateContent,
    templateId: string,
    predecessor: number,
    labels: Map<string, string>,
    options: Choices,
  ) {
    const fields = binding.body.columns.map((c, i) => {
      const index = content.columns.findIndex((v) => v.fieldId === c.fieldId);
      return `<label><input name="include${i}" type="checkbox"${index >= 0 ? ' checked' : ''}>${h(labels.get(c.fieldId) ?? c.fieldId)}</label><label>Caption <input name="column${i}" value="${h(content.columns[index]?.caption ?? labels.get(c.fieldId) ?? '')}" maxlength="120"></label><label>Position <input name="position${i}" type="number" min="1" max="24" value="${index >= 0 ? index + 1 : i + 1}"></label>`;
    });
    const members = content.members.map((m, i) => {
      const prefix = 'row' + i + '_';
      const answerFields = binding.body.columns
        .map((c) =>
          option(
            c.fieldId,
            labels.get(c.fieldId) ?? c.fieldId,
            m.answer?.fieldId === c.fieldId,
          ),
        )
        .join('');
      const noteFields = binding.body.columns
        .filter((c) => c.fieldType === 'textFieldType')
        .map((c) =>
          option(
            c.fieldId,
            labels.get(c.fieldId) ?? c.fieldId,
            m.answer?.noteFieldId === c.fieldId,
          ),
        )
        .join('');
      const choiceRules = binding.body.columns
        .flatMap((c) =>
          (options.get(c.fieldId) ?? []).map((o) => {
            const name = prefix + o.value,
              rule = m.answer?.choices.find((r) => r.id === o.value);
            return `<fieldset><legend>${h(labels.get(c.fieldId) ?? 'Answer')} · ${h(o.label)}</legend><label><input type="checkbox" name="${h(name)}"${rule ? ' checked' : ''}>Allow this choice</label><label><input type="checkbox" name="${h(name)}_note"${rule?.requiresNote ? ' checked' : ''}>Require a note</label><label><input type="checkbox" name="${h(name)}_block"${rule?.blocksTransition ? ' checked' : ''}>Block completion</label></fieldset>`;
          }),
        )
        .join('');
      const answer = `<details${m.answer ? ' open' : ''}><summary>Question settings</summary><label>Answer field <select name="${prefix}answer">${answerFields}</select></label><label><input type="checkbox" name="${prefix}required"${m.answer?.required ? ' checked' : ''}>Answer required for completion</label><label>Note field <select name="${prefix}note"><option value="">None</option>${noteFields}</select></label>${choiceRules}</details>`;
      return `<fieldset><legend>Item ${i + 1}</legend>${hidden(prefix + 'key', m.key)}<label>Kind <select name="${prefix}kind">${['question', 'row', 'section', 'instruction', 'member'].map((k) => option(k, k, k === m.kind)).join('')}</select></label><label>Caption <input name="${prefix}caption" value="${h(m.caption)}" required maxlength="500"></label><label>Help <input name="${prefix}help" maxlength="1000" value="${h(m.help ?? '')}"></label>${answer}${binding.body.columns.map((c, j) => (c.copyEligible ? `<label>${h(labels.get(c.fieldId) ?? c.fieldId)} default <input name="${prefix + j}" value="${h(String(m.cells[c.fieldId] ?? ''))}"></label>` : '')).join('')}<details><summary>Copy chosen values of a saved row</summary><label>Source record ID <input name="${prefix}parent" value="${h(m.source?.parentId ?? '')}"></label><label>Source line ID <input name="${prefix}source" value="${h(m.source?.rowId ?? '')}"></label></details></fieldset>`;
    });
    return `<form method="post">${hidden('templateId', templateId)}${hidden('predecessor', predecessor)}${hidden('count', members.length)}<label>Template name <input name="label" value="${h(content.label)}" required maxlength="120"></label><fieldset><legend>Columns</legend>${fields.join('')}</fieldset>${members.join('')}${members.length < 100 ? button('append', 'Add item') : ''}${button('review', 'Preview publication')}</form>`;
  }
  async function templateLibraryPanel(
    view: RuntimeViewContract.RequestRuntimeView,
    library: RecordTemplateLibrary,
    target: TemplateLibraryTarget,
    binding: RecordTemplateBinding,
    labels: Map<string, string>,
    options: Choices,
    f?: Form,
    draft?: (
      binding: RecordTemplateBinding,
      request: string,
    ) => Promise<RecordTemplateContent>,
  ) {
    const header = '<section class="panel"><h2>Templates</h2>';
    const history = await library.history(view, target);
    if (f?.templateAction === 'draftContent' && draft) {
      await library.requireAuthor(view, target);
      return (
        header +
        editor(
          binding,
          await draft(binding, f.request ?? ''),
          '',
          0,
          labels,
          options,
        ) +
        '</section>'
      );
    }
    let feedback = '';
    if (f?.templateAction === 'publish') {
      const published = await library.publish(
        view,
        f.reviewId ?? '',
        f.digest ?? '',
      );
      feedback = `<p role="status">Published revision ${published.number}.</p>`;
    } else if (f?.templateAction === 'reviewAssignment') {
      const ctx = f.context ?? '';
      const revision = history.find(
        (r) => !r.retired && r.revisionId === f.revisionId,
      );
      if (!revision) throw new Error('Choose a published revision.');
      const version = await library.assignmentVersion(view, target, ctx);
      const selector = binding.body.context;
      const label =
        selector.kind === 'choice'
          ? options.get(selector.fieldId)?.find((o) => o.value === ctx)?.label
          : selector.kind === 'wholeType'
            ? 'Entire record type'
            : ctx;
      return (
        header +
        `<p>Assign ${h(revision.content.label)}, revision ${revision.number}, to ${h(label ?? ctx)}.</p><form method="post">${hidden('revisionId', revision.revisionId)}${hidden('context', ctx)}${hidden('expectedVersion', version)}${button('assign', 'Confirm assignment')}</form></section>`
      );
    } else if (f?.templateAction === 'assign') {
      const version = await library.assign(
        view,
        target,
        f.context ?? '',
        Number(f.expectedVersion),
        f.revisionId ?? '',
      );
      feedback = `<p role="status">Assigned revision. Assignment version ${version}.</p>`;
    } else if (f?.templateAction === 'retire') {
      await library.retire(view, f.templateId ?? '', Number(f.predecessor));
      feedback = '<p role="status">Retired template.</p>';
    }
    const current = feedback ? await library.history(view, target) : history;
    if (f?.templateAction === 'review' || f?.templateAction === 'append') {
      const content = parseForm(binding, f, options);
      const id = f.templateId ?? '',
        previous = Number(f.predecessor);
      if (f.templateAction === 'append') {
        if (content.members.length < 100)
          content.members.push({
            key: key(),
            kind: 'row',
            caption: '',
            cells: {},
          });
        return (
          header +
          editor(binding, content, id, previous, labels, options) +
          '</section>'
        );
      }
      const reviewed = await library.review(
        view,
        target,
        id || null,
        previous,
        content,
      );
      return (
        header +
        `<h3>Review ${h(content.label)}</h3><p>People with template-read access in this company can see these defaults.</p><ol>${content.members.map((m) => `<li>${h(m.caption)} ${h(m.help ?? '')} ${m.answer ? h((m.answer.required ? 'Required answer · ' : 'Optional answer · ') + (labels.get(m.answer.fieldId) ?? m.answer.fieldId) + ' ' + m.answer.choices.map((o) => o.meaning + (o.requiresNote ? ' (note required)' : '') + (o.blocksTransition ? ' (blocks completion)' : '')).join(', ')) : ''} ${content.columns.map((c) => (Object.hasOwn(m.cells, c.fieldId) ? h(c.caption + ' ' + String(m.cells[c.fieldId])) : '')).join(' ')}</li>`).join('')}</ol><form method="post">${hidden('reviewId', reviewed.reviewId)}${hidden('digest', reviewed.digest)}${button('publish', 'Publish reviewed revision')}</form><details><summary>Edit draft</summary>${editor(binding, content, id, previous, labels, options)}</details></section>`
      );
    }
    const latest = new Map<string, RecordTemplateRevision>();
    for (const r of current)
      if (!latest.has(r.templateId)) latest.set(r.templateId, r);
    const active = Array.from(latest.values()).filter((r) => !r.retired);
    const chosen =
      f?.templateAction === 'edit'
        ? active.find((r) => r.templateId === f.templateId)
        : undefined;
    const controls = Array.from(latest.values())
      .map(
        (r) =>
          `<li>${h(r.content.label)} · revision ${r.number}${r.retired ? ' · Retired' : `<form method="post">${hidden('templateId', r.templateId)}${hidden('predecessor', r.number)}${button('edit', 'Draft successor')}${button('retire', 'Retire')}</form>`}</li>`,
      )
      .join('');
    const revisions = current.filter((r) => !r.retired);
    const assign = revisions.length
      ? `<form method="post"><label>Published revision <select name="revisionId">${revisions.map((r) => option(r.revisionId, r.content.label + ' · ' + r.number, false)).join('')}</select></label>${binding.body.context.kind === 'wholeType' ? hidden('context', 'wholeType') : binding.body.context.kind === 'choice' ? `<label>Context <select name="context">${(options.get(binding.body.context.fieldId) ?? []).map((o) => option(o.value, o.label, false)).join('')}</select></label>` : '<label>Linked context record ID <input name="context" required></label>'}${button('reviewAssignment', 'Review assignment')}</form>`
      : '';
    return (
      header +
      (draft
        ? '<form method="post"><label>Describe a template <textarea name="request" required maxlength="4000"></textarea></label>' +
          button('draftContent', 'Draft from description') +
          '</form>'
        : '') +
      feedback +
      '<ul>' +
      controls +
      '</ul>' +
      assign +
      editor(
        binding,
        chosen?.content ?? defaults(binding, labels),
        chosen?.templateId ?? '',
        chosen?.number ?? 0,
        labels,
        options,
      ) +
      '</section>'
    );
  }
  return { templateLibraryPanel };
})();
export const templateLibraryPanel = recordTemplatePanel.templateLibraryPanel;

// X17-DISPATCH-S3: the job's Hold resources Task. It lives in SurfaceRuntime,
// like the hosted card actions, so no second surface authority renders it.
type BookingSetSlot = Extract<TimelineSource, { kind: 'bookingSlot' }>;
function bookingSetDeclarations(
  view: RuntimeViewContract.RequestRuntimeView,
  entity: string,
) {
  return parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((op) =>
    'booking' in op &&
    op.booking?.bindingVersion === 'booking.exactSet/v1' &&
    op.booking.ownerEntity === entity &&
    op.lifecycle === 'active'
      ? [{ op, b: op.booking }]
      : [],
  );
}
type BookingSetDeclaration = ReturnType<typeof bookingSetDeclarations>[number];
const setHidden = (name: string, value: string) =>
  `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`;
const setButton = (name: string, value: string, label: string) =>
  `<button name="${escapeHtml(name)}" value="${escapeHtml(value)}">${escapeHtml(label)}</button>`;
async function currentGroups(
  view: RuntimeViewContract.RequestRuntimeView,
  label: string,
  queryId: string,
  recordId: string,
  company: string,
  gateways: SurfaceRuntimeGateways,
) {
  const query = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!query || !('readModel' in query) || !query.readModel?.resultFields.usage)
    throw new Error('Booking detail is unavailable.');
  const scope = query.legalEntityScope;
  const result = await gateways.queryGateway.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId,
    arguments: {
      recordId,
      ...(scope && {
        [scope.operand.parameterId]:
          scope.cardinality === 'exactlyOne' ? company : [company],
      }),
      usage: { from: '0001-01-01T00:00:00Z', until: '9999-12-30T00:00:00Z' },
    },
  });
  const row = result.records[0];
  if (result.outcome !== 'exact' || !row || row.archived)
    throw new Error(label + ' is unavailable.');
  const usage = exactOwnerUsage.parse(
    row.values[query.readModel.resultFields.usage],
  );
  if (usage.ownerScope.companyId !== company)
    throw new Error(label + ' is unavailable in the selected company.');
  const groups = new Map<string, SavedBooking[]>();
  for (const raw of usage.bookings) {
    const parsed = savedBooking.safeParse(raw);
    if (!parsed.success) continue;
    const member = parsed.data,
      group = groups.get(member.groupId) ?? [];
    group.push(member);
    groups.set(member.groupId, group);
  }
  return groups;
}
const samePin = (a: SavedBooking['set'], b: SavedBooking['set']) =>
  a.id === b.id &&
  a.revision === b.revision &&
  a.ownerEntity === b.ownerEntity &&
  a.slots.length === b.slots.length &&
  a.slots.every((slot, i) => b.slots[i] === slot);
// Confirm and Cancel follow the set pinned at Hold, even after a release
// revises the declaration; each pinned slot still needs its member operation.
function canChange(d: BookingSetDeclaration, ms: SavedBooking[], verb: string) {
  const pin = ms[0]?.set;
  return (
    pin !== undefined &&
    pin.id === d.b.setId &&
    pin.ownerEntity === d.b.ownerEntity &&
    ms.length === pin.slots.length &&
    ms.every((m) => samePin(m.set, pin)) &&
    pin.slots.every(
      (slot) => d.b.slots.includes(slot) && ms.some((m) => m.slotId === slot),
    ) &&
    ms.every((m) =>
      verb === 'confirm'
        ? m.state === 'hold'
        : ['hold', 'confirmed'].includes(m.state),
    )
  );
}
/** The posted values of a move's own argument fields, or none. */
export function linkedMoveArguments(
  values: Readonly<Record<string, RuntimeViewContract.ImmutableJsonValue>>,
  fields: readonly { readonly fieldId: string }[],
):
  Readonly<Record<string, RuntimeViewContract.ImmutableJsonValue>> | undefined {
  const picked = Object.fromEntries(
    fields.flatMap((field) =>
      Object.hasOwn(values, field.fieldId)
        ? [[field.fieldId, values[field.fieldId]!] as const]
        : [],
    ),
  );
  return Object.keys(picked).length ? Object.freeze(picked) : undefined;
}

function askedControl(field: AskedField, value: string): string {
  const name = ` name="${escapeHtml(askedName(field))}"`;
  const choices =
    field.kind === 'booleanFieldType'
      ? [
          { id: 'true', label: 'Yes' },
          { id: 'false', label: 'No' },
        ]
      : field.options;
  if (field.kind === 'booleanFieldType' || field.kind === 'enumFieldType')
    return `<select${name}><option value=""></option>${choices.map(({ id, label }) => `<option value="${escapeHtml(id)}"${id === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select>`;
  return `<input${name} type="${field.kind === 'dateFieldType' ? 'date' : 'text'}" value="${escapeHtml(value)}" autocomplete="off">`;
}

/** The form alone: under a refusal, or on a page of its own. */
export function moveQuestions(
  fields: readonly AskedField[],
  operation: { readonly operationId: string; readonly label: string },
  submission: AskedSubmission,
  action: string,
): string {
  const hidden = {
    operationId: operation.operationId,
    recordId: submission.recordId ?? '',
    expectedRevision: submission.expectedRevision ?? '',
    idempotencyKey: submission.idempotencyKey ?? '',
    [MOVE_ASKED]: 'yes',
  };
  return `<form method="post" action="${escapeHtml(action)}" data-move-asks>${Object.entries(
    hidden,
  )
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`,
    )
    .join(
      '',
    )}<div class="form-fields">${fields.map((field) => `<div class="form-field"><label><span>${escapeHtml(field.label)}</span>${askedControl(field, submission[askedName(field)] ?? '')}</label></div>`).join('')}</div><button class="primary-action" type="submit">Review ${escapeHtml(operation.label)}</button><a class="secondary-action" href="${escapeHtml(action)}">Back to record</a></form>`;
}

/** The note a late hand-over or return needs, beside its time. */
const WHEN_NOTE = 'bookingWhenNote';
/** DELIVER-UNIT-1: the time a refused confirmation carried, to read it again. */
function statedIn(steps: unknown): StatedMoment | undefined {
  return ReviewedLinkedSteps.safeParse(steps).data?.flatMap((step) =>
    'stated' in step && step.stated ? [step.stated] : [],
  )[0];
}
/** The zone the time was asked in, and the button that only reads it. */
const WHEN_ZONE = 'bookingWhenZone';
const WHEN_USE = 'bookingWhenUse';
const STATED_TIME = [WHEN_AT, WHEN_OFFSET, WHEN_NOTE, WHEN_ZONE, WHEN_USE];
interface AskedTime {
  readonly operation: 'start' | 'return';
  readonly zone: string | null;
  readonly at: string;
  readonly offset: string;
  readonly note: string;
  readonly lateDays: number | null;
  readonly problem: string;
}

/** What the page posted, without the time, a confirmation or an approval. */
/** BILLED-STANDS-1: what a person said about the rest, as the page posted it. */
const typedRestOf = (submission: SurfaceRuntimeSubmission) =>
  billedRestYes({
    seen: submission[REST_SEEN_FIELD],
    reason: submission[REST_REASON_FIELD],
  });
function restQuestion(
  label: string,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  rest: Extract<RestAsked, { status: 'open' }>,
): string {
  const { pathname, search } = new URL(
    requestUrl,
    'http://surface-runtime.local',
  );
  const kept = Object.entries(submission)
    .filter(([key]) => key !== REST_REASON_FIELD && key !== REST_SEEN_FIELD)
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return `<main data-billed-rest><h1>${escapeHtml(label)}</h1><p>${escapeHtml(BILLED_STANDS.rest(rest.lines))}</p><p>Bill the rest first, or say why it never will be. The reason is kept with your name.</p><form method="post" action="${escapeHtml(pathname + search)}">${kept}<input type="hidden" name="${REST_SEEN_FIELD}" value="${escapeHtml(rest.seen)}"><label class="field">${escapeHtml(BILLED_STANDS.restAsk)}<input type="text" name="${REST_REASON_FIELD}" maxlength="${String(REST_REASON_LENGTH)}" required value="${escapeHtml(submission[REST_REASON_FIELD] ?? '')}"></label><button type="submit">Go on</button></form></main>`;
}

const withoutStatedTime = (submission: SurfaceRuntimeSubmission) =>
  Object.fromEntries(
    Object.entries(submission).filter(
      ([key]) =>
        ![
          'confirmationGrant',
          'confirmed',
          ASK_APPROVAL_FIELD,
          ...STATED_TIME,
        ].includes(key),
    ),
  );

const moveArgumentsOf = (input: SurfaceOperationInput) =>
  typeof input.arguments === 'object' &&
  input.arguments !== null &&
  !Array.isArray(input.arguments)
    ? (input.arguments as Readonly<
        Record<string, RuntimeViewContract.ImmutableJsonValue>
      >)
    : undefined;

/**
 * DELIVER-UNIT-1: whether the time on the page is not the one this yes was
 * read with: `typed`, or `asked` when the person only wants it read. Null:
 * confirm what was reviewed.
 */
function unreviewedTime(
  submission: SurfaceRuntimeSubmission,
  steps: unknown,
): 'typed' | 'asked' | null {
  if (submission[WHEN_USE] !== undefined) return 'asked';
  if (submission[WHEN_AT] === undefined) return null;
  const stated = statedIn(steps);
  const note = (submission[WHEN_NOTE] ?? '').trim();
  const read = resolveWhen(
    submission[WHEN_AT].trim(),
    (submission[WHEN_OFFSET] ?? '').trim(),
    submission[WHEN_ZONE] || null,
  );
  const same =
    read.kind === 'empty'
      ? !stated && !note
      : read.kind === 'value' &&
        stated !== undefined &&
        Date.parse(stated.at) === Date.parse(read.instant) &&
        (stated.reason ?? '') === note;
  return same ? null : 'typed';
}

/**
 * The real time of the units an action hands over or takes back, asked as on
 * the booking's own button. Its own button only reads the review again.
 */
function statedTimeFields(when: AskedTime): string {
  const back =
    when.lateDays === 0
      ? 'An earlier time of today can be recorded, no earlier day.'
      : `A time up to ${String(when.lateDays)} ${when.lateDays === 1 ? 'day' : 'days'} back can be recorded.`;
  return `<div data-stated-time>${renderWhenInput(when.operation, when, when.zone, when.problem, when.problem !== '')}<small class="form-hint">${escapeHtml(back)}</small><label class="field">Note<input type="text" name="${WHEN_NOTE}" maxlength="1000" value="${escapeHtml(when.note)}"></label><input type="hidden" name="${WHEN_ZONE}" value="${escapeHtml(when.zone ?? '')}"><button class="secondary-action" type="submit" name="${WHEN_USE}" value="yes">Use this time</button></div>`;
}

/** The same alone, where there is nothing to confirm yet. */
function statedTimeForm(
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  when: AskedTime,
): string {
  const { pathname, search } = new URL(
    requestUrl,
    'http://surface-runtime.local',
  );
  const kept = Object.entries(withoutStatedTime(submission))
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return `<form method="post" action="${escapeHtml(pathname + search)}">${kept}${statedTimeFields(when)}</form>`;
}

/** B's block: a titled list, or nothing when no run names this record. */
export function renderLinkedStepRuns(lines: readonly string[]): string {
  if (lines.length === 0) return '';
  return `<section class="linked-step-runs" data-linked-step-runs aria-label="Linked steps"><h2>Linked steps</h2><ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></section>`;
}

const LEFT_UNDONE: Readonly<Record<string, 'bill' | 'take' | undefined>> = {
  billLines: 'bill',
  makeSlip: 'take',
};

/** STEPS-2: the other actions from the same stage to the same one that do not do
 * this step and that this person may press, with what else they leave undone. */
async function actionsWithout(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'operationGateway'>,
  company: string,
  catalog: readonly RegisteredOperationDefinition[],
  pressed: string,
  step: string,
  /** The pressed action's own steps that bill, or that make a slip. */
  others: readonly {
    readonly operationId: string;
    readonly leaves: 'bill' | 'take';
  }[],
): Promise<
  readonly { readonly label: string; readonly leaves?: 'bill' | 'take' }[]
> {
  const own = catalog.find(({ operationId }) => operationId === pressed);
  if (own?.effect.kind !== 'transitionStateEffect') return [];
  const { entity, fromStateId, toStateId } = own.effect;
  const found = [];
  for (const op of catalog) {
    if (
      op.operationId === pressed ||
      op.lifecycle !== 'active' ||
      op.confirmation !== 'humanRequired' ||
      op.effect.kind !== 'transitionStateEffect' ||
      op.effect.entity.targetId !== entity.targetId ||
      op.effect.fromStateId !== fromStateId ||
      op.effect.toStateId !== toStateId ||
      !op.label
    )
      continue;
    const does = new Set(
      op.effect.linkedSteps?.map(({ operationId }) => operationId),
    );
    const may =
      !does.has(step) &&
      (await gateways.operationGateway
        .previewTaskEligibility(view, [op.operationId], company)
        .catch(() => null)) === 'eligible';
    if (!may) continue;
    const left = others.find(
      ({ operationId }) => operationId !== step && !does.has(operationId),
    );
    found.push({ label: op.label, ...(left ? { leaves: left.leaves } : {}) });
  }
  return found;
}

/** The number of an issued record, through the reader's own right, or null. */
async function issuedNumber(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway'>,
  entityId: string,
  recordId: string,
  company: string,
): Promise<string | null> {
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const binding = 'openItem' in operation ? operation.openItem : undefined;
    if (!isOpenItemIssue(binding) || binding.item.entityId !== entityId)
      continue;
    const read = registeredSemanticQueryFromPinnedView(
      view,
      operation.readBackQueryId,
    );
    const scope = read?.legalEntityScope;
    if (!read) return null;
    const number = await gateways.queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: read.queryId,
        arguments: {
          recordId,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      })
      .then((result) => result.records[0]?.values[binding.item.numberFieldId])
      .catch(() => null);
    return typeof number === 'string' && number ? number : null;
  }
  return null;
}

/** STEPS-2: how to undo what this record's own presses posted. A read that
 * fails shows nothing: it is advice, not a figure. */
async function stepUndoSection(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  record: SemanticRecordDto,
  company: string,
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway' | 'operationGateway'>,
): Promise<string> {
  const postings = await gateways.operationGateway
    .readStepPostings(view, record.entityId, record.recordId)
    .catch(() => []);
  if (!postings.length) return '';
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const named = [];
  for (const { operationId, posted } of postings) {
    const records = [];
    for (const { kind, entityId, recordId } of posted)
      records.push({
        kind,
        type: recordTypeLabel(view, entityId),
        // An invoice is known by its number; a drafted one often has no name.
        name:
          (kind === 'issued'
            ? await issuedNumber(view, gateways, entityId, recordId, company)
            : null) ??
          (await recordDisplayName(
            view,
            surfaces,
            gateways,
            entityId,
            recordId,
            company,
          )),
      });
    named.push({
      action:
        catalog.find((op) => op.operationId === operationId)?.label ??
        'This action',
      takenBackBy: catalog.find(
        ({ effect, lifecycle }) =>
          lifecycle === 'active' &&
          effect.kind === 'transitionStateEffect' &&
          effect.linkedSteps?.some(
            (step) =>
              step.acts === 'takeBack' && step.operationId === operationId,
          ),
      )?.label,
      posted: records,
    });
  }
  return stepUndoHtml(named);
}

/**
 * LINKED-STEP S1 (note §7, owner ruling "recorded and shown on both
 * records"): the generic block a record shows when some move's linked step
 * lands on its type -- which record's move handed over, who, and when. Each
 * linkable operation's runs are read through `linked_step_runs_for`, which
 * the definer authorises by this record's own read; a refused read shows
 * nothing. Any record type, any linked step: no rental wiring.
 */
export async function linkedStepRunsSection(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  entityId: string,
  recordId: string,
  company: string,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'queryGateway' | 'operationGateway' | 'pressTold'
  >,
): Promise<string> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  // Read only where a run is told: most pages have none (SPEED-1 page budget).
  let read: Promise<string | null> | undefined;
  const zoneOf = () =>
    (read ??= Promise.resolve(
      gateways.pressTold?.zoneOf(view, company) ?? null,
    ));
  const undone = await takenBackSection(
    view,
    catalog,
    entityId,
    recordId,
    gateways,
    zoneOf,
  );
  const steps = new Map<string, string>();
  for (const op of catalog)
    if (
      op.effect.kind === 'transitionStateEffect' &&
      'linkedSteps' in op.effect
    )
      for (const step of (op.effect.linkedSteps ?? []) as readonly {
        operationId: string;
        targetEntityId: string;
        operationKind?: 'move' | 'action';
      }[])
        // LINKED-STEP-MOVE: a move step's run is B's own move in B's
        // history (its child invocation), not a line here.
        if (
          step.targetEntityId === entityId &&
          step.operationKind === undefined
        )
          steps.set(step.operationId, step.targetEntityId);
  if (steps.size === 0) return undone;
  const typeLabel = (id: string) => {
    const surface = surfaces.find((candidate) => {
      try {
        return (
          readCompiledSurfaceDataBinding(view, candidate).query
            .sourceEntityId === id
        );
      } catch {
        return false;
      }
    });
    return surface ? entityLabel(surface) : 'Record';
  };
  const lines: string[] = [];
  for (const operationId of steps.keys()) {
    let runs: Awaited<
      ReturnType<
        SurfaceRuntimeGateways['operationGateway']['readLinkedStepRuns']
      >
    >;
    try {
      runs = await gateways.operationGateway.readLinkedStepRuns(
        view,
        operationId,
        recordId,
      );
    } catch {
      continue;
    }
    for (const run of runs) {
      const move = catalog.find((op) => op.operationId === run.aOperation);
      const source =
        move && move.effect.kind === 'transitionStateEffect'
          ? move.effect.entity.targetId
          : null;
      const name = source
        ? await recordDisplayName(
            view,
            surfaces,
            gateways,
            source,
            run.aRecord,
            company,
          )
        : null;
      const type = source ? typeLabel(source) : 'Record';
      lines.push(
        linkedStepRunLine(
          run,
          name ? `${type} ${name}` : `a ${type.toLowerCase()} you cannot see`,
          move && 'label' in move && typeof move.label === 'string'
            ? move.label
            : 'moved',
          await zoneOf(),
        ),
      );
    }
  }
  return renderLinkedStepRuns(lines) + undone;
}

/**
 * HIRE-CORRECT-1: the record whose own move handed something over or returned
 * it says so when that was taken back afterwards: its stage does not go back
 * by itself. Read under the linked record's own read; a refused read says
 * nothing.
 */
async function takenBackSection(
  view: RuntimeViewContract.RequestRuntimeView,
  catalog: ReturnType<typeof parsePinnedOperationCatalog>,
  entityId: string,
  recordId: string,
  gateways: Pick<SurfaceRuntimeGateways, 'operationGateway'>,
  zoneOf: () => Promise<string | null>,
): Promise<string> {
  const steps = catalog.flatMap((op) =>
    op.effect.kind === 'transitionStateEffect' &&
    op.effect.entity.targetId === entityId
      ? (op.effect.linkedSteps ?? []).filter(
          (step) => step.operationKind === undefined && step.relationId,
        )
      : [],
  );
  try {
    const undone: string[] = [];
    for (const { operationId, relationId } of new Map(
      steps.map((step) => [`${step.operationId} ${step.relationId!}`, step]),
    ).values())
      for (const run of await gateways.operationGateway.readLinkedStepRuns(
        view as never,
        operationId,
        recordId,
        relationId!,
      ))
        if (run.takenBackAt)
          undone.push(
            `The ${run.outcome === 'returned' ? 'return' : 'hand-over'} this recorded was taken back at ${companyMomentWords(run.takenBackAt, await zoneOf())}: it never happened. The stage of this record did not go back with it; move it yourself where that no longer fits.`,
          );
    return undone.length
      ? `<section class="panel" data-linked-step-taken-back>${undone.map((line) => `<p role="note">${escapeHtml(line)}</p>`).join('')}</section>`
      : '';
  } catch {
    return '';
  }
}

async function bookingSetActions(
  view: RuntimeViewContract.RequestRuntimeView,
  label: string,
  entity: string,
  recordId: string,
  company: string,
  gateways: SurfaceRuntimeGateways,
) {
  const eligible = await Promise.all(
    bookingSetDeclarations(view, entity).map(async (d) =>
      d.b.usageQueryId &&
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [d.op.operationId, ...d.b.memberOperations],
        company,
      )) === 'eligible'
        ? d
        : null,
    ),
  );
  const reads = new Map<string, Promise<Map<string, SavedBooking[]> | null>>();
  const forms = [];
  for (const d of eligible) {
    if (!d || !d.b.usageQueryId) continue;
    const action = setButton(
      'bookingSet',
      d.op.operationId,
      d.op.label ?? d.b.operation,
    );
    if (!reads.has(d.b.usageQueryId))
      reads.set(
        d.b.usageQueryId,
        currentGroups(
          view,
          label,
          d.b.usageQueryId,
          recordId,
          company,
          gateways,
        ).catch(() => null),
      );
    // X17-S4 amendment 6: every verb, Hold included, is offered only when the
    // usage read (See {Owner} bookings) succeeds, because the Task reads it.
    const groups = await reads.get(d.b.usageQueryId)!;
    if (!groups) continue;
    if (d.b.operation === 'hold') {
      if (d.b.availabilityQueries)
        forms.push('<form method="post">' + action + '</form>');
      continue;
    }
    for (const [groupId, members] of groups) {
      if (canChange(d, members, d.b.operation))
        forms.push(
          '<form method="post">' +
            setHidden('groupId', groupId) +
            action +
            '</form>',
        );
    }
  }
  return forms.join('');
}
function sourcesFor(
  surfaces: readonly CompiledSurfaceDefinition[],
  d: BookingSetDeclaration,
  slots: readonly string[],
) {
  for (const surface of surfaces) {
    const body = surface.calendarResourceRows?.body;
    if (body?.entityId !== d.b.ownerEntity) continue;
    const sources = slots.map((id) =>
      body.sources.find(
        (source): source is BookingSetSlot =>
          source.kind === 'bookingSlot' && source.slotId === id,
      ),
    );
    if (sources.every((s): s is BookingSetSlot => s !== undefined))
      return { sources, body };
  }
  throw new Error('The resource choices are unavailable.');
}
async function bookingSetTask(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  label: string,
  entity: string,
  recordId: string,
  company: string,
  s: SurfaceRuntimeSubmission,
  gateways: SurfaceRuntimeGateways,
) {
  const choices = bookingSetDeclarations(view, entity);
  const d = choices.find((item) => item.op.operationId === s.bookingSet);
  if (
    !d ||
    (await gateways.operationGateway.previewTaskEligibility(
      view,
      [d.op.operationId, ...d.b.memberOperations],
      company,
    )) !== 'eligible'
  )
    throw new Error('This action is unavailable.');
  if (!d.b.usageQueryId) throw new Error('Booking detail is unavailable.');
  const readGroups = () =>
    currentGroups(view, label, d.b.usageQueryId!, recordId, company, gateways);
  const groups = await readGroups();
  const current = groups.get(s.groupId ?? '');
  // Confirm and Cancel show the positions pinned at Hold, not the current declaration.
  const { sources, body } = sourcesFor(
    surfaces,
    d,
    d.b.operation === 'hold' || !current ? d.b.slots : current[0]!.set.slots,
  );
  const memberOperation = (slotId: string) => {
    const id = d.b.memberOperations[d.b.slots.indexOf(slotId)];
    if (!id) throw new Error('This action is unavailable.');
    return id;
  };
  const get = async (
    queryId: string,
    extra: Record<string, string | Record<string, string>> = {},
  ) => {
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const res = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
        ...extra,
      },
    });
    if (res.outcome !== 'exact' || !res.records[0] || res.records[0].archived)
      throw new Error(label + ' is unavailable.');
    return res.records[0];
  };
  const owner = await get(body.getQueryId);
  const title = d.op.label ?? 'Reserve resources';
  const base = setHidden('bookingSet', d.op.operationId);
  let message = '',
    review = '';
  if (s.confirmationGrant && s.prepared && s.idempotencyKey) {
    const args = (
      d.b.operation === 'hold' ? ExactSetHoldInput : ExactSetChangeInput
    ).parse(JSON.parse(s.prepared));
    // BOOKING-SLOT-UI-3: a member's state limit refuses the set in plain
    // words, naming the member's role and its allowed states (never the root's).
    const limitRefusal = (error: unknown) => {
      if (refusalCode(error, 'booking') !== 'booking.ownerStateNotAllowed')
        throw error;
      const limit = allowedStates(view, d.op.operationId);
      const slotId = limit?.slotIds.length === 1 ? limit.slotIds[0] : undefined;
      return bookingRefusal(
        'booking.ownerStateNotAllowed',
        d.b.operation,
        {
          unit: '',
          owner: label,
          role:
            sources.find((source) => source.slotId === slotId)?.roleLabel ??
            title,
          zone: null,
          pinnedDeadline: null,
          verb: d.b.operation,
          states: limit?.words ?? null,
        },
        Date.now(),
      )!.sentence;
    };
    let refusedSentence: string | null = null;
    const answer = await gateways.operationGateway
      .invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: d.op.operationId,
          input: {
            recordId,
            expectedRevision: Number(s.expectedRevision),
            arguments: args,
          },
          idempotencyKey: s.idempotencyKey,
          confirmationGrant: s.confirmationGrant,
        },
        gateways.operationMediation.issueInvocation(view, 'UI', company),
      )
      .catch((error: unknown) => {
        refusedSentence = limitRefusal(error);
        return null;
      });
    if (answer?.outcome === 'succeeded') {
      const receipt = answer.capabilityResult;
      const groupId =
        receipt && typeof receipt === 'object' && 'groupId' in receipt
          ? receipt.groupId
          : null;
      const fresh = await readGroups();
      const committed =
        (typeof groupId === 'string' ? fresh.get(groupId) : undefined)?.flatMap(
          (r) => {
            const source = sources.find((slot) => slot.slotId === r.slotId);
            return source
              ? [
                  '<li>' +
                    escapeHtml(source.roleLabel) +
                    ' · ' +
                    escapeHtml(r.agreed.start) +
                    ' – ' +
                    escapeHtml(r.agreed.end) +
                    ' · ' +
                    escapeHtml(r.state) +
                    '</li>',
                ]
              : [];
          },
        ) ?? [];
      return {
        title,
        html:
          '<p role="status">Resources ' +
          { hold: 'held', confirm: 'confirmed', cancel: 'cancelled' }[
            d.b.operation
          ] +
          '.</p><ul>' +
          committed.join('') +
          '</ul>',
      };
    }
    message =
      refusedSentence ??
      'No longer available. Review the current resources and hours.';
  }
  const pages = await Promise.all(
    sources.map(async (source, i) => {
      const query = registeredSemanticQueryFromPinnedView(
        view,
        source.windowQueryId,
      );
      const operand = query?.legalEntityScope?.operand.parameterId;
      const member = current?.find((m) => m.slotId === source.slotId);
      const resource = member?.resourceId ?? s['resource' + i];
      const ask = async (selection: { ids?: string[]; cursor?: string }) => {
        const res = await gateways.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: source.windowQueryId,
          arguments: {
            ...(operand && { [operand]: company }),
            resourceWindow: {
              company,
              ...(s.day && { date: s.day }),
              slots: [source.slotId],
              rows: 20,
              resourceLabel: source.resourceTitle.fieldId,
              ownerFields: [body.title.fieldId],
              filters: {},
              ...selection,
            },
          },
        });
        return res.resourceWindow;
      };
      const cursor = s['more' + i] ?? s['page' + i];
      let page = await ask(
        member ? { ids: [member.resourceId] } : cursor ? { cursor } : {},
      );
      if (page?.restart) page = await ask({});
      if (
        !page ||
        (member &&
          !page.resources.some((r) => r.recordId === member.resourceId))
      )
        throw new Error('Resource details are unavailable.');
      if (
        resource &&
        !member &&
        !page.resources.some((r) => r.recordId === resource)
      ) {
        const selected = await ask({ ids: [resource] });
        if (selected?.resources[0])
          page = {
            ...page,
            resources: [selected.resources[0], ...page.resources],
          };
      }
      return { source, page, resource, member, cursor };
    }),
  );
  const first = pages[0]!.page;
  if (
    pages.some(
      ({ page }) =>
        page.calendarId !== first.calendarId ||
        page.calendarVersion !== first.calendarVersion,
    )
  )
    throw new Error('The company calendar changed.');
  const list = pages
    .map(({ source, page, member, resource, cursor }, i) => {
      if (member)
        return `<li>${escapeHtml(source.roleLabel)} · ${escapeHtml(page.resources[0]?.label ?? 'Resource')} · ${escapeHtml(member.agreed.start)} – ${escapeHtml(member.agreed.end)} · ${escapeHtml(member.state)}</li>`;
      return `<fieldset><legend>${escapeHtml(source.roleLabel)}</legend><label>Resource <select name="resource${i}" required><option value="">Choose a resource</option>${page.resources.map((r) => `<option value="${escapeHtml(r.recordId)}"${resource === r.recordId ? ' selected' : ''}>${escapeHtml(r.label ?? r.recordId)}</option>`).join('')}</select></label>${cursor ? setHidden('page' + i, cursor) : ''}${page.cursor ? '<button formnovalidate name="more' + i + '" value="' + escapeHtml(page.cursor) + '">More resources</button>' : ''}${(
        ['start', 'end'] as const
      )
        .map((key) => {
          // No default hours: the first position's entry prefills the others.
          const value = s[key + i] ?? (i > 0 ? s[key + '0'] : undefined) ?? '';
          const offset = s[key + 'Offset' + i];
          const resolved = resolveTypedEntry(value, first.zone);
          const offsets =
            resolved.status === 'refused' && 'offsets' in resolved
              ? resolved.offsets
              : undefined;
          return (
            `<label>${key === 'start' ? 'Start' : 'End'} <input type="datetime-local" name="${key}${i}" value="${escapeHtml(value)}" required></label>` +
            (offsets
              ? `<label>Offset <select name="${key}Offset${i}" required><option value="">Choose an offset</option>${offsets.map((n) => `<option value="${n}"${String(n) === offset ? ' selected' : ''}>${escapeHtml(offsetLabel(n))}</option>`).join('')}</select></label>`
              : '')
          );
        })
        .join('')}</fieldset>`;
    })
    .join('');
  const groupActions: string[] = [];
  if (d.b.operation === 'hold') {
    for (const [id, ms] of groups) {
      if (!ms.every((m) => m.set.id === d.b.setId)) continue;
      groupActions.push(
        '<h2>Booked resources</h2><ul>' +
          ms
            .map((m) => {
              const source = sources.find((s) => s.slotId === m.slotId);
              return (
                '<li>' +
                escapeHtml(source?.roleLabel ?? m.slotId) +
                ' · ' +
                escapeHtml(m.agreed.start) +
                ' – ' +
                escapeHtml(m.agreed.end) +
                ' · ' +
                escapeHtml(m.state) +
                '</li>'
              );
            })
            .join('') +
          '</ul>',
      );
      for (const next of choices.filter(
        (item) => item.b.setId === d.b.setId && item.b.operation !== 'hold',
      )) {
        if (
          canChange(next, ms, next.b.operation) &&
          (await gateways.operationGateway.previewTaskEligibility(
            view,
            [next.op.operationId, ...next.b.memberOperations],
            company,
          )) === 'eligible'
        )
          groupActions.push(
            `<form method="post">${setHidden('groupId', id)}${setButton('bookingSet', next.op.operationId, next.op.label ?? next.b.operation)}</form>`,
          );
      }
    }
  } else if (!current || !canChange(d, current, d.b.operation))
    throw new Error('This group can no longer take that action.');
  if (s.review && !message) {
    try {
      const members = await Promise.all(
        pages.map(async ({ source, resource, member, page }, i) => {
          const ownerInput = {
            operationId: memberOperation(source.slotId),
            recordId,
            expectedOwnerRevision: owner.revision,
          };
          if (member)
            return {
              ...ownerInput,
              bookingId: member.bookingId,
              bookingRevision: member.revision,
            };
          if (!resource || !page.resources.some((r) => r.recordId === resource))
            throw new Error('Choose an available resource for every position.');
          const bound = (key: string) => {
            const offset = s[key + 'Offset' + i],
              term = resolveTypedEntry(
                s[key + i] ?? '',
                first.zone,
                offset ? Number(offset) : undefined,
              );
            if (term.status === 'refused') throw new Error(term.message);
            return term;
          };
          const start = bound('start'),
            end = bound('end');
          if (start.instant >= end.instant)
            throw new Error('End must follow Start.');
          const availability =
            d.b.availabilityQueries?.[d.b.slots.indexOf(source.slotId)];
          const q =
            availability &&
            registeredSemanticQueryFromPinnedView(view, availability);
          if (
            !q ||
            !('readModel' in q) ||
            !q.readModel?.resultFields.availability
          )
            throw new Error('Availability is unavailable.');
          const operand = q.legalEntityScope?.operand.parameterId;
          const answer = await gateways.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: q.queryId,
            arguments: {
              recordId: resource,
              ...(operand && { [operand]: company }),
              availability: {
                from: start.instant,
                until: end.instant,
                quantity: '1',
                work: {
                  recordId,
                  companyId: company,
                  operationId: memberOperation(source.slotId),
                },
              },
            },
          });
          const offers = ExactResourceOffers.safeParse(
            answer.records[0]?.values[q.readModel.resultFields.availability],
          );
          if (
            !offers.success ||
            !offers.data.resources.some(
              (r) => r.recordId === resource && r.fits === true,
            )
          )
            throw new Error(
              'No longer available. Choose another resource or time.',
            );
          return {
            ...ownerInput,
            resourceId: resource,
            quantity: '1',
            interval: {
              kind: 'time',
              start: s['start' + i],
              end: s['end' + i],
              startOffsetSeconds: start.offsetSeconds,
              endOffsetSeconds: end.offsetSeconds,
            },
            reviewed: { start: start.instant, end: end.instant },
          };
        }),
      );
      const args =
        d.b.operation === 'hold'
          ? ExactSetHoldInput.parse({
              companyId: company,
              calendar: {
                id: first.calendarId,
                version: first.calendarVersion,
              },
              members,
            })
          : ExactSetChangeInput.parse({
              companyId: company,
              groupId: s.groupId,
              members,
            });
      const grant = await gateways.operationMediation.renderConfirmationGrant(
        view,
        gateways.operationMediation.issueConfirmationGrant(
          view,
          d.op.operationId,
          {
            recordId,
            expectedRevision: owner.revision,
            arguments: args as RuntimeViewContract.ImmutableJsonValue,
          },
        ),
      );
      const agreed =
        'calendar' in args
          ? '<ul>' +
            args.members
              .map(
                (m, i) =>
                  '<li>' +
                  escapeHtml(pages[i]!.source.roleLabel) +
                  ' · ' +
                  escapeHtml(
                    pages[i]!.page.resources.find(
                      (r) => r.recordId === m.resourceId,
                    )?.label ?? m.resourceId,
                  ) +
                  ' · ' +
                  escapeHtml(m.interval.start) +
                  ' (' +
                  escapeHtml(offsetLabel(m.interval.startOffsetSeconds ?? 0)) +
                  ') – ' +
                  escapeHtml(m.interval.end) +
                  ' (' +
                  escapeHtml(offsetLabel(m.interval.endOffsetSeconds ?? 0)) +
                  ')</li>',
              )
              .join('') +
            '</ul>'
          : '';
      review =
        agreed +
        `<form method="post">${base}${Object.entries(s)
          .filter(([k]) =>
            /^(?:resource|start|end)(?:Offset)?\d+$|^(?:groupId|day)$/u.test(k),
          )
          .map(([k, v]) => setHidden(k, v))
          .join(
            '',
          )}${setHidden('expectedRevision', String(owner.revision))}${setHidden('prepared', JSON.stringify(args))}${setHidden('confirmationGrant', grant)}${setHidden('idempotencyKey', randomUUID())}<button>Approve ${escapeHtml(title)}</button></form>`;
    } catch (error) {
      message =
        error instanceof Error ? error.message : 'Review the entered values.';
    }
  }
  return {
    title,
    html: `${message ? '<p role="alert">' + escapeHtml(message) + '</p>' : ''}<p>${escapeHtml(first.zone)} · ${escapeHtml(first.date)}</p><form method="post">${base}${current ? setHidden('groupId', s.groupId!) : ''}${current ? setHidden('day', first.date) : '<label>Day <input type="date" name="day" value="' + escapeHtml(first.date) + '"></label><button name="showDay" value="yes" formnovalidate>Show day</button>'}${current ? '<ul>' + list + '</ul>' : list}<button name="review" value="yes">Review ${escapeHtml(title)}</button></form>${review}${groupActions.join('')}`,
  };
}

/** X14: the Record's signature slots in plain language. */
/**
 * X14: the Record's buttons for one customer link. A sign link's new
 * invitation is a Request signature (it points the obligation); every other
 * link issues an update. Each button opens the staff confirmation page.
 */
export function contactCommandButtons(
  command: ContactRecordAccess['commands'][number],
  href: (action: string, version?: string, predecessor?: string) => string,
): string[] {
  const button = (label: string, url: string) =>
    `<a class="secondary-action" href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
  const create = command.kind === 'sign' ? 'request-signature' : 'issue';
  return [
    ...(command.canEnroll
      ? [
          button('Enroll contact', href('enroll-start')),
          button('Recover contact', href('recover')),
        ]
      : []),
    // X14 slice 2: a file request names no version; one button issues it.
    ...(command.request ? [button(command.label, href('issue'))] : []),
    ...command.versions.map((v) =>
      button(command.label + ' · ' + v.label, href(create, v.id)),
    ),
    ...command.grants.flatMap((grant) => {
      const handoff = [
        grant.recipient,
        grant.publication,
        grant.version,
        ...(grant.standing ? [grant.standing] : []),
      ].join(' · ');
      return [
        button(
          'Revoke invitation · ' + handoff,
          href('revoke', undefined, grant.id),
        ),
        ...command.versions.map((v) =>
          button(
            'Replace invitation · ' + handoff + ' with ' + v.label,
            href('reissue', v.id, grant.id),
          ),
        ),
      ];
    }),
  ];
}

export function renderSignaturesSection(
  signatures: RecordSignatures,
  target: { surfaceId: string; recordId: string; companyId: string },
  staffOrigin: string | undefined,
  /** LOST-SAYS-1: the zone of the company's calendar. */
  zone: string | null = null,
): string {
  const slots = signatures.lines.map((line) => {
    const items: string[] = [];
    const links: string[] = [];
    const voided = new Map(
      line.outcomes.flatMap((o) =>
        o.kind === 'voided' && o.voids ? [[o.voids, o] as const] : [],
      ),
    );
    // SIGN-SLOT-CUSTOMIZE §6 (A5, K3): an open line tells the truth about
    // its invitation. Any activation, an expiry or a re-issued account ends
    // it; status alone said "Awaiting signature" on a dead invitation.
    if (line.status === 'open')
      items.push(
        line.cancelled
          ? 'Not signed. This record is cancelled, so no signature is asked for.'
          : line.invitationLive === false
            ? 'The invitation has ended. Request the signature again.'
            : `Awaiting signature — v${line.pointerRevision}${line.consentRevision === undefined ? '' : `, under consent revision ${String(line.consentRevision)}`}.`,
      );
    for (const o of line.outcomes) {
      if (o.kind === 'voided') {
        items.push(
          `Voided by ${o.displayName} on ${companyDayWords(o.occurredAt, zone)}: ${o.reason ?? ''}`,
        );
        continue;
      }
      if (o.kind === 'declined') {
        items.push(
          `Declined v${o.pointerRevision} by ${o.displayName}, ${companyMomentWords(o.occurredAt, zone)}`,
        );
        continue;
      }
      let text =
        o.seal === 'sealed'
          ? `Signed v${o.pointerRevision} by ${o.displayName}, ${companyMomentWords(o.occurredAt, zone)}, receipt R-${o.outcomeId.replaceAll('-', '').slice(0, 8)}`
          : o.seal === 'pending'
            ? `Signed v${o.pointerRevision}, seal pending`
            : `Signed v${o.pointerRevision} — the receipt cannot be verified`;
      const outdated =
        line.changedSince &&
        o.pointerRevision === line.pointerRevision &&
        !voided.has(o.outcomeId);
      if (outdated) text += '; record changed since';
      // Note 10c: a voided signature says so beside its receipt.
      if (voided.has(o.outcomeId)) text += ' — this signature was voided';
      items.push(text);
      if (outdated)
        items.push(
          'This document was signed for an earlier version of the record. To have this version signed, void that signature first, then make a new PDF and ask again.',
        );
      if (o.canDownload)
        links.push(
          `<a class="secondary-action" href="/documents?${escapeHtml(
            new URLSearchParams({
              mode: 'signature-receipt',
              surface: target.surfaceId,
              record: target.recordId,
              company: target.companyId,
              outcome: o.outcomeId,
            }).toString(),
          )}">${voided.has(o.outcomeId) ? 'Download signed receipt and void receipt' : 'Download signed receipt'}</a>`,
        );
    }
    const latest = line.outcomes.filter((o) => o.kind === 'signed').at(-1);
    if (staffOrigin && line.canVoid && latest && !voided.has(latest.outcomeId))
      links.push(
        `<a class="secondary-action" href="${escapeHtml(
          staffOrigin +
            '/customer-links#' +
            new URLSearchParams({
              action: 'void-signature',
              company: target.companyId,
              record: target.recordId,
              definition: line.definitionId,
              predecessor: latest.outcomeId,
            }).toString(),
        )}">Void signature</a>`,
      );
    return `<div><h3>${escapeHtml(line.label ?? 'Signature')}</h3><ul>${items
      .map((i) => `<li>${escapeHtml(i)}</li>`)
      .join('')}</ul>${links.join(' ')}</div>`;
  });
  const roots = signatures.roots.length
    ? signatures.roots
        .map((kid) => `<p>Root key: ${escapeHtml(kid)}</p>`)
        .join('')
    : '<p>No root key is configured, so receipts cannot be verified here.</p>';
  return `<section class="panel data-panel"><h2>Signatures</h2>${slots.join('')}${roots}<p>Check a downloaded receipt with node scripts/verify-signature-receipt.mjs bundle.zip --root &lt;root key&gt;. The operator docs list this deployment's root key.</p></section>`;
}

/** TIME-CLOCK §6.4: the top-bar indicator, delegated to the composition interpreter. */
export { withTimeClockIndicator } from './surface-composition.js';

/** LEARN-1 S1: the role guide page at `/?guide` and `/?guide=<roleKey>` (see role-guide.ts). */
export function renderRoleGuidePage(
  outcome: RoleGuideOutcome,
  stylesheetHref = '',
): RoleGuidePage {
  const roles = guideRoleList(outcome.roles);
  if (outcome.kind === 'list')
    return guidePage(
      'Guides',
      guideHeading('Guides for your roles') +
        (outcome.roles.length
          ? `<p>Pick a role to see what it can do in this app.</p>${roles}`
          : '<p role="status">There is no guide you can open: you hold no role in this app yet.</p>'),
      stylesheetHref,
    );
  if (outcome.kind === 'refused')
    return guidePage(
      'Guide unavailable',
      guideHeading('Guide unavailable') +
        `<p role="alert">You can open the guide of a role you hold, or of a role whose access you already have.</p>${roles}`,
      stylesheetHref,
      403,
    );
  const document = outcome.guide.document;
  return guidePage(
    `${document.role.label} guide`,
    guideHeading(`${document.role.label} guide`) +
      (outcome.pendingRoleUpdate
        ? '<p role="status" data-guide-pending-role>Your access to this role is pending an update: an owner must confirm the new version before these steps match what you can do.</p>'
        : '') +
      '<p>This guide is built from the app your company runs today. It lists only what this role can see and do. Your company memberships decide where the role applies, not what it can do.</p>' +
      guideChanges(document) +
      guidePlaces(document) +
      guideRecordTypes(document) +
      guideTasks(document) +
      `<footer class="guide-footer"><p>Release <code>${escapeHtml(document.releaseRoot.slice(0, 12))}</code> · role version <code>${escapeHtml(document.role.version)}</code> · guide digest <code data-guide-digest>${escapeHtml(outcome.guide.digest)}</code></p>${roles}</footer>`,
    stylesheetHref,
    200,
    `data-guide-role="${escapeHtml(document.role.roleKey)}"`,
  );
}

function guideChanges(document: GuideDocument): string {
  const body = document.changes.firstRelease
    ? '<p>This is the first release.</p>'
    : document.changes.lines.length
      ? guideList(document.changes.lines)
      : '<p>Nothing this role uses changed in this release.</p>';
  return guideSection(
    'guide-changes',
    'What changed since the last release',
    body,
  );
}

/** EVERY-LINKED-1: what the bills of a record's lines charge so far. */
export const billedSharesPanel = async (
  ...asked: Parameters<typeof billedSharesTold>
): Promise<string> =>
  (await billedSharesTold(...asked))
    .map((lines) => {
      const body = !lines
        ? '<p>Not shown to you.</p>'
        : lines.length
          ? `<ul>${lines
              .map(
                (line) =>
                  `<li><strong>${escapeHtml(line.name)}</strong> ${billedSoFar(
                    line,
                  )
                    .map((one) => `<p>${escapeHtml(one)}</p>`)
                    .join('')}</li>`,
              )
              .join('')}</ul>`
          : '<p>There is no line yet.</p>';
      return `<section class="panel" aria-label="Billed so far"><h2>Billed so far</h2>${body}</section>`;
    })
    .join('');

function guidePlaces(document: GuideDocument): string {
  if (!document.places.length)
    return guideSection(
      'guide-places',
      'Where things are',
      '<p>This role has no lists or task screens of its own.</p>',
    );
  const groups = new Map<string, string[]>();
  for (const place of document.places)
    groups.set(place.moduleLabel, [
      ...(groups.get(place.moduleLabel) ?? []),
      `<li data-guide-surface="${escapeHtml(place.surfaceId)}">${escapeHtml(place.label)}</li>`,
    ]);
  return guideSection(
    'guide-places',
    'Where things are',
    [...groups]
      .map(
        ([module, items]) =>
          `<h3>${escapeHtml(module)}</h3><ul>${items.join('')}</ul>`,
      )
      .join(''),
  );
}

function guideRecordTypes(document: GuideDocument): string {
  const titles = new Map(document.tasks.map((task) => [task.taskId, task]));
  return guideSection(
    'guide-records',
    'Records you work with',
    document.recordTypes
      .map(
        (record) =>
          `<article data-guide-record="${escapeHtml(record.entityId)}"><h3>${escapeHtml(record.label)}</h3>` +
          (record.lifecycle
            ? `<p>Moves through: ${escapeHtml(record.lifecycle)}.</p>`
            : '') +
          (record.fields.length
            ? `<p>Fields: ${record.fields
                .map(
                  (field) =>
                    escapeHtml(field.label) +
                    (field.required ? ' (required)' : '') +
                    (field.classified
                      ? ' (values may be hidden from you)'
                      : ''),
                )
                .join(', ')}.</p>`
            : '') +
          (record.taskIds.length
            ? `<p>You can: ${record.taskIds
                .map((id) => {
                  const task = titles.get(id);
                  return task
                    ? `<a href="#${escapeHtml(guideAnchorOf(id))}">${escapeHtml(task.title)}</a>`
                    : '';
                })
                .join(', ')}.</p>`
            : '<p>You can look these up; you cannot change them.</p>') +
          '</article>',
      )
      .join('') || '<p>This role reads no records.</p>',
  );
}

function guideTasks(document: GuideDocument): string {
  return guideSection(
    'guide-tasks',
    'Step by step',
    document.tasks
      .map(
        (task) =>
          `<article id="${escapeHtml(guideAnchorOf(task.taskId))}" data-guide-task="${escapeHtml(task.taskId)}"><h3>${escapeHtml(task.title)}</h3><p><a class="secondary-action" data-guide-show-me href="${escapeHtml(guideTourHref({ roleKey: document.role.roleKey, taskId: task.taskId, step: 0 }))}">Show me</a></p><ol>${task.steps
            .map(
              (step) =>
                `<li data-guide-step="${escapeHtml(step.stepId)}">${escapeHtml(step.text)}</li>`,
            )
            .join('')}</ol></article>`,
      )
      .join('') || '<p>This role has no actions to take.</p>',
  );
}

function guideRoleList(
  roles: readonly { roleKey: string; label: string }[],
): string {
  return roles.length
    ? `<nav aria-label="Role guides"><ul>${roles
        .map(
          (role) =>
            `<li><a href="${ROLE_GUIDE_HREF}=${encodeURIComponent(role.roleKey)}">${escapeHtml(role.label)}</a></li>`,
        )
        .join('')}</ul></nav>`
    : '';
}

function guideAnchorOf(taskId: string): string {
  return `task-${taskId.replaceAll(/[^A-Za-z0-9_-]/gu, '-')}`;
}

function guideSection(name: string, title: string, body: string): string {
  return `<section class="guide-section" data-${name}><h2>${escapeHtml(title)}</h2>${body}</section>`;
}

function guideList(lines: readonly string[]): string {
  return `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
}

function guideHeading(title: string): string {
  return `<header class="surface-heading"><a class="secondary-action" href="/">Back to the application</a><div><h1>${escapeHtml(title)}</h1></div></header>`;
}

function guidePage(
  title: string,
  body: string,
  stylesheetHref: string,
  statusCode = 200,
  attributes = '',
): RoleGuidePage {
  const stylesheet = stylesheetHref
    ? `<link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${escapeHtml(stylesheetHref)}">`
    : '';
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(title)} · 2rain</title>${stylesheet}</head><body class="standalone guide-page"><main data-role-guide ${attributes}>${body}</main></body></html>`,
    statusCode,
  });
}

/** LEARN-1 S2: the guided-tour banner (see guide-tour.ts). */
function guideTourAnchorOf(
  step: GuideStep,
): { kind: string; value: string } | null {
  const { anchor } = step;
  // On the record page the whole page is the target; on the list it is not
  // there yet, and the banner says to open one.
  if (opensRecord(step) && anchor.surfaceId)
    return { kind: 'surface', value: anchor.surfaceId };
  if (step.kind === 'open' && anchor.surfaceId)
    return { kind: 'nav', value: anchor.surfaceId };
  if (anchor.fieldId) return { kind: 'field', value: anchor.fieldId };
  if (anchor.operationId) return { kind: 'action', value: anchor.operationId };
  if (anchor.surfaceId) return { kind: 'surface', value: anchor.surfaceId };
  return null;
}

/** The banner a shell page carries while a tour is on. */
export function renderGuideTourBanner(
  task: GuideTask,
  state: GuideTourState,
  here: string,
): string {
  const step = task.steps[state.step]!;
  const anchor = guideTourAnchorOf(step);
  const back =
    state.step > 0
      ? `<a class="secondary-action" href="${escapeHtml(guideTourHref({ ...state, step: state.step - 1 }, here))}">Back</a>`
      : '';
  const next =
    state.step + 1 < task.steps.length
      ? `<a class="primary-action" href="${escapeHtml(guideTourHref({ ...state, step: state.step + 1 }, here))}">Next step</a>`
      : `<a class="primary-action" href="${escapeHtml(guideTourEndHref(state.roleKey))}">Finish</a>`;
  return `<aside class="guide-tour" aria-label="Guided tour" data-guide-tour data-guide-tour-step="${escapeHtml(step.stepId)}"${anchor ? ` data-guide-tour-anchor="${anchor.kind}" data-guide-tour-target="${escapeHtml(anchor.value)}"` : ''}><p><strong>${escapeHtml(task.title)}</strong> · step ${state.step + 1} of ${task.steps.length}</p><p data-guide-tour-text>${escapeHtml(step.text)}</p><p data-guide-tour-missing hidden>${opensRecord(step) ? 'Open one from the list, and the tour follows you.' : 'This is not on this screen. Open the screen the step names, and the tour follows you.'}</p><p>The tour only points; it never presses anything for you.</p><nav>${back}${next}<a class="secondary-action" href="${escapeHtml(guideTourEndHref(state.roleKey))}" data-guide-tour-end>End tour</a></nav></aside>`;
}
/** FILL-FROM-FILE-2: the fill route's target, by the composition interpreter. */
export const resolveFormFillTarget: FormFillTargetResolver = (
  options,
  view,
  claim,
) =>
  resolveCompositionFillTarget(
    options,
    view,
    claim,
    (surface, surfaces, mode) => formFieldLabels(view, surface, surfaces, mode),
  );

/** MADE-PLAN-1: the page "Plan for made parts"; its figures and sentences are
 * worked out in `made-plan-page.ts`. */
const planCell = (label: string, html: string) =>
  `<td data-label="${label}">${html}</td>`;
const planTable = (heads: readonly string[], rows: readonly string[]) =>
  `<table><thead><tr>${heads.map((head) => `<th scope="col">${head}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const planCount = (row: MadeRow, quantity: string) =>
  escapeHtml(`${quantity}${row.item.unit ? ` ${row.item.unit}` : ''}`);
const PLAN_HEADS = [
  'Item',
  'Needed for made parts',
  'On hand',
  'Promised',
  'On the way',
  'On drafts',
  'Missing',
  'Order or start by',
];
function renderPlan(page: MadePage, words: PlanWords): string {
  const rows = [...page.rows.values()];
  const open = rows.filter((r) => r.plan.missing !== '0' && !r.plan.unclear);
  const unclear = rows.filter((r) => r.plan.unclear);
  const covered = rows.filter((r) => r.plan.missing === '0' && !r.plan.unclear);
  const figures = (row: MadeRow) => {
    const making = words.making.get(row.item.itemId) ?? [];
    return (
      planCell('Item', escapeHtml(itemName(row))) +
      planCell('Needed for made parts', planCount(row, row.plan.needed)) +
      planCell('On hand', planCount(row, row.plan.onHand)) +
      planCell('Promised', planCount(row, row.plan.promised)) +
      planCell(
        'On the way',
        `${planCount(row, row.plan.onTheWay)}${making.map((m) => `<br>${m.html}`).join('')}`,
      ) +
      planCell('On drafts', planCount(row, row.plan.drafted)) +
      planCell(
        'Missing',
        `<strong>${planCount(row, row.plan.missing)}</strong>`,
      ) +
      planCell('Order or start by', escapeHtml(latestWords(row, words.today)))
    );
  };
  const mayDraft = (row: MadeRow) =>
    row.plan.act === 'make' ? words.mayMake : words.mayOrder;
  const act = (row: MadeRow) =>
    row.plan.act === 'make'
      ? escapeHtml(`Make: a draft of “${words.workLabel}”`)
      : mayDraft(row)
        ? `Buy from ${words.supplier(row)}`
        : 'Buy';
  const drafting = words.mayMake || words.mayOrder;
  const body = !open.length
    ? '<p>Nothing is missing for the open orders.</p>'
    : planTable(
        [...(drafting ? ['Draft'] : []), ...PLAN_HEADS, 'How'],
        open.map(
          (row) =>
            `<tr>${
              drafting
                ? planCell(
                    'Draft',
                    mayDraft(row)
                      ? `<input type="checkbox" name="${words.pick}${row.item.itemId}" value="yes" aria-label="Draft ${escapeHtml(row.item.name)}"${words.chosen?.has(row.item.itemId) ? ' checked' : ''}>`
                      : '—',
                  )
                : ''
            }${figures(row)}${planCell('How', act(row))}</tr>`,
        ),
      );
  const form =
    open.length && drafting
      ? `<form method="post"><input type="hidden" name="${words.step}" value="review">${body}<p>Next you read the drafts and can change them. Nothing is made yet.</p><button type="submit">Read the drafts</button></form>`
      : body;
  const missingRight = [
    ...(words.mayMake ? [] : [words.workLabel]),
    ...(words.mayOrder ? [] : [words.orderLabel]),
  ];
  return `<header class="surface-heading"><div><h1>Plan for made parts</h1></div></header>${
    words.problems.length
      ? `<section class="panel" role="alert" aria-label="Not yet"><h2>Not yet</h2><ul>${words.problems.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></section>`
      : ''
  }<p>Missing = needed for made parts + promised − on hand − on the way − on drafts, for each item, through every level of the parts lists. “Promised” is what open orders and open work take themselves. What is on the way counts whatever day it comes; “${escapeHtml(words.workLabel)}” count there in the stage a new one starts in and in the stages whose lines are promised, in no other. A minimum is not looked at here: see “Order from this list”.</p>${
    words.neededOn
      ? ''
      : '<p>No day of the orders is named in Customize, so no latest day is known.</p>'
  }${words.cut.map((s) => `<p>${escapeHtml(s)}</p>`).join('')}${
    missingRight.length
      ? `<p>You may read this plan but not make ${missingRight.map((l) => `“${escapeHtml(l)}”`).join(' or ')}.</p>`
      : ''
  }<section class="panel" aria-label="Missing"><h2>Missing</h2>${form}</section>${
    unclear.length
      ? `<section class="panel" aria-label="Not planned"><h2>Not planned</h2>${planTable(
          ['Item', 'Why'],
          unclear.map(
            (row) =>
              `<tr>${planCell('Item', escapeHtml(itemName(row)))}${planCell('Why', escapeHtml(unclearWords(row)))}</tr>`,
          ),
        )}</section>`
      : ''
  }${
    covered.length
      ? `<section class="panel" aria-label="Covered"><h2>Covered</h2>${planTable(
          PLAN_HEADS,
          covered.map((row) => `<tr>${figures(row)}</tr>`),
        )}</section>`
      : ''
  }<p>Hours are not planned here.</p><p><a href="${escapeHtml(words.links.list)}">Back to the list</a></p>`;
}

/** The drafts that make something, as the review shows them. */
function renderWorks(
  works: readonly ReviewedWork[],
  page: MadePage,
  into: PlanInto,
  places: readonly Named[],
  label: string,
): string {
  const input = (name: string, value: string, says: string, more = '') =>
    `<input name="${name}" value="${escapeHtml(value)}" aria-label="${escapeHtml(says)}"${more}>`;
  return works
    .map(({ made, typed }) => {
      const at = `${WORK_FIELD}${typed.itemId}`;
      const { name } = made.item;
      const field = (says: string, html: string) =>
        `<p><label>${escapeHtml(says)} ${html}</label></p>`;
      const parts = QUANTITY.test(typed.quantity)
        ? page.parts(made.plan.listId!, typed.quantity)
        : [];
      return `<section class="panel" aria-label="${escapeHtml(`${label} for ${name}`)}"><h2>${escapeHtml(`Make ${name}`)}</h2><input type="hidden" name="${at}_basis" value="${escapeHtml(typed.basis)}">${field('Name', input(`${at}_name`, typed.name, `Name of the draft for ${name}`, ' maxlength="240"'))}${field(`How many${made.item.unit ? ` (${made.item.unit})` : ''}`, input(`${at}_quantity`, typed.quantity, `How many ${name} to make`, ' inputmode="decimal" autocomplete="off"'))}${
        into.due
          ? field(
              'Needed by',
              input(
                `${at}_due`,
                typed.due,
                `Day ${name} is needed`,
                ' type="date"',
              ),
            )
          : ''
      }${
        into.placeEntityId
          ? field(
              'Place',
              `<select name="${at}_place" aria-label="${escapeHtml(`Where ${name} is made`)}"><option value="">Choose…</option>${places.map((p) => `<option value="${p.recordId}"${p.recordId === typed.placeId ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select>`,
            )
          : ''
      }${
        parts.length
          ? `<p>Its lines, for this number:</p>${planTable(
              ['Part', 'Quantity'],
              parts.map(
                (p) =>
                  `<tr>${planCell('Part', escapeHtml(p.item))}${planCell('Quantity', escapeHtml(`${p.quantity}${p.unit ? ` ${p.unit}` : ''}`))}</tr>`,
              ),
            )}`
          : '<p>Its parts list has no lines, so the draft gets none.</p>'
      }</section>`;
    })
    .join('');
}
