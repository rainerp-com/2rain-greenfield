import { WORKFLOW_PICTURE_STYLES } from './workflow-picture.js';
import { buttonEntry } from '../../../packages/canonical-model/src/step-catalog.js';
import { loadFieldPicks, pickedValue, picksOfForm } from './field-picks.js';
import {
  duringPress,
  holdingBack,
  pressUnderWay,
  readyBeforePress,
} from '../../../packages/runtime/src/ready-before-press.js';
import {
  gonePastHtml,
  gonePastOf,
  isReadyField,
  readyBeforeHtml,
  readyListHref,
} from './ready-before-page.js';
import type { ReadyBeforeGateway } from '../../../packages/runtime/src/ready-before-press.js';
import { PAPERS_SOURCE } from '../../../packages/canonical-model/src/paper-source.js';
import type { RowRuleTrial } from '../../../packages/runtime/src/row-rule-trial.js';
import { approvedMoveOf } from '../../../packages/runtime/src/approved-move.js';
import {
  FileLayoutRefusal,
  type WrittenFile,
} from '../../../packages/canonical-model/src/file-layout.js';
import {
  CHANGED_SINCE,
  digestOf as digestOfFile,
  summedColumn,
  voidedSince,
  FILE_ID,
  FILE_KEY,
  FILE_REASON,
  FILE_STEP,
  filesMade,
  fileWords,
  layoutDownload,
  MADE_FILE,
  madePage,
  makeButton,
  refusedPage,
  takenBackPage,
  writtenFile,
  type FilePlace,
  type FileRows,
  type ListFilesGateway,
} from './list-file-pages.js';
import { writesFile } from '../../../packages/canonical-model/src/list-file.js';
import {
  isTotal,
  openedTotalHtml,
  openedTotalOf,
  totalLinks,
  totalsOfRecords,
  typeOfTotal,
  TOTAL_RECORDS_PER_PAGE,
} from './surface-composition.js';
import { totalOpens } from '../../../packages/runtime/src/total-records.js';
import { approvalStepsHtml, linesOverHtml } from './surface-composition.js';
import { workedOutWords } from '../../../packages/canonical-model/src/company-code.js';
import type { CompanyAnswer } from '../../../packages/canonical-model/src/company-code.js';
import type { CompanyQueryPlan } from '../../../packages/canonical-model/src/company-query.js';
import type { LogicBlockDefinition } from '../../../packages/canonical-model/src/logic-block.js';
import {
  compiledTickActions,
  type CompiledTickAction,
} from '../../../packages/canonical-model/src/tick-actions.js';
import {
  TICK_BUTTON,
  TICK_ROW,
  tickBox,
  tickPages,
  type TickRunGateway,
} from './tick-actions.js';
import type { LimitNames } from '../../../packages/operations-agent/src/limit-words.js';
import {
  BULK_ALL,
  BULK_JOB,
  bulkable,
  BulkNotNow,
  bulkPages,
  BulkRefusal,
  type BulkCompanyJob,
  type BulkJobs,
} from './bulk-pages.js';
import type { ColumnReads } from '../../../packages/runtime/src/import-profile/sheet-table.js';
import { FILE_JOB_MILLISECONDS, FILE_JOB_PRESSES } from './file-job-page.js';
import type { AiLimit } from '../../../packages/operations-agent/src/run-rights.js';
import type { TickFile } from '../../../packages/runtime/src/tick-engine.js';
import { lateCard } from '../../../packages/canonical-model/src/step-deadline-source.js';
import {
  pagePartAnswers,
  shownParts,
  type PageReads,
} from './page-part-answers.js';
import {
  sourcesOf,
  type RecordPartAnswer,
} from '../../../packages/canonical-model/src/record-parts.js';
import { defaultPartsFor } from '../../../packages/canonical-model/src/record-part-defaults.js';
import {
  answersOfRecord,
  type EngineRecordAt,
  type FiguresOfRecord,
  type PriceOfTimeGateway,
  type SourceRowsOfRecord,
} from './engine-answers/index.js';
import {
  LEFT_EMPTY_INPUT,
  PROPOSED_INPUT,
} from '../../../packages/canonical-model/src/starting-value-schema.js';
import {
  leftEmptyOf,
  proposedOf,
  SUGGESTED_FIRST,
  proposalNote,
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
import type { StepOrdinary } from '../../../packages/postgres-provider/src/step-engines.js';
import { linkTurn, OPENED_BY } from './ask-fields.js';
import { isSourceForm } from '../../../packages/canonical-model/src/source-forms.js';
import { tellSide, type LiveSources, type SidePart } from './side-place.js';
import type { TaxReasons } from '../../../packages/canonical-model/src/tax-answer-words.js';
import { MOVE_TIMELINE, proposedDates } from './timeline-chart.js';
import { companyLookOf } from '../../../packages/canonical-model/src/company-look.js';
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
import { waitsForBills } from '../../../packages/canonical-model/src/bills-paid.js';
import { FIGURES_SEEN } from '../../../packages/canonical-model/src/credit-limit.js';
import { NOT_SHOWN_FOR_ROLE } from '../../../packages/canonical-model/src/role-reads.js';
import {
  hasOwnRecords,
  keptFromRoles,
  tickedPrices,
  roleHiddenFieldIds,
} from '../../../packages/runtime/src/role-reads.js';
import { ownStart } from './own-record-words.js';
import {
  linePageOf,
  presentCells,
  presentedField,
  readRowsOf,
  tickCompanyOf,
  writerFilledFieldIds,
} from './surface-composition.js';
import { stageStopWords } from './stage-stop.js';
import type { HasNowPanel } from '../../../packages/canonical-model/src/has-now-words.js';
import type { KindShortPanel } from '../../../packages/canonical-model/src/kind-short-words.js';
import type { OrderedForGateway } from './ordered-for.js';
import { reviewsRecognition } from '../../../packages/canonical-model/src/recognition.js';
import { MOVE_CONDITION_SENTENCES } from '../../../packages/canonical-model/src/move-condition.js';
import type { StockNumbersGateway } from './stock-numbers.js';
import {
  fileImportOf,
  fileImportsFor,
} from '../../../packages/canonical-model/src/file-import.js';
import {
  pastedCsv,
  typedCsv,
} from '../../../packages/runtime/src/import-profile/pasted-table.js';
import {
  declaresMonthlyBooks,
  hasMonthlyBook,
  monthOf,
  monthsOn,
  type MonthlyBookPart,
  spokenIn,
  type RepeatedJournal,
  type RepeatMonth,
} from '../../../packages/canonical-model/src/monthly-books.js';
import {
  byRunWords,
  BOOKS,
  BOOKS_STEP,
  cannotRepeat,
  dayOfMonth,
  dueMonths,
  firstOpenMonth,
  isMonth,
  lastMonthOf,
  lineWords,
  madeWords,
  monthWords,
  MOST_MONTHS,
  movedBy,
  REPEAT,
  repeatPreparedWords,
  repeatRunWords,
  repeatName,
  repeatRefusal,
  repeatsAlready,
  setUpWords,
  typedRepeat,
  undoneWords,
  type BooksLink,
  type RepeatingJournalsGateway,
} from './monthly-books.js';
import { returnProblem } from './booking-pauses.js';
import {
  holdInputs,
  loadLiveBookings,
  recordHours,
  ownerLive,
  recordTitle,
  resolveWhen,
  samePeriod,
  usesBookingValues,
  WHEN_AT,
  WHEN_OFFSET,
} from './booking-task.js';
import {
  isTextField,
  keptWords,
  renderWhenInput,
  unpaidLinks,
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
  SuggestedStart,
  StatedMoment,
  UnitStockRecord,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { changeWords, type RecordChangesGateway } from './record-changes.js';
import { type DuePageGateway } from './due-again.js';
import {
  WORDS_READ,
  wordsReadOf,
} from '../../../packages/canonical-model/src/words-agreed.js';
import {
  isWordsTick,
  wordsStillToRead,
  wordsTicked,
} from './words-agreed-page.js';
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
import {
  boundOutsideViews,
  type BoundOutsideLinks,
  type BoundOutsideView,
} from '../../../packages/canonical-model/src/outside-binding.js';
import { boundOutsideForms } from '../../../packages/canonical-model/src/outside-form.js';
import { outsidePagesOf } from '../../../packages/canonical-model/src/outside-page.js';
import {
  formerCostsShown,
  ID_TEXT_LEFT_OUT,
  ITSELF,
  leftOutNote,
  LOOKS_LIKE_ID,
  outsideRecordParts,
  placeOf as outsidePlaceOf,
  type OutsideRecordPart,
} from '../../../packages/canonical-model/src/outside-view.js';
import {
  outsideDoorWords,
  type OutsideDoorPress,
  type OutsideDoorsGateway,
} from './outside-door.js';
import { outsideFormPreview } from './outside-form-parts.js';
import {
  CUSTOMER_PARAMETER,
  OUTSIDE_PARAMETER,
  outsideDocument,
  type OutsidePreviewed,
  type OutsideRecordsPageGateway,
  type OutsideLinked,
} from './outside-page.js';
import { lookingOf } from '../../../packages/canonical-model/src/outside-seek.js';
import {
  askedList,
  askedOf,
  outsideSeek,
  type OutsideAsked,
} from './outside-seek.js';
import {
  outsideName,
  outsideText,
  type OutsideAnswer,
  type OutsideValue,
} from './outside-parts.js';
import { OUTSIDE_WORDS } from './outside-words.js';
import { brandLink, lookAttributes } from './look-attributes.js';
import {
  declaresFirstPages,
  firstPagePartKey,
  type FirstPage,
  type FirstPagePart,
} from '../../../packages/canonical-model/src/first-page.js';
import {
  declaresOwnPages,
  declaresSidePages,
  ownPagesOf,
  type OwnPage,
} from '../../../packages/canonical-model/src/own-page.js';
import { pagePartKey } from '../../../packages/canonical-model/src/page-parts.js';
import {
  OWN_PAGE_PARAMETER,
  OWN_PAGE_STYLESHEET_HREF,
  PLACE_STATE,
  PLACE_TYPING,
  SHOWN_RECORD,
  atPlace,
  awayFromFrame,
  barsWords,
  drawAs,
  drawnAs,
  ownPageBody,
  pageWords,
  placeOf as placeOnPage,
  whyBarsStandApart,
  type OwnPart,
} from './own-page.js';
import {
  questionTyped,
  tryItPart,
  typedState,
  type EngineQuestionsGateway,
} from './try-it.js';
import { OWN_PAGE_SCRIPT } from './own-page-client.js';
import {
  menuCountKey,
  menuCountsOf,
} from '../../../packages/canonical-model/src/menu-count.js';
import {
  type CountOne,
  menuCountMemory,
  menuCountShown,
  type MenuCountShown,
  type MenuCountsShown,
  sessionNow,
} from './menu-count.js';
import type { CreditsWaiting } from '../../../packages/canonical-model/src/credits-waiting.js';
import {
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
import { comparisonKey } from '../../../packages/canonical-model/src/receipt-comparison.js';
import { DocumentsProjectionSchema } from '../../../packages/canonical-model/src/schemas.js';
import { MOVE_APPROVAL_REQUIRED } from '../../../packages/canonical-model/src/move-approval.js';
import type { TimeClockPageGateway } from './time-clock.js';
import type { ViewerPageGateway } from './work-log.js';
import {
  DOCUMENT_SEND_REFUSALS,
  sendIsShown,
  type DocumentSendAction,
  type DocumentSending,
} from '../../../packages/canonical-model/src/document-send.js';
import { personFacingRefusal } from '../../../packages/runtime/src/refusal-sentences.js';
import {
  howSent,
  NO_SENDING,
  recordedBy,
  sendingState,
  sendOperation,
  sentTo,
  standingSend,
  type SendingState,
} from '../../../packages/runtime/src/document-send-words.js';
import {
  CARRIED_IN_SENDING,
  type DocumentSendGateway,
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
} from '../../../packages/runtime/src/document-email-words.js';
import {
  readEmailForm,
  type DocumentEmailGateway,
  type EmailDraft,
} from './document-email.js';
import {
  documentEmailOf,
  statementEmailOf,
  type DocumentEmailOperation,
} from '../../../packages/runtime/src/document-email-operations.js';
import {
  DOCUMENT_EMAIL_LABEL,
  DOCUMENT_EMAIL_REFUSALS,
  DocumentEmailArguments,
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
  countsAsCredit,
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
import { calendarSlots, recordEdit } from './calendar.js';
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
  type FileImportPageOffered,
  type FileImportStart,
  type FileImportState,
  type FileImportTarget,
  type RecordFileImportGateway,
} from '../../../packages/runtime/src/record-file-import.js';
import { recordsNamed } from '../../../packages/runtime/src/named-records.js';
import { foundByName } from '../../../packages/runtime/src/other-names.js';
import { partnersOf } from '../../../packages/runtime/src/partner-codes.js';
import {
  everyPageButtons,
  stepAskId,
} from '../../../packages/canonical-model/src/popup-actions.js';
import {
  ANSWER,
  FILL,
  readButtonLink,
  START,
  turnedLink,
  type ReadButtonLink,
} from '../../../packages/canonical-model/src/button-link.js';
import {
  CODE,
  COUNT,
  startsHere,
  startsOfRecord,
  type ScanChoice,
  type ScanStarted,
} from './scan-starts.js';
import {
  scannedText,
  type RecordCodesGateway,
} from '../../../packages/runtime/src/record-codes.js';
import {
  renderFileImportPage,
  TYPED_ROWS,
  type FileImportPage,
} from './file-import-page.js';
import { IMPORT_NEW_FIELD_TYPES } from '../../../packages/runtime/src/import-profile/plan.js';
import {
  canonicalize,
  type RecordTemplateBinding,
} from '@north-star/canonical-model';
import {
  RecordTemplateContentSchema,
  type RecordTemplateContent,
} from '../../../packages/canonical-model/src/record-template-content.js';
import { createHash, randomUUID } from 'node:crypto';
import {
  linkedStepEngineRefusal,
  linkedStepRefusalMessage,
  linkedStepRefusalReason,
  linkedStepSummary,
  stateLabelFromId,
  opensSentence,
} from './linked-step-review.js';
import { unsignedSentence } from './exchange-asks.js';
import {
  datesAmong,
  FAR_DATES_READ,
  farDatesRead,
  farDatesSaid,
} from './far-dates.js';
import { ruleSentences, type RaisedWords } from './company-rule-words.js';
import { runsStep } from '../../../packages/canonical-model/src/linked-step.js';
import type { RaisedBefore } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type {
  RecordTemplateLibrary,
  RecordTemplateRevision,
  TemplateLibraryTarget,
} from '../../../packages/runtime/src/record-template-library.js';
import { recordInquirySection } from './record-inquiries.js';
import {
  MY_RESULT_TITLE,
  myResultFor,
  myResultHref,
  readMyResultAsk,
  type MyResultDays,
  type MyResultPageGateway,
} from './my-result.js';
import {
  askedBands,
  OPEN_ACCOUNTS_WORDS,
  openAccountsHref,
  readOpenAccountsAsk,
  type OpenAccountsPageGateway,
} from './open-accounts.js';
import {
  readTaxReportAsk,
  TAX_REPORT_TITLE,
  taxReportCsv,
  taxReportRows,
  taxReportHref,
  type TaxReportGateway,
} from './tax-report.js';
import { landingWords, type RecordMergePageGateway } from './record-merge.js';
import { labelOrName } from '../../../packages/canonical-model/src/called-by-number.js';
import { readMapSlots } from './map-view.js';
import { reportRequest } from './grouped-report.js';
import { reportChartOf } from '../../../packages/canonical-model/src/report-chart.js';
import type { ChartPoint } from '../../../packages/runtime/src/report-chart.js';
import { sourceChoicesOf } from '../../../packages/runtime/src/source-report.js';
import { sourceReportHtml, sourceReportStatus } from './source-report.js';
import { SOURCE_REPORT_VERSION } from '../../../packages/canonical-model/src/source-report.js';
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
import {
  addressFromForm,
  addressHasParts,
  addressTyped,
  isAddressTyped,
} from './address-field.js';
import {
  boardContext,
  boardSlots,
  boardTask,
  changedBoardCard,
} from './board.js';
import {
  compositionRelationTargets,
  loadSurfaceComposition,
  renderLinesUnderYes,
  readTaskJournalsFirst,
  submitCompositionAction,
  displayFieldValue,
  fieldFileCell,
  outsideAnswerOf,
  valueInFile,
  renderCompositionPrintDocument,
  renderArrivingLots,
  renderDailyStockPage,
  renderStockNumberTrace,
  renderCompositionChildren,
  taskTransportError,
  DECIMAL_KINDS,
  canonicalDecimal,
  compositionValueResolver,
  hasEngineButtons,
  allowedStates,
  pageRecord,
  displayFieldOf,
  resourceLabel,
  type CompositionData,
  type TaskInputReviewGateway,
  type TaskJournalGateway,
  reviewPairs,
  figureOfField,
  tickDraw,
  readShownRecord,
  stepDraftPages,
  stepFiguresHtml,
  resolveFormFillTarget as resolveCompositionFillTarget,
} from './surface-composition.js';
import {
  recordApprovalFieldLabels,
  stepFieldLabels,
  lineRecordOf,
  recordDisplayName,
} from './surface-composition.js';
import {
  bookingRefusal,
  bookingVerb,
  refusalCode,
} from '../../../packages/runtime/src/refusal-sentences.js';
import { datesFollow } from '../../../packages/runtime/src/booking-dates-follow.js';
import {
  workspaceEligible,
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
  nothingEntered,
  firstListRecord,
  launcherTiles,
  loadDeclaredListCounts,
  renderScanAnswer,
  scanChoices,
  type LauncherRenderData,
} from './surface-launcher.js';
import {
  declaredListArguments,
  declaredListParameters,
  needsWithheldName,
  declaredLinkedFilters,
  declaredViewerFilters,
  declaredViewFilters,
  csvSheet,
  declaredListCsv,
  declaredListTable,
  exportFileName,
  figureBandLabel,
  moneyText,
  ONLY_RECORDS,
  columnNameWithheld,
  orderedColumns,
  orderedFilters,
  orderedViews,
  readDeclaredListState,
  HOLDS,
  heldValue,
  readHeld,
  viewNeedsProgress,
  viewNeedsSupply,
  withheldProgressQuery,
  withheldSupplyQuery,
  type DeclaredListState,
  type FieldPresenter,
} from './list-declaration.js';
import {
  dayCell,
  EXCEL_CONTENT_TYPE,
  excelFile,
  figureCell,
  fileText,
  momentCell,
} from '../../../packages/runtime/src/excel-file.js';
import {
  missingWords,
  NAME_NOT_SHOWN,
  NOT_ALL_SHOWN,
  withheldListNames,
} from './withheld-names.js';
import { withinTime } from '../../../packages/runtime/src/request-deadline.js';
import {
  PICK,
  pressKey,
  pressRefusal,
  isDue,
  readReadyPage,
  READY_TO_BILL,
  leftOver,
  REST,
  type Due,
  type PressOutcome,
  type ReadyPage,
  type ReadyRow,
} from './ready-to-bill.js';
import { uncertainFailure } from '../../../packages/runtime/src/uncertain-failure.js';
import { UNREAD_TOTALS } from '../../../packages/canonical-model/src/made-totals.js';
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
import type { RecordApprovalGateway } from '../../../packages/runtime/src/record-approvals.js';
import { openApproval } from '../../../packages/runtime/src/record-approvals.js';
import { pinnedRecordReadQuery } from '../../../packages/runtime/src/record-read-state.js';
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
import {
  choiceNames,
  lineNameJoins,
  withRecordsApart,
} from './choice-names.js';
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
  SEMANTIC_QUERY_REQUEST_VERSION,
  SOURCE_LIST_EXPORT,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
  COMPANY_LIST_QUERY,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  centsAmount,
  type ChargesSoFar,
  type DatesPrice,
  type DatesPriceRequest,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import type {
  SemanticQueryGateway,
  SourceCount,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  type SharedListCoverage,
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';

import {
  renderSharedNames,
  FORM_EMPTY_INTENT_PREFIX,
  pageKindOf,
  relationLabel,
  renderDefaultParts,
  entityLabel,
  recordWorkspaceOwners,
  fieldLabel,
  findRelatedSurface,
  listRecordTitle,
  renderRegisteredSurfaceComponent,
  groupedReportHtml,
  reportChartHtml,
  reportRecordsHtml,
  mergedNoticeHtml,
  myResultBody,
  openAccountsBody,
  taxReportBody,
  firstPageBody,
  firstPagePart,
  taxSettingsBody,
  type FileImportLink,
  openItemAccountsHtml,
  renderEmailForm,
  renderEmailPanel,
  renderEmailReview,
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
  voidDueHtml,
  voidQuestionHtml,
  voidSaidPanel,
  type ListTotals,
  ROW_FIELDS,
  ROW_LIST,
  type PopupButton,
  renderKindShort,
} from './component-registry.js';
import type { FormFillTargetResolver } from './form-fill.js';
import { DESIGN_TOKENS } from './design-tokens.js';
import { utcCivilDays } from '../../../packages/runtime/src/civil-date.js';
import {
  DRAWING,
  DRAWING_DRAFT,
  DRAWING_PROGRAM,
  DRAWING_STYLES,
  drawingAddresses,
  drawingLine,
  drawingOfView,
  drawingStand,
  drawingTableNote,
  drawingWall,
  recordOfSourceRow,
  drawnRows,
  type FrameRequest,
} from './drawings.js';
import {
  MOST_DRAWN_ROWS,
  type Drawing,
  type DrawingDraft,
  type DrawingGateway,
} from '../../../packages/runtime/src/drawings.js';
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
  type DocumentGateway,
  type RecordSignatures,
  type StatementEdition,
} from '../../../packages/runtime/src/document-gateway.js';
import { FONT_STYLESHEET_HREF, registerStaticAsset } from './surface-assets.js';
import {
  askedAnswer,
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
  dateTimeWriteAt,
  offsetLabel,
  resolveTypedEntry,
} from '../../../packages/canonical-model/src/date-time-field.js';
import {
  SavedExactBooking as savedBooking,
  ExactOwnerUsage as exactOwnerUsage,
  ExactResourceOffers,
  type SavedBooking,
  exactSetInput,
  ExactSetHoldInput,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { escapeHtml, shortIdentity } from './html.js';
import {
  labelsMark,
  loadRowButtons,
  type RowButton,
  pageLook,
} from './page-look.js';
import type { StockTrackingSettings } from './stock-tracking-settings.js';
import { STOCK_NUMBER_TITLE, stockNumberHref } from './stock-number-page.js';
import {
  ARRIVAL_DAY,
  dailyStockPage,
  typedLotDays,
  leadsToExpiry,
  LOT_EXPIRY_TITLE,
  lotExpiryHref,
  pickChoiceFor,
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
  saidHeading,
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
import { mayReadFigures } from './engine-list.js';
import { NAVIGATION_ICONS, declaredIcon, svgIcon } from './navigation-icons.js';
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
import {
  comparedFigures,
  figuresInList,
} from '../../../packages/canonical-model/src/figure-columns.js';
import { hasSource } from '../../../packages/canonical-model/src/source-list.js';
import {
  engineColumnsOf,
  engineFileCell,
  engineRowsWritten,
  hiddenInList,
  mayOpenList,
  sourceOfList,
  standsForRecord,
  turnInSource,
} from './engine-list.js';
import { rowsTold } from './list-told.js';
import { reachWords as rowsGoBack } from '../../../packages/canonical-model/src/source-list.js';
import { untoldWords } from '../../../packages/canonical-model/src/engine-sources.js';
import { TIME_SOURCES } from '../../../packages/canonical-model/src/time-source.js';
import { openedRecordKey } from '../../../packages/runtime/src/opened-record-run.js';
import { declaresNewBeside } from '../../../packages/canonical-model/src/new-beside.js';
import {
  BESIDE,
  BESIDE_BACK,
  BESIDE_CANCEL,
  BESIDE_KEPT,
  BESIDE_NEW,
  BESIDE_USE,
  besideCancel,
  besideEligibility,
  besideLeft,
  besideMade,
  besideMark,
  besideMarking,
  besideOffer,
  besidePage,
  besideSaid,
  besideSavedAlready,
  besideSentAgain,
  besideSurface,
  besideTooLong,
  besideTurned,
  isBeside,
  loadBeside,
  readBesideKept,
  readBesideNew,
  withBesideWay,
} from './new-beside.js';
import {
  askSameName,
  SAME_NAME_SEEN,
  type SameNameAsked,
} from './same-name.js';
import { PRESS_COMPANY, pressCompanyOf, tickedForm } from './tick-press.js';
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
  /** CODE-SCREEN-1: the page holds a frame of our own with a drawing in it. */
  readonly holdsDrawing?: true;
  /** NEW-BESIDE-1: a page of a company that lets people add from other forms:
   * a button on it, or in what it fetches later, opens a frame of ours. */
  readonly opensBeside?: true;
  /** NEW-BESIDE-1: a small form: it may stand in a frame of our own site. */
  readonly besideForm?: true;
  /** NEW-BESIDE-1: the first form came back, with everything of its own. */
  readonly besideReturned?: true;
  /** CODE-SCREEN-1: what the frame draws; its program runs after the reading
   * is closed, so this is no page yet. */
  readonly drawing?: FrameRequest;
  readonly mapPage?: true;
  /** PAGES-1: a company's own page, which holds the record beside it. */
  readonly ownPage?: true;
  readonly html: string;
  readonly statusCode: number;
  readonly location?: string;
  /** A generated file (a declared List's export) instead of a page. */
  readonly download?: {
    readonly body: string | Buffer;
    readonly contentType:
      | 'text/csv; charset=utf-8'
      | 'text/plain; charset=utf-8'
      | typeof EXCEL_CONTENT_TYPE;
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
  /** CODE-READ-1: a company's own queries, for one request of one person. The
   * local demo only; closed in the real sign-in (ADR-0096, condition 10). */
  readonly companyQueries?: (
    view: RuntimeViewContract.RequestRuntimeView,
  ) => Promise<{
    readonly planned: (
      block: LogicBlockDefinition,
    ) => CompanyQueryPlan | string;
    readonly ask: (question: {
      readonly plan: CompanyQueryPlan | string;
      readonly company: string;
    }) => Promise<CompanyAnswer>;
  }>;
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
  /** DOOR-2: whether an app made this record or wrote in it last. */
  readonly appUnchecked?: (
    view: RuntimeViewContract.RequestRuntimeView,
    entityId: string,
    recordId: string,
  ) => Promise<string | null>;
  /** REPAIR-EDGES-1: the records a bill or invoice was raised from. */
  readonly raisedFrom?: RaisedFromGateway;
  /** BILL-LINES-STAGE-1: what a button that bills lines has not drafted. */
  readonly unbilledLines?: UnbilledLinesGateway;
  /** PART-FOR-JOB-1: ordered for a record, and what an order's lines are for. */
  readonly orderedFor?: OrderedForGateway;
  /** SHOP-PLAN-2: the dates of a work plan written onto its work. */
  readonly workPlanDates?: WorkPlanDatesGateway;
  /** MOVE-IN-1: open bills brought in at the start day. */
  /** BOOKS-MONTH-1: journals that stand ready again each month. */
  readonly repeatingJournals?: RepeatingJournalsGateway;
  /** TICK-ACT-1: one action on several ticked rows, with one yes. */
  readonly tickRun?: TickRunGateway;
  /** BULK-1: the same for all records that match; only in the local demo. */
  readonly bulkJobs?: BulkJobs | null;
  /** The same as an owner of the business sees them, on the company's page. */
  readonly companyJobs?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
  ) => Promise<readonly BulkCompanyJob[]>;
  /** BOOKS-MONTH-1: the cash flow statement of one company. */
  /** CHAT-BLOCK-1: the sources whose rows are live for the person of this
   * request, each with its door. What is not in it has no part on a page. */
  readonly live?: () => Promise<LiveSources>;
  /** AI-BASE-1: the limits of one company's AI; only where chats are kept. */
  readonly aiLimits?: (
    view: RuntimeViewContract.RequestRuntimeView,
    company: string,
  ) => Promise<readonly AiLimit[]>;
  readonly aiLimitNames?: (
    view: RuntimeViewContract.RequestRuntimeView,
  ) => Promise<LimitNames>;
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
    /** Whether a missing right is told: only where the part was placed. */
    told: boolean,
  ) => Promise<CreditsWaiting | 'withheld' | null>;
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
  /** SOURCES-MORE-1: whoever may change the application can make a list over an
   * engine's rows. Not so in the real sign-in until that is reviewed. */
  readonly listsAreMade?: boolean;
  /** Whether Customize offers this person the ready list over a source. */
  readonly offersList?: (
    view: RuntimeViewContract.RequestRuntimeView,
    sourceId: string,
  ) => Promise<boolean>;
  /** BANK-RULES-1: whether this person may draft a change of this kind here. */
  readonly draftsChange?: (
    view: RuntimeViewContract.RequestRuntimeView,
    kind: string,
  ) => Promise<boolean>;
  /** BANK-RULES-1: what a rule for rows would have done, for its review. */
  readonly ruleTrial?: RowRuleTrial;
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
          readonly ownApproval?: {
            readonly label: string;
            readonly version?: true;
          };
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
          readonly ownApproval?: {
            readonly label: string;
            readonly version?: true;
          };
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
  /** OUTSIDE-1: what the agreed time of a record comes to. */
  readonly priceOfTime?: PriceOfTimeGateway;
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
  /** OUTSIDE-1: which records a view of “Show outside” shows. */
  readonly outsideRecords?: OutsideRecordsPageGateway;
  /** OUTSIDE-1: whether those pages are open to people outside. */
  readonly outsideDoors?: OutsideDoorsGateway;
  readonly heldRoles?: HeldRolesPageGateway;
  /** ONE-SHOP-ROLE-1: the result of the one shop that names this person. */
  readonly ownResult?: MyResultPageGateway;
  /** HISTORY-1: who changed what on a record; null where nobody asked for it. */
  readonly recordChanges?: RecordChangesGateway;
  /** SCAN-1: which record a scanned code belongs to. */
  readonly recordCodes?: Pick<RecordCodesGateway, 'find' | 'codesOf'>;
  /** CLOSE-LIST-1: what a press waits for. */
  readonly readyBefore?: ReadyBeforeGateway;
  /** LOST-UNIT-2: who was faster, and which roles may. */
  readonly pressTold?: PressToldGateway;
  /** MERGE-RECORDS-1: one duplicate record becomes another. */
  readonly recordMerges?: RecordMergePageGateway;
  /** BUTTON-ACTS-1: every engine action behind a company's own button. */
  readonly stepButtons?: StepButtonGateway;
  /** RECORD-PARTS-1: what engines work out about one record. */
  readonly figuresOfRecord?: FiguresOfRecord;
  /** OUTSIDE-1-B1: a question on a page of the company's own. */
  readonly engineQuestions?: EngineQuestionsGateway;
  /** The rows of an engine's list that are about one record. */
  readonly rowsOfRecord?: SourceRowsOfRecord;
  /** WORK-LOG: the signed-in person's display name (the viewer value). */
  readonly viewer?: ViewerPageGateway;
  readonly hostedCards?: HostedCardGateway;
  readonly recordImports?: RecordImportGateway;
  /** IMPORT-FILE-1: a list takes a file of records, where its design says so. */
  readonly fileImport?: RecordFileImportGateway;
  /** PAY-FILE-1: the files made of a saved view that keeps them. */
  readonly listFiles?: ListFilesGateway;
  readonly viewportNavigation?: boolean;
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
  /** CODE-SCREEN-1: saved views drawn by the company's own program. Absent
   * where such programs do not run: the table stands there. */
  readonly drawings?: DrawingGateway;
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
  {
    entityId,
    numberFieldId: number,
  }: {
    readonly entityId: string;
    readonly numberFieldId?: string | undefined;
  },
  company: string | null,
  records: readonly { readonly recordId: string }[],
): Promise<OpenedRecord[]> {
  const active = surfaces.filter(
    (s) =>
      s.lifecycle === 'active' && surfaceSourceEntityId(view, s) === entityId,
  );
  const page = active.find((s) => s.surfaceRole === 'record');
  const title = active
    .flatMap((s) => s.list?.columns ?? [])
    .find((c) => c.role === 'title' && !c.reference)?.field;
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
              ...(scope && company && { [scope.operand.parameterId]: company }),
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
                  legalEntitySelection: company ? [company] : [],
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

/**
 * TOTALS-LINE-1: one figure of a record and the records it counted. The
 * record's own read decides everything: who may not open the record, or not
 * read the total, reads here what they read on its page.
 */
async function openedTotalPage(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  gateways: SurfaceRuntimeGateways,
  url: URL,
  binding: CompiledSurfaceDataBinding,
  workspaceContext: WorkspaceContextBar | null,
  company: string | null,
): Promise<SurfaceRuntimeResponse> {
  const page = (statusCode: number, body: string) => ({
    statusCode,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      selection.selected,
      body,
      workspaceContext,
    ),
  });
  const gone = () =>
    renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const asked = openedTotalOf(url);
  const recordId = url.searchParams.get('record');
  const { query } = binding;
  const get = registeredSemanticQueryFromPinnedView(view, query.queryId);
  if (
    !asked ||
    !recordId ||
    get?.queryType !== 'get' ||
    !totalOpens(get, asked.fieldId) ||
    (get.legalEntityScope && !company)
  )
    return gone();
  const read = await gateways.queryGateway
    .invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: get.queryId,
        arguments: {
          recordId,
          includeArchived: false,
          ...(get.legalEntityScope && {
            [get.legalEntityScope.operand.parameterId]:
              get.legalEntityScope.cardinality === 'exactlyOne'
                ? company!
                : [company!],
          }),
        },
      },
      { openTotal: { ...asked, count: TOTAL_RECORDS_PER_PAGE } },
    )
    .catch((error: unknown) => {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    });
  const record = read?.outcome === 'exact' ? read.records[0] : undefined;
  const opened = read?.openedTotal;
  if (!record || !opened) return gone();
  return page(
    opened.kind === 'withheld' ? 403 : 200,
    openedTotalHtml(view, {
      record,
      title: listRecordTitle(selection.selected, record, { view }),
      company,
      asked,
      opened,
      names:
        opened.kind === 'records'
          ? await openedRecords(
              view,
              gateways,
              selection.surfaces,
              { entityId: opened.entityId },
              company,
              opened.records,
            )
          : [],
    }),
  );
}

/** What a page hands its engines, since none of them may import a page. */
export function pageForEngines(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
): EngineRecordAt['page'] {
  const { surfaces } = readCompiledSurfaceManifest(view);
  return {
    typeLabel: (entityId) => resourceLabel(view, entityId),
    value: displayFieldValue,
    nameOf: (entityId, recordId, company) =>
      recordDisplayName(view, surfaces, gateways, entityId, recordId, company),
    issuedNumber: (entityId, recordId, company) =>
      issuedNumber(view, gateways, entityId, recordId, company),
    openDrafts: (drafts, company) =>
      creditDraftsShown(view, surfaces, gateways, drafts, company),
  };
}
/** What the page's own entries are named, read and written with. */
export function pageReadsOf(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string | null,
): PageReads {
  let labels: ReturnType<typeof stepFieldLabels> | undefined;
  return {
    label: (fieldId) => (labels ??= stepFieldLabels(view))(fieldId),
    field: (fieldId) => presentedField(view, fieldId),
    cells: (of, fieldIds, header) =>
      presentCells(view, gateways, company, of, fieldIds, header),
    rowsOf: (asked) => readRowsOf(view, gateways, record, asked, company),
    totalsOf: (entityId, recordIds, fieldIds, relationIds) =>
      totalsOfRecords(
        view,
        gateways.queryGateway,
        entityId,
        recordIds,
        company,
        fieldIds,
        relationIds,
      ),
    isTotal: (fieldId) => isTotal(view, fieldId),
    typeOfTotal: (fieldId) => typeOfTotal(view, fieldId),
    opens: (of, fieldId) => totalLinks(view, of.entityId, company)(of, fieldId),
  };
}

/**
 * RECORD-PARTS-1: what the engines know of the record on this page, for the
 * parts that stand on it and no other. The page names no engine: it takes the
 * sources out of its layout and asks the shared reading half.
 */
async function readKnownParts(
  gateways: SurfaceRuntimeGateways,
  {
    surface,
    surfaces,
    composition,
    ...at
  }: Omit<
    EngineRecordAt,
    'placed' | 'engines' | 'beside' | 'names' | 'page'
  > & {
    readonly surface: CompiledSurfaceDefinition;
    readonly surfaces: readonly CompiledSurfaceDefinition[];
    readonly composition: CompositionData | undefined;
  },
  /** Only the defaults that stand here, for a page that shows no others. */
  stands?: 'afterTables',
): Promise<{
  readonly known: readonly RecordPartAnswer[];
  /** Whether each placed part shows for this record. */
  readonly shows: ReadonlyMap<string, 'yes' | 'no' | 'withheld'>;
}> {
  const page = pageKindOf(surface);
  const pageOf = (entityId: string) =>
    surfaces.find(
      (one) =>
        one.lifecycle === 'active' &&
        one.surfaceRole === 'record' &&
        surfaceSourceEntityId(at.view, one) === entityId,
    );
  const own = {
    view: at.view,
    record: at.record,
    company: at.company,
    children: composition?.children ?? [],
    page: pageReadsOf(at.view, gateways, at.record, at.company),
  };
  const placed = stands ? [] : (page.parts ?? []);
  const shows = await shownParts(own, gateways, placed);
  const parts = stands
    ? defaultPartsFor(page).filter((one) => one.stands === stands)
    : [
        ...placed.filter(({ id }) => shows.get(id) === 'yes'),
        ...defaultPartsFor(page),
      ];
  const [engines, entries] = await Promise.all([
    answersOfRecord(
      {
        ...at,
        engines: gateways,
        page: pageForEngines(at.view, gateways),
        beside: {
          timeEntries: composition?.timeEntries,
          timeWithheld: composition?.timeWithheld,
          clocked: composition?.clocked,
          bookings: composition?.bookings,
          returnCredits: composition?.returnCredits,
          queryId: surface.dataSourceQueryId,
        },
        placed: sourcesOf(placed),
        names: {
          own: entityLabel(surface),
          type: (entityId) => {
            const found = pageOf(entityId);
            return found && entityLabel(found);
          },
          link: (relationId) => relationLabel({ surfaces }, relationId),
          title: (record) => {
            const found = pageOf(record.entityId);
            return found
              ? listRecordTitle(found, record, { view: at.view })
              : 'Record';
          },
        },
      },
      sourcesOf(parts),
    ),
    pagePartAnswers(
      own,
      gateways,
      // What is shown by its form is asked for by the script, at its door.
      parts.map(({ entries: all }) => ({
        entries: all.filter(({ show }) => !isSourceForm(show)),
      })),
    ),
  ]);
  const formed = sourcesOf(
    parts.map(({ entries: all }) => ({
      entries: all.filter(({ show }) => isSourceForm(show)),
    })),
  );
  const served = formed.size ? await gateways.live?.() : undefined;
  const live = [...formed].flatMap((source): RecordPartAnswer[] => {
    const one = served?.of(
      source,
      at.view.engines?.sources.find(({ sourceId }) => sourceId === source),
    );
    return one ? [{ source, columns: [], rows: [], say: [], live: one }] : [];
  });
  return { known: [...engines, ...entries, ...live], shows };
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
    childTables = renderCompositionChildren(
      data,
      related,
      view,
      'all',
      renderDefaultParts(
        {
          data: {
            status: 'READY',
            records: [page.record],
            composition: data,
            ...(await readKnownParts(
              gateways,
              {
                view,
                record: page.record,
                company: scope,
                companies: scope ? [scope] : [],
                working: scope,
                query: url.searchParams,
                surface: recordSurface,
                surfaces,
                composition: data,
              },
              'afterTables',
            )),
          },
          slot: recordSurface.slots[0]!,
          surface: recordSurface,
          surfaces,
          view,
        },
        'afterTables',
      ),
    );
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
    /** CODE-SCREEN-1: a page of ours asks for the drawing in its frame. */
    readonly drawing?: true;
  } | null = null,
  /** NEW-BESIDE-1: the first form, which a small form carries along. */
  besideKept: string | null = null,
): Promise<SurfaceRuntimeResponse> {
  return asBeside(
    view,
    requestUrl,
    await withAddressEditor(view, requestUrl, gateways.addresses, () =>
      renderSurfaceRuntimeWithDataInContext(
        view,
        requestUrl,
        gateways,
        feedback,
        reads,
        besideKept,
      ),
    ),
    besideKept,
  );
}
/** PARTNER-CODES-1: the record a page is about, by the address the script gives:
 * its own page, or a form that changes it. It is only looked up, and read as the
 * person who asks. */
function recordScannedOn(
  view: RuntimeViewContract.RequestRuntimeView,
  address: string | null,
) {
  if (!address?.startsWith('?')) return null;
  const recordId = new URLSearchParams(address).get('record');
  const chosen = selectSurface(view, `/${address}`);
  if ('statusCode' in chosen || !recordId || !UUID_PATTERN.test(recordId))
    return null;
  const entityId = surfaceSourceEntityId(view, chosen.selected);
  return entityId ? { entityId, recordId } : null;
}
/** NEW-BESIDE-1: whatever a small form answers stands without a menu. */
const asBeside = (
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  answer: SurfaceRuntimeResponse,
  /** The first form, where it was carried along. */
  kept: string | null = null,
): SurfaceRuntimeResponse => ({
  ...answer,
  ...(declaresNewBeside(view.projections.surface.payload) && {
    opensBeside: true as const,
  }),
  ...(!answer.besideReturned &&
    isBeside(new URL(requestUrl, 'http://surface-runtime.local')) && {
      html: besidePage(
        withBesideWay(
          answer.html,
          new URL(requestUrl, 'http://surface-runtime.local'),
          kept,
        ),
      ),
      besideForm: true as const,
    }),
});

/** The field the records of a type are called by. */
const calledBy =
  (
    view: RuntimeViewContract.RequestRuntimeView,
    surfaces: readonly CompiledSurfaceDefinition[],
  ) =>
  (entityId: string): string | null =>
    pickerListSurfaceFor(view, surfaces, entityId)?.binding.displayFieldId ??
    null;

/** NEW-BESIDE-1: the type's own form as the small one, where the address asks
 * for that; the page that says why not, where it cannot be. */
async function withBeside(
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  requestUrl: string,
  {
    kept,
    refused,
    submission,
  }: {
    readonly kept: string | null;
    readonly refused?: SurfaceOperationFeedback | null;
    readonly submission?: SurfaceRuntimeSubmission;
  },
): Promise<SelectedSurface | SurfaceRuntimeResponse> {
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  if (!isBeside(url)) return selection;
  const { selected, surfaces } = selection;
  const entityId = surfaceSourceEntityId(view, selected);
  const again =
    refused && 'validation' in refused ? refused.validation : undefined;
  const sent = Object.keys(submission ?? {}).flatMap((name) => {
    const [, id] = /^(?:value|relation|empty):(.+)$/u.exec(name) ?? [];
    return id ? [id] : [];
  });
  const small =
    entityId &&
    besideSurface(view, selected, url, {
      also: new Set([
        ...(again?.fieldIds ?? []),
        ...Object.keys(again?.suggested ?? {}),
        ...sent,
      ]),
      kept: kept ?? again?.besideKept ?? null,
      whole: Boolean(
        again?.message &&
        !again.fieldIds.length &&
        !again.suggested &&
        !again.sameName,
      ),
      surfaces,
      nameFieldId: calledBy(view, surfaces)(entityId),
    });
  return small
    ? { ...selection, selected: small }
    : {
        statusCode: 422,
        html: plainRefusalPage(
          'Not added',
          `“${entityLabel(selected)}” can no longer be added from this form. Nothing was saved.`,
        ),
      };
}

/** NEW-BESIDE-1: what the link asks of the records it takes, added by the
 * ordinary operation under the person's own right. The same form sent again
 * adds it once, and finishes what an earlier try left. */
async function markBeside(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  linkId: string | null,
  company: string | null,
  recordId: string,
  key: string,
): Promise<boolean> {
  const mark = besideMark(view, surfaces, linkId);
  if (!mark) return true;
  const create = besideMarking(view, surfaces, mark);
  if (!create) return false;
  return gateways.operationGateway
    .invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: create.operationId,
        input: {
          recordId: openedRecordKey(key, 'beside mark'),
          values: { ...mark.values },
          relations: { [mark.relationId]: recordId },
          ...(create.systemInputArgumentKey && {
            [create.systemInputArgumentKey]: company,
          }),
        },
        idempotencyKey: openedRecordKey(key, 'beside mark key'),
        confirmationGrant: null,
      },
      gateways.operationMediation.issueInvocation(view, 'UI'),
    )
    .then(
      ({ outcome }) => outcome === 'succeeded',
      () => false,
    );
}

/** NEW-BESIDE-1: what a new record still waits for, in words. */
function besideWaits(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  record: SemanticRecordDto,
): string {
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const move =
      operation.lifecycle === 'active' ? approvedMoveOf(operation) : undefined;
    if (
      move?.entityId !== record.entityId ||
      record.values[move.stateFieldId] !== move.fromStateId
    )
      continue;
    const stage = surfaces
      .flatMap(({ fields }) => fields ?? [])
      .flatMap((field) =>
        field.fieldId === move.stateFieldId && 'options' in field
          ? (field.options ?? [])
          : [],
      )
      .find(({ optionId }) => optionId === move.fromStateId)?.label;
    return ` ${stage ? `It is “${stage}” and` : 'It'} still waits for a yes before “${operation.label}”.`;
  }
  return '';
}
/** The record page a scan was made on, by the address the script gives. It is
 * only looked up: whoever may not open that record is given no button of it. */
function pageScannedOn(
  view: RuntimeViewContract.RequestRuntimeView,
  address: string | null,
) {
  if (!address?.startsWith('?')) return null;
  const url = new URL(`/${address}`, 'http://surface-runtime.local');
  const recordId = url.searchParams.get('record');
  const chosen = selectSurface(view, url.pathname + url.search);
  if (
    'statusCode' in chosen ||
    chosen.selected.surfaceRole !== 'record' ||
    !recordId ||
    !UUID_PATTERN.test(recordId)
  )
    return null;
  try {
    const companies = legalEntitySelectionForSurface(
      readCompiledSurfaceDataBinding(view, chosen.selected),
      url,
    );
    return companies.length > 1
      ? null
      : {
          surface: chosen.selected,
          company: companies[0] ?? null,
          recordId,
          href: readButtonLink(url)?.page ?? url.pathname + url.search,
        };
  } catch {
    return null;
  }
}
/** What a scan of this record starts on the page of its type. */
function startsAnywhere(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  one: ScanChoice,
  where: 'anyPage' | 'link',
): Promise<readonly ScanStarted[]> {
  const page = surfaces.find(
    (surface) =>
      surface.surfaceRole === 'record' &&
      surfaceSourceEntityId(view, surface) === one.entityId,
  );
  if (!page) return Promise.resolve([]);
  const scoped =
    readCompiledSurfaceDataBinding(view, page).query.legalEntityScope !==
    undefined;
  return startsOfRecord(
    view,
    {
      ...(gateways.stepButtons && { stepButtons: gateways.stepButtons }),
      signIn: gateways.contactStaffOrigin !== undefined,
      read: ({ entityId, recordId }) =>
        readShownRecord(
          view,
          surfaces,
          gateways,
          entityId,
          recordId,
          company ?? '',
        ),
      tasks: async (at, record) =>
        new Set(
          at.popupActions && gateways.operationGateway
            ? (
                await availablePopups(
                  view,
                  at.popupActions,
                  record,
                  scoped ? company : null,
                  gateways.operationGateway,
                )
              ).map(({ revision }) => revision.actionId)
            : [],
        ),
      holds: async (_at, record, when) =>
        (
          await shownParts(
            {
              view,
              record,
              company,
              page: pageReadsOf(view, gateways, record, company),
              children: [],
            },
            gateways,
            [{ id: START, when } as never],
          )
        ).get(START) === 'yes',
    },
    page,
    scoped ? company : null,
    one,
    where,
  );
}
/**
 * An address that names a button of a page. A link that somebody made
 * (`button-link.ts`) opens its form, filled in, and never more than the form:
 * first it goes on to the same address as one turn, whose form is done once. A
 * scan starts what the company put on that scan: the same as pressing it, and
 * never a yes. A button that is not there leaves the page itself.
 */
function answerStart(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
): Promise<SurfaceRuntimeResponse> | null {
  const start = readButtonLink(
    new URL(requestUrl, 'http://surface-runtime.local'),
  );
  if (!start) return null;
  const chosen = selectSurface(view, start.page);
  const button =
    'statusCode' in chosen
      ? undefined
      : chosen.selected.popupActions?.find(
          ({ revision }) =>
            revision.actionId === start.actionId &&
            revision.status === 'active',
        )?.revision;
  if (!button)
    return Promise.resolve({ html: '', statusCode: 303, location: start.page });
  const { target, scan } = button;
  const answers = Object.entries(start.answers);
  // Only what the company lets a scan answer goes past the form.
  const byScan =
    start.mark === START &&
    scan !== undefined &&
    (answers.length === 0 ||
      (scan.on === 'page' &&
        answers.length === 1 &&
        scan.fills === stepAskId(button.surface, answers[0]![0])));
  // A Task keeps its own state from the moment it opens; all else is one turn,
  // so that the browser's Back key after the yes finds it done.
  const turns = target.kind === 'engineAction' || target.kind === 'tickedRows';
  if (!byScan && !turns)
    return Promise.resolve({ html: '', statusCode: 303, location: start.page });
  const opened = turnedLink(start.address, start.turn ?? randomUUID());
  if (turns && !start.turn)
    return Promise.resolve({ html: '', statusCode: 303, location: opened });
  const stepKey = linkTurn(view, opened)?.key ?? '';
  if (!byScan)
    return submitSurfaceRuntimeIntent(
      view,
      start.page,
      target.kind === 'engineAction'
        ? {
            stepButton: start.actionId,
            stepStage: 'edit',
            stepKey,
            [OPENED_BY]: opened,
            ...(start.row !== null && { stepRow: start.row }),
          }
        : {
            [TICK_BUTTON]: button.label.text,
            [OPENED_BY]: opened,
            ...Object.fromEntries(
              start.ticked.map((recordId) => [`${TICK_ROW}${recordId}`, '0']),
            ),
          },
      gateways,
      'page',
      true,
      { ...start, mark: FILL },
    );
  return submitSurfaceRuntimeIntent(
    view,
    start.page,
    button.target.kind === 'engineAction'
      ? {
          stepButton: start.actionId,
          stepStage: answers.length ? 'review' : 'open',
          stepKey,
          [OPENED_BY]: opened,
          ...Object.fromEntries(
            answers.map(([id, value]) => [`${ANSWER}${id}`, value]),
          ),
        }
      : { compositionAction: start.actionId },
    gateways,
  );
}
/**
 * SCAN-1: a tag or a QR code with our address. It is opened by a signed-in
 * person, in whichever of their companies the code names something: the page of
 * the record, or the one button the company put on such a scan. Opening it
 * changes nothing; an unknown code and one that is not theirs are one answer.
 */
async function answerCode(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
): Promise<SurfaceRuntimeResponse | null> {
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const code = url.searchParams.get(CODE);
  if (code === null) return null;
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const { surfaces, navigation, selected } = selection;
  const companies = (
    await openAccountsCompanies(view, gateways.queryGateway)
  ).map(({ recordId }) => recordId);
  const found = new Map<string, readonly ScanStarted[]>();
  // A tag says a code nearly always, and that is one read for each company. Only
  // where none has it are the numbers of every type looked through.
  const looks = [
    ...(companies.length ? companies : [null]).map((company) => ({
      company,
      only: 'codes' as const,
    })),
    ...(companies.length
      ? companies.slice(0, MOST_COMPANIES_OF_CODE)
      : [null]
    ).map((company, at) => ({
      company,
      only: 'numbers' as const,
      shared: at === 0,
    })),
  ];
  for (const { company, ...look } of looks) {
    if (look.only === 'numbers' && look.shared && found.size) break;
    const { records } = await recordsNamed(
      {
        view,
        company,
        queries: gateways.queryGateway,
        codes: gateways.recordCodes,
        ...look,
      },
      code,
    );
    for (const one of scanChoices(view, surfaces, company, records)) {
      const key = `${one.entityId} ${one.recordId}`;
      if (found.has(key)) continue;
      const starts = await startsAnywhere(
        view,
        gateways,
        surfaces,
        company,
        one,
        'link',
      );
      found.set(
        key,
        starts.length
          ? starts.map((start) => ({
              href: start.href,
              label: `${one.label}: ${start.label}`,
            }))
          : [{ label: one.label, href: one.href }],
      );
    }
  }
  const all = [...found.values()].flat();
  if (all.length === 1)
    return { html: '', statusCode: 303, location: all[0]!.href };
  // Hidden and unknown are one answer.
  const ref: SurfaceMessageRef = {
    code: all.length ? 'SCAN_SEVERAL' : 'SCAN_NO_MATCH',
  };
  return {
    html: shellDocument(
      view,
      surfaces,
      navigation,
      selected,
      `<section class="panel" role="status" ${messageAttributes(ref)}>${messageBody(ref, '', 'h1')}${
        all.length
          ? `<ul>${all.map(({ href, label }) => `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`).join('')}</ul>`
          : companies.length > MOST_COMPANIES_OF_CODE
            ? `<p>Codes were looked for in all your companies, and numbers in ${String(MOST_COMPANIES_OF_CODE)} of the ${String(companies.length)}. Open the company you mean and search there.</p>`
            : ''
      }</section>`,
      null,
    ),
    statusCode: all.length ? 200 : 404,
  };
}
/** Numbers are looked through in so many companies of a person, for one tag. */
const MOST_COMPANIES_OF_CODE = 20;
/**
 * SCAN-1: the page's own script asks what a scanned code names here, in the
 * company its page works in. It is read as the person who asks, and only told:
 * nothing is changed by it, and it is no page of its own.
 */
async function answerScan(
  view: RuntimeViewContract.RequestRuntimeView,
  asked: URLSearchParams,
  gateways: SurfaceRuntimeGateways,
): Promise<SurfaceRuntimeResponse | null> {
  const code = asked.get('scanned');
  if (code === null) return null;
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const wanted = asked.get('scannedFor');
  const company = wanted && UUID_PATTERN.test(wanted) ? wanted : null;
  // PARTNER-CODES-1: what the form names. It only narrows whose codes are asked.
  const typed = asked
    .getAll('scannedWith')
    .slice(0, 20)
    .flatMap((one) => {
      const [entityId, recordId] = one.split(' ');
      return entityId && recordId && UUID_PATTERN.test(recordId)
        ? [{ entityId, recordId }]
        : [];
    });
  // A link of a saved record is no box any more, and a pop-up shows none of the
  // page behind it: a partner that is not chosen there is the saved record's.
  const on = recordScannedOn(view, asked.get('scannedOn'));
  const saved = on
    ? await partnersOf({ view, company, queries: gateways.queryGateway }, on)
    : [];
  const named = [
    ...typed,
    ...saved.filter(
      ({ entityId }) => !typed.some((one) => one.entityId === entityId),
    ),
  ];
  const { records, nameOnly } = await recordsNamed(
    {
      view,
      company,
      queries: gateways.queryGateway,
      codes: gateways.recordCodes,
      named,
    },
    code,
  );
  const choices = scanChoices(view, selection.surfaces, company, records);
  const here = pageScannedOn(view, asked.get('scannedOn'));
  const starts = new Map<ScanChoice, readonly ScanStarted[]>();
  for (const one of choices) {
    const found = here ? await startsHere(view, gateways, here, one) : [];
    starts.set(
      one,
      found.length
        ? found
        : await startsAnywhere(
            view,
            gateways,
            selection.surfaces,
            company,
            one,
            'anyPage',
          ),
    );
  }
  return {
    html: renderScanAnswer(choices, nameOnly, (one) => starts.get(one) ?? []),
    statusCode: 200,
  };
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
    /** CODE-SCREEN-1: a page of ours asks for the drawing in its frame. */
    readonly drawing?: true;
  } | null = null,
  besideKept: string | null = null,
): Promise<SurfaceRuntimeResponse> {
  assertRequestRuntimeView(view);
  const rendered = async (
    render: () => SurfaceRuntimeResponse,
  ): Promise<SurfaceRuntimeResponse> => {
    await reads?.finishReads();
    return render();
  };
  const askedUrl = new URL(requestUrl, 'http://surface.local');
  // PAGES-1: in a frame of ours stand records, their forms and the answers to
  // their presses; any other page belongs in the whole window.
  if (drawnAs() === 'frame' && !standsInFrame(view, requestUrl))
    return awayFromFrame(askedUrl.pathname + askedUrl.search);
  // A piece is one list of a page: no scan and no start of a button is its.
  if (drawnAs() !== 'piece') {
    const scanned = await answerScan(view, askedUrl.searchParams, gateways);
    if (scanned) return scanned;
    if (drawnAs() === undefined) {
      if (askedUrl.searchParams.has(SIDE_PARAMETER))
        return renderSideParts(view, askedUrl, gateways, reads?.finishReads);
      const ownPage = askedUrl.searchParams.has(OWN_PAGE_PARAMETER)
        ? await renderOwnPage(view, askedUrl, gateways, reads?.finishReads)
        : null;
      if (ownPage) return ownPage;
    }
    const opened =
      answerStart(view, requestUrl, gateways) ??
      (await answerCode(view, requestUrl, gateways));
    if (opened) return opened;
  }
  const first = await renderFirstPage(
    view,
    askedUrl,
    gateways,
    reads?.finishReads,
  );
  if (first) return first;
  const chosen = selectSurface(view, requestUrl);
  const shown =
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
  const pressed =
    'statusCode' in shown
      ? shown
      : await withTickPress(
          view,
          gateways,
          shown,
          new URL(requestUrl, 'http://surface.local').searchParams.get(
            'record',
          ),
        );
  const unmarked = new URL(requestUrl, 'http://surface.local');
  const marked =
    isBeside(unmarked) && !feedback ? besideTurned(unmarked) : null;
  if (marked) return { statusCode: 303, location: marked, html: '' };
  const selection =
    'statusCode' in pressed
      ? pressed
      : await withBeside(view, pressed, requestUrl, {
          kept: besideKept,
          refused: feedback,
        });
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
  if (selection.selected.surfaceRole === 'form' && !selection.selected.beside)
    await loadBeside(
      view,
      selection.surfaces,
      gateways,
      legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null,
      calledBy(view, selection.surfaces),
    );
  // Which papers were not sent is told by a list of the company's own now.
  if (
    url.searchParams.get('sending') === 'notSent' &&
    selection.selected.list &&
    !selection.selected.list.source
  )
    return renderListAddress(
      view,
      gateways,
      PAPERS_SOURCE,
      {
        title: 'Issued papers',
        instead:
          'Whether a paper was sent stands on the paper, on its own page.',
      },
      { company: legalEntitySelection },
    );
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
  // PAGES-1: a piece stands in the company its page has proved already.
  const entry =
    explicitReport || names || drawnAs() === 'piece'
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
      rightsAsked(view, selection, binding, legalEntitySelection),
      () => tickMayOpenForm(view, selection, binding),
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
  const shellCompany =
    legalEntitySelection.length === 1
      ? legalEntitySelection[0]!
      : (entry?.selected ?? landingContext?.selectedRecordId ?? null);
  await loadQueueCounts(
    view,
    selection.navigation,
    selection.surfaces,
    gateways.queryGateway,
    shellCompany,
    gateways.clock?.() ?? new Date(),
  );
  await loadShellCalls(
    view,
    selection.surfaces,
    gateways.queryGateway,
    shellCompany,
    gateways.clock?.() ?? new Date(),
  );
  if (
    !names &&
    !building &&
    selection.selected.surfaceRole === 'record' &&
    url.searchParams.has('open')
  )
    return openedTotalPage(
      view,
      selection,
      gateways,
      url,
      binding,
      workspaceContext,
      legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null,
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
  // BOOKS-EASE-1: what the boxes of a form are picked from, for its company.
  if (selection.selected.surfaceRole === 'form')
    await picksOfForm(
      view,
      gateways.rowsOfRecord,
      companyOfForm(binding, url),
      formFieldIds(selection.selected),
    );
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
      // SCAN-1: one answer for codes, numbers and other names. One record
      // opens; several are asked, never the first taken.
      const found = await recordsNamed(
        {
          view,
          company,
          queries: gateways.queryGateway,
          codes: gateways.recordCodes,
        },
        code,
      ).catch(() => null);
      const { records, nameOnly } = found ?? { records: [], nameOnly: false };
      const choices = scanChoices(view, selection.surfaces, company, records);
      if (choices.length === 1)
        return { html: '', statusCode: 303, location: choices[0]!.href };
      scan = {
        code,
        outcome: !found
          ? 'SCAN_NOT_READ'
          : choices.length
            ? 'SCAN_SEVERAL'
            : nameOnly
              ? 'SCAN_NOT_EXACT'
              : 'SCAN_NO_MATCH',
        ...(choices.length ? { choices } : {}),
      };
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
    const landing =
      landingSurface(selection.navigation, selection.surfaces)?.surfaceId ===
      selection.selected.surfaceId;
    const nothingWaits =
      tiles.length > 0 && tiles.every((tile) => tile.count === 0);
    const starter =
      gateways.starterInvite &&
      landing &&
      nothingWaits &&
      (await nothingEntered(
        view,
        launcher,
        selection.surfaces,
        company,
        gateways.queryGateway,
        now,
      ).catch(() => false))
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
    const overSource = sourceChoicesOf(registered) !== null;
    const source = overSource
      ? await gateways.queryGateway.sourceReport(view, registered)
      : null;
    const request = reportRequest(registered, url, reportCompany, source);
    // EXCEL-OUT-1: a file is read by a person: it names the company.
    if (request.export) {
      const named = (
        await openAccountsCompanies(view, gateways.queryGateway)
      ).find(({ recordId }) => recordId === reportCompany)?.label;
      if (named) request.export.companyName = named;
    }
    const note = voidPapersNote(
      registered,
      request,
      url,
      paperOf(view, registered)?.stateFieldId,
    );
    // REPORT-TWO-1: a report over sources opens a figure in its own reader.
    if (!overSource && url.searchParams.has('open')) {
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
                  {
                    entityId: reportOpensEntity(registered),
                    numberFieldId: paperOf(view, registered)?.numberFieldId,
                  },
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
    if (answer.kind === 'csv' || answer.kind === 'xlsx')
      return {
        statusCode: 200,
        html: '',
        download: {
          body: answer.bytes,
          contentType:
            answer.kind === 'csv'
              ? 'text/csv; charset=utf-8'
              : EXCEL_CONTENT_TYPE,
          fileName: exportFileName(
            selection.selected.label,
            new Date(),
            answer.kind,
          ),
        },
      };
    if (overSource)
      return renderSelectedSurface(
        view,
        selection,
        {
          status: 'READY',
          records: [],
          reportLinks: [registered.surfaceId],
          reportCompany,
          reportHtml: sourceReportHtml(
            registered,
            source,
            url,
            await companyCalled(
              view,
              gateways.queryGateway,
              selection.surfaces,
              reportCompany,
              workspaceContext,
            ),
            answer,
            canExport,
            ({ typeId, recordId }) =>
              recordPageHref(
                view,
                selection.surfaces,
                { entityId: typeId, recordId },
                reportCompany,
              ),
            reportChartHtml,
          ),
        },
        feedback,
        [],
        sourceReportStatus(answer.kind),
        legalEntitySelection,
        workspaceContext,
      );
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
          (await companyCalled(
            view,
            gateways.queryGateway,
            selection.surfaces,
            reportCompany,
            workspaceContext,
          )) || `Company ${reportCompany}`,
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
  const exportKind = url.searchParams.get('export');
  if (declaredList && (exportKind === 'csv' || exportKind === 'xlsx')) {
    return exportDeclaredList(
      view,
      selection.selected,
      binding,
      declaredList.list,
      declaredList.state,
      url,
      gateways,
      declaredList.now,
      exportKind,
      { workspaceContext, selection },
    );
  }
  const draftId = url.searchParams.get(DRAWING_DRAFT);
  const drawing = declaredList
    ? draftId
      ? await drawingOfDraft(
          view,
          gateways,
          draftId,
          selection.selected.surfaceId,
          declaredList.state.viewId,
        )
      : await drawingOfView(
          gateways.drawings,
          view,
          selection.selected.surfaceId,
          declaredList.state.viewId,
        )
    : null;
  if (declaredList && reads?.drawing)
    return drawingRows(
      view,
      gateways,
      selection,
      binding,
      declaredList,
      drawing,
      url,
    );
  // Something it needs is kept from this person: the table, and a sentence.
  const drawingHidden =
    drawing?.columns.some(
      ({ columnId, canBeHidden }) =>
        !canBeHidden &&
        !declaredList!.list.columns.some((one) => one.columnId === columnId),
    ) ?? false;
  const drawingMode = url.searchParams.get(DRAWING);
  const stand =
    drawing &&
    !drawingHidden &&
    drawingMode !== 'table' &&
    drawingMode !== 'frame'
      ? {
          drawing,
          addresses: drawingAddresses(
            drawnListParameters(
              view,
              selection.selected,
              declaredList!.state,
              legalEntitySelection,
            ),
            drawing,
          ),
          onlyOwn: await drawnFromOwnAlone(
            view,
            gateways.queryGateway,
            declaredList!.list,
            binding.query.queryId,
            legalEntitySelection,
          ),
        }
      : null;
  if (stand && drawingMode === 'wall') {
    await reads?.finishReads();
    const { list, state } = declaredList!;
    const saved = list.views.find((one) => one.viewId === state.viewId);
    return {
      statusCode: 200,
      html: drawingWall(
        stand.drawing,
        stand.addresses,
        stand.onlyOwn,
        saved
          ? `${selection.selected.label}, ${saved.label}`
          : selection.selected.label,
        [SURFACE_STYLESHEET.href, drawingStylesheetHref],
      ),
      holdsDrawing: true,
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
        stand !== null,
      );
      // FIND-AND-NOTICE-1: the one record that is exactly what was typed opens
      // at once.
      const [only] =
        data.status === 'READY' && data.result?.listCoverage?.sure
          ? data.records
          : [];
      const source = sourceOfList(view, declaredList.list);
      const opens = only && source ? standsForRecord(source, only) : null;
      const page =
        opens &&
        selection.surfaces.find(
          (surface) =>
            surface.surfaceRole === 'record' &&
            surfaceSourceEntityId(view, surface) === opens.entityId,
        );
      // On a page of the company's own the one row stands there and opens beside.
      if (opens && page && drawnAs() !== 'piece')
        return {
          html: '',
          statusCode: 303,
          location: scopedSurfaceHref(view, page, workspaceContext, {
            record: opens.recordId,
          }),
        };
      if (data.status === 'READY' && data.declaredList && !stand) {
        // SCREENS-UPGRADE-1: rows are typed into through the Edit form's own
        // update, so only where this person may use it. A drawing has no rows
        // to type into and no buttons beside them.
        const edit = await recordEdit(
          view,
          selection.surfaces,
          selection.selected,
          legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null,
          gateways,
        );
        if (edit)
          data = {
            ...data,
            declaredList: {
              ...data.declaredList,
              edit,
              cell: url.searchParams.get('cell'),
              saved: url.searchParams.get('saved'),
            },
          };
        const rowButtons = await loadRowButtons(
          view,
          findRelatedSurface(
            view,
            selection.selected,
            selection.surfaces,
            'record',
          ),
          compositionScope ?? null,
          gateways.operationGateway,
          !!edit,
        );
        if (rowButtons.length && data.declaredList)
          data = {
            ...data,
            declaredList: { ...data.declaredList, rowButtons },
          };
      }
      if (
        data.status === 'READY' &&
        data.declaredList &&
        gateways.contactStaffOrigin
      )
        data = {
          ...data,
          declaredList: {
            ...data.declaredList,
            staffOrigin: gateways.contactStaffOrigin,
          },
        };
      // What stands on a list of records is asked by its type; rows an engine
      // gives are no records of one.
      const ofRecords = !declaredList.list.source;
      if (drawing && data.status === 'READY')
        data = {
          ...data,
          drawing: stand
            ? {
                html: drawingStand(
                  stand.drawing,
                  stand.addresses,
                  stand.onlyOwn,
                ),
              }
            : {
                note: drawingTableNote(
                  drawing,
                  drawingAddresses(
                    drawnListParameters(
                      view,
                      selection.selected,
                      declaredList.state,
                      legalEntitySelection,
                    ),
                    drawing,
                  ),
                  drawingHidden,
                ),
              },
        };
      if (data.status === 'READY') {
        const stepButtons = await pageStepButtons(
          view,
          selection.selected,
          url.pathname + url.search,
          compositionScope ?? null,
          null,
          gateways,
        );
        if (stepButtons.length)
          data = {
            ...data,
            stepButtons: stepButtons.map(({ html }) => html).join(''),
          };
        const beside = await rowStepButtons(
          view,
          selection.selected,
          url.pathname + url.search,
          compositionScope ?? null,
          data.records,
          gateways.stepButtons,
        );
        if (beside) data = { ...data, beside };
      }
      if (
        ofRecords &&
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
        ofRecords &&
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
      // LOT-TRACE-1: a record whose reserved goods are held reads as covered.
      if (
        ofRecords &&
        gateways.stockNumbers?.heldFor &&
        compositionScope &&
        data.status === 'READY' &&
        data.records.length
      ) {
        const held = await gateways.stockNumbers
          .heldFor(
            view as never,
            compositionScope,
            binding.query.sourceEntityId,
            data.records.map(({ recordId }) => recordId),
          )
          .catch(() => null);
        if (held?.size)
          data = {
            ...data,
            keptHeld: new Map([...held].map(([id, { short }]) => [id, short])),
          };
      }
      // OTHER-NAMES-1: a record that was found by another name says by which.
      if (
        ofRecords &&
        data.status === 'READY' &&
        data.records.length &&
        data.result?.listCoverage?.search.trim()
      ) {
        const alsoCalled = await foundByName(
          { view, company: compositionScope, queries: gateways.queryGateway },
          binding.query.sourceEntityId,
          data.result.listCoverage.search,
          data.records.map(({ recordId, values, displayValues }) => ({
            recordId,
            texts: [
              ...Object.values(values),
              ...Object.values(displayValues ?? {}),
            ],
          })),
        )
          // The list itself still shows.
          .catch(() => null);
        if (alsoCalled?.size) data = { ...data, alsoCalled };
      }
      if (
        ofRecords &&
        data.status === 'READY' &&
        legalEntitySelection.length === 1 &&
        selection.selected.surfaceRole === 'list' &&
        // A line is billed with its record, on that record's list.
        billsAlone(view, gateways.chargesSoFar, binding.query.sourceEntityId)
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
        selection.selected.surfaceRole === 'list'
      ) {
        const ticks = await ticksFor(
          view,
          gateways,
          selection.selected,
          binding,
          url,
          data.records,
        );
        const bulk =
          ticks &&
          (await bulkFor(
            view,
            gateways,
            selection,
            binding,
            url,
            ticks.actions,
            data.result?.listCoverage?.totalCount ?? 0,
          ));
        if (ticks) data = { ...data, ticks: bulk ? { ...ticks, bulk } : ticks };
      }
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
      if (
        data.status === 'READY' &&
        data.records[0] &&
        selection.selected.surfaceRole === 'record' &&
        gateways.stockNumbers?.heldFor &&
        compositionScope &&
        !url.searchParams.has('print')
      ) {
        const { recordId, entityId } = data.records[0];
        const held = await gateways.stockNumbers
          .heldFor(view as never, compositionScope, entityId, [recordId])
          .catch(() => null);
        const note = held?.get(recordId)?.long;
        if (note) data = { ...data, recordNote: note };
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
          compositionScope &&
          selection.selected.surfaceRole === 'record' &&
          !url.searchParams.has('print')
        ) {
          const page = data.records[0]!;
          const accountsAsked = await gateways.operationGateway
            .lineAccountsToChoose(view, page, compositionScope)
            .catch(() => null);
          if (accountsAsked) data = { ...data, accountsAsked };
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
          const listed = page.children.filter(
            (child) =>
              child.status === 'ready' &&
              !child.namesWithheld &&
              child.definition.parent?.ownership === 'parentScopedChild' &&
              child.definition.parent.value.source === 'record' &&
              child.definition.columns.filter((column) => column.reference)
                .length >= 2 &&
              child.rows.length > 0,
          );
          // The first lines, by their usual ID or the first shown; the read
          // itself decides whether they are the ones a price is compared of.
          const lines =
            listed.find(
              (child) =>
                child.rows[0]!.record.entityId ===
                page.record.entityId + '_lines',
            ) ?? listed[0];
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
      }
      // RECORD-PARTS-1: what the engines know of this record, for the parts
      // that stand on its page and no other.
      if (
        data.status === 'READY' &&
        data.records[0] &&
        selection.selected.surfaceRole === 'record' &&
        !url.searchParams.has('print')
      ) {
        const { known, shows } = await readKnownParts(gateways, {
          view,
          surface: selection.selected,
          surfaces: selection.surfaces,
          composition: data.composition,
          record: data.records[0],
          company: compositionScope,
          companies: legalEntitySelection,
          working:
            entry?.selected ?? workspaceContext?.selectedRecordId ?? null,
          query: url.searchParams,
        });
        if (known.length || shows.size) data = { ...data, known, shows };
        if (gateways.stepButtons && hasEngineButtons(selection.selected)) {
          const buttons = await gateways.stepButtons
            .offered(view, {
              surfaceId: selection.selected.surfaceId,
              company: compositionScope,
              recordId: data.records[0]!.recordId,
              // Of a removed record only what puts it right is offered.
              archived: data.records[0]!.archived,
            })
            .catch(() => []);
          data = {
            ...data,
            partButtons: { url: url.pathname + url.search, buttons },
          };
        }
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
        const waitingFor =
          compositionScope ??
          (legalEntitySelection.length <= 1 ? company : undefined);
        const journalReversal =
          waitingFor && !url.searchParams.has('print')
            ? await gateways.journalReversals
                ?.ofJournal(view, waitingFor, data.records[0])
                .catch(() => null)
            : undefined;
        if (company)
          data = {
            ...data,
            ...(journalReversal && { journalReversal }),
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
                  (await heldMoneyDetails(
                    view,
                    gateways,
                    data.records[0],
                    company,
                    binding,
                    selection.surfaces,
                  ))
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
        selection.selected.surfaceRole === 'form'
      ) {
        const formButtons = await loadRowButtons(
          view,
          findRelatedSurface(
            view,
            selection.selected,
            selection.surfaces,
            'record',
          ),
          compositionScope ?? null,
          gateways.operationGateway,
          false,
          'form',
        );
        if (formButtons.length) data = { ...data, formButtons };
      }
      if (data.status === 'READY' && data.composition) {
        // SCREENS-UPGRADE-1: a line page's own buttons, on each of its rows.
        const lineButtons: Record<string, readonly RowButton[]> = {};
        for (const { definition } of data.composition.children) {
          const found = await loadRowButtons(
            view,
            linePageOf(view, definition),
            compositionScope ?? null,
            gateways.operationGateway,
            false,
          );
          if (found.length) lineButtons[definition.datasetId] = found;
        }
        if (Object.keys(lineButtons).length)
          data.composition.rowButtons = lineButtons;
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
      // SCREENS-UPGRADE-1: opened from a timeline bar, with its new dates.
      const barOf = url.searchParams.get(MOVE_TIMELINE);
      const moved =
        barOf &&
        data.status === 'READY' &&
        selection.selected.surfaceRole === 'form' &&
        data.records[0] &&
        !data.records[0].archived
          ? selection.surfaces.find(
              (s) => s.surfaceId === barOf && s.lifecycle === 'active',
            )
          : undefined;
      if (moved && data.status === 'READY') {
        const proposed = proposedDates(
          moved,
          data.records[0]!,
          url.searchParams,
          formFieldLabels(view, selection.selected, selection.surfaces, 'edit'),
        );
        // What is greyed out on this record is never sent changed: then the
        // bar proposes nothing, and says so.
        const page = findRelatedSurface(
          view,
          selection.selected,
          selection.surfaces,
          'record',
        );
        const look = pageLook(page, data.records[0]);
        const kept =
          proposed &&
          Object.keys(proposed.values).some(
            (fieldId) => look?.greyedOut(fieldId) !== undefined,
          );
        if (proposed)
          data = {
            ...data,
            proposedDates: kept
              ? {
                  ...proposed,
                  values: {},
                  words:
                    'A date of this record is greyed out, so the dates are unchanged.',
                }
              : proposed,
          };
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
          data = {
            ...data,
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
    // DOOR-2: read before anybody releases, sends or books it.
    if (
      data.status === 'READY' &&
      gateways.appUnchecked &&
      selection.selected.surfaceRole === 'record' &&
      data.records.length === 1 &&
      !data.records[0]!.archived
    ) {
      const [{ entityId, recordId }] = data.records as [SemanticRecordDto];
      const unchecked = await gateways.appUnchecked(view, entityId, recordId);
      if (unchecked) data = { ...data, unchecked };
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
    const why =
      code === 'LIST_REFUSED' ? refusalWords(error)?.sentence : undefined;
    data = { code, status: 'DIAGNOSTIC', ...(why && { why }) };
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
              !isDeepStrictEqual(
                result.charge?.comparison,
                charge?.comparison,
              ) ||
              (charge?.comparison !== undefined &&
                (!charge.prefix ||
                  !options?.deliveries.some(
                    (d) =>
                      d.target === charge.target &&
                      d.comparisons?.some(
                        (o) =>
                          o.account === charge.account &&
                          !!charge.comparison &&
                          o.target === comparisonKey(charge.comparison),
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
                stock === 'receiveAgainstSupplyWithCost' ||
                stock === 'receiveWithCost') &&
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
                  shown.refund.heldFor !== refundRequest.heldFor ||
                  shown.refund.standsOn !== refundRequest.standsOn))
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
                  ...(shown.stepsOpen && { stepsOpen: shown.stepsOpen }),
                  ...(shown.stepValues && { stepValues: shown.stepValues }),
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
  if (
    (data.status === 'READY' || data.status === 'EMPTY') &&
    selection.selected.surfaceRole === 'list' &&
    reportCompany
  ) {
    const reportLinks: string[] = [];
    for (const s of selection.surfaces) {
      if (
        s.lifecycle === 'active' &&
        s.report?.body.source.listSurfaceId === selection.selected.surfaceId &&
        // Over records: beside a declared List that has some, as before.
        (s.report.body.version === SOURCE_REPORT_VERSION ||
          (data.status === 'READY' && selection.selected.list)) &&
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
    const fileImports: FileImportLink[] = [];
    for (const page of company
      ? fileImportsFor(
          view.projections.surface.payload,
          binding.query.sourceEntityId,
        )
      : []) {
      const target = fileImportTarget(
        view,
        selection,
        binding.query.queryId,
        company!,
        page.id,
      );
      if (target && (await gateways.fileImport.offers(view, target)))
        fileImports.push({
          href: fileImportHref(selection.selected, target.company, page.id),
          label: page.title ?? 'Import from a file',
        });
    }
    if (fileImports.length) data = { ...data, fileImports };
  }
  // PAY-FILE-1: the files of a view that keeps them, and the press for one more.
  if (declaredList && (data.status === 'READY' || data.status === 'EMPTY')) {
    const { list, state } = declaredList;
    const host: FilePageHost = {
      view,
      surface: selection.selected,
      binding,
      list,
      state,
      url,
      gateways,
      now: declaredList.now,
      workspaceContext: workspaceContext ?? null,
      selection,
    };
    const of = filesOf(host);
    if (
      gateways.listFiles &&
      of &&
      list.views.find((one) => one.viewId === state.viewId)?.file?.once
    ) {
      const place = await placeOf(host);
      data = {
        ...data,
        keptFiles: {
          made: filesMade(
            place,
            await gateways.listFiles.read(view, of, { viewId: state.viewId! }),
          ),
          press:
            place.may && data.status === 'READY'
              ? makeButton(place, data.result?.listCoverage?.totalCount ?? 0)
              : '',
        },
      };
    }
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
  const list = of.find(
    (surface) => surface.surfaceRole === 'list' && !surface.list?.source,
  );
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

/** What the page of a record asks before it offers; undefined on any other
 * page, and where the company of the record is not known. */
const rightsAsked = (
  view: RuntimeViewContract.RequestRuntimeView,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  companies: readonly string[],
) =>
  selection.selected.surfaceRole === 'record' &&
  (!binding.query.legalEntityScope || companies.length === 1)
    ? { lines: lineWrites(view, selection) }
    : undefined;

/** ROLE-SHARED-2: a form with lines is no form a tick presses. */
const tickMayOpenForm = (
  view: RuntimeViewContract.RequestRuntimeView,
  { surfaces }: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
) =>
  !surfaces.some(
    (surface) =>
      surface.documentEditor &&
      surfaceSourceEntityId(view, surface) === binding.query.sourceEntityId,
  );

/** The writes of lines that the form of this record's page makes. */
function lineWrites(
  view: RuntimeViewContract.RequestRuntimeView,
  { selected, surfaces }: SelectedSurface,
): readonly string[] {
  const form = surfaces.find(
    ({ documentEditor, lifecycle }) =>
      lifecycle === 'active' &&
      documentEditor?.recordSurfaceId === selected.surfaceId,
  )?.documentEditor?.lineFormSurfaceId;
  const surface = surfaces.find(({ surfaceId }) => surfaceId === form);
  return surface
    ? readCompiledSurfaceDataBinding(view, surface).operations.flatMap(
        ({ intent, operationId }) =>
          intent === 'create' || intent === 'update' ? [operationId] : [],
      )
    : [];
}

export async function offeredSurfaceOperations(
  view: RuntimeViewContract.RequestRuntimeView,
  operations: CompiledSurfaceDataBinding['operations'],
  surface: CompiledSurfaceDefinition,
  gateway: Pick<SemanticOperationGateway, 'previewTaskEligibility'> &
    Partial<Pick<SemanticOperationGateway, 'previewTickPress'>>,
  legalEntitySelection: readonly string[],
  previewListCreate = false,
  /** SMALL-CURES-1: the page of a record offers nothing its reader has no
   * right to; `lines`: what its form writes beside the record itself. Absent
   * where the record's company is not known: the press answers there. */
  asked?: { readonly lines: readonly string[] },
  /** ROLE-SHARED-2: whether a role's tick may open the form of this type; asked
   * only for who has no right of their own to it. */
  formByTick: () => boolean = () => false,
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
    (asked !== undefined && operation.intent !== 'create') ||
    (previewListCreate && operation.intent === 'create') ||
    Boolean(previewTransitions && operation.transition);
  if (!operations.some(needsPreview)) return operations;
  const company =
    legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null;
  const decisions = await Promise.all(
    operations.map(async (operation) => {
      if (!needsPreview(operation)) return operation;
      // ROLE-SHARED-2: this form was asked for a tick already, and an action
      // that is kept from some role is not kept from this one.
      if (
        surface.tickPress &&
        (operation.intent === 'create' || operation.intent === 'update')
      )
        return operation;
      try {
        // A form that writes lines is there for who may write one of them.
        for (const operationId of [
          operation.operationId,
          ...(operation.intent === 'update' ? (asked?.lines ?? []) : []),
        ])
          if (
            (await gateway.previewTaskEligibility(
              view,
              [operationId],
              company,
            )) === 'eligible'
          )
            return operation;
        // ROLE-SHARED-2: "New" on the list and "Edit" on the record's page, for
        // whom a tick opens the form. Whether this one record is theirs to
        // correct is said when the form opens, never here.
        return (operation.intent === 'create' ||
          operation.intent === 'update') &&
          formByTick() &&
          (await gateway.previewTickPress?.(view, operation.operationId, null))
            ?.companyIds.length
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
          .map(namedChoice(view, shared.records, labelFieldId))
          .sort((left, right) => left.label.localeCompare(right.label));
        return [
          reference.field,
          Object.freeze({
            options: Object.freeze(options),
            takes: query.sourceEntityId,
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
  /** CODE-SCREEN-1: the view is drawn, so its table is not read as well. */
  drawn = false,
): Promise<SurfaceDataRenderState> {
  if (sourceOfList(view, list) === null)
    return { code: 'LIST_SOURCE_GONE', status: 'DIAGNOSTIC' };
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
  const savedGroups = (of: SurfaceList['views']) =>
    of.map((candidate) => ({
      viewId: candidate.viewId,
      filters: declaredViewFilters(list, state, candidate, true),
      ...(declaredViewerFilters(candidate).length > 0
        ? { viewerFilters: declaredViewerFilters(candidate) }
        : {}),
      ...(candidate.linked
        ? { linkedFilters: declaredLinkedFilters(list, candidate) }
        : {}),
      ...(candidate.conditions ? { conditions: candidate.conditions } : {}),
    }));
  // SMART-LIST-1: an engine works its rows out once for the page and its tabs.
  // Where no saved view is left for this person, there is no tab to count.
  const withTabs = () => {
    const tabs = list.source
      ? savedGroups(list.views.filter((candidate) => candidate.layout))
      : [];
    return tabs.length ? tabs : undefined;
  };
  const readPage = (listState: DeclaredListState, withheld: WithheldFigures) =>
    queryGateway.invoke(view, {
      arguments: argumentsFor(
        drawn ? 'count' : 'page',
        listState,
        withheld,
        undefined,
        withTabs(),
      ),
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
    // A tab that goes by a figure is counted alone: where its engine cannot
    // answer, only that tab is without a number.
    const alone = savedViews.filter(
      (candidate) => comparedFigures(candidate.conditions).length > 0,
    );
    for (const batch of [
      savedViews.filter((candidate) => !alone.includes(candidate)),
      ...alone.map((candidate) => [candidate]),
    ].filter(({ length }) => length > 0)) {
      try {
        const groups = savedGroups(batch);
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
  const told = list.source ? result.listCoverage?.viewCounts : undefined;
  const counts = told
    ? Object.fromEntries(
        told.map(({ viewId, totalCount }) => [viewId, totalCount]),
      )
    : await viewCounts(withheld);
  const data = dataState(result);
  return data.status === 'READY'
    ? {
        ...data,
        declaredList: {
          counts,
          now,
          ...withheldRenderData(withheld),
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

export function documentSendPanel(input: {
  readonly state: SendingState;
  /** Null: what was recorded could not be read. */
  readonly sending: DocumentSending | null;
  readonly may: Readonly<Record<DocumentSendAction, boolean>>;
  readonly print: { readonly href: string; readonly label: string } | null;
}): string {
  const { sending, state } = input;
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
  const fact = now
    ? `<p data-sent-fact>Sent on ${escapeHtml(now.sentOn)}, ${escapeHtml(howSent(now))}, to ${escapeHtml(sentTo(now))}. Recorded by ${escapeHtml(recordedBy(now.recordedBy))} on ${escapeHtml(now.recordedOn)}.</p>`
    : state === 'issued'
      ? sending.carriedIn
        ? `<p data-carried-in>${CARRIED_IN_SENDING}. If you send it again, you can record that with “Mark as sent”.</p>`
        : '<p data-not-sent><strong>Not sent yet.</strong> The app does not send it for you. Send it, then record it with “Mark as sent”.</p>'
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
    state === 'issued' && !now && !input.may.sent
      ? '<p>Only somebody who may issue this document can record that it was sent.</p>'
      : '';
  const undo =
    now && input.may.notSent && !sendIsShown(now)
      ? `<p data-undo-withheld>${escapeHtml(DOCUMENT_SEND_REFUSALS['openItem.sendNotShown']!)}</p>`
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
    may: {
      sent: await may(mark.operationId),
      notSent: await may(undo.operationId),
    },
    print: print
      ? { href: printUrl.pathname + printUrl.search, label: print.label }
      : null,
  });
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
 * MONEY-ASKS-1: what its void said on a voided document's page, with the way
 * to bill it after all. */
async function itemVoidPanels(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  record: SemanticRecordDto,
  company: string,
  detail: CompiledSurfaceDataBinding,
  surface: CompiledSurfaceDefinition,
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
  return html;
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

const sha256Of = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

/** Where a file of a record opens. */
const recordFileHref = (file: Omit<TickFile, 'label'>): string =>
  '/documents?' +
  new URLSearchParams({
    mode: 'preview',
    surface: file.surfaceId,
    record: file.recordId,
    company: file.company,
    link: file.linkId,
    version: file.versionId,
  }).toString();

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
 * SEND-MAIL-1: the issued statement of an account: read, then the yes. The
 * database compares all of it again behind the document's lock. A record's own
 * paper is sent by a button (`send-paper.ts`); a statement stands on no record,
 * so it keeps this page until the page of an account is made of blocks.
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
  const companies = url.searchParams.getAll('collectionCompany');
  const company = companies.length === 1 ? companies[0] : null;
  const subject =
    company && submission.statement
      ? statementEmailSubject(
          view,
          gateways,
          surface,
          url,
          company,
          submission.statement,
        )
      : null;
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
    // Words that name what is still to pay hold only for the amount of now.
    const namesOwed = emailNamesIn(
      `${email.subject} ${email.words}`,
    ).names.includes('owed');
    if (namesOwed && document.owed === null)
      return refusedPage(DOCUMENT_EMAIL_REFUSALS['openItem.emailAmount']!);
    let draft: EmailDraft;
    let fileName: string;
    if (form.action === 'prepare') {
      const { linkId, versionId } = await document.file();
      const file = await document.bytes(linkId, versionId);
      ({ fileName } = file);
      const values = { ...document.names, customer: name };
      draft = {
        expectedRevision: document.revision,
        to: isEmailAddress(own) ? own : '',
        // Held to one line and to the limit; the person reads and may change it.
        subject: fillEmailNames(email.subject, values)
          .replace(/\s+/gu, ' ')
          .slice(0, EMAIL_SUBJECT_MAXIMUM),
        words: fillEmailNames(email.words, values).slice(
          0,
          EMAIL_WORDS_MAXIMUM,
        ),
        linkId,
        versionId,
        digest: file.digest,
        earlier: emails.length,
        earlierGone: emails.filter(emailGone).length,
        standingSend: standing?.sendNo ?? 0,
        owed: namesOwed ? document.owed : null,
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
          address: !field
            ? 'This app has no field for its address, so type it.'
            : isEmailAddress(own)
              ? `Its address is taken from “${field}”.`
              : own
                ? `“${field}” of this customer reads “${own}”, which is not one email address. Correct it there, or type one address here.`
                : `“${field}” of this customer is empty or not shown to you, so type the address.`,
          notices,
        }),
      );
    const said = DocumentEmailArguments.safeParse({
      to: draft.to,
      toFieldId:
        email.addressFieldId && draft.to === own ? email.addressFieldId : null,
      subject: draft.subject,
      words: draft.words,
      versionId: draft.versionId,
      digest: draft.digest,
      earlier: draft.earlier,
      earlierGone: draft.earlierGone,
      standingSend: draft.standingSend,
      // A reminder is an act of its own (`send-paper.ts`).
      reminder: null,
      owed: draft.owed,
      sender: documentEmails.sender.id,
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
        source: addressSource(said.data.toFieldId ? field : null, name),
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

const buyingHidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
const buyingNotes = (sentences: readonly string[], title: string) =>
  sentences.length
    ? `<section class="panel" role="alert" aria-label="${title}"><h2>${title}</h2><ul>${sentences.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></section>`
    : '';
const buyingHeading = (title: string) =>
  `<header class="surface-heading"><div><h1>${escapeHtml(title)}</h1></div></header>`;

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
      )}${running.length ? booksPanel('Prepared by itself', booksList(running)) : ''}${booksPanel(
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

const fileImportHref = (
  surface: CompiledSurfaceDefinition,
  company: string,
  page?: string,
) =>
  '/?' +
  new URLSearchParams({
    importFile: surface.surfaceId,
    importCompany: company,
    ...(page && { importPage: page }),
  }).toString();

/** The record type of a list and the fields its ordinary form shows. */
function fileImportTarget(
  view: RuntimeViewContract.RequestRuntimeView,
  { selected, surfaces }: SelectedSurface,
  listQueryId: string,
  company: string,
  page?: string,
): FileImportTarget | null {
  const entityId = surfaceSourceEntityId(view, selected);
  const form = findRelatedSurface(view, selected, surfaces, 'form');
  const own =
    entityId === undefined || entityId === null
      ? undefined
      : fileImportOf(view.projections.surface.payload, entityId, page);
  if (
    !entityId ||
    !form?.fields ||
    // A document of lines is made by hand, except where the design says which
    // of its columns a row has.
    (form.documentEditor && !own?.columns && !own?.lines) ||
    selected.surfaceRole !== 'list' ||
    selected.report ||
    selected.openItemAccount
  )
    return null;
  // EXCEL-IN-1: a row may also say what stands on a line of the record.
  const line = own?.lines && lineSurfaces(view, surfaces, own.lines.entityId);
  if (own?.lines && !line) return null;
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
    ...(page !== undefined && { page }),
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
      ...(line ?? []),
    ],
  };
}

/** EXCEL-IN-1: every page of files that a company has set up, for the assistant
 * of a person who brings one; whether they may use it is asked by each. */
export function fileImportPages(
  view: RuntimeViewContract.RequestRuntimeView,
  company: string,
): readonly FileImportPageOffered[] {
  const manifest = readCompiledSurfaceManifest(view);
  const surfaces = manifest.surfaces.filter(
    (surface) => surface.lifecycle === 'active',
  );
  const seen = new Set<string>();
  return surfaces.flatMap((selected) => {
    if (selected.surfaceRole !== 'list') return [];
    const entityId = surfaceSourceEntityId(view, selected);
    if (!entityId) return [];
    const selection = { selected, surfaces, navigation: manifest.navigation };
    return fileImportsFor(view.projections.surface.payload, entityId).flatMap(
      (page) => {
        const { query } = readCompiledSurfaceDataBinding(view, selected);
        const target = fileImportTarget(
          view,
          selection,
          query.queryId,
          company,
          page.id,
        );
        const key = `${entityId} ${page.id ?? ''}`;
        if (!target || seen.has(key)) return [];
        seen.add(key);
        return [
          {
            target,
            title: page.title ?? null,
            href: fileImportHref(selected, company, page.id),
          },
        ];
      },
    );
  });
}

/** What a form of a kind of lines shows, each field named with its lines. */
function lineSurfaces(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  entityId: string,
): FileImportTarget['fields'] | null {
  const form = surfaces.find(
    (surface) =>
      surface.surfaceRole === 'form' &&
      surface.lifecycle === 'active' &&
      surfaceSourceEntityId(view, surface) === entityId,
  );
  if (!form?.fields) return null;
  const shown = new Set(formFieldIds(form));
  const authority = readCompiledSurfaceDataBinding(view, form).relationInputs;
  const named = (id: string) =>
    `${entityLabel(form)}: ${fieldLabel(id, entityId, form)}`;
  return [
    ...form.fields
      .filter(({ fieldId }) => shown.has(fieldId))
      .map((field) => ({
        fieldId: field.fieldId,
        label: named(field.fieldId),
        formLabel: fieldLabel(field.fieldId, entityId, form),
        kind: field.kind,
        required: false,
        line: entityId,
        ...(field.kind === 'enumFieldType' ? { options: field.options } : {}),
        ...fileImportCurrency(field, form.fields ?? []),
      })),
    ...(authority.status === 'known' ? authority.relationInputs : []).map(
      (relation) => ({
        fieldId: relation.relationId,
        label: named(relation.relationId),
        formLabel: fieldLabel(relation.relationId, entityId, form),
        kind: 'link',
        required: relation.required,
        line: entityId,
      }),
    ),
  ];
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
  const importPage = url.searchParams.get('importPage') ?? undefined;
  const importJob = url.searchParams.get('importJob') ?? undefined;
  if (
    !surfaceId ||
    !company ||
    [...url.searchParams.keys()].length !==
      2 + Number(importPage !== undefined) + Number(importJob !== undefined) ||
    (importJob !== undefined && !UUID_PATTERN.test(importJob))
  )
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
    importPage,
  );
  if (!target) return missing();
  const scope = binding.query.legalEntityScope;
  const base = {
    target,
    startHref: fileImportHref(selected, company, importPage),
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
  const { importAction } = form ?? {};
  let { artifact = '' } = form ?? {};
  try {
    // Opening the page asks for the same live rights as reading a file.
    const opened = await gateway.open(view, target);
    const { start } = opened;
    const said = (name: string) =>
      Object.fromEntries(
        Object.entries(form ?? {}).flatMap(([key, value]) =>
          key.startsWith(name) && value.trim()
            ? [[key.slice(name.length), value.trim()]]
            : [],
        ),
      );
    const typed = said('total:');
    const saidCurrency = said('currency:');
    const style = (['dot', 'comma'] as const).find(
      (one) => one === form?.style,
    );
    if (importAction === 'paste') {
      const rows = pastedRows(form!, start);
      if ('problem' in rows)
        return shown(
          {
            ...opened,
            state: { stage: 'file', problem: rows.problem },
            pasted: form!.pasted ?? '',
            typed,
            saidCurrency,
          },
          422,
        );
      artifact = Buffer.from(rows.csv).toString('base64');
    }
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
    const whose = choices.map(
      (_, i) =>
        (['theirs', 'ours'] as const).find(
          (one) => one === form?.['whose-' + String(i + 1)],
        ) ?? null,
    );
    const kinds = Object.keys(form ?? {})
      .filter((key) => key.startsWith('kind:') && form?.[key] === 'yes')
      .map((key) => key.slice('kind:'.length));
    const name =
      (form?.fileName ?? '').trim().slice(0, 200) ||
      (importAction === 'paste' ? 'Pasted rows' : 'file.csv');
    const reads = choices.map((_, i): ColumnReads | null => {
      const at = `-${String(i + 1)}`;
      const own = {
        ...(['whole', 'fraction'].includes(form?.[`percent${at}`] ?? '') && {
          percent: form![`percent${at}`] as 'whole',
        }),
        ...(['dot', 'comma'].includes(form?.[`numbers${at}`] ?? '') && {
          numbers: form![`numbers${at}`] as 'dot',
        }),
        ...(['dayFirst', 'monthFirst'].includes(form?.[`dates${at}`] ?? '') && {
          dates: form![`dates${at}`] as 'dayFirst',
        }),
      };
      return Object.keys(own).length ? own : null;
    });
    const wholeNumber = (text: string | undefined) =>
      /^[1-9]\d{0,6}$/u.test(text ?? '') ? Number(text) : undefined;
    const sheet = wholeNumber(form?.sheet);
    const headerRow =
      // Another sheet has a row of names of its own.
      form?.sheet === form?.sheetBefore
        ? wholeNumber(form?.headerRow)
        : undefined;
    const kept = form?.importJob;
    if (kept !== undefined && !UUID_PATTERN.test(kept)) return missing();
    const file = {
      bytes,
      name,
      ...(kept !== undefined && { job: kept, reads }),
      ...(sheet !== undefined && { sheet }),
      ...(headerRow !== undefined && { headerRow }),
      ...(choices.length ? { choices, currencies, whose } : {}),
      ...(kinds.length ? { kinds } : {}),
      ...(repeats ? { repeats } : {}),
      ...(style ? { style } : {}),
      typed,
    };
    const carried = {
      start,
      artifact,
      name,
      choices,
      currencies,
      whose,
      kinds,
      typed,
      saidCurrency,
      ...(style ? { style } : {}),
      ...(repeats ? { repeats } : {}),
    };
    /** What an engine raised, as every other page says it. */
    const wordsOf = ({ cause, reason }: { cause?: unknown; reason: string }) =>
      cause === undefined
        ? reason
        : uncertainFailure(cause)
          ? 'Whether it was brought in is not known. Look at the list before you bring it again.'
          : (plainRefusalSentence(cause) ??
            (step &&
              validationRefusalForOperation(view, step.operationId, cause)
                ?.message) ??
            reason);
    const { step } =
      fileImportOf(
        view.projections.surface.payload,
        target.entityId,
        importPage,
      ) ?? {};
    const inWords = (state: FileImportState): FileImportState =>
      state.stage === 'check' || state.stage === 'done'
        ? ({
            ...state,
            ...(state.refused && {
              refused: state.refused.map((one) => ({
                ...one,
                reason: wordsOf(one),
              })),
            }),
            ...('stopped' in state &&
              state.stopped && {
                stopped: { ...state.stopped, reason: wordsOf(state.stopped) },
              }),
          } as FileImportState)
        : state;
    const checked = (
      state: FileImportState,
      more: Partial<FileImportPage> = {},
    ) =>
      shown(
        { state: inWords(state), ...carried, ...more },
        (state.stage === 'check' && state.changed) ||
          (state.stage === 'done' && state.before)
          ? 409
          : 200,
      );
    const probe = { label: 'Example', type: 'text' as const };
    const matching = async () => ({
      state: await gateway.match(view, target, file),
      ...carried,
      // Shown only to who may propose changes; every step asks again.
      mayPropose: (await gateway.field?.(view, target.entityId, probe)) != null,
    });
    const { jobs } = gateway;
    const job = async (state: Promise<FileImportState>) => {
      const now = await state.catch((error: unknown) => {
        if (error instanceof BulkNotNow || error instanceof BulkRefusal)
          return error;
        throw error;
      });
      return now instanceof Error
        ? shown(
            {
              ...opened,
              state: { stage: 'file', problem: now.message },
              files: (await jobs?.mine(view, target)) ?? [],
              earlier: await gateway.imports(view, target),
            },
            409,
          )
        : shown({ ...opened, state: now });
    };
    if (importJob !== undefined && !form)
      return jobs
        ? job(jobs.look(view, target, importJob, FILE_JOB_MILLISECONDS))
        : missing();
    if (!form)
      return shown({
        ...opened,
        files: (await jobs?.mine(view, target)) ?? [],
        earlier: await gateway.imports(view, target),
      });
    if (bytes.toString('base64') !== artifact) return missing();
    if (form.tooLarge)
      return shown(
        {
          ...opened,
          state: {
            stage: 'file',
            problem:
              'The file is larger than 16 MB. Split it and bring each part; a row that is in already is not added again.',
          },
        },
        413,
      );
    switch (importAction) {
      case 'job': {
        const press = FILE_JOB_PRESSES.find((one) => one === form.press);
        const { jobId = '', key = '' } = form;
        return jobs &&
          press &&
          UUID_PATTERN.test(jobId) &&
          UUID_PATTERN.test(key)
          ? job(
              jobs.press(
                view,
                target,
                jobId,
                press,
                key,
                FILE_JOB_MILLISECONDS,
              ),
            )
          : missing();
      }
      case 'takeBack': {
        const { importId = '' } = form;
        // One that came in as a job goes back as one, with its own review.
        if (
          jobs &&
          UUID_PATTERN.test(importId) &&
          (await jobs.isMine(view, target, importId))
        )
          return job(
            jobs.press(
              view,
              target,
              importId,
              'undo',
              randomUUID(),
              FILE_JOB_MILLISECONDS,
            ),
          );
        const taken = await gateway.takeBack(view, target, form.importId ?? '');
        return shown({
          ...opened,
          taken,
          earlier: await gateway.imports(view, target),
        });
      }
      case 'upload':
      case 'paste': {
        const page = await matching();
        const { state } = page;
        if (state.stage === 'file' && state.job === undefined)
          return shown({ ...page, ...opened, state }, 422);
        // The company named the columns, and every one was found under its
        // name: there is nothing left to match, so the rows are checked.
        if (state.stage === 'match' && start.columns && !state.missing.length) {
          const own = state.columns.map(({ proposal }) =>
            proposal.kind === 'field' && proposal.by !== 'place'
              ? proposal.fieldId
              : null,
          );
          if (own.every((id) => id !== null)) {
            const more = {
              choices: own,
              currencies: own.map((id) => saidCurrency[id] ?? null),
            };
            const now = await gateway.check(view, target, {
              ...file,
              ...more,
              ...(state.job !== undefined && {
                job: state.job,
                bytes: new Uint8Array(),
              }),
            });
            if (now.stage !== 'match') return checked(now, more);
            return shown({ ...page, state: now, ...more }, 422);
          }
        }
        return shown(page);
      }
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
          : checked(
              state,
              state.stage === 'done'
                ? { earlier: await gateway.imports(view, target) }
                : {},
            );
      }
      case 'fieldPreview':
      case 'fieldSave':
      case 'fieldSubmit': {
        const label = form.fieldLabel ?? '';
        const type = IMPORT_NEW_FIELD_TYPES.find((t) => t === form.fieldType);
        if (!type || !gateway.field || label.length > 80) return missing();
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

/** Rows that were pasted, or typed on the page, as the file they stand for. */
function pastedRows(
  form: Readonly<Record<string, string>>,
  start: FileImportStart,
): ReturnType<typeof pastedCsv> {
  const { columns } = start;
  const text = form.pasted ?? '';
  const typed = columns
    ? Array.from({ length: TYPED_ROWS }, (_, row) =>
        columns.map((_label, at) =>
          (form[`cell:${String(row)}:${String(at)}`] ?? '').trim(),
        ),
      ).filter((cells) => cells.some((cell) => cell !== ''))
    : [];
  if (typed.length && text.trim())
    return {
      problem:
        'Rows were typed and pasted at once. Do one of the two, so that no row is left out unseen.',
    };
  return typed.length
    ? { csv: typedCsv(columns!, typed) }
    : pastedCsv(text, {
        ...(columns && { labels: columns }),
        known: [...start.known, ...(start.across ? [start.across] : [])],
        months: start.across !== undefined,
      });
}

/** One address for each part; another word is no page. */
const booksPage: typeof repeatingJournalsPage = async (...at) => {
  const part = at[4].searchParams.get(BOOKS);
  return part === REPEAT
    ? repeatingJournalsPage(...at)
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
  return links;
}

/** TICK-ACT-1: the company of a list whose rows can be ticked: one, or none
 * where every company shares the records; undefined while several are shown. */
function tickCompany(
  binding: CompiledSurfaceDataBinding,
  url: URL,
): string | null | undefined {
  if (!binding.query.legalEntityScope) return null;
  const companies = legalEntitySelectionForSurface(binding, url);
  return companies.length === 1 ? companies[0]! : undefined;
}
async function tickActionsHere(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surface: CompiledSurfaceDefinition,
  company: string | null,
): Promise<readonly CompiledTickAction[]> {
  const may: CompiledTickAction[] = [];
  for (const action of compiledTickActions(view.engines, surface.surfaceId))
    if (await gateways.tickRun?.may(view, company, action)) may.push(action);
  return may;
}
/** What the bar and the boxes of a list need; undefined when the company put
 * no button under it. */
async function ticksFor(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surface: CompiledSurfaceDefinition,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  records: readonly SemanticRecordDto[],
) {
  const company = tickCompany(binding, url);
  if (
    !gateways.tickRun ||
    !compiledTickActions(view.engines, surface.surfaceId).length
  )
    return undefined;
  if (company === undefined) {
    // Said only to who may press one of them in a company that is shown.
    for (const one of legalEntitySelectionForSurface(binding, url))
      if ((await tickActionsHere(view, gateways, surface, one)).length)
        return {
          actions: [],
          rows: new Map<string, ReturnType<typeof tickBox>>(),
          chooseCompany: true as const,
        };
    return undefined;
  }
  const actions = await tickActionsHere(view, gateways, surface, company);
  // What a row stands for: itself, or the record its engine names.
  const source = sourceOfList(view, surface.list);
  type Standing = Omit<Parameters<typeof tickBox>[0], 'stands'> & {
    readonly rowId: string;
    readonly stands?: string;
  };
  const stand = records.flatMap((record): readonly Standing[] => {
    if (!source) return [{ rowId: record.recordId, ...record }];
    const named = standsForRecord(source, record);
    // The engine itself keeps some rows from every act, and says why.
    return named &&
      (!source.actsWhen || record.values[source.actsWhen.columnId] === 'true')
      ? [
          {
            rowId: record.recordId,
            revision: 0,
            ...named,
            ...(source.eachRow && {
              recordId: record.recordId,
              stands: named.recordId,
            }),
            turn: turnInSource(source, record, records),
          },
        ]
      : [];
  });
  const rows = new Map<string, ReturnType<typeof tickBox>>();
  const boxed = new Set<string>();
  for (const action of actions) {
    const own = await gateways.tickRun.own({ view, company, action }, stand);
    for (const row of stand)
      // Two rows of one record are one box: it is done once.
      if (own.has(row.recordId) && !boxed.has(row.recordId)) {
        boxed.add(row.recordId);
        rows.set(row.rowId, tickBox(row));
      }
  }
  return { actions, rows };
}
/** BULK-1: the company a job over this list belongs to: the list's own, or, for
 * records every company shares, the one the person works in now. */
async function bulkCompany(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
): Promise<string | null> {
  return (
    tickCompany(binding, url) ??
    (binding.query.legalEntityScope
      ? null
      : ((
          await landingCompanyContext(
            view,
            selection,
            gateways.queryGateway,
            url,
          )
        )?.selectedRecordId ?? null))
  );
}
/** What the bar of a list needs for all records that match. */
async function bulkFor(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  actions: readonly CompiledTickAction[],
  matching: number,
) {
  const { bulkJobs } = gateways;
  const may = bulkable(actions);
  if (!bulkJobs || may.length === 0 || selection.selected.list?.source)
    return undefined;
  const company = await bulkCompany(view, gateways, selection, binding, url);
  if (company === null) return undefined;
  const jobs = await bulkJobs.mine(view, company);
  return {
    actions: may,
    matching,
    jobs: jobs.filter(
      ({ description }) =>
        description.queryId === binding.query.queryId &&
        // Files have their own page, and are listed there.
        !description.file,
    ),
    labelOf: (fieldId: string) =>
      fieldLabel(fieldId, binding.query.sourceEntityId, selection.selected),
  };
}
/** Every step of a job over all records of a list, at the list's own address. */
async function submitBulk(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const { list } = selected;
  const company = await bulkCompany(view, gateways, selection, binding, url);
  if (
    !gateways.bulkJobs ||
    company === null ||
    !list ||
    list.source ||
    selected.surfaceRole !== 'list'
  )
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const context = {
    view,
    legalEntitySelection: binding.query.legalEntityScope ? [company] : [],
  };
  const entityId = binding.query.sourceEntityId;
  const page = surfaces.find(
    (surface) =>
      surface.surfaceRole === 'record' &&
      surface.lifecycle === 'active' &&
      surfaceSourceEntityId(view, surface) === entityId,
  );
  return bulkPages(
    {
      view,
      draw: tickDraw(view),
      jobs: gateways.bulkJobs,
      actions: bulkable(
        await tickActionsHere(
          view,
          gateways,
          selected,
          tickCompany(binding, url) ?? null,
        ),
      ),
      company,
      // The rows of the page, its search, view and filters: as a tab counts them.
      list: {
        queryId: binding.query.queryId,
        list: declaredListArguments(list, readDeclaredListState(list, url), {
          mode: 'count',
          now: gateways.clock?.() ?? new Date(),
          queryId: binding.query.queryId,
          scopeArguments: legalEntityScopeArguments(binding, url),
        }) as Record<string, never>,
      },
      entityId,
      labelOf: (fieldId) => fieldLabel(fieldId, entityId, selected),
      hrefOf: (recordId) =>
        page ? surfaceHref(page, recordId, false, context) : null,
      here: `${url.pathname}${url.search}`,
      listLabel: selected.label,
      shell: (body, statusCode = 200) => ({
        statusCode,
        html: shellDocument(
          view,
          surfaces,
          navigation,
          selected,
          body,
          workspaceContext,
        ),
      }),
      refuse: (code, status) => operationDiagnostic(code, status),
    },
    submission,
  );
}
/** Every step of an action on ticked rows, at the list's own address. */
async function submitTicked(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  url: URL,
  workspaceContext: WorkspaceContextBar | null,
  submission: SurfaceRuntimeSubmission,
  link: ReadButtonLink | null = null,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces, navigation } = selection;
  const company = tickCompany(binding, url);
  if (
    !gateways.tickRun ||
    company === undefined ||
    selected.surfaceRole !== 'list'
  )
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const context = {
    view,
    legalEntitySelection: company === null ? [] : [company],
  };
  const scope = company ?? '';
  const { tickRun } = gateways;
  /** A record's name; a document without one is known by its number and party. */
  const nameOf = async (
    entityId: string,
    recordId: string,
  ): Promise<string | null> => {
    const own = await recordDisplayName(
      view,
      surfaces,
      gateways,
      entityId,
      recordId,
      scope,
    );
    if (own !== null) return own;
    const as = await issuedAs(view, gateways, entityId, recordId, scope);
    const type =
      as?.party && (await tickRun.linkTarget(view, as.party.relationId));
    const party =
      type &&
      (await recordDisplayName(
        view,
        surfaces,
        gateways,
        type,
        as.party!.recordId,
        scope,
      ));
    return [as?.number, party].filter((one) => !!one).join(' · ') || null;
  };
  return tickPages(
    {
      view,
      draw: tickDraw(view),
      gateway: gateways.tickRun,
      actions: await tickActionsHere(view, gateways, selected, company),
      every: compiledTickActions(view.engines, selected.surfaceId),
      company,
      today: async () => (await sendingToday(view, gateways, scope)).day,
      read: (entityId, recordId) =>
        readShownRecord(view, surfaces, gateways, entityId, recordId, scope),
      titleOf: async (record) =>
        sourceOfList(view, selected.list) === undefined
          ? listRecordTitle(selected, record, { view })
          : ((await nameOf(record.entityId, record.recordId)) ??
            'A record whose name is not shown to you'),
      nameOf,
      beforeMove: (operationId, { entityId, recordId, revision }) =>
        wordsBeforeMove(view, gateways, surfaces, {
          operationId,
          pressed: operationId,
          entityId,
          recordId,
          revision,
          company: company ?? undefined,
          heldMoney: undefined,
        }),
      hrefOf: (entityId, recordId) => {
        const page = surfaces.find(
          (surface) =>
            surface.surfaceRole === 'record' &&
            surface.lifecycle === 'active' &&
            surfaceSourceEntityId(view, surface) === entityId,
        );
        return page ? surfaceHref(page, recordId, false, context) : null;
      },
      fileOf: (made) =>
        [...Map.groupBy(made, ({ entityId }) => entityId)].flatMap(
          ([entityId, own]) =>
            surfaces.flatMap((surface) =>
              surface.surfaceRole === 'list' &&
              surface.lifecycle === 'active' &&
              surface.list &&
              !surface.list.source &&
              surfaceSourceEntityId(view, surface) === entityId
                ? orderedViews(surface.list)
                    .filter((one) => one.file)
                    .map((one) => ({
                      label: one.label,
                      href: `${surfaceHref(surface, undefined, false, context)}&${new URLSearchParams(
                        {
                          view: one.viewId,
                          [ONLY_RECORDS]: own
                            .map(({ recordId }) => recordId)
                            .join(','),
                        },
                      ).toString()}`,
                    }))
                : [],
            ),
        ),
      fileHref: recordFileHref,
      here: `${url.pathname}${url.search}`,
      listLabel: selected.label,
      shell: (body, statusCode = 200) => ({
        statusCode,
        html: shellDocument(
          view,
          surfaces,
          navigation,
          selected,
          body,
          workspaceContext,
        ),
      }),
      refuse: (code, status) => operationDiagnostic(code, status),
    },
    submission,
    [],
    link,
  );
}

/** BATCH-268: a link to each drafted credit the words beside it name, for who
 * may read it; nobody else learns that there is one to open. */
async function creditDraftsShown(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: SurfaceRuntimeGateways,
  drafts:
    | readonly { readonly entityId: string; readonly recordId: string }[]
    | undefined,
  company: string,
) {
  const open = [];
  for (const draft of drafts ?? [])
    if (
      await readShownRecord(
        view,
        surfaces,
        gateways,
        draft.entityId,
        draft.recordId,
        company,
      )
    )
      open.push(draft);
  return open;
}
/**
 * One export statement, bounded by the query's declared export limit. A set
 * larger than the limit is refused with a page, never written as a partial
 * file, and nothing is fetched page by page.
 */
async function recordsForFile(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  binding: CompiledSurfaceDataBinding,
  list: SurfaceList,
  state: DeclaredListState,
  url: URL,
  gateways: SurfaceRuntimeGateways,
  now: Date,
) {
  const { queryGateway } = gateways;
  const source = sourceOfList(view, list);
  if (source === null)
    return renderApplicationDiagnostic(422, { code: 'LIST_SOURCE_GONE' });
  const engine = engineColumnsOf(view, list);
  const exportMaximumResultCount = source
    ? SOURCE_LIST_EXPORT
    : 'exportMaximumResultCount' in binding.query
      ? binding.query.exportMaximumResultCount
      : undefined;
  if (!writesFile(list, state.viewId) || exportMaximumResultCount === undefined)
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
    return renderApplicationDiagnostic(
      422,
      { code: queryMessageCode(error) },
      error,
    );
  }
  const coverage = result.listCoverage;
  if (!coverage || coverage.outputMode !== 'export')
    return renderApplicationDiagnostic(422, { code: 'QUERY_UNAVAILABLE' });
  if (coverage.hasMore || coverage.returnedCount !== coverage.totalCount)
    return renderApplicationDiagnostic(422, { code: 'LIST_EXPORT_OVER_LIMIT' });
  const written = engine.length
    ? engineRowsWritten(engine, result.records, {
        file: new Set(
          orderedColumns(list, state.viewId).map(({ field }) => field),
        ),
      })
    : result.records;
  return { coverage, engine, source, withheld, records: written };
}
const addressFieldsOf = (view: RuntimeViewContract.RequestRuntimeView) =>
  new Set(
    AddressProjectionSchema.safeParse(
      view.projections.connector?.payload,
    ).data?.bindings.map((b) => b.fieldId),
  );
/** A value of a file: a band's code by the label its list declares. */
const inFileOf =
  (view: RuntimeViewContract.RequestRuntimeView, list: SurfaceList) =>
  (
    record: SemanticRecordDto,
    fieldId: string,
    value: Parameters<typeof valueInFile>[3],
  ) =>
    figureBandLabel(list, fieldId, value) ??
    valueInFile(view, record, fieldId, value);

async function exportDeclaredList(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  binding: CompiledSurfaceDataBinding,
  list: SurfaceList,
  state: DeclaredListState,
  url: URL,
  gateways: SurfaceRuntimeGateways,
  now: Date,
  kind: 'csv' | 'xlsx',
  page: Pick<FilePageHost, 'workspaceContext' | 'selection'>,
): Promise<SurfaceRuntimeResponse> {
  const file = list.views.find((one) => one.viewId === state.viewId)?.file;
  // Whichever kind is asked: a layout has one text alone, and a view that keeps
  // its files gives none away beside them, as Excel neither.
  if (file?.layout || file?.once)
    return laidOutFile(
      { view, surface, binding, list, state, url, gateways, now, ...page },
      file,
    );
  const read = await recordsForFile(
    view,
    surface,
    binding,
    list,
    state,
    url,
    gateways,
    now,
  );
  if ('statusCode' in read) return read;
  const { coverage, engine, source, withheld, records } = read;
  const { queryGateway } = gateways;
  const addressIds = addressFieldsOf(view);
  const present: FieldPresenter = inFileOf(view, list);
  const told = {
    onePage: new Set(
      engine.flatMap(({ columnId, known }) =>
        known === 'shown' ? [columnId] : [],
      ),
    ),
    partly: coverage.partly === true,
    notAll: missingWords(coverage, source?.answersText),
    untold: coverage.untold,
    reaches: coverage.reaches,
    workedOut: coverage.workedOut,
  };
  let body: string | Buffer;
  if (kind === 'csv')
    body = declaredListCsv(
      list,
      records,
      present,
      state.viewId,
      addressIds,
      withheld.labels,
      told,
    );
  else {
    const company =
      legalEntitySelectionForSurface(binding, url)[0] ??
      url.searchParams.get('company');
    const zone =
      (await gateways.pressTold?.zoneOf(view, company ?? null)) ?? null;
    const table = declaredListTable(
      list,
      records,
      present,
      state.viewId,
      addressIds,
      withheld.labels,
      told,
      (column, record, words) => {
        const declared = engine.find((one) => one.columnId === column.field);
        if (declared)
          return engineFileCell(declared, record.values, words, zone);
        const value = record.values[column.field];
        return column.reference ||
          value === undefined ||
          figureBandLabel(list, column.field, value) !== null
          ? words
          : fieldFileCell(view, record, column.field, value, words, zone);
      },
    );
    const companyName = company
      ? (await openAccountsCompanies(view, queryGateway)).find(
          ({ recordId }) => recordId === company,
        )?.label
      : undefined;
    body = excelFile({
      title: surface.label,
      rows: [
        table.head,
        ...table.rows.map((row) => row.cells()),
        ...table.notes.map((note) => [note]),
      ],
      about: [
        ...(companyName ? [['Company', companyName]] : []),
        ['Made', momentCell(now.toISOString(), zone)],
        ['Times', zone ?? 'UTC'],
        ...narrowedBy(list, state),
        ['Rows', figureCell(String(table.rows.length))],
        ...table.notes.map((note) => ['Note', note]),
      ],
    });
  }
  return Object.freeze({
    download: Object.freeze({
      body,
      contentType:
        kind === 'csv'
          ? ('text/csv; charset=utf-8' as const)
          : EXCEL_CONTENT_TYPE,
      fileName: exportFileName(surface.label, now, kind),
    }),
    html: '',
    statusCode: 200,
  });
}

/** What narrows a list, in the words of its own controls. */
function narrowedBy(list: SurfaceList, state: DeclaredListState): string[][] {
  const view = list.views.find((one) => one.viewId === state.viewId);
  return [
    ...(view ? [['View', view.label]] : []),
    ...(state.search ? [['Search', state.search]] : []),
    ...orderedFilters(list).flatMap((filter) => {
      const value = state.filterValues[filter.filterId];
      const option = filter.options.find((one) => one.value === value);
      return option ? [[filter.label, option.label]] : [];
    }),
    ...(state.only ? [['Only', 'the records you chose']] : []),
    ...(state.includeArchived ? [['Archived records', 'Included']] : []),
  ];
}

// ---- PAY-FILE-1: a file in a layout, and files that are kept ------------------

interface FilePageHost {
  readonly view: RuntimeViewContract.RequestRuntimeView;
  readonly surface: CompiledSurfaceDefinition;
  readonly binding: CompiledSurfaceDataBinding;
  readonly list: SurfaceList;
  readonly state: DeclaredListState;
  readonly url: URL;
  readonly gateways: SurfaceRuntimeGateways;
  readonly now: Date;
  readonly workspaceContext: WorkspaceContextBar | null;
  readonly selection: SelectedSurface;
}
type FileOfView = NonNullable<SurfaceList['views'][number]['file']>;
/** The list with its view, and without what a file adds to its address. */
const hereOf = (url: URL): string => {
  const parameters = new URLSearchParams(url.search);
  for (const own of [MADE_FILE, 'export', 'page']) parameters.delete(own);
  return `${url.pathname}?${parameters.toString()}`;
};
const filePage = (
  { view, surface, selection, workspaceContext }: FilePageHost,
  body: string,
  statusCode: number,
): SurfaceRuntimeResponse => ({
  statusCode,
  html: shellDocument(
    view,
    selection.surfaces,
    selection.navigation,
    surface,
    body,
    workspaceContext,
  ),
});
/** Where its files are kept; null while several companies are shown. */
function filesOf({ view, surface, binding, url }: FilePageHost) {
  const company = tickCompany(binding, url);
  const entityId = surfaceSourceEntityId(view, surface);
  return company === undefined || !entityId ? null : { entityId, company };
}
const placeOf = async (host: FilePageHost): Promise<FilePlace> => {
  const of = filesOf(host);
  return {
    here: hereOf(host.url),
    may:
      of !== null &&
      (await host.gateways.listFiles?.may(host.view, of)) === true,
  };
};
const fileRows = (
  { view, surface, list, state }: FilePageHost,
  read: Exclude<
    Awaited<ReturnType<typeof recordsForFile>>,
    SurfaceRuntimeResponse
  >,
): FileRows => ({
  figure: figureOfField(view),
  list,
  viewId: state.viewId!,
  records: read.records,
  engine: read.engine,
  withoutLabels: read.withheld.labels,
  partly:
    read.coverage.partly === true ||
    missingWords(read.coverage, read.source?.answersText).length > 0,
  present: inFileOf(view, list),
  titleOf: (record) => listRecordTitle(surface, record, { view }),
});
/** The text of a file, as a CSV where the view has no layout of its own. */
function textOfView(
  host: FilePageHost,
  file: FileOfView,
  rows: FileRows,
  number: string | null,
  day: string,
): WrittenFile {
  if (file.layout)
    return writtenFile(
      rows,
      { dates: file.dates, layout: file.layout },
      number,
      day,
    );
  if (rows.partly || !rows.records.length)
    throw new FileLayoutRefusal(
      rows.partly
        ? 'Not everything on this list is shown to you, and a part is no file. Ask somebody who may see all of it to make the file.'
        : 'There is no record to write, so there is no file.',
    );
  // As a layout does: a column that is kept from the person is never left out.
  const own = orderedColumns(host.list, rows.viewId);
  const kept = orderedColumns(
    host.selection.surfaces.find(
      ({ surfaceId }) => surfaceId === host.surface.surfaceId,
    )?.list ?? host.list,
    rows.viewId,
  ).find(
    (column) =>
      !own.some(({ columnId }) => columnId === column.columnId) ||
      columnNameWithheld(column, rows.withoutLabels) ||
      rows.records.some((one) => one.withheldFieldIds?.includes(column.field)),
  );
  if (kept)
    throw new FileLayoutRefusal(
      `“${kept.label}” is not shown to you, and the file needs it. Ask somebody who may see it to make the file.`,
    );
  return {
    text: declaredListCsv(
      host.list,
      rows.records,
      rows.present!,
      host.state.viewId,
      addressFieldsOf(host.view),
      rows.withoutLabels,
    ),
    records: rows.records.length,
    sums: new Map(),
  };
}
const readHost = (host: FilePageHost, only?: readonly string[]) =>
  recordsForFile(
    host.view,
    host.surface,
    host.binding,
    host.list,
    only ? { ...host.state, only } : host.state,
    host.url,
    host.gateways,
    host.now,
  );

/** The download of a view with a layout, or of one file that was made. */
async function laidOutFile(
  host: FilePageHost,
  file: FileOfView,
): Promise<SurfaceRuntimeResponse> {
  const { view, surface, url, gateways, now } = host;
  const place = await placeOf(host);
  const refuse = (sentence: string) =>
    filePage(host, refusedPage(place, surface.label, sentence), 422);
  const refusedWith = (error: unknown) => {
    if (error instanceof FileLayoutRefusal) return refuse(error.sentence);
    throw error;
  };
  const wanted = url.searchParams.get(MADE_FILE);
  if (!file.once) {
    const read = await readHost(host);
    if ('statusCode' in read) return read;
    const company = tickCompany(host.binding, url);
    try {
      const { text } = textOfView(
        host,
        file,
        fileRows(host, read),
        null,
        company
          ? (await sendingToday(view, gateways, company)).day
          : now.toISOString().slice(0, 10),
      );
      return {
        statusCode: 200,
        html: '',
        download: layoutDownload(text, surface.label, now),
      };
    } catch (error) {
      return refusedWith(error);
    }
  }
  const of = filesOf(host);
  if (!of || !gateways.listFiles)
    return refuse('Choose one company first: its files are its own.');
  if (!wanted || !place.may)
    return refuse(
      place.may
        ? 'The files of this view are kept: press “Make the file” first.'
        : 'Only somebody who may post or change these records can make or download this file.',
    );
  const [made] = await gateways.listFiles.read(view, of, { fileId: wanted });
  if (!made || made.viewId !== host.state.viewId)
    return refuse('There is no such file.');
  if (made.takenBack)
    return refuse(
      `File ${made.number} was taken back on ${made.takenBack.at}: ${made.takenBack.reason}`,
    );
  // Before anything else: a stage does not stand in the text.
  const not = await gateways.listFiles.notPosted(
    view,
    of,
    made.held.map(({ recordId }) => recordId),
  );
  if (not.named.length)
    return filePage(host, voidedSince(place, surface.label, made, not), 422);
  // A list takes a hundred named records at a time.
  const found = new Map<string, SemanticRecordDto>();
  let last: FileRows | null = null;
  for (let at = 0; at < made.held.length; at += 100) {
    const read = await readHost(
      host,
      made.held.slice(at, at + 100).map(({ recordId }) => recordId),
    );
    if ('statusCode' in read) return read;
    last = fileRows(host, read);
    for (const record of last.records) found.set(record.recordId, record);
  }
  const records = made.held.flatMap(
    ({ recordId }) => found.get(recordId) ?? [],
  );
  if (!last || records.length !== made.held.length)
    return refuse(CHANGED_SINCE);
  try {
    const { text } = textOfView(
      host,
      file,
      { ...last, records },
      made.number,
      made.day,
    );
    return digestOfFile(text) === made.digest
      ? {
          statusCode: 200,
          html: '',
          download: layoutDownload(
            text,
            `${surface.label} ${made.number}`,
            new Date(`${made.day}T00:00:00Z`),
          ),
        }
      : refuse(CHANGED_SINCE);
  } catch (error) {
    if (error instanceof FileLayoutRefusal) return refuse(CHANGED_SINCE);
    throw error;
  }
}

/** The presses beside a view that keeps its files. */
async function submitListFile(
  host: FilePageHost,
  submission: SurfaceRuntimeSubmission,
): Promise<SurfaceRuntimeResponse> {
  const { view, surface, list, state, gateways } = host;
  const saved = list.views.find((one) => one.viewId === state.viewId);
  const of = filesOf(host);
  if (!saved?.file?.once || !of || !gateways.listFiles)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const place = await placeOf(host);
  if (!place.may)
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const id = (name: string) => {
    const value = String(submission[name] ?? '');
    return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value)
      ? value
      : null;
  };
  if (submission[FILE_STEP] === 'takeBack') {
    const fileId = id(FILE_ID);
    const reason = String(submission[FILE_REASON] ?? '').trim();
    if (!fileId || !reason || reason.length > 500)
      return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
    const now = await gateways.listFiles.takeBack(view, of, fileId, reason);
    const [file] = await gateways.listFiles.read(view, of, { fileId });
    return filePage(
      host,
      takenBackPage(place, surface.label, file, now),
      now ? 200 : 422,
    );
  }
  const fileId = id(FILE_KEY);
  if (submission[FILE_STEP] !== 'make' || !fileId)
    return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
  const read = await readHost(host);
  if ('statusCode' in read) return read;
  const rows = fileRows(host, read);
  try {
    const made = await gateways.listFiles.make(view, of, {
      fileId,
      viewId: saved.viewId,
      viewLabel: saved.label,
      records: rows.records.map(({ recordId, revision }) => ({
        recordId,
        revision,
      })),
      column: summedColumn(rows),
      write: (number, day) => textOfView(host, saved.file!, rows, number, day),
    });
    return filePage(
      host,
      madePage(place, surface.label, made, (recordId) => {
        const record = rows.records.find((one) => one.recordId === recordId);
        return record ? rows.titleOf(record) : 'a record';
      }),
      made.outcome === 'made' ? 200 : 422,
    );
  } catch (error) {
    if (error instanceof FileLayoutRefusal)
      return filePage(
        host,
        refusedPage(place, surface.label, error.sentence),
        422,
      );
    throw error;
  }
}

/**
 * CODE-SCREEN-1: every row a view holds, as this person reads it, in the one
 * snapshot of the request; or why there is no whole. It reads a list the way
 * its pages do, so any list can be drawn, one a company made among them.
 */
async function drawnRecords(
  view: RuntimeViewContract.RequestRuntimeView,
  binding: CompiledSurfaceDataBinding,
  shown: SurfaceList,
  state: DeclaredListState,
  url: URL,
  queryGateway: SemanticQueryGateway,
  now: Date,
): Promise<
  | {
      readonly records: readonly SemanticRecordDto[];
      readonly withoutLabels: ReadonlySet<string>;
      /** What an engine's rows, or a program's, do not say by themselves. */
      readonly says: readonly string[];
    }
  | { readonly refused: 'tooManyRows' | 'unreadable' }
> {
  const list = {
    ...shown,
    pageSize: Math.min(100, binding.query.maximumResultCount),
  };
  const source = sourceOfList(view, list);
  if (source === null) return { refused: 'unreadable' };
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
  const page = (pageOffset: number) =>
    queryGateway.invoke(view, {
      arguments: declaredListArguments(list, state, {
        mode: 'page',
        now,
        pageOffset,
        queryId: binding.query.queryId,
        scopeArguments: legalEntityScopeArguments(binding, url),
        ...withoutWithheld(withheld),
      }),
      queryId: binding.query.queryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    });
  const records: SemanticRecordDto[] = [];
  for (;;) {
    if (!viewServes(list, withheld, state, state.viewId, true))
      return { refused: 'unreadable' };
    let result: SemanticQueryResultEnvelope;
    try {
      result = await page(records.length);
    } catch (error) {
      const next = withholding(list, withheld, error, binding.query.queryId);
      if (next === null) return { refused: 'unreadable' };
      withheld = next;
      records.length = 0;
      continue;
    }
    const total = result.listCoverage?.totalCount;
    if (total === undefined) return { refused: 'unreadable' };
    if (total > MOST_DRAWN_ROWS) return { refused: 'tooManyRows' };
    records.push(...result.records);
    if (records.length === total) {
      const { on, partly, untold, reaches, workedOut } = result.listCoverage!;
      return {
        records: engineRowsWritten(engineColumnsOf(view, list), records, on),
        withoutLabels: withheld.labels,
        // The same sentences as on the list's own page.
        says: [
          ...(workedOut ? [workedOutWords(workedOut)] : []),
          ...(partly ? [`${NOT_ALL_SHOWN}.`] : []),
          ...(untold ? [untold] : []),
          ...(reaches ? [`${rowsGoBack(reaches)}.`] : []),
          ...missingWords(result.listCoverage!, source?.answersText),
        ],
      };
    }
    // A page that brings nothing more would never end; a part is no whole.
    if (!result.records.length || records.length > total)
      return { refused: 'unreadable' };
  }
}

/** CODE-SCREEN-1: whether the rows are the person's own records alone. Rows an
 * engine gives say so themselves, in their mark. */
const drawnFromOwnAlone = async (
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  list: SurfaceList,
  queryId: string,
  companies: readonly string[],
): Promise<boolean> =>
  !hasSource(list) &&
  (await queryGateway.previewOwnRecordsOnly(view, queryId, companies));

/** CODE-SCREEN-1: the list a draft draws, in the company this person was in
 * last, or their first; the page lets them choose another. */
export async function drawingDraftAddress(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  { surfaceId, viewId }: DrawingDraft,
  draftId: string,
): Promise<string> {
  const { surfaces } = readCompiledSurfaceManifest(view);
  const surface = surfaces.find((one) => one.surfaceId === surfaceId);
  const companies = await openAccountsCompanies(view, gateways.queryGateway);
  const company =
    companies.find(({ recordId }) => recordId === rememberedCompany(view)) ??
    companies.find(({ main }) => main) ??
    companies[0];
  const address = new URL(
    surface
      ? surfaceHref(surface, undefined, false, {
          view,
          legalEntitySelection: company ? [company.recordId] : [],
        })
      : `/?${new URLSearchParams({ surface: surfaceId }).toString()}`,
    'http://surface-runtime.local',
  );
  if (viewId) address.searchParams.set('view', viewId);
  address.searchParams.set(DRAWING_DRAFT, draftId);
  return address.pathname + address.search;
}

/** CODE-SCREEN-1: a draft's drawing on the very view it is of, or nothing. */
async function drawingOfDraft(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  draftId: string,
  surfaceId: string,
  viewId: string | null,
): Promise<Drawing | null> {
  const draft = await gateways.drawings?.ofDraft(view, draftId);
  return draft?.surfaceId === surfaceId && draft.viewId === viewId
    ? draft.drawing
    : null;
}

/** CODE-SCREEN-1: what stands in the address of a list, whoever draws it. */
function drawnListParameters(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  state: DeclaredListState,
  legalEntitySelection: readonly string[],
): URLSearchParams {
  const base = new URL(
    surfaceHref(surface, undefined, false, { view, legalEntitySelection }),
    'http://surface-runtime.local',
  ).searchParams;
  return declaredListParameters(state, base, { page: 1 });
}

/**
 * CODE-SCREEN-1: the rows a frame draws, read as the person looking: the very
 * view the page names, with its company, filters and order. No program runs
 * here; the server runs it when this reading is closed.
 */
async function drawingRows(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  selection: SelectedSurface,
  binding: CompiledSurfaceDataBinding,
  {
    list,
    state,
    now,
  }: {
    readonly list: SurfaceList;
    readonly state: DeclaredListState;
    readonly now: Date;
  },
  drawing: Drawing | null,
  url: URL,
): Promise<SurfaceRuntimeResponse> {
  const { selected, surfaces } = selection;
  const companies = legalEntitySelectionForSurface(binding, url);
  if (!drawing)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const context = { view, legalEntitySelection: companies };
  const detailOf = (typeId: string) =>
    surfaces.find(
      (surface) =>
        surface.surfaceRole === 'record' &&
        surface.lifecycle === 'active' &&
        surfaceSourceEntityId(view, surface) === typeId,
    );
  const detail = detailOf(binding.query.sourceEntityId);
  const frame: Omit<FrameRequest, 'handed'> = {
    line: drawingLine(
      drawing,
      await drawnFromOwnAlone(
        view,
        gateways.queryGateway,
        list,
        binding.query.queryId,
        companies,
      ),
    ),
    title: drawing.label,
    addresses: drawingAddresses(
      drawnListParameters(view, selected, state, companies),
      drawing,
    ),
    // The list's own link to the record: its page asks the rights again.
    href: (recordId: string) =>
      surfaceHref(detail ?? selected, detail && recordId, false, context),
  };
  const answer = (
    more: Pick<FrameRequest, 'handed'> & Partial<FrameRequest>,
  ): SurfaceRuntimeResponse => ({
    statusCode: 200,
    html: '',
    drawing: { ...frame, ...more },
  });
  // The page was opened before a change went live: say so, draw nothing.
  if (url.searchParams.get(DRAWING_PROGRAM) !== drawing.digest)
    return answer({ handed: null, refused: 'changed' });
  const whole = await drawnRecords(
    view,
    binding,
    list,
    state,
    url,
    gateways.queryGateway,
    now,
  );
  if ('refused' in whole)
    return answer({ handed: null, refused: whole.refused });
  const declared = readCompiledSurfaceManifest(view).surfaces.find(
    ({ surfaceId }) => surfaceId === selected.surfaceId,
  );
  // An amount without its currency tells half of what is kept; the list that
  // is drawn may show it so, a program would add two currencies up.
  const withheld = await hiddenInList(
    view,
    gateways.queryGateway,
    declared!,
    binding.query.queryId,
    companies,
  );
  const rows = drawnRows({
    drawing,
    whole: declared!.list!,
    shown: list,
    records: whole.records,
    withoutLabels: whole.withoutLabels,
    present: (record, fieldId, value) =>
      figureBandLabel(list, fieldId, value) ??
      displayFieldValue(view, record, fieldId, value),
    currencyKept: (record, fieldId) => {
      const currency = presentedField(view, fieldId)?.logical?.currency;
      return (
        currency?.kind === 'stored' &&
        (withheld.has(currency.fieldId) ||
          record.withheldFieldIds?.includes(currency.fieldId) === true)
      );
    },
  });
  if (typeof rows === 'string') return answer({ handed: null, refused: rows });
  const [company] = companies;
  const days =
    company === undefined
      ? utcCivilDays(now, [0])
      : ((await gateways.companyCivilDays?.(view, company, now, [0])) ??
        utcCivilDays(now, [0]));
  const handed = { drawing, today: days.get(0)!.day, rows };
  if (!hasSource(list)) return answer({ handed });
  // Rows an engine gives: each opens the record it stands for, and says no
  // link where that is not among its columns.
  const source = sourceOfList(view, list);
  const opens = new Map(
    whole.records.map((row) => {
      const record = source ? recordOfSourceRow(source, row.values) : null;
      const page = record && detailOf(record.typeId);
      return [
        row.recordId,
        page ? surfaceHref(page, record.recordId, false, context) : null,
      ];
    }),
  );
  return answer({
    handed,
    href: (rowId) => opens.get(rowId) ?? null,
    // Whose program gave the rows, and that a part is missing.
    line: [frame.line, ...whole.says].join(' '),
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
    await loadBeside(
      view,
      selection.surfaces,
      gateways,
      scope[0] ?? null,
      calledBy(view, selection.surfaces),
    );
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
  /** BUTTON-FORMS-1: only from an address that opens a form (`answerStart`). */
  link: ReadButtonLink | null = null,
): Promise<SurfaceRuntimeResponse> {
  return asBeside(
    view,
    requestUrl,
    await withAddressEditor(view, requestUrl, gateways.addresses, () =>
      submitSurfaceRuntimeIntentInContext(
        view,
        requestUrl,
        submission,
        gateways,
        transport,
        sameOrigin,
        link,
      ),
    ),
    (sameOrigin && submission[BESIDE_KEPT]) || null,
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
  'way',
]);

async function submitSurfaceRuntimeIntentInContext(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  submission: SurfaceRuntimeSubmission,
  gateways: SurfaceRuntimeGateways,
  transport: 'page' | 'task-fragment' = 'page',
  sameOrigin = true,
  link: ReadButtonLink | null = null,
): Promise<SurfaceRuntimeResponse> {
  assertRequestRuntimeView(view);
  // NEW-BESIDE-1: without a script the small form is a page of its own, and
  // takes the first form along. Nothing of that one is saved.
  if (Object.hasOwn(submission, BESIDE_NEW)) {
    const asked =
      sameOrigin && transport === 'page'
        ? readBesideNew(submission, requestUrl)
        : null;
    if (!asked)
      return renderApplicationDiagnostic(400, {
        code: 'UNTRUSTED_CONTEXT_REJECTED',
      });
    const kept = JSON.stringify(asked.kept);
    // Longer than a page may send, it would come back empty.
    if (besideTooLong(kept)) {
      const first = await submitSurfaceRuntimeIntentInContext(
        view,
        requestUrl,
        besideSentAgain(asked.kept, null),
        gateways,
        'page',
        sameOrigin,
      );
      return {
        ...first,
        html: besideSaid(
          first.html,
          `This form is too long to add a record from here. Save it first.${besideLeft(asked.kept)}`,
        ),
      };
    }
    return {
      ...(await renderSurfaceRuntimeWithData(
        view,
        asked.href,
        gateways,
        null,
        null,
        kept,
      )),
      besideReturned: true,
    };
  }
  /** The first form of a small one, as it was sent. */
  const firstForm = async (
    recordId: string | null,
    said: string,
  ): Promise<SurfaceRuntimeResponse> => {
    const kept = sameOrigin ? readBesideKept(submission) : null;
    if (!kept)
      return renderApplicationDiagnostic(400, {
        code: 'UNTRUSTED_CONTEXT_REJECTED',
      });
    const first = await submitSurfaceRuntimeIntentInContext(
      view,
      kept.url,
      besideSentAgain(kept, recordId),
      gateways,
      'page',
      sameOrigin,
    );
    const back = asBeside(view, kept.url, first);
    return {
      ...back,
      html: besideSaid(back.html, `${said}${besideLeft(kept)}`.trim()),
      besideReturned: true,
    };
  };
  // It comes back before anything is asked of the small one, which may not be
  // there for this person any more.
  if (
    Object.hasOwn(submission, BESIDE_CANCEL) &&
    submission[BESIDE_KEPT] !== undefined &&
    isBeside(new URL(requestUrl, 'http://surface-runtime.local'))
  )
    return firstForm(null, '');
  const chosen = selectSurface(view, requestUrl);
  if ('statusCode' in chosen) return chosen;
  const shown = await withoutBookedDates(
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
  // ROLE-SHARED-2: only the form that asked for a company is pressed by a
  // tick, so nobody else's Save asks anything more.
  const byTick =
    shown.selected.surfaceRole === 'form' &&
    Object.hasOwn(submission, PRESS_COMPANY);
  const ticked = byTick
    ? await withTickPress(
        view,
        gateways,
        shown,
        submission.expectedRevision === undefined
          ? null
          : (submission.recordId ?? ''),
      )
    : shown;
  // Drawn while the tick was there, and sent after it was taken off.
  if (byTick && ticked === shown)
    return operationDiagnostic('OPERATION_PERMISSION_DENIED', 403);
  const selection = await withBeside(view, ticked, requestUrl, {
    kept: submission[BESIDE_KEPT] ?? null,
    submission,
  });
  if ('statusCode' in selection) return selection;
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
  const { beside } = selection.selected;
  // The mark of its opening says which record it makes and under which key,
  // whatever is sent.
  if (beside)
    submission = {
      ...submission,
      recordId: beside.recordId,
      idempotencyKey: beside.key,
    };
  // The first form of a small one is only drawn again. A form that does not
  // know how does nothing at all.
  if (
    Object.hasOwn(submission, BESIDE_BACK) &&
    !(submission.stepButton
      ? submission.stepStage === 'edit'
      : submission.compositionAction
        ? submission.taskStage === 'draw'
        : submission.draftSession
          ? /^(?:refresh$|take:)/u.test(submission.draftAction ?? '')
          : selection.selected.surfaceRole === 'form' &&
            boundOperation(binding, submission.operationId) &&
            !submission.paymentAction)
  )
    return renderApplicationDiagnostic(400, {
      code: 'UNTRUSTED_CONTEXT_REJECTED',
    });
  const besideCompany =
    legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    )[0] ?? null;
  if (!beside)
    await loadBeside(
      view,
      selection.surfaces,
      gateways,
      besideCompany,
      calledBy(view, selection.surfaces),
    );
  /** NEW-BESIDE-1: what the small form ended with. The first form comes back
   * where it was carried along; else the page around the frame reads it. */
  const besideDone = async (
    recordId: string | null,
    label: string,
    said: string,
  ): Promise<SurfaceRuntimeResponse> => {
    if (submission[BESIDE_KEPT] !== undefined) return firstForm(recordId, said);
    const page = selection.surfaces.find(
      (surface) =>
        surface.surfaceRole === 'record' &&
        surface.archetype === 'record' &&
        surfaceSourceEntityId(view, surface) === binding.query.sourceEntityId,
    );
    return {
      statusCode: 200,
      html: standalonePage(
        label || 'Saved',
        besideMade({
          recordId,
          label,
          said,
          href:
            page && recordId
              ? surfaceHref(page, recordId, false, {
                  view,
                  legalEntitySelection: besideCompany ? [besideCompany] : [],
                })
              : null,
        }),
      ),
    };
  };
  if (beside && Object.hasOwn(submission, BESIDE_CANCEL))
    return besideDone(null, '', '');
  const besideUrl = new URL(requestUrl, 'http://surface-runtime.local');
  const besideLink = besideUrl.searchParams.get(BESIDE) || null;
  const besideRead = (recordId: string) =>
    namedRecord(
      view,
      gateways,
      selection.surfaces,
      binding.query.sourceEntityId,
      besideCompany,
      recordId,
    );
  /** Null: the link may hold it. Else why not, by the rule its box goes by. */
  const besideStops = async (
    recordId: string,
    label: string,
  ): Promise<string | null> => {
    const takes = besideEligibility(selection.surfaces, besideLink);
    if (
      !takes ||
      (await workspaceEligible(
        view,
        gateways.queryGateway,
        takes,
        recordId,
      ).catch(() => false))
    )
      return null;
    return `“${label}” cannot be chosen here: this link takes only what is noted as ${beside!.marks.map((one) => `“${one}”`).join(', ')}. Do that on its own page first.`;
  };
  if (beside && Object.hasOwn(submission, BESIDE_USE)) {
    const found = await besideRead(submission[BESIDE_USE] ?? '');
    const stops = found && (await besideStops(found.recordId, found.label));
    return found
      ? besideDone(stops ? null : found.recordId, found.label, stops ?? '')
      : {
          statusCode: 422,
          html: plainRefusalPage(
            'Not chosen',
            'This record is not there for you any more. Nothing was chosen and nothing was saved.',
            // The first form has a way back of its own.
            submission[BESIDE_KEPT] === undefined
              ? backHere(requestUrl)
              : undefined,
          ),
        };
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
  const pageCompanies = legalEntitySelectionForSurface(
    binding,
    new URL(requestUrl, 'http://surface-runtime.local'),
  );
  const offeredOperations = await offeredSurfaceOperations(
    view,
    binding.operations,
    selection.selected,
    gateways.operationGateway,
    pageCompanies,
    false,
    rightsAsked(view, selection, binding, pageCompanies),
    () => tickMayOpenForm(view, selection, binding),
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
  // PAY-FILE-1: a file of a saved view is made, or one is taken back.
  if (Object.hasOwn(submission, FILE_STEP)) {
    if (!sameOrigin || fragment || !selection.selected.list)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    return submitListFile(
      {
        view,
        surface: selection.selected,
        binding,
        list: selection.selected.list,
        state: readDeclaredListState(selection.selected.list, url),
        url,
        gateways,
        now: gateways.clock?.() ?? new Date(),
        workspaceContext: await loadWorkspaceContextBar(
          view,
          selection,
          binding,
          gateways.queryGateway,
          legalEntitySelectionForSurface(binding, url),
          url,
          entry,
        ),
        selection,
      },
      submission,
    );
  }
  // The button that was pressed decides; the ticked rows only go along.
  const bulk =
    Object.hasOwn(submission, BULK_ALL) || Object.hasOwn(submission, BULK_JOB);
  if (bulk || Object.hasOwn(submission, TICK_BUTTON)) {
    if (!sameOrigin || fragment)
      return operationDiagnostic('OPERATION_UNSUPPORTED', 403);
    // A link opened the form and did its work: every way back from here is the
    // list as it stood, without the button and what was filled in.
    const sent = new URL(requestUrl, 'http://surface-runtime.local');
    const url = new URL(readButtonLink(sent)?.page ?? sent, sent);
    return (bulk ? submitBulk : submitTicked)(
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
      link,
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
      entry?.shared ? entry.selected : null,
      link,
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
    const words = await wordsBeforeMove(view, gateways, selection.surfaces, {
      operationId,
      pressed: boundOperation(binding, submission.operationId)?.operationId,
      entityId: binding.query.sourceEntityId,
      recordId: submission.recordId,
      revision: Number(submission.expectedRevision),
      company: legalEntitySelectionForSurface(
        binding,
        new URL(requestUrl, 'http://surface-runtime.local'),
      )[0],
      heldMoney: binding.heldMoney,
      without,
    });
    return words.length ? words.join(' ') : undefined;
  };
  // GOING-OUT-1: the bills to issue or to pay first, each with its page.
  const unpaidBefore = async (operationId: string) => {
    const [company] = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    return company &&
      submission.recordId &&
      waitsForBills(view.projections.operation.payload, operationId)
      ? unpaidLinks(
          view,
          await gateways.operationGateway
            .previewUnpaid(view, operationId, submission.recordId, company)
            .catch(() => []),
          company,
        )
      : '';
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
        (operationId) =>
          gateways.operationGateway.previewWords(
            view,
            operationId,
            submission.recordId ?? '',
            context.company,
          ),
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
  const stoppedOfDraft = (
    company: string | undefined,
    refused = false,
    told = false,
  ) =>
    stoppedDraftWords(
      view,
      gateways,
      selection.surfaces,
      {
        operationId: operation.operationId,
        recordId: submission.recordId,
        company,
      },
      refused,
      told,
    );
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
            backFromEdit(requestUrl, intent, submission, selection.surfaces),
            reference,
            intent === 'update' ? typedWords(view, selection, submission) : [],
          ),
        }
      : null;
  };
  /** SMALL-CURES-1: the lines of the very revision that is confirmed. */
  const linesUnderYes = async (): Promise<string> => {
    const { composition } = selection.selected;
    if (!operation.capabilityId || !composition || !submission.recordId)
      return '';
    const [company] = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    const record = await readShownRecord(
      view,
      selection.surfaces,
      gateways,
      binding.query.sourceEntityId,
      submission.recordId,
      company ?? '',
    );
    if (record?.revision !== Number(input.expectedRevision)) return '';
    return loadSurfaceComposition(
      view,
      selection.selected,
      record,
      requestUrl,
      company ?? null,
      gateways,
    ).then(renderLinesUnderYes, () => '');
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
  // BILL-CONTROL-1: and so is an engine's act that waits, such as Issue.
  const approvalMove =
    !boardOperation && gateways.recordApprovals
      ? moveNeedingApproval(view, operation.operationId)
      : undefined;
  // LOST-UNIT-1B: an action that asks opens its fields first. One that waits
  // for an approval is asked for with its values by the approval's own page.
  const asking =
    operation.transition && !approvalMove
      ? parsePinnedOperationCatalog(view.projections.operation.payload).find(
          ({ operationId }) => operationId === operation.operationId,
        )
      : undefined;
  const asks = asking && askedFields(view, asking);
  const questions = () =>
    asks
      ? moveQuestions(asks, operation, submission, backHere(requestUrl))
      : '';
  const typed =
    asks && wasAsked(asks, submission)
      ? askedArguments(asking, asks, submission)
      : null;
  const wrong = typed && 'says' in typed ? typed.says : null;
  if (
    asks &&
    typeof submission.confirmationGrant !== 'string' &&
    (!typed || wrong)
  )
    return {
      statusCode: wrong ? 422 : 200,
      html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-move-questions><h1>${escapeHtml(operation.label)}</h1>${wrong ? `<p role="alert">${escapeHtml(wrong)}</p>` : ''}${questions()}</main></body></html>`,
    };
  const given = typed && 'values' in typed ? typed.values : {};
  const approvalCompany = approvalMove
    ? (legalEntitySelectionForSurface(
        binding,
        new URL(requestUrl, 'http://surface-runtime.local'),
      )[0] ?? null)
    : null;
  const targetLabel = (entityId: string) => {
    const surfaces = selection.surfaces.filter((candidate) => {
      try {
        return (
          readCompiledSurfaceDataBinding(view, candidate).query
            .sourceEntityId === entityId
        );
      } catch {
        return false;
      }
    });
    // Its own page has its name; a list over it may be called anything.
    const surface =
      surfaces.find(({ label }) => /\sdetail$/iu.test(label)) ?? surfaces[0];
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
  /** BILL-CONTROL-1: the lines that make it wait, above what it asks. */
  const linesOverBefore = async () => {
    const over = await gateways
      .recordApprovals!.linesOver?.(
        view,
        operation.operationId,
        submission.recordId ?? '',
        approvalCompany,
      )
      .catch(() => undefined);
    // APPROVAL-STEPS-1: and every step, with what became of it.
    const steps = await gateways
      .recordApprovals!.stepsOf?.(
        view,
        operation.operationId,
        submission.recordId ?? '',
        approvalCompany,
      )
      .catch(() => undefined);
    return (
      (over
        ? linesOverHtml(over, 'These lines are above what they may be:')
        : '') +
      (steps?.length ? approvalStepsHtml(steps, 'Who has to say yes:') : '')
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
  /** OUTSIDE-1-A4: the words this action still asks a person to agree to, on a
   * page of their own before the yes; null once each of them was ticked. */
  let wordsYes: readonly string[] = operation.transition
    ? wordsTicked(submission)
    : [];
  const wordsBefore = async (): Promise<SurfaceRuntimeResponse | null> => {
    // A board shows no words and takes no yes to them: `boardTask` says where.
    if (!operation.transition || boardOperation) return null;
    const still = wordsStillToRead(
      await gateways.operationGateway.previewWords(
        view,
        operation.operationId,
        submission.recordId ?? '',
        legalEntitySelectionForSurface(
          binding,
          new URL(requestUrl, 'http://surface-runtime.local'),
        )[0] ?? null,
      ),
      wordsYes,
    );
    return (
      still && {
        statusCode: 200,
        html: standalonePage(
          operation.label,
          wordsQuestion(operation.label, submission, requestUrl, still),
        ),
      }
    );
  };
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
    const words = await wordsBefore();
    if (words) return words;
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
        wordsYes,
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
            ...(kind === 'setField' || kind === 'copyDay'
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
        [
          ...(await farDatesTyped(
            view,
            gateways,
            binding,
            operation,
            {
              arguments: moveArguments ?? {},
            },
            requestUrl,
          )),
          (await heldWarning(
            operation.operationId,
            (prepared.review.linkedSteps ?? []).flatMap((entry) =>
              runsStep(entry) ? [] : [entry.stepId],
            ),
          )) ?? [],
        ]
          .flat()
          .join(' ') || undefined,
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
  /** An engine's act that waits: the page that asks, or null to go on. */
  const actWaits = async (): Promise<SurfaceRuntimeResponse | null> => {
    if (submission[ASK_APPROVAL_FIELD] === 'yes') {
      const asked = await askApproval({
        recordId: submission.recordId ?? '',
        expectedRevision: Number(submission.expectedRevision),
      });
      if (asked !== 'confirm') return asked;
    }
    const { step, declined } = await approvalStep();
    if (!step) return null;
    return renderMoveApproval(
      selection.selected,
      operation,
      submission,
      requestUrl,
      step,
      declined,
      undefined,
      undefined,
      step === 'asked' ? '' : await linesOverBefore(),
    );
  };
  // CLOSE-LIST-1: what the press goes past is part of the yes, so every yes that
  // is given or read below is one to these reasons.
  const past = gonePastOf(submission);
  if (past.length && pressUnderWay()?.operationId !== operation.operationId)
    return duringPress(
      {
        view,
        operationId: operation.operationId,
        input: {},
        past,
        byPerson: true,
      },
      () =>
        submitSurfaceRuntimeIntentInContext(
          view,
          requestUrl,
          submission,
          gateways,
          transport,
          sameOrigin,
        ),
    );
  const waitsFor = async (): Promise<SurfaceRuntimeResponse | null> => {
    const recordId = submission.recordId ?? '';
    const company = binding.query.sourceEntityId.endsWith(
      ':entity.legal_entity',
    )
      ? recordId
      : legalEntitySelectionForSurface(
          binding,
          new URL(requestUrl, 'http://surface-runtime.local'),
        )[0];
    if (
      !gateways.readyBefore ||
      typeof submission.confirmationGrant === 'string' ||
      operation.confirmation !== 'humanRequired' ||
      !readyBeforePress(view, operation.operationId) ||
      !recordId ||
      !company ||
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        [operation.operationId],
        company,
      )) !== 'eligible' ||
      // Asked for its approval first: the lists are looked at with the yes.
      (approvalMove && (await approvalStep()).step)
    )
      return null;
    const ready = await gateways.readyBefore.standing(view, {
      operationId: operation.operationId,
      recordId,
      company,
      input: {},
    });
    const holding = ready ? holdingBack(ready, past) : [];
    return ready && holding.length
      ? renderReadyBefore(
          selection.selected,
          operation,
          submission,
          requestUrl,
          readyBeforeHtml(
            ready,
            past,
            readyListHref(view, operation.operationId, company),
          ),
          holding.every(({ mayPass }) => mayPass),
        )
      : null;
  };
  const waiting = await waitsFor();
  if (waiting) return waiting;
  let input: SurfaceOperationInput;
  if (issue) {
    if (!submission.confirmationGrant) {
      if (!linked) {
        // BILL-CONTROL-1: asked for before there is a yes to give. What Issue
        // asks itself (its accounts, a credit) comes once it may be pressed.
        const waits = approvalMove && (await actWaits());
        return waits ?? showIssue();
      }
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
      if (asks) moveArguments = given;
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
    wordsYes = wordsReadOf(input[WORDS_READ]);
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
      if (!(error instanceof InvalidSurfaceSubmissionError)) throw error;
      if (!Object.hasOwn(submission, BESIDE_BACK))
        return operationDiagnostic('OPERATION_INPUT_INVALID', 422);
      // Half a number or a date is what was typed all the same.
      const named = (prefix: string) =>
        Object.fromEntries(
          Object.entries(submission).flatMap(([name, value]) =>
            name.startsWith(prefix) ? [[name.slice(prefix.length), value]] : [],
          ),
        );
      const left = leftEmptyOf(submission);
      input = {
        values: named('value:'),
        relations: named('relation:'),
        ...(left.length ? { [LEFT_EMPTY_INPUT]: left } : {}),
      };
    }
  }
  // LOST-UNIT-1B: what an action without steps asked goes with it.
  if (asks && !linked && Object.keys(given).length)
    input = { ...input, arguments: given };
  // BOOKS-EASE-1: a value that is picked from a list is saved as that value,
  // however it was typed.
  const ownCompany = companyOfForm(
    binding,
    new URL(requestUrl, 'http://surface-runtime.local'),
  );
  const pickedFrom =
    selection.selected.surfaceRole === 'form' &&
    (intent === 'create' || intent === 'update')
      ? await loadFieldPicks(
          view,
          gateways.rowsOfRecord,
          ownCompany,
          formFieldIds(selection.selected),
        )
      : {};
  let notPicked: FormFieldRefusal | null = null;
  // What the record holds already stays as it is, also when its list does not
  // offer it any more.
  const held =
    intent === 'update' && submission.recordId && Object.keys(pickedFrom).length
      ? await readShownRecord(
          view,
          selection.surfaces,
          gateways,
          binding.query.sourceEntityId,
          submission.recordId,
          ownCompany ?? '',
        )
      : null;
  for (const [fieldId, choices] of Object.entries(pickedFrom)) {
    const part = input.values ? 'values' : 'patch';
    const values = input[part] as
      | Readonly<Record<string, RuntimeViewContract.ImmutableJsonValue>>
      | undefined;
    const typed = values?.[fieldId];
    if (typeof typed !== 'string' || !typed) continue;
    if (typed === held?.values[fieldId]) continue;
    const found = pickedValue(choices, typed);
    if ('value' in found)
      input = { ...input, [part]: { ...values, [fieldId]: found.value } };
    else
      notPicked ??= {
        ...formFieldRefusal([fieldId], input),
        message: found.says,
      };
  }
  // ROLE-SHARED-2: for which company a press by a tick is, as its form asked.
  const { tickPress } = selection.selected;
  const pressed = tickPress ? pressCompanyOf(tickPress, submission) : null;
  /** The form once more, with what was typed and why it was not saved. */
  const drawnAgain = (
    validation: FormFieldRefusal,
  ): Promise<SurfaceRuntimeResponse> =>
    refusedForm(
      view,
      requestUrl,
      gateways,
      intent,
      submission,
      {
        ...validation,
        ...(tickPress && { pressCompany: submission[PRESS_COMPANY] ?? '' }),
        ...(submission[BESIDE_KEPT] !== undefined && {
          besideKept: submission[BESIDE_KEPT],
        }),
      },
      selection,
    );
  // NEW-BESIDE-1: the first form comes back as it was sent; nothing is saved.
  if (Object.hasOwn(submission, BESIDE_BACK))
    return {
      ...(await drawnAgain({ ...formFieldRefusal([], input), message: '' })),
      statusCode: 200,
    };
  if (pressed && 'problem' in pressed)
    return drawnAgain({
      ...formFieldRefusal([], input),
      message: pressed.problem,
    });
  // UX-FORM-QUIET: a required text field left blank on create, or emptied on
  // an update, is refused beside the field before anything is invoked; the
  // provider refuses a create's by name for every other caller
  // (validateMutationInput).
  const blankRequired =
    selection.selected.surfaceRole === 'form' &&
    (intent === 'create' || intent === 'update')
      ? blankRequiredTextRefusal(operation, input)
      : null;
  if (blankRequired) return drawnAgain(blankRequired);
  if (notPicked) return drawnAgain(notPicked);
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
  if (suggested) return drawnAgain(suggested);
  // ROLE-SHARED-2: a record that is called the same, before a second one is made.
  if (
    selection.selected.surfaceRole === 'form' &&
    (intent === 'create' || intent === 'update') &&
    (tickPress ||
      beside ||
      selection.selected.layouts?.some(
        ({ body }) =>
          body.sameName &&
          body.mode === (intent === 'create' ? intent : 'edit'),
      ))
  ) {
    const [company = null] = legalEntitySelectionForSurface(
      binding,
      new URL(requestUrl, 'http://surface-runtime.local'),
    );
    const same = await askSameName(
      view,
      gateways.recordMerges,
      {
        entityId: binding.query.sourceEntityId,
        recordId: submission.recordId ?? '',
        company,
        values: (input.values ?? input.patch) as Readonly<
          Record<string, unknown>
        >,
      },
      submission[SAME_NAME_SEEN],
    );
    if (same)
      return drawnAgain({
        ...formFieldRefusal([], input),
        message: same.message,
        sameName: same,
      });
  }
  // GOING-OUT-1: a date that is far away is said before the yes. Where the
  // form has a review it stands there; a form that saves at once shows it
  // first, and the same button goes on.
  const farSaid =
    typeof submission.confirmationGrant === 'string'
      ? []
      : await farDatesTyped(
          view,
          gateways,
          binding,
          operation,
          input,
          requestUrl,
        );
  if (
    farSaid.length &&
    operation.confirmation !== 'humanRequired' &&
    submission[FAR_DATES_READ] !== farDatesRead(farSaid)
  )
    return renderFarDatesQuestion(
      operation.label,
      submission,
      requestUrl,
      farSaid,
    );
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
          step === 'asked' ? '' : await linesOverBefore(),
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
    // PAY-FILE-1: voiding it takes it out of no file another program has.
    const inFiles = gateways.listFiles
      ? await gateways.listFiles
          .read(
            view,
            { entityId: binding.query.sourceEntityId, company },
            { holding: [submission.recordId ?? ''].filter(Boolean) },
          )
          .catch(() => [])
      : [];
    voidReview = {
      summary: [
        voidAnswerWords(due, answer.reason, answer.again ?? 'bill'),
        ...inFiles.map(
          (file) =>
            `It stands in ${fileWords(file).replace(/^File/u, 'file')}. Voiding it here does not stop the program that has the file.`,
        ),
      ].join(' '),
      due: answer.again === 'notBilled' ? '' : voidDueHtml(due),
    };
  }
  // OUTSIDE-1-A4: also at the yes itself: words that changed since they were
  // read are shown again, and nothing is agreed to.
  const words = await wordsBefore();
  if (words) return words;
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
      // Figures this page does not show get no yes: the press asks for them.
      if (credit && (!credit.sentence || warned?.includes(credit.sentence))) {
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
        [
          ...farSaid,
          (operation.transition
            ? warned
            : operation.intent === 'archive'
              ? await heldWarning(operation.operationId)
              : await operationNotice(operation.operationId)) ?? [],
        ]
          .flat()
          .join(' ') || undefined,
        voidReview?.due ?? '',
        (operation.transition
          ? (await unpaidBefore(operation.operationId)) +
            (await stillToComeFields(operation.operationId))
          : await arrivalFields()) +
          (follows ? followsFields(follows.sentences, follows.digest) : ''),
        voidReview ? '' : await linesUnderYes(),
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
  const tickCompany =
    pressed?.companyId ??
    tickCompanyOf(
      {
        entityId: binding.query.sourceEntityId,
        recordId: submission.recordId ?? '',
      },
      operation.operationId,
    );
  const goesPast = (
    invocation: ReturnType<typeof gateways.operationMediation.issueInvocation>,
  ) =>
    past.length
      ? gateways.operationMediation.goingPast(view, invocation, past)
      : invocation;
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
        ? goesPast(
            gateways.operationMediation.issueTickPress(view, tickCompany),
          )
        : goesPast(
            gateways.operationMediation.issueInvocation(
              view,
              'UI',
              undefined,
              undefined,
              followsReadOf(submission),
            ),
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
    // NEW-BESIDE-1: this opening made its record before, and is sent again
    // with something else in it.
    const there = beside && (await besideRead(beside.recordId));
    if (there)
      return {
        statusCode: 409,
        html: standalonePage(
          there.label,
          besideSavedAlready(there, besideUrl, beside.kept),
        ),
      };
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
        // The yes of an engine's act carries its revision in the review alone.
        {
          ...submission,
          expectedRevision:
            submission.expectedRevision ?? String(input.expectedRevision),
        },
        requestUrl,
        'unusable',
      );
    // COMPANY-RULES-1: the press itself changed what the rule had read.
    const stopped = companyRuleStop(error);
    if (stopped && beside)
      return drawnAgain({ ...formFieldRefusal([], input), message: stopped });
    if (stopped)
      return {
        statusCode: 422,
        html: plainRefusalPage(
          `${operation.label}: not done`,
          stopped,
          intent === 'update'
            ? backFromEdit(requestUrl, intent, submission, selection.surfaces)
            : undefined,
        ),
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
    if (selection.selected.surfaceRole === 'form' && entry)
      return drawnAgain(entry);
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
      )
        return drawnAgain({
          fieldIds: rule.fieldAnchors,
          message: rule.message,
          proposedValues: proposedValues as Readonly<Record<string, unknown>>,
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
        });
    }
    // CROSS-RECORD-RULES S1 (review FIX 1): a move a rule refused shows the
    // rule's own sentence on the page it was pressed on (record page, board,
    // form), escaped, with the code as its reference line.
    // An edit it refused stays the edit of its record, with what was typed.
    const moveRefusal = moveRefusalOf(error);
    if (
      moveRefusal &&
      selection.selected.surfaceRole === 'form' &&
      intent === 'update'
    )
      return drawnAgain({
        ...formFieldRefusal([], input),
        message: moveRefusal.message,
      });
    if (moveRefusal && beside)
      return drawnAgain({
        ...formFieldRefusal([], input),
        message: moveRefusal.message,
      });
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
    // A small form keeps what was typed, whatever refuses it.
    if (plainSentence && beside)
      return drawnAgain({
        ...formFieldRefusal([], input),
        message: plainSentence,
      });
    if (plainSentence) {
      const title = ledgerRefusalSentence(error)
        ? 'Not posted'
        : `${operation.label}: not done`;
      return {
        statusCode: 422,
        html: plainRefusalPage(
          title,
          plainSentence,
          backFromEdit(requestUrl, intent, submission, selection.surfaces),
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
    // SMALL-CURES-1: nobody changed it: its stage does not allow this.
    const stage =
      ref.code === 'OPERATION_RECORD_CHANGED' &&
      ref.subject === 'MODULE_OPERATION_PRECONDITION_REFUSED' &&
      submission.recordId
        ? await stageStop(
            view,
            gateways,
            selection.surfaces,
            operation,
            binding.query.sourceEntityId,
            submission.recordId,
            company ?? null,
            error,
          )
        : null;
    if (stage)
      return {
        statusCode: 422,
        html: plainRefusalPage(
          `${operation.label}: not done`,
          stage,
          backHere(requestUrl),
          ref.subject,
        ),
      };
    if (beside && ref.code !== 'OPERATION_PERMISSION_DENIED')
      return drawnAgain({
        ...formFieldRefusal([], input),
        message:
          `${saidForGeneral(ref, refusalWords(error)?.sentence) ?? surfaceMessage(ref.code).sentence}.`.replace(
            /\.\.$/u,
            '.',
          ),
      });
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
  if (beside && !result.readBack)
    return besideDone(
      null,
      '',
      'It was saved, but you may not see it, so it was not chosen.',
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

  if (beside && result.readBack) {
    const field = pickerListSurfaceFor(
      view,
      selection.surfaces,
      result.readBack.entityId,
    )?.binding.displayFieldId;
    const { label } = namedChoice(
      view,
      [result.readBack],
      field,
    )(result.readBack);
    const marked = await markBeside(
      view,
      gateways,
      selection.surfaces,
      besideLink,
      besideCompany,
      result.readBack.recordId,
      submission.idempotencyKey ?? '',
    );
    if (!(await besideRead(result.readBack.recordId)))
      return besideDone(
        null,
        label,
        `“${label}” was added, but it cannot be chosen here.`,
      );
    const stops =
      !marked || (await besideStops(result.readBack.recordId, label));
    if (stops)
      return besideDone(
        null,
        label,
        `“${label}” was added, but it cannot be chosen here: this link takes only what is noted as ${beside.marks.map((one) => `“${one}”`).join(', ')}. Do that on its own page, then choose it.`,
      );
    return besideDone(
      result.readBack.recordId,
      label,
      `“${label}” was added.${besideWaits(view, selection.surfaces, result.readBack)}`,
    );
  }
  const notes = pressNotes(result.capabilityResult);
  const feedback = {
    intent,
    label: operation.label,
    record: result.readBack,
    trustLinked: result.trust !== null,
    press: { ...notes, notes: [...notes.notes, ...takenOff] },
  };
  // ROLE-SHARED-2: what a role adds goes on at its own page, where the Tasks
  // that are theirs stand, in the company it was added for.
  const home =
    pressed &&
    selection.surfaces.find(
      (surface) =>
        surface.surfaceRole === 'record' &&
        surface.archetype === 'record' &&
        surfaceSourceEntityId(view, surface) === binding.query.sourceEntityId,
    );
  if (home)
    return renderSurfaceRuntimeWithData(
      view,
      pageInCompany(view, home, result.readBack.recordId, pressed.companyId),
      gateways,
      feedback,
    );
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
    // WAITING-STOCK-1: and a hold's, which says who has the goods now.
    intent === 'command' &&
    (selection.selected.composition ||
      result.readBack.entityId.endsWith(':entity.reservation')) &&
    pageRecordId === result.readBack.recordId
  )
    // A composed record page refreshes its bound reads. Commands sent without
    // a record in the URL and archive responses use the operation read-back.
    return renderSurfaceRuntimeWithData(view, requestUrl, gateways, feedback);

  // SCREENS-UPGRADE-1: a row typed into in a List goes back to that List.
  const backToList =
    intent === 'update' && submission[ROW_LIST] !== undefined
      ? listReturn(
          selection.surfaces,
          submission[ROW_LIST],
          result.readBack.recordId,
        )
      : null;
  if (backToList) return { statusCode: 303, location: backToList, html: '' };
  const companyContext =
    selection.selected.surfaceRole === 'form' && !binding.query.legalEntityScope
      ? await landingCompanyContext(
          view,
          selection,
          gateways.queryGateway,
          request,
        )
      : null;
  // SCREENS-UPGRADE-1: saved from a timeline bar, so the way back stays.
  const savedFrom = request.searchParams.get(MOVE_TIMELINE);
  const savedBack =
    savedFrom && intent === 'update'
      ? selection.surfaces.find(
          (s) => s.surfaceId === savedFrom && s.lifecycle === 'active',
        )
      : undefined;
  const savedDates = savedBack
    ? proposedDates(
        savedBack,
        result.readBack,
        new URLSearchParams(
          [...request.searchParams.entries()].filter(
            ([name]) => !['move', 'by'].includes(name),
          ),
        ),
        String,
      )
    : null;
  return renderSelectedSurface(
    view,
    pressed
      ? await withTickPress(view, gateways, shown, result.readBack.recordId)
      : selection,
    {
      records: [result.readBack],
      status: 'READY',
      ...(savedDates && {
        proposedDates: { ...savedDates, words: 'The dates are saved.' },
      }),
      // CARD-1: a saved record takes files on this page as when it is opened.
      ...(selection.selected.surfaceRole === 'form' &&
        gateways.documents &&
        !result.readBack.archived && {
          documentsUploads: gateways.documents.scannerLabel !== null,
        }),
    },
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
  /** SCAN-1: of a record every company shares, the company its page is read in:
   * the one its buttons were offered for. */
  settled: string | null,
  /** BUTTON-FORMS-1: a link opens the form, and this is what it fills in. */
  link: ReadButtonLink | null = null,
): Promise<SurfaceRuntimeResponse> {
  let asked = readStepSubmission(submission);
  const steps = gateways.stepButtons;
  if (!asked || !steps)
    return renderApplicationDiagnostic(400, {
      code: 'UNTRUSTED_CONTEXT_REJECTED',
    });
  const missing = () =>
    renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = legalEntitySelectionForSurface(binding, url);
  if (companies.length > 1) return missing();
  const company = companies[0] ?? settled;
  const press = pressOf(asked, {
    surfaceId: selection.selected.surfaceId,
    company,
    recordId: url.searchParams.get('record'),
  });
  // A form keeps its key until it has done its work, so that it is never done
  // twice; the button on a page starts another one.
  const requestKey = UUID_PATTERN.test(asked.yes.requestKey)
    ? asked.yes.requestKey
    : randomUUID();
  // MAIL-1: a password goes no further than this as it was typed.
  asked = {
    ...asked,
    answers: await steps.sealed(view, press, asked.answers),
  };
  // BANK-LINES-1: a file is held first; what goes on is where, never the file.
  let problem: { readonly problem: string; readonly problemAt: string } | null =
    null;
  for (const { ask, name, bytes } of asked.files ?? []) {
    const held = await steps.hold(view, press, asked.answers, ask, {
      name,
      bytes,
    });
    if (!held) return missing();
    if ('problem' in held) {
      problem = { problem: held.problem, problemAt: ask };
      asked = { ...asked, step: 'edit' };
    } else
      asked = {
        ...asked,
        answers: { ...asked.answers, [ask]: held.answer },
      };
  }
  const read = link
    ? await steps.fill(view, press, link, asked.yes)
    : asked.step === 'confirm'
      ? await steps.confirm(view, press, asked.answers, asked.yes)
      : await steps.read(
          view,
          press,
          asked.step === 'open' ? null : asked,
          asked.step === 'edit',
          asked.yes.requestKey ? asked.yes : undefined,
          requestKey,
        );
  if (!read) return missing();
  const answer =
    problem && read.kind === 'ask' ? { ...read, ...problem } : read;
  if (answer.kind === 'opens') {
    // SCAN-1: nothing was written: the page itself opens.
    const { record, count } = answer;
    const page = mergeRecordLink(
      view,
      selection.surfaces,
      record.company ?? company,
    )(record.entityId, record.recordId);
    const form =
      count &&
      selection.surfaces.find(
        ({ surfaceRole, documentEditor: own }) =>
          surfaceRole === 'form' &&
          own?.recordSurfaceId === selection.selected.surfaceId,
      );
    if (!page || (count && !form)) return missing();
    const to = new URL(
      form
        ? surfaceHref(form, record.recordId, false, {
            view,
            ...(company ? { legalEntitySelection: [company] } : {}),
          })
        : page,
      url,
    );
    if (count)
      to.searchParams.set(COUNT, `${count.field}:${scannedText(count)}`);
    return { html: '', statusCode: 303, location: to.pathname + to.search };
  }
  if (answer.kind === 'done' && answer.file) {
    const { name, rows } = answer.file;
    const excel = submission.fileFormat === 'xlsx';
    const plain = name.replace(/\.csv$/u, '');
    return Object.freeze({
      // A spreadsheet reads the names right only with the mark in front.
      download: Object.freeze(
        excel
          ? {
              body: excelFile({ title: plain, rows, about: [] }),
              contentType: EXCEL_CONTENT_TYPE,
              fileName: `${plain}.xlsx`,
            }
          : {
              body: `\uFEFF${csvSheet(rows.map((row) => row.map(fileText)))}`,
              contentType: 'text/csv; charset=utf-8' as const,
              fileName: name,
            },
      ),
      html: '',
      statusCode: 200,
    });
  }
  await loadShellMenu(view, gateways);
  const ordinary =
    answer.kind === 'review' && answer.ordinary
      ? await ordinaryWords(view, gateways, selection.surfaces, answer.ordinary)
      : [];
  // BANK-RULES-1: a change it calls for is asked of who may draft one.
  const drafts =
    answer.kind === 'done' &&
    answer.suggests !== undefined &&
    ((await gateways.draftsChange?.(view, answer.suggests.change.kind)) ??
      false);
  const { title, html, status } = stepPage(answer, asked, {
    ordinary,
    drafts,
    url: url.pathname + url.search,
    link: (entityId, recordId, own, archived) =>
      mergeRecordLink(view, selection.surfaces, own ?? company)(
        entityId,
        recordId,
        archived,
      ),
    file: recordFileHref,
    requestKey,
    fileFormat: submission.fileFormat === 'xlsx' ? 'xlsx' : null,
    turn: linkTurn(view, submission[OPENED_BY]),
    signIn: gateways.contactStaffOrigin ?? null,
    beside: (entityId, linkId) => besideOffer(view, entityId, linkId),
    readyList: (operationId, one) => readyListHref(view, operationId, one),
    changes: ({ changes, zone }) =>
      changeWords(
        view,
        {
          changes,
          zone,
          leftOut: false,
          older: false,
          workedOut: false,
          complete: { kind: 'whole' },
        },
        displayFieldValue,
      ).rows.map(({ cells: [, , what, from, to] }) => [what, from, to]),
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
  {
    stepButtons: actions,
    contactStaffOrigin,
  }: Pick<SurfaceRuntimeGateways, 'contactStaffOrigin' | 'stepButtons'>,
): Promise<PopupButton[]> {
  if (
    !actions ||
    !surface.popupActions?.some(
      ({ revision }) => revision.target.kind === 'engineAction',
    )
  )
    return [];
  const offered = await actions
    .offered(view, {
      surfaceId: surface.surfaceId,
      company,
      recordId,
    })
    // The page itself still shows.
    .catch(() => []);
  return offered
    .filter(
      // Those of a row or a part stand there (`partButtons`), and one for every
      // page stands in its frame.
      ({ onward, place }) =>
        !['row', 'part', 'everyPage'].includes(place) &&
        (!onward || contactStaffOrigin !== undefined),
    )
    .map((button) => ({
      actionId: button.actionId,
      html: stepButton(url, button),
    }));
}

/** SOURCES-MORE-1: the buttons beside each row an engine gives, by the row;
 * undefined where this person has none on any row of this page. */
async function rowStepButtons(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  url: string,
  company: string | null,
  records: readonly SemanticRecordDto[],
  actions: SurfaceRuntimeGateways['stepButtons'],
): Promise<ReadonlyMap<string, (described: string) => string> | undefined> {
  const source = sourceOfList(view, surface.list);
  // The engine itself keeps some rows from every act, and says why.
  const open = records.filter(
    ({ values }) =>
      source &&
      (!source.actsWhen || values[source.actsWhen.columnId] === 'true'),
  );
  if (
    !source ||
    !actions ||
    !open.length ||
    !surface.popupActions?.some(({ revision }) => revision.place === 'row')
  )
    return undefined;
  const buttons = (
    await actions
      .offered(view, {
        surfaceId: surface.surfaceId,
        company,
        recordId: null,
      })
      // The list itself still shows.
      .catch(() => [])
  ).filter((one) => one.place === 'row' && one.source === source.sourceId);
  /** Those that still say what their step says by itself. */
  const plain = new Set(
    surface.popupActions.flatMap(({ revision: { actionId, label, target } }) =>
      target.kind === 'engineAction' &&
      buttonEntry(target.action)?.button.label === label.text
        ? [actionId]
        : [],
    ),
  );
  /** What the row says of itself, where it is only opened. */
  const opens = (values: SemanticRecordDto['values']) =>
    source.columns
      .flatMap(({ columnId, value }) =>
        value.kind === 'choice'
          ? value.options.filter((one) => one.optionId === values[columnId])
          : [],
      )
      .find((one) => one.opens)?.opens;
  return buttons.length
    ? new Map(
        open.map(({ recordId, values }) => [
          recordId,
          (described: string) =>
            buttons
              .map((button) =>
                stepButton(
                  url,
                  plain.has(button.actionId)
                    ? { ...button, label: opens(values) ?? button.label }
                    : button,
                  { rowId: recordId, described },
                ),
              )
              .join(' '),
        ]),
      )
    : undefined;
}

async function recordPopupButtons(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  url: string,
  scope: string | null,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'contactStaffOrigin' | 'operationGateway' | 'stepButtons'
  >,
  composition?: CompositionData,
): Promise<PopupButton[]> {
  if (!surface.popupActions) return [];
  const gateway = gateways.operationGateway;
  const offered = await availablePopups(
    view,
    surface.popupActions,
    record,
    scope,
    gateway,
    compositionValueResolver(composition),
    composition?.ticked,
  );
  return [
    ...offered.map(({ revision }) => ({
      actionId: revision.actionId,
      html: `<form method="post" action="${escapeHtml(url)}"><input type="hidden" name="compositionAction" value="${escapeHtml(revision.actionId)}"><button class="secondary-action" data-action-id="${escapeHtml(revision.actionId)}">${escapeHtml(revision.label.text)}</button></form>`,
    })),
    ...(record.archived
      ? []
      : await pageStepButtons(
          view,
          surface,
          url,
          scope,
          record.recordId,
          gateways,
        )),
  ];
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
  // PAGES-1: a piece that could not be read is the page's to say.
  if (drawnAs() === 'piece' && data.status === 'DIAGNOSTIC')
    throw new PieceUnread(data.code);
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
    (data.status === 'READY' && data.books
      ? `<p>${data.books.map((one) => `<a class="secondary-action" href="${escapeHtml(one.href)}">${escapeHtml(one.label)}</a>`).join(' ')}</p>${data.books.map((one) => (one.note ? `<p role="note">${escapeHtml(one.note)}</p>` : '')).join('')}`
      : '');
  const body = `${nativeTask ? recordTaskRegion(fragment?.outcome ?? (data.status === 'READY' && (!selected.composition || !selected.slots.some((s) => s.slot === 'childTables')) ? (data.compositionTask ?? '') : '')) : ''}${pageHeading}${withheldFieldsNote(view, selected)}${ownStartNote(selected)}${bookedDatesNote(view, selected)}${data.status === 'READY' && data.unchecked ? `<p role="note" data-unchecked>${escapeHtml(data.unchecked)}</p>` : ''}${billing}
    <div class="surface-grid" data-surface-archetype="${escapeHtml(selected.archetype)}" data-surface-id="${escapeHtml(selected.surfaceId)}"${labelsMark(selected.surfaceRole === 'form' ? findRelatedSurface(view, selected, surfaces, 'record') : selected)}>
      ${renderedSlots.map((result, index) => result.html + (selected.slots[index]?.slot === 'commandBar' ? (data.status === 'READY' ? (data.documentSent ?? '') + (data.openBalances ?? '') + (data.ratePrices ?? '') + (data.hostedCardActions ?? '') + (data.bookingSetActions ?? '') : '') : '')).join('')}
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
    ...(data.status === 'READY' &&
      data.drawing &&
      'html' in data.drawing && { holdsDrawing: true as const }),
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
    Pick<
      SemanticQueryGateway,
      | 'previewWithheldFields'
      | 'previewOwnStart'
      | 'previewSourceColumns'
      | 'previewFigures'
    >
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
  // Advisory: the read decides again, and withholds. A figure is worked out in
  // one company, so whether it is there is asked of that company.
  const companies =
    forRole.size ||
    restricted ||
    (selected.list &&
      (hasSource(selected.list) || figuresInList(selected.list).size))
      ? companiesOfPage(view, selected, requestUrl)
      : [];
  // A document's form holds its lines as well: their own hidden fields too.
  const lines = selected.documentEditor?.lineQueryId;
  const withheld = new Set<string>();
  for (const queryId of [
    selected.dataSourceQueryId,
    ...(lines && forRole.size ? [lines] : []),
  ])
    for (const id of await hiddenInList(
      view,
      gateway,
      selected,
      queryId,
      companies,
    ).catch(() => []))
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

/** The page of a record all companies share, in this company where the page
 * has sections of one. */
function pageInCompany(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  recordId: string,
  companyId: string,
): string {
  const parameterId =
    surface.workspace?.entry &&
    registeredSemanticQueryFromPinnedView(
      view,
      surface.workspace.entry.authorizationQueryId,
    )?.legalEntityScope?.operand.parameterId;
  return `${surfaceHref(surface, recordId)}${parameterId ? `&${String(new URLSearchParams({ [parameterId]: companyId }))}` : ''}`;
}

/**
 * ROLE-SHARED-2: the same form for a person whom only a tick of their role
 * lets press it, without what the tick may not write; for everybody else the
 * page as it was. Before anything is read for it.
 */
async function withTickPress(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'operationGateway' | 'queryGateway'>,
  selection: SelectedSurface,
  recordId: string | null,
): Promise<SelectedSurface> {
  const { selected, surfaces } = selection;
  if (selected.surfaceRole !== 'form' || selected.documentEditor)
    return selection;
  let binding: CompiledSurfaceDataBinding;
  try {
    binding = readCompiledSurfaceDataBinding(view, selected);
  } catch {
    // The page says so itself.
    return selection;
  }
  const operationId = binding.operations.find(
    ({ intent }) => intent === (recordId === null ? 'create' : 'update'),
  )?.operationId;
  const ticked = await tickedForm(
    view,
    gateways,
    selected,
    binding,
    recordId,
    writerFilledFieldIds(view, operationId ?? ''),
    formFieldLabels(
      view,
      selected,
      surfaces,
      recordId === null ? 'create' : 'edit',
    ),
  );
  return ticked
    ? { ...selection, selected: shownInsteadOf(selected, ticked) }
    : selection;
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
  { withheldFieldIds: withheld }: CompiledSurfaceDefinition,
): string {
  // A figure that is kept from the person is not named either.
  const figures = new Set(
    (view.engines?.figures ?? []).map(({ figureId }) => figureId),
  );
  const withheldFieldIds = withheld?.filter((id) => !figures.has(id));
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

/** BOOKS-EASE-1: the company a form of a record is drawn for and saved in, the
 * same for both; none for a record of no company, or of more than one. */
function companyOfForm(
  binding: CompiledSurfaceDataBinding,
  url: URL,
): string | undefined {
  const all = legalEntitySelectionForSurface(binding, url);
  return all.length === 1 ? all[0] : undefined;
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
  if (!landing?.launcher || !landing.workspace?.entry || drawnAs() === 'piece')
    return null;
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

/** What people call a company, for the head of a report: its name, where the
 * application says which field that is, else the word its picker shows. */
async function companyCalled(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  surfaces: readonly CompiledSurfaceDefinition[],
  companyId: string | undefined,
  context: WorkspaceContextBar | null,
): Promise<string> {
  const entry = surfaces.find(
    (surface) => surface.lifecycle === 'active' && surface.workspace?.entry,
  )?.workspace?.entry;
  const named = entry
    ? (
        await workspaceList(
          view,
          queryGateway,
          entry.companyQueryId,
          null,
        ).catch(() => [])
      ).find((one) => one.recordId === companyId)?.values[
        entry.companyNameFieldId
      ]
    : null;
  return typeof named === 'string' && named.trim()
    ? named
    : (context?.options.find((one) => one.recordId === companyId)?.label ?? '');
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
          .filter(
            (surface) =>
              surface.surfaceRole === 'list' && !surface.list?.source,
          )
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
    // Rows an engine gives are no list of the type's records to choose from.
    if (surface.surfaceRole !== 'list' || surface.list?.source) return [];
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
export function pageFieldLabels(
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

/** SMALL-CURES-1: each record as a choice, by the name it is told apart by. */
function namedChoice(
  view: RuntimeViewContract.RequestRuntimeView,
  records: readonly SemanticRecordDto[],
  labelFieldId: string | null | undefined,
) {
  const names = choiceNames(
    view,
    readCompiledSurfaceManifest(view).surfaces,
    records,
    (record) => {
      const label = labelFieldId
        ? labelOrName(
            view.projections.query.payload,
            record,
            labelFieldId,
            record.displayValues?.[labelFieldId] ??
              record.values[labelFieldId] ??
              null,
          )
        : null;
      return typeof label === 'string' ? label : null;
    },
  );
  return ({ recordId }: SemanticRecordDto) =>
    Object.freeze({ label: names.get(recordId)!, recordId });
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
            relationLabels: (
              await lineNameJoins(
                view,
                readCompiledSurfaceManifest(view).surfaces,
                queryGateway,
                query.queryId,
                legalEntitySelection.length === 1
                  ? legalEntitySelection[0]!
                  : null,
              )
            ).map((label) => ({ ...label })),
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
    const records = await withRecordsApart(
      view,
      readCompiledSurfaceManifest(view).surfaces,
      shared.records,
      (queryId, recordId) =>
        workspaceGet(
          view,
          queryGateway,
          queryId,
          legalEntitySelection.length === 1 ? legalEntitySelection[0]! : null,
          recordId,
        ),
    );
    const options = records
      .map(namedChoice(view, records, displayFieldId))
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
  const { tickPress, beside } = selection.selected;
  if (tickPress?.stop) return Object.freeze({ pickers, status: 'ready' });
  for (const relation of authority.relationInputs) {
    // ROLE-SHARED-2: an absent link is left out before its list is read.
    if (tickPress && relation.relationId !== tickPress.relationId) continue;
    // NEW-BESIDE-1: nor a link the small form does not ask.
    if (beside && !beside.relationIds.has(relation.relationId)) continue;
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
        takes: relation.targetEntityId,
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
    // CHOICE-MEMORY-1: read as the field's own value is, so that a yes of the
    // form is the yes that is saved.
    const proposed = Object.fromEntries(
      Object.entries(proposedOf(submission)).map(([fieldId, value]) => {
        const field = operation.inputFields?.find(
          (one) => one.fieldId === fieldId,
        );
        const read = formFieldMutation(
          field,
          intent,
          value,
          field && !field.required ? 'nothing' : undefined,
        );
        return [fieldId, read.kind === 'set' ? read.value : value];
      }),
    );
    return {
      recordId: submission.recordId ?? '',
      ...(leftEmpty.length ? { [LEFT_EMPTY_INPUT]: leftEmpty } : {}),
      ...(Object.keys(proposed).length ? { [PROPOSED_INPUT]: proposed } : {}),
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
        // OUTSIDE-1-A4: the words that were ticked, by their digests.
        ...(operation.transition && wordsTicked(submission).length
          ? { [WORDS_READ]: wordsTicked(submission) }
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
/**
 * Where a row saved in a list leads back to: the list's own address, which the
 * page posted. Only a list of this release is followed, never another place.
 */
function listReturn(
  surfaces: readonly CompiledSurfaceDefinition[],
  posted: string | undefined,
  recordId: string,
): string | null {
  const parameters = postedList(surfaces, posted);
  if (!parameters) return null;
  parameters.delete('cell');
  parameters.set('typing', 'on');
  parameters.set('saved', recordId);
  return `/?${parameters.toString()}#row-${encodeURIComponent(recordId)}`;
}

function postedList(
  surfaces: readonly CompiledSurfaceDefinition[],
  posted: string | undefined,
): URLSearchParams | null {
  if (!posted || posted.length > 4000) return null;
  const parameters = new URLSearchParams(posted);
  const list = surfaces.find(
    (s) => s.surfaceId === parameters.get('surface') && s.list,
  );
  return list?.lifecycle === 'active' ? parameters : null;
}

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
  // SCREENS-UPGRADE-1: a row typed into in a List names the fields it shows.
  // The rest are no part of the save, so nothing about them is read or judged.
  const row =
    intent === 'update' && submission[ROW_FIELDS] !== undefined
      ? new Set(submission[ROW_FIELDS].split(' '))
      : null;
  // An omitted field is never rendered and never read: a submission naming
  // one changes nothing, as a key naming no form field never does.
  for (const fieldId of formFieldIds(surface)) {
    if (row && !row.has(fieldId)) continue;
    const field = fields.get(fieldId);
    const mutation = formFieldMutation(
      field,
      intent,
      enumChoiceFromWords(surface, fieldId, submission[`value:${fieldId}`]),
      submission[`${FORM_EMPTY_INTENT_PREFIX}${fieldId}`],
    );
    // An address goes only when all of it was emptied: the parts that are
    // still filled in win over its one line.
    if (
      field?.kind === 'addressFieldType' &&
      submission[`value:${fieldId}`] === '' &&
      addressHasParts(`value:${fieldId}`, submission)
    ) {
      try {
        entries.push([
          fieldId,
          addressFromForm(`value:${fieldId}`, submission),
        ]);
      } catch {
        entries.push([fieldId, addressTyped(`value:${fieldId}`, submission)]);
      }
      continue;
    }
    if (mutation.kind === 'nothing') continue;
    if (dateTime.has(fieldId) && mutation.kind === 'set') {
      if (mutation.value === '') {
        entries.push([fieldId, '']);
        continue;
      }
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
    if (
      field?.kind === 'addressFieldType' &&
      mutation.kind === 'set' &&
      mutation.value !== ''
    ) {
      try {
        entries.push([
          fieldId,
          addressFromForm('value:' + fieldId, submission),
        ]);
      } catch {
        entries.push([fieldId, addressTyped(`value:${fieldId}`, submission)]);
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
    // The form names what is blank (`blankRequiredTextRefusal`) before
    // anything is saved; an action's own fields are refused as before.
    if (
      field.kind === 'textFieldType' ||
      intent === 'create' ||
      intent === 'update'
    ) {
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
  remembered?: Readonly<Record<string, unknown>>;
  suggestedOptions?: Readonly<Record<string, SurfaceRelationPickerOption>>;
  /** ROLE-SHARED-2: records of that name, and the company a tick was for. */
  sameName?: SameNameAsked;
  pressCompany?: string;
  /** NEW-BESIDE-1: the first form a small form carries along. */
  besideKept?: string;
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
  return target
    ? namedRecord(view, gateways, surfaces, target, company, recordId)
    : null;
}

/** One record by the name it is chosen by, under this person's own rights. */
async function namedRecord(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  target: string,
  company: string | null,
  recordId: string,
): Promise<SurfaceRelationPickerOption | null> {
  const list = pickerListSurfaceFor(view, surfaces, target);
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
    await gateways.operationGateway.suggestStarts(
      view,
      operation.operationId,
      {
        relations,
        values: (input.values ?? {}) as Readonly<Record<string, unknown>>,
      },
      typeof company === 'string' ? company : null,
    )
  ).filter(
    ({ fieldId, link }) =>
      submission[`${SUGGESTION_SEEN}${fieldId}`] !== 'yes' &&
      !left.includes(fieldId) &&
      // CHOICE-MEMORY-1: only what this form asks can be shown on it.
      (link || submission[`value:${fieldId}`] !== undefined),
  );
  // Only somebody the form can show already chosen is suggested.
  const found: (SuggestedStart & { option?: SurfaceRelationPickerOption })[] =
    [];
  for (const one of asked) {
    if (!one.link) {
      found.push(one);
      continue;
    }
    const option = await linkedOption(
      view,
      gateways,
      selection.surfaces,
      binding,
      typeof company === 'string' ? company : null,
      one.fieldId,
      String(one.value),
    );
    if (option) found.push({ ...one, option });
  }
  if (!found.length) return null;
  const refusal = formFieldRefusal([], input);
  return {
    ...refusal,
    suggestedOptions: Object.fromEntries(
      found.flatMap(({ fieldId, option }) =>
        option ? [[fieldId, option]] : [],
      ),
    ),
    message: SUGGESTED_FIRST,
    proposedValues: {
      ...refusal.proposedValues,
      ...Object.fromEntries(
        found.flatMap(({ fieldId, value, link }) =>
          link ? [] : [[fieldId, value]],
        ),
      ),
    },
    proposedRelations: {
      ...relations,
      ...Object.fromEntries(
        found.flatMap(({ fieldId, value, link }) =>
          link ? [[fieldId, value]] : [],
        ),
      ),
    },
    suggested: Object.fromEntries(
      found.map((one) => [one.fieldId, proposalNote(one)]),
    ),
    remembered: {
      ...refusal.remembered,
      ...Object.fromEntries(
        found.flatMap(({ fieldId, told, value }) =>
          told ? [[fieldId, value]] : [],
        ),
      ),
    },
  };
}

/** LINK-START-1: a refused form comes back with its boxes as they were, and with
 * what it had proposed. */
const leftEmptyShown = (
  input: SurfaceOperationInput,
): {
  readonly leftEmpty?: readonly string[];
  readonly remembered?: Readonly<Record<string, unknown>>;
} => ({
  ...(Array.isArray(input[LEFT_EMPTY_INPUT])
    ? { leftEmpty: input[LEFT_EMPTY_INPUT] as readonly string[] }
    : {}),
  ...(input[PROPOSED_INPUT]
    ? {
        remembered: input[PROPOSED_INPUT] as Readonly<Record<string, unknown>>,
      }
    : {}),
});

/** The address an edit was sent from, with its record: the form's own address
 * names none, and leads to an empty form for a new one. */
function editedHere(
  requestUrl: string,
  intent: SurfaceOperationIntent,
  { recordId }: SurfaceRuntimeSubmission,
): string {
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  if (intent === 'update' && recordId) url.searchParams.set('record', recordId);
  return `${url.pathname}${url.search}`;
}
/** The same where the request is not read yet: an edit posts its values with
 * the revision they were typed on. */
export const sentFrom = (
  requestUrl: string,
  submission: SurfaceRuntimeSubmission | null,
): string =>
  editedHere(
    requestUrl,
    submission?.expectedRevision &&
      Object.keys(submission).some((name) => name.startsWith('value:'))
      ? 'update'
      : 'command',
    submission ?? {},
  );
/** Where "Back" leads after a refused edit: the list a row was typed in, else
 * the edit form of the record. */
function backFromEdit(
  requestUrl: string,
  intent: SurfaceOperationIntent,
  submission: SurfaceRuntimeSubmission,
  surfaces: readonly CompiledSurfaceDefinition[],
): string {
  const list = postedList(surfaces, submission[ROW_LIST]);
  return intent === 'update' && list
    ? `/?${list.toString()}#row-${encodeURIComponent(submission.recordId ?? '')}`
    : editedHere(requestUrl, intent, submission);
}

/** What was typed, by the names of its fields, for a page that cannot show it
 * in its form. */
function typedWords(
  view: RuntimeViewContract.RequestRuntimeView,
  { selected, surfaces }: SelectedSurface,
  submission: SurfaceRuntimeSubmission,
): readonly (readonly [string, string])[] {
  const label = formFieldLabels(view, selected, surfaces, 'edit');
  // Only fields of the form, as the save reads them, whatever a request names.
  const row = submission[ROW_FIELDS]?.split(' ');
  const fields = formFieldIds(selected).filter(
    (fieldId) => !row || row.includes(fieldId),
  );
  return fields.flatMap((fieldId) => {
    const typed = submission[`value:${fieldId}`]?.trim();
    if (!typed) return [];
    const field = selected.fields?.find((one) => one.fieldId === fieldId);
    const said =
      field?.kind === 'enumFieldType'
        ? field.options.find((one) => one.optionId === typed)?.label
        : field?.kind === 'booleanFieldType'
          ? typed === 'true'
            ? 'Yes'
            : 'No'
          : undefined;
    return [[label(fieldId), said ?? typed] as const];
  });
}

/**
 * SCREENS-JOIN-1: the one way a refused form is drawn again. A refused edit
 * comes back as the edit of that record: its address names the record, it
 * keeps the revision that was posted, never the stored one, so a change that
 * somebody else made meanwhile is said and not overwritten, and a row typed
 * into in a list keeps its way back there.
 */
async function refusedForm(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
  gateways: SurfaceRuntimeGateways,
  intent: SurfaceOperationIntent,
  submission: SurfaceRuntimeSubmission,
  validation: FormFieldRefusal,
  selection: SelectedSurface,
): Promise<SurfaceRuntimeResponse> {
  const { recordId, expectedRevision } = submission;
  const edited = intent === 'update' && recordId && expectedRevision;
  // A form with lines is the line editor, which keeps a draft of its own and
  // cannot show a row that was typed in a list: the page says it instead.
  if (edited && selection.selected.documentEditor) {
    const label = formFieldLabels(
      view,
      selection.selected,
      selection.surfaces,
      'edit',
    );
    const blank = validation.fieldIds.filter((fieldId) => {
      const value = validation.proposedValues[fieldId];
      return typeof value === 'string' && value.trim() === '';
    });
    return {
      statusCode: 422,
      html: plainRefusalPage(
        'Not saved',
        blank.length
          ? blank
              .map((fieldId) => `Enter a value for ${label(fieldId)}.`)
              .join(' ')
          : validation.message,
        backFromEdit(requestUrl, intent, submission, selection.surfaces),
        undefined,
        typedWords(view, selection, submission),
      ),
    };
  }
  const page = await renderSurfaceRuntimeWithData(
    view,
    editedHere(requestUrl, intent, submission),
    gateways,
    {
      validation: {
        ...validation,
        ...(edited && {
          posted: {
            revision: expectedRevision,
            ...(submission[ROW_LIST] && { list: submission[ROW_LIST] }),
          },
        }),
      },
    },
  );
  return { ...page, statusCode: 422 };
}

/** The required fields a save states as blank, refused by name. */
function blankRequiredTextRefusal(
  operation: CompiledSurfaceDataBinding['operations'][number],
  input: SurfaceOperationInput,
): FormFieldRefusal | null {
  const values = (input.values ?? input.patch) as
    Readonly<Record<string, unknown>> | undefined;
  const blank = (operation.inputFields ?? [])
    .filter(
      (field) =>
        field.required &&
        typeof values?.[field.fieldId] === 'string' &&
        (values[field.fieldId] as string).trim() === '',
    )
    .map((field) => field.fieldId);
  if (blank.length) return formFieldRefusal(blank, input);
  const unread = (operation.inputFields ?? [])
    .filter((field) => isAddressTyped(values?.[field.fieldId]))
    .map((field) => field.fieldId);
  return unread.length
    ? {
        ...formFieldRefusal(unread, input),
        message:
          'This is no address yet. Write it on its line, check its details, or empty all of it.',
      }
    : null;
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
    // BILL-CONTROL-1: money paid to a supplier before the bill reads so.
    const ahead = route.holds && route.item.target.direction === 'payable';
    const title = ahead
      ? 'Paid in advance'
      : route.holds
        ? 'Held amounts'
        : 'Applied amounts';
    if (!rows.length)
      return `<section aria-label="${title}"><h2>${title}</h2><p>None now.</p></section>`;
    return (
      `<section aria-label="${title}"><h2>${title}</h2>` +
      (ahead
        ? '<p>This money was paid before the bill and stands on its own account. Use it on a bill below. Released by hand, its paper must be voided too before the payment can be used.</p>'
        : route.holds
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
        ? (ahead
            ? '<h3>Use it on a bill in one step</h3><p>This takes the amount off its account, voids its paper and, if you choose a bill, applies it there, in part or whole. Whatever is left is an unused payment to this supplier: use it on another bill, say again that it is paid in advance, or let the supplier pay it back.</p>'
            : '<h3>Use held money in one step</h3><p>This releases the amount, voids its hold and, if you choose a document, applies it there. Whatever is left stays the customer’s credit: refund it, apply it or hold it again.</p>') +
          rows
            .map(
              (row) =>
                `<form method="post" action="${release}"><input type="hidden" name="operationId" value="${escapeHtml(route.operationId)}"><input type="hidden" name="paymentAction" value="heldUseReview"><input type="hidden" name="expectedRevision" value="${String(record.revision)}"><input type="hidden" name="heldApplicationId" value="${escapeHtml(row.recordId)}"><p>${escapeHtml(row.number)} · ${escapeHtml(currency + ' ' + row.amount)}</p>` +
                (targets.length
                  ? `<label>Apply it to<select name="balanceTarget"><option value="">${ahead ? 'Nothing now, keep it as an unused payment' : 'Nothing now, keep it as credit'}</option>` +
                    targets
                      .map(
                        (target) =>
                          `<option value="${escapeHtml(target.recordId)}">${escapeHtml(`${target.label} · ${currency} ${target.balance}`)}</option>`,
                      )
                      .join('') +
                    `</select></label><label>Amount to apply (${escapeHtml(currency)})<input name="balanceAmount" inputmode="decimal"></label>`
                  : `<p>No open document of this ${ahead ? 'supplier' : 'customer'} can be paid from it now.</p>`) +
                `<button type="submit" class="primary-action">${ahead ? 'Review its use' : 'Review held money'}</button></form>`,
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

/** What a draft bills that is not in a stage its bills are for, on its own page
 * before the Issue and beside a yes to one that a program prepared. */
async function stoppedDraftWords(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  {
    operationId,
    recordId,
    company,
  }: {
    readonly operationId: string;
    readonly recordId: string | undefined;
    readonly company: string | undefined;
  },
  refused = false,
  told = false,
) {
  const issued = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((o) => o.operationId === operationId);
  const item = issued && 'openItem' in issued ? issued.openItem : undefined;
  if (!isOpenItemIssue(item) || !company || !recordId) return undefined;
  const invoice = {
    entityId: item.item.entityId,
    recordId: recordId,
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
            surfaces,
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
}

/** STANDING-YES-1: what the own page of an act says before its press, for the page
 * where a person says yes to it: the same words from the same place. */
export async function ordinaryWords(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  { operationId, entityId, recordId, company }: StepOrdinary,
): Promise<readonly string[]> {
  const lots = gateways.dailyStock
    ? await gateways.dailyStock.arriving(view as never, company, {
        operationIds: [operationId],
        recordId,
        typed: [],
      })
    : [];
  const stopped = await stoppedDraftWords(view, gateways, surfaces, {
    operationId,
    recordId,
    company,
  });
  return [
    ...(await wordsBeforeMove(view, gateways, surfaces, {
      operationId,
      pressed: operationId,
      entityId,
      recordId,
      revision: Number.NaN,
      company,
      heldMoney: undefined,
    })),
    ...(stopped ? [stopped] : []),
    ...lots.map(({ item, lot, expires }) =>
      expires === null
        ? `${item}, lot ${lot}, comes in without a last day. It can be entered on the page of the item.`
        : `${item}, lot ${lot}, is good to ${expires}.`,
    ),
  ];
}

/** What a person has to read before one move of one record, whichever page asks
 * for the yes: the record's own, the board, or a list with ticked rows
 * (TICK-ACT-1). Under this person's own access. */
async function wordsBeforeMove(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  move: {
    readonly operationId: string;
    /** The press it belongs to, where that is another operation. */
    readonly pressed: string | undefined;
    readonly entityId: string;
    readonly recordId: string | undefined;
    readonly revision: number;
    readonly company: string | undefined;
    readonly heldMoney: CompiledSurfaceDataBinding['heldMoney'];
    /** COMPANY-RULES-1: the steps this press does not do. */
    readonly without?: readonly string[];
  },
): Promise<readonly string[]> {
  const { operationId, entityId, recordId, company } = move;
  const looked = recordId
    ? await gateways.operationGateway.previewMoveWarnings(
        view,
        operationId,
        recordId,
        company ?? null,
        move.without ?? [],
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
    recordId && company
      ? await gateways.operationGateway.previewMoveStop(
          view,
          operationId,
          recordId,
          company,
        )
      : null;
  // Nothing else is worth saying before a press that will be refused.
  if (stop) return [stop.replace(/ Nothing was changed\.$/u, '')];
  const [held, unbilled, lines] = await Promise.all([
    moveHeldMoneyWarning(view, gateways, move, surfaces, recordId, company),
    moveUnbilledWarning(view, gateways.chargesSoFar, {
      entityId,
      operationId: move.pressed,
      recordId,
      revision: move.revision,
      company,
    }),
    moveBillStopWarning(view, gateways.unbilledLines, {
      entityId,
      operationId: move.pressed,
      recordId,
      company,
    }),
  ]);
  // GREEN-TAG-1: and the record the move opens beside itself.
  const opens = opensSentence(view, [operationId], (one) =>
    resourceLabel(view, one),
  );
  // SEVERAL-UNITS-1: what a removed line takes with it.
  const removed =
    recordId &&
    company &&
    parsePinnedOperationCatalog(view.projections.operation.payload).some(
      (o) =>
        o.operationId === operationId &&
        o.effect.kind === 'archiveRecordEffect',
    )
      ? await gateways.chargesSoFar?.removalWords?.(view, {
          entityId,
          recordId,
          company,
        })
      : null;
  return [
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
}

/** The warning for one move, read under this person's own access. The page a
 * move starts from may carry no holds (a board); the record page does. */
async function moveHeldMoneyWarning(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: PaymentGateways,
  move: {
    readonly entityId: string;
    readonly heldMoney: CompiledSurfaceDataBinding['heldMoney'];
  },
  surfaces: readonly CompiledSurfaceDefinition[],
  recordId: string | undefined,
  company: string | undefined,
): Promise<string | undefined> {
  const entity = move.entityId;
  const heldMoney =
    move.heldMoney ??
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
      (holds.length
        ? linkTo(
            'held',
            source.direction === 'payable'
              ? 'Show what is paid in advance'
              : 'Show held amounts',
          )
        : '')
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
export function heldUseRefusal(error: unknown, ahead = false): string | null {
  if (ahead)
    return (
      heldUseRefusal(error)
        ?.replaceAll('held money', 'money paid in advance')
        .replace('what is held now', 'what stands now') ?? null
    );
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
    const ahead = source.direction === 'payable';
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
      {
        label: ahead ? 'use of money paid in advance' : 'use of held money',
        capabilityId: null,
      },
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
        summary: `Release ${currency} ${line.amount} ${ahead ? 'paid in advance' : 'held'} on ${line.number}, void ${line.number}${
          selected
            ? ` and apply ${currency} ${words(used)} from ${number} to ${selected.label}`
            : ''
        }? ${currency} ${words(free - used)} of ${number} is then ${ahead ? 'an unused payment' : 'the customer’s credit'}. All of it happens, or none of it.`,
        columns: ['Step', 'Document', 'Amount'],
        rows: [
          [
            ahead ? 'Release and void its paper' : 'Release and void the hold',
            line.number,
            `${currency} ${line.amount}`,
          ],
          ...(selected
            ? [['Apply', selected.label, `${currency} ${words(used)}`]]
            : []),
          [
            ahead ? 'Left unused' : 'Left as credit',
            number,
            `${currency} ${words(free - used)}`,
          ],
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
    const because =
      plainRefusalSentence(error) ??
      heldUseRefusal(error, route.item.source.direction === 'payable');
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
  return renderReadFirst(label, submission, requestUrl, {
    step: 'follows',
    asks: FOLLOWS_READ,
    again: asked.changed ? FOLLOWS_AGAIN : null,
    body: asked.sentences.length
      ? followsFields(asked.sentences, asked.digest)
      : '<p>It changes no other record now.</p>',
  });
}

/** GOING-OUT-1: the same for a date that is far away. */
const renderFarDatesQuestion = (
  label: string,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  said: readonly string[],
): SurfaceRuntimeResponse =>
  renderReadFirst(label, submission, requestUrl, {
    step: 'farDates',
    asks: FAR_DATES_READ,
    again: null,
    body: `${said.map((one) => `<p role="alert" data-far-date>${escapeHtml(one)}</p>`).join('')}<input type="hidden" name="${FAR_DATES_READ}" value="${escapeHtml(farDatesRead(said))}">`,
  });

/** The dates a form or an action asked for that are far away, in words. An
 * edit says it of a date that is changed, not of one that stood there. */
async function farDatesTyped(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  binding: CompiledSurfaceDataBinding,
  operation: CompiledSurfaceDataBinding['operations'][number],
  input: SurfaceOperationInput,
  requestUrl: string,
): Promise<readonly string[]> {
  const values = (input.values ??
    input.patch ??
    input.arguments ??
    {}) as Record<string, unknown>;
  const labels = recordApprovalFieldLabels(view);
  const typed = datesAmong(operation.inputFields, values, (id) =>
    labels.get(id),
  );
  if (!typed.length) return [];
  const written = operation.systemInputArgumentKey
    ? input[operation.systemInputArgumentKey]
    : undefined;
  const company =
    typeof written === 'string'
      ? written
      : legalEntitySelectionForSurface(
          binding,
          new URL(requestUrl, 'http://surface-runtime.local'),
        )[0];
  const entityId = binding.query.sourceEntityId;
  const zone =
    (await gateways.pressTold?.zoneOf(view, company ?? null)) ?? null;
  const said = farDatesSaid(view, entityId, typed, zone);
  if (!said.length || !input.patch) return said;
  const read = pinnedRecordReadQuery(view, entityId);
  const stood = read
    ? await gateways.queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: read.queryId,
          arguments: {
            recordId: String(input.recordId),
            ...(read.legalEntityScope &&
              company && {
                [read.legalEntityScope.operand.parameterId]:
                  read.legalEntityScope.cardinality === 'exactlyOne'
                    ? company
                    : [company],
              }),
          },
        })
        .then(({ records }) => records[0]?.values)
        .catch(() => undefined)
    : undefined;
  const before = new Set(
    farDatesSaid(
      view,
      entityId,
      datesAmong(operation.inputFields, stood ?? {}, (id) => labels.get(id)),
      zone,
    ),
  );
  return said.filter((sentence) => !before.has(sentence));
}

/** What a save says before it is done, with everything typed kept. */
/** NEW-BESIDE-1: Cancel on a question a small form asks before it saves is its
 * own Cancel; on every other page it is what stands there. */
const cancelHere = (
  requestUrl: string,
  submission: SurfaceRuntimeSubmission,
  other: string,
): string =>
  isBeside(new URL(requestUrl, 'http://surface-runtime.local'))
    ? besideCancel(
        { kept: submission[BESIDE_KEPT] ?? null },
        sentFrom(requestUrl, submission),
        '',
      )
    : other;

function renderReadFirst(
  label: string,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  asked: {
    readonly step: string;
    /** The field its yes is sent in; an earlier one is left out. */
    readonly asks: string;
    readonly again: string | null;
    readonly body: string;
  },
): SurfaceRuntimeResponse {
  const { pathname, search } = new URL(
    requestUrl,
    'http://surface-runtime.local',
  );
  const action = escapeHtml(pathname + search);
  const cancel = cancelHere(
    requestUrl,
    submission,
    `<a class="secondary-action" href="${escapeHtml(sentFrom(requestUrl, submission))}">Cancel</a>`,
  );
  const kept = Object.entries(submission)
    .filter(([key]) => key !== asked.asks)
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return {
    statusCode: 200,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Confirm ${escapeHtml(label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="${asked.step}"><h1>Confirm ${escapeHtml(label)}</h1>${asked.again ? `<p role="alert">${escapeHtml(asked.again)}</p>` : ''}<p>Nothing is saved yet.</p><form method="post" action="${action}">${kept}${asked.body}<button class="primary-action" type="submit">Confirm ${escapeHtml(label)}</button>${cancel}</form></main></body></html>`,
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
  /** SMALL-CURES-1: the record's own lines, already rendered. */
  lines = '',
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
        ].includes(key) &&
        !key.startsWith(ARRIVAL_DAY) &&
        !isReadyField(key),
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
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>Confirm ${escapeHtml(operation.label)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" data-confirmation-step="preview"><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>Confirm ${escapeHtml(operation.label)}</h1><p>Check the details, then confirm.</p>${warning ? `<p role="alert" data-held-money>${escapeHtml(warning)}</p>` : ''}${reviewHtml}${!review && operation.capabilityId ? `<section data-predicted-effects="registered-capability">${lines ? `<p>This is what you confirm:</p>${lines}` : ''}<p>The record is checked once more, then “${escapeHtml(operation.label)}” is done. Nothing has been done yet.</p></section>` : ''}<form method="post" action="${escapeHtml(action)}">${preserved}<input type="hidden" name="confirmationGrant" value="${escapeHtml(grant)}">${fields}
${gonePastHtml(pressUnderWay())}<button class="primary-action" type="submit">Confirm ${escapeHtml(operation.label)}</button>${cancelHere(requestUrl, submission, `<a class="secondary-action" href="${escapeHtml(action)}">${review || warning ? 'Back to record' : 'Cancel'}</a>`)}</form></main></body></html>`,
    statusCode: 200,
  });
}

/** What a step asks before its yes: the question itself, and a way on where there
 * is one. Nothing is confirmed by it. */
function renderStepQuestion(
  surface: CompiledSurfaceDefinition,
  operation: Pick<CompiledSurfaceDataBinding['operations'][number], 'label'>,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  {
    question,
    nothing,
    answers,
    mark = '',
    goesOn = true,
  }: {
    readonly question: string;
    readonly nothing: string;
    /** The fields this question fills itself, so they are not carried along. */
    readonly answers: (name: string) => boolean;
    readonly mark?: string;
    readonly goesOn?: boolean;
  },
): SurfaceRuntimeResponse {
  const at = new URL(requestUrl, 'http://surface-runtime.local');
  const action = escapeHtml(`${at.pathname}${at.search}`);
  const preserved = Object.entries(submission)
    .filter(
      ([key]) =>
        !['confirmationGrant', 'confirmed'].includes(key) && !answers(key),
    )
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const label = escapeHtml(operation.label);
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${label} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card"${mark}><p class="eyebrow">${escapeHtml(entityLabel(surface))}</p><h1>${label}</h1><p>${nothing}</p><form method="post" action="${action}">${preserved}${question}${goesOn ? '<button class="primary-action" type="submit">Continue</button>' : ''}<a class="secondary-action" href="${action}">Back to record</a></form></main></body></html>`,
    statusCode: goesOn ? 200 : 422,
  });
}

/** CLOSE-LIST-1: what the step waits for; no way on where nobody goes past it. */
const renderReadyBefore = (
  surface: CompiledSurfaceDefinition,
  operation: Pick<CompiledSurfaceDataBinding['operations'][number], 'label'>,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  question: string,
  goesOn: boolean,
): SurfaceRuntimeResponse =>
  renderStepQuestion(surface, operation, submission, requestUrl, {
    question,
    nothing: 'Nothing has been done yet.',
    answers: isReadyField,
    goesOn,
  });

/** MONEY-ASKS-1: the question a void asks first. Nothing is confirmed by it. */
const renderVoidQuestion = (
  surface: CompiledSurfaceDefinition,
  operation: Pick<CompiledSurfaceDataBinding['operations'][number], 'label'>,
  submission: SurfaceRuntimeSubmission,
  requestUrl: string,
  question: string,
  nothing = 'Nothing is voided yet.',
): SurfaceRuntimeResponse =>
  renderStepQuestion(surface, operation, submission, requestUrl, {
    question,
    nothing,
    answers: (name) => [VOID_REASON_FIELD, VOID_AGAIN_FIELD].includes(name),
    mark: ' data-void-question',
  });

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
  const move = approvedMoveOf(
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (candidate) =>
        candidate.operationId === operationId &&
        candidate.lifecycle === 'active',
    ),
  );
  return (
    move && {
      entityId: move.entityId,
      byAmount: move.approval.steps !== undefined,
    }
  );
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

/** SMALL-CURES-1: what stopped a press, read as this person: the record, or
 * the one it belongs to where the engine says it was that one. */
async function stageStop(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: SurfaceRuntimeGateways,
  surfaces: readonly CompiledSurfaceDefinition[],
  operation: CompiledSurfaceDataBinding['operations'][number],
  entityId: string,
  recordId: string,
  company: string | null,
  refused: unknown,
): Promise<string> {
  const fields = new Map(
    surfaces.flatMap((page) =>
      (page.fields ?? []).map(
        (field) =>
          [
            field.fieldId,
            { options: 'options' in field ? field.options : undefined },
          ] as const,
      ),
    ),
  );
  const { subjectId, details } = refused as {
    readonly subjectId?: unknown;
    readonly details?: Readonly<Record<string, string>>;
  };
  const link = details?.headerEntityId && String(subjectId);
  const read = [view, surfaces, gateways] as const;
  const at = company ?? '';
  const record = await readShownRecord(
    ...read,
    entityId,
    recordId,
    at,
    link ? [link] : [],
  );
  if (!details?.headerEntityId)
    return stageStopWords(
      operation.label,
      { values: record?.values, precondition: operation.precondition },
      fields,
    );
  const headerId = record?.relationLabels?.[link!]?.recordId;
  const [header, name] = headerId
    ? await Promise.all([
        readShownRecord(...read, details.headerEntityId, headerId, at),
        recordDisplayName(...read, details.headerEntityId, headerId, at),
      ])
    : [null, null];
  return stageStopWords(
    operation.label,
    {
      values: header?.values,
      stageFieldId: details.headerStateFieldId,
      precondition: parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find(({ operationId }) => operationId === details.headerOperationId)
        ?.precondition,
    },
    fields,
    { name, archived: details.headerArchived === 'yes' },
  );
}

/** A refusal said in words, as a page of its own like every other refusal, with a way back when it has one. */
/** A page that says one thing, with no menu around it. */
const standalonePage = (title: string, main: string): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(title)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone">${main}</body></html>`;

function plainRefusalPage(
  title: string,
  sentence: string,
  back?: string,
  /** LOST-UNIT-2: the refusal's own code, for whoever looks into it. */
  reference?: string,
  /** What a person typed, by its fields' names, so that nothing is lost. */
  typed: readonly (readonly [string, string])[] = [],
): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(title)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><div class="standalone__card"><main role="alert" data-plain-refusal><h1>${escapeHtml(title)}</h1><p>${escapeHtml(sentence)}</p>${typed.length ? `<h2>What you typed</h2><dl class="record-fields" data-typed>${typed.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>` : ''}${reference ? `<p class="reference">Reference: <code>${escapeHtml(reference)}</code></p>` : ''}${back === undefined ? '' : `<a class="secondary-action" href="${escapeHtml(back)}">Back</a>`}</main></div></body></html>`;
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
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>${escapeHtml(said ? saidHeading(ref) : surfaceMessage(ref.code).sentence)} · 2rain</title><link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}"></head><body class="standalone"><main class="standalone__card" role="alert" ${messageAttributes(ref)}>${messageBody(ref, diagnosticEyebrow(), 'h1', true, said)}</main></body></html>`,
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
  let days: MyResultDays = {};
  const summary = async (at: NonNullable<typeof chosen>) => {
    const answer = await myResultFor(ask, (period) =>
      gateways.ownResult!.read(view as never, at.company, at.kind.id, period),
    );
    days = answer.days;
    return answer.found;
  };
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
      : await summary(chosen);
  if (chosen && !found)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const companies = new Map(
    offers.length > 1
      ? (await openAccountsCompanies(view, gateways.queryGateway)).map(
          ({ recordId, label }) => [recordId, label] as const,
        )
      : [],
  );
  const { title, html } = myResultBody(ask, offers, companies, found, days);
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
  if (
    (ask.output === 'csv' || ask.output === 'xlsx') &&
    answer?.kind === 'report'
  ) {
    const named = companies.find((c) => c.recordId === company)?.label ?? '';
    const written = [answer, named, typeName, ask.behind] as const;
    const { from, through, readInstant, zone } = answer.meta;
    return Object.freeze({
      download: Object.freeze({
        ...(ask.output === 'csv'
          ? {
              body: taxReportCsv(...written),
              contentType: 'text/csv; charset=utf-8' as const,
            }
          : {
              body: excelFile({
                title: TAX_REPORT_TITLE,
                rows: taxReportRows(...written),
                about: [
                  ['Company', named],
                  ['From', dayCell(from)],
                  ['Through', dayCell(through)],
                  ['Made', momentCell(readInstant, zone)],
                  ['Times', zone],
                ],
              }),
              contentType: EXCEL_CONTENT_TYPE,
            }),
        fileName: exportFileName(
          `${TAX_REPORT_TITLE} ${from} ${through}`,
          new Date(readInstant),
          ask.output,
        ),
      }),
      html: '',
      statusCode: 200,
    });
  }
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

/**
 * SERVICE-DUE-1: what falls due on a booked unit before its booking ends, by
 * unit. A note on the page of the record that books it; nothing is refused.
 */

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

/** OUTSIDE-1: a record in the address of the preview. */
const PREVIEW_RECORD =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/** OUTSIDE-1: why the preview leaves out what people outside may well read. */
const NOT_YOURS = 'Not shown to you';
const NO_CURRENCY =
  'Not shown here, for this page cannot tell the currency; people outside may read it';
/** Why a picture has no small copy, for staff. */
const NO_SMALL_PICTURE = {
  waits: 'Not made yet',
  kind: 'This kind of picture cannot be made small. Use a JPEG or an ordinary PNG',
  broken: 'This file is broken, or is no picture',
  large: 'This picture is too large to be made small',
} as const;

/** What people outside get of the picture a files field keeps: the address with
 * us of its small copy, or why there is none; null when no picture is there,
 * `kept` when its files are not this person's to open. Two are there only when
 * the field kept several before; none is chosen for them. */
async function outsidePicture(
  view: RuntimeViewContract.RequestRuntimeView,
  { queryId }: BoundOutsideView,
  recordId: string,
  company: string,
  fieldId: string,
  documents: DocumentGateway | undefined,
): Promise<
  | { readonly address: string }
  | { readonly why: keyof typeof NO_SMALL_PICTURE }
  | 'kept'
  | 'several'
  | null
> {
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
  let found: { readonly linkId: string; readonly versionId: string } | null =
    null;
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
        if (found) return 'several';
        found = one;
      }
      if (files.length < DOCUMENT_PAGE_SIZE) break;
      after = files.at(-1)!.linkId;
    }
    if (!found) return null;
    const { linkId, versionId } = found;
    const small = await documents.smallPicture?.(
      view,
      target,
      company,
      linkId,
      versionId,
      true,
    );
    if (!small) return 'kept';
    return 'why' in small
      ? small
      : {
          address: `/documents?${new URLSearchParams({
            mode: 'picture',
            surface: surfaceId,
            record: recordId,
            ...(scoped && { company }),
            outside: company,
            link: linkId,
            version: versionId,
          }).toString()}`,
        };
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
  /** Where a page of a hundred ended, for the next. */
  cursor: string | null = null,
): Promise<{
  readonly records: readonly SemanticRecordDto[];
  readonly more: boolean;
  readonly next: string | null;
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
            cursor,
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
    return {
      records,
      more: listCoverage.hasMore,
      next: listCoverage.nextCursor,
      unordered,
    };
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}

/**
 * OUTSIDE-1: a page for people outside, one view alone, or one record of a
 * view, as staff see it before anybody does. Each part is asked with this
 * person's own rights, so it never shows them more than the application does;
 * the note says so. Nothing is opened, stored or sent by looking. `press`: an
 * owner closes these pages, or writes down what they are about to sign.
 */
export async function renderOutsidePreview(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: Pick<
    SurfaceRuntimeGateways,
    'documents' | 'outsideDoors' | 'outsideRecords' | 'queryGateway'
  >,
  press?: OutsideDoorPress,
): Promise<SurfaceRuntimeResponse> {
  const { payload } = view.projections.surface;
  const asked = url.searchParams.get(OUTSIDE_PARAMETER);
  const views = boundOutsideViews(payload);
  const pages = outsidePagesOf(payload);
  const alone = views.find(({ viewId }) => viewId === asked);
  // OUTSIDE-1-C6: a form stands alone too, before a page shows it.
  const forms = boundOutsideForms(payload);
  const form = forms.find(({ formId }) => formId === asked);
  const page =
    pages.find(({ pageId }) => pageId === asked) ??
    (alone && {
      title: alone.title,
      audience: alone.audience.kind,
      parts: [{ kind: 'records', viewId: alone.viewId, as: 'cards' } as const],
    }) ??
    (form && {
      title: form.title,
      audience: 'everyone' as const,
      parts: [{ kind: 'form', formId: form.formId } as const],
    });
  const { outsideRecords, queryGateway } = gateways;
  const companies = await openAccountsCompanies(view, queryGateway);
  const wanted = url.searchParams.get('company');
  const company = wanted
    ? companies.find(({ recordId }) => recordId === wanted)
    : (companies.find(({ main }) => main) ?? companies[0]);
  if (!page || !outsideRecords || !company)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const { outsideDoors } = gateways;
  const at = [view as never, company.recordId, page.audience] as const;
  if (press && !outsideDoors)
    return renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' });
  const refusal = press
    ? await outsideDoors![press === 'open' ? 'prepare' : 'close'](...at)
    : null;
  const doorShown = await outsideDoors?.shown(...at);
  const doorCounts = doorShown?.mayOpen
    ? await outsideDoors?.counts(...at)
    : null;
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
  /** Of these lines those that go out to this customer: each link by which one
   * names a customer is empty or names them. Null when this person may not see
   * whom one names. */
  const theirLines = async (
    { queryId, whose }: NonNullable<BoundOutsideView['lines']>,
    records: readonly SemanticRecordDto[],
  ): Promise<readonly SemanticRecordDto[] | null> => {
    if (!whose || records.length === 0) return records;
    const lists: Record<string, string> = {};
    for (const [by, list] of Object.entries(whose)) {
      // Where no list of the design can say it, it is nobody's.
      if (list === null) return [];
      if (by !== ITSELF) lists[by] = list;
    }
    const links = Object.keys(lists);
    const named = links.length
      ? await linkedOf(
          {
            queryId,
            lists,
            whose: Object.fromEntries(links.map((by) => [by, ITSELF])),
          },
          records,
        )
      : new Map<string, never>();
    const says = (id: string) => links.map((by) => named.get(by)?.get(id));
    if (
      records.some(({ recordId }) =>
        says(recordId).some((one) => one === undefined || one === 'kept'),
      )
    )
      return null;
    return records.filter(
      ({ recordId }) =>
        (!(ITSELF in whose) || recordId === customer) &&
        !says(recordId).includes('gone'),
    );
  };
  /** What the page does not show, by the reason: the band says it, for people
   * outside read nothing of it. */
  const leftOut = new Map<string, Set<string>>();
  const leave = (why: string, label: string, where: string) =>
    leftOut.set(
      why,
      (leftOut.get(why) ?? new Set()).add(`“${label}” in “${where}”`),
    );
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
    const label = one.labels[outsidePlaceOf(part)] ?? fieldId;
    const without = (why: string): OutsideValue => {
      leave(why, label, (header && one.lines?.label) ?? one.title);
      return { label, text: null, leftOut: true };
    };
    const said = (answer: OutsideAnswer): OutsideValue => {
      const text = outsideText(answer);
      return text === undefined
        ? without('Not shown outside: this choice is not known')
        : { label, text };
    };
    const keptBack = () => {
      kept = true;
      return without(NOT_YOURS);
    };
    const from =
      part.kind === 'linked'
        ? linked.get(part.relationId)?.get(record.recordId)
        : record;
    // People outside read the same words whether a link names nothing or
    // something that may not be shown (outside_lines): the words tell neither.
    if (from === 'gone' || from === null) return said({ notAvailable: true });
    // Absent is not empty: it is kept from this person.
    if (from === undefined || from === 'kept') return keptBack();
    const value = from.values[fieldId];
    if (value === undefined) return keptBack();
    const answer = outsideAnswerOf(view, from, fieldId, value, header);
    if (answer === 'kept') return keptBack();
    if (answer === 'uncounted') return without(NO_CURRENCY);
    // An address goes out as its one line of text, by the same rule.
    if (
      LOOKS_LIKE_ID.test(
        String(typeof value === 'string' ? value : answer.value),
      ) &&
      ['addressFieldType', 'textFieldType'].includes(
        String(presentedField(view, fieldId)?.kind),
      )
    )
      return without(ID_TEXT_LEFT_OUT);
    return said(answer);
  };
  /** What a view shows; `unread` when it failed or took too long. Of `only`
   * one record that one, and none when the view does not show it. */
  const recordsOf = async (
    one: BoundOutsideView,
    only: string | null = null,
    asked: OutsideAsked & { readonly after?: string | null } = {},
  ): Promise<{
    rows: OutsideValue[][] | 'unread' | 'whose';
    more: boolean;
    first?: SemanticRecordDto;
    linesKept?: true;
    /** Of its records: the last, whether it began again, and by which fields
     * this person may look further. */
    last?: string | undefined;
    changed?: boolean;
    looking?: ReturnType<typeof lookingOf>;
  }> => {
    const unread = { rows: 'unread' as const, more: false };
    if (late()) return unread;
    const answer = await outsideRecords.read(view as never, {
      company: company.recordId,
      viewId: one.viewId,
      customer,
      record: only,
      asked,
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
    // Not ordered, or not to be asked, by a field this person does not see.
    kept ||= answer.hidden.size > 0;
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
    const rows = read.map(({ record, pictures }) => {
      const values = fields.map((part): OutsideValue => {
        const { kind, fieldId } = part;
        if (kind === 'picture') {
          const label = one.labels[fieldId] ?? fieldId;
          const picture = pictures.get(fieldId)!;
          kept ||= picture === 'kept';
          const none = (why: string) => {
            leave(why, label, one.title);
            return { label, text: null, picture: null };
          };
          if (picture === 'kept') return none(NOT_YOURS);
          if (picture === 'several')
            return none(
              'More than one is kept, so none is shown. Take one off',
            );
          if (picture && 'why' in picture)
            return none(NO_SMALL_PICTURE[picture.why]);
          return { label, text: null, picture: picture?.address ?? null };
        }
        return valueOf(one, record, part, linked);
      });
      // What it is called leads to its lines: they are read there, and never
      // for a list.
      const name = outsideName(values);
      return one.lines && only === null && name
        ? values.map((value) =>
            value === name
              ? {
                  ...value,
                  href: href(one.viewId, { record: record.recordId }),
                }
              : value,
          )
        : values;
    });
    return {
      rows,
      more: answer.more,
      last: answer.recordIds.at(-1),
      changed: answer.changed ?? false,
      looking: lookingOf(one.seek, answer.hidden),
      ...(read[0] && { first: read[0].record }),
      ...(answer.linesKept && { linesKept: true }),
    };
  };
  const read = new Map<string, Awaited<ReturnType<typeof recordsOf>>>();
  const shown: OutsidePreviewed[] = [];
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
      title = outsideName(values)?.text ?? OUTSIDE_WORDS.en.nameless;
      shown.push({
        kind: 'record',
        values,
        ...(alone.basket && { keep: null }),
      });
      const { lines } = alone;
      if (lines) {
        const linesOf = async () => {
          if (linesKept) return null;
          const records: SemanticRecordDto[] = [];
          let more = false;
          let unordered = false;
          // As the reader for people outside: a hundred that go out, and that
          // there are more, also where one of them all was left out.
          for (let cursor: string | null = null; ;) {
            const read = await outsideLines(
              view,
              lines,
              only,
              company.recordId,
              queryGateway,
              cursor,
            );
            if (read && late()) return undefined;
            const theirs = read && (await theirLines(lines, read.records));
            if (!read || !theirs) return null;
            records.push(...theirs);
            unordered = read.unordered;
            more ||= theirs.length < read.records.length;
            cursor = read.next;
            if (records.length >= OUTSIDE_LINES || !read.more) {
              more ||= read.more || records.length > OUTSIDE_LINES;
              break;
            }
          }
          records.splice(OUTSIDE_LINES);
          const linked = await linkedOf(lines.links, records);
          return late() ? undefined : { records, more, unordered, linked };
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
          ...(lines.whose && {
            note: leftOutNote(lines.whose, lines.totals),
          }),
        });
      }
    }
  }
  // One at a time: each read takes a connection.
  const listed = [
    ...new Set(
      page.parts.flatMap((part) =>
        part.kind === 'records' ? [part.viewId] : [],
      ),
    ),
  ];
  const shownOnce = new Set<string>();
  const asksOf = listed[(askedList(url.searchParams) ?? 0) - 1];
  const after = url.searchParams.get('after');
  /** The address of this page, which a form without script writes anew. */
  const itself = [...new URL(href(asked!), url).searchParams];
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
    if ('formId' in part) {
      const one = forms.find(({ formId }) => formId === part.formId);
      if (one) shown.push(outsideFormPreview(one, part.kind));
      continue;
    }
    const one = views.find(({ viewId }) => viewId === part.viewId);
    if (!one) continue;
    let answer = read.get(one.viewId);
    if (!answer) {
      const mine = asksOf === one.viewId;
      answer = await recordsOf(one, null, {
        ...(mine && askedOf(url.searchParams, lookingOf(one.seek))),
        ...(mine && after && PREVIEW_RECORD.test(after) && { after }),
      }).catch(() => ({
        rows: 'unread' as const,
        more: false,
      }));
      read.set(one.viewId, answer);
    }
    const mine = asksOf === one.viewId;
    const looking = answer.looking ?? lookingOf(one.seek);
    const again = shownOnce.has(one.viewId);
    shownOnce.add(one.viewId);
    shown.push({
      kind: 'records',
      as: part.as,
      title: one.title,
      records: answer.rows,
      more: answer.more,
      // Where the button stands; nobody presses it here.
      ...(one.basket &&
        typeof answer.rows !== 'string' && {
          keep: answer.rows.map(() => null),
        }),
      seek: outsideSeek(
        listed.indexOf(one.viewId) + 1,
        looking,
        mine ? askedOf(url.searchParams, looking) : {},
        { address: '/', kept: itself },
        {
          on: mine && after !== null,
          changed:
            mine &&
            after !== null &&
            (answer.changed === true || !PREVIEW_RECORD.test(after)),
          after: answer.more ? (answer.last ?? null) : null,
        },
      ),
      ...(again && { again }),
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
    html: outsideDocument(
      { title, look: companyLookOf(payload) },
      company.label,
      shown,
      {
        leftOut: [...leftOut].map(([why, names]) => ({
          why,
          names: [...names],
        })),
        note: `Preview. Nobody outside can open this page. You see it with your own rights${kept ? ', so not everything is shown' : ''}.${page.audience !== 'everyone' && !customer ? ' It is for a signed-in customer: choose whose page to look at.' : ''}${costNote}`,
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
        ...(doorShown && {
          door: outsideDoorWords(
            doorShown,
            page.audience,
            press && { press, refusal },
            doorCounts,
          ),
        }),
      },
    ),
    statusCode: 200,
  });
}
/** A program runs for each: a third says where it is. */
const MOST_DRAWINGS_ON_A_PAGE = 2;

interface FirstPageGateways extends Pick<SurfaceRuntimeGateways, 'live'> {
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewTaskEligibility'
  >;
  readonly drawings?: DrawingGateway;
}

/** The companies in which a list asks what is kept from somebody, as its own
 * page does: the open one, and none for records all companies share, which
 * asks in every company of the person. An engine's rows are of one company. */
function companiesOfList(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  company: string | null,
): readonly string[] {
  const { query } = readCompiledSurfaceDataBinding(view, surface);
  return company && (surface.list?.source || query.legalEntityScope)
    ? [company]
    : [];
}

/**
 * A list as this person may see it, as the list page does: without the fields
 * kept from them, and without a view that one of them narrows. What rests on
 * such a value would say something of it, if only that it is there.
 */
async function listAsSeen(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  surface: CompiledSurfaceDefinition,
  company: string | null,
  part: {
    readonly view?: string | undefined;
    readonly sumField?: string | undefined;
  },
) {
  if (
    surface.list?.source &&
    !(await mayOpenList(view, queryGateway, surface, company))
  )
    return null;
  const withheld = await hiddenInList(
    view,
    queryGateway,
    surface,
    readCompiledSurfaceDataBinding(view, surface).query.queryId,
    companiesOfList(view, surface, company),
  );
  const own = withheld.size
    ? shownInsteadOf(surface, surfaceWithoutFields(surface, withheld))
    : surface;
  const { list } = own;
  const shown = list?.views.find((one) => one.viewId === part.view);
  return !list ||
    (part.view !== undefined && !shown) ||
    (part.sumField !== undefined && withheld.has(part.sumField))
    ? null
    : { own, list, shown };
}

/** One part as this person meets it, null when it is not theirs to see, or
 * word that it belongs to a company and none is open to them. */
async function shownPart(
  view: RuntimeViewContract.RequestRuntimeView,
  stored: FirstPagePart,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  gateways: FirstPageGateways,
  now: Date,
  /** CODE-SCREEN-1: how many drawings stand on the page already. */
  drawingsBefore: number,
): Promise<FirstPageShown | 'noCompany' | null> {
  const key = firstPagePartKey(stored);
  if (stored.kind === 'known') {
    const declared = view.engines?.sources.find(
      ({ sourceId }) => sourceId === stored.source,
    );
    const label = declared?.label;
    const live = (await gateways.live?.())?.of(stored.source, declared);
    if (!live || live.form.kind !== stored.show) return null;
    if (!company) return 'noCompany';
    // The source is gone from the design: nothing says what this would be.
    return label === undefined
      ? null
      : { kind: 'known', key, label, source: stored.source, live, company };
  }
  const part = stored.kind === 'late' ? lateCard(surfaces) : stored;
  if (!part) return null;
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
  const seenAs = await listAsSeen(view, queryGateway, surface, company, part);
  if (!seenAs) return null;
  const { own, list, shown } = seenAs;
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
          ...(card.note && { note: card.note }),
          ...(card.partly && { partly: card.partly }),
        }
      : null;
  }
  // CODE-SCREEN-1: a drawn view is drawn wherever it stands. Its rows are not
  // read as well; who may not see what it needs reads them as before.
  const drawing = await drawingOfView(
    gateways.drawings,
    view,
    surface.surfaceId,
    part.view ?? null,
  );
  const drawn =
    drawing &&
    drawing.columns.every(
      ({ columnId, canBeHidden }) =>
        canBeHidden || list.columns.some((one) => one.columnId === columnId),
    )
      ? drawing
      : null;
  const page = drawn
    ? undefined
    : findRelatedSurface(view, surface, surfaces, 'record');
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
          // Rows an engine gives open each the page of its own record.
          ...((page ?? surface.list?.source) && {
            preview: { recordSurface: page?.surfaceId ?? '' },
          }),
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
  if ((page ?? surface.list?.source) && !tile.preview)
    throw new Error('First page list unavailable');
  if (!drawn) return { kind: 'list', key, tile };
  const addresses = drawingAddresses(
    new URL(tile.href, 'http://surface.local').searchParams,
    drawn,
  );
  return {
    kind: 'list',
    key,
    tile,
    drawing:
      drawingsBefore < MOST_DRAWINGS_ON_A_PAGE
        ? drawingStand(
            drawn,
            addresses,
            await drawnFromOwnAlone(
              view,
              queryGateway,
              list,
              binding.query.queryId,
              companiesOfList(view, surface, company),
            ),
          )
        : `<p><a class="secondary-action" href="${escapeHtml(addresses.page)}">Open the drawing</a></p>`,
  };
}

/** MENU-COUNT-1: the address the numbers of a menu are asked at. */
export const MENU_COUNTS_PARAMETER = 'menuCounts';

/**
 * MENU-COUNT-1: every number of this person's menu, in one answer, each asked
 * as a first page asks it. One that is not theirs to see, that failed or that
 * took too long is left out, and nothing says which of these it was.
 */
export async function readMenuCounts(
  view: RuntimeViewContract.RequestRuntimeView,
  company: string | null,
  gateways: SurfaceRuntimeGateways,
  one: CountOne,
): Promise<MenuCountsShown> {
  const { surfaces, navigation } = readCompiledSurfaceManifest(view);
  const active = surfaces.filter(({ lifecycle }) => lifecycle === 'active');
  const inMenu = menuSurfaces(navigationEntries(active, navigation));
  const all = menuCountsOf(view.projections.surface.payload);
  // PAGES-1: a page of the company's own stands in the menu of its roles.
  const ownPages = all.some(({ entry }) => !inMenu.has(entry))
    ? new Set(
        (await one(() => ownPagesInMenu(view, gateways)))?.map(
          ({ pageId }) => pageId,
        ),
      )
    : new Set<string>();
  const declared = all.filter(
    ({ entry }) => inMenu.has(entry) || ownPages.has(entry),
  );
  if (declared.length === 0) return {};
  const closed = await one(() =>
    closedLists(
      view,
      gateways.queryGateway,
      surfaces,
      new Set(declared.map(({ entry }) => entry)),
    ),
  );
  // Whose menu it is could not be worked out: no number.
  if (!closed) return {};
  // Two entries can say the same number: it is asked once.
  const wanted = Map.groupBy(
    declared.filter(({ entry }) => !closed.has(entry)),
    menuCountKey,
  );
  const shown: Record<string, MenuCountShown> = {};
  for (const entries of wanted.values()) {
    const { surface: surfaceId, view: viewId } = entries[0]!;
    const list = active.find((one) => one.surfaceId === surfaceId);
    if (!list) continue;
    const card = await one(async () => {
      const { query } = readCompiledSurfaceDataBinding(view, list);
      // The company the menu stands in, or the one the list opens in itself.
      const opensIn =
        query.legalEntityScope && !company
          ? await resolveWorkspaceEntry(
              view,
              list,
              new URL('/', 'http://menu.local'),
              gateways.queryGateway,
            )
          : null;
      return shownPart(
        view,
        { kind: 'card', surface: surfaceId, ...(viewId && { view: viewId }) },
        active,
        company ?? opensIn?.selected ?? null,
        gateways,
        gateways.clock?.() ?? new Date(),
        0,
      );
    });
    if (!card || card === 'noCompany' || card.kind !== 'card') continue;
    for (const { entry, zero } of entries) {
      const words = menuCountShown(card, zero === true);
      if (words) shown[entry] = words;
    }
  }
  return shown;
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
        parts.filter((one) => one.kind === 'list' && one.drawing !== undefined)
          .length,
      );
      if (shown === 'noCompany') noCompany = true;
      else if (shown) parts.push(shown);
    } catch {
      // It never takes the page with it, and is never left out without a word.
      failed = true;
    }
  return { parts, failed, noCompany };
}

/** The charts one first page draws; its other reports stay links. */
const MOST_FIRST_PAGE_CHARTS = 4;

/**
 * SCREENS-UPGRADE-1: the reports of a first page with their charts, each read
 * as its own page reads it: with this person's rights, after the page's
 * snapshot. One that gives no chart now stays the link it was.
 */
async function withReportCharts(
  view: RuntimeViewContract.RequestRuntimeView,
  parts: readonly FirstPageShown[],
  company: string | null,
  gateways: FirstPageGateways,
): Promise<readonly FirstPageShown[]> {
  const { groupedReports = [] } = view.projections.query.payload as unknown as {
    readonly groupedReports?: readonly RegisteredReport[];
  };
  const drawn: FirstPageShown[] = [];
  let left = MOST_FIRST_PAGE_CHARTS;
  for (const part of parts) {
    const url = new URL('href' in part ? part.href : '/', 'http://first.page');
    const registered =
      part.kind === 'report' && company && left > 0
        ? groupedReports.find(
            (one) =>
              one.surfaceId === url.searchParams.get('surface') &&
              reportChartOf(one.revision.body),
          )
        : undefined;
    let chart;
    if (registered && company)
      try {
        const answer = await gateways.queryGateway.invokeGrouped(
          view,
          reportRequest(registered, url, company),
        );
        if (answer.kind === 'page') chart = answer.chart;
      } catch {
        // The link says no less, and its page says why.
      }
    if (chart) left -= 1;
    drawn.push(chart && part.kind === 'report' ? { ...part, chart } : part);
  }
  return drawn;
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
    !(
      declaresFirstPages(view.projections.surface.payload) ||
      declaresOwnPages(view.projections.surface.payload)
    )
  )
    return null;
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return null;
  const chosenCompany = await companyOfPage(view, url, gateways.queryGateway);
  if ('refused' in chosenCompany) return chosenCompany.refused;
  const { company, companies } = chosenCompany;
  const held = await gateways.heldRoles.read(view as never, company);
  const pages = firstPagesFor(view, held);
  const person = workspacePrincipalKey(view);
  // PAGES-1: one of the company's own pages may be what a role begins with.
  const own = ownFirstPages(view, held);
  const last = rememberedFirstPage(person);
  const begins =
    asked === null || !pages.some((one) => one.roleKey === asked)
      ? (own.find((one) => one.pageId === last) ??
        (pages.some((one) => one.roleKey === last) ? undefined : own[0]))
      : undefined;
  if (begins)
    return {
      statusCode: 303,
      html: '',
      location: ownPageHref(begins.pageId, company),
    };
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
  const { page } = found;
  await loadShellMenu(view, gateways);
  await finishReads?.();
  const parts = await withReportCharts(view, found.parts, company, gateways);
  const href = (roleKey: string) =>
    '/?' +
    new URLSearchParams({
      [FIRST_PAGE_PARAMETER]: roleKey,
      ...(company && { company }),
    }).toString();
  const landing = landingSurface(selection.navigation, selection.surfaces);
  return Object.freeze({
    ...(parts.some(
      (one) => one.kind === 'list' && one.drawing !== undefined,
    ) && { holdsDrawing: true as const }),
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      firstPageBody(
        page.label,
        [
          ...pages.map(({ roleKey, label }) => ({
            label,
            href: href(roleKey),
            current: roleKey === page.roleKey,
          })),
          ...own.map(({ pageId, title }) => ({
            label: title,
            href: ownPageHref(pageId, company),
            current: false,
          })),
        ],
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

/** The company a page that belongs to no list is in: the one asked for, chosen
 * last, or the main one, among those this person may open. */
async function companyOfPage(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  queryGateway: SemanticQueryGateway,
): Promise<
  | { readonly refused: SurfaceRuntimeResponse }
  | {
      readonly company: string | null;
      readonly companies: Awaited<ReturnType<typeof openAccountsCompanies>>;
    }
> {
  const companies = await openAccountsCompanies(view, queryGateway);
  const known = (id: string | null | undefined) =>
    companies.find(({ recordId }) => recordId === id)?.recordId;
  const wanted = url.searchParams.get('company');
  if (wanted && !known(wanted))
    return {
      refused: renderApplicationDiagnostic(422, {
        code: 'WORKSPACE_COMPANY_UNAVAILABLE',
      }),
    };
  if (wanted) rememberCompany(view, wanted);
  return {
    companies,
    company:
      known(wanted) ??
      known(rememberedCompany(view)) ??
      (companies.find(({ main }) => main) ?? companies[0])?.recordId ??
      null,
  };
}

/* PAGES-1: a company's own pages. Each part is asked with the rights of the
 * person looking, by the code of its own page; nothing here is a permission. */

/** The pages of the release that one of these roles sees, by their names. */
const ownPagesFor = (
  view: RuntimeViewContract.RequestRuntimeView,
  held: readonly string[],
): readonly OwnPage[] => peoplesPages(view, held).filter(({ side }) => !side);
/** The panels at the right for one of these roles, by their names. */
const panelsFor = (
  view: RuntimeViewContract.RequestRuntimeView,
  held: readonly string[],
): readonly OwnPage[] => peoplesPages(view, held).filter(({ side }) => side);
const peoplesPages = (
  view: RuntimeViewContract.RequestRuntimeView,
  held: readonly string[],
): readonly OwnPage[] =>
  ownPagesOf(view.projections.surface.payload)
    .filter(({ roles }) => roles.some((role) => held.includes(role)))
    .sort((a, b) => a.title.localeCompare(b.title));
/** Those of them that one of these roles begins with. */
const ownFirstPages = (
  view: RuntimeViewContract.RequestRuntimeView,
  held: readonly string[],
): readonly OwnPage[] =>
  ownPagesFor(view, held).filter((page) =>
    page.opensFirstFor?.some((role) => held.includes(role)),
  );
const ownPageHref = (pageId: string, company: string | null): string =>
  '/?' +
  new URLSearchParams({
    [OWN_PAGE_PARAMETER]: pageId,
    ...(company && { company }),
  }).toString();

/** What the menu names: asked once for a page, and only where there are such
 * pages. The roles are those of the company this person works in now. */
async function ownPagesInMenu(
  view: RuntimeViewContract.RequestRuntimeView,
  { heldRoles }: Pick<SurfaceRuntimeGateways, 'heldRoles'>,
): Promise<readonly OwnPage[]> {
  if (!heldRoles || !declaresOwnPages(view.projections.surface.payload))
    return [];
  const held = await heldRoles
    .read(view as never, rememberedCompany(view) ?? null)
    .catch(() => []);
  return ownPagesFor(view, held).filter(({ menu }) => menu !== undefined);
}

/** CHAT-BLOCK-1: what this person's role arranged for the panel, told to the
 * place that draws it. Asked only where the design has such a page. Who has
 * several such roles has the one whose name comes first. */
export async function loadSidePanel(
  view: RuntimeViewContract.RequestRuntimeView,
  { heldRoles }: Pick<SurfaceRuntimeGateways, 'heldRoles'>,
): Promise<void> {
  if (!heldRoles || !declaresSidePages(view.projections.surface.payload))
    return;
  const held = await heldRoles
    .read(view as never, rememberedCompany(view) ?? null)
    .catch(() => []);
  const page = panelsFor(view, held)[0];
  if (!page) return;
  tellSide({
    asks: `/?${new URLSearchParams({ [SIDE_PARAMETER]: page.pageId }).toString()}`,
    title: page.title,
    company: rememberedCompany(view),
    parts: page.parts.flatMap((part): readonly SidePart[] => {
      if (part.kind !== 'known')
        return [{ place: placeOnPage(sidePartKey(part)) }];
      const declared = view.engines?.sources.find(
        ({ sourceId }) => sourceId === part.source,
      );
      // An engine that is gone gives nothing.
      return declared?.form?.kind === part.show
        ? [{ source: part.source, title: declared.label, declared }]
        : [];
    }),
  });
}
const SIDE_PARAMETER = 'side';
const sidePartKey = (part: OwnPage['parts'][number]): string =>
  part.kind === 'words' ? `words ${part.text}` : pagePartKey(part);

/** The parts of a panel that the server draws, for the company of the page the
 * person is on: each asked with their rights, as on any page. */
async function renderSideParts(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: SurfaceRuntimeGateways,
  finishReads: (() => Promise<void>) | undefined,
): Promise<SurfaceRuntimeResponse> {
  const answer = (
    statusCode: number,
    body: string,
  ): SurfaceRuntimeResponse => ({
    statusCode,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Beside the page</title></head><body><div data-side-parts>${body}</div></body></html>`,
  });
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const search = url.searchParams.get('at') ?? '';
  const company =
    (
      await assistantCompany(view, gateways.queryGateway, {
        surfaceId: new URLSearchParams(search).get('surface'),
        search,
      }).catch(() => null)
    )?.companyId ?? null;
  const held = (await gateways.heldRoles?.read(view as never, company)) ?? [];
  const page = panelsFor(view, held).find(
    ({ pageId }) => pageId === url.searchParams.get(SIDE_PARAMETER),
  );
  if (!page) return answer(404, '');
  const now = gateways.clock?.() ?? new Date();
  const pages = ownPagesFor(view, held);
  const shown: { readonly key: string; readonly html: string }[] = [];
  const parts: FirstPageShown[] = [];
  const line = (words: string) => `<p role="status">${words}</p>`;
  for (const part of page.parts) {
    // A panel asks no question (`applyOwnPage` refuses one).
    if (part.kind === 'known' || part.kind === 'try') continue;
    const key = sidePartKey(part);
    if (part.kind === 'words') {
      shown.push({
        key,
        html: `<div class="own-words">${pageWords(part.text)}</div>`,
      });
      continue;
    }
    if (part.kind === 'page') {
      const to = pages.find(({ pageId }) => pageId === part.pageId);
      if (to)
        shown.push({
          key,
          html: `<a class="secondary-action" href="${escapeHtml(ownPageHref(to.pageId, company))}">${escapeHtml(to.title)}</a>`,
        });
      continue;
    }
    try {
      const one = await shownPart(
        view,
        part,
        selection.surfaces,
        company,
        gateways,
        now,
        // A drawing has no room here: its list says where it stands.
        MOST_DRAWINGS_ON_A_PAGE,
      );
      if (one === 'noCompany')
        shown.push({
          key,
          html: line('Choose a company to see this.'),
        });
      else if (one) parts.push(one);
    } catch (error) {
      // Its kind alone: a message could hold something of a record.
      console.error('SIDE_PART_UNREAD', {
        surfaceId: part.surface,
        error: error instanceof Error ? error.name : 'unknown',
      });
      shown.push({
        key,
        html: line('A part of this could not be read just now.'),
      });
    }
  }
  await finishReads?.();
  for (const part of await withReportCharts(view, parts, company, gateways)) {
    const [group, html] = firstPagePart(part, view);
    shown.push({
      key: part.key,
      html: group === 'tiles' ? `<ul>${html}</ul>` : html,
    });
  }
  return answer(
    200,
    shown
      .map(({ key, html }) => {
        const place = placeOnPage(key);
        // Whatever names something inside it names it here: the page it stands
        // beside can hold the same part.
        return `<div data-side-part="${place}">${atPlace(html, { place: `side-${place}`, address: '/', surfaceId: '', reads: new Set(), opens: () => null })}</div>`;
      })
      .join(''),
  );
}
/** The page of the company's own that a request shows. */
const shownOwnPage = new WeakMap<object, string>();
const ownPageItem = (
  view: RuntimeViewContract.RequestRuntimeView,
  page: OwnPage,
): string =>
  `<li class="navigation-node navigation-node--surface"><a href="${escapeHtml(ownPageHref(page.pageId, null))}"${shownOwnPage.get(view) === page.pageId ? ' aria-current="page"' : ''} data-nav-id="${escapeHtml(page.pageId)}"><span class="nav-icon" aria-hidden="true">${NAVIGATION_ICONS.page}</span><span>${escapeHtml(page.title)}</span><span class="nav-arrow" aria-hidden="true">›</span></a></li>`;
/** The pages of one group of the menu, by the module it is of. */
const ownPagesOfGroup = (
  view: RuntimeViewContract.RequestRuntimeView,
  navigationId: string,
): readonly OwnPage[] =>
  (loadedShellMenus.get(view)?.ownPages ?? []).filter(
    ({ menu }) => menu?.module === navigationId,
  );
/** Those that stand above the groups: placed there, or in a group that this
 * menu does not have. */
function ownPagesOnTop(
  view: RuntimeViewContract.RequestRuntimeView,
  entries: readonly CompiledNavigationEntry[],
): readonly OwnPage[] {
  const groups = new Set<string>();
  const visit = (entry: CompiledNavigationEntry): void => {
    if (entry.kind !== 'navigationGroup') return;
    groups.add(entry.navigationId);
    entry.children.forEach(visit);
  };
  entries.forEach(visit);
  return (loadedShellMenus.get(view)?.ownPages ?? []).filter(
    ({ menu }) => !menu?.module || !groups.has(menu.module),
  );
}

/** Whether a frame of ours is answered with the page itself. */
function standsInFrame(
  view: RuntimeViewContract.RequestRuntimeView,
  requestUrl: string,
): boolean {
  const url = new URL(requestUrl, 'http://surface.local');
  if (!url.searchParams.has('surface') || url.searchParams.has('export'))
    return false;
  const selection = selectSurface(view, requestUrl);
  return (
    'statusCode' in selection ||
    selection.selected.surfaceRole === 'record' ||
    selection.selected.surfaceRole === 'form'
  );
}

/** The parameter that names the company of a page: its own, or, for a record
 * every company shares, the one its sections are read in. */
function companyParameter(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
): string | undefined {
  const own = readCompiledSurfaceDataBinding(view, surface).query
    .legalEntityScope;
  const entry = surface.workspace?.entry;
  return (
    own ??
    (entry &&
      registeredSemanticQueryFromPinnedView(view, entry.authorizationQueryId)
        ?.legalEntityScope)
  )?.operand.parameterId;
}

/**
 * The address of a record or an empty form beside a page, in the page's
 * company; null for anything else, and for one of another company.
 */
function besideAddress(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  asked: URLSearchParams,
): string | null {
  const surface = surfaces.find(
    (one) => one.surfaceId === asked.get('surface'),
  );
  if (
    !surface ||
    (surface.surfaceRole !== 'form' &&
      !(surface.surfaceRole === 'record' && asked.has('record')))
  )
    return null;
  const parameter = companyParameter(view, surface);
  const named = parameter ? asked.getAll(parameter) : [];
  if (named.some((one) => one !== company)) return null;
  const to = new URLSearchParams(asked);
  if (parameter && company) to.set(parameter, company);
  return `/?${to.toString()}`;
}

/** How a list of a page is read: what its address may say of it. */
const readingNames = (list: SurfaceList): readonly string[] => [
  ...['view', 'q', 'sort', 'dir', 'page', 'group', 'column', 'archived'],
  HOLDS,
  ...list.filters.map(({ filterId }) => filterId),
];
type OwnListPart = Extract<OwnPage['parts'][number], { kind: 'list' }>;
interface ListAt {
  readonly part: OwnListPart;
  readonly surface: CompiledSurfaceDefinition;
  readonly list: SurfaceList;
  /** As it is read now, with nothing that is as the page has it. */
  readonly state: URLSearchParams;
  /** What this person sees of it, or why that could not be read. */
  readonly seen: NonNullable<Awaited<ReturnType<typeof listAsSeen>>> | Error;
}
const partView = (part: OwnListPart, list: SurfaceList) =>
  part.view ?? (list.views.length ? 'all' : undefined);
/** What of an address says how this list is read, in the list's own words;
 * what is as the page has it is left out. */
function listAt(
  view: RuntimeViewContract.RequestRuntimeView,
  part: OwnListPart,
  surface: CompiledSurfaceDefinition,
  company: string | null,
  said: string | null,
  list: SurfaceList,
): Omit<ListAt, 'seen'> {
  const given = new URLSearchParams(said ?? '');
  const names = new Set(readingNames(list));
  const url = new URL('http://list.local/');
  const parameter = readCompiledSurfaceDataBinding(view, surface).query
    .legalEntityScope?.operand.parameterId;
  const stored = partView(part, list);
  if (stored) url.searchParams.set('view', stored);
  // The state of another list, or of this one in another company, is dropped.
  const theirs =
    (given.has('surface') && given.get('surface') !== surface.surfaceId) ||
    (parameter !== undefined &&
      given.getAll(parameter).some((one) => one !== company));
  if (!theirs)
    for (const name of new Set(given.keys()))
      // A view that is not there leaves the list as the page has it.
      if (
        names.has(name) &&
        (name !== 'view' ||
          given.get(name) === 'all' ||
          list.views.some(({ viewId }) => viewId === given.get(name)))
      ) {
        url.searchParams.delete(name);
        for (const value of given.getAll(name))
          url.searchParams.append(name, value);
      }
  const state = declaredListParameters(
    readDeclaredListState(list, url),
    new URLSearchParams(),
  );
  if (state.get('view') === (stored ?? 'all')) state.delete('view');
  return { part, surface, list, state };
}

/** The same, worked out from what this person sees of the list: a field, a
 * stage or a view that is kept from them narrows nothing and is not named.
 * Null where the list is not theirs to see. */
async function listAtAsSeen(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  part: OwnListPart,
  surface: CompiledSurfaceDefinition,
  company: string | null,
  said: string | null,
): Promise<ListAt | null> {
  const seen = await listAsSeen(
    view,
    queryGateway,
    surface,
    company,
    part,
  ).catch((error: unknown) =>
    error instanceof Error ? error : new Error('List unread'),
  );
  if (!seen) return null;
  const list = seen instanceof Error ? surface.list! : seen.list;
  return { ...listAt(view, part, surface, company, said, list), seen };
}

const sameState = (one: URLSearchParams, other: URLSearchParams) => {
  const said = (state: URLSearchParams) =>
    JSON.stringify([...state].map(String).sort());
  return said(one) === said(other);
};

/** What narrows a list beyond what the page has, in words. */
function narrowedWords(
  view: RuntimeViewContract.RequestRuntimeView,
  { list, state }: ListAt,
): string {
  const viewId = state.get('view');
  return [
    ...(viewId
      ? [
          viewId === 'all'
            ? 'All records'
            : (list.views.find((one) => one.viewId === viewId)?.label ?? ''),
        ]
      : []),
    ...list.filters.flatMap(({ filterId, label, options }) => {
      const value = state.get(filterId);
      const option = options.find((one) => one.value === value);
      return option ? [`${label}: ${option.label}`] : [];
    }),
    ...readHeld(list.columns, state.getAll(HOLDS)).map(
      ({ field, value }) =>
        `${list.columns.find((column) => column.field === field)!.label}: ${displayFieldValue(view, { values: {} } as SemanticRecordDto, field, value)}`,
    ),
    ...(state.get('q') ? [`Found by “${state.get('q')!}”`] : []),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The page of the company's own at an address, or word that it is not there:
 * the same for one that does not exist and one that is not this person's. */
async function renderOwnPage(
  view: RuntimeViewContract.RequestRuntimeView,
  url: URL,
  gateways: SurfaceRuntimeGateways,
  finishReads: (() => Promise<void>) | undefined,
): Promise<SurfaceRuntimeResponse> {
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) return selection;
  const { surfaces, navigation } = selection;
  const landing = landingSurface(navigation, surfaces);
  const chosen = await companyOfPage(view, url, gateways.queryGateway);
  if ('refused' in chosen) return chosen.refused;
  const { company, companies } = chosen;
  const held = (await gateways.heldRoles?.read(view as never, company)) ?? [];
  const pageId = url.searchParams.get(OWN_PAGE_PARAMETER);
  const pages = ownPagesFor(view, held);
  const page = pages.find((one) => one.pageId === pageId);
  const shell = (body: string, title: string, of?: OwnPage): string =>
    shellDocument(
      view,
      surfaces,
      navigation,
      null,
      body,
      landing && company
        ? Object.freeze({
            options: companies,
            parameterId: 'company',
            preservedParameters: Object.freeze(
              of
                ? [Object.freeze([OWN_PAGE_PARAMETER, of.pageId] as const)]
                : [],
            ),
            selectedRecordId: company,
            targetSurfaceId: landing.surfaceId,
          })
        : null,
      of !== undefined,
      null,
      title,
    );
  if (!page) {
    await loadShellMenu(view, gateways);
    return {
      statusCode: 404,
      html: shell(
        `<div data-own-gone>${pageMessageSection({ code: 'UNKNOWN_SURFACE' })}</div>`,
        'Not available',
      ),
    };
  }
  shownOwnPage.set(view, page.pageId);
  // The way to begin the day stays the one this person used last.
  const first = ownFirstPages(view, held);
  if (first.includes(page))
    rememberFirstPage(workspacePrincipalKey(view), page.pageId);
  const now = gateways.clock?.() ?? new Date();
  const lists: ListAt[] = [];
  for (const part of page.parts) {
    if (part.kind !== 'list') continue;
    const surface = surfaces.find((one) => one.surfaceId === part.surface);
    const at =
      surface?.list &&
      (await listAtAsSeen(
        view,
        gateways.queryGateway,
        part,
        surface,
        company,
        url.searchParams.get(PLACE_STATE + pagePartKey(part)),
      ));
    if (at) lists.push(at);
  }
  const show = url.searchParams.get(SHOWN_RECORD);
  const beside =
    show === null
      ? null
      : besideAddress(view, surfaces, company, new URLSearchParams(show));
  const address = new URLSearchParams({
    [OWN_PAGE_PARAMETER]: page.pageId,
    ...(company && { company }),
  });
  for (const { part, state } of lists)
    if (state.size)
      address.set(PLACE_STATE + pagePartKey(part), state.toString());
  // OUTSIDE-1-B1: what was typed into a question; the page is read with it again.
  for (const part of page.parts)
    if (part.kind === 'try')
      for (const [name, value] of typedState(
        placeOnPage(pagePartKey(part)),
        url.searchParams,
      ))
        address.append(name, value);
  if (beside) address.set(SHOWN_RECORD, beside.slice('/?'.length));
  const mark = (key: string) =>
    `data-own-place="${placeOnPage(key)}" data-first-page-part="${escapeHtml(key)}"`;
  /** A link that reads these lists of the page otherwise; pressed again, as the
   * page has them. A link opened in a tab leads to the same. */
  const filters = (
    change: (at: ListAt) => URLSearchParams | null,
  ): { readonly attributes: string; readonly href: string } | null => {
    const changed = lists.flatMap((at) => {
      const next = standing.has(pagePartKey(at.part)) ? change(at) : null;
      return next ? [{ at, next }] : [];
    });
    if (!changed.length) return null;
    const on =
      changed.some(({ at }) => at.state.size > 0) &&
      changed.every(({ at, next }) => sameState(at.state, next));
    const says = new URLSearchParams();
    const to = new URLSearchParams(address);
    for (const { at, next } of changed) {
      const name = PLACE_STATE + pagePartKey(at.part);
      const state = on ? '' : next.toString();
      says.set(name, state);
      if (state) to.set(name, state);
      else to.delete(name);
    }
    return {
      attributes: ` data-own-filters="${escapeHtml(says.toString())}"${on ? ' aria-current="true"' : ''}`,
      href: `/?${to.toString()}`,
    };
  };
  const shown: (FirstPageShown | OwnPart)[] = [];
  /** The lists that stand on the page: no tile or bar speaks of another. */
  const standing = new Set<string>();
  let noCompany = false;
  let drawings = 0;
  for (const part of page.parts) {
    if (part.kind === 'words') {
      const key = `words ${part.text}`;
      shown.push({
        key,
        group: 'panel',
        html: `<div class="own-words" data-own-place="${placeOnPage(key)}">${pageWords(part.text)}</div>`,
      });
      continue;
    }
    const key = pagePartKey(part);
    if (part.kind === 'page') {
      const to = pages.find((one) => one.pageId === part.pageId);
      if (to)
        shown.push({
          key,
          group: 'links',
          html: `<a class="secondary-action" ${mark(key)} href="${escapeHtml(ownPageHref(to.pageId, company))}">${escapeHtml(to.title)}</a>`,
        });
      continue;
    }
    try {
      if (part.kind === 'try') {
        // Without a company there is nobody whose things it could be about.
        if (!company) {
          noCompany = true;
          continue;
        }
        const place = placeOnPage(key);
        const asked = await gateways.engineQuestions?.(
          view,
          part,
          company,
          questionTyped(place, url.searchParams),
        );
        if (asked)
          shown.push({
            key,
            group: 'panel',
            html: tryItPart(part, asked, {
              place,
              key,
              address,
              find: questionTyped(place, url.searchParams).find,
            }),
          });
        continue;
      }
      const one =
        part.kind === 'list'
          ? await listPiece(
              view,
              lists.find((at) => at.part === part),
              surfaces,
              company,
              gateways,
              url.searchParams.get(PLACE_TYPING + key),
              drawings >= MOST_DRAWINGS_ON_A_PAGE,
            )
          : await shownPart(
              view,
              part,
              surfaces,
              company,
              gateways,
              now,
              drawings,
            );
      if (one === 'noCompany') noCompany = true;
      else if (one) {
        if ('drawn' in one) {
          standing.add(key);
          if (one.drawn) drawings += 1;
        }
        shown.push(one);
      }
    } catch (error) {
      // Its kind alone: a message could hold something of a record.
      console.error('OWN_PAGE_PART_UNREAD', {
        surfaceId:
          part.kind === 'try'
            ? part.question
            : 'surface' in part
              ? part.surface
              : part.source,
        error: error instanceof Error ? error.name : 'unknown',
      });
      // It never takes the page with it. Which one it is is not said to
      // somebody who may not see it: its place is a number of its own.
      shown.push({
        key,
        group: 'panel',
        html: `<p role="status" data-own-place="${placeOnPage(key)}" data-own-failed>A part of this page could not be read just now. Try again.</p>`,
      });
    }
  }
  await loadShellMenu(view, gateways);
  await finishReads?.();
  const read = await withReportCharts(
    view,
    shown.filter((one): one is FirstPageShown => 'kind' in one),
    company,
    gateways,
  );
  const { groupedReports = [] } = view.projections.query.payload as unknown as {
    readonly groupedReports?: readonly RegisteredReport[];
  };
  const parts = shown.map((one): OwnPart => {
    if (!('kind' in one)) return one;
    const part = read.find(({ key }) => key === one.key) ?? one;
    const stored = page.parts.find(
      (candidate) =>
        candidate.kind !== 'words' && pagePartKey(candidate) === part.key,
    );
    const tile =
      stored?.kind === 'card'
        ? filters(({ part: at, list }) => {
            if (at.surface !== stored.surface) return null;
            const wanted = stored.view ?? (list.views.length ? 'all' : '');
            return wanted === (partView(at, list) ?? '')
              ? new URLSearchParams()
              : new URLSearchParams({ view: wanted });
          })
        : null;
    const report =
      stored?.kind === 'report'
        ? groupedReports.find((r) => r.surfaceId === stored.surface)
        : undefined;
    const [group, html] = firstPagePart(
      tile && part.kind === 'card' ? { ...part, href: tile.href } : part,
      view,
      {
        mark,
        ...(tile && { tile: () => tile.attributes }),
        ...(report && {
          bar: () => (point) => {
            const at = filters((one) => barFilter(view, report, one, point));
            return at && `href="${escapeHtml(at.href)}"${at.attributes}`;
          },
          note: () =>
            barsWords(
              lists
                .filter((one) => standing.has(pagePartKey(one.part)))
                .map((one) => barsApart(view, report, one)),
            ),
        }),
      },
    );
    return { key: part.key, group, html };
  });
  const entry = landing && companyParameter(view, landing);
  const firstPages = firstPagesFor(view, held);
  const choice =
    first.includes(page) && first.length + firstPages.length > 1
      ? `<div class="launcher-tiles"><nav class="surface-heading__actions" data-first-page-choice aria-label="Your first pages">${[
          ...firstPages.map(({ roleKey, label }) => ({
            label,
            href:
              '/?' +
              new URLSearchParams({
                [FIRST_PAGE_PARAMETER]: roleKey,
                ...(company && { company }),
              }).toString(),
            current: false,
          })),
          ...first.map((one) => ({
            label: one.title,
            href: ownPageHref(one.pageId, company),
            current: one === page,
          })),
        ]
          .map(
            ({ label, href, current }) =>
              `<a class="list-view" href="${escapeHtml(href)}"${current ? ' aria-current="page"' : ''}>${escapeHtml(label)}</a>`,
          )
          .join('')}</nav></div>`
      : '';
  return Object.freeze({
    ownPage: true as const,
    ...((drawings > 0 ||
      parts.some(({ html }) => html.includes('class="drawing-frame"'))) && {
      holdsDrawing: true as const,
    }),
    statusCode: 200,
    html: shell(
      ownPageBody({
        pageId: page.pageId,
        title: page.title,
        choice,
        parts,
        noCompany,
        address: `/?${address.toString()}`,
        // The assistant is told the page and its company, never the address: a
        // long one is no way to lose a conversation.
        tells: `?${new URLSearchParams({ [OWN_PAGE_PARAMETER]: page.pageId, ...(entry && company && { [entry]: company }) }).toString()}`,
        show: beside,
      }),
      page.title,
      page,
    ),
  });
}

/** Why the bars of a report say nothing to a list: it is of other records
 * (undefined), or what it would show is not what they count (the words). Null
 * where a bar filters it. */
function barsApart(
  view: RuntimeViewContract.RequestRuntimeView,
  report: RegisteredReport,
  { surface, list }: ListAt,
): string | null | undefined {
  const { source } = report.revision.body;
  const counted = readCompiledSurfaceManifest(view).surfaces.find(
    (one) => one.surfaceId === source.listSurfaceId,
  );
  if (
    !counted ||
    list.source ||
    surfaceSourceEntityId(view, counted) !==
      surfaceSourceEntityId(view, surface)
  )
    return undefined;
  const filterOf = (queryId: string) =>
    registeredSemanticQueryFromPinnedView(view, queryId)?.filter;
  return whyBarsStandApart(report, {
    sameRecords:
      canonicalize(filterOf(source.queryId) ?? null) ===
      canonicalize(
        filterOf(readCompiledSurfaceDataBinding(view, surface).query.queryId) ??
          null,
      ),
    fields: new Set([
      ...list.filters.map(({ field }) => field as string),
      ...report.columns.flatMap(({ fieldId, options }) =>
        options?.length &&
        readHeld(list.columns, [
          heldValue({ field: fieldId, value: options[0]!.id }),
        ]).length
          ? [fieldId as string]
          : [],
      ),
    ]),
  });
}

/** How a list is kept to the records a bar stands for; null where it shows
 * other records, or not the field the bar goes by. */
function barFilter(
  view: RuntimeViewContract.RequestRuntimeView,
  report: RegisteredReport,
  at: ListAt,
  point: ChartPoint,
): URLSearchParams | null {
  if (point.group === undefined || barsApart(view, report, at) !== null)
    return null;
  const { part, list } = at;
  const [, keys] = JSON.parse(point.group) as [unknown, readonly unknown[]];
  const state = new URLSearchParams();
  for (const [i, dimension] of report.revision.body.dimensions.entries()) {
    const value = keys[i];
    if (dimension.kind !== 'direct' || typeof value !== 'string') return null;
    const filter = list.filters.find(
      ({ field }) => field === dimension.fieldId,
    );
    if (filter?.options.some((option) => option.value === value)) {
      state.set(filter.filterId, value);
      continue;
    }
    const [held] = readHeld(list.columns, [
      heldValue({ field: dimension.fieldId, value }),
    ]);
    if (!held) return null;
    state.append(HOLDS, heldValue(held));
  }
  // A view shows some of the records, and the bar counted all of them.
  if (part.view !== undefined) state.set('view', 'all');
  return state.size ? state : null;
}

class PieceUnread extends Error {
  override readonly name = 'PieceUnread';
  constructor(readonly unread: string) {
    super('A list of a page could not be read');
  }
}

/**
 * A list as a part of a page: its own page, drawn by its own code, asked for as
 * a piece. Null where it is not this person's to see.
 */
async function listPiece(
  view: RuntimeViewContract.RequestRuntimeView,
  at: ListAt | undefined,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  gateways: SurfaceRuntimeGateways,
  typing: string | null,
  /** A page draws so many views; a further one stands as its table. */
  asTable: boolean,
): Promise<(OwnPart & { readonly drawn: boolean }) | 'noCompany' | null> {
  if (!at) return null;
  const { part, surface, list, state, seen } = at;
  const { queryGateway } = gateways;
  const { query } = readCompiledSurfaceDataBinding(view, surface);
  const parameter = query.legalEntityScope?.operand.parameterId;
  if (parameter && !company) return 'noCompany';
  if (
    (!list.source &&
      (await queryGateway.previewEligibility(view, query.queryId, company)) !==
        'eligible') ||
    !(await mayReadFigures(view, queryGateway, surface, company))
  )
    return null;
  if (seen instanceof Error) throw seen;
  const key = pagePartKey(part);
  const place = placeOnPage(key);
  const address = new URLSearchParams({
    surface: surface.surfaceId,
    ...(parameter && company && { [parameter]: company }),
  });
  const stored = partView(part, list);
  if (stored) address.set('view', stored);
  for (const name of new Set(state.keys())) address.delete(name);
  for (const [name, value] of state) address.append(name, value);
  const asked = new URLSearchParams(address);
  if (asTable) asked.set(DRAWING, 'table');
  // A row somebody opened to type in, by a press of theirs just now.
  for (const [name, value] of new URLSearchParams(typing ?? ''))
    if (['typing', 'cell', 'saved'].includes(name)) asked.set(name, value);
  const answer = await drawAs('piece', () =>
    renderSurfaceRuntimeWithDataInContext(
      view,
      `/?${asked.toString()}`,
      gateways,
    ),
  ).catch((error: unknown) => {
    // What it rests on is not this person's to see: it is not there.
    if (
      error instanceof PieceUnread &&
      error.unread === 'QUERY_PERMISSION_DENIED'
    )
      return null;
    throw error;
  });
  if (!answer) return null;
  if (answer.statusCode !== 200) throw new Error('List of a page unavailable');
  const names = readingNames(list);
  const words = narrowedWords(view, at);
  const name = seen.shown
    ? `${surface.label}, ${seen.shown.label}`
    : surface.label;
  return {
    key,
    group: 'panel',
    drawn: answer.holdsDrawing === true,
    html: `<section data-own-place="${place}" data-first-page-part="${escapeHtml(key)}" data-own-list="${escapeHtml(surface.surfaceId)}" data-own-names="${escapeHtml(JSON.stringify(names))}" aria-label="${escapeHtml(name)}">${words ? `<p class="own-narrowed" role="status">${escapeHtml(words)} <a data-own-reads href="${escapeHtml(`/?${new URLSearchParams({ surface: surface.surfaceId }).toString()}`)}">Show all</a></p>` : ''}${atPlace(
      answer.html,
      {
        place,
        address: `/?${address.toString()}`,
        surfaceId: surface.surfaceId,
        reads: new Set([
          ...names,
          ...['surface', 'typing', 'cell', 'saved'],
          ...(parameter ? [parameter] : []),
        ]),
        opens: (link) => besideAddress(view, surfaces, company, link),
      },
    )}</section>`,
  };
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
export async function openAccountsCompanies(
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

export { recordApprovalWarnings } from '../../../packages/runtime/src/approval-card.js';

/** The list the company made over an engine's source, if it has one. */
const listOver = (
  surfaces: readonly CompiledSurfaceDefinition[],
  sourceId: string,
) =>
  surfaces.find(
    ({ list, lifecycle }) =>
      lifecycle === 'active' && list?.source?.sourceId === sourceId,
  );

/** Something of this person's that a list may tell, and where it is. */
interface ListWait {
  readonly label: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly company: string | null;
}

/** Where an address leads: the list, in the company in which it tells the most,
 * and the rows it tells there, where somebody asks for them. */
async function listOpening(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway'>,
  list: CompiledSurfaceDefinition | undefined,
  company: readonly string[],
  asked: boolean,
): Promise<{
  readonly href: string;
  readonly opens: readonly string[];
  readonly told: ReadonlySet<string>;
}> {
  let opens = company;
  let told: ReadonlySet<string> = new Set();
  if (!list) return { href: '', opens, told };
  const to = new URLSearchParams({ surface: list.surfaceId });
  const parameter = registeredSemanticQueryFromPinnedView(
    view,
    list.dataSourceQueryId,
  )?.legalEntityScope?.operand.parameterId;
  if (parameter && asked && !company.length) {
    // The company in which the list tells the most, so that the least is left
    // to name here; of equals, the one the list opens in by itself.
    const entry = await resolveWorkspaceEntry(
      view,
      list,
      new URL(`/?${to.toString()}`, 'http://surface-runtime.local'),
      gateways.queryGateway,
    );
    const first = entry?.selected ?? null;
    opens = first ? [first] : [];
    const companies = [
      ...new Set([
        ...opens,
        ...(entry?.options.map(({ recordId }) => recordId) ?? []),
      ]),
    ];
    const tells = await Promise.all(
      companies.map((one) =>
        rowsTold(view, gateways.queryGateway, list, [one]),
      ),
    );
    for (const [at, here] of tells.entries())
      if (here.size > told.size) [told, opens] = [here, [companies[at]!]];
  }
  if (parameter) for (const one of opens) to.append(parameter, one);
  return { href: `/?${to.toString()}`, opens, told };
}

/**
 * SOURCES-MORE-1: an address of a page that is a list of the company's own now.
 * It leads to that list where the list tells all of it. What the list does not
 * tell this person (on a record every company shares, in another company), and
 * all of it while there is no list, is named here, so nobody loses sight of it.
 */
export async function renderListAddress(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'offersList' | 'queryGateway'> &
    Parameters<typeof loadShellMenu>[1],
  sourceId: string,
  words: {
    readonly title: string;
    /** Said where nothing waits. */
    readonly none?: string;
    /** Said over what is named here. */
    readonly named?: string;
    /** Where to look while the company has no list and can make none. */
    readonly instead: string;
    /** Of rows this person may not see, in the list's own words. */
    readonly untold?: Parameters<typeof untoldWords>[0];
  },
  {
    company = [],
    beside,
    done,
  }: {
    /** What a form sent to this address did, and the record it was sent from:
     * said here, over what still waits. */
    readonly done?: {
      readonly sentence: string;
      readonly from?: Omit<ListWait, 'label'> | undefined;
    };
    /** The company the address names, which the list opens in too. */
    readonly company?: readonly string[];
    /** What waits for this person but these rows, which the list tells. They
     * are looked for at the same time: begin before they are there. */
    readonly beside?: (told: Promise<ReadonlySet<string>>) => Promise<{
      readonly waits: readonly ListWait[];
      /** The company of each row they may not see; null: of no company. */
      readonly kept: readonly (string | null)[];
    }>;
  } = {},
): Promise<SurfaceRuntimeResponse> {
  // ENTRY-SPEED-1: the menu, what the list tells and what waits ask nothing of
  // each other, so none of them stands in line. Each reads by its own rights.
  const menu = loadShellMenu(view, gateways);
  const selection = selectSurface(view, '/');
  if ('statusCode' in selection) {
    await menu;
    return selection;
  }
  const list = listOver(selection.surfaces, sourceId);
  const opening = listOpening(view, gateways, list, company, Boolean(beside));
  const told = opening.then((one) => one.told);
  // Whoever waits for it may have failed first; `opening` says why below.
  told.catch(() => undefined);
  const [{ href, opens }, { waits, kept }] = await Promise.all([
    opening,
    beside?.(told) ?? { waits: [], kept: [] },
    menu,
  ]);
  // What the list says of rows this person may not see, it counts for its own
  // company and for records of none.
  if (
    list &&
    !done &&
    waits.length === 0 &&
    kept.every((one) => one === null || opens.includes(one))
  )
    return { statusCode: 303, html: '', location: href };
  const rows = waits.map(({ label, company, entityId, recordId }) => {
    const page = recordPageHref(
      view,
      selection.surfaces,
      { entityId, recordId },
      company,
    );
    return `<li>${page ? `<a href="${escapeHtml(page)}">${escapeHtml(label)}</a>` : escapeHtml(label)}</li>`;
  });
  const untold = words.untold && untoldWords(words.untold, kept.length);
  const back =
    done?.from &&
    recordPageHref(view, selection.surfaces, done.from, done.from.company);
  const said = done
    ? `<p role="status" data-done>${escapeHtml(done.sentence)}</p>${back ? `<p><a href="${escapeHtml(back)}">Back to the record</a></p>` : ''}`
    : '';
  const first = list
    ? `<p><a href="${escapeHtml(href)}">Open “${escapeHtml(list.label)}”</a>, the list of one company.${rows.length || untold ? ' What stands here is not in it: it is in another company, or on a record that no list of a company has.' : ''}</p>`
    : gateways.listsAreMade && (await gateways.offersList?.(view, sourceId))
      ? '<p>This is a list that your company makes itself, and it has none yet. You may change the application: add it in Customize, under “Lists that are ready for you”.</p>'
      : `<p>Your application has no list of this. ${escapeHtml(words.instead)}</p>`;
  return {
    statusCode: 200,
    html: shellDocument(
      view,
      selection.surfaces,
      selection.navigation,
      null,
      `<h1>${escapeHtml(words.title)}</h1>${said}<section class="panel" ${list ? 'data-beside-list' : 'data-no-list-yet'}>${first}${rows.length ? `<p>${escapeHtml(words.named ?? '')}</p><ul data-waits>${rows.join('')}</ul>` : words.none && !untold ? `<p>${escapeHtml(words.none)}</p>` : ''}${untold ? `<p data-list-untold>${escapeHtml(untold)}</p>` : ''}</section>`,
      null,
      false,
      null,
      words.title,
    ),
  };
}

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

/** SCAN-1: what the reader of scans says and asks with; the script copies it and
 * makes no markup of its own. A page without it takes no scan. */
const scanParts = (company: string) =>
  `<template data-scan-parts data-company="${escapeHtml(company)}"><div class="scan-said" role="status" data-scan-said></div><button type="button" class="secondary-action" data-scan-choice></button></template>`;
/** The buttons a company put on every page. */
const everyPage = (surfacePayload: unknown) => {
  const all = everyPageButtons(surfacePayload)
    .map(({ revision: { actionId, label }, address }) =>
      stepButton('', {
        actionId,
        label: label.text,
        title: label.text,
        yes: label.text,
        place: 'everyPage',
        window: address,
      }),
    )
    .join('');
  return all ? `<div class="every-page">${all}</div>` : '';
};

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
  const drawn = drawnAs();
  if (drawn === 'piece') return body;
  if (drawn === 'frame') return framedDocument(view, title, body);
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
      (approvedMoveOf(operation) !== undefined ||
        ('changeApproval' in operation &&
          operation.changeApproval !== undefined)),
  );
  // TIME-CLOCK §6.4: the top bar asks for the viewer's clock only when the
  // release declares a time block, so other releases pay no read for it.
  const timeClock = shellCatalog.some(
    (operation) =>
      operation.lifecycle === 'active' &&
      'timeClock' in operation &&
      operation.timeClock !== undefined,
  );
  // SOURCES-MORE-1: a list of the company's own; without one, only where one
  // can be made, so that the entry never leads where nobody can go on.
  const myTime =
    timeClock &&
    (listOver(surfaces, TIME_SOURCES.entries) !== undefined ||
      loadedShellMenus.get(view)?.listsAreMade === true);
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
  const dailyStock = `${daily && leadsToExpiry(daily) ? `<a href="${escapeHtml(lotExpiryHref(null))}">${LOT_EXPIRY_TITLE}</a>` : ''}`;
  const menuTree = withoutUnusedList(
    view,
    sidebarNavigation(navigation, launcher),
  );
  // MENU-COUNT-1: whether this person's menu has an entry that says how many
  // there are; which one is told by the numbers alone, after the page.
  const inMenu = new Set([
    ...menuSurfaces(menuTree),
    ...(loadedShellMenus.get(view)?.ownPages ?? []).map(({ pageId }) => pageId),
  ]);
  const counts = menuCountsOf(view.projections.surface.payload).some(
    ({ entry, surface }) =>
      (inMenu.has(entry) || entry === launcher?.surfaceId) &&
      !loadedShellMenus.get(view)?.closedLists.has(surface),
  );
  const sidebarHtml = renderSidebarNavigation(
    view,
    menuTree,
    surfaces,
    selected,
    workspaceContext,
  );
  // UI-POLISH-1: collapsible sidebar groups remember their state per person
  // in this browser, through the pinned client script; without a script
  // every group stays open.
  const enhance =
    enhanceTaskDialog ||
    counts ||
    sidebarHtml.includes('class="navigation-group"');
  return `<!doctype html>
<html lang="en"${lookAttributes(companyLookOf(view.projections.surface.payload))}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <link rel="icon" href="data:,">
    <title>${escapeHtml(title)} · 2rain</title>
    <link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}">${brandLink(companyLookOf(view.projections.surface.payload))}${selected?.calendarResourceRows ? `<link rel="stylesheet" href="${selected.calendarResourceRows.body.sources[0]?.kind === 'plannedWork' ? workPlanStylesheetHref : timelineStylesheetHref}">` : ''}${body.includes('<div class="drawing-stand"') ? `<link rel="stylesheet" href="${drawingStylesheetHref}">` : ''}${body.includes('data-own-page="') ? `<link rel="stylesheet" href="${OWN_PAGE_STYLESHEET_HREF}">` : ''}
  </head>
  <body>
    <a class="skip-link" href="#surface-content">Skip to content</a>
    <div class="app-shell" data-release-id="${escapeHtml(view.release.releaseId)}" data-release-content-hash="${escapeHtml(view.release.contentHash)}" data-pointer-fence="${view.pointer.fence}">
      <aside class="sidebar" id="shell-sidebar">
        <details class="shell-menu"><summary aria-label="Menu" aria-controls="shell-sidebar">${svgIcon('<path d="M4 7h16M4 12h16M4 17h16"/>')}</summary></details>
        ${workspaceContext ? renderWorkspaceContextBar(workspaceContext) : '<div class="brand"></div>'}
        <div class="sidebar-scroll">
        ${launcher ? renderWorkQueues(view, launcher, surfaces, selected, workspaceContext, queueCounts ?? queueCountsFor(view)) : ''}
        <nav aria-label="Release navigation" data-nav-memory data-principal="${escapeHtml(view.principalId)}"${counts ? menuCountsMark(view, workspaceContext?.selectedRecordId ?? null) : ''}>${sidebarHtml}</nav>
        </div>
        <div class="side-foot" data-shell-region="principal"><span class="principal__avatar" aria-hidden="true">${escapeHtml(initials('Signed in'))}</span><span class="side-foot__who"><strong>Signed in</strong></span></div>
      </aside>
      <div class="workspace">
        <header class="topbar"${timeClock ? ' data-time-clock' : ''}>
          <strong class="topbar__context">${escapeHtml(worklistTitle ?? activeDestination ?? selected?.label ?? 'Workspace')}</strong>
          ${renderShellSearch(view, surfaces, launcher, workspaceContext)}${renderShellCalls(view, surfaces, workspaceContext)}
          <details class="shell-account"><summary aria-label="Account and diagnostics"><span class="principal__avatar" aria-hidden="true">${escapeHtml(initials('Signed in'))}</span></summary><div class="shell-account__menu">
          <div class="principal" aria-label="Signed-in principal">Signed in</div>
          ${recordApprovals ? '<a href="/?recordApprovals">Record approvals</a>' : ''}${myTime ? '<a href="/?myTime">My time</a>' : ''}${openAccounts}${salesTax}${taxReport}${myResult}${dailyStock}
          <fieldset class="theme-choice" data-theme-choice hidden><legend>Light or dark</legend><button type="button" value="">Standard</button><button type="button" value="light">Light</button><button type="button" value="dark">Dark</button></fieldset>
          <details class="shell-diagnostics"><summary>Diagnostics</summary><dl><dt>Tenant</dt><dd>${escapeHtml(view.tenantId)}</dd><dt>Environment</dt><dd>${escapeHtml(view.environmentId)}</dd><dt>Principal</dt><dd>${escapeHtml(view.principalId)}</dd><dt>Pinned release</dt><dd>${escapeHtml(view.release.releaseId)}</dd><dt>Release root</dt><dd>${escapeHtml(view.release.contentHash)}</dd><dt>Fence</dt><dd>${view.pointer.fence}</dd></dl></details>
          </div></details>
        </header>
        ${surfaceContent(body)}
      </div>
    </div>
    ${scanParts(workspaceContext?.selectedRecordId ?? '')}${everyPage(view.projections.surface.payload)}
    ${enhance ? `<script>${SURFACE_CLIENT_SCRIPT}</script>` : ''}${body.includes('data-own-page="') ? `<script>${OWN_PAGE_SCRIPT}</script>` : ''}
  </body>
</html>`;
}

/** PAGES-1: a record's page in a frame of ours: the same body without the menu,
 * the top bar, the clock, the tour and the assistant. */
const framedDocument = (
  view: RuntimeViewContract.RequestRuntimeView,
  title: string,
  body: string,
): string => `<!doctype html>
<html lang="en"${lookAttributes(companyLookOf(view.projections.surface.payload))} data-own-frame>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <link rel="icon" href="data:,">
    <title>${escapeHtml(title)} · 2rain</title>
    <link rel="stylesheet" href="${FONT_STYLESHEET_HREF}"><link rel="stylesheet" href="${SURFACE_STYLESHEET.href}">${brandLink(companyLookOf(view.projections.surface.payload))}<link rel="stylesheet" href="${OWN_PAGE_STYLESHEET_HREF}">${body.includes('<div class="drawing-stand"') ? `<link rel="stylesheet" href="${drawingStylesheetHref}">` : ''}
  </head>
  <body>
    <nav hidden data-principal="${escapeHtml(view.principalId)}"></nav>
    <div class="workspace">${surfaceContent(body)}</div>
    <script>${SURFACE_CLIENT_SCRIPT}</script>
  </body>
</html>`;

/** Where a menu stands, for the memory of its numbers: the company of its page,
 * and the one this person works in now, whose roles say which pages of the
 * company's own are in it. A page of no company has only the second. */
export const menuStandsIn = (
  view: RuntimeViewContract.RequestRuntimeView,
  company: string | null,
): string => JSON.stringify([company, rememberedCompany(view) ?? null]);

/** MENU-COUNT-1: the menu asks for its numbers, in this company; those asked a
 * moment ago stand there at once. */
function menuCountsMark(
  view: RuntimeViewContract.RequestRuntimeView,
  company: string | null,
): string {
  const kept = menuCountMemory.recall(
    view,
    sessionNow(),
    menuStandsIn(view, company),
  );
  return ` data-menu-counts="${escapeHtml(company ?? '')}"${kept ? ` data-menu-counts-now="${escapeHtml(JSON.stringify(kept))}"` : ''}`;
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
      return `<li><a href="${escapeHtml(href)}" data-queue="${escapeHtml(tile.tileId)}"${current ? ' aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${declaredIcon(tile.icon) ?? NAVIGATION_ICONS.queue}</span><span>${escapeHtml(tile.label)}</span>${typeof count === 'number' ? `<span class="queue-count"${count === 0 ? ' data-zero' : ''}>${String(count)}</span>` : ''}</a></li>`;
    })
    .join('');
  const home = `<li><a href="${escapeHtml(scopedSurfaceHref(view, launcher, workspaceContext, {}))}"${menuCountsOf(view.projections.surface.payload).length ? ` data-nav-id="${escapeHtml(launcher.surfaceId)}"` : ''}${selected?.surfaceId === launcher.surfaceId ? ' aria-current="page"' : ''}><span class="nav-icon" aria-hidden="true">${navigationIcon(launcher)}</span><span>${escapeHtml(launcher.label)}</span></a></li>`;
  return `<nav class="work-queues" id="shell-work-queues" aria-label="Work queues"><ul>${home}${items}</ul></nav>`;
}

/**
 * The top bar's search: the landing launcher's declared scan, submitted to
 * that launcher as its own scan box submits it (a GET with the code), so a
 * number or SKU typed here opens what the launcher would open.
 */
function renderShellSearch(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  launcher: CompiledSurfaceDefinition | null,
  workspaceContext: WorkspaceContextBar | null,
): string {
  // FIND-AND-NOTICE-1: a list of the company that answers typed words takes the
  // box of every page; without one the box is the start page's, as before.
  const answers = surfaces.find(
    (surface) =>
      surface.lifecycle !== 'retired' &&
      sourceOfList(view, surface.list)?.answersText &&
      !sourceOfList(view, surface.list)?.ownWords &&
      !loadedShellMenus.get(view)?.closedLists.has(surface.surfaceId),
  );
  const scan = answers ? { label: answers.label } : launcher?.launcher?.scan;
  const page = answers ?? launcher;
  if (!scan || !page) return '';
  const href = new URL(
    scopedSurfaceHref(view, page, workspaceContext, {}),
    'http://shell.local',
  );
  const hidden = [...href.searchParams.entries()]
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return `<form class="shell-search" method="get" action="/" role="search">${hidden}<label><span class="sr-only">${escapeHtml(scan.label)}</span><span class="nav-icon" aria-hidden="true">${NAVIGATION_ICONS.search}</span><input name="${answers ? 'q' : 'scan'}" type="text" placeholder="${escapeHtml(shellSearchHint(scan.label))}" autocomplete="off" spellcheck="false" enterkeyhint="go" maxlength="120"></label></form>`;
}

/** FIND-AND-NOTICE-1: how many rows call for the person looking, on every page,
 * with the way to their list. A number that could not be read is left out. */
function renderShellCalls(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  workspaceContext: WorkspaceContextBar | null,
): string {
  // DOOR-2: a further list says something only while it has a row to say.
  return callingLists(view, surfaces)
    .filter(
      ({ surfaceId }, index) =>
        index === 0 || loadedShellCalls.get(view)?.get(surfaceId)?.count,
    )
    .map((surface) => renderShellCall(view, surface, workspaceContext))
    .join('');
}
function renderShellCall(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  workspaceContext: WorkspaceContextBar | null,
): string {
  const counted = loadedShellCalls.get(view)?.get(surface.surfaceId);
  // Never a number that is not whole without saying so.
  const count = counted
    ? `${String(counted.count)}${counted.whole ? '' : '+'}`
    : '';
  return `<a class="shell-calls" data-shell-calls="${count}"${counted && !counted.whole ? ' title="There can be more: not all could be counted for you."' : ''} href="${escapeHtml(scopedSurfaceHref(view, surface, workspaceContext, {}))}">${escapeHtml(surface.label)}${counted?.count ? ` <span class="queue-count">${count}</span>` : ''}</a>`;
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
    const pages = ownPagesOfGroup(view, entry.navigationId);
    const only =
      pages.length === 0 &&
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
      .concat(pages.map((page) => ownPageItem(view, page)))
      .join('');
    const shows =
      current || pages.some(({ pageId }) => shownOwnPage.get(view) === pageId);
    return `<li class="navigation-node navigation-node--group"><details class="navigation-group"${shows ? ' data-current="true"' : ''}><summary><span class="nav-icon" aria-hidden="true">${declaredIcon(entry.icon) ?? NAVIGATION_ICONS.group}</span><span class="nav-text"><span class="nav-group-label">${escapeHtml(entry.label)}</span>${destination && destination !== entry.label ? `<small>${escapeHtml(destination)}</small>` : ''}</span><span class="nav-arrow" aria-hidden="true">›</span></summary><ul class="navigation-children">${items}</ul></details></li>`;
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
  return `<ul class="navigation-tree">${ownPagesOnTop(view, tree)
    .map((page) => ownPageItem(view, page))
    .join('')}${tree.map(item).join('')}</ul>${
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

const styles = `${DESIGN_TOKENS}${LEDGER_STYLES}${WORKFLOW_PICTURE_STYLES}`;
const timelineStylesheetHref = registerStaticAsset(
  'resource-timeline',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(RESOURCE_TIMELINE_STYLES, 'utf8'),
  true,
);
const drawingStylesheetHref = registerStaticAsset(
  'drawing',
  'css',
  'text/css; charset=utf-8',
  Buffer.from(DRAWING_STYLES, 'utf8'),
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
  if (!launcher || drawnAs()) return;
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

/** FIND-AND-NOTICE-1: the first list of each source whose rows call for whoever
 * looks, if it is theirs to open. */
const callingLists = (
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
): readonly CompiledSurfaceDefinition[] => {
  const found = new Map<string, CompiledSurfaceDefinition>();
  for (const surface of surfaces) {
    const source =
      surface.lifecycle === 'retired'
        ? undefined
        : sourceOfList(view, surface.list);
    if (
      source?.calls &&
      !found.has(source.sourceId) &&
      !loadedShellMenus.get(view)?.closedLists.has(surface.surfaceId)
    )
      found.set(source.sourceId, surface);
  }
  return [...found.values()];
};
/** How many rows each of them has, read once for each request. */
const loadedShellCalls = new WeakMap<
  object,
  ReadonlyMap<string, SourceCount>
>();
/** The longest any page waits for that number. Without it the way to the list
 * stands alone. */
const SHELL_CALLS_MS = 1_000;
async function loadShellCalls(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  queryGateway: SemanticQueryGateway,
  company: string | null,
  now: Date,
): Promise<void> {
  if (!company || loadedShellCalls.has(view) || drawnAs()) return;
  const counts = new Map<string, SourceCount>();
  await Promise.all(
    callingLists(view, surfaces).map(async (surface) => {
      const counted = await countShellCall(
        view,
        surface,
        queryGateway,
        company,
        now,
      );
      if (counted) counts.set(surface.surfaceId, counted);
    }),
  );
  loadedShellCalls.set(view, counts);
}
async function countShellCall(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  queryGateway: SemanticQueryGateway,
  company: string,
  now: Date,
): Promise<SourceCount | null> {
  const source = sourceOfList(view, surface.list);
  if (!surface.list || !source) return null;
  const { query } = readCompiledSurfaceDataBinding(view, surface);
  const scope = query.legalEntityScope;
  if (!scope) return null;
  const { list } = surface;
  const state = readDeclaredListState(list, new URL('http://shell.local'));
  const narrowed = list.views.find(
    ({ viewId }) => viewId === state.viewId,
  )?.conditions;
  try {
    // A list that opens on some of its rows is asked for those: which they are
    // is known by the rows alone. Any other is a plain count.
    const counted = narrowed
      ? await withinTime(SHELL_CALLS_MS, async () => {
          const coverage = await loadDeclaredListCounts(
            view,
            queryGateway,
            query.queryId,
            declaredListArguments(list, state, {
              mode: 'count',
              now,
              queryId: query.queryId,
              scopeArguments: { [scope.operand.parameterId]: company },
            }),
          );
          return (
            coverage && {
              count: coverage.totalCount,
              whole: !coverage.partly && !coverage.unread?.length,
            }
          );
        })
      : await queryGateway.countSource(
          view,
          source.sourceId,
          company,
          SHELL_CALLS_MS,
        );
    return counted ?? null;
  } catch {
    // The way to the list stays, without a number.
    return null;
  }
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
  await loadShellCalls(
    view,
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
  /** SOURCES-MORE-1: a company can make a list over an engine's rows here. */
  readonly listsAreMade: boolean;
  /** PAGES-1: the company's own pages this person finds in the menu. */
  readonly ownPages: readonly OwnPage[];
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
    | 'dailyStock'
    | 'heldRoles'
    | 'listsAreMade'
    | 'ownResult'
    | 'queryGateway'
    | 'taxReport'
    | 'taxSettings'
  >,
): Promise<void> {
  // PAGES-1: a piece and a page in a frame have no menu.
  if (loadedShellMenus.has(view) || drawnAs()) return;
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
    listsAreMade: gateways.listsAreMade === true,
    ownPages: await ownPagesInMenu(view, gateways),
  });
  await loadSidePanel(view, gateways);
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

/** CHAT-BLOCK-1: the type whose records a page of the release shows. */
export function typeOfPage(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaceId: string,
): string | undefined {
  const surface = readCompiledSurfaceManifest(view).surfaces.find(
    (one) => one.surfaceId === surfaceId,
  );
  return (surface && surfaceSourceEntityId(view, surface)) ?? undefined;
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
  // A role's page says its company itself.
  const named = own ? null : url().searchParams.get('company');
  if (named) {
    const found = (await openAccountsCompanies(view, queryGateway)).find(
      ({ recordId }) => recordId === named,
    );
    return found ? { companyId: found.recordId, label: found.label } : null;
  }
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
        !(await mayOpenList(view, queryGateway, own, companyId))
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

function askedControl(field: AskedField, submission: AskedSubmission): string {
  const { ask, choices } = field;
  const value = askedAnswer(field, submission);
  const name = ` name="${escapeHtml(askedName(field))}"`;
  const offered =
    ask.type === 'yesNo'
      ? [
          { id: 'yes', label: 'Yes' },
          { id: 'no', label: 'No' },
        ]
      : choices;
  if (offered)
    return `<select${name}><option value=""></option>${offered.map(({ id, label }) => `<option value="${escapeHtml(id)}"${id === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('')}</select>`;
  return `<input${name} type="${ask.type === 'day' ? 'date' : 'text'}" value="${escapeHtml(value)}" autocomplete="off">`;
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
    )}<div class="form-fields">${fields.map((field) => `<div class="form-field"><label><span>${escapeHtml(field.ask.label)}</span>${askedControl(field, submission)}</label></div>`).join('')}</div><button class="primary-action" type="submit">Review ${escapeHtml(operation.label)}</button><a class="secondary-action" href="${escapeHtml(action)}">Back to record</a></form>`;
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
/** What is asked on a page of its own before the yes to an action. */
const questionBeforeYes = (mark: string, label: string, asks: string) =>
  `<main ${mark}><h1>${escapeHtml(label)}</h1>${asks}</main>`;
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
  return questionBeforeYes(
    'data-billed-rest',
    label,
    `<p>${escapeHtml(BILLED_STANDS.rest(rest.lines))}</p><p>Bill the rest first, or say why it never will be. The reason is kept with your name.</p><form method="post" action="${escapeHtml(pathname + search)}">${kept}<input type="hidden" name="${REST_SEEN_FIELD}" value="${escapeHtml(rest.seen)}"><label class="field">${escapeHtml(BILLED_STANDS.restAsk)}<input type="text" name="${REST_REASON_FIELD}" maxlength="${String(REST_REASON_LENGTH)}" required value="${escapeHtml(submission[REST_REASON_FIELD] ?? '')}"></label><button type="submit">Go on</button></form>`,
  );
}

/** OUTSIDE-1-A4: the words an action asks a person to agree to, before its yes.
 * Every box is empty, also when the page is shown again. */
export function wordsQuestion(
  label: string,
  submission: Readonly<Record<string, string>>,
  requestUrl: string,
  { words, changed }: NonNullable<ReturnType<typeof wordsStillToRead>>,
): string {
  const { pathname, search } = new URL(
    requestUrl,
    'http://surface-runtime.local',
  );
  const action = escapeHtml(pathname + search);
  const kept = Object.entries(submission)
    .filter(
      ([name]) =>
        !isWordsTick(name) &&
        name !== 'confirmationGrant' &&
        name !== 'confirmed',
    )
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  return questionBeforeYes(
    'class="standalone__card" data-words-asked',
    label,
    `${changed ? '<p role="alert">The words were changed since you read them. Nothing was agreed to and nothing was changed. These are the new ones.</p>' : ''}<p>Read this first. Your name, the time and these very words are kept with the record.</p><form method="post" action="${action}">${kept}${words
      .map(
        ({ digest, title, text }) =>
          `<section aria-labelledby="words_${digest}"><h2 id="words_${digest}">${escapeHtml(title)}</h2><p class="work-log-body">${escapeHtml(text)}</p><label><input type="checkbox" name="agree_${digest}" value="yes" required> I agree to “${escapeHtml(title)}”</label></section>`,
      )
      .join(
        '',
      )}<button class="primary-action" type="submit">Go on</button> <a class="secondary-action" href="${action}">Back to the record</a></form>`,
  );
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

/** The number of an issued record and the ID of its party, through the reader's
 * own right, or null. */
async function issuedAs(
  view: RuntimeViewContract.RequestRuntimeView,
  gateways: Pick<SurfaceRuntimeGateways, 'queryGateway'>,
  entityId: string,
  recordId: string,
  company: string,
): Promise<{
  readonly number: string | null;
  readonly party: {
    readonly relationId: string;
    readonly recordId: string;
  } | null;
} | null> {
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
    const { numberFieldId, counterpartyRelationId: relationId } = binding.item;
    const record = await gateways.queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: read.queryId,
        arguments: {
          recordId,
          relationTargets: [relationId],
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      })
      .then((result) => result.records[0])
      .catch(() => undefined);
    if (!record) return null;
    const number = record.values[numberFieldId];
    const party = record.relationLabels?.[relationId]?.recordId;
    return {
      number: typeof number === 'string' && number ? number : null,
      party: party ? { relationId, recordId: party } : null,
    };
  }
  return null;
}
const issuedNumber = async (...at: Parameters<typeof issuedAs>) =>
  (await issuedAs(...at))?.number ?? null;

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
  const { sources: declared, body } = sourcesFor(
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
    extra: Record<string, string | readonly string[]> = {},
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
  // ROUTES-3B: a role that books what a link of the record names.
  const links = d.b.operation === 'hold' ? (d.b.links ?? []) : [];
  const owner = await get(
    body.getQueryId,
    links.length
      ? { relationTargets: links.map(({ relationId }) => relationId) }
      : {},
  );
  const named = new Map(
    links.map(({ slotId, relationId }) => [
      slotId,
      owner.relationLabels?.[relationId]?.recordId ?? null,
    ]),
  );
  const sources = declared.filter(
    ({ slotId }) =>
      named.get(slotId) !== null ||
      !links.some((one) => one.slotId === slotId && one.mayBeEmpty),
  );
  const title = d.op.label ?? 'Reserve resources';
  // Said before anyone fills in times: a link that has to be filled is empty.
  // One that leads where the person may not look is left to the writer.
  const unnamed = declared.filter(({ slotId }) =>
    links.some((one) => {
      const says = owner.relationLabels?.[one.relationId];
      return (
        one.slotId === slotId &&
        !one.mayBeEmpty &&
        says?.recordId === null &&
        says.label === null
      );
    }),
  );
  if (unnamed.length && !s.confirmationGrant)
    return {
      title,
      html: `<p role="alert">${escapeHtml(`This ${label} does not say yet what to book for ${unnamed.map(({ roleLabel }) => roleLabel).join(', ')}. Fill that in on the ${label} first, then come back.`)}</p>`,
    };
  const base = setHidden('bookingSet', d.op.operationId);
  let message = '',
    review = '';
  if (s.confirmationGrant && s.prepared && s.idempotencyKey) {
    const args = exactSetInput(d.b.operation).parse(JSON.parse(s.prepared));
    // BOOKING-SLOT-UI-3: a member's state limit refuses the set in plain
    // words, naming the member's role and its allowed states (never the root's).
    const limitRefusal = (error: unknown) => {
      const code = refusalCode(error, 'booking');
      if (code !== 'booking.ownerStateNotAllowed') {
        // ROUTES-3B: any other reason that has words is said in them.
        const said =
          code &&
          bookingRefusal(
            code,
            d.b.operation,
            {
              unit: 'One of them',
              owner: label,
              role: title,
              zone: null,
              pinnedDeadline: null,
              verb: bookingVerb(d.b.operation),
            },
            Date.now(),
          );
        if (!said) throw error;
        return said.sentence;
      }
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
          {
            hold: 'held',
            confirm: 'confirmed',
            cancel: 'cancelled',
            changeInterval: 'booked for the new times',
          }[d.b.operation] +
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
      const link = named.get(source.slotId) ?? null;
      const resource = member?.resourceId ?? link ?? s['resource' + i];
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
        member || link
          ? { ids: [member?.resourceId ?? link!] }
          : cursor
            ? { cursor }
            : {},
      );
      if (page?.restart && !link) page = await ask({});
      if (
        !page ||
        (member &&
          !page.resources.some((r) => r.recordId === member.resourceId))
      )
        throw new Error('Resource details are unavailable.');
      if (
        resource &&
        !member &&
        !link &&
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
  const times = d.b.operation === 'changeInterval';
  /** The time it is booked for now, as the company's clock says it. */
  const booked = (member: SavedBooking | undefined, end: 'start' | 'end') => {
    if (!member || !times) return undefined;
    const at = dateTimeWriteAt(
      new Date(member.agreed[end]).toISOString(),
      first.zone,
    );
    return {
      civil: at.civil.replace(/(?::00)?\.000$/u, ''),
      offset: String(at.offsetSeconds),
    };
  };
  const list = pages
    .map(({ source, page, member, resource, cursor }, i) => {
      if (member && !times)
        return `<li>${escapeHtml(source.roleLabel)} · ${escapeHtml(page.resources[0]?.label ?? 'Resource')} · ${escapeHtml(member.agreed.start)} – ${escapeHtml(member.agreed.end)} · ${escapeHtml(member.state)}</li>`;
      return `<fieldset><legend>${escapeHtml(source.roleLabel)}</legend>${member ? `<p>${escapeHtml(page.resources[0]?.label ?? 'Resource')} · ${escapeHtml(member.agreed.start)} – ${escapeHtml(member.agreed.end)}</p>` : `<label>Resource <select name="resource${i}" required><option value="">Choose a resource</option>${page.resources.map((r) => `<option value="${escapeHtml(r.recordId)}"${resource === r.recordId ? ' selected' : ''}>${escapeHtml(r.label ?? r.recordId)}</option>`).join('')}</select></label>`}${cursor ? setHidden('page' + i, cursor) : ''}${page.cursor ? '<button formnovalidate name="more' + i + '" value="' + escapeHtml(page.cursor) + '">More resources</button>' : ''}${(
        ['start', 'end'] as const
      )
        .map((key) => {
          // No default hours: the first position's entry prefills the others.
          const value =
            s[key + i] ??
            booked(member, key)?.civil ??
            (i > 0 ? s[key + '0'] : undefined) ??
            '';
          const offset =
            s[key + 'Offset' + i] ??
            (s[key + i] === undefined
              ? booked(member, key)?.offset
              : undefined);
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
          const known = member && {
            ...ownerInput,
            bookingId: member.bookingId,
            bookingRevision: member.revision,
          };
          if (known && !times) return known;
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
          const agreed = {
            interval: {
              kind: 'time' as const,
              start: s['start' + i],
              end: s['end' + i],
              startOffsetSeconds: start.offsetSeconds,
              endOffsetSeconds: end.offsetSeconds,
            },
            reviewed: { start: start.instant, end: end.instant },
          };
          // What is free is asked by the writer, without its own old times.
          if (known) return { ...known, ...agreed };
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
            ...agreed,
          };
        }),
      );
      const follows = times
        ? datesFollow(
            view,
            entity,
            owner.values,
            pages.flatMap(({ source, member }, i) =>
              member
                ? [
                    {
                      slotId: source.slotId,
                      now: member.agreed,
                      next: (members[i] as { reviewed: typeof member.agreed })
                        .reviewed,
                    },
                  ]
                : [],
            ),
          )
        : undefined;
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
          : exactSetInput(d.b.operation).parse({
              companyId: company,
              groupId: s.groupId,
              members,
              ...(follows === undefined ? {} : { ownerDates: follows }),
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
        'interval' in args.members[0]!
          ? '<ul>' +
            (args as ReturnType<typeof ExactSetHoldInput.parse>).members
              .map(
                (m, i) =>
                  '<li>' +
                  escapeHtml(pages[i]!.source.roleLabel) +
                  ' · ' +
                  escapeHtml(
                    pages[i]!.page.resources.find(
                      (r) => r.recordId === pages[i]!.resource,
                    )?.label ?? 'Resource',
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
            '</ul>' +
            (follows === undefined
              ? ''
              : `<p>${escapeHtml(follows ? `The own dates of this ${label} change with it.` : `The own dates of this ${label} stay as they are.`)}</p>`)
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
export function renderSignaturesSection(
  signatures: RecordSignatures,
  target: { surfaceId: string; recordId: string; companyId: string },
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
