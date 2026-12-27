import { moveParameters, type ProposedDates } from './timeline-chart.js';
import {
  taxReasonRows,
  type TaxReasons,
} from '../../../packages/canonical-model/src/tax-answer-words.js';
import { NOT_SHOWN_FOR_ROLE } from '../../../packages/canonical-model/src/role-reads.js';
import {
  LEAVE_EMPTY,
  mayLeaveEmpty,
  startsAsNote,
  suggestedFrom,
  SUGGESTION_SEEN,
} from './starting-value-words.js';
import {
  COST_PLAN_HEADS,
  costPlanWords,
  type ClockedHours,
} from '../../../packages/canonical-model/src/cost-plan.js';
import { finishStandingWords } from '../../../packages/canonical-model/src/stock-finish.js';
import {
  journalReversalWords,
  reversalsWaitingWords,
  type JournalReversalPanel,
  type ReversalsWaiting,
} from './journal-reversal.js';
import {
  draftValues,
  emailOutcome,
  reminderValues,
  type EmailDraft,
  type ReminderRow,
} from './document-email.js';
import {
  DOCUMENT_EMAIL_LABEL,
  EMAIL_ADDRESS_MAXIMUM,
  EMAIL_SUBJECT_MAXIMUM,
  EMAIL_WORDS_MAXIMUM,
  type DocumentEmailArguments,
  type DocumentEmailRecord,
} from '../../../packages/canonical-model/src/document-email.js';
import type { MailSender } from '../../../packages/runtime/src/mail-sender.js';
import {
  hasWords,
  waitingWords,
  whoHasWords,
  type HasNowLine,
  type HasNowPanel,
} from '../../../packages/canonical-model/src/has-now-words.js';
import {
  kindShortRest,
  kindShortTitle,
  kindShortWords,
  type KindShortPanel,
} from '../../../packages/canonical-model/src/kind-short-words.js';
import type { BillStage } from '../../../packages/canonical-model/src/bill-stages.js';
import {
  BILL_STAGES_HINT,
  billStagesSentence,
  PLANNED_STAGES,
  stageIdsOf,
} from '../../../packages/customization/src/bill-stage-words.js';
import type { CreditsWaiting } from '../../../packages/canonical-model/src/credits-waiting.js';
import type {
  RecordAdditionOffers,
  RecordAdditions,
  StaffRecordAdditions,
} from '../../../packages/customization/src/record-additions.js';
import type {
  StatementEdition,
  StatementReview,
  StatementSelection,
} from '../../../packages/runtime/src/document-gateway.js';
import type { OpenItemAccountsResult } from '../../../packages/canonical-model/src/open-item-detail.js';
import type { BookedStock } from '../../../packages/canonical-model/src/booked-stock.js';
import type {
  DueAnswer,
  DueRow,
} from '../../../packages/canonical-model/src/due-again.js';
import { dueAgainOf } from '../../../packages/canonical-model/src/due-again.js';
import type {
  LateAnswer,
  LateRow,
} from '../../../packages/canonical-model/src/step-deadline.js';
import { LATE_PARAMETER, LATE_REFUSALS, lateWords } from './step-late.js';
import {
  accountOf,
  answerWords,
  claimsBack,
  customerName,
  daysWords,
  placeName,
  proofDays,
  PROOF_WORDS,
  stillMissing,
  taxHref,
  taxName,
  TAX_PARAMETER,
  TAX_TITLE,
  TAX_WORDS,
  USE_WORDS,
  versionWords,
  whenWords,
  whoWords,
  type DraftProof,
  type TaxForm,
  type TaxPage,
  type TaxUse,
} from './tax-settings.js';
import {
  dueHref,
  DUE_PARAMETER,
  DUE_REFUSALS,
  DUE_SHOWS,
  dueWords,
  type DueAsk,
} from './due-again.js';
import {
  boundCompanyBudget,
  type BoundCompanyBudget,
} from '../../../packages/canonical-model/src/company-budget.js';
import {
  chartGroup,
  type ChartGrid,
  type ChartPoint,
  type ReportChart,
} from '../../../packages/runtime/src/report-chart.js';
import {
  barsAt,
  LINE_BOX,
  lineAt,
  namedPoints,
} from './report-chart-geometry.js';
import {
  budgetPasteHref,
  MOST_PASTED_LETTERS,
  type BudgetPasteAsk,
  type PastedBudget,
} from './budget-paste.js';
import type { RecordChanges } from '../../../packages/canonical-model/src/change-history.js';
import { CHANGES_PARAMETER, changeWords } from './record-changes.js';
import { slotExchangeSentence } from '../../../packages/customization/src/booking-slot-exchange.js';
import {
  bookedStockWords,
  unitNumberField,
  unitNumberNote,
} from './booked-stock.js';
import {
  hasOneMargin,
  invoicedWords,
  linkedFiguresWords,
  marginColumns,
  marginWords,
  partsForWords,
  takenForWords,
  type PartsForWords,
  type MarginParts,
  type RaisedFromRecords,
} from './record-invoiced.js';
import { orderedWords } from './record-ordered.js';
import type { LinkedFigures } from '../../../packages/canonical-model/src/record-linked-figures.js';
import {
  PART_RETURNS_SENTENCE,
  type LineStockFigures,
  type SlipStockFigures,
} from '../../../packages/canonical-model/src/line-stock.js';
import {
  heldInPartSentence,
  type ArrivalGiven,
  type HeldInPart,
  type OrderPurposes,
  type RecordSupply,
} from '../../../packages/canonical-model/src/ordered-for.js';
import {
  count,
  givenIntro,
  givenSince,
  givenWhat,
  ORDER_FOR,
  orderForValue,
  purposeName,
  purposeWords,
  SUPPLY_COLUMNS,
  supplyWords,
} from './ordered-for.js';
import {
  STILL_TO_COME,
  STILL_TO_COME_SEEN,
  type StillToComeQuestion,
} from './still-to-come.js';
import {
  linePositionWords,
  returnCreditWords,
  slipPositionWords,
  type LinePositionWords,
} from './line-position.js';
import type { RecordOrdered } from '../../../packages/canonical-model/src/ordered-cost.js';
import type { RecordInvoiced } from '../../../packages/canonical-model/src/record-invoiced.js';
import { DEFAULT_AGE_BANDS } from '../../../packages/canonical-model/src/grouped-aggregate-v2.js';
import {
  recordedBy,
  renderSendingFilter,
  withSentColumn,
  type ListSending,
} from './document-send.js';
import type { ContactRecordEvent } from '../../../packages/runtime/src/document-gateway.js';
import type { RecordInquirySection } from './record-inquiries.js';
import type { RecordInquiry } from '../../../packages/runtime/src/record-inquiry.js';
import {
  DEFAULT_AGEING_DAYS,
  type AgeingRow,
  type LedgerAgreement,
  type OpenAccountsAnswer,
  type OpenItemStatement,
} from '../../../packages/canonical-model/src/open-item-history.js';
import {
  mergeDay,
  mergeEffects,
  mergeReason,
  RECORD_MERGE_GUARDS,
  RECORD_MERGE_REFUSALS,
  recordMergeHref,
  type MergeSide,
  type RecordMergeAnswer,
  type RecordMergeAsk,
  type RecordMergeStanding,
} from './record-merge.js';
import {
  LINE_MOVE_REFUSALS,
  lineMoveEffects,
  lineMoveHref,
  type LineMoveAnswer,
  type LineMoveAsk,
} from './line-cost-move.js';
import {
  calledByNumber,
  labelOrName,
} from '../../../packages/canonical-model/src/called-by-number.js';
import {
  AFTER_NEWER_WORDS,
  giveNumbersHref,
  givenWords,
  leftOutWords,
  offerWords,
  records as recordsWord,
  sumFields,
  type GiveNumbersAsk,
  type NumberingDone,
  type NumberingOfferNow,
  type NumberingSum,
} from './give-numbers.js';
import {
  currencyName,
  groupedAmount,
  OPEN_ACCOUNTS_PARAMETER,
  OPEN_ACCOUNTS_REFUSALS,
  OPEN_ACCOUNTS_WORDS,
  openAccountsHref,
  zeroAmount,
  type OpenAccounts,
  type OpenAccountsAsk,
} from './open-accounts.js';
import {
  bareNote,
  brokenSentence,
  earlyNote,
  leftOverSentence,
  madeAt,
  narrowSentence,
  openedNote,
  originWords,
  TAX_ACCOUNT_COLUMNS,
  TAX_COLUMNS,
  TAX_COUNTING,
  TAX_FIGURE_WORDS,
  TAX_HAND_NOTE,
  TAX_REPORT_PARAMETER,
  TAX_REPORT_REFUSALS,
  TAX_REPORT_TITLE,
  TAX_SALES_ROWS,
  taxReportName,
  taxReportHref,
  unpostedWords,
  type TaxReport,
  type TaxReportAnswer,
  type TaxReportAsk,
  TIE_WARNING,
} from './tax-report.js';
import { calendarRecordDates } from '../../../packages/runtime/src/calendar-window.js';
import type { ImportTaskState } from '../../../packages/runtime/src/record-import.js';
import { MAX_BOOKING_BACKDATE_DAYS } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import type { ReleasedRecordImport } from '../../../packages/canonical-model/src/schemas.js';
import { PRICE_DIFFERENCE_ROLE } from '../../../packages/canonical-model/src/open-item-returned-goods.js';
import {
  STAFF_FIELD_TYPES,
  STAFF_LINE_VALUE_TYPES,
  STAFF_LINE_FORMATS,
  type StaffLineValueType,
  type StaffLineColumn,
  type StaffStockPlan,
  distinctStaffReferences,
  STAFF_CREDIT_ROLES,
  CREDIT_INVOICE_LINES,
  staffCreditRoleLabel,
  type ChargeSourceValues,
  type StaffLineReference,
  type StaffInvoiceReceipt,
  takesStaffStock,
} from '../../../packages/canonical-model/src/record-members.js';
import type { ReturnCreditOffer } from '../../../packages/canonical-model/src/return-credit.js';
import {
  RETURN_CREDIT_LABEL,
  RETURN_CREDIT_SENTENCE,
} from '../../../packages/customization/src/return-credit-draft.js';
import {
  RECOMMENDED_TIME_CLOCK_RULES,
  timeClockRulesSentence,
} from '../../../packages/customization/src/time-clock.js';
import { savedChargeDifferences } from './saved-charge-differences.js';
import { LONG_TEXT_MAXIMUM_LENGTH } from '../../../packages/canonical-model/src/logical-field.js';
import {
  effectiveMeasures,
  filterParameterId,
  reportColumnFor,
  type RegisteredReport,
} from '../../../packages/canonical-model/src/declared-report.js';
import type { GroupedCell, GroupedRow } from '@north-star/canonical-model';
import {
  displayGroupKey,
  partitionLabel,
  type ReportPage,
  type ReportResult,
  reportHash,
  REPORT_READER_POLICY,
} from '../../../packages/runtime/src/declared-report.js';
import { dateTimeZones } from './date-time-zones.js';
import { addressEditor } from './address-context.js';
import { dateTimeBindings } from './date-time-field.js';
import {
  isViewerBoundView,
  linkedFilterWords,
  isViewerOperand,
  SavedDateTimeSchema,
  formatRecordZone,
  offsetLabel,
  type DateTimeBinding,
} from '@north-star/canonical-model';
import {
  AddressInputSchema,
  SavedAddressSchema,
} from '@north-star/canonical-model';
import type { LayoutBody } from '@north-star/canonical-model';
import { STORED_CURRENCY_CODES } from '@north-star/canonical-model';
import { DocumentsProjectionSchema } from '../../../packages/canonical-model/src/schemas.js';
import {
  compositionNextStep,
  renderCompositionAlerts,
  renderCompositionFields,
  renderCompositionActions,
  renderCompositionMenu,
  renderCompositionChildren,
  renderCompositionHeader,
  renderCompositionProgression,
  displayFieldValue,
  resourceLabel,
  isQuietFigure,
  logicalSuffix,
  showAllFields,
  fillableFieldIds,
  renderFillButton,
  type CompositionData,
} from './surface-composition.js';
/** LINE-HOST-1: the record's form says it too, through this registry. */
export { lineRemovalWords } from './surface-composition.js';
import {
  isRecordLine,
  lineRemovalWords,
  type LineRecord,
} from './surface-composition.js';
import { randomUUID } from 'node:crypto';

import {
  atEndNote,
  type ChargeSoFar,
  type ChargesSoFar,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import { evaluateRegisteredOperationPrecondition } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  type SemanticAggregateResultEnvelope,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  encodeSharedListCursor,
  SHARED_LIST_QUERY_VERSION,
} from '../../../packages/runtime/src/list-behavior/index.js';

import { compactCardFacts } from './compact-card.js';
import {
  type CreditFreed,
  BILL_AGAIN_LABEL,
  isLetGo,
  VOID_AGAIN_LABEL,
  VOID_REASON_MAXIMUM,
  type LetGo,
  type VoidAgain,
  type VoidSaid,
} from '../../../packages/canonical-model/src/open-item-void.js';
import type { VoidDue } from './void-asks.js';
import { escapeHtml, shortIdentity } from './html.js';
import {
  pageLook,
  rowButtonsHtml,
  toneMark,
  tonePill as partTonePill,
  type PageLook,
  type RowButton,
} from './page-look.js';
import { placeChangeOf } from './place-change.js';
import {
  amountText as voidAmountText,
  byWhom,
  totalOf as voidTotalOf,
  VOID_AGAIN_FIELD,
  VOID_REASON_FIELD,
  voidSaidWords,
} from './void-asks.js';
import { pressNotesHtml, type PressNotes } from './press-notes.js';
import { renderFilesFields } from './files-fields.js';
import {
  presentRow,
  type AppliedTone,
} from '../../../packages/canonical-model/src/surface-presentation.js';
import type { CompiledPresentation } from '../../../packages/canonical-model/src/schemas.js';
import {
  renderReceivingNavigation,
  type ReceivingNavigation,
} from './receiving-section.js';
import { sharedListView } from './list-runtime.js';
import {
  renderLauncherAction,
  renderLauncherScan,
  renderLauncherTiles,
  type LauncherRenderData,
  renderQueuePreview,
  type FirstPageShown,
} from './surface-launcher.js';
import {
  columnNameWithheld,
  declaredCellText,
  groupableColumns,
  declaredListParameters,
  declaredRowAction,
  figureBandLabel,
  orderedColumns,
  orderedFilters,
  orderedViews,
  overdueDays,
  listTones,
  moneyText,
  startOfTodayUtc,
  type DeclaredListColumn,
  type DeclaredListRowAction,
  type DeclaredListState,
  type FieldPresenter,
} from './list-declaration.js';
import { NAME_NOT_SHOWN } from './withheld-names.js';
import { LINE_STOCK_SENTENCES } from '../../../packages/customization/src/apply/line-stock.js';
import { PUT_BACK_ACCOUNTS_CAUTION } from '../../../packages/customization/src/existing-record-cautions.js';
import type { SurfaceList } from '../../../packages/canonical-model/src/index.js';
import type { SharedListCoverage } from '../../../packages/runtime/src/list-behavior/index.js';
import type { QueryDiagnosticCode } from './message-catalog.js';
import {
  messageAttributes,
  diagnosticEyebrow,
  messageBody,
  type SurfaceMessageRef,
} from './message-render.js';
import {
  formFieldIds,
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
  type CompiledNavigationEntry,
  type RecordEdit,
} from './surface-contract.js';
import type {
  CompiledFieldOption,
  CompiledSurfaceDefinition,
  CompiledSurfaceField,
  CompiledSurfaceInputField,
  CompiledSurfaceOperationBinding,
  CompiledSurfaceRelationInput,
  CompiledSurfaceSlot,
  EntityRelationAuthority,
  SurfaceOperationIntent,
} from './surface-contract.js';
import type { StaffRefundScreen } from './staff-refund-screen.js';
import type { StarterNames } from '@north-star/customization';
import type { StarterRequest, StarterScreen } from './starter-screen.js';
import {
  SHARED_NAMES_PAGE_SIZE,
  type SharedNamesPage,
} from './shared-names-page.js';
import type { StaffRoleScreen } from './staff-role-screen.js';
import {
  LINE_CREDIT_LEFT_OUT,
  ONE_ACCOUNT_FOR_ALL,
  ONE_ACCOUNT_LOWERED,
  OWNER_BUILT_BESIDE_BOX,
  ONE_PERSON_ONE_STEP_WORDS,
  SHARED_NAMES_LABEL,
  ROLE_CHOICES_BESIDE,
  ROLE_CHOICES_CLOSED,
  ROLE_CHOICE_LABELS,
  ROLE_CHOICE_ORDER,
} from '@north-star/customization';
import {
  STAFF_APPROVAL_CURRENCIES,
  STAFF_APPROVAL_LIMITS,
  STAFF_APPROVAL_OWNER,
  STAFF_APPROVAL_STAGES,
  type StaffApprovalChoice,
  type StaffApprovalScreen,
} from './staff-approval-screen.js';
import {
  invoiceKey,
  alsoControl,
  EACH_PERIOD_CONTROL,
  PERCENTAGE_CONTROLS,
  EARLY_START_CONTROL,
  FILL_GAPS_CONTROL,
  PRICED_BY_CONTROL,
  staffDesignControls,
  type StaffDesignOffers,
  type StaffDesignScreen,
} from './staff-design-screen.js';
import { contractFields } from './staff-contract-fields.js';
import {
  BOOKED_STAGES,
  EARLY_RETURNS,
  EARLY_RETURN_WORDS,
  PRICE_CURRENCIES,
  PRICE_SCHEDULES,
  PRICE_SCHEDULE_WORDS,
  PRICE_UNITS,
  PRICE_UNIT_WORDS,
  REPEATING_PRICE_WORDS,
  TIME_PRICE_UNITS,
} from '../../../packages/customization/src/booked-record-draft.js';
import {
  CALENDAR_MONTH_WORDS,
  CALENDAR_PRICE_WORDS,
  EACH_PERIOD_WORDS,
  PRICE_LENGTH_WORDS,
  PERCENTAGES_WORDS,
  PRICE_REACHED_WORDS,
  PRICING_WINDOW_WORDS,
} from '../../../packages/customization/src/pricing-window-words.js';
import {
  EARLY_STARTS,
  EARLY_START_WORDS,
} from '../../../packages/customization/src/early-start-words.js';
import {
  GAPS_WORDS,
  PRICED_BY_ORDER,
} from '../../../packages/customization/src/priced-by-words.js';
import { postingRoleLabel } from '../../../packages/customization/src/open-item-posting.js';

export interface SurfaceRelationPickerOption {
  readonly label: string;
  readonly recordId: string;
}

export interface SurfaceRelationPicker {
  readonly options: readonly SurfaceRelationPickerOption[];
  readonly relationId: string;
  readonly required: boolean;
  /** READ-SCOPE-1: chosen when the form opens; the person may change it. */
  readonly startsAs?: string;
}

export type SurfaceRelationPickerState =
  | {
      readonly pickers: readonly SurfaceRelationPicker[];
      readonly status: 'ready';
    }
  | { readonly relationId: string; readonly status: 'refused' }
  | { readonly status: 'unavailable' };

/**
 * The records a Record form's reference field may hold, read through the
 * declared list query for this request; `unavailable` when that read failed,
 * so the field keeps its plain control and the stored id is never lost.
 */
export type SurfaceFormReferenceChoices =
  | {
      readonly options: readonly SurfaceRelationPickerOption[];
      readonly status: 'ready';
    }
  | { readonly status: 'unavailable' };

export interface SurfaceComponentContext {
  readonly data?: SurfaceDataRenderState;
  readonly feedback?: SurfaceOperationFeedback | null;
  /** A Record form's reference choices, by the field they choose. */
  readonly formReferences?: Readonly<
    Record<string, SurfaceFormReferenceChoices>
  >;
  readonly workingCompany?: {
    readonly parameterId: string;
    readonly recordId: string;
  };
  readonly legalEntitySelection?: readonly string[];
  readonly operations?: readonly CompiledSurfaceOperationBinding[];
  readonly queryParameterValues?: Readonly<Record<string, string>>;
  readonly relationInputs?: EntityRelationAuthority;
  readonly relationPickers?: SurfaceRelationPickerState;
  readonly slot: CompiledSurfaceSlot;
  readonly surface: CompiledSurfaceDefinition;
  readonly surfaces?: readonly CompiledSurfaceDefinition[];
  readonly view: RuntimeViewContract.RequestRuntimeView;
}

export const SURFACE_SLOT_RESOLUTION_STATES = Object.freeze([
  'pending',
  'ready',
  'empty',
  'failed',
] as const);

export type SurfaceSlotResolutionState =
  (typeof SURFACE_SLOT_RESOLUTION_STATES)[number];

export interface SurfaceComponentRenderResult {
  readonly code?: 'COMPONENT_RENDER_FAILED' | 'UNSUPPORTED_COMPONENT';
  readonly html: string;
  readonly state: SurfaceSlotResolutionState;
}

/**
 * Server counts per saved view, the request's declared List state, and the
 * instant the request's "before today" views were counted at.
 */
export interface DeclaredListRenderData {
  /** SCREENS-UPGRADE-1: the record page's buttons shown on every row. */
  readonly rowButtons?: readonly RowButton[];
  /** SCREENS-UPGRADE-1: the Edit form a row's values are typed for. */
  readonly edit?: RecordEdit | null;
  /** The value that was pressed, and the row just saved. */
  readonly cell?: string | null;
  readonly saved?: string | null;
  readonly counts: Readonly<Record<string, number>>;
  readonly now: Date;
  /**
   * SHARED-LISTS-2: the label queries current policy withheld. Their columns
   * read "not shown to you", and a sort, search or filter by one refuses.
   */
  readonly labelsWithheld?: ReadonlySet<string>;
  /**
   * The progress query current policy withheld from a List whose figures are
   * supplementary: they read "—", and a view that keeps open rows refuses.
   */
  readonly progressWithheld?: string;
  /**
   * The supply query current policy withheld from a List whose supply is
   * supplementary (SUPPLY-WARNINGS): its figures read "—", and a view that
   * keeps covered or short rows refuses.
   */
  readonly supplyWithheld?: string;
  /**
   * RUNNING-CHARGE: each running charge column's read for this page, by
   * column id. A column whose read is absent or withheld is not shown.
   */
  readonly charges?: Readonly<Record<string, ChargesSoFar>>;
  /** TOTALS-SHOWN-1: the totals of the records this page shows. */
  readonly totals?: ListTotals;
  /** MARK-SENT-1: absent on a type whose documents nobody sends. */
  readonly sending?: ListSending;
  readonly state: DeclaredListState;
}

export interface StaffChargeChoice {
  readonly comparison?: {
    readonly orderAccountRelationId: string;
    readonly orderUnitPriceFieldId: string;
  };
  readonly prefix?: string;
  readonly product?: string;
  readonly target: string;
  readonly account: string;
}
export interface StaffChargeTarget extends StaffLineReference {
  readonly comparisons?: readonly (StaffLineReference & {
    readonly account: string;
  })[];
  readonly suppliers?: readonly string[];
  readonly product?: string;
  readonly orderLabel: string;
}

// A choice must identify one readable type in both the picker and the decision.
/** TAKEN-LINE-1: what is still on order, asked beside Confirm of a move that
 * ends the record. Keeping it is chosen beforehand. */
export function renderStillToCome(
  question: StillToComeQuestion | null,
): string {
  if (!question) return '';
  const { choice, stays } = question;
  const kept = stays.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  return choice
    ? `<fieldset data-still-to-come><legend>What is still on order</legend><label><input type="radio" name="${STILL_TO_COME}" value="keep" checked> ${escapeHtml(choice.keep)}</label><label><input type="radio" name="${STILL_TO_COME}" value="off"> ${escapeHtml(choice.off)}</label>${choice.typed ? `<p>${escapeHtml(choice.typed)}</p>` : ''}${kept}<input type="hidden" name="${STILL_TO_COME_SEEN}" value="${escapeHtml(choice.seen)}"></fieldset>`
    : `<section data-still-to-come>${kept}</section>`;
}

export function staffChargeOptions(
  deliveries: readonly StaffChargeTarget[] = [],
  accounts: readonly StaffLineReference[] = [],
) {
  return {
    deliveries: distinctStaffReferences(
      deliveries,
      (choice) => choice.label + ' · ' + choice.orderLabel,
    ).filter((choice) => choice.orderLabel.trim()),
    accounts: deliveries.length ? distinctStaffReferences(accounts) : [],
  };
}

/** UNIT-STOCK-2: the names of a booking that moves stock, as typed. */
export interface StaffBookingChoice {
  readonly record: string;
  readonly itemLink: string;
  readonly homeLink: string;
  readonly outLink: string;
  readonly lateDays?: number;
  /** UNIT-EXCHANGE-1: the booked one can be exchanged for another. */
  readonly exchange?: true;
}
export interface StaffChainChoice {
  readonly target: string;
  readonly nextLabel: string;
}
export interface StaffChainTarget {
  readonly target: string;
  readonly label: string;
  readonly sourceLabel: string;
}
export interface StaffReceiptChoice {
  readonly target: string;
  readonly applicationLabel: string;
  readonly prefix: string;
  /** OWNER-PURCHASE-2: a credit note against this account, not a payment. */
  readonly creditRole?: string;
  /** MONEY-TO-BANK-1: received money that needs no deposit. */
  readonly goesTo?: 'bank';
}
export interface StaffPayableChoice extends Omit<StaffReceiptChoice, 'goesTo'> {
  readonly paymentLabel: string;
  readonly paymentPrefix: string;
  /** FREIGHT-COST-1: costs on these bills can be added to stock. */
  readonly stockCosts?: true;
}
export interface StaffReceiptTarget {
  readonly direction?: 'payable' | 'receivable';
  readonly stock?: boolean;
  /** OWNER-PURCHASE-2: its revenue is recognized over months. */
  readonly recognized?: true;
  /** SUPPLIER-CREDIT-1: its goods can go back and be credited. */
  readonly goods?: true;
  /** CREDIT-LINE-ACCOUNT-1: each of its lines chooses its account. */
  readonly choosesAccount?: true;
  /** BATCH-276: why a credit of it line by line is not open here. */
  readonly lineCreditClosed?: string;
  /** A credit of its lines gives their sales tax back. */
  readonly taxed?: true;
  readonly target: string;
  readonly label: string;
  readonly customerLabel: string;
}

export interface StaffInvoiceChoice {
  readonly label: string;
  readonly amountLabel: string;
  /** BILL-TAKEN-1: the price of one unit; named, bills what was taken. */
  readonly priceLabel?: string;
  readonly prefix: string;
  /** BILL-LINES-STAGE-1: only while the record is in one of these. */
  readonly stages?: readonly string[];
  /** OWNER-REPAIR-1: the customer payment applied to this invoice. */
  readonly receipt?: StaffInvoiceReceipt;
}

export type SurfaceDataRenderState =
  | { readonly status: 'UNBOUND' }
  | {
      readonly aggregate: SemanticAggregateResultEnvelope;
      readonly status: 'AGGREGATE_READY';
    }
  | {
      readonly records: readonly SemanticRecordDto[];
      readonly chargeSources?: ChargeSourceValues;
      readonly linePosition?: readonly LineStockFigures[];
      readonly slipPosition?: SlipStockFigures;
      /** REPAIR-EDGES-1: invoiced from this record; raised from which. */
      readonly invoiced?: RecordInvoiced;
      readonly raisedFrom?: RaisedFromRecords;
      /** LINE-HOST-1: the record this line belongs to. */
      readonly lineOf?: LineRecord;
      /** PART-FOR-JOB-1: ordered for this record; what this order is for. */
      readonly supply?: RecordSupply;
      readonly heldInPart?: readonly HeldInPart[];
      readonly purposes?: OrderPurposes;
      /** WAITING-STOCK-1: held from what this arrival brought. */
      readonly given?: ArrivalGiven;
      /** SIGNIN-CARE-1: the reversal of this journal, still to post. */
      readonly journalReversal?: JournalReversalPanel;
      /** SIGNIN-CARE-1: on a company's page, its journals still to reverse. */
      readonly reversalsWaiting?: ReversalsWaiting;
      /** HAS-NOW-1: who has this record now, and what it still has. */
      readonly hasNow?: HasNowPanel;
      /** KIND-COUNT-1: bookings by kind that can no longer be served. */
      readonly kindShort?: KindShortPanel;
      /** SALES-TAX-T4A: why each line of this bill has its tax code. */
      readonly taxReasons?: TaxReasons;
      /** SALES-TAX-T5: taxes the customer of this draft is not charged. */
      readonly draftProofs?: readonly DraftProof[];
      /** SMALL-GAPS-271: ordered for this record and not billed yet. */
      readonly ordered?: RecordOrdered;
      /** COST-MANY-1: figures of the cost-collecting records linked here. */
      readonly linkedFigures?: LinkedFigures;
      /** SERVICE-DUE-1: what is due on, or about, this record. */
      readonly due?: DueAnswer;
      /** HISTORY-1: the changes of this record and its lines. */
      readonly recordChanges?: RecordChanges | 'withheld';
      readonly allChanges?: true;
      /** SERVICE-DUE-1: what falls due on a booked unit before it is back. */
      readonly dueBooked?: readonly {
        readonly until: string;
        readonly unit: string | null;
        readonly answer: DueAnswer;
      }[];
      /** BOOKED-STOCK-1: what bookings hold of the stock shown here. */
      readonly bookedStock?: BookedStock;
      /** LOT-SERIAL-2: one sentence about this record, shown above its sections. */
      readonly recordNote?: string;
      /** LOT-SERIAL-2: the page of a followed item's numbers. */
      readonly recordNoteHref?: string;
      /** SHOP-STOCK-1: the page of the expiry dates of this item's lots. */
      readonly recordNoteExpiry?: string;
      readonly creditsWaiting?: CreditsWaiting | 'unread';
      readonly customizeHref?: string;
      readonly fieldPreview?: {
        /** SIGNIN-PAGE-1: the whole Customize page is served here. */
        readonly page?: true;
        /** PICK-LIST-1: where the owner says what the pick list is made of. */
        readonly pickChoice?: string | null;
        /** SIGNIN-KEY-1: these choices began as the assistant's. */
        readonly assisted?: true;
        /** AI-NEW-RECORD-1: present where the assistant can be asked. */
        readonly assistant?: {
          readonly request?: string;
          /** The form below holds its choices; nobody has previewed them. */
          readonly proposed?: true;
          readonly refusal?:
            | 'unsupported'
            | 'invalid'
            | 'unavailable'
            | 'noLimit'
            | 'limitReached';
        };
        readonly stockAvailable?: true;
        readonly stockCostAvailable?: true;
        /** COST-HOME-1: nothing brings goods in at a cost yet. */
        readonly costSourceMissing?: true;
        readonly recordCostAvailable?: true;
        readonly plans?: readonly StaffStockPlan[];
        readonly referenceChoices?: readonly StaffLineReference[];
        readonly chargeChoices?: readonly StaffChargeTarget[];
        readonly charge?: StaffChargeChoice;
        readonly bookingOffered?: true;
        readonly booking?: StaffBookingChoice;
        readonly chainChoices?: readonly StaffChainTarget[];
        readonly chain?: StaffChainChoice;
        readonly receiptChoices?: readonly StaffReceiptTarget[];
        readonly receipt?: StaffReceiptChoice;
        readonly payableChoices?: readonly StaffLineReference[];
        readonly payable?: StaffPayableChoice;
        /** BUILDER-EXISTING-1: "Add to" each type the owner built. */
        readonly additionOffers?: readonly RecordAdditionOffers[];
        readonly additions?: StaffRecordAdditions;
        readonly savedAdditions?: StaffRecordAdditions;
        /** STARTER-INSTALL-1: the starter app and the step asked for. */
        readonly starter?: StarterScreen;
        readonly starterRequest?: StarterRequest;
        readonly starterRefusal?: string;
        /** OWNER-ACTIVATION-2: approved changes the worker gave up on. */
        readonly activationGiveUps?: readonly {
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
        /**
         * BUILDER-SUPPLIER-REOPEN-UI-1: the author's saved supplier
         * settlement, offered only as editable prefill on a plain open.
         */
        readonly savedPayable?: StaffPayableChoice & { readonly label: string };
        readonly document?: {
          readonly stock?: true | 'withCost' | StaffStockPlan;
          readonly progressLabel?: string;
          readonly progressRateLabel?: string;
          readonly progressBaseUnit?: true;
          readonly stockLimitLabel?: string;
          readonly openApproval?: true;
          readonly partReturns?: true;
          readonly recordCost?: true;
          readonly timeEntries?: true;
          readonly enteredUnits?: true;
          readonly invoice?: StaffInvoiceChoice;
          readonly headerReference?: StaffLineReference;
          readonly reference?: StaffLineReference;
          readonly linesLabel: string;
          readonly valueLabel: string;
          readonly columns?: readonly StaffLineColumn[];
        };
        readonly fieldType?: StaffLineValueType;
        readonly base: string;
        readonly back: string;
        readonly entityLabel: string;
        readonly label?: string;
        readonly invalid: boolean;
        readonly offer?: { readonly token: string; readonly label: string };
        readonly reviewOffer?: {
          readonly token: string;
          readonly label: string;
        };
        readonly outcome?: 'saved' | 'reused' | 'submitted';
        /** Review r2 R4: why "Send for review" sent nothing. */
        readonly reviewRefusal?: string;
        /** The refusal answered Save, not Send for review: nothing was saved. */
        readonly saveRefused?: boolean;
        /** Review r2 R4: shown in place of "Send for review". */
        readonly reviewWithheld?: string;
        readonly refund?: StaffRefundScreen;
        readonly role?: StaffRoleScreen;
        readonly approval?: StaffApprovalScreen;
        readonly design?: StaffDesignScreen;
      };
      readonly importTask?: { company: string; state: ImportTaskState };
      readonly reportHtml?: string;
      readonly reportLinks?: readonly string[];
      readonly reportCompany?: string;
      readonly boardListState?: DeclaredListRenderData['state'];
      readonly mapSlots?: Readonly<Record<string, string>>;
      readonly calendarSlots?: Readonly<Record<string, string>>;
      readonly boardSlots?: Readonly<Record<string, string>>;
      readonly documentEditorSlots?: Readonly<Record<string, string>>;
      readonly addressLayout?: LayoutBody;
      readonly addressMaps?: Readonly<Record<string, string>>;
      readonly hostedCardActions?: string;
      readonly openBalances?: string;
      /** RENTAL-FORMS-1: the published prices and the price form. */
      readonly ratePrices?: string;
      /** RUNNING-CHARGE-2: what this record has been charged so far. */
      readonly chargeSoFar?: string;
      /** MARK-SENT-1: whether this issued document was sent. */
      readonly documentSent?: string;
      /** BILL-AT-CAP-1: the address of this list's "Ready to bill" page. */
      readonly readyToBill?: string;
      /** REPEAT-BILL-1: "Ready to check" of an invoice type. */
      readonly readyToCheck?: string;
      /** LINK-DAYS-1: customer links a published change ended. */
      readonly linksToSend?: { readonly count: number; readonly href: string };
      /** BUY-FROM-LIST-1: "Order from this list" of the Buying worklist. */
      readonly openingBills?: string;
      readonly orderFromList?: string;
      /** BOOKS-MONTH-1: the pages of the parts beside this one. */
      readonly books?: readonly {
        readonly href: string;
        readonly label: string;
      }[];
      /** MADE-PLAN-1: what open orders still need, beside it. */
      readonly planForMade?: string;
      readonly bookingSetActions?: string;
      /** LINKED-STEP S1 (note §7): the linked hand-overs this record shows. */
      readonly linkedStepRuns?: string;
      readonly documentsSection?: string;
      /** True when the document gateway can accept uploads for this page. */
      readonly documentsUploads?: boolean;
      /** SCREENS-UPGRADE-1: dates a timeline bar was moved to, not saved. */
      readonly proposedDates?: ProposedDates;
      readonly contactCommands?: string;
      readonly contactEvents?: readonly ContactRecordEvent[];
      /** HOLD-EDIT-1: why a customer's decision is refused now. */
      readonly contactNotices?: readonly string[];
      readonly inquirySection?: RecordInquirySection;
      readonly receivingNavigation?: ReceivingNavigation;
      readonly composition?: CompositionData;
      readonly popupButtons?: readonly PopupButton[];
      /** SCREENS-UPGRADE-1: the record page's buttons, on its edit form too. */
      readonly formButtons?: readonly RowButton[];
      readonly compositionTask?: string;
      readonly result?: SemanticQueryResultEnvelope;
      readonly declaredList?: DeclaredListRenderData;
      /** NUMBER-OWN-1: records without a number this person may number. */
      readonly unnumbered?: NumberingOfferNow;
      readonly status: 'READY';
    }
  | { readonly status: 'EMPTY' }
  | {
      /** A launcher Task's tiles and scan box (WAREHOUSE-MODE). */
      readonly launcher: LauncherRenderData;
      readonly status: 'LAUNCHER_READY';
    }
  | {
      // One authority: the read path's diagnostic subset is declared in the
      // catalog, so the render state cannot admit a code the catalog does not
      // register, and the gateway-error mapping targets the same set.
      readonly code: QueryDiagnosticCode;
      /** A refused List view: the List's other views still serve. */
      readonly declaredList?: DeclaredListRenderData;
      readonly status: 'DIAGNOSTIC';
    };

interface SurfaceOperationReceipt {
  readonly intent: SurfaceOperationIntent;
  readonly label: string;
  readonly record: SemanticRecordDto;
  readonly trustLinked: boolean;
  /** PRICED-SUPPLY-1: what the press said as it committed. */
  readonly press: PressNotes;
}

interface SurfaceValidationRefusal {
  readonly validation: {
    readonly fieldIds: readonly string[];
    readonly message: string;
    readonly proposedValues: Readonly<Record<string, unknown>>;
    readonly proposedRelations?: Readonly<Record<string, unknown>>;
    /** LINK-START-1: what was ticked "leave empty". */
    readonly leftEmpty?: readonly string[];
    /** LINK-START-1: links chosen for the person, each with where it is from. */
    readonly suggested?: Readonly<Record<string, string>>;
    /** The records that are suggested, where the list does not offer them. */
    readonly suggestedOptions?: Readonly<
      Record<string, SurfaceRelationPickerOption>
    >;
  };
}

/**
 * CROSS-RECORD-RULES S1 (review FIX 1): a move a rule refused shows the
 * rule's own sentence ("A-1 cannot start yet: Fabrication F-1 is Open, not
 * Done."), escaped, with the refusal code as its reference line.
 */
interface SurfaceMoveRefusal {
  readonly refusal: { readonly code: string; readonly message: string };
}

export type SurfaceOperationFeedback =
  SurfaceOperationReceipt | SurfaceValidationRefusal | SurfaceMoveRefusal;
const validationMessageId = 'record-form-validation';

export interface SurfaceDataComponentContext {
  readonly data: SurfaceDataRenderState;
  readonly feedback: SurfaceOperationFeedback | null;
  readonly operations: readonly CompiledSurfaceOperationBinding[];
  readonly surface: CompiledSurfaceDefinition;
}

/**
 * Compatibility projection for non-browser consumers of the shared List HTML.
 * Product rendering reaches the same table through the list:dataGrid slot.
 */
export function renderSurfaceDataComponent({
  data,
  feedback,
  surface,
}: SurfaceDataComponentContext): string {
  if (data.status === 'UNBOUND') return '';
  if (data.status === 'DIAGNOSTIC') {
    return `${feedbackHtml(feedback)}${dataDiagnostic(data.code)}`;
  }
  if (data.status === 'AGGREGATE_READY' || data.status === 'LAUNCHER_READY') {
    return `${feedbackHtml(feedback)}${dataDiagnostic('QUERY_UNSUPPORTED')}`;
  }
  if (data.status === 'EMPTY') {
    return `${feedbackHtml(feedback)}${emptyDataPanel()}`;
  }
  return `${feedbackHtml(feedback)}${renderListSurfaceContent(
    surface,
    data.records,
    data.result,
  )}`;
}

type SurfaceComponentRenderer = (context: SurfaceComponentContext) => string;
type MutationSurfaceRole = 'form' | 'record' | 'board';

interface SurfaceSlotRegistration {
  readonly className: string;
  readonly mutationIntents?: Partial<
    Readonly<Record<MutationSurfaceRole, readonly SurfaceOperationIntent[]>>
  >;
  readonly ownsDataResolution?: true;
  readonly renderer: SurfaceComponentRenderer;
}

const componentRegistry: Readonly<Record<string, SurfaceComponentRenderer>> =
  Object.freeze({
    'northstar.shell:component.error_probe': renderBoundaryProbe,
    'northstar.shell:component.release_summary': renderReleaseSummary,
    'northstar.shell:component.setup_checklist': renderSetupChecklist,
  });

const surfaceSlotRegistry: Readonly<Record<string, SurfaceSlotRegistration>> =
  Object.freeze({
    'builder:modeSwitch': {
      className: 'builder-mode',
      renderer: renderFieldPreview,
    },
    'builder:selection': {
      className: 'builder-selection',
      ownsDataResolution: true,
      renderer: renderFieldPreview,
    },
    'builder:properties': {
      className: 'builder-properties',
      renderer: renderFieldPreview,
    },
    'builder:draftBanner': {
      className: 'builder-banner',
      renderer: renderFieldPreview,
    },
    'builder:publishDiff': {
      className: 'builder-diff',
      renderer: renderFieldPreview,
    },
    'map:title': { className: 'map-title', renderer: renderMapSlot },
    'map:savedViews': { className: 'map-views', renderer: renderMapSlot },
    'map:mapCanvas': { className: 'map-canvas', renderer: renderMapSlot },
    'map:stopList': {
      className: 'map-list',
      renderer: renderMapSlot,
      ownsDataResolution: true,
    },
    'calendar:title': {
      className: 'surface-title-slot',
      renderer: renderCalendarSlot,
    },
    'calendar:savedViews': {
      className: 'saved-views-slot',
      renderer: renderCalendarSlot,
    },
    'calendar:dateNavigator': {
      className: 'calendar-navigator',
      renderer: renderCalendarSlot,
    },
    'calendar:calendarEntries': {
      className: 'calendar-entries',
      renderer: renderCalendarSlot,
      ownsDataResolution: true,
    },
    'board:title': {
      className: 'surface-title-slot',
      renderer: renderBoardSlot,
    },
    'board:savedViews': {
      className: 'saved-views-slot',
      renderer: renderBoardSlot,
    },
    'board:stageSelector': {
      className: 'board-selector-slot',
      renderer: renderBoardSlot,
    },
    'board:columns': {
      mutationIntents: { board: ['command'] },
      className: 'board-columns-slot',
      ownsDataResolution: true,
      renderer: renderBoardSlot,
    },
    'list:bulkActions': {
      className: 'bulk-actions-slot',
      renderer: renderBulkActions,
    },
    'list:dataGrid': {
      className: 'data-grid-slot',
      ownsDataResolution: true,
      renderer: renderDataGrid,
    },
    'list:savedViews': {
      className: 'saved-views-slot',
      renderer: renderSavedViews,
    },
    'list:title': {
      className: 'surface-title-slot',
      renderer: renderListTitle,
    },
    'record:breadcrumb': {
      className: 'breadcrumb-slot',
      renderer: renderBreadcrumb,
    },
    'record:activity': {
      className: 'record-activity',
      ownsDataResolution: true,
      renderer: (context) => {
        const events =
          context.data?.status === 'READY'
            ? context.data.contactEvents
            : undefined;
        const notices =
          context.data?.status === 'READY'
            ? (context.data.contactNotices ?? [])
            : [];
        if (!events?.length && !notices.length) return '';
        const labels: Record<string, string> = {
          'enroll-start': 'Enrollment started',
          enroll: 'Passkey enrolled',
          recover: 'Recovery started',
          issue: 'Invitation issued',
          reissue: 'Invitation replaced',
          revoke: 'Access revoked',
          redeem: 'Invitation redeemed',
          disclose: 'Update released for delivery',
          refuse: 'Access refused',
        };
        return (
          '<section class="panel data-panel" aria-label="Customer access"><h2>Customer access</h2>' +
          notices
            .map((notice) => `<p role="note">${escapeHtml(notice)}</p>`)
            .join('') +
          '<ol>' +
          (events ?? [])
            .map(
              (e) =>
                `<li>${escapeHtml(labels[e.event] ?? e.event)} · <time>${escapeHtml(e.at)}</time> · ${escapeHtml(e.actorLabel ?? e.actor)}${e.version ? ' · Version ' + escapeHtml(e.version) : ''}</li>`,
            )
            .join('') +
          '</ol></section>'
        );
      },
    },
    'record:commandBar': {
      className: 'command-bar-slot',
      mutationIntents: { record: ['archive', 'command', 'restore'] },
      renderer: renderCommandBar,
    },
    'record:keyFacts': {
      className: 'key-facts-slot',
      mutationIntents: { record: ['archive', 'restore'] },
      ownsDataResolution: true,
      renderer: renderKeyFacts,
    },
    'record:childTables': {
      className: 'child-tables-slot',
      ownsDataResolution: true,
      renderer: (context) =>
        context.data?.status === 'READY' && context.data.composition
          ? context.data.compositionTask &&
            !context.surface.composition?.presentation?.task
            ? context.data.compositionTask
            : (context.data.compositionTask ?? '') +
              renderCompositionChildren(
                context.data.composition,
                context.surface,
                context.view,
                context.surface.layouts?.some(
                  (l) =>
                    l.body.mode === 'detail' &&
                    l.body.blocks.some((b) => b.kind === 'children'),
                )
                  ? 'rail'
                  : 'all',
              )
          : '',
    },
    'record:sections': {
      className: 'sections-slot',
      mutationIntents: { form: ['create', 'update'] },
      ownsDataResolution: true,
      renderer: renderSections,
    },
    'record:titleStatus': {
      className: 'title-status-slot',
      renderer: renderTitleStatus,
    },
    'task:decision': {
      className: 'task-decision-slot',
      ownsDataResolution: true,
      renderer: renderTaskDecision,
    },
    'task:primaryAction': {
      className: 'task-primary-action-slot',
      renderer: renderTaskPrimaryAction,
    },
    'task:scanInput': {
      className: 'task-scan-input-slot',
      renderer: renderTaskScanInput,
    },
  });

export const REGISTERED_SURFACE_COMPONENT_IDS = Object.freeze(
  Object.keys(componentRegistry).sort(),
);

/** One registry-resolution authority backs visible slot diagnostics. */
export function surfaceHasUnsupportedComponent(
  surface: CompiledSurfaceDefinition,
): boolean {
  return surface.slots.some(
    (slot) => surfaceComponentRenderer(surface, slot) === undefined,
  );
}

/**
 * The registry entries that render mutation controls also authorize their
 * submissions. An unsupported non-mutation slot fails visibly in its own
 * position but cannot veto a registered mutation control elsewhere on the
 * surface. Record lifecycle controls additionally require a writable form for
 * the same entity, so a visibly inert entity cannot be mutated by posting
 * around its release-defined UI.
 */
export function surfaceSupportsRuntimeIntent(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  intent: SurfaceOperationIntent,
): boolean {
  if (
    !surface.slots.some((slot) =>
      slotRegistrationSupportsIntent(surface, slot, intent),
    )
  ) {
    return false;
  }
  if (surface.surfaceRole !== 'record') return true;
  if (intent === 'command') return true;
  const form = findRelatedSurface(view, surface, surfaces, 'form');
  return form
    ? surfaceSupportsRuntimeIntent(view, form, surfaces, 'create') ||
        surfaceSupportsRuntimeIntent(view, form, surfaces, 'update')
    : false;
}

/** Closed lookup: there is deliberately no register/override escape hatch. */
export function renderRegisteredSurfaceComponent(
  context: SurfaceComponentContext,
): SurfaceComponentRenderResult {
  if (
    context.surface.documentEditor &&
    context.data?.status === 'READY' &&
    context.data.documentEditorSlots &&
    context.slot.slot !== 'breadcrumb'
  ) {
    return {
      state: 'ready',
      html: resolvedSlot(
        context,
        context.data.documentEditorSlots[context.slot.slot] ?? '',
        'ready',
      ),
    };
  }
  const renderer = surfaceComponentRenderer(context.surface, context.slot);
  if (!renderer) {
    return Object.freeze({
      code: 'UNSUPPORTED_COMPONENT' as const,
      html: resolvedSlot(
        context,
        // The one message carrying a subject. The component id is a declared
        // subject in its own element, never interpolated into the sentence.
        diagnostic({
          code: 'UNSUPPORTED_COMPONENT',
          subject: context.slot.contentReferenceId,
        }),
        'failed',
      ),
      state: 'failed' as const,
    });
  }

  return renderComponent(renderer, context);
}

function surfaceComponentRenderer(
  surface: CompiledSurfaceDefinition,
  slot: CompiledSurfaceSlot,
): SurfaceComponentRenderer | undefined {
  if (
    surface.archetype === 'record' &&
    ((slot.slot === 'childTables' && !surface.composition) ||
      (slot.slot === 'activity' && surface.surfaceRole !== 'record'))
  )
    return Object.hasOwn(componentRegistry, slot.contentReferenceId)
      ? componentRegistry[slot.contentReferenceId]
      : undefined;
  const slotKey = `${surface.archetype}:${slot.slot}`;
  if (Object.hasOwn(surfaceSlotRegistry, slotKey)) {
    return surfaceSlotRegistry[slotKey]?.renderer;
  }
  return Object.hasOwn(componentRegistry, slot.contentReferenceId)
    ? componentRegistry[slot.contentReferenceId]
    : undefined;
}

function renderComponent(
  renderer: SurfaceComponentRenderer,
  context: SurfaceComponentContext,
): SurfaceComponentRenderResult {
  try {
    const state = slotResolutionState(context);
    return Object.freeze({
      html: resolvedSlot(context, renderer(context), state),
      state,
    });
  } catch {
    return Object.freeze({
      code: 'COMPONENT_RENDER_FAILED' as const,
      html: resolvedSlot(
        context,
        diagnostic({ code: 'COMPONENT_RENDER_FAILED' }),
        'failed',
      ),
      state: 'failed' as const,
    });
  }
}

function slotResolutionState(
  context: SurfaceComponentContext,
): Exclude<SurfaceSlotResolutionState, 'failed'> | 'failed' {
  if (!slotOwnsDataResolution(context.surface, context.slot)) return 'ready';
  const data = context.data ?? { status: 'UNBOUND' as const };
  if (data.status === 'UNBOUND') return 'pending';
  if (data.status === 'DIAGNOSTIC') return 'failed';
  if (
    data.status === 'EMPTY' ||
    (data.status === 'READY' && data.records.length === 0)
  ) {
    return context.surface.surfaceRole === 'form' ? 'ready' : 'empty';
  }
  return 'ready';
}

function slotOwnsDataResolution(
  surface: CompiledSurfaceDefinition,
  slot: CompiledSurfaceSlot,
): boolean {
  return (
    surfaceSlotRegistry[`${surface.archetype}:${slot.slot}`]
      ?.ownsDataResolution === true
  );
}

function resolvedSlot(
  context: SurfaceComponentContext,
  html: string,
  state: SurfaceSlotResolutionState,
): string {
  const slotClassName = surfaceSlotClassName(context.surface, context.slot);
  return `<div class="surface-slot${slotClassName ? ` ${slotClassName}` : ''}" data-component="${escapeHtml(context.slot.contentReferenceId)}" data-platform-slot="${escapeHtml(`${context.surface.archetype}:${context.slot.slot}`)}" data-slot-state="${state}">${html}</div>`;
}

function surfaceSlotClassName(
  surface: CompiledSurfaceDefinition,
  slot: CompiledSurfaceSlot,
): string | undefined {
  return surfaceSlotRegistry[`${surface.archetype}:${slot.slot}`]?.className;
}

export function renderViewTabs(
  className: string,
  label: string,
  tabs: readonly {
    readonly href: string;
    readonly label: string;
    readonly current?: 'page' | 'true';
    readonly viewId?: string;
    readonly count?: number | undefined;
  }[],
): string {
  if (tabs.length === 0) return '';
  return `<nav class="${escapeHtml(className)} view-tabs" aria-label="${escapeHtml(label)}"><ul>${tabs
    .map(
      (tab) =>
        `<li><a class="list-view" href="${escapeHtml(tab.href)}"${tab.viewId === undefined ? '' : ` data-view-id="${escapeHtml(tab.viewId)}"`}${tab.current ? ` aria-current="${tab.current}"` : ''}><span>${escapeHtml(tab.label)}</span>${tab.count === undefined ? '' : `<span class="list-view__count" data-view-count="${String(tab.count)}">${escapeHtml(String(tab.count))}</span>`}</a></li>`,
    )
    .join('')}</ul></nav>`;
}

function collectionSwitcher(context: SurfaceComponentContext) {
  const owner =
    context.surface.map?.body.listSurfaceId ??
    context.surface.calendarResourceRows?.body.listSurfaceId ??
    context.surface.calendar?.body.listSurfaceId ??
    context.surface.board?.body.listSurfaceId ??
    context.surface.report?.body.source.listSurfaceId ??
    context.surface.surfaceId;
  const boards = (context.surfaces ?? []).filter(
    (s) =>
      s.lifecycle === 'active' &&
      (s.calendarResourceRows?.body.listSurfaceId === owner ||
        s.calendar?.body.listSurfaceId === owner ||
        s.board?.body.listSurfaceId === owner ||
        s.map?.body.listSurfaceId === owner ||
        (s.report?.body.source.listSurfaceId === owner &&
          context.data?.status === 'READY' &&
          context.data.reportLinks?.includes(s.surfaceId))),
  );
  const list = context.surfaces?.find((s) => s.surfaceId === owner);
  if (!boards.length || !list) return '';
  const state =
    context.data?.status === 'READY'
      ? (context.data.boardListState ?? context.data.declaredList?.state)
      : undefined;
  return renderViewTabs(
    'collection-views',
    'Collection views',
    [list, ...boards].map((s) => {
      const params = new URL(
        surfaceHref(s, undefined, false, context),
        'http://surface-runtime.local',
      ).searchParams;
      if (
        s.board ||
        s.calendarResourceRows ||
        s.calendar ||
        s.map ||
        s.report
      ) {
        params.set('collection', owner);
        const company =
          context.legalEntitySelection?.[0] ??
          (context.data?.status === 'READY'
            ? context.data.reportCompany
            : undefined);
        if (company) params.set('collectionCompany', company);
      }
      if (state) {
        const view = list.list?.views.find((v) => v.viewId === state.viewId);
        const compatible =
          view &&
          !view.before &&
          !view.open &&
          !view.supply &&
          !view.band &&
          // SMALL-GAPS-271: these pages do not read linked records.
          (s === list || !view.linked?.length);
        if (compatible) params.set('view', view.viewId);
        if (
          s.board &&
          (state.search ||
            state.referenceScope ||
            state.includeArchived ||
            state.sortIsExplicit ||
            (view && !compatible))
        )
          params.set('resetListOptions', 'yes');
        for (const [key, value] of Object.entries(state.filterValues))
          params.set(key, value);
      }
      return {
        href: '/?' + params.toString(),
        label: s === list ? 'List' : s.label,
        ...(context.surface.surfaceId === s.surfaceId && { current: 'page' }),
      };
    }),
  );
}
function renderCalendarSlot(context: SurfaceComponentContext) {
  const slot = context.slot.slot;
  const content =
    context.data?.status === 'READY' ? context.data.calendarSlots?.[slot] : '';
  if (content === undefined)
    throw new TypeError('Missing Calendar slot ' + slot);
  return slotPanel(
    context,
    (slot === 'savedViews' ? collectionSwitcher(context) : '') + content,
    surfaceSlotRegistry['calendar:' + slot]!.className,
  );
}
function renderMapSlot(context: SurfaceComponentContext) {
  const slot = context.slot.slot;
  const content =
    context.data?.status === 'READY' ? context.data.mapSlots?.[slot] : '';
  if (content === undefined) throw new TypeError('Missing Map slot ' + slot);
  return slotPanel(
    context,
    (slot === 'savedViews' ? collectionSwitcher(context) : '') + content,
    surfaceSlotRegistry['map:' + slot]!.className,
  );
}
function renderBoardSlot(context: SurfaceComponentContext) {
  const content =
    context.data?.status === 'READY'
      ? (context.data.boardSlots?.[context.slot.slot] ?? '')
      : '';
  const link =
    context.slot.slot === 'savedViews' ? collectionSwitcher(context) : '';
  const receipt =
    context.slot.slot === 'title' &&
    context.feedback &&
    'record' in context.feedback
      ? `<p role="status" data-board-result>${escapeHtml(context.feedback.label)} ${context.feedback.press.takenBack ? 'was done before, and taken back since' : context.feedback.press.nothingDrafted ? 'finished: nothing new was drafted' : 'completed'}.</p>${pressNotesHtml(context.feedback.press)}`
      : context.slot.slot === 'title' &&
          context.feedback &&
          'refusal' in context.feedback
        ? feedbackHtml(context.feedback)
        : '';
  return slotPanel(
    context,
    link + content + receipt,
    surfaceSlotRegistry['board:' + context.slot.slot]?.className ?? '',
  );
}
function listCreateLink(
  context: SurfaceComponentContext,
): { readonly href: string; readonly label: string } | null {
  if (!operationForIntent(context, 'create')) return null;
  if (!isRecordTypesOwnList(context)) return null;
  const form = relatedSurface(context, 'form');
  if (
    !form ||
    !surfaceSupportsRuntimeIntent(
      context.view,
      form,
      context.surfaces ?? [],
      'create',
    )
  )
    return null;
  return {
    href: surfaceHref(form, undefined, false, context),
    label: entityLabel(form),
  };
}

/**
 * Whether this List is its record type's own, not a worklist beside it. The
 * record's workspace owner answers first -- its Record surface is bound for
 * the row links anyway -- so the scan of every List that might read the
 * entity runs only when the owner does not settle it (SPEED-1).
 */
function isRecordTypesOwnList(context: SurfaceComponentContext): boolean {
  const current = context.surface;
  const ownerId = relatedSurface(context, 'record')?.workspace?.ownerSurfaceId;
  if (ownerId === current.surfaceId) return true;
  const owner = ownerId
    ? (context.surfaces ?? []).find((surface) => surface.surfaceId === ownerId)
    : undefined;
  if (
    owner?.lifecycle === 'active' &&
    owner.surfaceRole === 'list' &&
    surfaceSourceEntityId(context.view, owner) ===
      surfaceSourceEntityId(context.view, current)
  )
    return false;
  const own = relatedSurface(context, 'list');
  return !own || own.surfaceId === current.surfaceId;
}

function renderListTitle(context: SurfaceComponentContext): string {
  if (context.surface.report || context.surface.openItemAccount)
    return slotPanel(
      context,
      '<h1>' +
        escapeHtml(context.surface.label) +
        '</h1>' +
        collectionSwitcher(context),
      'surface-title-slot',
    );
  const create = listCreateLink(context);
  // List and search queries can include archived rows even when this page
  // has no archive action of its own (for example, Inventory value).
  const archiveToggle =
    context.surface.surfaceRole === 'list' ? renderArchiveToggle(context) : '';
  const importLinks = (context.surfaces ?? [])
    .filter(
      (s) =>
        s.lifecycle === 'active' &&
        s.recordImport &&
        s.dataSourceQueryId === context.surface.dataSourceQueryId,
    )
    .map(
      (s) =>
        '<a href="' +
        escapeHtml(surfaceHref(s, undefined, false, context)) +
        '">' +
        escapeHtml(s.label) +
        '</a>',
    )
    .join('');

  // BUDGET-CHARTS-1: only on the list of the type a company calls its budget.
  const pasteLink =
    create &&
    context.legalEntitySelection?.length === 1 &&
    boundCompanyBudget(context.view.projections.surface.payload)?.entityId ===
      surfaceSourceEntityId(context.view, context.surface)
      ? `<a data-budget-paste-link href="${escapeHtml(budgetPasteHref({ company: context.legalEntitySelection[0]! }))}">Paste rows</a>`
      : '';

  return slotPanel(
    context,
    `<header class="surface-heading surface-heading--slot"><div><h1>${escapeHtml(entityLabel(context.surface))}</h1></div><div class="surface-heading__actions">${declaredStatusRoles(context.surface)}${archiveToggle}${importLinks}${pasteLink}${create ? `<a class="primary-action" href="${escapeHtml(create.href)}">New</a>` : ''}</div></header>` +
      collectionSwitcher(context),
    'surface-title-slot',
  );
}

function declaredListBase(context: SurfaceComponentContext): URLSearchParams {
  const parameters = new URLSearchParams({
    surface: context.surface.surfaceId,
  });
  appendLegalEntitySelection(parameters, context.surface, context);
  return parameters;
}

function viewIsUnfiltered(view: SurfaceList['views'][number]): boolean {
  return (
    view.filters.length === 0 &&
    !view.linked?.length &&
    !view.open &&
    !view.before &&
    !view.band &&
    !view.supply
  );
}

function allRecordsHref(base: URLSearchParams, list?: SurfaceList): string {
  const parameters = new URLSearchParams(base);
  if (list?.views.length)
    parameters.set(
      'view',
      orderedViews(list).find(viewIsUnfiltered)?.viewId ?? 'all',
    );
  return `/?${parameters}`;
}

/** A worklist with only filtered tabs leads back to its record type's list. */
function unfilteredListHref(
  context: SurfaceComponentContext,
): string | undefined {
  const current = context.surface;
  let target = current;
  if (
    readCompiledSurfaceDataBinding(context.view, current).query.queryType ===
    'search'
  ) {
    // A search-only query requires text. Clearing it must open a list query.
    const list = findRelatedSurface(
      context.view,
      current,
      (context.surfaces ?? []).filter(
        (surface) =>
          !surface.report &&
          registeredSemanticQueryFromPinnedView(
            context.view,
            surface.dataSourceQueryId,
          )?.queryType === 'list',
      ),
      'list',
    );
    if (!list) return undefined;
    target = list;
  } else if (
    current.list?.views.length &&
    !current.list.views.some(viewIsUnfiltered)
  ) {
    target = relatedSurface(context, 'list') ?? current;
  }
  const includeArchived =
    context.data?.status === 'READY'
      ? context.data.result?.listCoverage?.includeArchived === true
      : context.queryParameterValues?.archived === 'yes';
  return allRecordsHref(
    listParameters(target, '', includeArchived, context),
    target.list,
  );
}

function renderSavedViews(context: SurfaceComponentContext): string {
  const list = context.surface.list;
  // A refused view keeps its tabs: the List's other views still serve.
  const declared =
    context.data?.status === 'READY' || context.data?.status === 'DIAGNOSTIC'
      ? context.data.declaredList
      : undefined;
  return slotPanel(
    context,
    list && declared
      ? renderDeclaredListViews(
          list,
          declared.state,
          declaredListBase(context),
          declared.counts,
        )
      : '',
    'saved-views-slot',
  );
}

function renderDataGrid(context: SurfaceComponentContext): string {
  const data = context.data ?? { status: 'UNBOUND' as const };
  if (data.status === 'READY' && data.reportHtml !== undefined)
    return slotPanel(context, data.reportHtml, 'data-grid-slot');
  if (data.status === 'UNBOUND') {
    return slotPanel(context, '', 'data-grid-slot');
  }
  if (
    data.status === 'READY' &&
    context.surface.list &&
    data.declaredList &&
    data.result?.listCoverage
  ) {
    const detail = relatedSurface(context, 'record');
    const recordLabel = entityLabel(context.surface);
    const formId = bulkSelectionFormId(context.surface);
    const binding = readCompiledSurfaceDataBinding(
      context.view,
      context.surface,
    );
    const detailHref = (record: SemanticRecordDto) =>
      detail
        ? surfaceHref(detail, record.recordId, record.archived, context)
        : null;
    const sent = withSentColumn(
      context.surface.list,
      data.records,
      data.declaredList.sending,
    );
    const charged = withRunningCharges(
      sent.list,
      sent.records,
      data.declaredList.charges ?? {},
    );
    const totalled = withListTotals(
      charged.list,
      charged.records,
      data.declaredList.totals,
    );
    return slotPanel(
      context,
      `${feedbackHtml(context.feedback)}${totalled.note}${unnumberedNote(context)}${dueListLink(context)}${renderDeclaredList(
        {
          base: declaredListBase(context),
          chargeRefusal: (record, column) =>
            charged.refusal(record, column) ?? totalled.missing(record, column),
          chargeSplit: charged.split,
          ...(data.result.listCoverage.totalCount === 0 && {
            unfilteredHref: unfilteredListHref(context),
          }),
          coverage: data.result.listCoverage,
          detailHref,
          exportLimit:
            'exportMaximumResultCount' in binding.query
              ? (binding.query.exportMaximumResultCount ?? null)
              : null,
          createLink: listCreateLink(context),
          list: totalled.list,
          ...(context.surface.presentation
            ? { presentation: context.surface.presentation }
            : {}),
          now: data.declaredList.now,
          numbers: new Set(
            readCompiledSurfaceManifest(context.view).surfaces.flatMap(
              (surface) =>
                (surface.fields ?? [])
                  .filter((field) => NUMBER_KINDS.has(field.kind))
                  .map((field) => field.fieldId),
            ),
          ),
          // A band figure reads as the label its List declares for the value.
          present: (record, fieldId, value) =>
            figureBandLabel(context.surface.list!, fieldId, value) ??
            displayFieldValue(context.view, record, fieldId, value),
          linkedWords: (link, { field, values, except }) =>
            linkedFilterWords(
              link,
              field.includes(':derived_state_field.')
                ? 'Status'
                : (readCompiledSurfaceManifest(context.view)
                    .surfaces.flatMap((surface) => surface.list?.columns ?? [])
                    .find((column) => column.field === field)?.label ??
                    identifierLabel(field.split('.').at(-1)!, false)),
              // A stage or a choice: its label needs no record.
              values.map((value) =>
                displayFieldValue(
                  context.view,
                  { values: {} } as SemanticRecordDto,
                  field,
                  value,
                ),
              ),
              except === true,
            ),
          ...(data.declaredList.labelsWithheld
            ? { labelsWithheld: data.declaredList.labelsWithheld }
            : {}),
          progressWithheld: data.declaredList.progressWithheld ?? null,
          supplyWithheld: data.declaredList.supplyWithheld ?? null,
          recordLabel,
          records: withStandInNames(context, totalled.records),
          // The row's record page, at the section its action names -- only a
          // section the page's composition declares (the validator refuses any
          // other), so a link never promises a place the page does not have.
          rowActionHref: (record, action) => {
            const href = detailHref(record);
            if (href === null || action.section === undefined) return href;
            return detail?.composition?.children.some(
              (child) => child.datasetId === action.section,
            )
              ? `${href}#${action.section}`
              : null;
          },
          ...(detail && data.declaredList.rowButtons?.length
            ? {
                rowButtons: (record: SemanticRecordDto, title: string) => {
                  const form = relatedSurface(context, 'form');
                  return rowButtonsHtml(
                    detail,
                    record,
                    data.declaredList!.rowButtons!,
                    detailHref(record) ?? '',
                    form && editableNow(context, detail, record)
                      ? surfaceHref(form, record.recordId, false, context)
                      : null,
                    title,
                  );
                },
              }
            : {}),
          selectionCell: hasNamedSlot(context.surface, 'bulkActions')
            ? (record, title) =>
                selectionCell(formId, record, recordLabel, title)
            : null,
          ...(data.declaredList.sending
            ? { sending: data.declaredList.sending }
            : {}),
          state: data.declaredList.state,
          ...(data.declaredList.edit && {
            typing: {
              edit: data.declaredList.edit,
              action: surfaceHref(
                data.declaredList.edit.form,
                undefined,
                false,
                context,
              ),
              cell: data.declaredList.cell ?? null,
              saved: data.declaredList.saved ?? null,
            },
          }),
        },
      )}${renderBookedStock(data.bookedStock)}`,
      'data-grid-slot',
    );
  }
  if (data.status === 'DIAGNOSTIC') {
    // A view refused for its withheld figures says which figures it needs.
    const withheld = context.surface.list
      ? withheldFiguresNote(
          context.surface.list,
          data.declaredList?.progressWithheld ?? null,
          data.declaredList?.supplyWithheld ?? null,
        ) +
        withheldNamesNote(
          context.surface.list,
          data.declaredList?.labelsWithheld,
          data.declaredList && {
            base: declaredListBase(context),
            state: data.declaredList.state,
          },
        )
      : '';
    return slotPanel(
      context,
      `${feedbackHtml(context.feedback)}${withheld}${dataDiagnostic(data.code)}`,
      'data-grid-slot',
    );
  }
  const records = data.status === 'READY' ? data.records : [];
  const html =
    data.status === 'EMPTY'
      ? context.queryParameterValues?.q
        ? `<section class="panel data-empty" data-data-state="empty">${narrowedListBody(unfilteredListHref(context))}</section>`
        : emptyDataPanel(listCreateLink(context))
      : renderListSurfaceContent(
          context.surface,
          records,
          data.status === 'READY' ? data.result : undefined,
          relatedSurface(context, 'record'),
          context,
          listCreateLink(context),
        );
  return slotPanel(
    context,
    `${feedbackHtml(context.feedback)}${html}`,
    'data-grid-slot',
  );
}

function renderBulkActions(context: SurfaceComponentContext): string {
  if (context.surface.report || context.surface.openItemAccount)
    return slotPanel(context, '', 'bulk-actions-slot');
  const data = context.data ?? { status: 'UNBOUND' as const };
  if (data.status === 'UNBOUND' || data.status === 'DIAGNOSTIC') {
    return slotPanel(context, '', 'bulk-actions-slot');
  }
  const formId = bulkSelectionFormId(context.surface);
  return slotPanel(
    context,
    `<form class="bulk-bar" id="${escapeHtml(formId)}" data-bulk-selection-form><div><strong class="bulk-ready">Selection ready</strong></div><button class="secondary-action bulk-ready" type="reset">Clear selection</button></form>`,
    'bulk-actions-slot',
  );
}

/** NUMBER-OWN-1: the fields the server numbers when it creates a record. */
function assignedFieldLabels(
  context: SurfaceComponentContext,
  target: ReleasedRecordImport,
): readonly string[] {
  const { operations } = context.view.projections.operation
    .payload as unknown as {
    operations: readonly {
      operationId: string;
      inputContract?: { assignedFields?: readonly { fieldId: string }[] };
    }[];
  };
  const create = operations.find(
    ({ operationId }) => operationId === target.operationId,
  );
  return (create?.inputContract?.assignedFields ?? []).map(({ fieldId }) =>
    fieldLabel(fieldId, target.entityId),
  );
}

function renderDeclaredImport(context: SurfaceComponentContext): string {
  const { surface } = context;
  if (context.data?.status === 'DIAGNOSTIC')
    return context.slot.slot === 'decision'
      ? dataDiagnostic(context.data.code)
      : '';
  const task = context.data?.status === 'READY' && context.data.importTask;
  if (!task || !surface.recordImport) return '';
  let state = task.state;
  if (state.stage === 'committed') {
    const entityId = surface.recordImport.entityId;
    const detail = context.surfaces?.find(
      (s) =>
        s.surfaceRole === 'record' &&
        s.lifecycle === 'active' &&
        surfaceSourceEntityId(context.view, s) === entityId,
    );
    if (detail)
      state = {
        ...state,
        records: state.records.map((r) => ({
          ...r,
          href: surfaceHref(detail, r.recordId, false, context),
        })),
      };
  }
  const base = surfaceHref(surface, undefined, false, context);
  const actions =
    state.stage === 'review' && context.slot.slot === 'scanInput'
      ? '<p><a href="' +
        escapeHtml(
          base +
            '&importJob=' +
            encodeURIComponent(state.jobId) +
            '&importStage=map',
        ) +
        '">Edit mapping</a> · <a href="' +
        escapeHtml(base) +
        '">Choose another CSV</a></p>'
      : '';
  return (
    actions +
    renderRecordImportSlot(
      surface.recordImport,
      task.company,
      state,
      context.slot.slot,
      assignedFieldLabels(context, surface.recordImport),
    )
  );
}

function renderTaskDecision(context: SurfaceComponentContext): string {
  if (context.surface.recordImport) return renderDeclaredImport(context);
  if (!taskUsesAggregateQuery(context)) {
    return renderReferencedComponent(context);
  }
  const data = context.data ?? { status: 'UNBOUND' as const };
  // A launcher's decision is where to go: its tiles, never the lookup result.
  if (context.surface.launcher && data.status !== 'DIAGNOSTIC')
    return slotPanel(
      context,
      data.status === 'LAUNCHER_READY'
        ? renderReversalsWaiting(context, data.launcher.reversals) +
            renderLauncherTiles(
              context.surface,
              data.launcher,
              (record, fieldId, value) =>
                displayFieldValue(context.view, record, fieldId, value),
            )
        : '',
      'task-decision-slot',
    );
  if (data.status === 'DIAGNOSTIC') {
    return slotPanel(context, dataDiagnostic(data.code), 'task-decision-slot');
  }
  if (data.status === 'AGGREGATE_READY') {
    const result = data.aggregate.value;
    const unit = 'baseUnitId' in result ? shortIdentity(result.baseUnitId) : '';
    return slotPanel(
      context,
      `<section class="panel task-decision" data-data-state="exact"><p class="eyebrow">Decision</p><h2>${escapeHtml(context.surface.label)}</h2><output aria-label="Lookup result" data-aggregate-selection-id="${escapeHtml(result.selectionId)}" data-aggregate-value="${escapeHtml(result.value)}">${escapeHtml(result.value)}</output>${unit ? `<p class="muted">Base unit ${escapeHtml(unit)}</p>` : ''}</section>`,
      'task-decision-slot',
    );
  }
  return slotPanel(
    context,
    `<section class="panel task-decision" data-data-state="unasked"><p class="eyebrow">Decision</p><h2>${escapeHtml(context.surface.label)}</h2><p class="lede">Choose the workspace context and complete every lookup input before asking for a result.</p></section>`,
    'task-decision-slot',
  );
}

function renderTaskScanInput(context: SurfaceComponentContext): string {
  if (context.surface.recordImport) return renderDeclaredImport(context);
  if (!taskUsesAggregateQuery(context)) {
    return renderReferencedComponent(context);
  }
  // A launcher scans a code to open, never the lookup's raw parameters.
  if (context.surface.launcher)
    return slotPanel(
      context,
      context.data?.status === 'LAUNCHER_READY'
        ? renderLauncherScan(context.surface, context.data.launcher)
        : '',
      'task-scan-input-slot',
    );
  const binding = readCompiledSurfaceDataBinding(context.view, context.surface);
  if (binding.query.queryType !== 'aggregate') {
    throw new TypeError('task scan input requires an aggregate query');
  }
  const scopeParameterId = binding.query.legalEntityScope?.operand.parameterId;
  const parameters = binding.query.parameters
    .filter((parameter) => parameter.parameterId !== scopeParameterId)
    .sort((left, right) => left.orderKey - right.orderKey);
  const labels = taskParameterLabels(
    parameters.map((item) => item.parameterId),
  );
  const fields = parameters
    .map((parameter, index) => {
      const label = labels[index]!;
      const value = context.queryParameterValues?.[parameter.parameterId] ?? '';
      const isDateTime = parameter.parameterType.kind === 'dateTimeFieldType';
      return `<label><span>${escapeHtml(label)}</span><input ${index === 0 ? 'data-scan-input="true" ' : ''}name="${escapeHtml(parameter.parameterId)}" value="${escapeHtml(value)}" autocomplete="off" inputmode="text" placeholder="${escapeHtml(isDateTime ? 'UTC instant, for example 2026-07-30T12:00:00.000Z' : `Enter or scan ${label.toLowerCase()}`)}" required></label>`;
    })
    .join('');
  const legalEntityId =
    context.legalEntitySelection?.length === 1
      ? context.legalEntitySelection[0]
      : undefined;
  const hiddenScope =
    scopeParameterId && legalEntityId
      ? `<input type="hidden" name="${escapeHtml(scopeParameterId)}" value="${escapeHtml(legalEntityId)}">`
      : '';
  return slotPanel(
    context,
    `<section class="panel task-input"><p class="eyebrow">Scan input</p><h2>Lookup inputs</h2><form id="${escapeHtml(taskLookupFormId(context.surface))}" method="get" action="/"><input type="hidden" name="surface" value="${escapeHtml(context.surface.surfaceId)}">${hiddenScope}<div class="form-fields">${fields}</div></form></section>`,
    'task-scan-input-slot',
  );
}

function renderTaskPrimaryAction(context: SurfaceComponentContext): string {
  if (context.surface.recordImport) return renderDeclaredImport(context);
  if (!taskUsesAggregateQuery(context)) {
    return renderReferencedComponent(context);
  }
  if (context.surface.launcher)
    return slotPanel(
      context,
      context.data?.status === 'LAUNCHER_READY'
        ? renderLauncherAction(context.surface)
        : '',
      'task-primary-action-slot',
    );
  return slotPanel(
    context,
    `<div class="task-primary-action"><button type="submit" form="${escapeHtml(taskLookupFormId(context.surface))}">Look up</button></div>`,
    'task-primary-action-slot',
  );
}

function taskUsesAggregateQuery(context: SurfaceComponentContext): boolean {
  return (
    registeredSemanticQueryFromPinnedView(
      context.view,
      context.surface.dataSourceQueryId,
    )?.queryType === 'aggregate'
  );
}

function renderReferencedComponent(context: SurfaceComponentContext): string {
  const renderer = componentRegistry[context.slot.contentReferenceId];
  if (!renderer) {
    throw new TypeError('task slot has no registered referenced component');
  }
  return renderer(context);
}

function taskParameterLabels(parameterIds: readonly string[]): string[] {
  const parts = parameterIds.map((parameterId) =>
    parameterId
      .slice(parameterId.lastIndexOf('.') + 1)
      .split('_')
      .filter(Boolean),
  );
  let shared = 0;
  const shortest = Math.min(...parts.map((tokens) => tokens.length));
  while (
    parts.length > 0 &&
    shared < shortest &&
    parts.every((tokens) => tokens[shared] === parts[0]?.[shared])
  ) {
    shared += 1;
  }
  return parts.map((tokens) =>
    tokens
      .slice(shared)
      .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
      .join(' '),
  );
}

function taskLookupFormId(surface: CompiledSurfaceDefinition): string {
  return `task-lookup-${surface.surfaceId}`;
}

/**
 * The menu group a destination is listed under, by the compiled navigation
 * tree: the innermost group holding it (LOOK-1 round 3).
 */
function navigationGroupLabel(
  view: SurfaceComponentContext['view'],
  surfaceId: string,
): string | null {
  let navigation;
  try {
    navigation = readCompiledSurfaceManifest(view).navigation;
  } catch {
    return null;
  }
  const find = (
    entries: readonly CompiledNavigationEntry[],
    group: string | null,
  ): string | null => {
    for (const entry of entries) {
      if (entry.kind === 'navigationSurface') {
        if (entry.surfaceId === surfaceId) return group;
      } else {
        const found = find(entry.children, entry.label);
        if (found !== null) return found;
      }
    }
    return null;
  };
  return navigation ? find(navigation.entries, null) : null;
}

function renderBreadcrumb(context: SurfaceComponentContext): string {
  // FORMS-UX-1 round 2: a generic form or record page carries its trail
  // inside its sticky page header, so the way back stays in view.
  return slotPanel(
    context,
    pageHeaderKind(context) ? '' : breadcrumbHtml(context),
    'breadcrumb-slot',
  );
}

/**
 * The generic page header (FORMS-UX-1 round 2, owner addendum 2026-12-06):
 * a form that is not a document editor, or a record page that is not a
 * composed document. Keyed by the surface's role only, so every record type
 * an owner adds in Customize gets it with no extra work.
 */
function pageHeaderKind(
  context: SurfaceComponentContext,
): 'form' | 'record' | null {
  const { surface } = context;
  if (surface.surfaceRole === 'form')
    return surface.documentEditor ? null : 'form';
  if (
    surface.surfaceRole === 'record' &&
    !surface.composition &&
    recordFrom(context.data)
  )
    return 'record';
  return null;
}

/** LINE-HOST-1: the record this page's line belongs to; none on a record. */
const lineOfPage = (context: SurfaceComponentContext) =>
  context.data?.status === 'READY'
    ? (context.data.lineOf ?? context.data.composition?.lineOf)
    : undefined;

function breadcrumbHtml(context: SurfaceComponentContext): string {
  // LINE-HOST-1: a line's trail passes through the record it belongs to.
  const lineOf = lineOfPage(context);
  const list = relatedSurface(
    lineOf ? { ...context, surface: lineOf.surface } : context,
    'list',
  );
  const record =
    context.surface.surfaceRole === 'record' ? recordFrom(context.data) : null;
  // A record page ends its trail with the record itself -- its number or
  // name -- after the area and the List (LOOK-1 round 3); a form names
  // the kind of record it makes.
  const header = context.surface.composition?.presentation?.header;
  const composition =
    context.data?.status === 'READY' ? context.data.composition : undefined;
  // A form's trail ends "New" or "Edit" (LOOK-1 round 4).
  const current = record
    ? (lineOf?.line ??
      (header && composition?.fields.cells[header.title]) ??
      recordTitle(context, record))
    : context.surface.surfaceRole === 'form'
      ? recordFrom(context.data)
        ? 'Edit'
        : 'New'
      : entityLabel(context.surface);
  const group = list
    ? navigationGroupLabel(context.view, list.surfaceId)
    : null;
  // An edit form's trail passes through the record it edits (List › Record
  // › Edit), so the way back to the record is always one click.
  const edited =
    context.surface.surfaceRole === 'form' ? recordFrom(context.data) : null;
  const detail = edited ? relatedSurface(context, 'record') : undefined;
  const through = lineOf
    ? `<a href="${escapeHtml(lineOf.href)}">${escapeHtml(lineOf.title)}</a><span aria-hidden="true">/</span>`
    : edited && detail
      ? `<a href="${escapeHtml(surfaceHref(detail, edited.recordId, edited.archived, context))}">${escapeHtml(recordTitle(context, edited))}</a><span aria-hidden="true">/</span>`
      : '';
  return `<nav class="record-breadcrumb" aria-label="Breadcrumb">${group ? `<span>${escapeHtml(group)}</span><span aria-hidden="true">/</span>` : ''}${list ? `<a href="${escapeHtml(surfaceHref(list, undefined, false, context))}">${escapeHtml(list.label)}</a><span aria-hidden="true">/</span>` : ''}${through}<span aria-current="page">${escapeHtml(current)}</span></nav>`;
}

function recordCommands(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
) {
  return (context.operations ?? []).filter(
    (command) =>
      command.intent === 'command' &&
      operationAvailableForRecord(command, record) &&
      (!command.transition ||
        record.values[command.transition.stateFieldId] ===
          command.transition.fromStateId) &&
      // UI-GAPS-1: a capability move (Issue) follows the same rule, from the
      // status the page read; a status it did not read leaves the engine to say.
      (!command.stateGuard ||
        record.values[command.stateGuard.stateFieldId] === undefined ||
        record.values[command.stateGuard.stateFieldId] ===
          command.stateGuard.fromStateId) &&
      !taskOwnsCommand(context, command),
  );
}

function progressionSlot(context: SurfaceComponentContext) {
  const detail = context.surface.layouts?.find(
    (layout) => layout.body.mode === 'detail',
  );
  const layout =
    detail?.body ??
    (context.data?.status === 'READY' ? context.data.addressLayout : undefined);
  if (
    layout?.blocks.some(
      (block) =>
        block.kind === 'progression' && layout.order.includes(block.id),
    )
  )
    return 'sections';
  return detail ? undefined : 'titleStatus';
}

function recordNextStep(
  context: SurfaceComponentContext,
  data: CompositionData,
  available?: readonly CompiledSurfaceOperationBinding[],
) {
  const progression = context.surface.composition?.presentation?.progression;
  if (
    !progression ||
    (context.data?.status === 'READY' && context.data.compositionTask)
  )
    return;
  const slot = progressionSlot(context);
  if (!slot || !hasSurfaceSlot(context, slot)) return;
  const commands = available ?? recordCommands(context, data.record);
  const operationControl = (id: string) => {
    const operation = commands.find((command) => command.operationId === id);
    return operation
      ? () =>
          renderCapabilityCommand(context, data.record, operation, {
            name: `Next action: ${operation.label}`,
          })
      : undefined;
  };
  return compositionNextStep(
    context.surface,
    data,
    operationControl,
    // The pinned binding orders its operations by ID. An authored next list supplies its own order.
    progression.next.length
      ? []
      : commands
          .filter((command) => visibleTransition(context, command))
          .map((command) => command.operationId),
  );
}

function composedProgression(
  context: SurfaceComponentContext,
  data: CompositionData,
) {
  return renderCompositionProgression(
    context.surface,
    data,
    context.view,
    recordNextStep(context, data),
  );
}

function calendarRecordDiagnostics(
  context: SurfaceComponentContext,
  record: SemanticRecordDto | null | undefined,
) {
  if (!record) return '';
  const invalid = context.surfaces?.some((surface) => {
    const calendar = surface.calendar;
    if (
      !calendar ||
      surface.lifecycle !== 'active' ||
      calendar.body.recordSurfaceId !== context.surface.surfaceId
    )
      return false;
    const source = calendar.body.sources[0];
    return (
      source.kind === 'pair' &&
      Object.hasOwn(record.values, source.start.fieldId) &&
      Object.hasOwn(record.values, source.end.fieldId) &&
      calendarRecordDates(record, source).invalid
    );
  });
  return invalid
    ? '<p role="alert">Invalid calendar interval. Check the start and end on this record.</p>'
    : '';
}
function renderTitleStatus(context: SurfaceComponentContext): string {
  if (
    context.data?.status === 'READY' &&
    context.data.composition &&
    context.surface.composition?.presentation
  ) {
    const composition = context.data.composition;
    lookOf(context);
    return slotPanel(
      context,
      renderCompositionHeader(
        context.surface,
        composition,
        compositionStatusRole(context, composition.record),
      ) +
        calendarRecordDiagnostics(context, composition.record) +
        feedbackHtml(context.feedback) +
        renderCompositionAlerts(context.surface, composition) +
        (progressionSlot(context) === 'titleStatus'
          ? composedProgression(context, composition)
          : ''),
      'title-status-slot',
    );
  }
  const record = recordFrom(context.data);
  const form = context.surface.surfaceRole === 'form';
  const header = pageHeaderKind(context);
  // An edit form names the record it edits (owner addendum: the record's
  // name, or "New <type>").
  const title = form
    ? record && header
      ? `Edit ${recordTitle(context, record)}`
      : `${record ? 'Edit' : 'New'} ${entityLabel(context.surface)}`
    : record
      ? recordTitle(context, record)
      : entityLabel(context.surface);
  const state = header && record ? recordStateBadge(context, record) : null;
  const status = state
    ? state
    : context.surface.statusRoles.length > 0
      ? declaredStatusRoles(context.surface)
      : record
        ? `<span class="status-pill" data-status-role="${record.archived ? 'attention' : 'success'}">${record.archived ? 'Archived' : 'Active'}<span class="sr-only"> · revision ${record.revision}</span></span>`
        : form
          ? // A new record is a draft: the neutral outlined badge (round 3).
            '<span class="status-pill">Draft</span>'
          : '';
  if (header) {
    // FORMS-UX-1 round 2: one sticky page header for the generic form and
    // the read view alike -- trail, record type, title, state badge, and on
    // a form the unsaved-changes mark and the section list. It is a labelled
    // region with a real heading; the command-bar slot's actions sit beside
    // it in the same sticky row (the stylesheet), so Save and Cancel exist
    // once. Without script it simply sticks at full size.
    const unsaved =
      header === 'form'
        ? '<span class="page-header__unsaved" data-form-unsaved hidden>Unsaved changes</span>'
        : '';
    return slotPanel(
      context,
      `<header class="surface-heading surface-heading--slot page-header" data-page-header="${header}" role="region" aria-labelledby="page-title">${breadcrumbHtml(context)}<div class="page-header__title"><div><p class="eyebrow">${escapeHtml(entityLabel(context.surface))}</p><h1 id="page-title" tabindex="-1">${escapeHtml(title)}</h1></div>${status}${unsaved}</div>${header === 'form' ? formSectionNavigation(context, record) : ''}</header>${calendarRecordDiagnostics(context, record)}${proposedDatesNote(context)}${feedbackHtml(context.feedback)}`,
      'title-status-slot',
    );
  }
  return slotPanel(
    context,
    `<header class="surface-heading surface-heading--slot"><div>${record || form ? `<p class="eyebrow">${escapeHtml(entityLabel(context.surface))}</p>` : ''}<h1>${escapeHtml(title)}</h1></div>${status}</header>${calendarRecordDiagnostics(context, record)}${feedbackHtml(context.feedback)}`,
    'title-status-slot',
  );
}

/** SCREENS-UPGRADE-1: what the bar's drag filled in, and the way back. */
function proposedDatesNote(context: SurfaceComponentContext): string {
  const moved =
    context.data?.status === 'READY' &&
    (!context.feedback || 'record' in context.feedback)
      ? context.data.proposedDates
      : undefined;
  const timeline = context.surfaces?.find(
    (s) => s.surfaceId === moved?.timeline,
  );
  if (!moved || !timeline) return '';
  const back =
    surfaceHref(timeline, undefined, false, context) +
    (moved.shown ? '&date=' + encodeURIComponent(moved.shown) : '');
  return `<p role="status" class="proposed-dates" data-proposed-dates>${escapeHtml(moved.words)} <a href="${escapeHtml(back)}">Back to ${escapeHtml(timeline.label)}</a></p>`;
}

/**
 * Owner addendum item 2: a form laid out in Customize sections gets a section
 * list in its sticky header -- links on a wide screen, a "Jump to section"
 * menu on a phone (the menu needs script, so it starts hidden). A section
 * holding a refused field is marked so the person can go straight to it.
 */
function formSectionNavigation(
  context: SurfaceComponentContext,
  record: SemanticRecordDto | null,
): string {
  const layout = context.surface.layouts?.find(
    (l) => l.body.mode === (record ? 'edit' : 'create'),
  )?.body;
  if (!layout || layout.sections.length < 2) return '';
  const feedback = context.feedback;
  return renderFormSectionNavigation(
    layout.sections.map((section) => ({
      fieldIds: section.fields.map((field) => field.id),
      label: section.label.text,
    })),
    new Set(
      feedback && 'validation' in feedback
        ? (feedback.validation.fieldIds ?? [])
        : [],
    ),
  );
}

/** The section list itself, from labels and field ids alone (testable). */
export function renderFormSectionNavigation(
  sections: readonly {
    readonly fieldIds: readonly string[];
    readonly label: string;
  }[],
  invalid: ReadonlySet<string>,
): string {
  if (sections.length < 2) return '';
  const entries = sections.map((section, index) => ({
    domId: formSectionDomId(index),
    label: section.label,
    problem: section.fieldIds.some((fieldId) => invalid.has(fieldId)),
  }));
  return `<nav class="form-sections" aria-label="Sections" data-form-sections><ul>${entries
    .map(
      (section) =>
        `<li><a href="#${section.domId}"${section.problem ? ' data-section-problem' : ''}>${escapeHtml(section.label)}${section.problem ? '<span class="sr-only"> (has a problem)</span>' : ''}</a></li>`,
    )
    .join(
      '',
    )}</ul><label class="form-sections__jump" hidden>Jump to section <select data-form-section-jump>${entries
    .map(
      (section) =>
        `<option value="${section.domId}">${escapeHtml(section.label)}${section.problem ? ' (has a problem)' : ''}</option>`,
    )
    .join('')}</select></label></nav>`;
}

/**
 * The record's lifecycle state as a badge (owner addendum item 1), toned by
 * the role its own List gives that state. Found by role, not by name: the
 * List over the same records whose status column declares state roles.
 * Nothing found leaves the page's existing badge.
 */
function recordStateBadge(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
): string | null {
  let entity: string;
  try {
    entity = surfaceEntityId(context);
  } catch {
    return null;
  }
  for (const surface of context.surfaces ?? []) {
    const column = surface.list?.columns.find(
      (candidate) =>
        candidate.role === 'status' && (candidate.statusRoles?.length ?? 0) > 0,
    );
    if (!column) continue;
    try {
      if (
        readCompiledSurfaceDataBinding(context.view, surface).query
          .sourceEntityId !== entity
      )
        continue;
    } catch {
      continue;
    }
    const raw = record.values[column.field];
    const label = record.displayValues?.[column.field];
    if (raw === null || raw === undefined || typeof label !== 'string')
      continue;
    const role = column.statusRoles?.find((entry) => entry.value === raw)?.role;
    return `<span class="status-pill"${role ? ` data-status-role="${escapeHtml(role)}"` : ''}>${escapeHtml(label)}</span>`;
  }
  return null;
}

export function formSectionDomId(index: number): string {
  return `form-section-${String(index + 1)}`;
}

/**
 * The status kind of a document's state (LOOK-1): the role its own List
 * declares for that state -- a List over the same records whose status
 * column reads the same field. A state no List names is neutral (null).
 */
function compositionStatusRole(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
): string | null {
  const header = context.surface.composition?.presentation?.header;
  const field = context.surface.composition?.fields.find(
    (column) => column.columnId === header?.status,
  )?.field;
  if (!field) return null;
  // Read as the header reads it: the stored value, or the id a relation or
  // derived state names (its label is what the badge shows).
  const raw = Object.hasOwn(record.values, field)
    ? record.values[field]
    : (record.relationLabels?.[field]?.recordId ?? null);
  if (raw === null || raw === undefined) return null;
  return stateRole(context, field, raw);
}

function stateRole(
  context: SurfaceComponentContext,
  field: string,
  raw: unknown,
): string | null {
  // A state field belongs to one entity, so the List whose status column
  // reads that same field is that entity's List.
  for (const surface of context.surfaces ?? []) {
    const role = surface.list?.columns
      .find((column) => column.role === 'status' && column.field === field)
      ?.statusRoles?.find((entry) => entry.value === raw)?.role;
    if (role) return role;
  }
  return null;
}

function renderArchiveToggle(context: SurfaceComponentContext): string {
  const coverage =
    context.data?.status === 'READY'
      ? context.data.result?.listCoverage
      : undefined;
  const includeArchived =
    coverage?.includeArchived ??
    context.queryParameterValues?.archived === 'yes';
  const declared =
    context.data?.status === 'READY' ? context.data.declaredList : undefined;
  if (declared) {
    const href = `/?${declaredListParameters(declared.state, declaredListBase(context), { includeArchived: !includeArchived, page: 1 }).toString()}`;
    return `<a class="secondary-action" data-archive-view="${includeArchived ? 'shown' : 'hidden'}" href="${escapeHtml(href)}">${includeArchived ? 'Hide archived' : 'Show archived'}</a>`;
  }
  const parameters = new URLSearchParams({
    surface: context.surface.surfaceId,
  });
  appendLegalEntitySelection(parameters, context.surface, context);
  const search = coverage?.search ?? context.queryParameterValues?.q;
  if (search) parameters.set('q', search);
  if (!includeArchived) parameters.set('archived', 'yes');
  return `<a class="secondary-action" data-archive-view="${includeArchived ? 'shown' : 'hidden'}" href="/?${escapeHtml(parameters.toString())}">${includeArchived ? 'Hide archived' : 'Show archived'}</a>`;
}

function recordTitle(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
): string {
  return listRecordTitle(context.surface, record, context);
}

function listRecordTitle(
  surface: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  linkContext?: Pick<SurfaceComponentContext, 'view'>,
): string {
  const displayFieldId = linkContext
    ? readCompiledSurfaceDataBinding(linkContext.view, surface).displayFieldId
    : undefined;
  const displayValue = displayFieldId
    ? labelOrName(
        linkContext!.view.projections.query.payload,
        record,
        displayFieldId,
        record.displayValues?.[displayFieldId] ??
          record.values[displayFieldId] ??
          null,
      )
    : Object.values(record.displayValues ?? {}).find(
        (value) => typeof value === 'string' && value.trim().length > 0,
      );
  if (typeof displayValue === 'string' && displayValue.trim().length > 0)
    return displayValue;
  // UX-FORM-QUIET: a declared title field left blank names the kind of
  // record, not its storage id; with no title field the id still names it.
  return displayFieldId
    ? `Untitled ${entityLabel(surface)}`
    : shortIdentity(record.recordId);
}

const previewTypeLabels: Record<StaffLineValueType, string> = {
  text: 'Text',
  number: 'Whole number',
  exactDecimal: 'Decimal (up to 20 whole digits and 9 decimal places)',
  date: 'Date',
  yesNo: 'Yes or no',
};

const lineFormatLabels: Record<StaffLineColumn['format'], string> = {
  shortCode: 'Case-sensitive code (up to 32 characters)',
  code: 'Case-sensitive code (up to 80 characters)',
  exactDecimal: 'Exact decimal (38 digits, 18 decimal places)',
  money: 'Money in the record’s currency',
};

function lineColumnControls(columns: readonly StaffLineColumn[]): string {
  return (
    `<details class="draft-more"${columns.length ? ' open' : ''}><summary>Required fields on each line</summary>` +
    '<p>Name up to three fields. Leave a name blank to skip that field. Choosing Money adds one required Currency field to the record.</p>' +
    [1, 2, 3]
      .map((slot) => {
        const column = columns[slot - 1];
        const choices = STAFF_LINE_FORMATS.map(
          (format) =>
            `<option value="${format}"${column?.format === format ? ' selected' : ''}>${lineFormatLabels[format]}</option>`,
        ).join('');
        return (
          `<label>Field ${slot} name<input name="previewColumn${slot}" maxlength="80" value="${escapeHtml(column?.label ?? '')}"></label>` +
          `<label>Field ${slot} format<select name="previewFormat${slot}">${choices}</select></label>`
        );
      })
      .join('') +
    '</details>'
  );
}

function referenceControls(
  placement: 'header' | 'line',
  choices: readonly StaffLineReference[],
  reference?: StaffLineReference,
): string {
  if (!choices.length) return '';
  const header = placement === 'header';
  const control = header ? 'previewHeaderLink' : 'previewLink';
  const summary = header
    ? 'Add a link to each record'
    : 'Link each line to a record';
  const scope = header ? 'record' : 'line';
  const typeLabel = header ? 'Record link type' : 'Linked record type';
  const nameLabel = header ? 'Record link name' : 'Link name';
  const options = choices
    .map(
      ({ target, label }) =>
        `<option value="${escapeHtml(target)}"${target === reference?.target ? ' selected' : ''}>${escapeHtml(label)}</option>`,
    )
    .join('');
  return (
    `<details class="draft-more"${reference ? ' open' : ''}><summary>${summary}</summary>` +
    `<p>Choose a record type and name the link to require it on every ${scope}.</p>` +
    `<label>${typeLabel}<select name="${control}"><option value="">No link</option>${options}</select></label>` +
    `<label>${nameLabel}<input name="${control}Label" maxlength="80" value="${escapeHtml(reference?.label ?? '')}"></label>` +
    '</details>'
  );
}

// APPROVAL-FORM-1: the approval of a move (staff-approval-screen.ts).
const moveValue = ({ entity, action }: StaffApprovalChoice) =>
  `${entity}|${action}`;

// APPROVE-BY-AMOUNT-1: the amount and who approves above each limit, posted.
type ByAmount = NonNullable<StaffApprovalChoice['byAmount']>;
const amountValue = ({ of, fieldId }: Pick<ByAmount, 'of' | 'fieldId'>) =>
  `${of}|${fieldId ?? ''}`;
const byValue = ({ approver }: ByAmount['steps'][number]) =>
  approver.kind === 'owner' ? STAFF_APPROVAL_OWNER : approver.roleKey;

/** Who approves from which amount: the amount, then up to three limits. */
function approvalLimits(screen: StaffApprovalScreen): string {
  const offered = screen.types.filter((type) => type.amounts?.length);
  if (!offered.length) return '';
  const chosen = (screen.request ?? screen.saved)?.byAmount;
  const option = (value: string, label: string, picked: boolean) =>
    `<option value="${escapeHtml(value)}"${picked ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  return (
    `<fieldset data-approval-amounts><legend>By amount (optional)</legend>` +
    '<p>Leave this empty when the same person approves every amount. Otherwise choose the amount and, for each limit, who approves above it. Up to the first limit, and exactly at it, nobody approves. Each next approver is asked after the one before.</p>' +
    `<p>${escapeHtml(ONE_PERSON_ONE_STEP_WORDS)}</p>` +
    '<label>Amount<select name="previewApprovalAmount">' +
    option('', 'The same for every amount', !chosen) +
    offered
      .map(
        (type) =>
          `<optgroup label="${escapeHtml(type.label)}">${type
            .amounts!.map((amount) => {
              const value = amountValue({ of: type.entity, ...amount });
              return option(
                value,
                `${type.label}: ${amount.label}${amount.currencyCode ? ` (${amount.currencyCode})` : amount.asksCurrency ? ' (choose the currency of the limits)' : ''}`,
                !!chosen && amountValue(chosen) === value,
              );
            })
            .join('')}</optgroup>`,
      )
      .join('') +
    '</select></label>' +
    '<label>Currency of the limits<select name="previewApprovalCurrency">' +
    option('', 'The currency of the amount', !chosen?.currencyCode) +
    STAFF_APPROVAL_CURRENCIES.map((code) =>
      option(code, code, chosen?.currencyCode === code),
    ).join('') +
    '</select></label>' +
    STAFF_APPROVAL_LIMITS.map(([above, by], at) => {
      const step = chosen?.steps[at];
      return (
        `<label>${at ? 'And above' : 'Above'} (limit ${String(at + 1)})<input name="${above}" inputmode="decimal" maxlength="30" value="${escapeHtml(step?.above ?? '')}"></label>` +
        `<label>Approved by (limit ${String(at + 1)})<select name="${by}">` +
        option('', 'Nobody more', !step) +
        screen.roles
          .map(({ roleKey, label }) =>
            option(roleKey, label, !!step && byValue(step) === roleKey),
          )
          .join('') +
        option(
          STAFF_APPROVAL_OWNER,
          'The owner',
          step?.approver.kind === 'owner',
        ) +
        '</select></label>'
      );
    }).join('') +
    '</fieldset>'
  );
}

function hiddenChoice(base: string, choice: StaffApprovalChoice): string {
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  return (
    hidden('previewBase', base) +
    hidden('previewLabel', 'Approval of a move') +
    hidden('previewApprovalMove', moveValue(choice)) +
    hidden('previewApprovalNeed', choice.required ? 'yes' : 'no') +
    hidden('previewApprovalRole', choice.roleKey ?? '') +
    (choice.requesterMayDecide ? hidden('previewApprovalAsker', 'yes') : '') +
    (choice.byAmount
      ? hidden('previewApprovalAmount', amountValue(choice.byAmount)) +
        hidden('previewApprovalCurrency', choice.byAmount.currencyCode ?? '') +
        choice.byAmount.steps
          .map((step, at) => {
            const [above, by] = STAFF_APPROVAL_LIMITS[at]!;
            return hidden(above, step.above) + hidden(by, byValue(step));
          })
          .join('')
      : '') +
    (choice.stock?.takeIn ?? [])
      .map((stage, at) =>
        hidden(
          STAFF_APPROVAL_STAGES[at]!,
          `${choice.stock!.early.includes(stage) ? 'early' : 'yes'}|${stage}`,
        ),
      )
      .join('')
  );
}

/** PAIRS-FIX-1: in which stages Take works, one answer for each stage. */
function approvalStockQuestion(screen: StaffApprovalScreen): string {
  const { stockQuestion } = screen;
  if (!stockQuestion) return '';
  const chosen = (screen.request ?? screen.saved)?.stock;
  const answer = (stage: string) =>
    !chosen
      ? undefined
      : chosen.early.includes(stage)
        ? 'early'
        : chosen.takeIn.includes(stage)
          ? 'yes'
          : 'no';
  return (
    `<fieldset data-approval-stock><legend>In which stages may ${escapeHtml(stockQuestion.label)} take goods from stock?</legend>` +
    '<p>Both answers go live together with the approval, or neither does.</p>' +
    stockQuestion.stages
      .slice(0, STAFF_APPROVAL_STAGES.length)
      .map(({ label, approved }, at) => {
        const option = (how: string, words: string) =>
          `<option value="${escapeHtml(`${how}|${label}`)}"${answer(label) === how ? ' selected' : ''}>${escapeHtml(words)}</option>`;
        return (
          `<label>${escapeHtml(label)}${approved ? ' (after the approval)' : ''}<select name="${STAFF_APPROVAL_STAGES[at]!}" required>` +
          '<option value="">Choose</option>' +
          option('no', 'Nothing is taken here') +
          (approved
            ? option('yes', 'Take works here')
            : option('early', 'Take works here, before the approval')) +
          '</select></label>'
        );
      })
      .join('') +
    '</fieldset>'
  );
}

/** The form: which move, whether it needs an approval, who approves. */
export function approvalForm(
  base: string,
  screen: StaffApprovalScreen,
): string {
  const filled = screen.request ?? screen.saved;
  const option = (value: string, label: string, chosen: boolean) =>
    `<option value="${escapeHtml(value)}"${chosen ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  const roleLabel = (key: string) =>
    screen.roles.find(({ roleKey }) => roleKey === key)?.label ?? key;
  const now = (
    approval:
      | {
          readonly roleKey?: string;
          readonly requesterMayDecide: boolean;
          readonly byAmount?: true;
        }
      | undefined,
  ) =>
    approval
      ? ` (approved by ${approval.byAmount ? 'amount' : approval.roleKey === undefined ? 'anyone who may' : roleLabel(approval.roleKey)}${approval.requesterMayDecide ? ', the asker too' : ''})`
      : '';
  const refusal = (field: 'move' | 'approver') =>
    screen.refusal?.field === field
      ? `<p role="alert" id="approval-refusal" data-approval-refusal="${field}">${escapeHtml(screen.refusal.message)}</p>`
      : '';
  const described = (field: 'move' | 'approver') =>
    screen.refusal?.field === field
      ? ' aria-invalid="true" aria-describedby="approval-refusal"'
      : '';
  const need = (value: 'yes' | 'no', label: string) =>
    `<label><input type="radio" name="previewApprovalNeed" value="${value}"${(filled?.required ?? true) === (value === 'yes') ? ' checked' : ''}> ${label}</label>`;
  return (
    (screen.saved && !screen.request
      ? '<p>Your saved approval draft is filled in. Preview it to check it again.</p>'
      : '') +
    (screen.blind ?? [])
      .map(
        (sentence) =>
          `<p role="note" data-approval-role-without-read>${escapeHtml(sentence)}</p>`,
      )
      .join('') +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}">` +
    '<input type="hidden" name="previewLabel" value="Approval of a move">' +
    `<label>Move<select name="previewApprovalMove" required${described('move')}><option value="">Choose a move</option>` +
    screen.types
      .map(
        (type) =>
          `<optgroup label="${escapeHtml(type.label)}">${type.moves
            .map((move) => {
              const value = `${type.entity}|${move.action}`;
              return option(
                value,
                `${type.label}: ${move.action}${now(move.approval)}`,
                !!filled && moveValue(filled) === value,
              );
            })
            .join('')}</optgroup>`,
      )
      .join('') +
    `</select></label>${refusal('move')}` +
    approvalStockQuestion(screen) +
    `<fieldset><legend>Before the move runs</legend>${need('yes', 'It needs an approval')}${need('no', 'It needs no approval')}</fieldset>` +
    `<label>Who approves<select name="previewApprovalRole"${described('approver')}>` +
    option('', 'Anyone who may approve it', filled?.roleKey === undefined) +
    screen.roles
      .map(({ roleKey, label }) =>
        option(roleKey, label, filled?.roleKey === roleKey),
      )
      .join('') +
    `</select></label>${refusal('approver')}` +
    approvalLimits(screen) +
    '<p>To name a staff role, do it in steps, each made live before the next: put the approval on, add its Approve permission and the permissions to read the record and its company (“legal_entity read”) to the role, then name the role here. Last, on the Decisions page, give the role again to everyone who already had it: until then they cannot approve, and the owner cannot approve alone in their place. Do the same after an approval was taken off and put back.</p>' +
    `<label><input type="checkbox" name="previewApprovalAsker" value="yes"${filled?.requesterMayDecide ? ' checked' : ''}> The person who asks may also decide</label>` +
    '<p>On a move that already needs an approval, choose another role to change only who approves. If the person who asks may decide there now, tick that box again. To change anything else, take the approval off first.</p>' +
    '<button type="submit">Preview approval</button></form>'
  );
}

/** One Customize slot while an approval is previewed; undefined: not ours. */
export function renderApprovalSlot(
  slot: string,
  base: string,
  screen: StaffApprovalScreen,
  reviewToken?: string,
): string | undefined {
  const { request } = screen;
  if (!request) return undefined;
  const terms = (screen.sentences ?? [])
    .map((sentence) => `<p>${escapeHtml(sentence)}</p>`)
    .join('');
  switch (slot) {
    case 'selection':
      return terms
        ? `<section class="panel"><h2>Approval of a move</h2>${terms}</section>`
        : '';
    case 'properties':
      return (
        '<aside class="panel"><h2>Approval of a move</h2>' +
        approvalForm(base, screen) +
        (screen.offer && terms
          ? `<form method="post">${hiddenChoice(base, request)}<input type="hidden" name="previewSave" value="${escapeHtml(screen.offer)}">${terms}<button type="submit">Save draft</button></form>`
          : '') +
        // APPROVAL-FORM-2: a separate decision on the saved approval.
        (reviewToken && terms
          ? `<form method="post">${hiddenChoice(base, request)}<input type="hidden" name="previewApprovalReview" value="${escapeHtml(reviewToken)}"><p>Ask another person to review this change.</p>${terms}<button type="submit">Send for review</button></form>`
          : '') +
        '</aside>'
      );
    case 'publishDiff':
      return terms
        ? `<section class="panel"><h2>Proposed change</h2>${terms}</section>`
        : '';
    default:
      return undefined;
  }
}

// RENTAL-FORMS-1: two forms of the signed-in Builder. Each lists only what
// the provider offers; preview, save and review repeat every check there.
const designOptions = (
  choices: readonly (readonly [value: string, label: string])[],
  selected?: string,
) =>
  choices
    .map(
      ([value, label]) =>
        `<option value="${escapeHtml(value)}"${value === selected ? ' selected' : ''}>${escapeHtml(label)}</option>`,
    )
    .join('');

type DesignValues = Readonly<Record<string, string | undefined>>;

/** SHARED-NAMES-1: the page of a person who may see a shared type's names. */
export function renderSharedNames(
  label: string,
  data: SharedNamesPage,
  url: URL,
  labelOf: (fieldId: string) => string,
  recordHref: (recordId: string) => string | null,
): string {
  const columns = data.fields.map(({ fieldId, shown }) => ({
    label: escapeHtml(labelOf(fieldId)),
    shown,
  }));
  const cells = (values: readonly string[]) =>
    columns.map(({ shown }, index) =>
      shown
        ? escapeHtml(values[index]!)
        : `<span class="muted" data-name-withheld>${NAME_NOT_SHOWN}</span>`,
    );
  const heading = `<header class="surface-heading"><div><h1>${escapeHtml(label)}</h1></div></header>${data.whole ? '<p role="note" data-shared-record>These records belong to every company. You see them here without the stock and figures of a company.</p>' : '<p role="note" data-shared-names-only>You see only the name, and the code or number, of these records. Everything else is not shown to you.</p>'}`;
  if (data.kind === 'record')
    return `${heading}<section class="panel"><dl>${cells(data.rows[0]!.values)
      .map(
        (cell, index) =>
          `<div><dt>${columns[index]!.label}</dt><dd>${cell}</dd></div>`,
      )
      .join('')}</dl></section>`;
  const page = (number: number) => {
    const next = new URLSearchParams(url.searchParams);
    next.set('page', String(number));
    return escapeHtml(`${url.pathname}?${next.toString()}`);
  };
  return (
    `${heading}<form method="get" role="search"><input type="hidden" name="surface" value="${escapeHtml(url.searchParams.get('surface') ?? '')}">` +
    `<label>Search names and codes <input type="search" name="q" maxlength="200" value="${escapeHtml(data.search)}"></label> <button type="submit">Search</button></form>` +
    `<p>${String(data.total)} matching records</p>` +
    `<div class="table-scroll"><table><thead><tr>${columns
      .map((column) => `<th scope="col">${column.label}</th>`)
      .join('')}</tr></thead><tbody>${data.rows
      .map(({ recordId, values }) => {
        const href = recordHref(recordId);
        return `<tr data-record-id="${escapeHtml(recordId)}">${cells(values)
          .map(
            (cell, index) =>
              `<td data-column-label="${columns[index]!.label}">${index === 0 && href ? `<a href="${escapeHtml(href)}">${cell}</a>` : cell}</td>`,
          )
          .join('')}</tr>`;
      })
      .join('')}</tbody></table></div>` +
    (!data.more && data.total > data.page * SHARED_NAMES_PAGE_SIZE
      ? '<p role="note">This list stops here. Search to find the other records.</p>'
      : '') +
    `<nav aria-label="Pages">${data.page > 1 ? `<a href="${page(data.page - 1)}">Previous</a> ` : ''}${data.more ? `<a href="${page(data.page + 1)}">Next</a>` : ''}</nav>`
  );
}

const EXCHANGE_BOX =
  'The booked one can be exchanged for another while the booking goes on';
function bookedRecordForm(
  base: string,
  offers: StaffDesignOffers,
  values: DesignValues,
): string {
  return (
    '<p>Create a record type that books one named thing for an agreed time, with Hand over and Return. It belongs to your company.</p>' +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}"><input type="hidden" name="designKind" value="bookedRecord">` +
    `<label>Booking record name<input name="previewLabel" maxlength="80" required value="${escapeHtml(values.previewLabel ?? '')}"></label>` +
    `<label>Customer record type<select name="designParty" required><option value="">Choose a record type</option>${designOptions(
      offers.parties.map((p) => [p.target, p.label]),
      values.designParty,
    )}</select></label>` +
    `<label>Customer link name<input name="designPartyLabel" maxlength="80" required value="${escapeHtml(values.designPartyLabel ?? 'Customer')}"></label>` +
    `<label>What is booked<select name="designBooked"><option value="">A new record type, named below</option>${designOptions(
      offers.bookable.map((p) => [p.target, p.label]),
      values.designBooked,
    )}</select></label>` +
    `<label>Name of what is booked<input name="designBookedLabel" maxlength="80" value="${escapeHtml(values.designBookedLabel ?? '')}"></label>` +
    `<label><input type="checkbox" name="designExchange" value="1"${values.designExchange ? ' checked' : ''}> ${EXCHANGE_BOX}</label>` +
    `<label>Stages<select name="designStages">${designOptions(
      [
        ['', 'No stages'],
        ['yes', 'Quote, approval, contract, close'],
      ],
      values.designStages ?? '',
    )}</select></label>` +
    '<p>With stages, a quote is approved before it is contracted, and the booking can be held only once it is contracted.</p>' +
    `<label>Who approves the quote<select name="designApprover">${designOptions(
      [
        ['', 'Anyone who may approve it'],
        ...offers.roles.map((r) => [r.roleKey, r.label] as const),
      ],
      values.designApprover ?? '',
    )}</select></label>` +
    `<label>May the person who asks also approve it<select name="designAsker">${designOptions(
      [
        ['', 'No, somebody else decides'],
        ['yes', 'Yes, they may decide themself'],
      ],
      values.designAsker ?? '',
    )}</select></label>` +
    '<p>If you work alone, choose Yes, or name a staff role that nobody holds: the owner then decides until somebody else may approve. Only a role with all permissions can be named here. To let another role approve, make this live first, add its Approve permission and the permissions to read the record and its company to that role, name the role with “Approval of a move”, and give the role again to everyone who has it.</p>' +
    // BOOKED-STAGES-1: amounts a person types; a price rule charges on its own.
    [1, 2, 3]
      .map(
        (at) =>
          `<label>Amount ${String(at)} name (optional)<input name="designAmount${String(at)}" maxlength="80" value="${escapeHtml(values[`designAmount${String(at)}`] ?? '')}"></label>`,
      )
      .join('') +
    (offers.stock
      ? `<label>Stock<select name="designStock">${designOptions(
          [
            ['', 'Hand over and Return move no stock'],
            ['yes', 'Hand over and Return move one unit of stock'],
          ],
          values.designStock ?? '',
        )}</select></label>` +
        '<p>Stock needs a new record type that is booked. It gets these three links.</p>' +
        (
          [
            ['designStockItem', 'Stock item link name', 'Stock item'],
            ['designStockHome', 'Link name for where it is kept', 'Kept at'],
            ['designStockOut', 'Link name for where it is out', 'Out at'],
          ] as const
        )
          .map(
            ([name, words, usual]) =>
              `<label>${words}<input name="${name}" maxlength="80" value="${escapeHtml(values[name] ?? usual)}"></label>`,
          )
          .join('')
      : '') +
    '<p>A document to sign needs the stages.</p>' +
    contractFields(
      BOOKED_STAGES.contract,
      ['Name', 'Currency', 'Starts at', 'Ends at'],
      values,
    ) +
    '<button type="submit">Preview booking record</button></form>'
  );
}

function priceRuleForm(
  base: string,
  rule: StaffDesignOffers['rules'][number],
  values: DesignValues,
): string {
  // Start and end are chosen by what their labels say, never by order;
  // when no label says it, the person chooses.
  const byLabel = (words: RegExp) => {
    const found = rule.dateTimes.filter((c) => words.test(c.label));
    return found.length === 1 ? found[0]!.id : undefined;
  };
  const pick = (
    label: string,
    name: string,
    choices: readonly { readonly id: string; readonly label: string }[],
    selected = choices.length === 1 ? choices[0]!.id : undefined,
  ) =>
    `<label>${label}<select name="${name}" required><option value="">Choose a field</option>${designOptions(
      choices.map((c) => [c.id, c.label]),
      values[name] ?? selected,
    )}</select></label>`;
  return (
    (rule.rules.length
      ? `<p>Price rules it has already: <strong>${escapeHtml(rule.rules.join(', '))}</strong>. All of them go onto one invoice.</p>`
      : '') +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}"><input type="hidden" name="designKind" value="priceRule"><input type="hidden" name="designRecord" value="${escapeHtml(rule.record)}">` +
    `<label>Price rule name<input name="previewLabel" maxlength="23" required value="${escapeHtml(values.previewLabel ?? '')}"></label>` +
    `<label>The price is<select name="designUnit">${designOptions(
      PRICE_UNITS.map((unit) => [unit, PRICE_UNIT_WORDS[unit]]),
      values.designUnit ?? 'day',
    )}</select></label><p>${escapeHtml(REPEATING_PRICE_WORDS)}</p><p>${escapeHtml([PRICING_WINDOW_WORDS.calendarMonth, CALENDAR_PRICE_WORDS.example, CALENDAR_PRICE_WORDS.remade].join(' '))}</p>` +
    `<fieldset><legend>More time prices in this rule (optional)</legend><p>With several, the cheapest combination is charged: a price for 4 weeks (28 days), the usual long price, is used for three weeks when it costs less than three week prices. ${escapeHtml(PRICING_WINDOW_WORDS.serviceTerm)} ${escapeHtml(PRICE_LENGTH_WORDS)}</p>${TIME_PRICE_UNITS.map(
      (unit) =>
        `<label><input type="checkbox" name="${alsoControl(unit)}" value="1"${values[alsoControl(unit)] ? ' checked' : ''}>Also ${escapeHtml(PRICE_UNIT_WORDS[unit])}</label>`,
    ).join(
      '',
    )}<p>Or month by month. With a month price: ${escapeHtml(PRICING_WINDOW_WORDS.month)} Without one: ${escapeHtml(PRICING_WINDOW_WORDS.fourWeek)} ${escapeHtml(EACH_PERIOD_WORDS)}</p><label><input type="checkbox" name="${EACH_PERIOD_CONTROL}" value="1"${values[EACH_PERIOD_CONTROL] ? ' checked' : ''}>Price each month on its own instead</label></fieldset>` +
    `<label>Price currency<select name="designCurrency">${designOptions(
      PRICE_CURRENCIES.map((code) => [code, code]),
      values.designCurrency,
    )}</select></label>` +
    `<label>Which time counts<select name="designSource"><option value="">The agreed time, start to end</option>${designOptions(
      rule.slots.map((slot) => [
        slot.id,
        `The actual time, hand-over to return of ${slot.label}`,
      ]),
      values.designSource,
    )}</select></label>` +
    (rule.slots.length
      ? `<label>If it comes back early (actual time only)<select name="designEarly">${designOptions(
          EARLY_RETURNS.map((key) => [key, EARLY_RETURN_WORDS[key]]),
          values.designEarly,
        )}</select></label><label>When it goes out earlier than agreed (actual time only)<select name="${EARLY_START_CONTROL}">${designOptions(
          EARLY_STARTS.map((key) => [key, EARLY_START_WORDS[key]]),
          values[EARLY_START_CONTROL] ?? 'agreedStart',
        )}</select></label>`
      : '<input type="hidden" name="designEarly" value="actualEnd">') +
    (rule.pricedBy?.length
      ? `<label>Its prices are<select name="${PRICED_BY_CONTROL}">${designOptions(
          [
            ['', 'The same for everything'],
            ...rule.pricedBy.map(
              (by) => [by.id, `Can differ for ${by.label}`] as const,
            ),
          ],
          values[PRICED_BY_CONTROL],
        )}</select></label>${rule.closed?.fillGaps ? `<p>When a price is left out, use the price for everyone: ${escapeHtml(rule.closed.fillGaps)}</p>` : `<label><input type="checkbox" name="${FILL_GAPS_CONTROL}" value="1"${values[FILL_GAPS_CONTROL] ? ' checked' : ''}>When a price is left out, use the price for everyone (only when prices can differ)</label>`}<p>${escapeHtml(PRICED_BY_ORDER)} ${escapeHtml(GAPS_WORDS.leave)}</p>`
      : rule.closed?.pricedBy
        ? `<p>Prices that can differ, for one record, type or customer: ${escapeHtml(rule.closed.pricedBy)}</p>`
        : '') +
    `<label>When it is billed<select name="designSchedule">${designOptions(
      [
        [
          '',
          'As usual for these prices: with a price per 4 weeks beside others, at least every 28 days and as soon as the 28-day price is reached; a fixed amount that repeats, when each period has ended; else once, when it has ended',
        ],
        ...PRICE_SCHEDULES.map(
          (key) => [key, PRICE_SCHEDULE_WORDS[key]] as const,
        ),
      ],
      values.designSchedule,
    )}</select></label><p>${escapeHtml(PRICE_REACHED_WORDS)}</p><p>${escapeHtml(`${CALENDAR_MONTH_WORDS.cut} ${CALENDAR_MONTH_WORDS.together} Beside shorter prices: ${CALENDAR_MONTH_WORDS.whole}`)}</p>` +
    `<fieldset><legend>Percentages of the time charged (optional)</legend><p>This form takes them only for prices that are billed at least every 28 days and as soon as the 28-day price is reached. ${escapeHtml(PERCENTAGES_WORDS)}</p>${PERCENTAGE_CONTROLS.map(
      (control, at) =>
        `<label>Percentage ${String(at + 1)} name<input name="${control}" maxlength="40" value="${escapeHtml(values[control] ?? '')}"></label>`,
    ).join('')}</fieldset>` +
    pick('Who pays', 'designCustomer', rule.customers) +
    pick('Record currency', 'designCurrencyField', rule.currencies) +
    pick(
      'Agreed start',
      'designStart',
      rule.dateTimes,
      byLabel(/\b(?:starts?|begins?)\b/iu),
    ) +
    pick(
      'Agreed end',
      'designEnd',
      rule.dateTimes,
      byLabel(/\b(?:ends?|until)\b/iu),
    ) +
    `<label>Time zone<input name="designZone" maxlength="100" required placeholder="America/Edmonton" value="${escapeHtml(values.designZone ?? '')}"></label>` +
    `<label>Invoice to use<select name="designInvoice">${rule.rules.length && rule.invoices.length ? '' : '<option value="">A new invoice, named below</option>'}${designOptions(
      rule.invoices.map((i) => [
        invoiceKey(i),
        i.roleId
          ? `${i.label}, posted as ${postingRoleLabel(i.roleId)}`
          : i.label,
      ]),
      values.designInvoice,
    )}</select></label>` +
    `<label>New invoice name<input name="designInvoiceLabel" maxlength="80" value="${escapeHtml(values.designInvoiceLabel ?? '')}"></label>` +
    `<label>New invoice number prefix<input name="designInvoicePrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" value="${escapeHtml(values.designInvoicePrefix ?? '')}"></label>` +
    '<p>This sets no amount. Publish the price on one of the records after this is live.</p>' +
    '<button type="submit">Preview price rule</button></form>'
  );
}

/** The folded sections on a plain Builder page. */
function designForms(base: string, design: StaffDesignScreen): string {
  const section = (title: string, content: string) =>
    `<details class="draft-more"><summary>${escapeHtml(title)}</summary>${content}</details>`;
  return (
    (design.offers.parties.length
      ? section(
          'New record with a booked period',
          bookedRecordForm(base, design.offers, {}),
        )
      : '') +
    design.offers.rules
      .map((rule) =>
        section(`Price rule for ${rule.label}`, priceRuleForm(base, rule, {})),
      )
      .join('')
  );
}

function renderDesignSlot(
  slot: string,
  base: string,
  design: StaffDesignScreen,
  reviewToken?: string,
): string | undefined {
  const { request, offers, sentences } = design;
  if (!request) return undefined;
  const controls = staffDesignControls(request);
  const name = request.kind === 'priceRule' ? request.name : request.label;
  const title =
    request.kind === 'priceRule' ? 'Price rule' : 'Record with a booked period';
  const terms = sentences
    ? sentences.map((line) => `<p>${escapeHtml(line)}</p>`).join('')
    : '';
  const hidden = controls
    .map(
      ([key, value]) =>
        `<input type="hidden" name="${key}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const decision = (
    control: string,
    token: string,
    words: string,
    button: string,
  ) =>
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}">${hidden}<input type="hidden" name="${control}" value="${escapeHtml(token)}"><p>${words} <strong>${escapeHtml(name)}</strong>.</p>${terms}<button type="submit">${button}</button></form>`;
  switch (slot) {
    case 'selection':
      return terms
        ? `<section class="panel"><h2>${title}</h2>${terms}</section>`
        : '';
    case 'properties': {
      const values: DesignValues = Object.fromEntries(controls);
      const rule =
        request.kind === 'priceRule'
          ? offers.rules.find((r) => r.record === request.record)
          : undefined;
      return (
        '<aside class="panel">' +
        (design.refusal
          ? `<p role="alert" data-design-refusal>${escapeHtml(design.refusal)}</p>`
          : '') +
        `<h2>${title}</h2>` +
        (request.kind === 'bookedRecord'
          ? bookedRecordForm(base, offers, values)
          : rule
            ? priceRuleForm(base, rule, values)
            : '') +
        (design.offer && terms
          ? decision(
              'previewSave',
              design.offer,
              'Save the preview for',
              'Save draft',
            )
          : '') +
        (reviewToken && terms
          ? decision(
              'previewReview',
              reviewToken,
              'Ask for a review of',
              'Send for review',
            )
          : '') +
        '</aside>'
      );
    }
    case 'publishDiff':
      return terms
        ? `<section class="panel"><h2>Proposed change</h2>${terms}</section>`
        : '';
    default:
      return undefined;
  }
}

/** The words of a box, the same on a new and on an existing record type. */
function recordCostTerms(label: string): string {
  const name = escapeHtml(label);
  return `<p><strong>Cost on the record.</strong> With stock accounting, the cost of stock taken for a <strong>${name}</strong> is posted with that record, and the record shows it. Any number of record types can collect costs, and each cost belongs to one record. Manual journal lines can name only one of these types: the one the journal was set up with.</p>`;
}
function timeEntryTerms(label: string): string {
  return `<p><strong>Time entries.</strong> People with permission clock in and out on each <strong>${escapeHtml(label)}</strong> and can write a note when they clock out. Each person’s sign-in must be linked to their own contact with the Worker role. Time is not posted.</p><p>${escapeHtml(timeClockRulesSentence(RECOMMENDED_TIME_CLOCK_RULES))} Rules your business already has stay as they are.</p>`;
}
function customerInvoiceTerms(terms: {
  readonly invoice: string;
  readonly prefix: string;
  readonly customer: string;
  readonly amount: string;
  readonly receipt: StaffInvoiceReceipt | undefined;
  /** BILL-LINES-STAGE-1: the record's stages, and those it is billed in. */
  readonly stages: readonly BillStage[] | undefined;
  readonly chosen: readonly string[] | undefined;
}): string {
  const name = escapeHtml(terms.invoice);
  const { receipt } = terms;
  const billedIn = billStagesSentence(
    terms.stages,
    stageIdsOf(terms.stages, terms.chosen),
  );
  return (
    `<p>The customer invoice <strong>${name}</strong> uses number prefix <strong>${escapeHtml(terms.prefix)}</strong>, the <strong>${escapeHtml(terms.customer)}</strong> header link and the record’s currency. It uses the full original <strong>${escapeHtml(terms.amount)}</strong> on each unbilled line, even after a partial stock issue. New lines can be billed later. Zero amounts are skipped. Negative amounts block billing. ${billedIn && `${escapeHtml(billedIn)} `}Confirm separately to issue the invoice. This debits receivables and credits revenue. It does not collect payment.</p>` +
    (receipt
      ? `<p>Record a customer’s payment in <strong>${escapeHtml(receipt.label)}</strong> with number prefix <strong>${escapeHtml(receipt.prefix)}</strong>. Issuing it debits undeposited funds and credits receivables. Apply it to an issued <strong>${name}</strong> in a separate step using <strong>${escapeHtml(receipt.applicationLabel)}</strong>. The company, customer and currency must match.</p>`
      : '')
  );
}

/**
 * BUILDER-EXISTING-1: what the ticked boxes add to an existing record type,
 * and what that means for the records already there. The author, before saving
 * and before sending, reads the same sentences.
 */
function recordAdditionTerms(
  offers: RecordAdditionOffers,
  additions: RecordAdditions,
): string {
  const type = `<strong>${escapeHtml(offers.label)}</strong>`;
  const { invoice, goodsBack, finishedGoods, direct } = additions;
  if (direct) {
    const chosen = offers.direct?.choices.find(
      (c) => c.address === direct.address,
    );
    return `<p>${escapeHtml(chosen?.sentence ?? '')}</p><p>Nothing already stored on a record of ${type} changes when this goes live.</p>`;
  }
  if (finishedGoods) {
    const made = escapeHtml(finishedGoods.label);
    const undone = escapeHtml(finishedGoods.undoLabel);
    return (
      `<p>${type} gets the button <strong>Finish</strong>. It makes a draft <strong>${made}</strong> with what the record makes, how many and where; change the quantity, the place and the serial number there. <strong>Put into stock</strong> then shows what these goods cost before anybody confirms.</p>` +
      `<p>They cost what the record cost: the parts taken from stock for it, less what was put back, and the supplier bills whose lines name it. Nothing else counts. Hours of your own staff are not in the books, so they are not in it. When only some are finished, they take their share and the rest stays for the others; on the draft a person can say for how many the cost so far was.</p>` +
      '<p>Confirming debits inventory and credits the cost of sales and expense accounts the cost stands on. No new account is used, and no bill is made.</p>' +
      `<p><strong>${made}</strong> gets the button <strong>Take out of stock again</strong>. It makes a draft <strong>${undone}</strong> that is the exact mirror. It is refused once stock of that item left.</p>` +
      `<p>Whoever confirms either needs two rights: to put goods into stock on <strong>${made}</strong>, and to add a cost of a supplier bill to stock. With stock accounting, an administrator must enable both actions once on the company page. Without it they are refused.</p>` +
      (finishedGoods.makes
        ? ''
        : `<p>${type} gains an optional link, Makes, and an optional number, How many. Records that exist already have neither until somebody fills them in.</p>`)
    );
  }
  if (goodsBack) {
    const out = escapeHtml(goodsBack.label);
    const back = escapeHtml(goodsBack.againLabel);
    return (
      `<p>${type} gets the button <strong>Send goods back</strong>. It makes a draft <strong>${out}</strong> with every received line; keep the lines and quantities that go back. Marking it ready opens those quantities on the order again. Confirming it takes the goods out of stock at the cost they were received at.</p>` +
      `<p>Goods the supplier has not billed: the bill to come covers only what stays. Goods the supplier has billed wait as <strong>Returned, credit expected</strong> until the supplier’s credit is entered: use New credit note, against The goods sent back.</p>` +
      `<p><strong>${out}</strong> gets the button <strong>Take goods in again</strong>. It makes a draft <strong>${back}</strong> for goods of a billed return that come in again before they are credited. Goods that were not billed come in as a new ${type}.</p>` +
      '<p>With stock accounting, an administrator must enable both actions once on the company page. Closed books refuse them.</p>' +
      '<p>The rights to confirm <strong>Send goods back</strong> and <strong>Take goods in again</strong> are given by name only. The owner holds them. A role that holds every permission does not get them until you give them to it by name. The rights to see and draft these records reach roles that hold every permission.</p>' +
      `<p>Nothing already stored on a record of ${type} changes when this goes live. The button works on goods received before too.</p>`
    );
  }
  const picked = offers.invoice.choices.find(
    (c) => c.amount === invoice?.amount && c.customer === invoice.customer,
  );
  const ordered = offers.orderedOn?.choices.find(
    (c) => c.recordType === additions.orderedOn?.recordType,
  );
  return (
    (additions.timeEntries
      ? timeEntryTerms(offers.label) +
        `<p>Records of ${type} that exist already can be clocked on too. They have no time from before this goes live.</p>`
      : '') +
    (additions.recordCost
      ? recordCostTerms(offers.label) +
        `<p>On records of ${type} that exist already, only stock taken after this goes live is counted. Slips confirmed before keep the posting they had. With stock accounting, whoever confirms a take must be able to open the record it is for.</p>`
      : '') +
    (additions.partReturns
      ? `<p><strong>Part of a slip can come back.</strong> ${escapeHtml(PART_RETURNS_SENTENCE)}</p>` +
        `<p>Slips of ${type} confirmed before can come back in part too. What is back already stays back.</p>` +
        (offers.stockCaution && !additions.recordCost
          ? `<p>${escapeHtml(PUT_BACK_ACCOUNTS_CAUTION)}</p>`
          : '')
      : '') +
    (additions.returnCredit
      ? `<p><strong>${escapeHtml(RETURN_CREDIT_LABEL)}.</strong> ${escapeHtml(RETURN_CREDIT_SENTENCE)}</p>` +
        `<p>It works for goods of ${type} that came back before this goes live too. Credits entered by hand are counted; read the draft before you issue it.</p>`
      : '') +
    (ordered
      ? `<p><strong>What it is short of can be ordered for it.</strong> ${escapeHtml(ordered.sentence)}</p>` +
        `<p>Each line of <strong>${escapeHtml(ordered.label)}</strong> gains an optional link “For ${escapeHtml(offers.label)}”, and each record of it an optional date, Expected on. What was ordered before this goes live is for nobody.</p>`
      : '') +
    (invoice && picked
      ? customerInvoiceTerms({
          invoice: invoice.label,
          prefix: invoice.prefix,
          customer: picked.customerLabel,
          amount: picked.amountLabel,
          receipt: invoice.receipt,
          stages: offers.invoice.stages,
          chosen: invoice.stages,
        }) +
        `<p>Lines on records of ${type} that exist already can be billed too, at their full amount. The system does not know what you billed another way before: check an older record before you press Bill lines.</p>` +
        offers.billingCautions
          .map((sentence) => `<p>${escapeHtml(sentence)}</p>`)
          .join('')
      : '') +
    (additions.recordCost && offers.stockCaution
      ? `<p>${escapeHtml(offers.stockCaution)}</p>`
      : '') +
    `<p>Nothing already stored on a record of ${type} changes when this goes live. New permissions reach roles that hold every permission; other roles need them added.</p>`
  );
}

/** Only what the type does not have; each box not offered says why. */
function recordAdditionForm(
  base: string,
  offers: RecordAdditionOffers,
  given?: RecordAdditions,
): string {
  const {
    timeEntries: time,
    recordCost: cost,
    partReturns: parts,
    returnCredit: credit,
    orderedOn: order,
    invoice: bill,
    goodsBack: goods,
    finishedGoods: making,
  } = offers;
  const boxes = [
    time,
    cost,
    bill,
    ...(parts ? [parts] : []),
    ...(credit ? [credit] : []),
    ...(order ? [order] : []),
  ];
  const box = (
    offer: RecordAdditionOffers['timeEntries'],
    name: string,
    words: string,
    checked: boolean,
  ) =>
    offer.state === 'offered'
      ? `<label><input type="checkbox" name="${name}" value="yes"${checked ? ' checked' : ''}> ${words}</label>` +
        (offer.why
          ? `<p>${escapeHtml(offer.why)} Tick it together with another choice here.</p>`
          : '')
      : offer.state === 'present'
        ? ''
        : `<p data-addition-unavailable><strong>${words}:</strong> not possible. ${escapeHtml(offer.why ?? '')}</p>`;
  const field = (words: string, name: string, value = '') =>
    `<label>${words}<input name="${name}" maxlength="80" value="${escapeHtml(value)}"></label>`;
  const prefix = (words: string, name: string, value = '') =>
    `<label>${words}<input name="${name}" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" value="${escapeHtml(value)}"></label>`;
  const invoice = given?.invoice;
  const present = [
    ...(time.state === 'present' ? ['clocked time'] : []),
    ...(cost.state === 'present' ? ['the cost of taken stock'] : []),
    ...(parts?.state === 'present' ? ['returns of part of a slip'] : []),
    ...(credit?.state === 'present'
      ? ['a drafted credit for billed goods that came back']
      : []),
    ...(order?.state === 'present' ? ['ordering for its lines'] : []),
    ...(offers.direct?.state === 'present'
      ? ['delivery by the supplier to the customer']
      : []),
    ...(bill.state === 'present' ? ['billing of its lines'] : []),
    ...(goods?.state === 'present' ? ['goods that can go back'] : []),
    ...(making?.state === 'present'
      ? ['finished goods that go into stock']
      : []),
  ];
  return (
    (present.length
      ? `<p data-addition-present>${escapeHtml(offers.label)} already has ${present.join(' and ')}.</p>`
      : '') +
    (boxes.some((offer) => offer.state === 'offered')
      ? '<form method="post">'
      : '<div>') +
    `<input type="hidden" name="previewBase" value="${escapeHtml(base)}"><input type="hidden" name="previewLabel" value="${escapeHtml(offers.label)}"><input type="hidden" name="previewAdd" value="${escapeHtml(offers.entityId)}">` +
    box(
      time,
      'previewAddTime',
      'People clock in and out on each record',
      given?.timeEntries === true,
    ) +
    box(
      cost,
      'previewAddCost',
      'Record the cost of taken stock on each record',
      given?.recordCost === true,
    ) +
    (parts
      ? box(
          parts,
          'previewAddPartReturns',
          'Part of a slip can come back',
          given?.partReturns === true,
        )
      : '') +
    (credit
      ? box(
          credit,
          'previewAddReturnCredit',
          'Offer a filled-in credit draft when billed goods came back',
          given?.returnCredit === true,
        )
      : '') +
    (order?.state === 'offered'
      ? '<label>Order what its lines are short of on<select name="previewAddOrderedOn"><option value="">Not now</option>' +
        order.choices
          .map(
            (c) =>
              `<option value="${escapeHtml(c.recordType)}"${c.recordType === given?.orderedOn?.recordType ? ' selected' : ''}>${escapeHtml(c.label)}</option>`,
          )
          .join('') +
        '</select></label>'
      : order?.state === 'unavailable'
        ? `<p data-addition-unavailable><strong>Order what its lines are short of:</strong> not possible. ${escapeHtml(order.why ?? '')}</p>`
        : '') +
    (bill.state === 'offered'
      ? `<details class="draft-more"${invoice ? ' open' : ''}><summary>Customer invoice for its lines</summary>` +
        '<p>Fill in all three fields to bill each unbilled line at its full amount. Leave all three blank to skip invoicing.</p>' +
        field('Invoice record name', 'previewAddBill', invoice?.label) +
        '<label>Bill this amount to this customer<select name="previewAddBillFrom"><option value="">Choose an amount and a customer</option>' +
        bill.choices
          .map(
            (c) =>
              `<option value="${escapeHtml(`${c.amount}|${c.customer}`)}"${c.amount === invoice?.amount && c.customer === invoice.customer ? ' selected' : ''}>${escapeHtml(`${c.amountLabel} · ${c.customerLabel}`)}</option>`,
          )
          .join('') +
        '</select></label>' +
        prefix(
          'Invoice number prefix',
          'previewAddBillPrefix',
          invoice?.prefix,
        ) +
        (bill.stages
          ? billStageBoxes('previewAddBillStage', bill.stages, invoice?.stages)
          : '') +
        '<p>Start with a capital letter. Use up to 8 capital letters or digits.</p>' +
        '<p>To record customer payments against this invoice too, fill in all three fields below. Leave all three blank to add payments later.</p>' +
        field(
          'Payment record name',
          'previewAddReceipt',
          invoice?.receipt?.label,
        ) +
        prefix(
          'Payment number prefix',
          'previewAddReceiptPrefix',
          invoice?.receipt?.prefix,
        ) +
        field(
          'Payment application record name',
          'previewAddApplication',
          invoice?.receipt?.applicationLabel,
        ) +
        '</details>'
      : bill.state === 'present'
        ? ''
        : `<p data-addition-unavailable><strong>Customer invoice for its lines:</strong> not possible. ${escapeHtml(bill.why ?? '')}</p>`) +
    (boxes.some((offer) => offer.state === 'offered')
      ? '<button type="submit">Preview additions</button></form>'
      : '</div>') +
    directForm(base, offers, given?.direct) +
    goodsBackForm(base, offers, given?.goodsBack) +
    finishedGoodsForm(base, offers, given?.finishedGoods)
  );
}

/** MAKE-STOCK-1: a change of its own, so a form of its own. */
function finishedGoodsForm(
  base: string,
  offers: RecordAdditionOffers,
  given: RecordAdditions['finishedGoods'],
): string {
  const { finishedGoods: offer } = offers;
  if (!offer || offer.state === 'present') return '';
  if (offer.state !== 'offered')
    return `<p data-addition-unavailable><strong>What it makes goes into stock:</strong> not possible yet. ${escapeHtml(offer.why ?? '')}</p>`;
  const chosen = given?.makes && `${given.makes.item}|${given.makes.quantity}`;
  return (
    '<h3>What it makes goes into stock</h3><p>Two new record types: one puts finished goods into stock at what the record cost, one takes them out again.</p>' +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}"><input type="hidden" name="previewLabel" value="${escapeHtml(offers.label)}"><input type="hidden" name="previewAdd" value="${escapeHtml(offers.entityId)}">` +
    '<label>What it makes, and how many<select name="previewAddMakes"><option value="new">Add an item link “Makes” and a number “How many”</option>' +
    offer.choices
      .map(({ item, quantity, itemLabel, quantityLabel }) => {
        const value = `${item}|${quantity}`;
        return `<option value="${escapeHtml(value)}"${value === chosen ? ' selected' : ''}>${escapeHtml(`${itemLabel} · ${quantityLabel}`)}</option>`;
      })
      .join('') +
    '</select></label>' +
    `<label>Record of finished goods<input name="previewAddFinished" maxlength="80" required value="${escapeHtml(given?.label ?? 'Finished goods')}"></label>` +
    `<label>Record of goods taken out again<input name="previewAddFinishUndone" maxlength="80" required value="${escapeHtml(given?.undoLabel ?? 'Finish undone')}"></label>` +
    '<button type="submit">Preview finished goods</button></form>'
  );
}

/** DROP-SHIP-1: a change of its own, so a form of its own. */
function directForm(
  base: string,
  offers: RecordAdditionOffers,
  given: RecordAdditions['direct'],
): string {
  const { direct } = offers;
  if (!direct || direct.state === 'present') return '';
  const title = 'The supplier delivers to the customer';
  if (direct.state !== 'offered')
    return `<p data-addition-unavailable><strong>${title}:</strong> not possible yet. ${escapeHtml(direct.why ?? '')}</p>`;
  return (
    `<h3>${title}</h3><p>A line can say that the supplier delivers it straight to the customer: cost and delivery are then recorded together, and nothing goes through your stock.</p>` +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}"><input type="hidden" name="previewLabel" value="${escapeHtml(offers.label)}"><input type="hidden" name="previewAdd" value="${escapeHtml(offers.entityId)}">` +
    '<label>The address to deliver to is in<select name="previewAddDirect" required><option value="">Choose a field</option>' +
    direct.choices
      .map(
        (c) =>
          `<option value="${escapeHtml(c.address)}"${c.address === given?.address ? ' selected' : ''}>${escapeHtml(c.label)}</option>`,
      )
      .join('') +
    '</select></label><button type="submit">Preview delivery by the supplier</button></form>'
  );
}

/** SUPPLIER-CREDIT-1: a change of its own, so a form of its own. */
function goodsBackForm(
  base: string,
  offers: RecordAdditionOffers,
  given: RecordAdditions['goodsBack'],
): string {
  const { goodsBack } = offers;
  if (!goodsBack || goodsBack.state === 'present') return '';
  if (goodsBack.state !== 'offered')
    return `<p data-addition-unavailable><strong>Goods can go back to the supplier:</strong> not possible. ${escapeHtml(goodsBack.why ?? '')}</p>`;
  return (
    '<h3>Goods can go back to the supplier</h3><p>Two new record types: one sends goods of an arrival back, one takes goods of a billed return in again.</p>' +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}"><input type="hidden" name="previewLabel" value="${escapeHtml(offers.label)}"><input type="hidden" name="previewAdd" value="${escapeHtml(offers.entityId)}">` +
    `<label>Record of goods sent back<input name="previewAddGoodsBack" maxlength="80" required value="${escapeHtml(given?.label ?? 'Sent back to supplier')}"></label>` +
    `<label>Record of goods taken in again<input name="previewAddGoodsAgain" maxlength="80" required value="${escapeHtml(given?.againLabel ?? 'Taken in again')}"></label>` +
    '<button type="submit">Preview goods back</button></form>'
  );
}

/** BILL-LINES-STAGE-1: "Billed in these stages", the same on both forms. */
function billStageBoxes(
  name: string,
  stages: readonly BillStage[],
  chosen: readonly string[] | undefined,
): string {
  return `<fieldset><legend>Billed in these stages (optional)</legend><p>${escapeHtml(BILL_STAGES_HINT)}</p>${stages
    .map(
      ({ label }, i) =>
        `<label><input type="checkbox" name="${name}${String(i)}" value="${escapeHtml(label)}"${chosen?.includes(label) ? ' checked' : ''}> ${escapeHtml(label)}</label>`,
    )
    .join(' ')}</fieldset>`;
}
/** The ticked ones, carried by Save draft and Send for review. */
const billStageControls = (
  name: string,
  stages: readonly BillStage[] | undefined,
  chosen: readonly string[] | undefined,
): string =>
  (stages ?? [])
    .map(({ label }, i) =>
      chosen?.includes(label)
        ? `<input type="hidden" name="${name}${String(i)}" value="${escapeHtml(label)}">`
        : '',
    )
    .join('');

/** The chosen boxes, carried by Save draft and Send for review. */
function recordAdditionControls(
  additions: RecordAdditions,
  stages: readonly BillStage[] | undefined,
): string {
  const { invoice } = additions;
  const receipt = invoice?.receipt;
  return (
    Object.entries({
      previewAddTime: additions.timeEntries && 'yes',
      previewAddCost: additions.recordCost && 'yes',
      previewAddPartReturns: additions.partReturns && 'yes',
      previewAddReturnCredit: additions.returnCredit && 'yes',
      previewAddOrderedOn: additions.orderedOn?.recordType,
      previewAddDirect: additions.direct?.address,
      previewAddGoodsBack: additions.goodsBack?.label,
      previewAddGoodsAgain: additions.goodsBack?.againLabel,
      previewAddFinished: additions.finishedGoods?.label,
      previewAddFinishUndone: additions.finishedGoods?.undoLabel,
      previewAddMakes:
        additions.finishedGoods &&
        (additions.finishedGoods.makes
          ? `${additions.finishedGoods.makes.item}|${additions.finishedGoods.makes.quantity}`
          : 'new'),
      previewAddBill: invoice?.label,
      previewAddBillPrefix: invoice?.prefix,
      previewAddBillFrom: invoice && `${invoice.amount}|${invoice.customer}`,
      previewAddReceipt: receipt?.label,
      previewAddReceiptPrefix: receipt?.prefix,
      previewAddApplication: receipt?.applicationLabel,
    })
      .map(([name, value]) =>
        value
          ? `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`
          : '',
      )
      .join('') +
    billStageControls('previewAddBillStage', stages, invoice?.stages)
  );
}

// STARTER-INSTALL-1: the starter app's steps and the next step's form.
const STARTER_STATES: Readonly<
  Record<StarterScreen['steps'][number]['state'], string>
> = {
  closed: 'Not started',
  open: 'Ready to preview',
  saved: 'Draft saved, not sent for review',
  waiting: 'Waiting',
  decision: 'Ready on Decisions',
  refused: 'Did not go live',
  passed: 'Left out',
  live: 'Live',
};

type StarterStepShown = StarterScreen['steps'][number];

/** The next step in order; none once every step is live. */
function nextStarterStep(starter: StarterScreen): StarterStepShown | undefined {
  return starter.steps.find((step) => step.state !== 'live');
}

function starterStepForm(
  token: string,
  step: StarterStepShown,
  names: StarterNames,
): string {
  const prefix = names.prefix;
  return (
    `<form method="post" data-starter-form="${escapeHtml(step.id)}"><input type="hidden" name="previewBase" value="${escapeHtml(token)}">` +
    `<input type="hidden" name="starterStep" value="${escapeHtml(step.id)}">` +
    `<label>Record type name<input name="previewLabel" maxlength="80" required value="${escapeHtml(names.name)}"></label>` +
    (names.second === undefined
      ? ''
      : `<label>${escapeHtml(step.secondLabel ?? 'Second record type name')}<input name="starterSecond" maxlength="80" required value="${escapeHtml(names.second)}"></label>`) +
    (prefix === undefined
      ? ''
      : `<label>Number prefix<input name="starterPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" required value="${escapeHtml(prefix)}"></label>` +
        '<p>Start with a capital letter. Use up to 8 capital letters or digits.</p>') +
    '<button type="submit">Preview step</button></form>'
  );
}

/** The step's whole request, as hidden inputs beside a token. */
function starterInputs(request: StarterRequest): string {
  return (
    `<input type="hidden" name="starterStep" value="${escapeHtml(request.step)}">` +
    (request.second === undefined
      ? ''
      : `<input type="hidden" name="starterSecond" value="${escapeHtml(request.second)}">`) +
    (request.prefix === undefined
      ? ''
      : `<input type="hidden" name="starterPrefix" value="${escapeHtml(request.prefix)}">`)
  );
}

/** The panel on a plain open: every step, and the next one's form. */
function starterPanel(token: string, starter: StarterScreen): string {
  const next = nextStarterStep(starter);
  const waits =
    next && ['waiting', 'decision', 'closed'].includes(next.state)
      ? next
      : undefined;
  return (
    `<section class="panel" data-starter="${escapeHtml(starter.id)}"><h2>Starter app: ${escapeHtml(starter.label)}</h2>` +
    `<p>${escapeHtml(starter.description)} Each step is previewed, saved, reviewed and approved like a change you design yourself. The lists already in the menu stay beside the new ones.</p><ol>` +
    starter.steps
      .map(
        (step) =>
          `<li data-starter-step="${escapeHtml(step.id)}" data-starter-state="${step.state}"><strong>${escapeHtml(step.names.name)}</strong>: ${STARTER_STATES[step.state]}.` +
          (step.reason && step.state !== 'live'
            ? ' ' + escapeHtml(step.reason)
            : '') +
          `<br>${escapeHtml(step.about)}</li>`,
      )
      .join('') +
    '</ol>' +
    (!next
      ? '<p>Every step is live. Set up the books on the company page before you post.</p>'
      : waits
        ? '<p><a href="">Check progress</a></p>'
        : `<h3>Next step: ${escapeHtml(next.names.name)}</h3>${starterStepForm(token, next, next.names)}`) +
    (starter.closed?.length
      ? `<details data-starter-closed><summary>Not open here yet: ${String(starter.closed.length)} more steps</summary><p>The owner can ask whoever set this system up to open them.</p><ul>${starter.closed.map((step) => `<li><strong>${escapeHtml(step.name)}</strong><br>${escapeHtml(step.about)}</li>`).join('')}</ul></details>`
      : '') +
    '</section>'
  );
}

/** One requested step: its names again, and why it was refused if it was. */
function starterStepPanel(
  token: string,
  starter: StarterScreen,
  request: StarterRequest,
  refusal: string | undefined,
  done: boolean,
): string {
  const step = starter.steps.find((one) => one.id === request.step);
  const editable =
    !done && step && ['open', 'saved', 'refused'].includes(step.state);
  return (
    (refusal === undefined
      ? ''
      : `<p role="alert" data-starter-refusal>${escapeHtml(refusal)}</p>`) +
    `<h2>Starter step: ${escapeHtml(request.name)}</h2>` +
    (step ? `<p>${escapeHtml(step.about)}</p>` : '') +
    (editable
      ? '<p>You can change the names and the number prefix here. The rest is the starter’s own design.</p>' +
        starterStepForm(token, step, {
          ...step.names,
          name: request.name,
          ...(step.names.second !== undefined && {
            second: request.second ?? '',
          }),
          ...(step.names.prefix !== undefined && {
            prefix: request.prefix ?? '',
          }),
        })
      : '') +
    '<p><a href="">Back to the starter app</a></p>'
  );
}

// BUILDER-REFUND-SCREEN-1: a refund of a published customer credit. The
// Builder offers only credits the provider found readable with their
// customer; preview and save repeat every check on the server.
function refundForm(base: string, refund: StaffRefundScreen): string {
  const request = refund.request ?? refund.saved;
  return (
    (refund.saved && !refund.request
      ? '<p>Your saved refund draft is filled in. Preview it to check the current terms before you send it for review.</p>'
      : '') +
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}">` +
    `<label>Refund record name<input name="previewLabel" maxlength="80" required value="${escapeHtml(request?.label ?? '')}"></label>` +
    '<label>Customer credit<select name="previewRefundCredit" required><option value="">Choose a credit type</option>' +
    refund.choices
      .map(
        (choice) =>
          `<option value="${escapeHtml(choice.credit)}"${choice.credit === request?.credit ? ' selected' : ''}>${escapeHtml(choice.label)} · ${escapeHtml(choice.customerLabel)}</option>`,
      )
      .join('') +
    '</select></label>' +
    // DEPOSIT-HOLD-1: the same credit, paid back now or held for a record.
    (refund.heldTargets?.length
      ? '<label>What to do with the credit<select name="previewRefundHeldFor"><option value="">Pay it back in cash</option>' +
        refund.heldTargets
          .map(
            ({ target, label }) =>
              `<option value="${escapeHtml(target)}"${target === request?.heldFor ? ' selected' : ''}>Hold it for a ${escapeHtml(label)} (owed back, not income)</option>`,
          )
          .join('') +
        '</select></label>'
      : '') +
    `<label>Refund number prefix<input name="previewRefundPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" required value="${escapeHtml(request?.prefix ?? '')}"></label>` +
    '<p>Start with a capital letter. Use up to 8 capital letters or digits.</p>' +
    `<label>Refund application record name<input name="previewRefundApplication" maxlength="80" required value="${escapeHtml(request?.applicationLabel ?? '')}"></label>` +
    '<button type="submit">Preview refund</button></form>'
  );
}

function refundTerms(refund: StaffRefundScreen): string {
  const terms = refund.terms;
  if (!terms) return '';
  if (terms.heldFor !== undefined)
    return (
      `<p>Issuing a <strong>${escapeHtml(terms.label)}</strong> with number prefix <strong>${escapeHtml(terms.prefix)}</strong> holds money from a <strong>${escapeHtml(terms.creditLabel)}</strong> for one <strong>${escapeHtml(terms.heldForLabel ?? '')}</strong>. It debits receivables and credits other current liabilities, so the money is owed back and never counts as income.</p>` +
      `<p>Each hold takes its whole amount from one posted credit through <strong>${escapeHtml(terms.applicationLabel)}</strong>, never more than that credit has left. The company, <strong>${escapeHtml(terms.customerLabel)}</strong> and currency must match.</p>` +
      '<p>To return the money or use it on an invoice, release the applied amount on the credit, then void the hold. The books show the money as owed back until the hold is voided, and the credit cannot be used before that.</p>' +
      '<p>The company needs one account for other current liabilities, or a choice in its account map. An account set aside for another company is never picked by itself.</p>' +
      '<p>This draft does not hold or move any money.</p>'
    );
  return (
    `<p>Issuing a refund in <strong>${escapeHtml(terms.label)}</strong> with number prefix <strong>${escapeHtml(terms.prefix)}</strong> debits receivables and credits cash. Each refund names the <strong>${escapeHtml(terms.customerLabel)}</strong> on the credit it repays.</p>` +
    `<p>Apply a <strong>${escapeHtml(terms.creditLabel)}</strong> credit to a refund separately using <strong>${escapeHtml(terms.applicationLabel)}</strong>. The company, customer and currency must match.</p>` +
    '<p>This draft does not pay anyone or move money through a bank.</p>'
  );
}

function renderRefundSlot(
  slot: string,
  base: string,
  invalid: boolean,
  refund: StaffRefundScreen,
  reviewToken?: string,
): string | undefined {
  const request = refund.request;
  if (!request) return undefined;
  const heldFor =
    request.heldFor === undefined
      ? ''
      : `<input type="hidden" name="previewRefundHeldFor" value="${escapeHtml(request.heldFor)}">`;
  const chosen =
    `<input type="hidden" name="previewBase" value="${escapeHtml(base)}">` +
    `<input type="hidden" name="previewLabel" value="${escapeHtml(request.label)}">` +
    `<input type="hidden" name="previewRefundCredit" value="${escapeHtml(request.credit)}">` +
    `<input type="hidden" name="previewRefundPrefix" value="${escapeHtml(request.prefix)}">` +
    `<input type="hidden" name="previewRefundApplication" value="${escapeHtml(request.applicationLabel)}">` +
    heldFor;
  switch (slot) {
    case 'selection':
      return refund.terms
        ? `<section class="panel"><h2>Customer refund</h2>${refundTerms(refund)}</section>`
        : '';
    case 'properties':
      return (
        '<aside class="panel">' +
        (invalid
          ? '<p role="alert">Choose a customer credit you can read and two distinct, unused record names.</p>'
          : '') +
        '<h2>New customer refund</h2>' +
        refundForm(base, refund) +
        (refund.offer && refund.terms
          ? `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}">` +
            `<input type="hidden" name="previewLabel" value="${escapeHtml(request.label)}">` +
            `<input type="hidden" name="previewRefundCredit" value="${escapeHtml(request.credit)}">` +
            `<input type="hidden" name="previewRefundPrefix" value="${escapeHtml(request.prefix)}">` +
            `<input type="hidden" name="previewRefundApplication" value="${escapeHtml(request.applicationLabel)}">` +
            heldFor +
            `<input type="hidden" name="previewSave" value="${escapeHtml(refund.offer)}">` +
            `<p>Save the preview for the refund <strong>${escapeHtml(request.label)}</strong>.</p>${refundTerms(refund)}<button type="submit">Save draft</button></form>`
          : '') +
        // BUILDER-REFUND-SUBMIT-1: a separate decision on the saved refund.
        (reviewToken && refund.terms
          ? `<form method="post">${chosen}` +
            `<input type="hidden" name="previewRefundReview" value="${escapeHtml(reviewToken)}">` +
            `<p>Ask another person to review the refund <strong>${escapeHtml(request.label)}</strong>.</p>${refundTerms(refund)}<button type="submit">Send for review</button></form>`
          : '') +
        '</aside>' +
        '<p class="panel">Open Customize on a larger screen to edit the record type.</p>'
      );
    case 'publishDiff':
      return refund.terms
        ? `<section class="panel"><h2>Proposed change</h2>${refundTerms(refund)}</section>`
        : '';
    default:
      return undefined;
  }
}

// ROLE-PUBLISH-SIGNED-1: a company staff role from permissions the release
// declares and the author holds. Preview, save and review repeat every check
// on the server; nobody holds the role until an owner assigns it.
// BATCH-250A fix (ruling): one plain line per existing role that may add or
// change a record but not view it; nothing is widened for it.
export function unreadRoles(role: StaffRoleScreen): string {
  return (role.unread ?? [])
    .map(
      (entry) =>
        `<p role="note" data-role-missing-view>The role <strong>${escapeHtml(entry.roleLabel)}</strong> may “${escapeHtml(entry.writeLabel)}” but cannot view that record, so its holders are refused that change: add “${escapeHtml(entry.readLabel)}” <code>${escapeHtml(entry.readId)}</code> to it.</p>`,
    )
    .join('');
}

/**
 * ROLE-CHOICES-1: the boxes, or the reason why they are not here yet. While
 * they are closed, a company that never had one reads nothing about them.
 */
function roleTicks(role: StaffRoleScreen): string {
  const ticked = (role.request ?? role.saved)?.ticks ?? [];
  if (!role.ticksOpen && !role.anyTicked && !ticked.length) return '';
  return (
    '<fieldset><legend>What this role may see and do beside its permissions</legend>' +
    (role.ticksOpen
      ? ROLE_CHOICE_ORDER.map(
          (tick) =>
            `<label><input type="checkbox" name="previewRoleChoice" value="${tick}"${ticked.includes(tick) ? ' checked' : ''}> ${escapeHtml(ROLE_CHOICE_LABELS[tick])}</label>`,
        ).join('') +
        `<p>${escapeHtml(ROLE_CHOICES_BESIDE)}</p>` +
        (role.ownFields ? `<p>${escapeHtml(role.ownFields)}</p>` : '')
      : `<p>${escapeHtml(ROLE_CHOICES_CLOSED)}</p>`) +
    '</fieldset>'
  );
}

/**
 * ROLE-CHOICES-1: nobody gains by a go-live alone. Who holds a role without
 * what its newer version adds is named, with the way to give it.
 */
export function rolesToGive(role: StaffRoleScreen | undefined): string {
  return (role?.waiting ?? [])
    .map(
      ({ roleLabel, people }) =>
        `<p role="note" data-role-to-give>The role <strong>${escapeHtml(roleLabel)}</strong> has a newer version that allows more. ${people.length === 1 ? 'This person holds the older one and does not have' : 'These people hold the older one and do not have'} what it adds until you give them the role again: ${people.map((name) => `<strong>${escapeHtml(name)}</strong>`).join(', ')}. <span data-staff-decisions>Give the role on Decisions</span></p>`,
    )
    .join('');
}

function roleForm(base: string, role: StaffRoleScreen): string {
  const filled = role.request ?? role.saved;
  const chosen = new Set(filled?.permissionIds ?? []);
  return (
    `<form method="post"><input type="hidden" name="previewBase" value="${escapeHtml(base)}">` +
    `<label>Role name<input name="previewLabel" maxlength="80" required value="${escapeHtml(filled?.label ?? '')}"></label>` +
    '<fieldset><legend>Permissions</legend>' +
    role.choices
      .map(
        (choice) =>
          `<label><input type="checkbox" name="previewRolePermission" value="${escapeHtml(choice.permissionId)}"${chosen.has(choice.permissionId) ? ' checked' : ''}> ${escapeHtml(choice.label)}</label>`,
      )
      .join('') +
    '</fieldset>' +
    `<label><input type="checkbox" name="previewRoleSharedNames" value="yes"${filled?.sharedNames ? ' checked' : ''}> ${escapeHtml(SHARED_NAMES_LABEL)}</label>` +
    `<p>Only names, codes and units, of the record types whose read permission you also tick: items and their other codes, contacts, locations, tax codes and price lists. ${escapeHtml(OWNER_BUILT_BESIDE_BOX)} The same goes for their lines. Untick it to take the names away.</p>` +
    roleTicks(role) +
    '<p>Use the name of an existing role to change its permissions.</p>' +
    unreadRoles(role) +
    '<button type="submit">Preview role</button></form>'
  );
}

export function roleTerms(role: StaffRoleScreen): string {
  const terms = role.terms;
  if (!terms) return '';
  const list = (items: readonly { label: string; permissionId: string }[]) =>
    '<ul>' +
    items
      .map(
        (item) =>
          `<li>${escapeHtml(item.label)} <code>${escapeHtml(item.permissionId)}</code></li>`,
      )
      .join('') +
    '</ul>';
  // L4: a name that selects an existing role changes that role; say so
  // before the permission list. Narrowing ruling: say who loses what.
  const losses = terms.losses;
  const lost = (losses?.lost ?? [])
    .map(
      (item) =>
        `<li>${escapeHtml(item.label)} <code>${escapeHtml(item.permissionId)}</code>: ${item.people === 1 ? '1 person' : `${item.people} people`}</li>`,
    )
    .join('');
  return (
    (terms.revises
      ? `<p role="note">This changes the existing role <strong>${escapeHtml(terms.revises.priorLabel)}</strong>.</p>`
      : '') +
    `<p>The role <strong>${escapeHtml(terms.label)}</strong> allows exactly:</p>${list(terms.permissions)}` +
    (terms.sharedNames
      ? `<p role="note" data-role-shared-names="${terms.sharedNames.on ? 'on' : 'off'}">${terms.sharedNames.on ? '<strong>Access change:</strong> ' : ''}${escapeHtml(terms.sharedNames.sentence)}</p>`
      : '') +
    (terms.ticks ?? [])
      .map(
        ({ tick, sentence }) =>
          `<p role="note" data-role-choice="${tick}"><strong>Access change: ${escapeHtml(ROLE_CHOICE_LABELS[tick])}.</strong> ${escapeHtml(sentence)}</p>`,
      )
      .join('') +
    (terms.revises
      ? (terms.revises.added.length
          ? `<p>Added to the current role:</p>${list(terms.revises.added)}`
          : '') +
        (terms.revises.removed.length
          ? `<p>Removed from the current role:</p>${list(terms.revises.removed)}`
          : '') +
        (terms.revises.sharedNames
          ? `<p>${terms.revises.sharedNames === 'added' ? 'Added to' : 'Removed from'} the current role: the names every company shares.</p>`
          : '') +
        (terms.revises.ticks
          ? (['added', 'removed'] as const)
              .flatMap((how) =>
                terms.revises!.ticks![how].map(
                  (tick) =>
                    `<p>${how === 'added' ? 'Added to' : 'Removed from'} the current role: ${escapeHtml(ROLE_CHOICE_LABELS[tick])}.</p>`,
                ),
              )
              .join('')
          : '') +
        // Review fix S1 / ruling 2: "nobody loses" only for a counted zero;
        // a count that was not read is said to be unavailable.
        (!losses
          ? '<p>The number of people who hold this role now is unavailable, so what they would lose is not shown.</p>'
          : losses.people === 0
            ? '<p>Nobody who holds this role now loses anything.</p>'
            : `<p>When this goes live, ${losses.people === 1 ? '1 person who holds this role loses' : `${losses.people} people who hold this role lose`}:</p><ul>${lost}</ul>`) +
        '<p>Nobody gains an added permission until an owner assigns this version.</p>'
      : '<p>Nobody holds it until an owner assigns it.</p>') +
    // REPAIR-EDGES-1: true for a sole owner too; Decisions says who may.
    '<p>It must be approved on Decisions before it goes live: by another person who may approve changes, or by you if you are the owner and nobody else can.</p>'
  );
}

function renderRoleSlot(
  slot: string,
  base: string,
  invalid: boolean,
  role: StaffRoleScreen,
  reviewToken?: string,
): string | undefined {
  const request = role.request;
  if (!request) return undefined;
  const chosen =
    `<input type="hidden" name="previewBase" value="${escapeHtml(base)}">` +
    `<input type="hidden" name="previewLabel" value="${escapeHtml(request.label)}">` +
    request.permissionIds
      .map(
        (id) =>
          `<input type="hidden" name="previewRolePermission" value="${escapeHtml(id)}">`,
      )
      .join('') +
    (request.sharedNames
      ? '<input type="hidden" name="previewRoleSharedNames" value="yes">'
      : '') +
    (request.ticks ?? [])
      .map(
        (tick) =>
          `<input type="hidden" name="previewRoleChoice" value="${tick}">`,
      )
      .join('');
  switch (slot) {
    case 'selection':
      return role.terms
        ? `<section class="panel"><h2>Staff role</h2>${roleTerms(role)}</section>`
        : '';
    case 'properties':
      return (
        '<aside class="panel">' +
        (invalid
          ? '<p role="alert">Choose permissions you hold and a name no other role uses.</p>'
          : '') +
        '<h2>Staff role</h2>' +
        rolesToGive(role) +
        roleForm(base, role) +
        (role.offer && role.terms
          ? `<form method="post">${chosen}` +
            `<input type="hidden" name="previewSave" value="${escapeHtml(role.offer)}">` +
            `<p>Save the preview for the role <strong>${escapeHtml(request.label)}</strong>.</p>${roleTerms(role)}<button type="submit">Save draft</button></form>`
          : '') +
        (reviewToken && role.terms
          ? `<form method="post">${chosen}` +
            `<input type="hidden" name="previewRoleReview" value="${escapeHtml(reviewToken)}">` +
            `<p>Send the role <strong>${escapeHtml(request.label)}</strong> for review.</p>${roleTerms(role)}<button type="submit">Send for review</button></form>`
          : '') +
        '</aside>'
      );
    case 'publishDiff':
      return role.terms
        ? `<section class="panel"><h2>Proposed change</h2>${roleTerms(role)}</section>`
        : '';
    default:
      return undefined;
  }
}

function renderFieldPreview(context: SurfaceComponentContext): string {
  const data = context.data;
  if (data?.status !== 'READY' || !data.fieldPreview || !data.records[0])
    return '';
  const {
    back,
    base,
    entityLabel,
    label,
    document,
    referenceChoices = [],
    chargeChoices,
    charge,
    bookingOffered,
    booking,
    chainChoices = [],
    chain,
    payableChoices = [],
    payable,
    savedPayable,
    additionOffers = [],
    additions,
    savedAdditions,
    receiptChoices = [],
    receipt,
    stockAvailable,
    stockCostAvailable,
    costSourceMissing,
    recordCostAvailable,
    plans = [],
    fieldType = 'text',
    invalid,
    offer,
    reviewOffer,
    outcome,
    reviewRefusal,
    saveRefused,
    reviewWithheld,
    refund,
    activationGiveUps = [],
    role,
    approval,
    design,
    assistant,
    assisted,
    starter,
    starterRequest,
    starterRefusal,
  } = data.fieldPreview;
  const record = data.records[0];
  const name = escapeHtml(label ?? '');
  const invoiceTarget = receiptChoices.find(
    (choice) => choice.target === receipt?.target,
  );
  const applicationName = escapeHtml(
    payable?.applicationLabel ?? receipt?.applicationLabel ?? '',
  );
  const suppliers = payableChoices.filter(
    (choice) => choice.target === payable?.target,
  );
  const supplier = suppliers.length === 1 ? suppliers[0] : undefined;
  const billPrefix = escapeHtml(payable?.prefix ?? '');
  const paymentName = escapeHtml(payable?.paymentLabel ?? '');
  const paymentPrefix = escapeHtml(payable?.paymentPrefix ?? '');
  const payableTerms =
    payable && supplier && !invalid
      ? `<p>Use <strong>${escapeHtml(supplier.label)}</strong> for the supplier on both records. Enter each expense bill manually in <strong>${name}</strong> with number prefix <strong>${billPrefix}</strong>. Issuing a bill debits expense and credits payables.</p>` +
        `<p>Record a payment in <strong>${paymentName}</strong> with number prefix <strong>${paymentPrefix}</strong>. Issuing a payment debits payables and credits cash. Apply it to a bill separately using <strong>${applicationName}</strong>. The company, supplier and currency must match.</p>` +
        (payable.stockCosts
          ? '<p>These records do not receive goods, match orders or transfer money through a bank.</p>' +
            `<p>On an issued bill of <strong>${name}</strong> a person can add a cost, such as freight or duty, to the goods it was for. It moves the amount from expense to stock, and to cost of sales for goods already gone, after a review that shows every cent. Two new rights go with it, one to add and one to undo. They are given by name only: you hold them, and nobody else until you name them on a role. It needs a company that keeps stock in the books, and a bill with sales tax is refused.</p>`
          : '<p>These records do not move stock, match orders or transfer money through a bank.</p>')
      : '';
  const receiptPrefix = escapeHtml(receipt?.prefix ?? '');
  const payingSupplier = invoiceTarget?.direction === 'payable';
  const hasBills = receiptChoices.some((c) => c.direction === 'payable');
  const hasInvoices = receiptChoices.some((c) => c.direction !== 'payable');
  const creditAccount = staffCreditRoleLabel(
    invoiceTarget?.direction,
    receipt?.creditRole,
  );
  const creditTerms =
    invoiceTarget &&
    creditAccount &&
    receipt?.creditRole === CREDIT_INVOICE_LINES
      ? `<p>Create <strong>${name}</strong> with number prefix <strong>${receiptPrefix}</strong> and a ${payingSupplier ? 'supplier' : 'customer'} link to <strong>${escapeHtml(invoiceTarget.customerLabel)}</strong>. Each credit names one issued <strong>${escapeHtml(invoiceTarget.label)}</strong>, and each of its lines names the line it takes back.</p>` +
        (payingSupplier
          ? '<p>Issuing a credit lowers payables and, for each line, the account that line was billed to. A line never takes back more than was billed, less what earlier credits of these lines took, and all credits used on a bill, of any kind, never take more than it billed. A bill with a credit cannot be voided until the credit is.</p>' +
            `<p>Use the credit on the bill with <strong>${applicationName}</strong>. What the bill no longer owes stays credit at the supplier, to use later.</p>`
          : '<p>Issuing a credit reverses the accounts the invoice was booked on, for each line the one it was billed to. A line never takes back more than was billed, less what earlier credits of these lines took, and all credits used on an invoice, of any kind, never take more than it billed. An invoice with a credit cannot be voided until the credit is.</p>' +
            '<p>A line credited in part stays billed. A line credited in full is asked for when the credit is issued: bill it again, or not. A line billed for what was taken from stock can also come back in part: give the <strong>Quantity</strong> that comes back, and that much no longer counts as billed. Goods that came back are billed again only when they are sent again. Without a quantity a part of it takes back an amount and frees nothing.</p>' +
            `<p>Use the credit on the invoice with <strong>${applicationName}</strong>. What the invoice no longer owes stays the customer’s credit, to refund or use later.</p>`) +
        `<p>A credit moves no stock and no money${invoiceTarget.taxed ? ', and gives back the sales tax of the lines it takes back' : ' and calculates no tax'}.</p>`
      : invoiceTarget &&
          creditAccount &&
          receipt?.creditRole === PRICE_DIFFERENCE_ROLE
        ? `<p>Create <strong>${name}</strong> with number prefix <strong>${receiptPrefix}</strong> and a supplier link to <strong>${escapeHtml(invoiceTarget.customerLabel)}</strong>. Each credit names one return, and each of its lines one line of that return, a quantity and the amount the supplier credits. It may credit a part; what is left keeps waiting.</p>` +
          '<p>Issuing a credit debits payables with what the supplier credits and clears what those goods were booked at. What is between them goes to <strong>Price difference</strong>, an account the company must have. Never more is credited than went back. A credit with sales tax is not possible.</p>' +
          `<p>Voiding a credit lets its goods wait again. Use the credit on an issued <strong>${escapeHtml(invoiceTarget.label)}</strong> with <strong>${applicationName}</strong>. A credit moves no stock and no money.</p>`
        : invoiceTarget && creditAccount
          ? `<p>Create <strong>${name}</strong> with number prefix <strong>${receiptPrefix}</strong>, lines with an amount and a ${payingSupplier ? 'supplier' : 'customer'} link to <strong>${escapeHtml(invoiceTarget.customerLabel)}</strong>. ` +
            (payingSupplier
              ? `Issuing a credit debits payables and credits <strong>${escapeHtml(creditAccount)}</strong>.</p>`
              : `Issuing a credit debits <strong>${escapeHtml(creditAccount)}</strong> and credits receivables.</p>`) +
            `<p>Apply the credit to an issued <strong>${escapeHtml(invoiceTarget.label)}</strong> using <strong>${applicationName}</strong>. The company, ${payingSupplier ? 'supplier' : 'customer'} and currency must match.</p>` +
            (invoiceTarget.choosesAccount
              ? `<p>${escapeHtml(invoiceTarget.lineCreditClosed ? ONE_ACCOUNT_LOWERED : ONE_ACCOUNT_FOR_ALL)}</p>`
              : '') +
            '<p>A credit moves no stock and no money, does not change what stock cost and calculates no tax. Enter the agreed amount.</p>'
          : '';
  const settlementTitle =
    receipt?.creditRole !== undefined
      ? 'New credit note'
      : invoiceTarget
        ? payingSupplier
          ? 'New supplier payment'
          : 'New customer receipt'
        : hasBills
          ? hasInvoices
            ? 'New payment or receipt'
            : 'New supplier payment'
          : 'New customer receipt';
  const receiptTerms =
    receipt && invoiceTarget && !invalid
      ? receipt.creditRole !== undefined
        ? creditTerms
        : payingSupplier
          ? `<p>Create <strong>${name}</strong> with number prefix <strong>${receiptPrefix}</strong> and a supplier link to <strong>${escapeHtml(invoiceTarget.customerLabel)}</strong>. Issuing a payment debits payables and credits cash.</p>` +
            `<p>Apply the payment to an issued <strong>${escapeHtml(invoiceTarget.label)}</strong> using <strong>${applicationName}</strong>. The company, supplier and currency must match. Publishing this design does not issue a bill or send money.</p>` +
            (invoiceTarget.stock
              ? '<p>Stock received into inventory cannot be expensed again. A draft bill cannot receive a payment.</p>'
              : '')
          : `<p>Create <strong>${name}</strong> with number prefix <strong>${receiptPrefix}</strong> and a customer link to <strong>${escapeHtml(invoiceTarget.customerLabel)}</strong>. ${receipt.goesTo ? 'Issuing a receipt debits the bank account and credits receivables. This money never waits for a deposit.' : 'Issuing a receipt debits undeposited funds and credits receivables. A bank deposit moves it to the bank.'}</p>` +
            `<p>Apply the payment to <strong>${escapeHtml(invoiceTarget.label)}</strong> in a separate step using <strong>${applicationName}</strong>. The company, customer and currency must match. Publishing this design does not record a payment.</p>`
      : '';
  const selected = chainChoices.filter(
    (choice) => choice.target === chain?.target,
  );
  const progressTarget = selected.length === 1 ? selected[0] : undefined;
  const nextName = escapeHtml(chain?.nextLabel ?? '');
  const chainTerms =
    chain && progressTarget && !invalid
      ? `<p>For each <strong>${escapeHtml(progressTarget.sourceLabel)}</strong> line, subtract quantities confirmed in <strong>${name}</strong> from those confirmed in <strong>${escapeHtml(progressTarget.label)}</strong>.</p>` +
        `<p>Staff can confirm up to the remaining quantity in <strong>${nextName}</strong>. Both new record types use the original line and its unit. They track quantities only and do not change stock, money or the plan.</p>`
      : '';
  const booked = {
    record: escapeHtml(booking?.record ?? ''),
    item: escapeHtml(booking?.itemLink ?? 'Stock item'),
    home: escapeHtml(booking?.homeLink ?? 'Kept at'),
    out: escapeHtml(booking?.outLink ?? 'Out at'),
  };
  const bookingTerms =
    booking && !invalid
      ? `<p>Create <strong>${booked.record}</strong>, each with a Name and three required links: <strong>${booked.item}</strong> to the item it is in stock, <strong>${booked.home}</strong> to where it sits when it is available, and <strong>${booked.out}</strong> to where it is when it is out.</p>` +
        `<p>Create <strong>${name}</strong>, each with a Name. One books one <strong>${booked.record}</strong> for chosen hours: Hold, Confirm, Cancel, Hand over and Return.</p>` +
        `<p>Hand over moves one of its item in stock from <strong>${booked.home}</strong> to <strong>${booked.out}</strong>, and Return moves it back to where it left from. The confirmation shows the item and both places. Moving this stock is its own permission. The value of stock does not change and nothing is posted to the books.</p>` +
        `<p>${booking.lateDays ? `A hand-over or return can be recorded up to ${String(booking.lateDays)} day${booking.lateDays === 1 ? '' : 's'} late, with a note.` : 'A hand-over or return can be recorded later the same day, with a note; not on a later day.'}</p>` +
        (booking.exchange
          ? `<p>${escapeHtml(
              slotExchangeSentence({
                role: booking.record,
                ownerLabel: label ?? '',
                resourceLabel: booking.record,
                movesStock: true,
              }),
            )}</p>`
          : '')
      : '';
  const { deliveries, accounts } = staffChargeOptions(
    chargeChoices,
    referenceChoices,
  );
  const delivery = deliveries.find(
    (choice) => choice.target === charge?.target,
  );
  const account = accounts.find((choice) => choice.target === charge?.account);
  const product = accounts.find(
    (option) =>
      deliveries.length && deliveries.every((d) => d.product === option.target),
  );
  const chargeLimit =
    '<p>Staff can save drafts only. This design does not issue charges, record payments, post entries or decide whether lines match.</p>';
  const canDesignBill =
    product &&
    deliveries.some((d) =>
      accounts.some((a) => d.suppliers?.includes(a.target)),
    );
  const billTerms =
    '<p>Issue opens a supplier bill. Void reverses it. The default account is Expense. Companies using stock accounting cannot post these lines to Expense. This design does not match or clear receipts or create payments.</p>';
  const comparisons = distinctStaffReferences([
    ...new Map(
      deliveries.flatMap((d) =>
        (d.comparisons ?? [])
          .filter(
            (o) =>
              d.suppliers?.includes(o.account) &&
              accounts.some((a) => a.target === o.account),
          )
          .map(
            (o) =>
              [
                o.target,
                { ...o, label: d.orderLabel + ' · ' + o.label },
              ] as const,
          ),
      ),
    ).values(),
  ]);
  const selection = charge?.comparison;
  const chosen =
    selection &&
    comparisons.find(
      (o) =>
        o.target ===
          selection.orderAccountRelationId +
            '|' +
            selection.orderUnitPriceFieldId &&
        o.account === charge?.account &&
        delivery?.comparisons?.some(
          (c) => c.target === o.target && c.account === o.account,
        ),
    );
  const comparisonForm = comparisons.length
    ? '<label>Original request · supplier link · unit price (optional)<select name="chargeComparison"><option value="">Leave comparison unset</option>' +
      comparisons
        .map(
          (o) =>
            '<option value="' +
            escapeHtml(o.target) +
            '"' +
            (chosen === o ? ' selected' : '') +
            '>' +
            escapeHtml(o.label) +
            '</option>',
        )
        .join('') +
      '</select></label>'
    : '';
  const chargeTerms =
    charge &&
    delivery &&
    account &&
    (!charge.product || charge.product === product?.target) &&
    (!selection || (charge.prefix && chosen)) &&
    (charge.prefix === undefined ||
      (charge.product &&
        /^[A-Z][A-Z0-9]{0,7}$/u.test(charge.prefix) &&
        delivery.suppliers?.includes(charge.account))) &&
    !invalid
      ? (charge.prefix
          ? `<p>Each <strong>${name}</strong> uses bill prefix <strong>${escapeHtml(charge.prefix)}</strong>. Enter Name, Currency and Document date. Link Supplier to <strong>${escapeHtml(account.label)}</strong>.</p>`
          : `<p>Each <strong>${name}</strong> needs a Name, a Currency and an Account linked to <strong>${escapeHtml(account.label)}</strong>.</p>`) +
        `<p>On each line, link Request to a <strong>${escapeHtml(delivery.orderLabel)}</strong> line and Delivery to a <strong>${escapeHtml(delivery.label)}</strong> line. Enter Amount, Billed quantity, Unit and Price. ${charge.product && product ? `Link Product to the same <strong>${escapeHtml(product.label)}</strong> as the receipt. Description is optional.` : 'Item is optional.'}</p>` +
        (chosen
          ? '<p>Compare the original request using the selected supplier link and unit price. <strong>' +
            escapeHtml(chosen.label) +
            '</strong></p>'
          : '') +
        (charge.prefix ? billTerms : chargeLimit)
      : '';
  const additionOffer = additionOffers.find(
    (offer) => offer.entityId === additions?.target,
  );
  const addedTo = escapeHtml(additionOffer?.label ?? '');
  const additionTerms =
    additionOffer && additions && !invalid
      ? recordAdditionTerms(additionOffer, additions.boxes)
      : '';
  const standalone =
    charge || booking || chain || payable || receipt || additions;
  const standaloneTerms = additions
    ? additionTerms
    : charge
      ? chargeTerms
      : booking
        ? bookingTerms
        : chain
          ? chainTerms
          : payable
            ? payableTerms
            : receiptTerms;
  const typeName = previewTypeLabels[fieldType].toLowerCase();
  const requiredValue = fieldType === 'exactDecimal';
  const target = escapeHtml(entityLabel);
  const lines = escapeHtml(document?.linesLabel ?? '');
  const value = escapeHtml(document?.valueLabel ?? '');
  const columns = document?.columns ?? [];
  const linkType = (link?: StaffLineReference) =>
    escapeHtml(
      referenceChoices.find((choice) => choice.target === link?.target)
        ?.label ?? '',
    );
  const headerReference = document?.headerReference;
  const headerName = escapeHtml(headerReference?.label ?? '');
  const headerType = linkType(headerReference);
  const reference = document?.reference;
  const referenceName = escapeHtml(reference?.label ?? '');
  const referenceType = linkType(reference);
  const stock = document?.stock;
  const pricedReceipt = stock === 'receiveAgainstSupplyWithCost';
  const againstSupply = stock === 'receiveAgainstSupply' || pricedReceipt;
  const againstLines = stock === 'receiveAgainstLines' || againstSupply;
  const receiving = stock === 'receive' || againstLines;
  const valuedPlan = stock === 'demandAndTakeWithCost';
  const combined = stock === 'demandAndTake' || valuedPlan;
  const planning = stock === 'supply' || stock === 'demand' || combined;
  const stockTitle = pricedReceipt
    ? 'Receive stock at actual cost and reduce On order'
    : againstSupply
      ? 'Receive stock and reduce On order'
      : againstLines
        ? 'Receive stock against source lines'
        : receiving
          ? 'Receive stock'
          : stock === 'supply'
            ? 'Plan incoming stock'
            : stock === 'demand'
              ? 'Plan outgoing stock'
              : combined
                ? 'Plan outgoing stock and take from stock'
                : 'Take from stock';
  const costReview =
    'Review moving average cost and any uncovered quantity before confirming. Confirmation freezes known inventory costs. Uncovered quantities remain unpriced. ' +
    'By default, no cost journal is posted. With stock accounting, your company must enable each issue and return action separately. Missing costs block posting. The confirmation screen shows the effect on inventory and cost of sales. ' +
    'A full return reverses the original cost without changing customer credits or payments. The cost method is fixed after publication.';
  const combinedEffect = valuedPlan
    ? costReview
    : 'It changes quantities only. No journal entry is created.';
  const stockTerms = receiving
    ? `Link the receipt to <strong>${headerName}</strong> and enter Received at. On each line, choose <strong>${referenceName}</strong> and Stock location, then enter a positive <strong>${value}</strong> and the item’s base Unit. ` +
      (againstLines
        ? 'Choose an Origin on each line. Mark ready locks the draft and holds the quantity on the source line. The source record, item and unit must match. You can hold up to the remaining quantity. Reopen releases the hold before posting. Posted receipts are final. '
        : 'Mark ready locks the draft. ') +
      (againstSupply
        ? 'The hold leaves On order unchanged. Only a confirmed receipt reduces On order by the quantity received on each open source line. '
        : '') +
      (pricedReceipt
        ? 'Enter Currency on the receipt and Unit cost on each line. Both are required. Use one supported currency. Enter zero only for items received free of charge. Confirm Receive stock to set the status to Received and add stock at the actual cost. This creates no supplier bill. ' +
          'By default, no journal entry is created. With stock accounting, an administrator must enable this action once; it stays on until a design changes how the action works. Confirmation debits inventory and credits the accrued liability for unbilled goods. Lines with zero booked value have no journal entries. Closed books or inactive accounts hold the journal.'
        : 'Confirm Receive stock to set the status to Received. This adds each quantity at its line’s Stock location without a cost. No journal entry is created. Companies using stock accounting cannot post this receipt.')
    : planning
      ? `Each <strong>${referenceName}</strong> line counts its ${combined ? 'remaining' : 'full'} <strong>${value}</strong> in base units toward <strong>${stock === 'supply' ? 'On order' : 'Committed'}</strong> for the company while this record is Open. Draft, Closed and Cancelled records do not count. ` +
        (combined
          ? `Confirm a separate slip to take stock from <strong>${target}</strong>. ${document?.openApproval ? 'The slip can be prepared only while this record is Open.' : 'The slip can be prepared in any state.'} ${combinedEffect} A confirmed issue reduces the commitment. A confirmed full return restores demand only while the record is Open. Neither action changes the record’s status. Close or cancel the record to remove any remaining demand.`
          : 'Close or cancel the record to remove its full quantity. This changes planning only. It does not reserve or move stock.')
      : `Each line uses <strong>${referenceName}</strong> as the item and <strong>${value}</strong> as the quantity in base units at the record’s <strong>${target}</strong>. ` +
        'Confirm each slip to take from stock. Saving the record never moves stock automatically. You can prepare a full return from a confirmed slip. Stock comes back only after a separate confirmation. ' +
        (stock === 'withCost'
          ? costReview
          : 'This changes quantities only. No journal entry is created.');
  const invoice = document?.invoice;
  const invoiceName = escapeHtml(invoice?.label ?? '');
  const invoiceAmount = escapeHtml(invoice?.amountLabel ?? '');
  const invoicePrice = escapeHtml(invoice?.priceLabel ?? '');
  const invoicePrefix = escapeHtml(invoice?.prefix ?? '');
  const paidWith = invoice?.receipt;
  const invoiceTerms = invoicePrice
    ? `<p>The customer invoice <strong>${invoiceName}</strong> uses number prefix <strong>${invoicePrefix}</strong>, the <strong>${headerName}</strong> header link and the record’s currency. <strong>Bill what was taken</strong> bills only stock taken on confirmed slips: each slip line once, its quantity less what was put back, times <strong>${invoicePrice}</strong>. Press it after each slip. A line whose item is not kept in stock is not billed by this button; each press names it. It says when <strong>${invoiceAmount}</strong> is not the ordered quantity times <strong>${invoicePrice}</strong>. Stock put back after its invoice was issued needs that invoice voided before more of the line is billed. Confirm separately to issue the invoice. This debits receivables and credits revenue. It does not collect payment. ${escapeHtml(billStagesSentence(PLANNED_STAGES, stageIdsOf(PLANNED_STAGES, invoice?.stages)))}</p>`
    : invoice
      ? customerInvoiceTerms({
          invoice: invoice.label,
          prefix: invoice.prefix,
          customer: headerReference?.label ?? '',
          amount: invoice.amountLabel,
          receipt: paidWith,
          stages: PLANNED_STAGES,
          chosen: invoice.stages,
        })
      : '';
  const stockLimitName = escapeHtml(document?.stockLimitLabel ?? '');
  const stockLimitTerms = stockLimitName
    ? `<p>Each line requires a positive decimal in <strong>${stockLimitName}</strong>. Each slip takes up to that amount from each line, capped at the quantity still needed. Prepare another slip for the remainder.${document?.partReturns ? '' : ' A return puts back the entire selected slip.'}</p>`
    : '';
  const progressName = escapeHtml(document?.progressLabel ?? '');
  const progressBaseUnit = document?.progressBaseUnit === true;
  const progressRateName = escapeHtml(document?.progressRateLabel ?? '');
  const progressRateTerms = progressRateName
    ? `<p>Enter Currency on each progress record and <strong>${progressRateName}</strong> on each entry. Both are required. The unit rate accepts up to 38 digits, including up to 18 decimal places. Recording a rate does not compare prices, post money or move stock.</p>`
    : '';
  const progressTerms = progressName
    ? `<p>Add a required Unit code to each plan line. Create <strong>${progressName}</strong> with a name and entries for Origin, Quantity and Unit. Confirm counts each entry against the linked line’s ${value} in the same unit. Reopen restores that quantity. This tracks progress separately from the plan status. It does not reduce the stock projection or post stock or money.</p>` +
      (progressBaseUnit
        ? '<p>When you enter or change a quantity or unit on a plan line, use a positive quantity and the linked item’s base unit.</p>'
        : '') +
      progressRateTerms
    : '';
  // INVENTORY-FOR-CUSTOM-APPS-1: enter each line in any unit.
  const enteredUnits = document?.enteredUnits === true;
  const unitsOffered =
    requiredValue && (receiving || stock === true || stock === 'withCost');
  const enteredUnitsTerms = enteredUnits
    ? `<p>Each line can instead be entered as Entered quantity in Entered unit${pricedReceipt ? ' at Entered unit cost per that unit' : ''}. On save a Unit conversion (for example a case of 24 of one item) writes ${value} in the item’s own stock unit${pricedReceipt ? ' and the unit cost per stock unit' : ''}. A quantity that does not convert exactly${pricedReceipt ? ' or a cost that would change the line value' : ''} is refused. This adds the shared Unit and Unit conversion record types if they do not exist yet.</p>`
    : '';
  const stockSummary = stock
    ? `<p><strong>${stockTitle}.</strong> ${stockTerms}</p>` +
      invoiceTerms +
      enteredUnitsTerms +
      stockLimitTerms +
      progressTerms
    : '';
  // OWNER-REPAIR-1: what each ticked box adds, in the reviewer's words.
  const openApproval = document?.openApproval === true;
  const partReturns = document?.partReturns === true;
  const recordCost = document?.recordCost === true;
  const timeEntries = document?.timeEntries === true;
  const optionTerms =
    (openApproval
      ? `<p><strong>Approval to open.</strong> Each <strong>${name}</strong> opens only after someone with permission to approve it says yes. The person who asks cannot approve their own request.${combined ? ' Stock can be taken only while the record is Open, so nothing leaves stock before the approval.' : ''} The approval does not hold back billing: lines can be billed before the record is Open.</p>`
      : '') +
    (partReturns
      ? `<p><strong>Part of a slip can come back.</strong> ${escapeHtml(PART_RETURNS_SENTENCE)}</p>`
      : '') +
    (recordCost ? recordCostTerms(label ?? '') : '') +
    (timeEntries ? timeEntryTerms(label ?? '') : '');
  const documentTerms = stockSummary + optionTerms;
  const requiredFields = columns
    .filter((column) => column.label.trim())
    .map(({ label, format }) => ({
      name: escapeHtml(label),
      format,
      description: lineFormatLabels[format],
    }));
  const money =
    pricedReceipt || requiredFields.some((column) => column.format === 'money');
  if (role?.request) {
    const roleSlot = renderRoleSlot(
      context.slot.slot,
      base,
      invalid,
      role,
      outcome === 'saved' || outcome === 'reused'
        ? reviewOffer?.token
        : undefined,
    );
    if (roleSlot !== undefined) return roleSlot;
  }
  if (approval?.request) {
    const approvalSlot = renderApprovalSlot(
      context.slot.slot,
      base,
      approval,
      outcome === 'saved' || outcome === 'reused'
        ? reviewOffer?.token
        : undefined,
    );
    if (approvalSlot !== undefined) return approvalSlot;
  }
  if (design?.request) {
    const designSlot = renderDesignSlot(
      context.slot.slot,
      base,
      design,
      outcome === 'saved' || outcome === 'reused'
        ? reviewOffer?.token
        : undefined,
    );
    if (designSlot !== undefined) return designSlot;
  }
  if (refund?.request) {
    const refundSlot = renderRefundSlot(
      context.slot.slot,
      base,
      invalid,
      refund,
      outcome === 'saved' || outcome === 'reused'
        ? reviewOffer?.token
        : undefined,
    );
    if (refundSlot !== undefined) return refundSlot;
  }
  switch (context.slot.slot) {
    case 'modeSwitch':
      return (
        '<div class="command-bar"><a class="secondary-action" href="' +
        escapeHtml(back) +
        '">Back to record</a></div>'
      );
    case 'draftBanner': {
      // OWNER-ACTIVATION-2: an approved change the staff worker stopped trying
      // to make live, with its reason, until something else goes live.
      // OWNER-ACTIVATION-3: one the worker is still retrying, with why, and
      // a link to the owner's go-live setting.
      const stopped = activationGiveUps.filter(
        (entry) =>
          !entry.waiting &&
          !entry.staging &&
          !entry.request &&
          !entry.requestsUnread &&
          !entry.ownApproval,
      );
      // SOLE-OWNER-APPROVAL-1 (ruling 5): changes nobody else checked, for
      // everybody who may open this screen.
      const ownApproved = activationGiveUps.filter(
        (entry) => entry.ownApproval,
      );
      const selfApproved = ownApproved.length
        ? '<section class="panel" role="status" data-own-approvals><h2>Changes approved by their own author</h2><ul>' +
          ownApproved
            .map(
              (entry) =>
                `<li data-own-approval><strong>${escapeHtml(entry.ownApproval!.label)}</strong>: ${escapeHtml(entry.reason)}</li>`,
            )
            .join('') +
          '</ul></section>'
        : '';
      // STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review N1, N7): the author's
      // own review requests: sent, being prepared, ready for a reviewer,
      // refused and why, or lapsed, with how to send one again.
      const requested = activationGiveUps.filter((entry) => entry.request);
      // OWNER-JOURNEYS-5 (ruling 6): while a request waits, the list says
      // plainly what for and changes by itself (surface-client.ts fetches
      // this page again), so nobody reloads Customize or Decisions to wait.
      const waitsFor = (status: string) =>
        REVIEW_REQUEST_WAITS[status as keyof typeof REVIEW_REQUEST_WAITS];
      // PREPARED waits for a person on Decisions, not for this list.
      const requestsWait = requested.some(
        (entry) =>
          entry.request!.status !== 'PREPARED' &&
          waitsFor(entry.request!.status) !== undefined,
      );
      // BATCH-250B: a request ready on Decisions waits for a person, who may
      // approve it in another page and come back before the staff worker has
      // applied the approval; the list then watches at a slower pace.
      const requestsWatch = requested.some(
        (entry) => entry.request!.status === 'PREPARED',
      );
      // This page was read before the change was sent: the list waits for
      // the new request and fills itself in (ruling 6).
      const justSent = outcome === 'submitted';
      // GO-LIVE-WAIT-1: the list could not be read. It says so and asks
      // again; the script keeps the lines a person already sees.
      const unread = activationGiveUps.find((entry) => entry.requestsUnread);
      const requests =
        requested.length || justSent || unread
          ? // BATCH-250B (review R8): the section is not itself a live
            // region; the script announces one short sentence per change in
            // its own status line, and replaces only the list, keeping focus.
            `<section class="panel" data-review-requests${unread ? ' data-review-requests-unread' : ''}${requestsWait || justSent || unread ? ' data-review-requests-waiting' : requestsWatch ? ' data-review-requests-watching' : ''}><h2>Your review requests</h2>${justSent ? '<p data-review-waiting>The change you just sent appears here in a moment; this list changes by itself.</p>' : ''}${unread ? `<p data-review-requests-stale role="status">${escapeHtml(unread.reason)} This list tries again by itself.</p>` : ''}<ul>` +
            requested
              .map(
                (entry) =>
                  `<li data-review-request="${escapeHtml(entry.request!.status)}"><strong>${escapeHtml(entry.request!.label)}</strong>: ${reviewRequestSentence(entry.request!.status, entry.reason)}${
                    waitsFor(entry.request!.status)
                      ? ` <span data-review-waiting>Waiting for: ${escapeHtml(waitsFor(entry.request!.status)!)}</span>`
                      : ''
                  }${
                    // Review M2: an undecided request can be withdrawn here.
                    entry.request!.patchId &&
                    ['REQUESTED', 'PREPARING', 'PREPARED'].includes(
                      entry.request!.status,
                    )
                      ? `<form method="post" action="/?customize=withdraw-review"><input type="hidden" name="withdrawReview" value="${escapeHtml(entry.request!.patchId)}"><button type="submit" class="secondary-action">Withdraw</button></form>`
                      : ''
                  }</li>`,
              )
              .join('') +
            '</ul><p class="sr-only" role="status" data-review-requests-announce></p><p data-review-requests-stopped hidden></p></section>'
          : '';
      const waiting = activationGiveUps.filter((entry) => entry.waiting);
      // OWNER-SEAT-3: a platform upgrade the staff worker could not put up
      // for a decision, with the plain reason it recorded.
      const staging = activationGiveUps.filter((entry) => entry.staging);
      const notReady = staging.length
        ? '<section class="panel" role="alert" data-upgrade-staging-refused><h2>A platform upgrade is not ready for a decision</h2>' +
          staging
            .map((entry) => `<p>${escapeHtml(entry.reason)}</p>`)
            .join('') +
          '</section>'
        : '';
      const stillWaiting = waiting.length
        ? '<section class="panel" role="alert" data-activation-waiting><h2>An approved change is waiting to go live</h2>' +
          waiting
            .map(
              (entry) =>
                `<p>${entry.waiting?.swapped ? 'It was switched on but is not confirmed yet; everyone still sees the previous version. ' : ''}The staff worker has tried ${String(entry.failures)} times and keeps trying: ${escapeHtml(entry.reason)}</p>`,
            )
            .join('') +
          '</section>'
        : '';
      const settings =
        '<p class="panel">' +
        (data.fieldPreview.page
          ? '<a href="/?customize">All your changes</a> · '
          : '') +
        '<a href="/?customize=activation">Go-live settings</a> · <a href="/?customize=stock-tracking">Lot and serial numbers</a>' +
        (data.fieldPreview.pickChoice
          ? ` · <a data-customize-pick-list href="${escapeHtml(data.fieldPreview.pickChoice)}">What the pick list is made of</a>`
          : '') +
        '</p>';
      const givenUp = stopped.length
        ? '<section class="panel" role="alert" data-activation-given-up><h2>An approved change did not go live</h2>' +
          stopped
            .map((entry) => {
              // HARDEN-1 (review L1): name the change and its attempt id, so
              // two give-ups with one fixed sentence can be told apart.
              const change =
                entry.change === 'an upgrade'
                  ? 'An upgrade'
                  : entry.change
                    ? `“${entry.change}”`
                    : 'A change';
              const named = entry.attempt
                ? `<strong>${escapeHtml(change)}</strong> (attempt <code>${escapeHtml(entry.attempt)}</code>). `
                : '';
              // BATCH-250C (S5, D2): one the worker closed was not refused;
              // it did not go live.
              return entry.closed
                ? `<p>${named}It did not go live and will not be retried: ${escapeHtml(entry.reason)}</p>`
                : `<p>${named}It was refused ${String(entry.failures)} times and will not be retried: ${escapeHtml(entry.reason)}</p>`;
            })
            .join('') +
          // BATCH-250C (round 2, D2): the same change on the same
          // application is never reviewed twice, so say what works.
          (stopped.some(
            (entry) => entry.change === 'an upgrade' && !entry.closed,
          )
            ? `<p>${escapeHtml(UPGRADE_AGAIN)}</p>`
            : '') +
          // STORAGE-ON-1 (N5): one the worker closed is off Decisions for
          // good; the installation drafts it again when it starts.
          (stopped.some(
            (entry) => entry.change === 'an upgrade' && entry.closed,
          )
            ? `<p>${escapeHtml(UPGRADE_CLOSED)}</p>`
            : '') +
          (stopped.some((entry) => entry.change !== 'an upgrade')
            ? `<p>${escapeHtml(REDRAFT_NOT_LIVE)}</p>`
            : '') +
          '</section>'
        : '';
      const notices =
        givenUp + stillWaiting + notReady + requests + selfApproved + settings;
      // Review r2 R4: a refused "Send for review" says why, on this page.
      if (reviewRefusal !== undefined)
        return `${notices}<section class="panel" role="alert" data-review-not-sent><h2>${saveRefused ? 'Not saved' : 'Not sent for review'}</h2><p>${escapeHtml(reviewRefusal)}</p><p>${saveRefused ? 'Nothing was saved.' : 'Nothing was sent; the saved draft is kept.'}</p></section>`;
      const withheld =
        reviewWithheld !== undefined
          ? `<p class="panel" role="note" data-review-withheld>${escapeHtml(reviewWithheld)}</p>`
          : '';
      if (outcome) {
        const ref: SurfaceMessageRef =
          outcome === 'saved'
            ? { code: 'FIELD_DRAFT_SAVED' }
            : outcome === 'submitted'
              ? { code: 'FIELD_DRAFT_SUBMITTED' }
              : { code: 'FIELD_DRAFT_REUSED' };
        return `${notices}<section class="panel" role="status" ${messageAttributes(ref)}>${messageBody(ref, '', 'h2')}</section>${withheld}`;
      }
      if (assistant?.proposed)
        return `${notices}<section class="panel" role="status" data-assistant-proposal><h2>The assistant filled in the form</h2><p>Nothing is saved. Check each choice, change what you want, then press Preview record. You can save only what you have previewed yourself.</p></section>`;
      return (
        notices +
        (assisted
          ? '<p class="panel" role="note" data-assistant-helped>The assistant helped to write this. If you save it, the people who review it are told so.</p>'
          : '') +
        '<p class="panel" role="status">Preview only. Nothing is saved or published.</p>'
      );
    }
    case 'selection':
      if (standalone)
        return standaloneTerms
          ? `<section class="panel"><h2>${additions ? `Add to ${addedTo}` : charge ? (charge.prefix ? 'New supplier bill' : 'New charge draft') : booking ? 'Bookings that move stock' : chain ? 'Follow-up quantities' : payable ? 'Supplier bills and payments' : receipt?.creditRole !== undefined ? 'Credit note' : payingSupplier ? 'Supplier payment' : 'Customer receipt'}</h2>${standaloneTerms}</section>`
          : '';
      if (document && label && !invalid)
        return (
          `<section class="panel"><h2>${name}</h2><dl class="record-fields">` +
          '<div><dt>Name</dt><dd>Required text</dd></div>' +
          (money
            ? '<div><dt>Currency</dt><dd>Required for all money fields</dd></div>'
            : '') +
          `<div><dt>${target}</dt><dd>Required link</dd></div>` +
          (receiving
            ? '<div><dt>Received at</dt><dd>Required date and time</dd></div>'
            : '') +
          (headerReference
            ? `<div><dt>${headerName}</dt><dd>Required link to ${headerType}</dd></div>`
            : '') +
          '</dl>' +
          `<h3>${lines}</h3><dl class="record-fields">` +
          '<div><dt>Line number</dt><dd>Whole number</dd></div>' +
          '<div><dt>Description</dt><dd>Required text</dd></div>' +
          `<div><dt>${value}</dt><dd>${requiredValue ? 'Required' : 'Optional'} ${typeName}</dd></div>` +
          (reference
            ? `<div><dt>${referenceName}</dt><dd>Required link to ${referenceType}</dd></div>`
            : '') +
          (receiving
            ? '<div><dt>Unit</dt><dd>Required base unit</dd></div><div><dt>Stock location</dt><dd>Required stock destination</dd></div>'
            : '') +
          (againstLines
            ? '<div><dt>Origin</dt><dd>Required link to the source line</dd></div>'
            : '') +
          (pricedReceipt
            ? '<div><dt>Unit cost</dt><dd>Required decimal, zero or greater</dd></div>'
            : '') +
          (stockLimitName
            ? `<div><dt>${stockLimitName}</dt><dd>Required positive decimal</dd></div>`
            : '') +
          requiredFields
            .map(
              (column) =>
                `<div><dt>${column.name}</dt><dd>Required ${column.description.toLowerCase()}</dd></div>`,
            )
            .join('') +
          '</dl>' +
          (stock
            ? `<h3>${stockTitle}</h3><p>${stockTerms}</p>` +
              invoiceTerms +
              stockLimitTerms +
              progressTerms
            : '') +
          optionTerms +
          '</section>'
        );
      return (
        '<section class="panel" data-data-state="exact"><h2>' +
        escapeHtml(entityLabel) +
        '</h2><dl class="record-fields">' +
        context.surface.fieldIds
          .map(
            (id) =>
              '<div><dt>' +
              escapeHtml(fieldLabel(id, record.entityId, context.surface)) +
              '</dt><dd>' +
              recordFieldValue(context, record, id) +
              '</dd></div>',
          )
          .join('') +
        (document
          ? ''
          : `<div class="preview-field"><dt>${name || 'New field'}</dt><dd>Optional ${typeName}</dd></div>`) +
        '</dl></section>'
      );
    case 'properties': {
      const options = (types: readonly StaffLineValueType[]) =>
        types
          .map(
            (type) =>
              `<option value="${type}"${type === fieldType ? ' selected' : ''}>${previewTypeLabels[type]}</option>`,
          )
          .join('');
      const previewBase = `<input type="hidden" name="previewBase" value="${escapeHtml(base)}">`;
      const chargeForm =
        deliveries.length && accounts.length
          ? `<form method="post">${previewBase}` +
            `<label>Charge record name<input name="previewLabel" maxlength="80" required value="${charge ? name : ''}"></label>` +
            '<label>Priced receipt and request<select name="chargeTarget" required><option value="">Choose a receipt type</option>' +
            deliveries
              .map(
                (choice) =>
                  `<option value="${escapeHtml(choice.target)}"${choice.target === charge?.target ? ' selected' : ''}>${escapeHtml(choice.label)} · ${escapeHtml(choice.orderLabel)}</option>`,
              )
              .join('') +
            '</select></label>' +
            '<label>Account record type<select name="chargeAccount" required><option value="">Choose an account type</option>' +
            accounts
              .map(
                (choice) =>
                  `<option value="${escapeHtml(choice.target)}"${choice.target === charge?.account ? ' selected' : ''}>${escapeHtml(choice.label)}</option>`,
              )
              .join('') +
            '</select></label>' +
            (product
              ? `<label><input type="checkbox" name="chargeProduct" value="${escapeHtml(product.target)}"${charge?.product === product.target ? ' checked' : ''}> Require a Product link to ${escapeHtml(product.label)} on each line</label>`
              : '') +
            (canDesignBill
              ? '<p>Leave the prefix blank for editable drafts only. For a supplier bill, require Product and choose the supplier type linked to the request.</p>' +
                `<label>Bill prefix (optional)<input name="chargePrefix" pattern="[A-Z][A-Z0-9]{0,7}" maxlength="8" value="${escapeHtml(charge?.prefix ?? '')}"></label>` +
                comparisonForm +
                billTerms
              : chargeLimit) +
            '<button type="submit">Preview charge draft</button></form>'
          : '';
      const bookingForm = bookingOffered
        ? `<form method="post">${previewBase}` +
          '<p>For things you hand over and take back that are also in stock. Two new record types: one that is booked by name, and one that books it. Handing it over moves its stock to where it is when it is out, and taking it back moves it home again.</p>' +
          `<label>Record type that is booked<input name="previewBooked" maxlength="80" required value="${booked.record}"></label>` +
          `<label>Record type that books it<input name="previewLabel" maxlength="80" required value="${booking ? name : ''}"></label>` +
          `<label>Link to its item in stock<input name="previewBookedItem" maxlength="80" required value="${booked.item}"></label>` +
          `<label>Link to where it sits when it is available<input name="previewBookedHome" maxlength="80" required value="${booked.home}"></label>` +
          `<label>Link to where it is when it is out<input name="previewBookedOut" maxlength="80" required value="${booked.out}"></label>` +
          `<label>Days a hand-over or return may be recorded late<input name="previewBookedLate" type="number" min="0" max="${String(MAX_BOOKING_BACKDATE_DAYS)}" value="${String(booking?.lateDays ?? 0)}"></label>` +
          `<label><input type="checkbox" name="previewBookedExchange" value="yes"${booking?.exchange ? ' checked' : ''}> ${EXCHANGE_BOX}</label>` +
          '<button type="submit">Preview booking</button></form>'
        : '';
      const chainForm = chainChoices.length
        ? `<form method="post">${previewBase}` +
          '<p>Choose a progress record. Staff can give back quantities and use the balance in a later step. Neither action moves stock or money.</p>' +
          '<label>Confirmed progress<select name="previewChainTarget" required><option value="">Choose a progress type</option>' +
          chainChoices
            .map(
              (choice) =>
                `<option value="${escapeHtml(choice.target)}"${choice.target === chain?.target ? ' selected' : ''}>${escapeHtml(choice.label)} · ${escapeHtml(choice.sourceLabel)}</option>`,
            )
            .join('') +
          '</select></label>' +
          `<label>Record name for quantities given back<input name="previewLabel" maxlength="80" required value="${chain ? name : ''}"></label>` +
          `<label>Record name for the next step<input name="previewChainNext" maxlength="80" required value="${nextName}"></label>` +
          '<button type="submit">Preview follow-up quantities</button></form>'
        : '';
      // The same form fills from the submitted choice or, on a plain open,
      // from the saved proposal; every value is escaped here.
      const payableFormFor = (
        values?: StaffPayableChoice & { readonly label: string },
      ) =>
        payableChoices.length
          ? `<form method="post">${previewBase}` +
            '<p>Record expenses and payments separately. This does not receive stock, match an order or send money.</p>' +
            '<label>Supplier record type<select name="previewPayableTarget" required><option value="">Choose a supplier type</option>' +
            payableChoices
              .map(
                (choice) =>
                  `<option value="${escapeHtml(choice.target)}"${choice.target === values?.target ? ' selected' : ''}>${escapeHtml(choice.label)}</option>`,
              )
              .join('') +
            '</select></label>' +
            `<label>Bill record name<input name="previewLabel" maxlength="80" required value="${escapeHtml(values?.label ?? '')}"></label>` +
            `<label>Bill number prefix<input name="previewBillPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" required value="${escapeHtml(values?.prefix ?? '')}"></label>` +
            `<label>Payment record name<input name="previewPayment" maxlength="80" required value="${escapeHtml(values?.paymentLabel ?? '')}"></label>` +
            `<label>Payment number prefix<input name="previewPaymentPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" required value="${escapeHtml(values?.paymentPrefix ?? '')}"></label>` +
            '<p>Choose different prefixes of up to eight uppercase letters or digits. Start each with a letter.</p>' +
            `<label>Payment application record name<input name="previewAllocation" maxlength="80" required value="${escapeHtml(values ? values.applicationLabel : (receipt?.applicationLabel ?? ''))}"></label>` +
            `<label><input type="checkbox" name="previewStockCosts" value="yes"${values?.stockCosts ? ' checked' : ''}> Costs on these bills, such as freight or duty, can be added to the goods in stock</label>` +
            '<button type="submit">Preview bills and payments</button></form>'
          : '';
      const payableForm = payableFormFor(
        payable && { ...payable, label: label ?? '' },
      );
      // A saved proposal fills the form only on a plain open, and only for a
      // supplier type the Builder offers exactly once.
      const reopened =
        !standalone &&
        !document &&
        !label &&
        savedPayable &&
        payableChoices.filter((choice) => choice.target === savedPayable.target)
          .length === 1
          ? savedPayable
          : undefined;
      const receiptForm = receiptChoices.length
        ? `<form method="post">${previewBase}` +
          `<label>${hasBills ? (hasInvoices ? 'Payment or receipt' : 'Payment') : 'Receipt'} record name<input name="previewLabel" maxlength="80" required value="${receipt ? name : ''}"></label>` +
          (hasBills
            ? '<label>Apply to<select name="previewReceiptTarget" required><option value="">Choose a document type</option>'
            : '<label>Invoice type<select name="previewReceiptTarget" required><option value="">Choose an invoice type</option>') +
          receiptChoices
            .map(
              (choice) =>
                `<option value="${escapeHtml(choice.target)}"${choice.target === receipt?.target ? ' selected' : ''}>${hasBills ? (choice.direction === 'payable' ? 'Pay supplier · ' : 'Receive from customer · ') : ''}${escapeHtml(choice.label)} · ${escapeHtml(choice.customerLabel)}</option>`,
            )
            .join('') +
          '</select></label>' +
          `<label>${hasBills ? 'Number' : 'Receipt number'} prefix<input name="previewReceiptPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" required value="${receiptPrefix}"></label>` +
          (hasInvoices
            ? `<label>Money received<select name="previewReceiptGoesTo"><option value="">Waits until a person deposits it at the bank</option><option value="bank"${receipt?.goesTo ? ' selected' : ''}>Goes straight to the bank account</option></select></label>`
            : '') +
          `<label>Payment application record name<input name="previewApplication" maxlength="80" required value="${applicationName}"></label>` +
          `<button type="submit">${hasBills ? 'Preview settlement' : 'Preview receipt'}</button></form>`
        : '';
      // OWNER-PURCHASE-2: the same change with an account in place of cash.
      // An invoice recognized over months is left out, and the form says why.
      const creditable = receiptChoices.filter((choice) => !choice.recognized);
      const uncreditable = receiptChoices
        .filter((choice) => choice.recognized)
        .map(
          (choice) =>
            `<p><strong>${escapeHtml(choice.label)}</strong> is not offered here: its lines can be recognized over months. A credit note would lower the revenue at once and leave the remaining months as they are.</p>`,
        )
        .join('');
      const creditForm = !creditable.length
        ? uncreditable
        : `<form method="post">${previewBase}` +
          '<p>Record what a supplier or customer agreed to take off, then apply it to an open bill or invoice.</p>' +
          `<label>Credit record name<input name="previewLabel" maxlength="80" required value="${receipt ? name : ''}"></label>` +
          '<label>Apply the credit to<select name="previewReceiptTarget" required><option value="">Choose a document type</option>' +
          creditable
            .map(
              (choice) =>
                `<option value="${escapeHtml(choice.target)}"${choice.target === receipt?.target ? ' selected' : ''}>${choice.direction === 'payable' ? 'From supplier · ' : 'To customer · '}${escapeHtml(choice.label)} · ${escapeHtml(choice.customerLabel)}</option>`,
            )
            .join('') +
          '</select></label>' +
          '<label>Account the credit goes against<select name="previewCreditRole" required><option value="">Choose an account</option>' +
          (['payable', 'receivable'] as const)
            .filter((direction) =>
              creditable.some(
                (choice) =>
                  (choice.direction === 'payable') ===
                  (direction === 'payable'),
              ),
            )
            .flatMap((direction) =>
              STAFF_CREDIT_ROLES[direction].filter(
                (choice) =>
                  choice.role !== PRICE_DIFFERENCE_ROLE ||
                  creditable.some((one) => one.goods),
              ),
            )
            // One choice for both sides, named for both.
            .filter(
              (choice, at, all) =>
                all.findIndex(({ role }) => role === choice.role) === at &&
                (choice.role !== CREDIT_INVOICE_LINES ||
                  creditable.some((one) => !one.lineCreditClosed)),
            )
            .map(
              (choice) =>
                `<option value="${escapeHtml(choice.role)}"${choice.role === receipt?.creditRole ? ' selected' : ''}>${escapeHtml(choice.role === CREDIT_INVOICE_LINES ? 'Its lines’ own accounts, line by line' : choice.label)}</option>`,
            )
            .join('') +
          '</select></label>' +
          uncreditable +
          `<p>${escapeHtml(LINE_CREDIT_LEFT_OUT)}</p>` +
          creditable
            .filter((choice) => choice.choosesAccount)
            .map(
              (choice) =>
                `<p><strong>${escapeHtml(choice.label)}</strong>: ${escapeHtml(choice.lineCreditClosed ? ONE_ACCOUNT_LOWERED : ONE_ACCOUNT_FOR_ALL)}</p>`,
            )
            .join('') +
          creditable
            .flatMap(({ lineCreditClosed }) => lineCreditClosed ?? [])
            .map((why) => `<p>${escapeHtml(why)}</p>`)
            .join('') +
          (creditable.some((choice) => choice.direction === 'payable') &&
          creditable.some((choice) => choice.direction !== 'payable')
            ? '<p>A supplier credit goes against Expense or Other expense. A customer credit goes against Revenue or Discounts given.</p>'
            : '') +
          (creditable.some((choice) => choice.goods)
            ? '<p>For goods that went back after the supplier billed them, choose The goods sent back. Any other account would leave those goods waiting for their credit.</p>'
            : '') +
          `<label>Credit number prefix<input name="previewReceiptPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" required value="${receiptPrefix}"></label>` +
          `<label>Credit application record name<input name="previewApplication" maxlength="80" required value="${applicationName}"></label>` +
          '<button type="submit">Preview credit note</button></form>';
      const fieldForm =
        '<h2>New field</h2>' +
        `<form method="post">${previewBase}` +
        `<label>Field name<input name="previewLabel" maxlength="80" required value="${name}"></label>` +
        `<label>Field type<select name="previewType">${options(STAFF_FIELD_TYPES)}</select></label>` +
        '<button type="submit">Preview</button></form>';
      const helped = assisted
        ? '<input type="hidden" name="previewAssisted" value="yes">'
        : '';
      const documentForm =
        `<p>Create a record type for your company. Each record needs a name and a link to ${target}. Each line needs a description.</p>` +
        `<form method="post">${previewBase}${helped}` +
        `<label>Record type name<input name="previewLabel" maxlength="80" required value="${document ? name : ''}"></label>` +
        referenceControls('header', referenceChoices, headerReference) +
        `<label>Line table name<input name="previewLines" maxlength="80" required value="${lines}"></label>` +
        `<label>Line field name<input name="previewValue" maxlength="80" required value="${value}"></label>` +
        `<label>Line field type<select name="previewType">${options(STAFF_LINE_VALUE_TYPES)}</select></label><p>A decimal is required on each line. Other line field types here are optional.</p>` +
        lineColumnControls(columns) +
        referenceControls('line', referenceChoices, reference) +
        `<label><input type="checkbox" name="previewTimeEntries" value="yes"${timeEntries ? ' checked' : ''}> People clock in and out on each record</label>` +
        (stockAvailable && reference && !invalid
          ? (stockCostAvailable || plans.length
              ? `<label>Stock action <select name="previewStock"><option value="off"${!stock ? ' selected' : ''}>No stock action</option><option value="take"${stock === true ? ' selected' : ''}>Take stock · Quantity only</option>` +
                (stockCostAvailable && !costSourceMissing
                  ? `<option value="valued"${stock === 'withCost' ? ' selected' : ''}>Take stock · Moving average cost</option>`
                  : '') +
                (plans.includes('receive') && requiredValue && headerReference
                  ? `<option value="receive"${stock === 'receive' ? ' selected' : ''}>Receive stock · Quantity only</option>`
                  : '') +
                (plans.includes('receiveAgainstLines') &&
                requiredValue &&
                headerReference
                  ? `<option value="receiveAgainstLines"${stock === 'receiveAgainstLines' ? ' selected' : ''}>Receive stock against source lines · Quantity only</option>`
                  : '') +
                (plans.includes('receiveAgainstSupply') &&
                requiredValue &&
                headerReference
                  ? `<option value="receiveAgainstSupply"${stock === 'receiveAgainstSupply' ? ' selected' : ''}>Receive stock and reduce On order · Quantity only</option>`
                  : '') +
                (stockCostAvailable &&
                plans.includes('receiveAgainstSupplyWithCost') &&
                requiredValue &&
                headerReference
                  ? `<option value="receiveAgainstSupplyWithCost"${pricedReceipt ? ' selected' : ''}>Receive stock and reduce On order · Actual cost</option>`
                  : '') +
                (plans.includes('supply')
                  ? `<option value="supply"${stock === 'supply' ? ' selected' : ''}>Plan incoming stock · On order</option>`
                  : '') +
                (plans.includes('demand')
                  ? `<option value="demand"${stock === 'demand' ? ' selected' : ''}>Plan outgoing stock · Committed</option>`
                  : '') +
                (plans.includes('demandAndTake')
                  ? `<option value="demandAndTake"${stock === 'demandAndTake' ? ' selected' : ''}>Plan outgoing stock · Take on confirmation</option>`
                  : '') +
                (stockCostAvailable && plans.includes('demandAndTakeWithCost')
                  ? `<option value="demandAndTakeWithCost"${valuedPlan ? ' selected' : ''}>Plan outgoing stock · Take at moving average cost</option>`
                  : '') +
                '</select></label>'
              : `<label><input type="checkbox" name="previewStock" value="take"${stock ? ' checked' : ''}> Take from stock</label>`) +
            (costSourceMissing
              ? `<p>${escapeHtml(LINE_STOCK_SENTENCES.costSource)}</p>`
              : '') +
            (stock ? `<p>${stockTerms}</p>` : '') +
            (combined && headerReference && money
              ? '<details class="draft-more"' +
                (invoice ? ' open' : '') +
                '><summary>Customer invoice (optional)</summary>' +
                '<p>Fill in the name, amount and prefix to invoice. Choose a price per unit as well to bill only what was taken from stock, after each slip. Without a price, each unbilled line is billed once at its full amount, regardless of stock issues. Zero amounts are skipped. Negative amounts block billing. Leave all four blank to skip invoicing.</p>' +
                `<label>Invoice record name<input name="previewInvoice" maxlength="80" value="${invoiceName}"></label>` +
                '<label>Invoice amount per line<select name="previewInvoiceAmount"><option value="">Choose a money field</option>' +
                requiredFields
                  .filter((column) => column.format === 'money')
                  .map(
                    (column) =>
                      `<option value="${column.name}"${column.name === invoiceAmount ? ' selected' : ''}>${column.name}</option>`,
                  )
                  .join('') +
                '</select></label>' +
                '<label>Price per unit (bills what was taken)<select name="previewInvoicePrice"><option value="">None: bill the full amount</option>' +
                requiredFields
                  .filter((column) => column.format === 'money')
                  .map(
                    (column) =>
                      `<option value="${column.name}"${column.name === invoicePrice ? ' selected' : ''}>${column.name}</option>`,
                  )
                  .join('') +
                '</select></label>' +
                `<label>Invoice number prefix<input name="previewInvoicePrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" value="${invoicePrefix}"></label>` +
                '<p>Start with a capital letter. Use up to 8 capital letters or digits.</p>' +
                billStageBoxes(
                  'previewInvoiceStage',
                  PLANNED_STAGES,
                  invoice?.stages,
                ) +
                '<p>To record customer payments against this invoice too, fill in all three fields below. Leave all three blank to add payments later.</p>' +
                `<label>Payment record name<input name="previewInvoiceReceipt" maxlength="80" value="${escapeHtml(paidWith?.label ?? '')}"></label>` +
                `<label>Payment number prefix<input name="previewInvoiceReceiptPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" value="${escapeHtml(paidWith?.prefix ?? '')}"></label>` +
                `<label>Payment application record name<input name="previewInvoiceApplication" maxlength="80" value="${escapeHtml(paidWith?.applicationLabel ?? '')}"></label></details>`
              : '') +
            (unitsOffered
              ? `<label><input type="checkbox" name="previewEnteredUnits" value="yes"${enteredUnits ? ' checked' : ''}> Lines can be entered in any unit (for example buy by the case, stock each)</label>`
              : '') +
            (combined && requiredValue
              ? `<label>Limit per slip (optional field name)<input name="previewStockLimit" maxlength="80" value="${stockLimitName}"></label><p>Name a field to set a maximum quantity per line on each slip. Leave blank for no maximum: the person taking stock chooses how much, up to the full remaining quantity.</p>`
              : '') +
            (planning && !combined && requiredValue
              ? `<label>Progress record name (optional)<input name="previewProgress" maxlength="80" value="${progressName}"></label><p>To track partial quantities, name a second record type. This adds a required Unit code to the plan lines.</p>` +
                `<label><input type="checkbox" name="previewProgressBaseUnit" value="yes"${progressBaseUnit ? ' checked' : ''}> Require a positive quantity in the linked item’s base unit</label><p>Name a progress record above to use this check.</p>` +
                `<label>Unit rate field on progress entries (optional)<input name="previewProgressRate" maxlength="80" value="${progressRateName}"></label><p>Name a progress record above to add a rate. Staff enter a currency on that record and a unit rate on every entry.</p>`
              : '') +
            (planning
              ? `<label><input type="checkbox" name="previewOpenApproval" value="yes"${openApproval ? ' checked' : ''}> Opening a record needs an approval</label>`
              : '') +
            (!stock || takesStaffStock(stock)
              ? `<label><input type="checkbox" name="previewPartReturns" value="yes"${!stock || partReturns ? ' checked' : ''}> Part of a slip can come back (when lines take stock)</label>`
              : '') +
            (valuedPlan && recordCostAvailable
              ? `<label><input type="checkbox" name="previewRecordCost" value="yes"${recordCost ? ' checked' : ''}> Record the cost of taken stock on each record</label>`
              : '') +
            '<p>Preview again after changing this choice.</p>'
          : referenceChoices.length
            ? '<p>Preview the record to see whether its lines can take from stock. To receive stock, link a company record in the header and an item on each line, then choose a required decimal quantity.</p>'
            : '') +
        '<button type="submit">Preview record</button></form>';
      // AI-NEW-RECORD-1: one sentence in, the form above filled in. Offered on
      // a plain open and beside its own answer.
      const assistantForm = assistant
        ? `<details class="draft-more" data-assistant${assistant.request === undefined ? '' : ' open'}><summary>Describe a new record with lines</summary>` +
          (assistant.refusal
            ? `<p role="alert">${
                {
                  unsupported:
                    'The assistant cannot fill in this form for that request. Nothing was saved. Describe one new record type with lines, or use the forms here.',
                  invalid:
                    'The assistant did not find choices this form accepts. Nothing was saved. Say it another way, or fill in the form yourself.',
                  unavailable:
                    'The assistant is not available right now. Nothing was saved. You can fill in the form yourself.',
                  noLimit:
                    'The assistant is not open for this company: no monthly spending limit is set. Nothing was saved. You can fill in the form yourself.',
                  limitReached:
                    'This company has reached its monthly spending limit for the assistant, or what is left is too little for this request. Nothing was saved. You can fill in the form yourself.',
                }[assistant.refusal]
              }</p>`
            : '') +
          `<form method="post">${previewBase}` +
          `<label>What should the record keep track of?<textarea name="previewAsk" maxlength="2000" rows="5" required>${escapeHtml(assistant.request ?? '')}</textarea></label>` +
          '<p>The assistant fills in the form for you to check, change and preview. What you type here is sent to the AI provider this company uses, with the names of the record types you can link to, never your records. It saves nothing.</p>' +
          `<button type="submit">${assistant.request === undefined ? 'Fill in the form' : 'Fill in the form again'}</button></form></details>`
        : '';
      const reviewedType = starterRequest
        ? starterInputs(starterRequest)
        : (additions
            ? `<input type="hidden" name="previewAdd" value="${escapeHtml(additions.target)}">` +
              recordAdditionControls(
                additions.boxes,
                additionOffer?.invoice.stages,
              )
            : '') +
          (charge
            ? `<input type="hidden" name="chargeTarget" value="${escapeHtml(charge.target)}"><input type="hidden" name="chargeAccount" value="${escapeHtml(charge.account)}">` +
              (charge.prefix
                ? `<input type="hidden" name="chargePrefix" value="${escapeHtml(charge.prefix)}">`
                : '') +
              (chosen
                ? '<input type="hidden" name="chargeComparison" value="' +
                  escapeHtml(chosen.target) +
                  '">'
                : '') +
              (charge.product
                ? `<input type="hidden" name="chargeProduct" value="${escapeHtml(charge.product)}">`
                : '')
            : '') +
          (booking
            ? `<input type="hidden" name="previewBooked" value="${booked.record}"><input type="hidden" name="previewBookedItem" value="${booked.item}"><input type="hidden" name="previewBookedHome" value="${booked.home}"><input type="hidden" name="previewBookedOut" value="${booked.out}"><input type="hidden" name="previewBookedLate" value="${String(booking?.lateDays ?? 0)}">${booking?.exchange ? '<input type="hidden" name="previewBookedExchange" value="yes">' : ''}`
            : '') +
          (chain
            ? `<input type="hidden" name="previewChainTarget" value="${escapeHtml(chain.target)}"><input type="hidden" name="previewChainNext" value="${nextName}">`
            : '') +
          (payable
            ? `<input type="hidden" name="previewPayableTarget" value="${escapeHtml(payable.target)}"><input type="hidden" name="previewBillPrefix" value="${billPrefix}"><input type="hidden" name="previewPayment" value="${paymentName}"><input type="hidden" name="previewPaymentPrefix" value="${paymentPrefix}"><input type="hidden" name="previewAllocation" value="${applicationName}">${payable.stockCosts ? '<input type="hidden" name="previewStockCosts" value="yes">' : ''}`
            : '') +
          (receipt
            ? `<input type="hidden" name="previewReceiptTarget" value="${escapeHtml(receipt.target)}"><input type="hidden" name="previewReceiptPrefix" value="${receiptPrefix}">${receipt.goesTo ? '<input type="hidden" name="previewReceiptGoesTo" value="bank">' : ''}<input type="hidden" name="previewApplication" value="${applicationName}">` +
              (receipt.creditRole !== undefined
                ? `<input type="hidden" name="previewCreditRole" value="${escapeHtml(receipt.creditRole)}">`
                : '')
            : '') +
          (invoice
            ? `<input type="hidden" name="previewInvoice" value="${invoiceName}"><input type="hidden" name="previewInvoiceAmount" value="${invoiceAmount}">${invoicePrice ? `<input type="hidden" name="previewInvoicePrice" value="${invoicePrice}">` : ''}<input type="hidden" name="previewInvoicePrefix" value="${invoicePrefix}">` +
              billStageControls(
                'previewInvoiceStage',
                PLANNED_STAGES,
                invoice.stages,
              )
            : '') +
          (paidWith
            ? `<input type="hidden" name="previewInvoiceReceipt" value="${escapeHtml(paidWith.label)}"><input type="hidden" name="previewInvoiceReceiptPrefix" value="${escapeHtml(paidWith.prefix)}"><input type="hidden" name="previewInvoiceApplication" value="${escapeHtml(paidWith.applicationLabel)}">`
            : '') +
          (stockLimitName
            ? `<input type="hidden" name="previewStockLimit" value="${stockLimitName}">`
            : '') +
          (enteredUnits && unitsOffered
            ? '<input type="hidden" name="previewEnteredUnits" value="yes">'
            : '') +
          (openApproval
            ? '<input type="hidden" name="previewOpenApproval" value="yes">'
            : '') +
          (partReturns
            ? '<input type="hidden" name="previewPartReturns" value="yes">'
            : '') +
          (recordCost
            ? '<input type="hidden" name="previewRecordCost" value="yes">'
            : '') +
          (timeEntries
            ? '<input type="hidden" name="previewTimeEntries" value="yes">'
            : '') +
          (progressName && progressBaseUnit
            ? '<input type="hidden" name="previewProgressBaseUnit" value="yes">'
            : '') +
          (progressName && progressRateName
            ? `<input type="hidden" name="previewProgressRate" value="${progressRateName}">`
            : '') +
          (progressName
            ? `<input type="hidden" name="previewProgress" value="${progressName}">`
            : '') +
          (planning || receiving
            ? `<input type="hidden" name="previewStock" value="${stock}">`
            : stock === 'withCost'
              ? '<input type="hidden" name="previewStock" value="valued">'
              : stock
                ? '<input type="hidden" name="previewStock" value="take">'
                : '') +
          (document
            ? `<input type="hidden" name="previewLines" value="${lines}"><input type="hidden" name="previewValue" value="${value}">`
            : '') +
          (headerReference
            ? `<input type="hidden" name="previewHeaderLink" value="${escapeHtml(headerReference.target)}"><input type="hidden" name="previewHeaderLinkLabel" value="${headerName}">`
            : '') +
          (reference
            ? `<input type="hidden" name="previewLink" value="${escapeHtml(reference.target)}"><input type="hidden" name="previewLinkLabel" value="${referenceName}">`
            : '') +
          requiredFields
            .map(
              (column, index) =>
                `<input type="hidden" name="previewColumn${index + 1}" value="${column.name}"><input type="hidden" name="previewFormat${index + 1}" value="${column.format}">`,
            )
            .join('') +
          `<input type="hidden" name="previewType" value="${escapeHtml(fieldType)}">`;
      const summary = additions
        ? `the additions to <strong>${addedTo}</strong>`
        : charge
          ? `the charge draft <strong>${name}</strong>`
          : booking
            ? `<strong>${booked.record}</strong> and <strong>${name}</strong>`
            : chain
              ? `<strong>${name}</strong> and <strong>${nextName}</strong>`
              : payable
                ? `the expense bill <strong>${name}</strong> and payment <strong>${paymentName}</strong>`
                : receipt
                  ? `the ${receipt.creditRole !== undefined ? 'credit note' : payingSupplier ? 'supplier payment' : 'receipt'} <strong>${name}</strong>`
                  : document
                    ? `<strong>${name}</strong> linked to ${target}` +
                      (headerReference
                        ? ` and a required ${headerName} link to ${headerType} on each record`
                        : '') +
                      (money
                        ? ' and a required Currency field for all money amounts'
                        : '') +
                      ` with ${lines} and ${requiredValue ? 'required ' : ''}${value} (${typeName})` +
                      (requiredFields.length
                        ? ' plus required fields ' +
                          requiredFields.map((column) => column.name).join(', ')
                        : '') +
                      (reference
                        ? ` and a required ${referenceName} link to ${referenceType} on each line`
                        : '')
                    : `<strong>${name}</strong> (${typeName})`;
      return (
        // STARTER-INSTALL-1: a plain open lists the starter's steps first.
        (starter && !starterRequest && !standalone && !document && !label
          ? starterPanel(base, starter)
          : '') +
        '<aside class="panel">' +
        (invalid && !starterRequest
          ? additions
            ? '<p role="alert">Tick at least one choice that is offered here. Use new, different record names and different number prefixes.</p>'
            : charge
              ? charge.prefix
                ? '<p role="alert">Choose the supplier type linked to the request, require Product and use an available name and bill prefix.</p>'
                : '<p role="alert">Choose an available receipt and account type and an unused charge record name.</p>'
              : booking
                ? '<p role="alert">Choose two different, unused record type names and three different link names.</p>'
                : chain
                  ? '<p role="alert">Choose an available progress type and two different, unused record names.</p>'
                  : payable
                    ? '<p role="alert">Check the supplier type. Choose three distinct, unused record names and different bill and payment prefixes.</p>'
                    : receipt
                      ? receipt.creditRole === CREDIT_INVOICE_LINES &&
                        invoiceTarget?.lineCreditClosed
                        ? `<p role="alert">${escapeHtml(invoiceTarget.lineCreditClosed)}</p>`
                        : receipt.creditRole !== undefined
                          ? '<p role="alert">Check that the document type is available, that the account suits it (Expense or Other expense for a supplier, Revenue or Discounts given for a customer) and choose two distinct, unused record names.</p>'
                          : '<p role="alert">Check that the document type is available and choose two distinct, unused record names.</p>'
                      : diagnostic({ code: 'FIELD_PREVIEW_INVALID' })
          : '') +
        (invalid && document
          ? '<p>Check the record type and line table names too. Choose a new record type name and give each field a different name. Description and Line number are already in use.</p>'
          : '') +
        (starterRequest
          ? starter
            ? starterStepPanel(
                base,
                starter,
                starterRequest,
                invalid
                  ? (starterRefusal ??
                      'This step cannot be previewed with these names and your current access.')
                  : undefined,
                outcome !== undefined,
              )
            : ''
          : additions
            ? `<h2>Add to ${addedTo}</h2>` +
              (additionOffer
                ? recordAdditionForm(base, additionOffer, additions.boxes)
                : '')
            : charge
              ? '<h2>New charge draft</h2>' + chargeForm
              : booking
                ? '<h2>Bookings that move stock</h2>' + bookingForm
                : chain
                  ? '<h2>Follow-up quantities</h2>' + chainForm
                  : payable
                    ? '<h2>New supplier bills and payments</h2>' + payableForm
                    : receipt
                      ? '<h2>' +
                        settlementTitle +
                        '</h2>' +
                        (receipt.creditRole !== undefined
                          ? creditForm
                          : receiptForm)
                      : document
                        ? '<h2>New record with lines</h2>' + documentForm
                        : fieldForm) +
        assistantForm +
        (!standalone && !document && !label && !starterRequest
          ? additionOffers
              .map((offer) => {
                const saved =
                  savedAdditions?.target === offer.entityId
                    ? savedAdditions.boxes
                    : undefined;
                return `<details class="draft-more"${saved ? ' open' : ''}><summary>${saved ? 'Saved additions to' : 'Add to'} ${escapeHtml(offer.label)}</summary>${recordAdditionForm(base, offer, saved)}</details>`;
              })
              .join('') +
            `<details class="draft-more"><summary>New record with lines</summary>${documentForm}</details>` +
            (payableForm
              ? `<details class="draft-more"${reopened ? ' open' : ''}><summary>${reopened ? 'Saved supplier bills and payments' : 'New supplier bills and payments'}</summary>${reopened ? payableFormFor(reopened) : payableForm}</details>`
              : '') +
            (receiptForm
              ? `<details class="draft-more"><summary>${settlementTitle}</summary>${receiptForm}</details>` +
                `<details class="draft-more"><summary>New credit note</summary>${creditForm}</details>`
              : '') +
            (chargeForm
              ? `<details class="draft-more"><summary>New charge draft</summary>${chargeForm}</details>`
              : '') +
            (bookingForm
              ? `<details class="draft-more"><summary>Bookings that move stock</summary>${bookingForm}</details>`
              : '') +
            (chainForm
              ? `<details class="draft-more"><summary>Follow-up quantities</summary>${chainForm}</details>`
              : '') +
            (design ? designForms(base, design) : '') +
            (refund?.choices.length
              ? `<details class="draft-more"${refund.saved ? ' open' : ''}><summary>${refund.saved ? 'Saved customer refund' : 'New customer refund'}</summary>${refundForm(base, refund)}</details>`
              : '') +
            rolesToGive(role) +
            (role?.choices.length
              ? `<details class="draft-more"${role.saved ? ' open' : ''}><summary>${role.saved ? 'Saved staff role' : 'Staff role'}</summary>${roleForm(base, role)}</details>`
              : '') +
            (approval?.types.length
              ? `<details class="draft-more"${approval.saved ? ' open' : ''}><summary>${approval.saved ? 'Saved approval of a move' : 'Approval of a move'}</summary>${approvalForm(base, approval)}</details>`
              : '')
          : '') +
        (offer && (!standalone || standaloneTerms)
          ? `<form method="post">${previewBase}${helped}<input type="hidden" name="previewLabel" value="${escapeHtml(offer.label)}">${reviewedType}<input type="hidden" name="previewSave" value="${escapeHtml(offer.token)}"><p>Save the preview for ${summary}.</p>${documentTerms}${standaloneTerms}<button type="submit">Save draft</button></form>`
          : '') +
        (reviewOffer &&
        (!standalone || standaloneTerms) &&
        (outcome === 'saved' || outcome === 'reused')
          ? `<form method="post">${previewBase}${helped}<input type="hidden" name="previewLabel" value="${escapeHtml(reviewOffer.label)}">${reviewedType}<input type="hidden" name="previewReview" value="${escapeHtml(reviewOffer.token)}"><p>Ask another person to review ${summary}.</p>${documentTerms}${standaloneTerms}<button type="submit">Send for review</button></form>`
          : '') +
        '</aside>' +
        (document || standalone
          ? '<p class="panel">Open Customize on a larger screen to edit the record type.</p>'
          : '<p class="panel">Open Customize on a larger screen to edit the field.</p>')
      );
    }
    case 'publishDiff':
      if (standalone)
        return standaloneTerms
          ? `<section class="panel"><h2>Proposed change</h2>${standaloneTerms}</section>`
          : '';
      if (document)
        return label && !invalid
          ? `<section class="panel"><h2>Proposed change</h2><p>Create ${name} with a required name and a required link to ${target}. Add the ${lines} table with a line number, required description and ${requiredValue ? 'required' : 'optional'} ${value} (${typeName}) on each line.</p>` +
              (money
                ? '<p>Each record requires one Currency. All money amounts on its lines use that currency.</p>'
                : '') +
              (headerReference
                ? `<p>Each record also requires a <strong>${headerName}</strong> link to ${headerType}.</p>`
                : '') +
              (reference
                ? `<p>Each line requires a <strong>${referenceName}</strong> link to ${referenceType}.</p>`
                : '') +
              documentTerms +
              (requiredFields.length
                ? '<p>Each line also requires these fields.</p><ul>' +
                  requiredFields
                    .map(
                      (column) =>
                        `<li><strong>${column.name}</strong> — ${column.description}</li>`,
                    )
                    .join('') +
                  '</ul>'
                : '') +
              '</section>'
          : '';
      return label
        ? '<section class="panel"><h2>Proposed change</h2><p>Add ' +
            name +
            ' as optional ' +
            typeName +
            ' on ' +
            escapeHtml(entityLabel) +
            '. Existing records can leave it blank.</p></section>'
        : '';
    default:
      return '';
  }
}

/** SCREENS-UPGRADE-1: one added button, before the page's look places it. */
export interface PopupButton {
  readonly actionId: string;
  readonly html: string;
}

/**
 * The look of the record this page shows. What the company put beside a field
 * or in a section is known once the command bar was drawn, so it is drawn
 * first; the bar's own slot draws it again.
 */
function lookOf(context: SurfaceComponentContext): PageLook | null {
  const data = context.data;
  const record =
    (data?.status === 'READY' ? data.composition?.record : undefined) ??
    recordFrom(data);
  const look = pageLook(context.surface, record);
  if (look && record && !look.drawn) {
    look.startBar();
    const slot = context.surface.slots.find(
      (one) =>
        surfaceSlotClassName(context.surface, one) === 'command-bar-slot',
    );
    if (slot) renderCommandBar({ ...context, slot });
  }
  return look;
}

/** The look of a form's record page: how wide its fields are, what is off. */
function formLook(
  context: SurfaceComponentContext,
  record: SemanticRecordDto | null,
): PageLook | null {
  const page = relatedSurface(context, 'record');
  return page ? pageLook(page, record) : null;
}

function renderCommandBar(context: SurfaceComponentContext): string {
  if (context.data?.status === 'READY' && context.data.compositionTask)
    return slotPanel(context, '', 'command-bar-slot');
  const record = recordFrom(context.data);
  if (context.surface.surfaceRole === 'form') {
    const admission = resolveFormAdmission(context, record);
    return slotPanel(
      context,
      admission.status === 'admitted'
        ? renderFormActions(context, record, admission.operation.operationId)
        : '',
      'command-bar-slot',
    );
  }

  const form = relatedSurface(context, 'form');
  const update = operationForIntent(context, 'update');
  const commands = record ? recordCommands(context, record) : [];
  const composition =
    context.data?.status === 'READY' ? context.data.composition : undefined;
  const look = pageLook(context.surface, composition?.record ?? record);
  look?.startBar();
  const offer = (buttonId: string, html: string) =>
    look?.offer(buttonId, html) ?? html;
  const next = composition && recordNextStep(context, composition, commands);
  const nextActionId =
    next && 'action' in next ? next.action.actionId : undefined;
  const compositionActions = composition
    ? renderCompositionActions(
        context.surface,
        composition,
        context.view,
        nextActionId,
      )
    : '';
  const menu = composition
    ? renderCompositionMenu(
        context.surface,
        composition,
        context.view,
        nextActionId,
      )
    : '';
  const progressiveActions =
    context.surface.composition?.presentation?.recordActions === 'progressive';
  const technical =
    record && technicalInMenu(context)
      ? recordTechnicalDetails(context, record)
      : '';
  const editor = context.surface.documentEditor;
  const documentEditable =
    !editor?.stateFieldId ||
    (record &&
      editor.editableStateIds?.some(
        (state) => record.values[editor.stateFieldId!] === state,
      ));
  const edit =
    record &&
    form &&
    update &&
    documentEditable &&
    operationAvailableForRecord(update, record)
      ? offer(
          'edit',
          `<a class="secondary-action" href="${escapeHtml(surfaceHref(form, record.recordId, false, context))}">Edit</a>`,
        )
      : '';
  const create = form
    ? offer(
        'create',
        `<a class="secondary-action" href="${escapeHtml(surfaceHref(form, undefined, false, context))}">New</a>`,
      )
    : '';
  const customize =
    context.data?.status === 'READY' && context.data.customizeHref
      ? '<a class="secondary-action" href="' +
        escapeHtml(context.data.customizeHref) +
        '">Customize</a>'
      : '';
  const added =
    context.data?.status === 'READY'
      ? (context.data.popupButtons ?? [])
          .map(({ actionId, html }) => offer(actionId, html))
          .join('')
      : '';
  const popups =
    context.data?.status === 'READY'
      ? (added
          ? `<details class="action-overflow"><summary>Custom actions</summary><div class="action-overflow__menu">${added}</div></details>`
          : '') + (context.data.contactCommands ?? '')
      : '';
  if (progressiveActions) {
    const secondary: string[] = [];
    const overflow = [popups, create, customize];
    for (const command of commands) {
      if (
        next &&
        'operationId' in next &&
        command.operationId === next.operationId
      )
        continue;
      const destination =
        secondary.length < 2 && visibleTransition(context, command)
          ? secondary
          : overflow;
      const button = offer(
        command.operationId,
        renderCapabilityCommand(context, record!, command),
      );
      if (button) destination.push(button);
    }
    overflow.push(
      record
        ? offer('archive', renderLifecycleForm(context, record)) +
            mergeLink(context, record)
        : '',
      menu,
      look?.menu ?? '',
    );
    const otherActions = overflow.join('');
    const more = otherActions + technical;
    const controls =
      (look?.front ?? '') +
      edit +
      secondary.join('') +
      (more
        ? `<details class="${otherActions ? 'composition-record-actions' : 'action-overflow'}"><summary aria-label="More record actions"><span aria-hidden="true">…</span> More</summary><div class="action-overflow__menu">${more}</div></details>`
        : '');
    return slotPanel(
      context,
      compositionActions +
        (controls
          ? `<div class="record-header-commands" aria-label="Record commands" role="group">${controls}</div>`
          : ''),
      'command-bar-slot',
    );
  }
  const actions = commands
    .sort(commandPresentationOrder)
    .map((command) =>
      offer(
        command.operationId,
        renderCapabilityCommand(context, record!, command),
      ),
    )
    .join('');
  const lifecycle = record
    ? renderLifecycleOverflow(context, record, technical, look)
    : '';
  return slotPanel(
    context,
    `${compositionActions}<div class="command-bar" aria-label="Record commands">${look?.front ?? ''}${popups}${edit}${create}${customize}${actions}${lifecycle}${menu}</div>`,
    'command-bar-slot',
  );
}

/** Unclassified and blocked destinations stay in More. */
function visibleTransition(
  context: SurfaceComponentContext,
  command: CompiledSurfaceOperationBinding,
): boolean {
  const transition = command.transition;
  if (!transition) return false;
  const role = stateRole(
    context,
    transition.stateFieldId,
    transition.toStateId,
  );
  return role !== null && role !== 'blocked';
}

/**
 * The current document workflow has one settled primary/secondary pair but no
 * authored command-order carrier: Release advances the document and Cancel is
 * the alternative. Keep every other command in the binding's deterministic
 * order rather than inventing meaning for unknown verbs.
 */
function commandPresentationOrder(
  left: CompiledSurfaceOperationBinding,
  right: CompiledSurfaceOperationBinding,
): number {
  return commandPresentationRank(left) - commandPresentationRank(right);
}

function commandPresentationRank(
  operation: CompiledSurfaceOperationBinding,
): number {
  const verb = operation.operationId.slice(
    operation.operationId.lastIndexOf('_') + 1,
  );
  if (verb === 'release') return 0;
  if (verb === 'cancel') return 2;
  return 1;
}

function taskOwnsCommand(
  context: SurfaceComponentContext,
  operation: CompiledSurfaceOperationBinding,
): boolean {
  // A declared Task owns its operation's input/conditions. A bare command
  // must not offer a second route which omits those inputs or conditions.
  // Only a Task of that one step owns it (Place order, Approve, Void): a Task
  // chaining it with other work -- a counter sale confirms, then reserves,
  // ships, invoices and takes payment (SALES-EXTRAS) -- is a different piece
  // of work, and the order's own Confirm stays offered (INTEGRATION).
  return (
    context.surface.composition?.actions.some(
      (action) =>
        action.steps.length === 1 &&
        action.steps.some(
          (step) =>
            step.operation.targetId === operation.operationId &&
            step.bindings.some(
              (binding) =>
                binding.path.length === 1 &&
                binding.path[0] === 'recordId' &&
                binding.value.source === 'record' &&
                binding.value.field === 'recordId',
            ),
        ),
    ) ?? false
  );
}

/**
 * Two effects bind to the `command` intent and they post identical arguments:
 * a registered capability, and a record transition. The FORM is therefore the
 * same; only the standing explanation differs, because a transition stages no
 * draft and appends no business fact -- it moves one state under a
 * compare-and-swap. Saying otherwise would describe an effect that does not
 * happen.
 */
function renderCapabilityCommand(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
  operation: CompiledSurfaceOperationBinding,
  /**
   * A record progression's next step renders the same command under its own
   * accessible name (its label kept within it), without the standing
   * explanation, so it never doubles the command bar's control.
   */
  next?: { readonly name: string },
): string {
  // Both sides of the merge are load-bearing and they compose exactly.
  // `5g3-sm` distinguishes the standing explanation by effect kind; this
  // packet replaces the `intent=command` hidden input with the operation's own
  // id. A release and a cancel are both transitions, so before this merge they
  // would have been two identical forms differing only in their button label
  // and posting the same `intent` -- the collision this packet fixes, arriving
  // for the first time on a tree where transitions actually bind.
  // The button says what it does; no developer sentence beside it (LOOP-1).
  const explanation = '';
  return `<form class="capability-command" method="post" action="${escapeHtml(surfaceHref(context.surface, record.recordId, record.archived, context))}" data-capability-id="${escapeHtml(operation.capabilityId ?? '')}" data-operation-id="${escapeHtml(operation.operationId)}"><input type="hidden" name="operationId" value="${escapeHtml(operation.operationId)}"><input type="hidden" name="idempotencyKey" value="${randomUUID()}"><input type="hidden" name="recordId" value="${escapeHtml(record.recordId)}"><input type="hidden" name="expectedRevision" value="${record.revision}">${explanation}<button type="submit" data-action-id="${escapeHtml(operation.operationId)}"${next ? ` aria-label="${escapeHtml(next.name)}"` : ''}>${escapeHtml(operation.label)}</button></form>`;
}

function renderKeyFacts(context: SurfaceComponentContext): string {
  // A record page's technical details are in its menu (LOOK-1 round 3).
  if (
    context.surface.composition?.presentation?.technicalDetails ===
    'progressive'
  )
    return slotPanel(context, '', 'key-facts-slot');

  const data = context.data ?? { status: 'UNBOUND' as const };
  if (data.status === 'UNBOUND') {
    return slotPanel(context, '', 'key-facts-slot');
  }
  if (data.status === 'DIAGNOSTIC') {
    return slotPanel(context, dataDiagnostic(data.code), 'key-facts-slot');
  }
  const record = recordFrom(data);
  // A new record has no facts yet; its title and Draft badge already say
  // what it is (UX-FORM-QUIET), so the slot is ready and empty.
  if (!record && context.surface.surfaceRole === 'form') {
    return slotPanel(context, '', 'key-facts-slot');
  }
  // A page whose title already names the record and its state keeps its
  // identity and revision in the record page's menu (LOOK-1 round 3); the
  // edit form's title says the same, so it repeats no card of its own.
  if (
    record &&
    (context.surface.surfaceRole === 'record' ||
      context.surface.surfaceRole === 'form') &&
    hasSurfaceSlot(context, 'titleStatus')
  )
    return slotPanel(context, '', 'key-facts-slot');
  const compatibilityStatus =
    record && !hasSurfaceSlot(context, 'titleStatus')
      ? `<span class="status-pill" data-status-role="${record.archived ? 'attention' : 'success'}">${record.archived ? 'Archived' : 'Active'} · revision ${record.revision}</span>`
      : '';
  const compatibilityFeedback = hasSurfaceSlot(context, 'titleStatus')
    ? ''
    : feedbackHtml(context.feedback);
  const compatibilityActions =
    record && !hasSurfaceSlot(context, 'commandBar')
      ? renderLifecycleOverflow(context, record)
      : '';
  return slotPanel(
    context,
    record
      ? `${compatibilityFeedback}<section class="panel key-facts-panel" data-data-state="exact" data-record-id="${escapeHtml(record.recordId)}"><div class="panel__heading"><div><h2>${escapeHtml(recordTitle(context, record))}</h2></div>${compatibilityStatus}</div><dl class="key-fact-grid"><div><dt>Record</dt><dd><code>${escapeHtml(shortIdentity(record.recordId))}</code></dd></div><div><dt>State</dt><dd>${record.archived ? 'Archived' : 'Active'}</dd></div><div><dt>Revision</dt><dd>${String(record.revision)}</dd></div></dl>${compatibilityActions}</section>`
      : dataDiagnostic('QUERY_NOT_FOUND'),
    'key-facts-slot',
  );
}

/** Each caller supplies HTML from its original bound control or governed read. */
export function renderLayoutSection(
  section: LayoutBody['sections'][number],
  fieldHtml: (
    field: LayoutBody['sections'][number]['fields'][number],
  ) => string | undefined,
  escape: (value: string) => string,
  mode: 'form' | 'detail',
  mapHtml = '',
  domId = '',
  /** SCREENS-UPGRADE-1: its colour, its rule's word and buttons put in it. */
  look?: { readonly mark: string; readonly word: string; readonly end: string },
): string {
  const wrap = (html: string) =>
    mode === 'form'
      ? `<div class="form-fields">${html}</div>`
      : `<dl class="record-fields">${html}</dl>`;
  const shown: string[] = [],
    more: string[] = [],
    names: string[] = [];
  for (const field of section.fields) {
    const html = fieldHtml(field);
    if (!html) continue;
    if (field.tier === 'progressive') {
      more.push(html);
      names.push(escape(field.label.text));
    } else shown.push(html);
  }
  // UI-POLISH-1: a detail field with no value waits behind "Show all fields".
  const quietCount =
    mode === 'detail'
      ? [...shown, ...more].filter((html) => html.includes('data-field-quiet'))
          .length
      : 0;
  const content =
    wrap(shown.join('')) +
    showAllFields(quietCount) +
    (more.length
      ? `<details class="draft-more"${more.some((s) => s.includes('aria-invalid="true"')) ? ' open' : ''}><summary>More details <span class="draft-more__names">${names.join(', ')}</span></summary>${wrap(more.join(''))}</details>`
      : '');
  const id = escape(section.id),
    label = escape(section.label.text);
  return mode === 'form'
    ? `<fieldset class="form-field--wide"${domId ? ` id="${domId}"` : ''} data-layout-section="${id}"><legend>${label}</legend>${content}</fieldset>`
    : `<section class="panel" data-composition-fields data-layout-section="${id}"${look?.mark ?? ''}><h2>${label}${look?.word ?? ''}</h2>${content}${mapHtml}${look?.end ?? ''}</section>`;
}

function renderLayoutDetailSection(
  context: SurfaceComponentContext,
  section: LayoutBody['sections'][number],
  record: SemanticRecordDto,
  cells?: Readonly<Record<string, string>>,
  map?: string,
): string {
  const look = lookOf(context);
  if (look?.hides('formSection', section.id)) return '';
  const tone = look?.tone('formSection', section.id);
  return renderLayoutSection(
    section,
    (field) => {
      if (look?.hides('field', field.id)) return undefined;
      // Composed reads have already formatted the bound column. Operation read-backs carry field IDs.
      const value = cells
        ? escapeHtml(cells[field.binding] ?? '—')
        : recordFieldValue(context, record, field.id);
      const stored = record.values[field.id];
      const empty = cells
        ? isQuietFigure(cells[field.binding])
        : stored === null || stored === undefined || stored === '';
      const after = look?.fieldAfter(field.id) ?? '';
      return `<div data-field-id="${escapeHtml(field.id)}"${empty && !after ? ' data-field-quiet' : ''}${look?.fieldMarks(field.id) ?? ''}><dt>${escapeHtml(field.label.text)}</dt><dd>${look?.fieldValue(field.id, value) ?? value}${after}</dd></div>`;
    },
    escapeHtml,
    'detail',
    map,
    '',
    look
      ? {
          mark: toneMark(tone),
          word: tone ? partTonePill(tone) : '',
          end: look.beside('section', section.id),
        }
      : undefined,
  );
}

/** The record page of a type, for a link; none when the release has none. */
function recordPageOf(
  context: Pick<SurfaceComponentContext, 'surfaces' | 'view'>,
  entityId: string,
): CompiledSurfaceDefinition | undefined {
  return context.surfaces?.find(
    (surface) =>
      surface.lifecycle === 'active' &&
      surface.surfaceRole === 'record' &&
      surfaceSourceEntityId(context.view, surface) === entityId,
  );
}

type DueLinks = Pick<
  SurfaceComponentContext,
  'surfaces' | 'view' | 'legalEntitySelection'
>;

/** SERVICE-DUE-1: rows of what is due; `own` leaves out the record itself. */
function dueTable(
  rows: readonly DueRow[],
  links: DueLinks,
  caption: string,
  own?: string,
): string {
  const link = (entityId: string, recordId: string, title: string) => {
    const page = recordPageOf(links as SurfaceComponentContext, entityId);
    const name = escapeHtml(title || 'Open');
    return page
      ? `<a href="${escapeHtml(surfaceHref(page, recordId, false, links as SurfaceComponentContext))}">${name}</a>`
      : name;
  };
  const columns = ['Due', 'Status', 'Next', 'Last done', 'In progress'];
  return `<div class="data-table-wrap"><table class="review-pairs" role="table"><caption>${escapeHtml(caption)}</caption><thead role="rowgroup"><tr role="row">${columns.map((name) => `<th scope="col" role="columnheader">${name}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows
    .map((row) => {
      const words = dueWords(row);
      const names = [
        ...(row.record.id === own
          ? []
          : [link(row.record.entityId, row.record.id, row.title)]),
        ...(row.about && row.about.id !== own
          ? [link(row.about.entityId, row.about.id, row.about.title)]
          : []),
      ].join(' · ');
      const cell = (column: string, html: string) =>
        `<td role="cell" data-column-label="${column}">${html}</td>`;
      return `<tr role="row" data-due="${row.status}" data-record-id="${escapeHtml(row.record.id)}"><th scope="row" role="rowheader">${escapeHtml(row.label)}${names ? `<br>${names}` : ''}</th>${cell('Status', escapeHtml(words.status))}${cell(
        'Next',
        [words.next, ...words.notes]
          .filter(Boolean)
          .map((text) => escapeHtml(text))
          .join('<br>'),
      )}${cell('Last done', escapeHtml(words.last))}${cell(
        'In progress',
        row.open ? link(row.open.entityId, row.open.id, row.open.title) : '',
      )}</tr>`;
    })
    .join('')}</tbody></table></div>`;
}

const dueMore = (answer: Extract<DueAnswer, { kind: 'due' }>) =>
  (answer.more
    ? `<p>${String(answer.more)} more are not on this page. Finish or narrow what is shown to see them.</p>`
    : '') +
  (answer.withheld
    ? `<p>${String(answer.withheld)} other kinds of due work are not shown: you may not open every list they are worked out from.</p>`
    : '');

const dueNotShown = (kind: Exclude<DueAnswer['kind'], 'due'>) =>
  kind === 'unavailable'
    ? 'Not shown: you may not open every list this is worked out from.'
    : escapeHtml(DUE_REFUSALS[kind]);

/** SERVICE-DUE-1: what is due on this record, or about it. */
function renderDuePanel(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  if (!data?.due) return '';
  if (data.due.kind !== 'due')
    return `<section class="panel" data-due-panel="${data.due.kind}"><h2>Due</h2><p>${dueNotShown(data.due.kind)}</p></section>`;
  const { rows, today } = data.due;
  const own = (data.composition?.record ?? data.records[0])?.recordId;
  return `<section class="panel" data-due-panel="due"><h2>Due</h2>${rows.length ? dueTable(rows, context, `Worked out for ${today}`, own) : '<p>Nothing is due again on this record.</p>'}${dueMore(data.due)}</section>`;
}

/** HISTORY-1: who changed what on this record, newest first. */
function renderRecordChanges(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  if (!data?.recordChanges) return '';
  if (data.recordChanges === 'withheld')
    return '<section class="panel" data-record-changes="withheld"><h2>Changes</h2><p>Not shown: you may not read all this rests on, or it could not be read just now.</p></section>';
  const { rows, notes } = changeWords(
    context.view,
    data.recordChanges,
    displayFieldValue,
    (entityId) => resourceLabel(context.view, entityId),
  );
  const record = data.composition?.record ?? data.records[0];
  const heads = ['When', 'Who', 'What', 'From', 'To'];
  const table = rows.length
    ? `<div class="data-table-wrap"><table class="review-pairs" role="table"><thead role="rowgroup"><tr role="row">${heads.map((head) => `<th scope="col" role="columnheader">${head}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows
        .map(
          ({ cells }) =>
            `<tr role="row" data-record-change>${cells.map((cell, at) => `<td role="cell" data-column-label="${heads[at]!}">${escapeHtml(cell)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table></div>`
    : '';
  const older = !data.recordChanges.older
    ? ''
    : data.allChanges
      ? '<p>There are older changes than the ones listed here.</p>'
      : record
        ? `<p><a data-older-changes href="${escapeHtml(`${surfaceHref(context.surface, record.recordId, record.archived, context)}&${CHANGES_PARAMETER}=all`)}">Show older changes</a></p>`
        : '';
  return `<section class="panel" data-record-changes="shown"><h2>Changes</h2>${table}${notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}${older}</section>`;
}

/** NUMBER-OWN-1: in the list of a type called by its number, a record without
 * one is called, and opened, by the name it had. */
function withStandInNames(
  context: SurfaceComponentContext,
  records: readonly SemanticRecordDto[],
): readonly SemanticRecordDto[] {
  const catalog = context.view.projections.query.payload;
  const entityId = surfaceSourceEntityId(context.view, context.surface);
  const called = entityId ? calledByNumber(catalog, entityId) : undefined;
  if (!called) return records;
  const field = called.numberFieldId;
  return records.map((record) => {
    const own = record.values[field] ?? null;
    const name = labelOrName(catalog, record, field, own);
    return name === own
      ? record
      : { ...record, values: { ...record.values, [field]: name } };
  });
}

/** NUMBER-OWN-1: from a type's list to its records without a number. */
function unnumberedNote(context: SurfaceComponentContext): string {
  const offer =
    context.data?.status === 'READY' ? context.data.unnumbered : undefined;
  const entityId = surfaceSourceEntityId(context.view, context.surface);
  if (!offer || !entityId) return '';
  const company =
    context.legalEntitySelection?.length === 1
      ? context.legalEntitySelection[0]!
      : null;
  return `<p><a data-give-numbers-link href="${escapeHtml(giveNumbersHref({ entityId, company }))}">Give ${offer.count === 1 ? 'a number to the 1 record' : `numbers to the ${String(offer.count)} records`} without one</a></p>`;
}

/** BUDGET-CHARTS-1: what stands on "Paste rows", from the text to the yes. */
export type BudgetPasteState =
  | { readonly kind: 'notAllowed' }
  | { readonly kind: 'start' }
  | {
      readonly kind: 'read';
      readonly text: string;
      readonly pasted: PastedBudget;
      readonly problems: readonly string[];
      readonly changed?: true;
    }
  | {
      readonly kind: 'added';
      readonly text: string;
      readonly pasted: PastedBudget;
      readonly added: number;
      readonly stopped?: string;
    };
export function budgetPasteBody(
  ask: BudgetPasteAsk,
  budget: Pick<BoundCompanyBudget, 'label' | 'currencyCode'>,
  companyName: string,
  state: BudgetPasteState,
  carried: {
    readonly key: string;
    readonly releaseId: string;
    readonly style: string;
  },
  listHref: string | null,
): { readonly title: string; readonly html: string } {
  const h = escapeHtml;
  const title = 'Paste rows';
  const page = (html: string) => ({
    title,
    html: `<header><h1>${title}</h1></header><p>Budget “${h(budget.label)}” of ${h(companyName)}, in ${h(budget.currencyCode)}.</p>${html}${listHref ? `<p><a href="${h(listHref)}">Back to the list</a></p>` : ''}`,
  });
  if (state.kind === 'notAllowed')
    return page(
      '<p role="alert" data-budget-refused>You need the right to read all rows of this budget and to add one. Ask an owner of the business.</p>',
    );
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${h(value)}">`;
  const kept =
    hidden('budgetKey', carried.key) +
    hidden('budgetRelease', carried.releaseId);
  const text = state.kind === 'start' ? '' : state.text;
  const askStyle = state.kind === 'read' && state.pasted.askStyle;
  const styles = [
    ['dot', '1,234.50 (a point before the cents)'],
    ['comma', '1.234,50 (a comma before the cents)'],
  ] as const;
  const style =
    askStyle || carried.style
      ? `<label>How the numbers are written <select name="budgetStyle"><option value="">Choose…</option>${styles.map(([value, label]) => `<option value="${value}"${carried.style === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>`
      : '';
  const form = `<form method="post" action="${h(budgetPasteHref(ask))}" data-budget-paste>${kept}<label>Rows copied from a spreadsheet <textarea name="budgetText" rows="12" required maxlength="${String(MOST_PASTED_LETTERS)}">${h(text)}</textarea></label><p>Either three columns: account code, month and amount. Or the account code in the first column and one column for each month, with the months as headings. Write a month as 2027-04 or April 2027.</p>${style}<button type="submit" name="budgetStep" value="check"${state.kind === 'read' && !state.problems.length && !askStyle ? ' class="secondary-action"' : ' class="primary-action"'}>Check the rows</button></form>`;
  if (state.kind === 'start') return page(form);
  const rows = state.pasted.rows;
  const amounts = (count: number) =>
    `${String(count)} ${count === 1 ? 'amount' : 'amounts'}`;
  const table = rows.length
    ? `<div class="data-table-wrap"><table class="review-pairs" role="table"><caption>What was read</caption><thead role="rowgroup"><tr role="row">${['Line', 'Account code', 'Month', `Amount (${h(budget.currencyCode)})`].map((name) => `<th scope="col" role="columnheader">${name}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows
        .map(
          (row) =>
            `<tr role="row" data-budget-row><td role="cell" data-column-label="Line">${String(row.line)}</td><td role="cell" data-column-label="Account code">${h(row.account)}</td><td role="cell" data-column-label="Month">${h(row.month)}</td><td role="cell" data-column-label="Amount">${h(row.amount)}</td></tr>`,
        )
        .join('')}</tbody></table></div>`
    : '';
  const addForm = (button: string) =>
    `<form method="post" action="${h(budgetPasteHref(ask))}" data-budget-add>${kept}${hidden('budgetText', text)}${hidden('budgetStyle', carried.style)}<button type="submit" class="primary-action" name="budgetStep" value="add">${button}</button></form>`;
  if (state.kind === 'added') {
    const left = rows.length - state.added;
    return page(
      `<p role="status" data-budget-added="${String(state.added)}">${amounts(state.added)} ${state.added === 1 ? 'is' : 'are'} in the budget now.</p>` +
        (left
          ? `<p role="alert" data-budget-left="${String(left)}">${state.stopped ? h(state.stopped) : 'That is as many as one press takes.'} ${amounts(left)} ${left === 1 ? 'is' : 'are'} not added yet. What was added stays, and is not added twice.</p>${addForm('Go on')}`
          : ''),
    );
  }
  const notes = state.pasted.notes
    .map((note) => `<p data-budget-note>${h(note)}</p>`)
    .join('');
  const changed = state.changed
    ? '<p role="alert" data-budget-changed>The application was changed since you opened this page, so nothing was added. Read the rows again.</p>'
    : '';
  if (askStyle)
    return page(
      `<p role="alert" data-budget-style>These numbers can be read two ways: “1,200” may be 1200.00 or 1.20. Say how they are written.</p>${form}`,
    );
  if (state.problems.length)
    return page(
      `${changed}<section role="alert" data-budget-problems><p>Nothing was added. Correct this first:</p><ul>${state.problems
        .slice(0, 20)
        .map((problem) => `<li>${h(problem)}</li>`)
        .join(
          '',
        )}</ul>${state.problems.length > 20 ? `<p>And ${String(state.problems.length - 20)} more.</p>` : ''}</section>${notes}${form}`,
    );
  return page(
    `${changed}${notes}<p>Nothing is added yet. Compare the rows with your spreadsheet. An account code the company does not have is named on the income statement and left out of its budget.</p>${table}${addForm(`Add ${amounts(rows.length)}`)}<h2>Something wrong?</h2>${form}`,
  );
}

/** NUMBER-OWN-1: how many and which numbers, the press, and what it did. */
export function giveNumbersBody(
  ask: GiveNumbersAsk,
  offer: NumberingOfferNow | 'notAllowed' | null,
  /** The part just done, and the sum of all parts of this yes. */
  after: {
    readonly done: NumberingDone | 'notAllowed' | 'changed';
    readonly sum: NumberingSum;
  } | null,
  listHref: string | null,
  requestKey: string,
  releaseId: string,
): { readonly title: string; readonly html: string } {
  const title = 'Give numbers';
  const back = listHref
    ? `<p><a href="${escapeHtml(listHref)}">Back to the list</a></p>`
    : '';
  const page = (html: string) => ({
    title,
    html: `<header><h1>${title}</h1></header>${html}${back}`,
  });
  const done = after?.done;
  if (done === 'notAllowed' || offer === 'notAllowed')
    return page(
      '<p role="alert" data-numbers-refused="notAllowed">You may not see and edit all of these records, so you cannot give them numbers. Ask somebody who may.</p>',
    );
  const did =
    after && (done !== 'changed' || after.sum.given > 0)
      ? `<p role="status" data-numbers-given="${String(after.sum.given)}">${escapeHtml(givenWords(after.sum))}</p>${leftOutWords(
          after.sum.leftOut,
        )
          .map(
            (sentence) =>
              `<p data-numbers-left-out>${escapeHtml(sentence)}</p>`,
          )
          .join('')}`
      : '';
  const halted =
    done === 'changed'
      ? '<p role="alert" data-numbers-changed>The application was changed since you pressed, so nothing more was given. Read below what comes now, and press again if you want it.</p>'
      : done?.stopped
        ? '<p role="alert" data-numbers-stopped>It stopped there because of a fault. What was given stays; press again to go on.</p>'
        : '';
  if (!offer)
    return page(
      `${did}${halted}<p data-numbers-none>Every record has its number.</p>`,
    );
  const next = done && done !== 'changed' ? done.next : undefined;
  const goesOn = next !== undefined && !halted;
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;
  const form = (button: string, carried = '') =>
    `<form method="post"${goesOn ? ' data-numbers-go-on' : ''} action="${escapeHtml(giveNumbersHref(ask))}">${carried}${hidden('numbersKey', requestKey)}${hidden('numbersRelease', releaseId)}<button type="submit" class="primary-action">${button}</button></form>`;
  // The end is reached: what is left are records it had to leave out.
  if (after && !next && !halted)
    return page(
      `${did}<p data-numbers-still="${String(offer.count)}">${recordsWord(offer.count)} of “${escapeHtml(offer.typeLabel)}” still ${offer.count === 1 ? 'has' : 'have'} no number.</p>${form('Try these again')}`,
    );
  return page(
    `${did}${halted}<p data-numbers-offer="${String(offer.count)}">${recordsWord(offer.count)} of “${escapeHtml(offer.typeLabel)}” ${offer.count === 1 ? 'has' : 'have'} no number. ${escapeHtml(offerWords(offer))} Nothing else on them changes, and the history of each says who gave it.</p><p>${escapeHtml(AFTER_NEWER_WORDS)}</p>${
      goesOn
        ? '<p>The page goes on by itself. Leave it to stop; what was given stays.</p>'
        : offer.count > 100 || next
          ? '<p>This takes a while. After your press the page goes on by itself, a part at a time; leave it to stop.</p>'
          : ''
    }${form(
      after ? 'Go on' : offer.count === 1 ? 'Give the number' : 'Give numbers',
      after
        ? [
            ...sumFields(after.sum),
            ...(next
              ? [
                  ['numbersMade', next.made] as const,
                  ['numbersAfter', next.recordId] as const,
                ]
              : []),
          ]
            .map(([name, value]) => hidden(name, value))
            .join('')
        : '',
    )}`,
  );
}

/** SERVICE-DUE-1: from a type's list to what is due on it. */
function dueListLink(context: SurfaceComponentContext): string {
  const type = surfaceSourceEntityId(context.view, context.surface);
  if (
    !dueAgainOf(context.view.projections.surface.payload).rules.some(
      (rule) => rule.entityId === type,
    )
  )
    return '';
  const company =
    context.legalEntitySelection?.length === 1
      ? context.legalEntitySelection[0]!
      : null;
  return `<p><a data-due-list-link href="${escapeHtml(dueHref({ company, type }))}">What is due</a></p>`;
}

/** SERVICE-DUE-1: beside a booking: due before the booked unit is back. */
function renderDueBooked(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  return (data?.dueBooked ?? [])
    .map(({ until, unit, answer }) =>
      answer.kind !== 'due' || answer.rows.length === 0
        ? `<section class="panel" role="note" data-due-booked="${answer.kind === 'due' ? 'withheld' : answer.kind}"><h2>Due before this booking ends</h2>${answer.kind === 'due' ? dueMore(answer) : `<p>${dueNotShown(answer.kind)}</p>`}</section>`
        : `<section class="panel" role="note" data-due-booked><h2>Due before this booking ends</h2><p>${unit ? `${escapeHtml(unit)} is` : 'The booked record is'} booked until ${until}. The booking stands; plan this before, or choose another.</p>${dueTable(answer.rows, context, `Due by ${until}`)}${dueMore(answer)}</section>`,
    )
    .join('');
}

/** SERVICE-DUE-1: the body of the Due page. */
export function duePageBody(
  ask: DueAsk,
  answer: DueAnswer | null,
  companies: readonly { readonly recordId: string; readonly label: string }[],
  types: readonly { readonly entityId: string; readonly label: string }[],
  links: DueLinks,
): string {
  const known = companies.some((c) => c.recordId === ask.company);
  const form = `<form method="get" action="/" class="open-accounts-form"><input type="hidden" name="${DUE_PARAMETER}" value="">${
    companies.length
      ? `<label>Company <select name="company" required>${known ? '' : '<option value="">Choose a company</option>'}${companies.map((c) => `<option value="${escapeHtml(c.recordId)}"${c.recordId === ask.company ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}</select></label>`
      : `<input type="hidden" name="company" value="${escapeHtml(ask.company ?? '')}">`
  }${
    types.length > 1
      ? `<label>Record type <select name="type"><option value="">Every type</option>${types.map((t) => `<option value="${escapeHtml(t.entityId)}"${t.entityId === ask.type ? ' selected' : ''}>${escapeHtml(t.label)}</option>`).join('')}</select></label>`
      : ''
  }<label>Show <select name="show">${Object.entries(DUE_SHOWS)
    .map(
      ([value, { label }]) =>
        `<option value="${value}"${value === ask.show ? ' selected' : ''}>${escapeHtml(label)}</option>`,
    )
    .join('')}</select></label><button type="submit">Show</button></form>`;
  const body =
    answer === null
      ? '<p>Choose a company.</p>'
      : answer.kind !== 'due'
        ? `<p role="alert" data-due-refusal="${answer.kind}">${escapeHtml(DUE_REFUSALS[answer.kind])}</p>`
        : `<p data-due-counts>Overdue: ${String(answer.counts.overdue)} · Due soon: ${String(answer.counts.soon)} · Not known: ${String(answer.counts.unknown)} · Not due yet: ${String(answer.counts.later)}</p>${answer.rows.length ? dueTable(answer.rows, links, `Worked out for ${answer.today}`) : '<p>Nothing to show here.</p>'}${dueMore(answer)}`;
  return `<section class="panel open-accounts" data-due-page><header><h1>Due</h1></header>${form}${body}</section>`;
}

/** FIRST-PAGE-1: rows of what is late, or due today, or not known. */
function lateTable(
  rows: readonly LateRow[],
  links: DueLinks,
  caption: string,
  part: string,
): string {
  const columns = ['Record', 'Stage', 'Due', 'How long'];
  const cell = (column: string, html: string) =>
    `<td role="cell" data-column-label="${column}">${html}</td>`;
  return `<div class="data-table-wrap"><table class="review-pairs" role="table" data-late-part="${part}"><caption class="sr-only">${escapeHtml(caption)}</caption><thead role="rowgroup"><tr role="row">${columns.map((name) => `<th scope="col" role="columnheader">${name}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows
    .map((row) => {
      const page = recordPageOf(links as SurfaceComponentContext, row.entityId);
      const name = escapeHtml(row.title || 'Open');
      return `<tr role="row" data-late data-record-id="${escapeHtml(row.recordId)}"><th scope="row" role="rowheader">${
        page
          ? `<a href="${escapeHtml(surfaceHref(page, row.recordId, false, links as SurfaceComponentContext))}">${name}</a>`
          : name
      }<br>${escapeHtml(row.entityLabel)}</th>${cell('Stage', escapeHtml(row.stage) + (row.began ? `<br>since ${escapeHtml(row.began)}` : ''))}${cell('Due', escapeHtml(row.dueOn ?? 'Not known'))}${cell('How long', escapeHtml(lateWords(row)))}</tr>`;
    })
    .join('')}</tbody></table></div>`;
}

export function latePageBody(
  company: string | null,
  answer: LateAnswer | null,
  companies: readonly { readonly recordId: string; readonly label: string }[],
  links: DueLinks,
): string {
  const form =
    companies.length > 1
      ? `<form method="get" action="/" class="open-accounts-form"><input type="hidden" name="${LATE_PARAMETER}" value=""><label>Company <select name="company" required>${companies.some((c) => c.recordId === company) ? '' : '<option value="">Choose a company</option>'}${companies.map((c) => `<option value="${escapeHtml(c.recordId)}"${c.recordId === company ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}</select></label><button type="submit">Show</button></form>`
      : '';
  const part = (
    title: string,
    rows: readonly LateRow[],
    count: number,
    key: string,
    none: string,
  ) =>
    `<h2>${title}: ${String(count)}</h2>${rows.length ? lateTable(rows, links, title, key) : none && `<p>${none}</p>`}${count > rows.length ? `<p>${String(count - rows.length)} more are not on this page.</p>` : ''}`;
  const body =
    answer === null
      ? '<p>Choose a company.</p>'
      : answer.kind !== 'late'
        ? `<p role="alert" data-late-refusal="${answer.kind}">${escapeHtml(LATE_REFUSALS[answer.kind])}</p>`
        : `<p>Worked out for ${escapeHtml(answer.today)}. The oldest stands first.</p>${part('Late', answer.late, answer.counts.late, 'late', 'Nothing is late.')}${part('Due today', answer.dueToday, answer.counts.today, 'today', 'Nothing is due today.')}${answer.counts.unknown ? part('Not known', answer.unknown, answer.counts.unknown, 'unknown', '') : ''}${
            answer.withheld
              ? '<p data-late-withheld>Something else can be late too, but it is not shown: you may not see all it is worked out from.</p>'
              : ''
          }`;
  return `<section class="panel open-accounts" data-late-page><header><h1>Late</h1></header>${form}${body}</section>`;
}

/** FIRST-PAGE-1: a role's page; parts of one kind in a row stand together. */
export function firstPageBody(
  title: string,
  pages: readonly {
    readonly label: string;
    readonly href: string;
    readonly current: boolean;
  }[],
  parts: readonly FirstPageShown[],
  missing: { readonly failed: boolean; readonly noCompany: boolean },
  view: SurfaceComponentContext['view'],
): string {
  const tile = (
    key: string,
    label: string,
    href: string,
    value: string,
    more = '',
  ) =>
    `<li><a class="launcher-tile" href="${escapeHtml(href)}" data-first-page-part="${escapeHtml(key)}"><strong class="launcher-tile__label">${escapeHtml(label)}</strong><span class="launcher-tile__count">${escapeHtml(value)}</span>${more ? `<span class="launcher-tile__description">${escapeHtml(more)}</span>` : ''}</a></li>`;
  const one = (part: FirstPageShown): readonly [string, string] => {
    switch (part.kind) {
      case 'card':
        return [
          'tiles',
          tile(part.key, part.label, part.href, part.value ?? 'Unavailable'),
        ];
      case 'late': {
        const { answer } = part;
        return [
          'tiles',
          answer.kind === 'late'
            ? tile(
                part.key,
                'Late',
                part.href,
                String(answer.counts.late),
                `Due today: ${String(answer.counts.today)}${answer.counts.unknown ? ` · Not known: ${String(answer.counts.unknown)}` : ''}${answer.withheld ? ' · Not all is shown' : ''}`,
              )
            : tile(
                part.key,
                'Late',
                part.href,
                'Unavailable',
                answer.kind === 'narrow'
                  ? 'Too much to count at once'
                  : 'It could not be counted just now',
              ),
        ];
      }
      case 'list':
        return [
          'panel',
          `<div data-first-page-part="${escapeHtml(part.key)}">${renderQueuePreview(
            part.tile,
            (record, fieldId, value) =>
              displayFieldValue(view, record, fieldId, value),
            {
              table: 'review-pairs',
              open: 'Open the list',
              none: 'No records.',
              unavailable:
                'These records are unavailable. Open the list to try again.',
            },
          )}</div>`,
        ];
      case 'report':
        // SCREENS-UPGRADE-1: a report with a chart is drawn; one without is a link.
        if (part.chart?.parts.length)
          return [
            'charts',
            `<section class="panel first-page-chart" data-first-page-part="${escapeHtml(part.key)}"><h2><a href="${escapeHtml(part.href)}">${escapeHtml(part.label)}</a></h2>${reportFigures(part.chart, new Map())}</section>`,
          ];
      // falls through
      default:
        return [
          'links',
          `<a class="${part.kind === 'create' ? 'primary-action' : 'secondary-action'}" data-first-page-part="${escapeHtml(part.key)}" href="${escapeHtml(part.href)}">${escapeHtml(part.label)}</a>`,
        ];
    }
  };
  const groups: { group: string; html: string[] }[] = [];
  for (const part of parts) {
    const [group, html] = one(part);
    const last = groups.at(-1);
    if (last?.group === group && group !== 'panel') last.html.push(html);
    else groups.push({ group, html: [html] });
  }
  // No style of its own: the shared stylesheet, and with it every other page,
  // stays as it is. `launcher-tiles` is the part of the grid a whole row takes.
  const row = (html: string) => `<div class="launcher-tiles">${html}</div>`;
  const choice =
    pages.length > 1
      ? row(
          `<nav class="surface-heading__actions" data-first-page-choice aria-label="Your first pages">${pages.map((page) => `<a class="list-view" href="${escapeHtml(page.href)}"${page.current ? ' aria-current="page"' : ''}>${escapeHtml(page.label)}</a>`).join('')}</nav>`,
        )
      : '';
  return `<section class="surface-grid" data-first-page>${row(`<h1>${escapeHtml(title)}</h1>`)}${choice}${groups
    .map(({ group, html }) =>
      group === 'charts'
        ? `<div class="first-page-charts">${html.join('')}</div>`
        : row(
            group === 'tiles'
              ? `<ul>${html.join('')}</ul>`
              : group === 'links'
                ? `<div class="surface-heading__actions">${html.join('')}</div>`
                : html.join(''),
          ),
    )
    .join('')}${
    missing.noCompany
      ? row(
          '<p role="status" data-first-page-no-company>No company is open to you, so what belongs to a company is not shown here.</p>',
        )
      : ''
  }${
    missing.failed
      ? row(
          '<p role="status" data-first-page-failed>A part of this page could not be read just now. Try again.</p>',
        )
      : ''
  }</section>`;
}

/* SALES-TAX-T2: the Sales tax page. Its words are in `tax-settings.ts`. */
type TaxMain = Extract<TaxPage, { kind: 'main' }>;
type TaxFormPage = Extract<TaxPage, { kind: 'form' }>;

const taxTable = (
  columns: readonly string[],
  rows: readonly (readonly string[])[],
  mark = '',
) =>
  `<div class="data-table-wrap"><table class="review-pairs" role="table"${mark}><thead role="rowgroup"><tr role="row">${columns.map((name) => `<th scope="col" role="columnheader">${escapeHtml(name)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows
    .map(
      ([head, ...cells]) =>
        `<tr role="row"><th scope="row" role="rowheader">${head!}</th>${cells.map((cell, at) => `<td role="cell" data-column-label="${escapeHtml(columns[at + 1]!)}">${cell}</td>`).join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`;
const taxLink = (
  page: TaxMain,
  form: TaxForm,
  label: string,
  ask: Readonly<Record<string, string>> = {},
  about = '',
) =>
  `<a class="secondary-action" href="${escapeHtml(taxHref({ company: page.company.recordId, form, ...ask }))}"${about ? ` aria-label="${escapeHtml(`${label}: ${about}`)}"` : ''}>${escapeHtml(label)}</a>`;

function taxRates(page: TaxMain): string {
  const { settings } = page;
  const codes = settings.codes
    .map((code) => {
      const versions = code.versions.map((version) => [
        escapeHtml(version.effectiveFrom),
        escapeHtml(versionWords(settings, version)),
        escapeHtml(
          !version.counts
            ? '—'
            : version.until === null
              ? 'until newer rates'
              : daysWords(version.effectiveFrom, version.until)
                  .split('up to and including ')
                  .at(-1)!,
        ),
        version.counts ? 'Yes' : 'No: newer rates took its place',
        escapeHtml(
          `${whoWords(version.enteredBy, page.principalId)}, ${whenWords(version.enteredAt, page.zone)}`,
        ),
      ]);
      return `<section data-tax-code="${escapeHtml(code.code)}"><h3>${escapeHtml(code.code)} · ${escapeHtml(code.label)}${code.active ? '' : ' · not in use'}</h3>${taxTable(['From', 'Rates', 'Last day', 'Counts', 'Entered by'], versions)}<p>${taxLink(page, 'code', 'Enter the rates again', { code: code.code }, code.code)} ${taxLink(page, 'codeName', 'Name, and in use or not', { code: code.code }, code.code)}</p></section>`;
    })
    .join('');
  const named = (
    items: readonly { id: string; label: string; shown: string }[],
    form: 'place' | 'taxName',
    key: 'place' | 'tax',
    none: string,
  ) =>
    items.length
      ? `<ul>${items.map((one) => `<li>${escapeHtml(one.shown)} ${taxLink(page, form, 'Correct the name', { [key]: one.id }, one.shown)}</li>`).join('')}</ul>`
      : `<p>${none}</p>`;
  return `<section class="panel" data-tax-places><h2>Places</h2><p>A place is where a tax is charged and where a company has a tax number.</p>${named(
    settings.places.map((one) => ({
      id: one.placeId,
      label: one.label,
      shown: one.label,
    })),
    'place',
    'place',
    'No place yet.',
  )}<p>${taxLink(page, 'place', 'Add a place')}</p></section><section class="panel" data-tax-rates><h2>Tax codes and rates</h2><p>A tax code holds one or more taxes with their rates from a day. A bill line names a code. Rates typed wrong are entered again: the rates entered last count.</p>${codes || '<p>No tax code yet.</p>'}<p>${
    settings.places.length
      ? taxLink(page, 'code', 'Add a tax code')
      : 'Add a place first. Then you can add a tax code.'
  }</p>${
    settings.taxes.length
      ? `<h3>Names of the taxes</h3>${named(
          settings.taxes.map((one) => ({
            id: one.componentId,
            label: one.label,
            shown: taxName(settings, one.componentId),
          })),
          'taxName',
          'tax',
          '',
        )}`
      : ''
  }</section>`;
}

function taxNumbers(page: TaxMain): string {
  const { settings } = page;
  const rows = settings.numbers.map((one) => [
    escapeHtml(one.registrationNumber),
    escapeHtml(placeName(settings, one.placeId)),
    escapeHtml(daysWords(one.effectiveFrom, one.effectiveTo)),
    `${taxLink(page, 'numberFix', 'Correct the number', { number: one.registrationId }, one.registrationNumber)}${one.effectiveTo === null ? ` ${taxLink(page, 'numberEnd', 'Enter its last day', { number: one.registrationId }, one.registrationNumber)}` : ''}`,
  ]);
  return `<section class="panel" data-tax-numbers><h2>Tax numbers of ${escapeHtml(page.company.label)}</h2>${rows.length ? taxTable(['Number', 'Place', 'Counts', 'Change'], rows) : '<p>No tax number yet.</p>'}<p>${
    settings.places.length
      ? taxLink(page, 'number', 'Add a tax number')
      : page.allCompanies
        ? 'Add a place first. Then you can add a tax number.'
        : 'There is no place yet. A person who may set up the accounts of all companies adds it first.'
  }</p></section>`;
}

function taxAccounts(page: TaxMain): string {
  const { settings } = page;
  const { accounts } = settings;
  if (!accounts)
    return '<section class="panel" data-tax-accounts><h2>Accounts</h2><p>You may not see the accounts of this company, so “Still missing” says nothing about them.</p></section>';
  const rows = settings.taxes.flatMap((tax) =>
    (['collected', 'paid'] as const).map((use: TaxUse) => {
      const now = accountOf(settings, tax.componentId, use);
      const own = accounts.filter(
        (one) =>
          one.taxId === tax.componentId &&
          one.taxUse === use &&
          one.currency !== null,
      );
      const name = `${taxName(settings, tax.componentId)}, ${USE_WORDS[use]}`;
      return [
        escapeHtml(name),
        [
          now
            ? `${now.code} ${now.label}${now.active ? '' : ' (switched off)'}`
            : use === 'paid' && !claimsBack(settings, tax.componentId)
              ? 'Not needed: nothing of this tax is claimed back'
              : 'No account yet',
          ...own.map(
            (one) =>
              `For bills in ${one.currency!} this one counts instead: ${one.code} ${one.label}${one.active ? '' : ' (switched off)'}`,
          ),
        ]
          .map(escapeHtml)
          .join('<br>'),
        taxLink(
          page,
          'account',
          now ? 'Choose another account' : 'Choose the account',
          { tax: tax.componentId, use },
          name,
        ),
      ];
    }),
  );
  return `<section class="panel" data-tax-accounts><h2>Accounts of ${escapeHtml(page.company.label)}</h2><p>Each tax has an account for what you collect, and one for what you claim back if you claim any. Choosing one is the same as “Put account”, with the same right.</p>${rows.length ? taxTable(['Tax', 'Account', 'Change'], rows) : '<p>No tax yet. A tax appears here once it is in a tax code.</p>'}</section>`;
}

/** SALES-TAX-T4A: which code a line gets, by its kind and its place. */
function taxRules(page: TaxMain): string {
  const { settings } = page;
  const rows = settings.rules.map((one) => [
    escapeHtml(one.kind),
    escapeHtml(placeName(settings, one.placeId)),
    escapeHtml(answerWords(one.code)),
    escapeHtml(
      one.counts
        ? daysWords(one.effectiveFrom, one.until)
        : `from ${one.effectiveFrom}, but a newer rule took its place`,
    ),
    escapeHtml(
      `${whoWords(one.enteredBy, page.principalId)}, ${whenWords(one.enteredAt, page.zone)}`,
    ),
    one.counts && one.until === null
      ? taxLink(
          page,
          'rule',
          'Enter it again',
          { rule: one.ruleId },
          `${one.kind}, ${placeName(settings, one.placeId)}`,
        )
      : '',
  ]);
  return `<section class="panel" data-tax-rules><h2>Tax rules of ${escapeHtml(page.company.label)}</h2><p>A rule says which tax code one kind of line gets in one place, from a day. It counts for invoices that work with tax rules; you turn that on in Customize. A line without a rule is never guessed: its invoice waits.</p>${
    rows.length
      ? taxTable(
          [
            'Kind of line',
            'Place',
            'Tax code',
            'Counts',
            'Entered by',
            'Change',
          ],
          rows,
        )
      : '<p>No tax rule yet.</p>'
  }<p>${
    settings.places.length && settings.codes.some((one) => one.active)
      ? taxLink(page, 'rule', 'Add a tax rule')
      : 'A rule needs a place and a tax code. Add those first.'
  }</p></section>`;
}

/** SALES-TAX-T5: which customers are not charged a tax, and why. */
function taxProofs(page: TaxMain): string {
  const { settings, proofs } = page;
  const rows = proofs.proofs.map((one) => [
    escapeHtml(customerName(proofs, one.customerId)),
    escapeHtml(taxName(settings, one.componentId)),
    escapeHtml(one.proof),
    escapeHtml(proofDays(one.effectiveFrom, one.effectiveTo)),
    one.effectiveTo === one.effectiveFrom
      ? ''
      : taxLink(
          page,
          'proofEnd',
          one.effectiveTo === null ? 'Enter its last day' : 'End it earlier',
          { held: one.proofId, customer: one.customerId },
          one.proof,
        ),
  ]);
  const search =
    proofs.count > 0 || proofs.search
      ? `<form method="get" action="/" class="open-accounts-form"><input type="hidden" name="${TAX_PARAMETER}" value=""><input type="hidden" name="company" value="${escapeHtml(page.company.recordId)}"><label>Proofs of customer<input name="proofsOf" maxlength="64" autocomplete="off" value="${escapeHtml(proofs.search)}"></label><button type="submit">Find</button></form>`
      : '';
  const none = proofs.search
    ? proofs.more
      ? 'No proof of the first customers with this name.'
      : 'No proof of a customer with this name.'
    : 'No proof yet: every customer is charged every tax.';
  return `<section class="panel" data-tax-proofs><h2>Customers without a tax, for ${escapeHtml(page.company.label)}</h2><p>While a proof counts, a bill of this company to that customer is issued without that tax and prints the number or paper as the reason. Another company needs its own proof.</p>${search}${rows.length ? taxTable(['Customer', 'Not charged', 'Number or paper', 'Counts', 'Change'], rows) : `<p>${none}</p>`}${proofs.more ? '<p>There are more customers with this in their name than were looked at. Type more of the name.</p>' : ''}${proofs.count > rows.length ? `<p>${String(rows.length)} of ${String(proofs.count)} are shown. Find a customer by name to see the others.</p>` : ''}<p>${
    settings.taxes.length
      ? taxLink(page, 'proof', 'Add a proof')
      : 'There is no tax yet. Once a tax is in a tax code, you can add a proof.'
  }</p></section>`;
}

const TAX_CHANGES: Readonly<Record<string, string>> = {
  putCode: 'Tax code',
  putPlace: 'Place',
  nameTax: 'Name of a tax',
  putRegistration: 'Tax number',
  correctNumber: 'Tax number corrected',
  putRule: 'Tax rule',
  putProof: 'Customer without a tax',
  endProof: 'Proof ended',
  starter: 'Starter',
};
function taxHistory(page: TaxMain): string {
  // A person who keeps one company's numbers reads those changes only.
  const rows = page.settings.history
    .filter(
      (one) =>
        page.allCompanies ||
        one.action === 'putRegistration' ||
        one.action === 'correctNumber' ||
        one.action === 'putRule' ||
        one.action === 'putProof' ||
        one.action === 'endProof',
    )
    .map((one) => {
      const details = one.details as {
        readonly code?: string | null;
        readonly kind?: string;
        readonly placeId?: string;
        readonly effectiveFrom?: string;
        readonly label?: string;
        readonly registrationId?: string;
        readonly registrationNumber?: string;
        readonly effectiveTo?: string;
        readonly customerId?: string;
        readonly proof?: string;
        readonly version?: { readonly effectiveFrom?: string };
        readonly prior?: {
          readonly label?: string;
          readonly registrationNumber?: string;
          readonly proof?: string;
          readonly effectiveFrom?: string;
        };
      };
      const number = page.settings.numbers.find(
        (held) => held.registrationId === details.registrationId,
      )?.registrationNumber;
      const before = details.prior?.label ?? details.prior?.registrationNumber;
      const what = [
        ...(one.action === 'putRule'
          ? [
              `“${details.kind ?? ''}” in ${placeName(page.settings, details.placeId ?? '')} from ${details.effectiveFrom ?? ''}: ${answerWords(details.code ?? null)}`,
            ]
          : [details.code]),
        details.label,
        details.registrationNumber ?? number,
        details.version?.effectiveFrom &&
          `rates from ${details.version.effectiveFrom}`,
        details.customerId && page.proofs.names.get(details.customerId),
        details.proof ?? details.prior?.proof,
        details.effectiveTo &&
          (one.action === 'endProof' &&
          details.effectiveTo === details.prior?.effectiveFrom
            ? 'taken back from its first day'
            : 'last day entered'),
        before && `before: ${before}`,
      ]
        .filter(Boolean)
        .join(', ');
      return [
        escapeHtml(TAX_CHANGES[one.action] ?? 'Change'),
        escapeHtml(what),
        escapeHtml(whoWords(one.by, page.principalId)),
        escapeHtml(whenWords(one.at, page.zone)),
      ];
    });
  return rows.length
    ? `<section class="panel" data-tax-history><details><summary>Changes, the newest first</summary>${taxTable(['Change', 'What', 'Who', 'When'], rows)}</details></section>`
    : '';
}

function taxMissing(page: TaxMain): string {
  const missing = stillMissing(page.settings, page.today);
  const day = page.ownDay
    ? ''
    : `<p>The company’s own day could not be read, so this is worked out for ${escapeHtml(page.today)}, the day in UTC.</p>`;
  return missing.length
    ? `<section class="panel" data-tax-missing><h2>Still missing:</h2><p>Until this is entered, ${escapeHtml(page.company.label)} cannot use these codes on every bill.</p>${day}<ul>${missing.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul></section>`
    : day && `<section class="panel">${day}</section>`;
}

const taxOptions = (
  items: readonly { readonly id: string; readonly label: string }[],
  chosen: string,
  first: string,
) =>
  `<option value="">${escapeHtml(first)}</option>${items.map((one) => `<option value="${escapeHtml(one.id)}"${one.id === chosen ? ' selected' : ''}>${escapeHtml(one.label)}</option>`).join('')}`;

function taxFormBody(page: TaxFormPage): string {
  const { form, settings, values } = page;
  const value = (name: string) => escapeHtml(values[name] ?? '');
  const places = settings.places.map((one) => ({
    id: one.placeId,
    label: one.label,
  }));
  const input = (name: string, label: string, most: number, rest = '') =>
    `<label class="tax-field">${escapeHtml(label)}<input name="${name}" maxlength="${String(most)}" value="${value(name)}" autocomplete="off"${rest}></label>`;
  const date = (name: string, label: string) =>
    `<label class="tax-field">${escapeHtml(label)}<input type="date" name="${name}" value="${value(name)}"></label>`;
  const keep = (...names: string[]) =>
    names
      .filter((name) => values[name] !== undefined)
      .map(
        (name) => `<input type="hidden" name="${name}" value="${value(name)}">`,
      )
      .join('');
  const radio = (
    name: string,
    options: readonly (readonly [string, string])[],
  ) =>
    options
      .map(
        ([id, label]) =>
          `<label class="tax-tick"><input type="radio" name="${name}" value="${id}"${values[name] === id ? ' checked' : ''}> ${escapeHtml(label)}</label>`,
      )
      .join('');
  const fields = (): { title: string; html: string } => {
    switch (form) {
      case 'code': {
        const again = values.again === 'yes';
        const rows = page.rows
          .map((row, at) => {
            const n = String(at);
            const own = (name: string) => `${name}${n}`;
            return `<fieldset class="open-accounts-form" data-tax-row="${n}"><legend>Tax ${String(at + 1)}</legend>${
              settings.taxes.length
                ? `<label>Tax<select name="${own('tax')}">${taxOptions(
                    settings.taxes.map((one) => ({
                      id: one.componentId,
                      label: taxName(settings, one.componentId),
                    })),
                    row.tax,
                    'A new tax, named here',
                  )}</select></label>`
                : `<input type="hidden" name="${own('tax')}" value="">`
            }<label>Name of a new tax<input name="${own('name')}" maxlength="120" autocomplete="off" value="${escapeHtml(row.name)}"></label><label>Place of a new tax<select name="${own('place')}">${taxOptions(places, row.place, 'Choose a place')}</select></label><label>Rate in percent<input name="${own('rate')}" inputmode="decimal" maxlength="10" autocomplete="off" value="${escapeHtml(row.rate)}"></label><label>Claimed back on your bills, in percent<input name="${own('back')}" inputmode="decimal" maxlength="10" autocomplete="off" value="${escapeHtml(row.back)}"></label></fieldset>`;
          })
          .join('');
        return {
          title: again
            ? `Enter the rates of ${values.code ?? ''} again`
            : 'Add a tax code',
          html: `${again ? `<p>All taxes of the code are entered together. The new rates count from the day you enter.</p>${keep('code', 'again', 'seenVersion')}` : `${input('code', 'Tax code, for example X1', 32)}${input('label', 'Name', 120)}`}${date('from', 'First day these rates count')}${rows}<label class="tax-tick"><input type="checkbox" name="untaxed" value="yes"${values.untaxed === 'yes' ? ' checked' : ''}> No tax: this code is for what is not taxed</label>${page.rows.length < 8 ? '<p><button class="secondary-action" type="submit" name="taxStep" value="more">Room for another tax</button></p>' : ''}`,
        };
      }
      case 'codeName':
        return {
          title: `Tax code ${values.code ?? ''}`,
          html: `${keep('code')}${input('label', 'Name', 120)}<fieldset><legend>In use</legend>${radio(
            'active',
            [
              ['yes', 'Yes'],
              ['no', 'No, a new bill with this code is refused'],
            ],
          )}</fieldset>`,
        };
      case 'place':
        return {
          title: values.place ? 'Correct the name of a place' : 'Add a place',
          html: `${keep('place')}${input('label', 'Name of the place', 120)}`,
        };
      case 'taxName':
        return {
          title: 'Correct the name of a tax',
          html: `<p>This name is printed on bills. Once a bill carries it, it stays.</p>${keep('tax')}${input('label', 'Name of the tax', 120)}`,
        };
      case 'number':
        return {
          title: 'Add a tax number',
          html: `<label class="tax-field">Place<select name="place">${taxOptions(places, values.place ?? '', 'Choose a place')}</select></label>${input('value', 'Tax number', 64)}${date('from', 'First day it counts')}`,
        };
      case 'numberFix':
        return {
          title: 'Correct a tax number',
          html: `${keep('number')}${input('value', 'Tax number', 64)}`,
        };
      case 'numberEnd':
        return {
          title: 'Enter the last day of a tax number',
          html: `${keep('number')}<p>${escapeHtml(settings.numbers.find((one) => one.registrationId === values.number)?.registrationNumber ?? '')}</p>${date('last', 'Last day it counts')}`,
        };
      case 'rule':
        return {
          title: 'Enter a tax rule',
          html: `${input('kind', 'Kind of line, in the words your charges and invoices use', 120)}<label class="tax-field">Place<select name="place">${taxOptions(places, values.place ?? '', 'Choose a place')}</select></label><label class="tax-field">Tax code<select name="answer">${taxOptions(
            [
              ...settings.codes
                .filter((one) => one.active)
                .map((one) => ({
                  id: one.code,
                  label: `${one.code} · ${one.label}`,
                })),
              // A code is written in capitals, so this is never one.
              { id: 'none', label: 'No answer: the invoice waits' },
            ],
            values.answer ?? '',
            'Choose a tax code',
          )}</select></label>${date('from', 'First day this rule counts')}`,
        };
      case 'proof': {
        const { search = '', found = [], more = false } = page.customers ?? {};
        return {
          title: 'Add a proof that a customer is not charged a tax',
          html: `<label class="tax-field">Part of the customer’s name<input name="find" maxlength="64" value="${escapeHtml(search)}" autocomplete="off"></label><p><button class="secondary-action" type="submit" name="taxStep" value="find">Find</button></p><label class="tax-field">Customer<select name="customer">${taxOptions(
            found.map((one) => ({
              id: `${one.entityId}|${one.recordId}`,
              label: one.detail ? `${one.name} · ${one.detail}` : one.name,
            })),
            values.customer ?? '',
            found.length ? 'Choose a customer' : 'No customer found',
          )}</select></label>${more ? '<p>There are more customers. Type part of the name and press Find.</p>' : ''}<label class="tax-field">Tax that is not charged<select name="tax">${taxOptions(
            settings.taxes.map((one) => ({
              id: one.componentId,
              label: taxName(settings, one.componentId),
            })),
            values.tax ?? '',
            'Choose a tax',
          )}</select></label>${input('proof', 'Number or paper', 200)}<p>${escapeHtml(PROOF_WORDS.printed)} ${escapeHtml(PROOF_WORDS.everything)}</p>${date('from', 'First day it counts')}${date('last', 'Last day it counts, empty if there is none')}`,
        };
      }
      case 'proofEnd': {
        const { ending } = page;
        return {
          title: 'End a proof',
          html: ending
            ? `<input type="hidden" name="held" value="${escapeHtml(ending.proof.proofId)}"><input type="hidden" name="customer" value="${escapeHtml(ending.proof.customerId)}"><p>${escapeHtml(`“${ending.proof.proof}”, ${ending.name}, ${taxName(settings, ending.proof.componentId)}, ${proofDays(ending.proof.effectiveFrom, ending.proof.effectiveTo)}`)}</p><fieldset><legend>This proof</legend>${radio(
                'how',
                [
                  ['last', 'has a last day'],
                  ['never', 'never counted: take it back from its first day'],
                ],
              )}</fieldset>${date('last', 'Last day it counts')}`
            : '',
        };
      }
      case 'account': {
        const tax = values.tax ?? '';
        const use = values.use === 'paid' ? 'paid' : 'collected';
        return {
          title: `Account for ${taxName(settings, tax)}, ${USE_WORDS[use]}`,
          html: `${keep('tax', 'use', 'seenAccount')}<p>Accounts can be entered once the books of the company have started.</p>${input('account', 'Account code', 32)}${input('label', 'Account name', 200)}<fieldset><legend>This account</legend>${radio(
            'there',
            [
              ['no', 'is new: add it to the books'],
              [
                'yes',
                'is already in the books: I typed its name as it stands there',
              ],
            ],
          )}</fieldset>`,
        };
      }
    }
  };
  const { title, html } = fields();
  return `<form method="post" action="${escapeHtml(taxHref())}" class="panel open-accounts" data-tax-form="${form}"><h2>${escapeHtml(title)}</h2><input type="hidden" name="taxForm" value="${form}"><input type="hidden" name="company" value="${escapeHtml(page.company.recordId)}"><div class="open-accounts">${html}</div><p>Nothing is entered yet: the next page shows every figure and asks you.</p><p><button class="primary-action" type="submit" name="taxStep" value="review">Look at it</button> <a class="secondary-action" href="${escapeHtml(taxHref({ company: page.company.recordId }))}">Back without a change</a></p></form>`;
}

export function taxSettingsBody(
  page: Exclude<TaxPage, { kind: 'denied' | 'go' }>,
): string {
  const heading = `<header class="surface-heading"><h1>${TAX_TITLE}</h1></header>`;
  const picker = (
    companies: readonly { readonly recordId: string; readonly label: string }[],
    chosen: string,
  ) =>
    companies.length > 1
      ? `<form method="get" action="/" class="open-accounts-form"><input type="hidden" name="${TAX_PARAMETER}" value=""><label>Company<select name="company" required>${taxOptions(
          companies.map((one) => ({ id: one.recordId, label: one.label })),
          chosen,
          'Choose a company',
        )}</select></label><button type="submit">Show</button></form>`
      : '';
  if (page.kind === 'waiting')
    return `${heading}<section class="panel" data-tax-waiting><p>${escapeHtml(TAX_WORDS.waiting)}</p><p><a class="secondary-action" href="/?customize">Open Customize</a></p></section>`;
  if (page.kind === 'choose')
    return `${heading}<section class="panel" data-tax-page>${picker(page.companies, '')}</section>`;
  const alert = page.alert
    ? `<p class="panel" role="alert">${escapeHtml(page.alert)}</p>`
    : '';
  if (page.kind === 'form') return `${heading}${alert}${taxFormBody(page)}`;
  if (page.kind === 'review') {
    const { shown } = page;
    return `${heading}<section class="panel" data-confirmation-step data-tax-review><h2>${escapeHtml(shown.heading)}</h2><p>${escapeHtml(shown.counts)}</p>${taxTable(
      ['What', 'Now', 'After your yes'],
      shown.rows.map((row) => row.map(escapeHtml)),
    )}${shown.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}${shown.outOfUse.length ? `<div role="note" data-tax-out-of-use><p><strong>These rates go out of use and count on no day any more:</strong></p><ul>${shown.outOfUse.map((one) => `<li>${escapeHtml(one)}</li>`).join('')}</ul></div>` : ''}<form method="post" action="${escapeHtml(taxHref())}"><input type="hidden" name="company" value="${escapeHtml(page.company.recordId)}">${Object.entries(
      shown.hidden,
    )
      .map(
        ([name, value]) =>
          `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
      )
      .join(
        '',
      )}<p><button class="primary-action" type="submit" name="taxStep" value="confirm">${escapeHtml(shown.yes)}</button> <a class="secondary-action" href="${escapeHtml(taxHref({ company: page.company.recordId }))}">No, go back</a></p></form></section>`;
  }
  return `${heading}${alert}${page.saved ? '<p class="panel" role="status">Entered. It is shown below.</p>' : ''}<section class="panel" data-tax-page><h2>${escapeHtml(page.company.label)}</h2>${picker(page.companies, page.company.recordId)}<p>${escapeHtml(page.allCompanies ? TAX_WORDS.shared : TAX_WORDS.own)}</p></section>${taxMissing(page)}${page.allCompanies ? taxRates(page) : ''}${taxNumbers(page)}${taxAccounts(page)}${taxRules(page)}${taxProofs(page)}${taxHistory(page)}`;
}

/** REPAIR-EDGES-1: the records this bill or invoice was raised from. */
export function renderRaisedFrom(context: SurfaceComponentContext): string {
  const raised =
    context.data?.status === 'READY' ? context.data.raisedFrom : undefined;
  if (!raised?.records.length) return '';
  const items = raised.records.map(({ entityId, record }) => {
    const page = record ? recordPageOf(context, entityId) : undefined;
    return record && page
      ? `<li>${escapeHtml(entityLabel(page))}: <a href="${escapeHtml(surfaceHref(page, record.recordId, record.archived, context))}">${escapeHtml(listRecordTitle(page, record, context))}</a></li>`
      : '<li>A record you cannot open</li>';
  });
  return `<section class="panel" data-raised-from><h2>Raised from</h2><ul>${items.join('')}</ul>${raised.more ? `<p>And ${String(raised.more)} more.</p>` : ''}</section>`;
}

/** PART-FOR-JOB-1: what was ordered for this record's lines, what is here for
 * them, and the way to order the rest. */
export function renderSupply(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  const supply = data?.supply;
  const record = data?.composition?.record ?? data?.records[0];
  const words = supply && supplyWords(supply);
  if (!supply || !words || !record) return '';
  const page = recordPageOf(context, supply.orderEntityId);
  const rows = words.rows.map(
    ({ line, order, cells }) =>
      `<tr role="row"><th scope="row" role="rowheader">${escapeHtml(line)}</th><td role="cell" data-column-label="Order">${order && page ? `<a href="${escapeHtml(surfaceHref(page, order.recordId, false, context))}">${escapeHtml(order.name)}</a>` : escapeHtml(order?.name ?? '')}</td>${cells.map((cell, k) => `<td role="cell" data-column-label="${SUPPLY_COLUMNS[k + 2]!}">${escapeHtml(cell)}</td>`).join('')}</tr>`,
  );
  const delivers = supply.status === 'ready' && supply.deliverable === true;
  const form =
    supply.offered || delivers
      ? context.surfaces?.find(
          (surface) =>
            surface.lifecycle === 'active' &&
            surface.surfaceRole === 'form' &&
            surface.documentEditor &&
            surfaceSourceEntityId(context.view, surface) ===
              supply.orderEntityId,
        )
      : undefined;
  const link = (recordId: string | undefined, label: string, deliver = false) =>
    `<a class="secondary-action" href="${escapeHtml(`${surfaceHref(form!, recordId, false, context)}&${ORDER_FOR}=${encodeURIComponent(orderForValue(record, deliver))}`)}">${escapeHtml(label)}</a>`;
  const drafts = supply.status === 'ready' ? supply.drafts : [];
  // A hold is let go on its own page, by the Release that is there already.
  const holdPage = recordPageOf(
    context,
    `${supply.orderEntityId.split(':')[0]!}:entity.reservation`,
  );
  const letGo =
    holdPage && supply.status !== 'withheld'
      ? supply.lines
          .flatMap((line) =>
            line.letGo.map(
              (hold) =>
                `<a class="secondary-action" data-let-go href="${escapeHtml(surfaceHref(holdPage, hold.recordId, false, context))}">${escapeHtml(`Let go: line ${String(line.lineNumber)}, ${count(line, hold.quantity)}`)}</a>`,
            ),
          )
          .join(' ')
      : '';
  return `<section class="panel" data-ordered-for="${supply.status}"><h2>Ordered for this record</h2>${
    rows.length
      ? `<div class="data-table-wrap"><table class="review-pairs" role="table"><thead role="rowgroup"><tr role="row">${SUPPLY_COLUMNS.slice(
          0,
          words.amounts ? undefined : -1,
        )
          .map((column) => `<th scope="col" role="columnheader">${column}</th>`)
          .join(
            '',
          )}</tr></thead><tbody role="rowgroup">${rows.join('')}</tbody></table></div>`
      : ''
  }${words.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}${letGo ? `<p>${letGo}</p>` : ''}${
    form && delivers
      ? `<p>${link(undefined, 'Order for delivery to the customer', true)}</p>`
      : ''
  }${
    form && supply.offered
      ? `<p>${link(undefined, 'Order for this')}</p>${drafts.length ? `<p>Or add it to an order that is still a draft: ${drafts.map((draft) => link(draft.recordId, draft.name)).join(' ')}</p>` : ''}`
      : ''
  }</section>`;
}

/** TAKEN-LINE-1: what a line still needs and nobody holds for it. */
export const renderHeldInPart = (
  lines: readonly HeldInPart[] | undefined,
): string =>
  lines?.length
    ? `<section class="panel" data-held-in-part><h2>Held for this record</h2>${lines
        .map((line) => `<p>${escapeHtml(heldInPartSentence(line))}</p>`)
        .join('')}</section>`
    : '';

/** SIGNIN-CARE-1: the reversal this journal named, still to be posted, and
 * from its day the press that reviews it. */
function renderJournalReversal(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  const reversal = data?.journalReversal;
  const record = data?.records[0];
  if (!reversal || !record) return '';
  const { state, sentences, press } = journalReversalWords(reversal);
  return `<section class="panel" data-journal-reversal="${state}"><h2>Reversal of this journal</h2>${sentences.map((sentence) => `<p>${escapeHtml(sentence)}</p>`).join('')}${
    press && reversal.state === 'open'
      ? `<form method="post" action="${escapeHtml(surfaceHref(context.surface, record.recordId, false, context))}"><input type="hidden" name="operationId" value="${escapeHtml(reversal.operationId)}"><input type="hidden" name="idempotencyKey" value="${randomUUID()}"><input type="hidden" name="recordId" value="${escapeHtml(record.recordId)}"><button class="secondary-action" type="submit">${escapeHtml(press)}</button></form>`
      : ''
  }</section>`;
}

/** SIGNIN-CARE-1: the reversals that wait for a person, on Today and on the
 * company's page, until each is in the books. */
function renderReversalsWaiting(
  context: SurfaceComponentContext,
  waiting: ReversalsWaiting | undefined,
): string {
  const words = waiting && reversalsWaitingWords(waiting);
  if (!words) return '';
  const items = words.journals.map((journal) => {
    const page = recordPageOf(context, journal.entityId);
    const name = escapeHtml(journal.name);
    return `<li>${page ? `<a href="${escapeHtml(surfaceHref(page, journal.recordId, false, { view: context.view, legalEntitySelection: [journal.companyId] }))}">${name}</a>` : name}${escapeHtml(journal.when)}</li>`;
  });
  return `<section class="panel" role="status" data-reversals-waiting="${String(waiting.total)}"><h2>${escapeHtml(words.title)}</h2><p>${escapeHtml(words.total)}</p><ul>${items.join('')}</ul>${words.more ? `<p>${escapeHtml(words.more)}</p>` : ''}<p>${escapeHtml(words.wayOut)}</p></section>`;
}

/** HAS-NOW-1: who has this record now, and what this record still has. */
export function renderHasNow(context: SurfaceComponentContext): string {
  const now =
    context.data?.status === 'READY' ? context.data.hasNow : undefined;
  if (!now) return '';
  const said = (line: HasNowLine, words: { name: string; rest: string }) => {
    const page = line.other && recordPageOf(context, line.other.entityId);
    return `<p>${
      page
        ? `<a href="${escapeHtml(surfaceHref(page, line.other!.recordId, false, context))}">${escapeHtml(words.name)}</a>`
        : escapeHtml(words.name)
    }${escapeHtml(words.rest)}</p>`;
  };
  const waiting = waitingWords(now.waiting);
  const who = now.who.length
    ? `<section class="panel" data-who-has><h2>Who has it now</h2>${now.who.map((line) => said(line, whoHasWords(line))).join('')}${waiting ? `<p>${escapeHtml(waiting)}</p>` : ''}</section>`
    : '';
  const has = now.has.length
    ? `<section class="panel" data-still-has><h2>What this record has now</h2>${now.has.map((line) => said(line, hasWords(line))).join('')}</section>`
    : '';
  return who + has;
}

/** KIND-COUNT-1: the bookings that are short, each by its name. */
export function renderKindShort(
  context: Pick<
    SurfaceComponentContext,
    'data' | 'legalEntitySelection' | 'surfaces' | 'view'
  >,
): string {
  const short =
    context.data?.status === 'READY' ? context.data.kindShort : undefined;
  if (!short) return '';
  const lines = short.lines.map((line) => {
    const page = recordPageOf(context, line.by.entityId);
    const name = escapeHtml(line.by.name);
    return `<li>${page ? `<a href="${escapeHtml(surfaceHref(page, line.by.recordId, false, context))}">${name}</a>` : name}${escapeHtml(kindShortWords(line))}</li>`;
  });
  return `<section class="panel" role="status" data-kind-short="${String(short.lines.length)}"><h2>${escapeHtml(kindShortTitle(short))}</h2>${lines.length ? `<ul>${lines.join('')}</ul>` : ''}${kindShortRest(
    short,
    (entityId) => {
      const page = recordPageOf(context, entityId);
      return page
        ? page.label.replace(/\s+(?:detail|form|list)$/iu, '')
        : 'Records';
    },
  )
    .map((said) => `<p>${escapeHtml(said)}</p>`)
    .join('')}</section>`;
}

/** SALES-TAX-T4A: the tax code of each line of this bill, and why. */
export function renderTaxReasons(context: SurfaceComponentContext): string {
  const reasons =
    context.data?.status === 'READY' ? context.data.taxReasons : undefined;
  if (!reasons?.lines.length) return '';
  return `<section class="panel" data-tax-reasons="${reasons.issued ? 'issued' : 'draft'}"><h2>Tax code of each line</h2>${htmlTable(
    reasons.issued
      ? 'As it was when the invoice was issued'
      : 'As it stands now; it is worked out again when the invoice is issued',
    ['Line', 'Tax code', 'Why'],
    taxReasonRows(reasons).map((row) => [...row]),
  )}</section>`;
}

/** SALES-TAX-T5: said on the draft, before anybody types a code without tax. */
export function renderDraftProofs(context: SurfaceComponentContext): string {
  const proofs =
    context.data?.status === 'READY' ? context.data.draftProofs : undefined;
  if (!proofs?.length) return '';
  return `<section class="panel" data-draft-proofs><h2>Tax this customer is not charged</h2><ul>${proofs.map((one) => `<li>${escapeHtml(`${one.taxName}: “${one.proof}”`)}</li>`).join('')}</ul><p>${escapeHtml(PROOF_WORDS.codes)}</p></section>`;
}

/** PART-FOR-JOB-1: which record each line of this order is bought for. */
export function renderPurposes(context: SurfaceComponentContext): string {
  const purposes =
    context.data?.status === 'READY' ? context.data.purposes : undefined;
  if (!purposes || (purposes.status === 'ready' && !purposes.lines.length))
    return '';
  const body =
    purposes.status === 'withheld'
      ? '<p>Not shown to you.</p>'
      : `<ul>${purposes.lines
          .map((line) => {
            const page =
              line.record && recordPageOf(context, line.record.entityId);
            const name =
              line.record &&
              `${line.record.name}, line ${String(line.record.lineNumber)}`;
            return `<li>${escapeHtml(purposeName(line))}: ${
              name
                ? `for ${page ? `<a href="${escapeHtml(surfaceHref(page, line.record!.recordId, false, context))}">${escapeHtml(name)}</a>` : escapeHtml(name)}. `
                : ''
            }${escapeHtml(purposeWords(line, purposes.waits))}</li>`;
          })
          .join('')}</ul>`;
  return `<section class="panel" data-order-purposes="${purposes.status}"><h2>What these lines are for</h2>${body}</section>`;
}

/** WAITING-STOCK-1: for which records something of this arrival was held. */
export function renderGiven(context: SurfaceComponentContext): string {
  const given =
    context.data?.status === 'READY' ? context.data.given : undefined;
  if (!given) return '';
  const { title, text } = givenIntro(given.status === 'ready' && given.letGo);
  const body =
    given.status === 'withheld'
      ? '<p>For records you cannot open.</p>'
      : `<p>${escapeHtml(text)}</p><ul>${given.holds
          .map((hold) => {
            if (!hold?.record) return '<li>For another record.</li>';
            const { record } = hold;
            const page = recordPageOf(context, record.entityId);
            const name = `${record.name}, line ${String(record.lineNumber)}`;
            return `<li>${escapeHtml(givenWhat(hold))} for ${
              page
                ? `<a href="${escapeHtml(surfaceHref(page, record.recordId, false, context))}">${escapeHtml(name)}</a>`
                : escapeHtml(name)
            }. ${escapeHtml(givenSince(hold))}</li>`;
          })
          .join('')}</ul>`;
  return `<section class="panel" data-arrival-given="${given.status}"><h2>${escapeHtml(title)}</h2>${body}</section>`;
}

/** SUPPLIER-CREDIT-1: billed goods that went back and wait for a credit. */
export function renderCreditsWaiting(context: SurfaceComponentContext): string {
  const waiting =
    context.data?.status === 'READY' ? context.data.creditsWaiting : undefined;
  if (!waiting) return '';
  return (
    '<section class="panel" data-credits-waiting><h2>Returned, credit expected</h2>' +
    (waiting === 'unread'
      ? '<p>This could not be read now. Open the page again.</p>'
      : htmlTable(
          'Goods the supplier billed that went back and are not credited yet',
          ['Return', 'Not credited yet', 'Went back', 'Credit expected'],
          waiting.rows.map((row) => [
            row.name,
            `${row.quantity} ${row.unit}`,
            `${row.sentBack} ${row.unit}`,
            row.amount,
          ]),
        ) +
        `<p>Credit expected in all: ${escapeHtml(waiting.totals.join(', '))}. Enter the supplier’s credit against the goods sent back, or take the goods in again.</p>`) +
    '</section>'
  );
}

/** REPAIR-EDGES-1: what was invoiced from the record, beside its costs. */
export function renderInvoiced(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  if (!data?.invoiced) return '';
  const words = invoicedWords(
    data.invoiced,
    (data.composition?.record ?? data.records[0])?.costObjectProfitAndLoss,
  );
  const invoices =
    data.invoiced.status === 'ready' ? data.invoiced.invoices : [];
  const links = invoices.map((invoice) => {
    const page = recordPageOf(context, invoice.entityId);
    const name = escapeHtml(
      invoice.number ??
        (page ? `Draft ${entityLabel(page).toLowerCase()}` : 'Draft'),
    );
    return `<li>${page ? `<a href="${escapeHtml(surfaceHref(page, invoice.recordId, false, context))}">${name}</a>` : name} · ${escapeHtml(invoice.currency)} ${escapeHtml(invoice.amount)}${invoice.issued ? '' : ' · not issued yet'}</li>`;
  });
  return (
    `<div data-record-invoiced="${data.invoiced.status}">` +
    (words.rows.length
      ? htmlTable(
          'Invoiced from this record',
          ['Currency', 'Invoiced', 'In draft', 'Posted cost'],
          words.rows.map((row) => [...row]),
        )
      : '') +
    words.notes
      .map((note) => `<p class="record-invoiced-note">${escapeHtml(note)}</p>`)
      .join('') +
    (links.length ? `<ul>${links.join('')}</ul>` : '') +
    '</div>'
  );
}

/** The name of a link, as a list's column or a form's field shows it. */
function relationLabel(
  context: SurfaceComponentContext,
  relationId: string,
): string | undefined {
  for (const surface of context.surfaces ?? []) {
    const { list, documentEditor: editor } = surface;
    const found =
      list?.columns.find((column) => column.field === relationId) ??
      [
        ...(editor?.headerRelations ?? []),
        ...(editor?.lineRelations ?? []),
      ].find((field) => field.fieldId === relationId);
    if (found) return found.label;
  }
  return undefined;
}

/** SMALL-GAPS-271: posted cost, what is ordered, and both together by name. */
export function renderOrderedCost(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  if (!data?.ordered) return '';
  const { rows, open, notes } = orderedWords(
    data.ordered,
    (data.composition?.record ?? data.records[0])?.costObjectProfitAndLoss,
  );
  return (
    `<div data-record-ordered="${data.ordered.status}">` +
    (rows.length
      ? htmlTable(
          'Ordered and not billed yet',
          [
            'Currency',
            'Posted cost',
            'Ordered, not billed',
            'Posted and ordered together',
          ],
          rows.map((row) => [...row]),
        )
      : '') +
    (open.length
      ? `<ul>${open
          .map(({ line, words }) => {
            const page = recordPageOf(context, line.orderEntityId);
            const href =
              page && surfaceHref(page, line.orderId, false, context);
            return `<li>${href ? `<a href="${escapeHtml(href)}">${escapeHtml(words)}</a>` : escapeHtml(words)}</li>`;
          })
          .join('')}</ul>`
      : '') +
    notes
      .map((note) => `<p class="record-ordered-note">${escapeHtml(note)}</p>`)
      .join('') +
    '</div>'
  );
}

/** COST-MANY-1: this record and the records linked to it, side by side. */
export function renderLinkedFigures(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  if (!data?.linkedFigures?.types.length) return '';
  const words = linkedFiguresWords(
    {
      invoiced: data.invoiced,
      posted: (data.composition?.record ?? data.records[0])
        ?.costObjectProfitAndLoss,
    },
    data.linkedFigures,
    (entityId) => {
      const page = recordPageOf(context, entityId);
      return page ? entityLabel(page) : 'Linked records';
    },
    (relationId) => relationLabel(context, relationId) ?? 'link',
    entityLabel(context.surface),
  );
  return (
    '<div data-linked-figures><h3>With linked records</h3>' +
    (words.rows.length
      ? htmlTable(
          'This record and the records linked to it',
          [
            'From',
            'Currency',
            'Invoiced',
            'Posted cost',
            'Invoiced less posted cost',
          ],
          words.rows.map((row) => [...row]),
        )
      : '') +
    words.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('') +
    '</div>'
  );
}

function renderCostObjectProfitAndLoss(
  record: SemanticRecordDto | undefined,
  invoiced = '',
  linked = '',
  billed?: RecordInvoiced,
  clocked?: ClockedHours,
): string {
  const report = record?.costObjectProfitAndLoss;
  if (!report) return '';
  // SECTIONS-ONE-BILL-1: one margin on the page, never one for each source.
  const parts = {
    posted: report,
    labour: record.labourCost,
    invoiced: billed,
    partsFor: record.partsFor,
  };
  const one = hasOneMargin(parts);
  const body =
    report.status === 'withheld'
      ? '<p>Breakdown unavailable.</p>'
      : '<p>Cost-object reporting since ' +
        escapeHtml(report.cutover.slice(0, 10)) +
        '.</p>' +
        (report.months.length
          ? '<table><thead><tr><th>Month</th><th>Currency</th><th>Income</th><th>Expense</th></tr></thead><tbody>' +
            report.months
              .map(
                (m) =>
                  '<tr><td>' +
                  escapeHtml(m.month.slice(0, 7)) +
                  '</td><td>' +
                  escapeHtml(m.currency) +
                  '</td><td>' +
                  escapeHtml(m.income) +
                  '</td><td>' +
                  escapeHtml(m.expense) +
                  '</td></tr>',
              )
              .join('') +
            '</tbody></table>'
          : '<p>No attributed journal lines.</p>') +
        renderRecordProfitability(report, one);
  return (
    '<section class="panel"><h2>Profit and loss</h2>' +
    body +
    (record?.finishedGoods
      ? '<div class="finished-goods">' +
        finishStandingWords(record.finishedGoods)
          .map((words) => '<p>' + escapeHtml(words) + '</p>')
          .join('') +
        '</div>'
      : '') +
    renderCostPlan(record?.costPlan, clocked) +
    renderPartsFor(record.partsFor) +
    invoiced +
    renderLabourCost(record) +
    (one ? renderOneMargin(parts) : '') +
    linked +
    '</section>'
  );
}

/** PARTS-BY-SECTION-1: the parts by what their lines name. */
function renderPartsFor(partsFor: SemanticRecordDto['partsFor']): string {
  const table = (words: PartsForWords | null, caption: string) =>
    !words
      ? ''
      : (words.rows.length
          ? htmlTable(
              caption,
              [...words.heads],
              words.rows.map((row) => [...row]),
            )
          : '') +
        words.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('');
  const both = partsFor?.status === 'available' && partsFor.own;
  const body =
    table(partsForWords(partsFor), 'Parts by what their lines name') +
    (both
      ? table(
          takenForWords(partsFor),
          'Parts taken on this record or below it, by what their lines name',
        )
      : '');
  return body ? `<div data-parts-for>${body}</div>` : '';
}

/** MADE-PLAN-1: planned when it was opened, the cost so far, the difference. */
function renderCostPlan(
  standing: SemanticRecordDto['costPlan'],
  clocked: ClockedHours | undefined,
): string {
  if (!standing) return '';
  const { rows, notes } = costPlanWords(standing, clocked);
  return (
    '<section class="cost-plan" aria-label="Planned and actual cost"><h3>Planned and actual cost</h3>' +
    (rows.length
      ? `<table><thead><tr>${COST_PLAN_HEADS.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows
          .map(
            (row) =>
              `<tr>${row.map((cell, k) => `<td data-label="${COST_PLAN_HEADS[k]!}">${escapeHtml(cell)}</td>`).join('')}</tr>`,
          )
          .join('')}</tbody></table>`
      : '') +
    notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('') +
    '</section>'
  );
}

/** SECTIONS-ONE-BILL-1: billed less all cost, and why there is none. */
function renderOneMargin(parts: MarginParts): string {
  const { rows, notes } = marginWords(parts);
  return (
    '<div data-one-margin>' +
    (rows.length
      ? htmlTable(
          'Margin',
          marginColumns(parts),
          rows.map((row) => [...row]),
        )
      : '') +
    notes.map((note) => '<p>' + escapeHtml(note) + '</p>').join('') +
    '</div>'
  );
}

// LABOUR-COST-2: labour behind the pay-rate permission, beside the posted
// figures, which are the same for everyone. The server sends figures only when
// the viewer may read the rate of every entry on the record; otherwise it
// sends no number at all and the panel says so.
export function renderLabourCost(
  record: SemanticRecordDto | undefined,
): string {
  const labour = record?.labourCost;
  if (!labour) return '';
  if (labour.status !== 'shown')
    return '<p class="labour-cost">Labour cost is not shown to you.</p>';
  const missing =
    labour.missing === 0
      ? ''
      : '<p class="labour-cost-missing">' +
        escapeHtml(
          labour.missing === 1
            ? '1 time entry on this record has no pay rate on its work day: labour leaves it out, and the margin is not shown.'
            : String(labour.missing) +
                ' time entries on this record have no pay rate on their work day: labour leaves them out, and the margin is not shown.',
        ) +
        '</p>';
  const running = labour.running
    ? '<p class="labour-cost-running">' +
      escapeHtml(
        labour.running === 1
          ? '1 clock is still running on this record: its time is not in labour or in the margin yet.'
          : String(labour.running) +
              ' clocks are still running on this record: their time is not in labour or in the margin yet.',
      ) +
      '</p>'
    : '';
  if (!labour.totals.length)
    return (
      '<div class="labour-cost">' +
      (labour.entries === 0
        ? '<p>Labour (not posted): no ended time entries.</p>'
        : '') +
      missing +
      running +
      '</div>'
    );
  return (
    '<div class="labour-cost">' +
    htmlTable(
      'Labour',
      ['Currency', 'Labour (not posted)'],
      [...labour.totals]
        .sort((a, b) => (a.currency < b.currency ? -1 : 1))
        .map((one) => [one.currency, one.amount]),
    ) +
    missing +
    running +
    '</div>'
  );
}

type AvailableProfitAndLoss = Extract<
  NonNullable<SemanticRecordDto['costObjectProfitAndLoss']>,
  { status: 'available' }
>;

/** `northstar.ledger:role.cost_of_sales` reads as "Cost of sales". */
function accountGroupLabel(roleId: string): string {
  const words = (roleId.split('.').at(-1) ?? roleId).replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function htmlTable(caption: string, head: string[], rows: string[][]) {
  return (
    '<table><caption>' +
    escapeHtml(caption) +
    '</caption><thead><tr>' +
    head.map((h) => '<th>' + escapeHtml(h) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (r) =>
          '<tr>' +
          r.map((c) => '<td>' + escapeHtml(c) + '</td>').join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table>'
  );
}

// JOB-PROFITABILITY-2: an owner must never read a journals-only margin as the
// job's whole margin. Stock issued and time recorded never carry the link yet.
export function profitabilityCoverage(
  sources: AvailableProfitAndLoss['sources'],
  partsNotIncluded?: number,
  putBacksWaiting = 0,
  /** What the words are about: these figures' own margin, or the figures. */
  subject: 'Margin' | 'What is posted here' = 'Margin',
): string {
  // COST-OBJECT-SOURCES-1: say what the margin counts, and what it does not.
  const counted = [
    'journals',
    ...(sources?.includes('document')
      ? ['the invoice or bill lines that name this record']
      : []),
    ...(sources?.includes('stock')
      ? ['the cost of parts taken from stock for it']
      : []),
  ];
  const missing = [
    ...(sources?.includes('document') ? [] : ['invoices', 'bills']),
    // COST-OBJECT-SOURCES-2 (review L2): a server that counts parts not
    // included says so exactly; a zero-value take, or a link with nothing
    // taken yet, leaves nothing out. An older server keeps the old wording.
    ...((
      partsNotIncluded === undefined
        ? !sources?.includes('stock')
        : partsNotIncluded > 0
    )
      ? ['parts taken from stock']
      : []),
    'time recorded',
  ];
  const list = (items: string[]) =>
    items.length > 1
      ? items.slice(0, -1).join(', ') + ' and ' + items.at(-1)
      : items[0]!;
  const parts =
    partsNotIncluded !== undefined && partsNotIncluded > 0
      ? ' ' +
        String(partsNotIncluded) +
        (partsNotIncluded === 1 ? ' part line' : ' part lines') +
        ' taken from stock for this record ' +
        (partsNotIncluded === 1 ? 'has' : 'have') +
        ' no cost here: stock accounting is off, the take does not record its cost on this record, or its journal is held.'
      : '';
  // COST-OBJECT-SOURCES-2 (review L1): a held put back has its own words.
  const waiting =
    putBacksWaiting > 0
      ? ' ' +
        (putBacksWaiting === 1
          ? 'A put back is'
          : String(putBacksWaiting) + ' put backs are') +
        " waiting to post; the parts' cost still counts here until " +
        (putBacksWaiting === 1 ? 'it posts.' : 'they post.')
      : '';
  return (
    (counted.length === 1
      ? subject + ' counts manual journals only. '
      : subject + ' counts ' + list(counted) + '. ') +
    'Not in it: ' +
    list(missing) +
    ' for this record (time is not posted to the ledger).' +
    parts +
    waiting
  );
}

/** JOB-MARK-1: a month of an invoice or bill line counts that line. */
function countedSources(
  report: AvailableProfitAndLoss,
): AvailableProfitAndLoss['sources'] {
  const { sources, postings } = report;
  return sources &&
    !sources.includes('document') &&
    postings?.some((line) => line.kind === 'recognition')
    ? [...sources, 'document']
    : sources;
}

// JOB-PROFITABILITY-1: revenue and cost by account group, the margin, and the
// posted lines behind them. The server withholds all of it unless it ties.
export function renderRecordProfitability(
  report: AvailableProfitAndLoss,
  /** The page has one margin of its own (`marginWords`): none is shown here. */
  one = false,
): string {
  const subject = one ? 'What is posted here' : 'Margin';
  const { totals, accounts, postings } = report;
  // COST-OBJECT-SOURCES-1: nothing posted, but parts were taken for the
  // record without a cost here: say so instead of an empty panel.
  if (!totals?.length && (report.partsNotIncluded ?? 0) > 0)
    return (
      '<p class="profitability-coverage">' +
      escapeHtml(
        profitabilityCoverage(
          countedSources(report),
          report.partsNotIncluded,
          report.putBacksWaiting,
          subject,
        ),
      ) +
      '</p>'
    );
  if (!totals?.length || !accounts || !postings) return '';
  const sourced = postings.every((p) => p.source !== undefined);
  return (
    '<p class="profitability-coverage">' +
    escapeHtml(
      profitabilityCoverage(
        countedSources(report),
        report.partsNotIncluded,
        report.putBacksWaiting,
        subject,
      ),
    ) +
    '</p>' +
    // COST-OBJECT-SOURCES-1: parts and other cost when the server splits
    // cost (0202); the older read keeps its four columns.
    (() => {
      const split = totals.every(
        (t) => t.parts !== undefined && t.otherCost !== undefined,
      );
      return htmlTable(
        one ? 'Posted to this record' : 'Margin',
        [
          'Currency',
          'Revenue',
          ...(split ? ['Parts', 'Other cost'] : []),
          'Cost',
          ...(one ? [] : ['Margin']),
        ],
        totals.map((t) => [
          t.currency,
          t.revenue,
          ...(split ? [t.parts!, t.otherCost!] : []),
          t.cost,
          ...(one ? [] : [t.margin]),
        ]),
      );
    })() +
    htmlTable(
      'Revenue and cost by account',
      ['Type', 'Account group', 'Account', 'Currency', 'Amount'],
      accounts.map((a) => [
        a.class === 'income' ? 'Revenue' : 'Cost',
        accountGroupLabel(a.group),
        a.accountCode + ' ' + a.accountLabel,
        a.currency,
        a.amount,
      ]),
    ) +
    htmlTable(
      'Postings',
      [
        'Entry',
        ...(sourced ? ['From'] : []),
        'Date',
        'Account',
        'Currency',
        'Debit',
        'Credit',
      ],
      postings.map((p) => [
        p.entryNumber + ' line ' + String(p.line),
        ...(sourced
          ? [
              p.source === 'stock'
                ? 'Stock taken'
                : p.source === 'document'
                  ? 'Invoice or bill'
                  : 'Journal',
            ]
          : []),
        p.day,
        p.accountCode,
        p.currency,
        p.side === 'debit' ? p.amount : '',
        p.side === 'credit' ? p.amount : '',
      ]),
    ) +
    (report.postingsTruncated
      ? '<p>Showing the first ' +
        String(postings.length) +
        ' postings. The totals include every posting.</p>'
      : '')
  );
}

/** BOOKED-STOCK-1: what bookings hold of the stock on this page. */
export function renderBookedStock(stock: BookedStock | undefined): string {
  const words = bookedStockWords(stock);
  if (!words) return '';
  const table = words.rows.length
    ? `<div class="data-table-wrap"><table><thead><tr>${words.columns.map((column) => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody>${words.rows
        .map(
          ([item, ...cells]) =>
            `<tr><th scope="row">${escapeHtml(item)}</th>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table></div>`
    : '';
  return `<section class="panel" data-booked-stock="${words.status}"><h2>${escapeHtml(words.heading)}</h2>${table}<p>${escapeHtml(words.note)}</p></section>`;
}

/** LINE-OWED-1: what each stock line ordered, took, got back and is owed. */
export function renderLinePosition(
  positions: readonly LineStockFigures[] | undefined,
  credits?: readonly ReturnCreditOffer[],
): string {
  return (positions ?? [])
    .map((position) =>
      renderPositionWords(linePositionWords(position, credits)),
    )
    .join('');
}

/**
 * RETURN-CREDIT-1: on the return's own page, the button of the record the
 * goods came back from. It opens the same Task there; nothing runs from here.
 */
export function renderReturnCredit(context: SurfaceComponentContext): string {
  const data = context.data?.status === 'READY' ? context.data : undefined;
  const here = data?.composition?.record;
  const offers = data?.composition?.returnCredits ?? [];
  // CREDIT-AHEAD-1: on the record's own page the button stands with the others.
  const unused = offers
    .filter((offer) => offer.takeOperationId === undefined)
    .map(
      (offer) =>
        `<section class="panel" data-unused-time><h2>Credit for time not used</h2>${returnCreditWords(
          offer,
        )
          .map((note) => `<p>${escapeHtml(note)}</p>`)
          .join('')}</section>`,
    );
  return offers
    .filter(
      (offer) =>
        offer.takeOperationId !== undefined &&
        offer.entityId !== here?.entityId,
    )
    .map((offer) => {
      const page = recordPageOf(context, offer.entityId);
      if (!page) return '';
      const href = surfaceHref(page, offer.recordId, false, context);
      return `<section class="panel" data-return-credit><h2>Credit for what came back</h2>${returnCreditWords(
        offer,
      )
        .map((note) => `<p>${escapeHtml(note)}</p>`)
        .join(
          '',
        )}<p>This covers everything that came back of <a href="${escapeHtml(href)}">${escapeHtml(offer.recordName)}</a>.</p>${offer.offered ? `<form method="post" action="${escapeHtml(href)}"><input type="hidden" name="compositionAction" value="${escapeHtml(offer.operationId.replace(':operation.', ':action.'))}"><button type="submit">${escapeHtml(offer.label)}</button></form>` : ''}</section>`;
    })
    .concat(unused)
    .join('');
}

/** RETURN-PART-2: the same table for one confirmed slip. */
export const renderSlipPosition = (slip?: SlipStockFigures | null): string =>
  renderPositionWords(slipPositionWords(slip));

function renderPositionWords(words: LinePositionWords | null): string {
  if (!words) return '';
  const table = words.rows.length
    ? `<div class="data-table-wrap"><table class="review-pairs" role="table"><thead role="rowgroup"><tr role="row">${words.columns.map((column) => `<th scope="col" role="columnheader">${escapeHtml(column)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${words.rows
        .map(
          ({ line, cells }) =>
            `<tr role="row"><th scope="row" role="rowheader">${escapeHtml(line)}</th>${cells.map((cell, at) => `<td role="cell" data-column-label="${escapeHtml(words.columns[at + 1] ?? '')}">${escapeHtml(cell)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table></div>`
    : '';
  return `<section class="panel" data-line-position="${words.status}"><h2>${escapeHtml(words.heading)}</h2>${table}${words.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join('')}</section>`;
}

export function renderChargeSources(sources?: ChargeSourceValues): string {
  if (!sources) return '';
  const row = (label: string, item: ChargeSourceValues['receipt']) =>
    '<tr><th scope="row">' +
    label +
    '</th><td>' +
    escapeHtml(canonicalStoredDecimal(item.quantity)) +
    ' ' +
    escapeHtml(item.unit) +
    '</td><td>' +
    escapeHtml(item.currency) +
    ' ' +
    escapeHtml(canonicalStoredDecimal(item.price)) +
    '</td></tr>';
  return (
    '<section class="panel"><h2>Compare saved prices</h2>' +
    '<p>Requested quantity for this line is ' +
    escapeHtml(canonicalStoredDecimal(sources.order.quantity)) +
    ' ' +
    escapeHtml(sources.order.unit) +
    '.</p>' +
    '<table><caption>Linked lines</caption><thead><tr><th>Source</th><th>Quantity</th><th>Unit price</th></tr></thead><tbody>' +
    row('Receipt', sources.receipt) +
    row('Charge', sources.charge) +
    '</tbody></table>' +
    savedChargeDifferences(sources)
      .map((message) => '<p>' + escapeHtml(message) + '</p>')
      .join('') +
    '<p>These saved values do not confirm posting, remaining quantity or approval.</p></section>'
  );
}

function renderSections(context: SurfaceComponentContext): string {
  const documents =
    context.data?.status === 'READY'
      ? (context.data.recordNote
          ? `<p class="panel" data-record-note>${escapeHtml(context.data.recordNote)}${context.data.recordNoteHref ? ` <a href="${escapeHtml(context.data.recordNoteHref)}">Where did a number go</a>` : ''}${context.data.recordNoteExpiry ? ` <a href="${escapeHtml(context.data.recordNoteExpiry)}">Expiry dates of its lots</a>` : ''}</p>`
          : '') +
        renderJournalReversal(context) +
        renderReversalsWaiting(context, context.data.reversalsWaiting) +
        renderDueBooked(context) +
        renderDuePanel(context) +
        renderRaisedFrom(context) +
        renderCreditsWaiting(context) +
        renderBookedStock(context.data.bookedStock) +
        renderLinePosition(
          context.data.linePosition,
          context.data.composition?.returnCredits,
        ) +
        renderReturnCredit(context) +
        renderSupply(context) +
        renderHeldInPart(context.data.heldInPart) +
        renderHasNow(context) +
        renderKindShort(context) +
        renderPurposes(context) +
        renderTaxReasons(context) +
        renderDraftProofs(context) +
        renderGiven(context) +
        renderSlipPosition(context.data.slipPosition) +
        renderChargeSources(context.data.chargeSources) +
        renderRecordInquirySection(context.data.inquirySection) +
        (context.data.documentsSection ?? '') +
        renderCostObjectProfitAndLoss(
          context.data.composition?.record ?? context.data.records[0],
          renderOrderedCost(context) + renderInvoiced(context),
          renderLinkedFigures(context),
          context.data.invoiced,
          context.data.composition?.clocked,
        ) +
        renderRecordChanges(context)
      : '';
  const layout =
    context.surface.layouts?.find((l) => l.body.mode === 'detail')?.body ??
    (context.data?.status === 'READY' ? context.data.addressLayout : undefined);
  const maps =
    context.data?.status === 'READY' ? context.data.addressMaps : undefined;
  if (context.data?.status === 'READY' && context.data.composition) {
    const data = context.data.composition;
    lookOf(context);
    if (!layout)
      return renderCompositionFields(context.surface, data) + documents;
    const progress = layout.blocks.some((b) => b.kind === 'progression')
      ? composedProgression(context, data)
      : '';
    return (
      '<div class="composed-record-body">' +
      layout.order
        .map((id) => {
          const block = layout.blocks.find((b) => b.id === id);
          if (block?.kind === 'progression') return progress;
          if (block?.kind === 'children')
            return renderCompositionChildren(
              data,
              context.surface,
              context.view,
              'body',
            );
          const section = layout.sections.find((s) => s.id === id)!;
          if (data.fieldsFailed) return dataDiagnostic('QUERY_UNSUPPORTED');
          return renderLayoutDetailSection(
            context,
            section,
            data.record,
            data.fields.cells,
            maps?.[section.id],
          );
        })
        .join('') +
      '</div>' +
      documents
    );
  }
  const data = context.data ?? { status: 'UNBOUND' as const };
  if (data.status === 'UNBOUND') {
    return slotPanel(context, '', 'sections-slot');
  }
  if (data.status === 'DIAGNOSTIC') {
    return slotPanel(context, dataDiagnostic(data.code), 'sections-slot');
  }
  const record = recordFrom(data);
  if (context.surface.surfaceRole === 'record') {
    const labels = new Map(
      findRelatedSurface(
        context.view,
        context.surface,
        context.surfaces ?? [],
        'form',
      )?.form?.fields?.map((field) => [String(field.fieldId), field.label]),
    );
    return (
      slotPanel(
        context,
        record
          ? `${data.status === 'READY' && data.receivingNavigation ? renderReceivingNavigation(data.receivingNavigation) : ''}${
              layout
                ? layout.sections
                    .map((section) =>
                      renderLayoutDetailSection(
                        context,
                        section,
                        record,
                        undefined,
                        maps?.[section.id],
                      ),
                    )
                    .join('')
                : `<section class="panel data-panel" data-data-state="exact" data-show-fields-scope><details class="record-section-group" open><summary><h2>Details</h2></summary><dl class="record-fields">${context.surface.fieldIds
                    .filter(
                      (fieldId) => !lookOf(context)?.hides('field', fieldId),
                    )
                    .map(
                      (fieldId) =>
                        `<div data-field-id="${escapeHtml(fieldId)}"${isEmptyStored(record.values[fieldId]) ? ' data-field-quiet' : ''}${lookOf(context)?.fieldMarks(fieldId) ?? ''}><dt>${escapeHtml(labels.get(fieldId) ?? fieldLabel(fieldId, surfaceEntityId(context), context.surface))}</dt><dd>${lookOf(context)?.fieldValue(fieldId, recordFieldValue(context, record, fieldId)) ?? recordFieldValue(context, record, fieldId)}${lookOf(context)?.fieldAfter(fieldId) ?? ''}</dd></div>`,
                    )
                    .join(
                      '',
                    )}</dl>${showAllFields(context.surface.fieldIds.filter((fieldId) => isEmptyStored(record.values[fieldId])).length)}</details></section>`
            }`
          : dataDiagnostic('QUERY_NOT_FOUND'),
        'sections-slot',
      ) + documents
    );
  }
  const admission = resolveFormAdmission(context, record);
  if (admission.status === 'surfaceUnsupported') {
    return slotPanel(context, '', 'sections-slot');
  }
  if (admission.status === 'operationUnsupported') {
    return slotPanel(
      context,
      dataDiagnostic('QUERY_UNSUPPORTED'),
      'sections-slot',
    );
  }
  if (admission.status === 'relationRefused') {
    return slotPanel(context, admission.refusal, 'sections-slot');
  }
  if (admission.status === 'predicateRefused') {
    return slotPanel(context, admission.freeze, 'sections-slot');
  }
  const { operation, relationContent } = admission;
  const recordId = record?.recordId ?? randomUUID();
  const compatibilityFeedback = hasSurfaceSlot(context, 'titleStatus')
    ? ''
    : feedbackHtml(context.feedback);
  const fields = renderFormFields(context, operation, record);
  const moved =
    context.data?.status === 'READY' ? context.data.proposedDates : undefined;
  const fromTimeline = moved
    ? moveParameters(moved.timeline, moved.shown ?? '')
    : '';
  const layoutBound = context.surface.layouts?.some(
    (l) => l.body.mode === (record ? 'edit' : 'create'),
  );
  return slotPanel(
    context,
    `${compatibilityFeedback}<section class="panel data-panel" data-data-state="${record ? 'exact' : 'empty'}">${fields.summary}<div class="panel__heading"><div><h2>Details</h2></div></div>${relationContent.freeze}<form id="surface-record-form" method="post" action="${escapeHtml(surfaceHref(context.surface, undefined, false, context) + fromTimeline)}"><input type="hidden" name="operationId" value="${escapeHtml(operation.operationId)}"><input type="hidden" name="idempotencyKey" value="${randomUUID()}"><input type="hidden" name="recordId" value="${escapeHtml(recordId)}">${record ? `<input type="hidden" name="expectedRevision" value="${record.revision}">` : ''}${fields.legend}${renderFillButton({ surfaceId: context.surface.surfaceId, operationId: operation.operationId, mode: record ? 'edit' : 'create', recordId: record?.recordId ?? null, fieldIds: fields.fillable })}<div class="form-fields">${layoutBound ? '' : relationContent.controls}${fields.html}</div>${renderFormFilesFields(context, record)}</form></section>`,
    'sections-slot',
  );
}

/**
 * The record type's files fields inside its form. A saved record's tiles
 * upload at once; a create form has no record yet, so its tiles are disabled
 * until the record is saved. The block's controls are unnamed: they add
 * nothing to the form's write.
 */
function renderFormFilesFields(
  context: SurfaceComponentContext,
  record: SemanticRecordDto | null,
): string {
  const entityId = surfaceEntityId(context);
  if (!entityId) return '';
  const home = relatedSurface(context, 'record');
  const companyId = context.legalEntitySelection?.[0] ?? null;
  // A saved record whose type has no record page has no upload address.
  const uploads =
    Boolean(home) &&
    context.data?.status === 'READY' &&
    context.data.documentsUploads === true;
  return renderFilesFields(
    context.view,
    { surfaceId: home?.surfaceId ?? '', entityId, companyId },
    record
      ? { kind: 'record', recordId: record.recordId, uploads }
      : { kind: 'create' },
  );
}

type FormAdmissionDecision =
  | {
      readonly operation: CompiledSurfaceOperationBinding;
      readonly relationContent: ReturnType<typeof renderRelationContent>;
      readonly status: 'admitted';
    }
  | { readonly status: 'surfaceUnsupported' }
  | { readonly status: 'operationUnsupported' }
  | { readonly refusal: string; readonly status: 'relationRefused' }
  | { readonly freeze: string; readonly status: 'predicateRefused' };

/**
 * Form content and its command bar are two slots presenting one admission
 * decision. Neither may offer its half when the other refuses the operation.
 */
function resolveFormAdmission(
  context: SurfaceComponentContext,
  record: SemanticRecordDto | null,
): FormAdmissionDecision {
  const intent = record ? 'update' : 'create';
  if (
    !surfaceSupportsRuntimeIntent(
      context.view,
      context.surface,
      context.surfaces ?? [],
      intent,
    )
  ) {
    return { status: 'surfaceUnsupported' };
  }
  const operation = operationForIntent(context, intent);
  if (!operation) return { status: 'operationUnsupported' };
  const relationContent = renderRelationContent(context, record);
  if (relationContent.refusal !== '') {
    return {
      refusal: relationContent.refusal,
      status: 'relationRefused',
    };
  }
  if (!operationAvailableForRecord(operation, record)) {
    return {
      freeze: relationContent.freeze,
      status: 'predicateRefused',
    };
  }
  return { operation, relationContent, status: 'admitted' };
}

function renderRelationContent(
  context: SurfaceComponentContext,
  record: SemanticRecordDto | null,
): {
  readonly controls: string;
  readonly freeze: string;
  readonly refusal: string;
} {
  const authority = context.relationInputs;
  if (!authority || authority.status === 'unavailable') {
    return {
      controls: '',
      freeze: '',
      refusal: dataDiagnostic('QUERY_UNSUPPORTED'),
    };
  }
  if (record) {
    return {
      controls: '',
      freeze: renderRelationFreeze(context, authority.relationInputs),
      refusal: '',
    };
  }
  const pickerState = context.relationPickers;
  if (!pickerState || pickerState.status === 'unavailable') {
    return {
      controls: '',
      freeze: '',
      refusal: dataDiagnostic('QUERY_UNSUPPORTED'),
    };
  }
  if (pickerState.status === 'refused') {
    return {
      controls: '',
      freeze: '',
      refusal: diagnostic({
        code: 'RELATION_ENUMERATION_UNAVAILABLE',
        subject: pickerState.relationId,
      }),
    };
  }
  return {
    controls: pickerState.pickers
      .map((picker) => renderRelationPicker(context, picker))
      .join(''),
    freeze: '',
    refusal: '',
  };
}

function renderRelationPicker(
  context: SurfaceComponentContext,
  picker: SurfaceRelationPicker,
  overrideLabel?: string,
): string {
  const label =
    overrideLabel ?? fieldLabel(picker.relationId, surfaceEntityId(context));
  const proposed =
    context.feedback && 'validation' in context.feedback
      ? context.feedback.validation.proposedRelations?.[picker.relationId]
      : picker.startsAs;
  const first = picker.required
    ? `<option value="">Choose ${escapeHtml(label)}</option>`
    : '<option value="">None</option>';
  const more =
    context.feedback && 'validation' in context.feedback
      ? context.feedback.validation.suggestedOptions?.[picker.relationId]
      : undefined;
  const options = [
    ...picker.options,
    ...(more &&
    !picker.options.some(({ recordId }) => recordId === more.recordId)
      ? [more]
      : []),
  ]
    .map(
      (option) =>
        `<option value="${escapeHtml(option.recordId)}"${proposed === option.recordId ? ' selected' : ''}>${escapeHtml(option.label)}</option>`,
    )
    .join('');
  // LINK-START-1: a blank one is filled in; "none" is a box of its own.
  const suggested =
    context.feedback && 'validation' in context.feedback
      ? context.feedback.validation.suggested?.[picker.relationId]
      : undefined;
  const note =
    suggested === undefined
      ? startsAsNote(context.view, picker.relationId)
      : suggestedFrom(suggested);
  const seen =
    suggested === undefined
      ? ''
      : `<input type="hidden" name="${SUGGESTION_SEEN}${escapeHtml(picker.relationId)}" value="yes">`;
  const starts = note
    ? `<p class="form-field__hint" data-starts-as>${escapeHtml(note)}</p>${leaveEmptyBox(
        context.view,
        picker.relationId,
        label,
        { checked: wasLeftEmpty(context, picker.relationId) },
      )}${seen}`
    : '';
  return `<div class="form-field relation-picker" data-relation-id="${escapeHtml(picker.relationId)}"><label><span>${escapeHtml(label)}</span><select name="relation:${escapeHtml(picker.relationId)}" autocomplete="off"${picker.required ? ' required' : ''}>${first}${options}</select></label>${starts}</div>`;
}

/** "Leave this empty": blank is filled in, ticked is not. */
export function leaveEmptyBox(
  view: SurfaceComponentContext['view'],
  fieldId: string,
  label: string,
  {
    name = `${LEAVE_EMPTY}${fieldId}`,
    checked = false,
    locked = false,
    form,
  }: {
    readonly name?: string;
    readonly checked?: boolean;
    readonly locked?: boolean;
    readonly form?: string;
  } = {},
): string {
  if (!mayLeaveEmpty(view, fieldId)) return '';
  const of = form ? ` form="${escapeHtml(form)}"` : '';
  return ` <label class="leave-empty"><input type="checkbox" name="${escapeHtml(name)}" value="yes"${of}${checked ? ' checked' : ''}${locked ? ' disabled' : ''}> ${escapeHtml(`Leave “${label}” empty`)}</label>`;
}
const wasLeftEmpty = (
  { feedback }: Pick<SurfaceComponentContext, 'feedback'>,
  id: string,
): boolean =>
  !!feedback &&
  'validation' in feedback &&
  feedback.validation.leftEmpty?.includes(id) === true;

function renderRelationFreeze(
  context: SurfaceComponentContext,
  relations: readonly CompiledSurfaceRelationInput[],
): string {
  // MOVE-IN-BOOKS-1: where a booked record is kept is changed on its own page.
  const change = placeChangeOf(context.view, surfaceEntityId(context));
  const label = (id: string) =>
    escapeHtml(fieldLabel(id, surfaceEntityId(context)));
  const fixed = relations.filter(
    ({ relationId }) => relationId !== change?.relationId,
  );
  const page = relatedSurface(context, 'record');
  const record = recordFrom(context.data);
  const later =
    change && page && record
      ? `<p data-place-change-link><strong>${label(change.relationId)}</strong> is changed on the record’s own page, with a yes of its own. <a class="secondary-action" href="${escapeHtml(surfaceHref(page, record.recordId, false, context))}">Change ${label(change.relationId)}</a></p>`
      : '';
  return fixed.length
    ? `${later}<aside class="relation-freeze" data-relation-freeze role="note"><h3>Locked after creation</h3><ul>${fixed.map((relation) => `<li data-relation-id="${escapeHtml(relation.relationId)}"><strong>${label(relation.relationId)}</strong> is chosen when this record is created and cannot be changed later.</li>`).join('')}</ul></aside>`
    : later;
}

function renderReleaseSummary({
  surface,
  view,
}: SurfaceComponentContext): string {
  const roles =
    surface.statusRoles.length === 0
      ? 'No status roles declared'
      : surface.statusRoles.join(' · ');
  return `<section class="panel panel--hero">
    <div class="panel__accent" aria-hidden="true">↗</div>
    <p class="eyebrow">Workspace version</p>
    <h2>${escapeHtml(surface.label)} is ready</h2>
    <p class="lede">This view stays consistent while you work. A newly published version appears when you reopen it.</p>
    <dl class="fact-grid">
      <div><dt>Version</dt><dd>${escapeHtml(shortIdentity(view.release.releaseId))}</dd></div>
      <div><dt>Revision</dt><dd>${view.pointer.fence}</dd></div>
      <div><dt>Available statuses</dt><dd>${escapeHtml(roles)}</dd></div>
    </dl>
  </section>`;
}

function renderSetupChecklist({
  surface,
  view,
}: SurfaceComponentContext): string {
  return `<section class="panel">
    <div class="panel__heading">
      <div>
        <p class="eyebrow">Workspace setup</p>
        <h2>${escapeHtml(surface.label)} checklist</h2>
      </div>
      <span class="status-pill">Release ${escapeHtml(shortIdentity(view.release.releaseId))}</span>
    </div>
    <ol class="checklist">
      <li><span aria-hidden="true">01</span><div><strong>Workspace ready</strong><p>${surface.slots.length} area${surface.slots.length === 1 ? '' : 's'} available.</p></div></li>
      <li><span aria-hidden="true">02</span><div><strong>Version confirmed</strong><p>Revision ${view.pointer.fence} remains stable while you work.</p></div></li>
      <li><span aria-hidden="true">03</span><div><strong>Fields ready</strong><p>${surface.fieldIds.length} field${surface.fieldIds.length === 1 ? '' : 's'} available.</p></div></li>
    </ol>
  </section>`;
}

function renderBoundaryProbe(): string {
  throw new Error('intentional registered boundary probe');
}

function renderListSurfaceContent(
  surface: CompiledSurfaceDefinition,
  records: readonly SemanticRecordDto[],
  result: SemanticQueryResultEnvelope | undefined,
  detail?: CompiledSurfaceDefinition,
  linkContext?: Pick<SurfaceComponentContext, 'legalEntitySelection' | 'view'>,
  create?: { readonly href: string; readonly label: string } | null,
): string {
  const sourceEntityId = linkContext
    ? readCompiledSurfaceDataBinding(linkContext.view, surface).query
        .sourceEntityId
    : (records[0]?.entityId ?? '');
  if (result?.listCoverage) {
    return renderSharedListSurface(
      surface,
      result,
      sourceEntityId,
      detail,
      linkContext,
      create,
    );
  }
  if (records.length === 0) {
    return emptyDataPanel(create);
  }
  const selectable = hasNamedSlot(surface, 'bulkActions');
  const formId = bulkSelectionFormId(surface);
  const recordLabel = entityLabel(surface);
  const cardFact = compactCardFacts(surface.fieldIds);
  return `<section class="panel data-panel" data-data-state="exact"><div class="panel__heading"><div><h2>${escapeHtml(recordLabel)}</h2></div><span class="status-pill">${records.length} visible</span></div><div class="data-table-wrap" data-list-rendering="responsive-single"><table><thead><tr>${selectable ? '<th scope="col">Select</th>' : ''}<th scope="col">${escapeHtml(recordLabel)}</th>${surface.fieldIds.map((fieldId) => `<th scope="col">${escapeHtml(fieldLabel(fieldId, sourceEntityId, surface))}</th>`).join('')}<th scope="col">Status</th></tr></thead><tbody>${records
    .map((record) => {
      const title = listRecordTitle(surface, record, linkContext);
      return `<tr data-compact-card="true" data-record-id="${escapeHtml(record.recordId)}">${selectable ? selectionCell(formId, record, recordLabel, title) : ''}<td data-column-label="${escapeHtml(recordLabel)}" data-column-priority="0" data-cell-role="title">${detail ? `<a class="record-link" href="${escapeHtml(surfaceHref(detail, record.recordId, record.archived, linkContext))}" aria-label="Open ${escapeHtml(recordLabel)} ${escapeHtml(title)}">${escapeHtml(title)}</a>` : escapeHtml(title)}</td>${surface.fieldIds.map((fieldId, index) => `<td data-column-label="${escapeHtml(fieldLabel(fieldId, sourceEntityId, surface))}" data-column-priority="${String(index + 1)}"${cardFact(fieldId)} data-field-id="${escapeHtml(fieldId)}">${renderValue(record.values[fieldId])}</td>`).join('')}<td data-column-label="Status" data-cell-role="status" data-column-priority="${String(surface.fieldIds.length + 1)}">${record.archived ? 'Archived' : 'Active'}</td></tr>`;
    })
    .join('')}</tbody></table></div></section>`;
}

function renderSharedListSurface(
  surface: CompiledSurfaceDefinition,
  result: SemanticQueryResultEnvelope,
  sourceEntityId: string,
  detail?: CompiledSurfaceDefinition,
  linkContext?: Pick<SurfaceComponentContext, 'legalEntitySelection' | 'view'>,
  create?: DeclaredListRenderInput['createLink'],
): string {
  const view = sharedListView(result);
  const firstVisible =
    view.listCoverage.returnedCount === 0
      ? 0
      : view.listCoverage.pageOffset + 1;
  const lastVisible =
    view.listCoverage.pageOffset + view.listCoverage.returnedCount;
  const coverage = `${firstVisible}–${lastVisible} of ${view.listCoverage.totalCount}`;
  const columns =
    view.columns.length > 0
      ? view.columns
      : surface.fieldIds.map((columnId) => ({
          columnId,
          kind: 'field' as const,
        }));
  const coverageRole =
    view.listCoverage.hasMore || view.listCoverage.truncatedByMaximum
      ? 'attention'
      : 'success';
  const selectable = hasNamedSlot(surface, 'bulkActions');
  const formId = bulkSelectionFormId(surface);
  const recordLabel = entityLabel(surface);
  const allRows = surfaceHref(
    surface,
    undefined,
    view.listCoverage.includeArchived,
    linkContext,
  );
  const cardFact = compactCardFacts(columns);
  const body =
    view.rows.length === 0
      ? `<div class="data-empty" data-data-state="empty" data-list-zero-input="true">${view.listCoverage.totalCount > 0 ? `<h3>No records on this page.</h3><a href="${escapeHtml(allRows)}">Show all records</a>` : view.listCoverage.search ? narrowedListBody(allRows) : emptyListBody(create)}</div>`
      : `<div class="data-table-wrap" data-list-rendering="responsive-single"><table><thead><tr>${selectable ? '<th scope="col">Select</th>' : ''}<th scope="col">${escapeHtml(recordLabel)}</th>${columns.map((column) => `<th scope="col">${escapeHtml(fieldLabel(column.columnId, sourceEntityId, surface))}</th>`).join('')}<th scope="col">Status</th></tr></thead><tbody>${view.rows
          .map((row) => {
            const title = listRecordTitle(surface, row.record, linkContext);
            return `<tr data-compact-card="true" data-record-id="${escapeHtml(row.record.recordId)}">${selectable ? selectionCell(formId, row.record, recordLabel, title) : ''}<td data-column-label="${escapeHtml(recordLabel)}" data-column-priority="0" data-cell-role="title">${detail ? `<a class="record-link" href="${escapeHtml(surfaceHref(detail, row.record.recordId, row.archived, linkContext))}" aria-label="Open ${escapeHtml(recordLabel)} ${escapeHtml(title)}">${escapeHtml(title)}</a>` : escapeHtml(title)}</td>${columns.map((column, index) => `<td data-column-label="${escapeHtml(fieldLabel(column.columnId, sourceEntityId, surface))}" data-column-priority="${String(index + 1)}"${cardFact(column)} ${column.kind === 'relation' ? 'data-relation-id' : 'data-field-id'}="${escapeHtml(column.columnId)}">${renderValue(row.cells[column.columnId])}</td>`).join('')}<td data-column-label="Status" data-cell-role="status" data-column-priority="${String(columns.length + 1)}"><span class="status-pill" data-status-role="${row.archived ? 'attention' : 'success'}">${row.archived ? 'Archived' : 'Active'}</span></td></tr>`;
          })
          .join('')}</tbody></table></div>`;
  const search = renderListSearch(surface, view.listCoverage, linkContext);
  const previous = previousPageHref(surface, view.listCoverage, linkContext);
  const next = view.listCoverage.nextCursor
    ? `<a class="list-page-link" href="${escapeHtml(nextPageHref(surface, view.listCoverage.nextCursor, view.listCoverage.search, view.listCoverage.includeArchived, linkContext))}">Next page</a>`
    : '';
  return `<section class="panel data-panel" data-data-state="exact" data-list-result="${escapeHtml(view.listCoverage.schemaVersion)}"><div class="panel__heading"><div><h2>${escapeHtml(recordLabel)}</h2></div><span class="status-pill" data-status-role="${coverageRole}" data-list-coverage="${escapeHtml(coverage)}">${escapeHtml(coverage)} visible</span></div>${search}${body}<nav class="list-pagination surface-heading__actions" aria-label="List pages">${previous}${next}</nav></section>`;
}

function renderListSearch(
  surface: CompiledSurfaceDefinition,
  coverage: NonNullable<SemanticQueryResultEnvelope['listCoverage']>,
  linkContext?: Pick<SurfaceComponentContext, 'legalEntitySelection' | 'view'>,
): string {
  const parameters = listParameters(
    surface,
    coverage.search,
    coverage.includeArchived,
    linkContext,
  );
  parameters.delete('q');
  const hidden = [...parameters.entries()]
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const clear =
    coverage.search.length > 0
      ? `<a class="secondary-action" href="/?${escapeHtml(parameters.toString())}">Clear</a>`
      : '';
  return `<form class="form-fields" data-list-search method="get" action="/">${hidden}<div class="form-field"><label><span>Search records</span><input type="search" name="q" value="${escapeHtml(coverage.search)}" maxlength="240" autocomplete="off"></label></div><div class="surface-heading__actions"><button type="submit">Search</button>${clear}</div></form>`;
}

function previousPageHref(
  surface: CompiledSurfaceDefinition,
  coverage: NonNullable<SemanticQueryResultEnvelope['listCoverage']>,
  linkContext?: Pick<SurfaceComponentContext, 'legalEntitySelection' | 'view'>,
): string {
  if (coverage.pageOffset === 0 || !linkContext) return '';
  const previousOffset = Math.max(
    0,
    coverage.pageOffset - coverage.effectivePageSize,
  );
  const parameters = listParameters(
    surface,
    coverage.search,
    coverage.includeArchived,
    linkContext,
  );
  if (previousOffset > 0) {
    const queryId = readCompiledSurfaceDataBinding(linkContext.view, surface)
      .query.queryId;
    parameters.set(
      'cursor',
      encodeSharedListCursor(
        queryId,
        {
          cursor: null,
          effectivePageSize: coverage.effectivePageSize,
          includeArchived: coverage.includeArchived,
          matchMode: coverage.matchMode,
          pageOffset: previousOffset,
          parentScope: null,
          relationLabels: [],
          requestedPageSize: coverage.requestedPageSize,
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: coverage.search,
          sort: coverage.sort,
          truncatedByMaximum: coverage.truncatedByMaximum,
        },
        previousOffset,
      ),
    );
  }
  return `<a class="list-page-link" href="/?${escapeHtml(parameters.toString())}">Previous page</a>`;
}

function listParameters(
  surface: CompiledSurfaceDefinition,
  search: string,
  includeArchived: boolean,
  linkContext?: Pick<SurfaceComponentContext, 'legalEntitySelection' | 'view'>,
): URLSearchParams {
  const parameters = new URLSearchParams({ surface: surface.surfaceId });
  if (search.length > 0) parameters.set('q', search);
  if (includeArchived) parameters.set('archived', 'yes');
  appendLegalEntitySelection(parameters, surface, linkContext);
  return parameters;
}

function nextPageHref(
  surface: CompiledSurfaceDefinition,
  cursor: string,
  search: string,
  includeArchived: boolean,
  linkContext?: Pick<SurfaceComponentContext, 'legalEntitySelection' | 'view'>,
): string {
  const parameters = new URLSearchParams({
    cursor,
    surface: surface.surfaceId,
  });
  if (search.length > 0) parameters.set('q', search);
  if (includeArchived) parameters.set('archived', 'yes');
  appendLegalEntitySelection(parameters, surface, linkContext);
  return `/?${parameters.toString()}`;
}

function renderLifecycleForm(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
): string {
  const intent = record.archived ? 'restore' : 'archive';
  if (
    !surfaceSupportsRuntimeIntent(
      context.view,
      context.surface,
      context.surfaces ?? [],
      intent,
    )
  ) {
    return '';
  }
  const operation = (context.operations ?? []).find(
    (binding) => binding.intent === intent,
  );
  // LINE-HOST-1: the hours a removed line takes out of its record's total.
  const leaving =
    operation && intent === 'archive'
      ? lineRemovalWords(context.view, record)
      : null;
  return operation
    ? `${leaving ? `<p class="hint" data-line-hours-leaving>${escapeHtml(leaving)}</p>` : ''}<form class="lifecycle-action" method="post" action="${escapeHtml(surfaceHref(context.surface, record.recordId, record.archived, context))}"><input type="hidden" name="operationId" value="${escapeHtml(operation.operationId)}"><input type="hidden" name="idempotencyKey" value="${randomUUID()}"><input type="hidden" name="recordId" value="${escapeHtml(record.recordId)}"><input type="hidden" name="expectedRevision" value="${record.revision}"><button class="secondary-action" type="submit" data-action-id="${escapeHtml(operation.operationId)}">${escapeHtml(operation.label)}</button></form>`
    : '';
}

function renderLifecycleOverflow(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
  extra = '',
  look: PageLook | null = null,
): string {
  const own = renderLifecycleForm(context, record);
  const lifecycleForm = look?.offer('archive', own) ?? own;
  const moved = look?.menu ?? '';
  return lifecycleForm || extra || moved
    ? `<details class="action-overflow"><summary aria-label="More actions">…</summary><div class="action-overflow__menu">${moved}${lifecycleForm}${mergeLink(context, record)}${extra}</div></details>`
    : '';
}

/** MERGE-RECORDS-1: beside Archive, for a record type a person can edit. */
function mergeLink(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
): string {
  // LINE-HOST-1: a line is not merged; its record is.
  return !record.archived &&
    !isRecordLine(context.view, record.entityId) &&
    surfaceSupportsRuntimeIntent(
      context.view,
      context.surface,
      context.surfaces ?? [],
      'archive',
    )
    ? `<a class="secondary-action" data-merge-duplicate href="${escapeHtml(recordMergeHref({ entityId: record.entityId, duplicateId: record.recordId }))}">Merge duplicate</a>`
    : '';
}

/**
 * A record's identity, activity and revision (LOOK-1 round 3): reachable in
 * its "…" or Record actions menu, never on the page by default.
 */
function recordTechnicalDetails(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
): string {
  const full =
    context.surface.composition?.presentation?.technicalDetails ===
    'progressive';
  return `<div class="record-technical" data-record-id="${escapeHtml(record.recordId)}"><p class="eyebrow">Technical details</p><dl class="record-fields"><div><dt>Record</dt><dd>${full ? escapeHtml(record.recordId) : `<code>${escapeHtml(shortIdentity(record.recordId))}</code>`}</dd></div><div><dt>${full ? 'Activity' : 'State'}</dt><dd>${record.archived ? 'Archived' : 'Active'}</dd></div><div><dt>Revision</dt><dd>${String(record.revision)}</dd></div></dl></div>`;
}

/** Whether a record page keeps its technical details in its menu. */
function technicalInMenu(context: SurfaceComponentContext): boolean {
  return (
    context.surface.surfaceRole === 'record' &&
    (context.surface.composition?.presentation?.technicalDetails ===
      'progressive' ||
      hasSurfaceSlot(context, 'titleStatus'))
  );
}

function dataDiagnostic(
  code: Extract<SurfaceDataRenderState, { status: 'DIAGNOSTIC' }>['code'],
): string {
  return diagnostic({ code });
}

function fieldLabel(
  fieldId: string,
  entityId: string,
  surface?: CompiledSurfaceDefinition,
): string {
  const column = surface?.list?.columns.find(
    (entry) => entry.field === fieldId,
  );
  if (column) return column.label;
  const local = fieldId.slice(fieldId.lastIndexOf('.') + 1);
  const entityPrefix = entityId.slice(entityId.lastIndexOf('.') + 1);
  const withoutEntity =
    entityPrefix.length > 0 && local.startsWith(`${entityPrefix}_`)
      ? local.slice(entityPrefix.length + 1)
      : local;
  const declared = surface?.fields?.find((field) => field.fieldId === fieldId);
  const money =
    declared?.kind === 'moneyFieldType' ||
    declared?.logical?.logicalType === 'money' ||
    declared?.logical?.logicalType === 'currencyCode' ||
    declared?.logical?.currency !== undefined;
  return identifierLabel(withoutEntity.replace(/_id$/u, ''), money);
}

const BUSINESS_ACRONYMS: Readonly<Record<string, string>> = Object.freeze({
  api: 'API',
  erp: 'ERP',
  id: 'ID',
  sku: 'SKU',
  uom: 'UOM',
  url: 'URL',
});

function identifierLabel(value: string, currencyField: boolean): string {
  const words = value
    .trim()
    .replaceAll(/[^A-Za-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  if (words.length === 0) return 'Record';
  // A trailing currency code reads as lists present it -- "Price (CAD)" --
  // not as a lower-case word.
  const last = words.at(-1)!;
  const suffix =
    currencyField && words.length > 1 && isCurrencyCodeWord(last)
      ? ` (${last.toUpperCase()})`
      : '';
  if (suffix) words.pop();
  return (
    words
      .map((word, index) => {
        const acronym = BUSINESS_ACRONYMS[word];
        if (acronym) return acronym;
        return index === 0
          ? word.slice(0, 1).toUpperCase() + word.slice(1)
          : word;
      })
      .join(' ') + suffix
  );
}

// Only the currencies the platform can store read as a code: an Intl-wide set
// would turn "cost_per_cup" into "Cost per (CUP)" or "fee_all" into "(ALL)".
const CURRENCY_CODE_WORDS: ReadonlySet<string> = new Set(
  STORED_CURRENCY_CODES.map((code) => code.toLowerCase()),
);
function isCurrencyCodeWord(word: string): boolean {
  return CURRENCY_CODE_WORDS.has(word);
}

function slotPanel(
  context: SurfaceComponentContext,
  html: string,
  className: string,
): string {
  if (surfaceSlotClassName(context.surface, context.slot) !== className) {
    throw new TypeError('surface slot class does not match its registry key');
  }
  return html;
}

/** The refused move's sentence as text, never markup; the code is the reference. */
export function moveRefusalHtml({ refusal }: SurfaceMoveRefusal): string {
  return `<section class="operation-feedback" role="alert" data-move-refusal><p data-move-refusal-sentence>${escapeHtml(refusal.message)}</p><p class="message-reference" data-message-reference>Reference: <code>${escapeHtml(refusal.code)}</code></p></section>`;
}

function feedbackHtml(
  feedback: SurfaceOperationFeedback | null | undefined,
): string {
  if (feedback && 'validation' in feedback) {
    return `<section class="operation-feedback" role="alert" id="${validationMessageId}" data-form-validation-refusal>${escapeHtml(feedback.validation.message)}</section>`;
  }
  if (feedback && 'refusal' in feedback) return moveRefusalHtml(feedback);
  return feedback
    ? `<section class="operation-feedback" role="status" data-operation-intent="${feedback.intent}" data-trust-linked="${String(feedback.trustLinked)}"><strong>${escapeHtml(feedback.label)} ${feedback.press.takenBack ? 'was done before, and taken back since' : feedback.press.nothingDrafted ? 'finished: nothing new was drafted' : 'complete'}.</strong> The saved record is reflected below${feedback.trustLinked ? ' and its trust evidence is linked' : ''}.${pressNotesHtml(feedback.press)}</section>`
    : '';
}

function emptyCreateLink(create: {
  readonly href: string;
  readonly label: string;
}): string {
  return `<a class="primary-action" data-empty-create href="${escapeHtml(create.href)}">New ${escapeHtml(create.label.toLowerCase())}</a>`;
}

function narrowedListBody(unfilteredHref: string | undefined): string {
  const next = unfilteredHref
    ? `<a href="${escapeHtml(unfilteredHref)}">Show all records</a>`
    : 'Try another search.';
  return `<h3>No records match this view.</h3><p>${next}</p>`;
}

function emptyListBody(create: DeclaredListRenderInput['createLink']): string {
  return `<h3>No records yet</h3>${create ? `<p>Start the first one now.</p>${emptyCreateLink(create)}` : ''}`;
}

function emptyDataPanel(
  create?: { readonly href: string; readonly label: string } | null,
): string {
  return `<section class="panel data-empty" data-data-state="empty"><h2>No records yet</h2><p class="lede">This view has no visible records for the current tenant, environment, and principal.</p>${create ? emptyCreateLink(create) : ''}</section>`;
}

function recordFrom(
  data: SurfaceDataRenderState | undefined,
): SemanticRecordDto | null {
  return data?.status === 'READY' ? (data.records[0] ?? null) : null;
}

function relatedSurface(
  context: SurfaceComponentContext,
  role: CompiledSurfaceDefinition['surfaceRole'],
): CompiledSurfaceDefinition | undefined {
  const related = findRelatedSurface(
    context.view,
    context.surface,
    context.surfaces ?? [],
    role,
  );
  if (!related || role !== 'form') return related;
  return surfaceSupportsRuntimeIntent(
    context.view,
    related,
    context.surfaces ?? [],
    'create',
  ) ||
    surfaceSupportsRuntimeIntent(
      context.view,
      related,
      context.surfaces ?? [],
      'update',
    )
    ? related
    : undefined;
}

/**
 * A current-record affordance is a view of the compiled operation predicate,
 * never a second state rule. The interpreter remains authoritative over create
 * candidates and both update images; this only prevents offering a control the
 * current image already proves cannot execute. Unsupported predicates fail
 * closed for the same reason command rendering does.
 */
function operationForIntent(
  context: SurfaceComponentContext,
  intent: SurfaceOperationIntent,
): CompiledSurfaceOperationBinding | undefined {
  return (context.operations ?? []).find(
    (binding) => binding.intent === intent,
  );
}

function operationAvailableForRecord(
  operation: CompiledSurfaceOperationBinding,
  record: SemanticRecordDto | null,
): boolean {
  return (
    record === null ||
    evaluateRegisteredOperationPrecondition(
      operation.precondition,
      record.values,
    ).outcome === 'holds'
  );
}

export function findRelatedSurface(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  role: CompiledSurfaceDefinition['surfaceRole'],
): CompiledSurfaceDefinition | undefined {
  const entityId = surfaceSourceEntityId(view, surface);
  if (entityId === null) return undefined;
  const matches = (candidate: CompiledSurfaceDefinition) =>
    candidate.lifecycle === 'active' &&
    candidate.surfaceRole === role &&
    surfaceSourceEntityId(view, candidate) === entityId;
  if (role !== 'list') return surfaces.find(matches);
  // A worklist may list the same records beside the entity's own List; the
  // way back to "the list" is the one that owns the entity's Record.
  const candidates = surfaces.filter(matches);
  if (candidates.length > 1) {
    const owners = recordWorkspaceOwners(view, surfaces, entityId);
    return (
      candidates.find((candidate) => owners.has(candidate.surfaceId)) ??
      candidates[0]
    );
  }
  return candidates[0];
}

/**
 * The workspaces that own an entity's active Record surfaces. When more than
 * one List reads an entity -- a worklist beside the entity's own List -- the
 * List named here is the one that stands for the entity: the picker authority,
 * the breadcrumb and the navigation destination of its records.
 */
export function recordWorkspaceOwners(
  view: RuntimeViewContract.RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  entityId: string,
): ReadonlySet<string> {
  return new Set(
    surfaces.flatMap((candidate) => {
      if (
        candidate.lifecycle !== 'active' ||
        candidate.surfaceRole !== 'record' ||
        !candidate.workspace?.ownerSurfaceId
      )
        return [];
      return surfaceSourceEntityId(view, candidate) === entityId
        ? [candidate.workspace.ownerSurfaceId]
        : [];
    }),
  );
}

function slotRegistrationSupportsIntent(
  surface: CompiledSurfaceDefinition,
  slot: CompiledSurfaceSlot,
  intent: SurfaceOperationIntent,
): boolean {
  const role =
    surface.archetype === 'board' && surface.board
      ? 'board'
      : surface.surfaceRole;
  if (role !== 'board' && role !== 'form' && role !== 'record') return false;
  const registration = surfaceSlotRegistry[`${surface.archetype}:${slot.slot}`];
  return registration?.mutationIntents?.[role]?.includes(intent) ?? false;
}

export function surfaceHref(
  surface: CompiledSurfaceDefinition,
  recordId?: string,
  includeArchived = false,
  linkContext?: Pick<
    SurfaceComponentContext,
    'legalEntitySelection' | 'view' | 'workingCompany'
  >,
): string {
  const parameters = new URLSearchParams({ surface: surface.surfaceId });
  if (recordId) parameters.set('record', recordId);
  if (includeArchived) parameters.set('archived', 'yes');
  appendLegalEntitySelection(parameters, surface, linkContext);
  if (
    (surface.surfaceRole === 'form' || surface.recordImport) &&
    linkContext?.workingCompany &&
    !linkContext.legalEntitySelection?.length
  ) {
    const { parameterId, recordId: companyId } = linkContext.workingCompany;
    parameters.set(parameterId, companyId);
  }
  return `/?${parameters.toString()}`;
}

function appendLegalEntitySelection(
  parameters: URLSearchParams,
  surface: CompiledSurfaceDefinition,
  linkContext:
    Pick<SurfaceComponentContext, 'legalEntitySelection' | 'view'> | undefined,
): void {
  const selection = linkContext?.legalEntitySelection ?? [];
  if (!linkContext || selection.length === 0) return;
  const scope = readCompiledSurfaceDataBinding(linkContext.view, surface).query
    .legalEntityScope;
  if (!scope) return;
  const parameterId = scope.operand.parameterId;
  if (scope.cardinality === 'exactlyOne') {
    parameters.set(parameterId, selection[0]!);
    return;
  }
  for (const legalEntityId of selection) {
    parameters.append(parameterId, legalEntityId);
  }
}

export function entityLabel(surface: CompiledSurfaceDefinition): string {
  return surface.label.replace(/\s+(?:detail|form|list)$/i, '');
}

function surfaceEntityId(context: SurfaceComponentContext): string {
  return readCompiledSurfaceDataBinding(context.view, context.surface).query
    .sourceEntityId;
}

function hasSurfaceSlot(
  context: SurfaceComponentContext,
  slot: string,
): boolean {
  return context.surface.slots.some((candidate) => candidate.slot === slot);
}

function hasNamedSlot(
  surface: CompiledSurfaceDefinition,
  slot: string,
): boolean {
  return surface.slots.some((candidate) => candidate.slot === slot);
}

function bulkSelectionFormId(surface: CompiledSurfaceDefinition): string {
  return `bulk-selection-${surface.surfaceId}`;
}

function selectionCell(
  formId: string,
  record: SemanticRecordDto,
  recordLabel: string,
  title: string,
): string {
  const label = `Select ${recordLabel} ${title}`;
  return `<td class="selection-cell" data-column-label="Select"><label class="record-selector"><span class="sr-only">${escapeHtml(label)}</span><input aria-label="${escapeHtml(label)}" class="record-selector__input" form="${escapeHtml(formId)}" name="recordId" type="checkbox" value="${escapeHtml(record.recordId)}"></label></td>`;
}

function declaredStatusRoles(surface: CompiledSurfaceDefinition): string {
  return surface.statusRoles
    .map(
      (role) =>
        `<span class="status-pill" data-status-role="${escapeHtml(role)}">${escapeHtml(role)}</span>`,
    )
    .join('');
}

/**
 * Above this many options an enum renders as a `datalist`-backed input rather
 * than a `select`. A short closed list is faster to operate as a menu; a long
 * one is faster to type into, and `datalist` gives that typeahead with **no
 * script at all** -- which is the whole reason it is the carrier here.
 * ADR-0036 §2 authorises exactly four client behaviours and a scripted combobox
 * is none of them, so the choice was between a native control and nothing.
 */
const ENUM_SELECT_MAXIMUM_OPTIONS = 5;

/**
 * The compiled surface says what a field IS; this decides what it looks like.
 *
 * When the manifest carries no per-field kinds -- every profile version before
 * the unadopted v2, which is every recorded release today -- every field falls
 * back to the bare text box that was here before. **That fallback exists only
 * for manifests BELOW the field-capability floor.** It is not a compatibility
 * guarantee and nothing may be argued from it: a manifest that carries `fields`
 * declares surface-manifest capability version 3, and a reader without field
 * support must refuse it rather than fall back to this branch.
 *
 * This paragraph previously said the fallback was why `minimumVersion` did not
 * have to move. It has moved. The version is what prevents an unaware reader
 * from serving a field-bearing manifest; the fallback only serves the older
 * ones.
 *
 * What this does NOT do is decide how the form BEHAVES. Required-ness, inline
 * validation, chunking and string-to-typed normalisation are `U7`'s.
 *
 * **The line between the two moved once, under review, and the correction is
 * worth keeping.** Choosing a control that cannot express a field's declared
 * domain is not deferring to `U7`; it is destroying the value before `U7` can
 * see it. So a control here must admit everything the declaration admits, and
 * where no native control does, the carrier stays lossless and the refusal is
 * named rather than absorbed.
 */
/**
 * The string-only form wire's closed empty-control vocabulary. Exporting the
 * prefix from the renderer keeps the HTML name and the submission reader on
 * one spelling; the reader still validates every posted value at runtime.
 */
export const FORM_EMPTY_INTENT_PREFIX = 'empty:';
/** SCREENS-UPGRADE-1: the only fields a row's save carries, and its List. */
export const ROW_FIELDS = 'rowFields';
export const ROW_LIST = 'rowList';

/**
 * FORMS-UX-1 slice 5: the end of a record form. Save is the one primary action
 * and Cancel is the way out -- back to the record when editing, to the list
 * when creating. The command-bar slot owns them (a surface without the slot
 * gets no write control) and the stylesheet seats the bar after the fields,
 * sticky on a phone. Without script the button simply submits; the form's own
 * script (surface-client.ts) adds "Saving…", Ctrl/Cmd+Enter and the
 * unsaved-changes prompt on top.
 */
/** A document out of its editable stages offers no Edit on its row either. */
function editableNow(
  context: SurfaceComponentContext,
  page: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
): boolean {
  const editor = page.documentEditor;
  if (!editor?.stateFieldId) return true;
  const state = record.values[editor.stateFieldId];
  return (
    state === undefined ||
    editor.editableStateIds?.some((one) => one === state) === true
  );
}

function renderFormActions(
  context: SurfaceComponentContext,
  record: SemanticRecordDto | null,
  /** LEARN-1 S2: the form's operation, the tour anchor of its Save. */
  operationId?: string,
): string {
  const detail = record ? relatedSurface(context, 'record') : undefined;
  const list = relatedSurface(context, 'list');
  const cancel = detail
    ? surfaceHref(detail, record!.recordId, record!.archived, context)
    : list
      ? surfaceHref(list, undefined, false, context)
      : undefined;
  // They leave for the record's page; the browser asks before typed values go.
  const asked =
    context.data?.status === 'READY' ? context.data.formButtons : undefined;
  const menu =
    detail && cancel && asked?.length
      ? rowButtonsHtml(
          detail,
          record!,
          asked.map((button) => ({ ...button, as: 'menu' as const })),
          cancel,
          null,
          'this record',
        )
      : '';
  return `<div class="command-bar" aria-label="Record commands"><button type="submit" form="surface-record-form" class="primary-action" data-record-form-save${operationId ? ` data-action-id="${escapeHtml(operationId)}"` : ''}>Save</button>${cancel ? `<a class="secondary-action" data-form-cancel href="${escapeHtml(cancel)}">Cancel</a>` : ''}${menu}<span class="command-bar__status" role="status" data-form-status></span></div>`;
}

interface RenderedFormFields {
  readonly html: string;
  /** "* required" legend, present only when a required mark is drawn. */
  readonly legend: string;
  /** The error summary, present only after a refused save. */
  readonly summary: string;
  /** FILL-FROM-FILE-2: the inputs marked `data-fillable`, in form order. */
  readonly fillable: readonly string[];
}

/** What a record form calls each of its fields: a layout's own word first. */
export function formFieldLabels(
  view: SurfaceComponentContext['view'],
  surface: CompiledSurfaceDefinition,
  surfaces: readonly CompiledSurfaceDefinition[],
  mode: 'create' | 'edit',
): (fieldId: string) => string {
  const labels: Map<string, string> = new Map();
  const put = (fieldId: string, label: string | undefined) => {
    if (label && !labels.has(fieldId)) labels.set(fieldId, label);
  };
  for (const section of surface.layouts?.find((l) => l.body.mode === mode)?.body
    .sections ?? [])
    for (const field of section.fields) put(field.id, field.label.text);
  for (const field of surface.form?.fields ?? [])
    put(String(field.fieldId), field.label);
  for (const column of findRelatedSurface(view, surface, surfaces, 'record')
    ?.composition?.fields ?? [])
    if (column.format === 'money') put(String(column.field), column.label);
  return (fieldId) =>
    labels.get(fieldId) ??
    fieldLabel(fieldId, surfaceSourceEntityId(view, surface) ?? '', surface);
}

function renderFormFields(
  context: SurfaceComponentContext,
  operation: CompiledSurfaceOperationBinding,
  record: SemanticRecordDto | null,
): RenderedFormFields {
  const { surface } = context;
  const labelOf = formFieldLabels(
    context.view,
    surface,
    context.surfaces ?? [],
    record ? 'edit' : 'create',
  );
  // FILL-FROM-FILE-2: the same function the fill route admits by.
  const fillableIds = fillableFieldIds(
    context.view,
    surface,
    operation,
    record ? 'edit' : 'create',
    labelOf,
  );
  const fillable = new Set(fillableIds);
  const numberField = unitNumberField(context.view, surfaceEntityId(context));
  const fieldsById = new Map(
    (surface.fields ?? []).map((field) => [field.fieldId, field]),
  );
  const inputFieldsById = new Map(
    (operation.inputFields ?? []).map((field) => [field.fieldId, field]),
  );
  const presentation = new Map(
    (surface.form?.fields ?? []).map((field) => [String(field.fieldId), field]),
  );
  const validation =
    context.feedback && 'validation' in context.feedback
      ? context.feedback.validation
      : null;
  const moved =
    record && context.data?.status === 'READY'
      ? context.data.proposedDates
      : undefined;
  const invalid = new Set(validation?.fieldIds ?? []);
  const more: string[] = [];
  const moreLabels: string[] = [];
  let anyRequired = false;
  const problems: { readonly domId: string; readonly message: string }[] = [];
  const layout = surface.layouts?.find(
    (l) => l.body.mode === (record ? 'edit' : 'create'),
  )?.body;
  const labels = new Map(
    layout?.sections.flatMap((s) =>
      s.fields.map((f) => [f.id, f.label.text] as const),
    ),
  );
  const bound = new Map(
    layout && !record && context.relationPickers?.status === 'ready'
      ? context.relationPickers.pickers.map(
          (picker) =>
            [
              picker.relationId,
              renderRelationPicker(
                context,
                picker,
                labels.get(picker.relationId),
              ).replace(
                '<div class="form-field',
                `<div${formLook(context, record)?.fieldMarks(picker.relationId) ?? ''} class="form-field`,
              ),
            ] as const,
        )
      : [],
  );
  const look = formLook(context, record);
  const first = formFieldIds(surface)
    .filter(
      (fieldId) =>
        operation.inputFields === null || inputFieldsById.has(fieldId),
    )
    .map((fieldId, index) => {
      const declared = presentation.get(fieldId);
      const label = labelOf(fieldId);
      const value =
        validation && Object.hasOwn(validation.proposedValues, fieldId)
          ? validation.proposedValues[fieldId]
          : (moved?.values[fieldId] ?? record?.values[fieldId]);
      const field = fieldsById.get(fieldId);
      const inputField = inputFieldsById.get(fieldId);
      // A stored decimal is shown in canonical spelling -- `12.5`, not
      // `12.500000000000000000` -- as the draft editor shows it: the same
      // exact value, in the one spelling the write path admits, so a form
      // saved without touching it is not refused (REPLENISHMENT: an item's
      // prices beside its new levels).
      const kind = field?.kind ?? inputField?.kind;
      const shown =
        kind !== undefined &&
        STORED_DECIMAL_KINDS.has(kind) &&
        typeof value === 'string'
          ? canonicalStoredDecimal(value)
          : value;
      // FORMS-UX-1 slice 1: every field has an id, a hint line and an error
      // line the control points at. The hint's text is the field definition's
      // `help`, which the canonical model does not carry yet (owed).
      const domId = `form-field-${String(index)}`;
      const hint =
        fieldHint(declared) ??
        (fieldId === numberField ? unitNumberNote(label) : undefined) ??
        startsAsNote(context.view, fieldId);
      const hintId = `${domId}-hint`;
      const errorId = `${domId}-error`;
      const refused = invalid.has(fieldId);
      // Slice 4: a blank required field says what to do, in plain words; any
      // other refusal shows the one message the server gave for the rule.
      const inline = refused
        ? inputField?.required && isBlankValue(value)
          ? `Enter a value for ${label}.`
          : (validation?.message ?? `Check ${label}.`)
        : null;
      if (inline !== null) problems.push({ domId, message: inline });
      const describedBy = [
        inline === null ? '' : errorId,
        hint ? hintId : '',
        refused ? validationMessageId : '',
      ]
        .filter(Boolean)
        .join(' ');
      const choices = context.formReferences?.[fieldId];
      const dateTime = dateTimeBindings(
        context.view.projections.surface.payload,
      ).get(fieldId);
      // What the record holds, not what a refused save proposed.
      const stored = record?.values[fieldId];
      const meaning = inputField
        ? blankMeans(
            inputField,
            stored,
            record !== null,
            storedValueHidden(field, inputField, stored, {
              dateTime: dateTime !== undefined,
              reference: choices?.status === 'ready',
            }),
          )
        : null;
      const control = dateTime
        ? {
            html: renderDateTimeEntry(
              dateTime,
              `value:${escapeHtml(fieldId)}`,
              value,
              `${refused ? ' aria-invalid="true"' : ''}${describedBy ? ` aria-describedby="${describedBy}"` : ''}`,
              context.workingCompany?.recordId,
            ),
            storedValueUnavailable: value === stored && meaning === 'choose',
          }
        : choices?.status === 'ready'
          ? renderFormReferenceControl(
              choices.options,
              fieldId,
              value,
              describedBy,
              refused,
            )
          : renderFormControl(field, inputField, fieldId, index, shown, {
              // Required means not blank (UX-FORM-QUIET); a record that never
              // held one, or whose value cannot be shown, still saves.
              attributes: `${invalid.has(fieldId) ? ' aria-invalid="true"' : ''}${(!record || meaning === 'emptyText') && nativeRequiredAdmissible(field, inputField) ? ' required' : ''}`,
              ...(describedBy ? { describedBy } : {}),
            });
      const emptyIntent = renderEmptyIntentControl(
        inputField,
        fieldId,
        label,
        meaning,
      );
      const unavailableValue = control.storedValueUnavailable
        ? renderUnavailableStoredValue(fieldId, index, inputField, value)
        : '';
      // The document editor's required marker, drawn by the stylesheet with
      // empty alternative text: the native attribute names it to assistive
      // technology, and the label's text stays the field's name.
      if (inputField?.required) anyRequired = true;
      const marker = inputField?.required
        ? '<span class="form-field__required" aria-hidden="true"></span>'
        : '';
      const hintHtml = hint
        ? `<p class="form-field__hint" id="${hintId}" data-field-hint>${escapeHtml(hint)}</p>`
        : '';
      const errorHtml =
        inline === null
          ? ''
          : `<p class="field-error" id="${errorId}" data-field-error><span class="sr-only">Error: </span>${escapeHtml(inline)}</p>`;
      // SCREENS-UPGRADE-1: which answers of which field this one waits for.
      const waits = layout?.showWhen?.find((rule) => rule.field === fieldId);
      const waiting =
        waits && !refused
          ? ` data-show-when="value:${escapeHtml(waits.on)}" data-show-values="${escapeHtml(JSON.stringify(waits.values))}"`
          : '';
      // SCREENS-UPGRADE-1: greyed out, a field keeps what it holds and is
      // sent as it is; the reason stands under it.
      const off = refused ? undefined : look?.greyedOut(fieldId);
      const tone = look?.tone('field', fieldId);
      const controlHtml =
        off === undefined
          ? control.html
          : `<span class="field-off" inert>${control.html}</span><span class="sr-only">${escapeHtml(typeof shown === 'string' ? shown : '')}</span>`;
      const offHtml =
        off === undefined
          ? ''
          : `<p class="form-field__hint" data-field-off>Greyed out: ${escapeHtml(off)}</p>`;
      const html = `<div class="form-field" id="${domId}"${look?.fieldMarks(fieldId) ?? ''}${waiting}${fillable.has(fieldId) ? ` data-fillable="${escapeHtml(fieldId)}"` : ''}><label><span>${escapeHtml(label)}${marker}${tone ? partTonePill(tone) : ''}</span>${controlHtml}</label>${offHtml}${hintHtml}${record ? '' : leaveEmptyBox(context.view, fieldId, label, { checked: wasLeftEmpty(context, fieldId) })}${errorHtml}${unavailableValue}${off === undefined || meaning !== 'choose' ? emptyIntent : renderEmptyIntentControl(inputField, fieldId, label, 'nothing')}</div>`;
      if (layout) {
        bound.set(fieldId, html);
        return '';
      }
      if (declared?.disclosure !== 'more') return html;
      more.push(html);
      moreLabels.push(escapeHtml(label));
      return '';
    })
    .join('');
  const legend = anyRequired
    ? '<p class="form-legend" data-form-required-legend>* Required</p>'
    : '';
  const summary =
    problems.length === 0
      ? ''
      : `<div class="error-summary" tabindex="-1" role="group" aria-labelledby="form-error-summary-title" data-form-error-summary><h2 id="form-error-summary-title">There is a problem</h2><ul>${problems
          .map(
            (problem) =>
              `<li><a href="#${problem.domId}">${escapeHtml(problem.message)}</a></li>`,
          )
          .join('')}</ul></div>`;
  if (layout)
    return {
      html: layout.sections
        .map((s, index) =>
          renderLayoutSection(
            s,
            (f) => bound.get(f.id),
            escapeHtml,
            'form',
            '',
            formSectionDomId(index),
          ),
        )
        .join('')
        // One section named as the panel around it is not named twice.
        .replace(
          layout.sections.length === 1 &&
            layout.sections[0]!.label.text === 'Details'
            ? '<legend>'
            : /^$/u,
          (found) => (found ? '<legend class="sr-only">' : found),
        ),
      legend,
      summary,
      fillable: fillableIds,
    };
  const showMore = [...invalid].some(
    (fieldId) => presentation.get(fieldId)?.disclosure === 'more',
  );
  return {
    html: more.length
      ? `${first}<details class="draft-more form-field--wide"${showMore ? ' open' : ''}><summary>More details <span class="draft-more__names">${moreLabels.join(', ')}</span></summary><div class="form-fields">${more.join('')}</div></details>`
      : first,
    legend,
    summary,
    fillable: fillableIds,
  };
}

/** The field definition's optional help line; none exists in the model yet. */
function fieldHint(declared: unknown): string | undefined {
  const help =
    typeof declared === 'object' && declared !== null && 'help' in declared
      ? declared.help
      : undefined;
  return typeof help === 'string' && help.trim() !== '' ? help : undefined;
}

function isBlankValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  );
}

/**
 * A reference field as a choice of the records its declared list returned,
 * shown by label and submitted as the record id the field already admits. A
 * stored id the list did not return stays selectable, so an update that does
 * not touch it never drops it.
 */
function renderFormReferenceControl(
  options: readonly SurfaceRelationPickerOption[],
  fieldId: string,
  value: unknown,
  describedBy = '',
  refused = false,
): RenderedFormControl {
  const current = typeof value === 'string' ? value : '';
  const offered =
    current !== '' && !options.some((option) => option.recordId === current)
      ? [
          ...options,
          {
            label: `Unavailable (${shortIdentity(current)})`,
            recordId: current,
          },
        ]
      : options;
  return {
    html: `<select name="value:${escapeHtml(fieldId)}" data-field-kind="textFieldType" data-form-reference="${escapeHtml(fieldId)}"${refused ? ' aria-invalid="true"' : ''}${describedBy ? ` aria-describedby="${describedBy}"` : ''} autocomplete="off"><option value=""${current === '' ? ' selected' : ''}>None</option>${offered
      .map(
        (option) =>
          `<option value="${escapeHtml(option.recordId)}"${option.recordId === current ? ' selected' : ''}>${escapeHtml(option.label)}</option>`,
      )
      .join('')}</select>`,
    storedValueUnavailable: false,
  };
}

/**
 * A blank control never has to guess between three different mutations.
 *
 * - `nothing` omits the field (create: no value stated; update: leave alone),
 * - `clear` emits JSON null, and
 * - `emptyText` emits the real text value `""`.
 *
 * It is platform behaviour, not a second control beside every field, and it
 * travels hidden. What a blank means follows from what the box showed
 * (owner, 2026-12-26): a box that showed a value and comes back blank was
 * emptied, so an optional value is cleared and a required text is refused by
 * name. A box that had nothing to show says nothing. Only a stored value the
 * control could not show keeps the visible choice, still defaulting to
 * `nothing`: a person cannot have emptied what they never saw there.
 */
function blankMeans(
  field: CompiledSurfaceInputField,
  stored: unknown,
  updating: boolean,
  storedValueUnavailable: boolean,
): 'choose' | 'clear' | 'emptyText' | 'nothing' | null {
  const text = field.kind === 'textFieldType';
  const held =
    updating && stored !== null && stored !== undefined && stored !== '';
  if (field.required)
    return !updating
      ? null
      : text
        ? held && !storedValueUnavailable
          ? 'emptyText'
          : 'nothing'
        : storedValueUnavailable
          ? 'nothing'
          : null;
  if (held) return storedValueUnavailable ? 'choose' : 'clear';
  return updating && text && stored === '' ? 'emptyText' : 'nothing';
}

function renderEmptyIntentControl(
  field: CompiledSurfaceInputField | undefined,
  fieldId: string,
  fieldLabelText: string,
  meaning: ReturnType<typeof blankMeans>,
): string {
  if (!field || meaning === null) return '';
  const name = `${FORM_EMPTY_INTENT_PREFIX}${escapeHtml(fieldId)}`;
  if (meaning !== 'choose')
    return `<input type="hidden" name="${name}" value="${meaning}" ${field.required && field.kind !== 'textFieldType' ? 'data-preserve-unavailable-for' : 'data-empty-intent-for'}="${escapeHtml(fieldId)}">`;
  return `<details class="form-empty-intent"><summary>Clear</summary><label><span>When ${escapeHtml(fieldLabelText)} is blank</span><select name="${name}" data-empty-intent-for="${escapeHtml(fieldId)}" autocomplete="off"><option value="nothing" selected>Leave unchanged</option><option value="clear">Clear stored value</option></select></label></details>`;
}

/**
 * The kinds whose one native control can carry `required` without changing
 * what it submits: a choice, a checkbox, an address group or a split
 * date-time keeps its existing refusal path instead.
 */
function nativeRequiredAdmissible(
  field: CompiledSurfaceField | undefined,
  inputField: CompiledSurfaceInputField | undefined,
): boolean {
  if (inputField?.required !== true || field?.logical?.currencyCodes)
    return false;
  return NATIVE_REQUIRED_KINDS.has(field?.kind ?? inputField.kind);
}

const NATIVE_REQUIRED_KINDS: ReadonlySet<string> = new Set([
  'textFieldType',
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
  'dateFieldType',
  'timeFieldType',
]);

export interface RenderedFormControl {
  readonly html: string;
  /** The browser will sanitize or de-select this stored value to blank. */
  readonly storedValueUnavailable: boolean;
}

/**
 * The typed control for one field. `control.name` and `control.attributes` let a
 * caller with its own submission naming -- the draft document editor -- reuse
 * the same typed rendering and stored-value preservation instead of keeping a
 * separate text-only renderer. Both default to the record form's own shape.
 */
export function renderFormControl(
  field: CompiledSurfaceField | undefined,
  inputField: CompiledSurfaceInputField | undefined,
  fieldId: string,
  index: number,
  value: unknown,
  control: {
    readonly name?: string;
    readonly attributes?: string;
    readonly describedBy?: string;
    /**
     * CUSTOMIZE-6: the values a money field's stored currency is read from
     * -- the record itself, and a line's header -- so the suffix names it.
     */
    readonly currencyRecord?: {
      readonly values: Readonly<Record<string, unknown>>;
    };
    readonly currencyHeader?: {
      readonly values: Readonly<Record<string, unknown>>;
    };
  } = {},
): RenderedFormControl {
  const name =
    control.name === undefined
      ? `value:${escapeHtml(fieldId)}`
      : escapeHtml(control.name);
  const extra = control.attributes ?? '';
  const storedValueUnavailable = storedValueHidden(field, inputField, value);
  // Make the unavailable state deterministic in the rendered HTML rather than
  // relying on each browser to sanitize the value after parsing the attribute.
  const renderedValue = storedValueUnavailable ? undefined : value;
  const descriptions = [
    storedValueUnavailable ? unavailableStoredValueId(index) : undefined,
    control.describedBy,
  ].filter(Boolean);
  const describedBy = descriptions.length
    ? ` aria-describedby="${escapeHtml(descriptions.join(' '))}"`
    : '';
  if (!field) {
    return {
      html: `<input${describedBy}${extra} name="${name}" value="${renderInputValue(renderedValue)}" autocomplete="off">`,
      storedValueUnavailable,
    };
  }
  const current = renderInputValue(renderedValue);
  const kind = ` data-field-kind="${field.kind}"${describedBy}${extra}`;
  const logical = field.logical;
  const html = (() => {
    // CUSTOMIZE-6: paragraphs in a text area, a currency code from the codes
    // its money fields accept, and a scaled number with its currency or unit.
    if (logical?.logicalType === 'longText')
      // The newline after the start tag keeps a leading blank line: HTML
      // drops the first newline of a text area's content.
      return `<textarea${kind} name="${name}" rows="4" maxlength="${String(LONG_TEXT_MAXIMUM_LENGTH)}" data-logical-field="longText">\n${current}</textarea>`;
    if (logical?.currencyCodes)
      return renderEnumControl(
        (logical.currencyCodes ?? []).map((code) => ({
          label: code,
          optionId: code,
        })),
        name,
        kind,
        index,
        renderedValue,
      );
    if (logical?.scale !== undefined) {
      const step =
        logical.scale === 0 ? '1' : `0.${'0'.repeat(logical.scale - 1)}1`;
      const suffix = logicalSuffix(
        logical,
        control.currencyRecord,
        control.currencyHeader,
      );
      return `<input type="number" inputmode="decimal" step="${step}"${kind} name="${name}" value="${current}" autocomplete="off" data-logical-field="${logical.logicalType}">${suffix ? ` <span class="field-unit" data-field-unit>${escapeHtml(suffix)}</span>` : ''}`;
    }
    switch (field.kind) {
      case 'addressFieldType':
        return renderAddressField(name, renderedValue, kind);
      case 'enumFieldType':
        return renderEnumControl(
          field.options,
          name,
          kind,
          index,
          renderedValue,
        );
      case 'booleanFieldType':
        return renderBooleanControl(name, kind, renderedValue);
      case 'dateFieldType':
        // The only temporal kind a native control admits whole: `calendar` and
        // `timezoneSemantics` are single-valued in the canonical schema, and
        // `type="date"` emits exactly the `YYYY-MM-DD` the write path validates.
        return `<input type="date"${kind} name="${name}" value="${current}" autocomplete="off">`;
      case 'dateTimeFieldType':
        return renderDateTimeControl(field, name, kind, current);
      case 'timeFieldType':
        // Without a step a time input defaults to 60 seconds and silently REFUSES
        // `12:34:56`, which is the value the contract requires. The step comes from
        // the declared precision -- `1` second, `0.001` millisecond -- so the
        // control admits the declared domain and nothing wider.
        return `<input type="time" step="${field.temporal.precision === 'millisecond' ? '0.001' : '1'}"${kind} name="${name}" value="${current}" autocomplete="off">`;
      case 'integerFieldType':
        return `<input type="number" inputmode="numeric" step="1"${kind} name="${name}" value="${current}" autocomplete="off">`;
      case 'exactDecimalFieldType':
      case 'moneyFieldType':
      case 'quantityFieldType':
        // `step="any"` rather than a scale-derived step: the manifest carries the
        // kind, not the scale, and a guessed step REJECTS values the field admits.
        return `<input type="number" inputmode="decimal" step="any"${kind} name="${name}" value="${current}" autocomplete="off">`;
      case 'textFieldType':
        return `<input type="text"${kind} name="${name}" value="${current}" autocomplete="off">`;
    }
  })();
  return {
    html,
    storedValueUnavailable,
  };
}

/**
 * Profile v1 has no typed surface metadata, but the selected operation still
 * declares the provider-facing field kind. The fallback is a one-line text
 * input, so it is faithful only when that carrier and the input contract agree
 * on the stored value's runtime type and the browser will not sanitize it.
 */
function bareControlPreservesValue(
  field: CompiledSurfaceInputField,
  value: unknown,
): boolean {
  return field.kind === 'booleanFieldType'
    ? typeof value === 'boolean'
    : oneLineInputPreservesValue(value);
}

/** Whether the control for this field cannot show the value a record holds. */
function storedValueHidden(
  field: CompiledSurfaceField | undefined,
  inputField: CompiledSurfaceInputField | undefined,
  value: unknown,
  drawn: { readonly dateTime?: boolean; readonly reference?: boolean } = {},
): boolean {
  if (value === null || value === undefined) return false;
  if (drawn.dateTime) return !SavedDateTimeSchema.safeParse(value).success;
  if (drawn.reference) return typeof value !== 'string';
  return field
    ? !typedControlPreservesValue(field, value)
    : inputField
      ? !bareControlPreservesValue(inputField, value)
      : false;
}

/**
 * Whether the typed control's live IDL value can carry the stored value.
 *
 * This follows browser parsing, not provider admission. A value that the
 * provider no longer admits may still remain visible in a lossless text
 * carrier and will then refuse by name on submission; this classifier exists
 * for the sharper failure where the browser silently turns the stored value
 * into blank before the user touches it.
 */
function typedControlPreservesValue(
  field: CompiledSurfaceField,
  value: unknown,
): boolean {
  switch (field.kind) {
    case 'booleanFieldType':
      return typeof value === 'boolean';
    case 'enumFieldType':
      return (
        oneLineInputPreservesValue(value) &&
        (field.options.length > ENUM_SELECT_MAXIMUM_OPTIONS ||
          field.options.some((option) => option.optionId === value))
      );
    case 'dateFieldType':
      return typeof value === 'string' && nativeDateValue(value);
    case 'timeFieldType':
      return typeof value === 'string' && nativeTimeValue(value);
    case 'integerFieldType':
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      return typeof value === 'string' && nativeNumberValue(value);
    case 'addressFieldType':
      return (
        SavedAddressSchema.safeParse(value).success ||
        AddressInputSchema.safeParse(value).success
      );
    case 'textFieldType':
      // A text area carries paragraphs whole; a currency code only one it offers.
      if (field.logical?.logicalType === 'longText')
        return typeof value === 'string';
      if (field.logical?.currencyCodes)
        return (
          typeof value === 'string' &&
          (field.logical.currencyCodes ?? []).includes(value)
        );
      return oneLineInputPreservesValue(value);
    case 'dateTimeFieldType':
      return oneLineInputPreservesValue(value);
  }
}

function oneLineInputPreservesValue(value: unknown): value is string {
  return typeof value === 'string' && !/[\r\n]/u.test(value);
}

function nativeDateValue(value: string): boolean {
  const match = /^(\d{4,})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1]!;
}

function nativeTimeValue(value: string): boolean {
  const match = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?$/u.exec(value);
  return (
    match !== null &&
    Number(match[1]) < 24 &&
    Number(match[2]) < 60 &&
    (match[3] === undefined || Number(match[3]) < 60)
  );
}

function nativeNumberValue(value: string): boolean {
  return (
    /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(value) &&
    Number.isFinite(Number(value))
  );
}

function unavailableStoredValueId(index: number): string {
  return `surface-field-unavailable-${String(index)}`;
}

function renderUnavailableStoredValue(
  fieldId: string,
  index: number,
  inputField: CompiledSurfaceInputField | undefined,
  value: unknown,
): string {
  const encoded = escapeHtml(JSON.stringify(value) ?? String(value));
  const consequence =
    inputField && !inputField.required
      ? 'It will be left unchanged unless you choose a replacement or explicitly clear it.'
      : 'It will be left unchanged unless you enter a valid replacement.';
  return `<small id="${unavailableStoredValueId(index)}" class="form-unavailable-value" data-unavailable-value-for="${escapeHtml(fieldId)}"><strong>Stored value unavailable in this control:</strong> <code>${encoded}</code>. ${consequence}</small>`;
}

/**
 * No native control expresses a canonical date-time, so this refuses one by name
 * and keeps the carrier lossless.
 *
 * `datetime-local` is local time WITHOUT timezone information. A `utcInstant`
 * needs its trailing `Z` and an `offsetDateTime` needs a real `±HH:MM` the user
 * supplies; neither is expressible, and the control would additionally drop
 * seconds and milliseconds at its default 60-second step. Rendering it would
 * destroy the stored value on any edit -- silently, and before `U7` could
 * normalise anything.
 *
 * So the control is a text carrier, which round-trips the canonical string
 * exactly, and the refusal is DECLARED on the element: `data-refused-control`
 * names what was not offered and the declared domain says why. That is
 * ADR-0044's shape -- structural absence, declared and observable -- rather than
 * silent inability. It is deliberately not a message: `ux-grammar` closes
 * message placement over `page | slot` and reserves any field-level anchor for
 * `U7`, so inventing one here would coin the vocabulary that ADR forbids.
 */
function renderDateTimeControl(
  // Narrowed to the one branch that HAS a declared date-time domain. The wider
  // parameter compiled before the type discriminated on kind, and it is what let
  // the domain be optional here -- a control that could silently render without
  // the two facts it exists to declare.
  field: Extract<CompiledSurfaceField, { kind: 'dateTimeFieldType' }>,
  name: string,
  kind: string,
  current: string,
): string {
  const { precision, timezoneSemantics } = field.temporal;
  return `<input type="text"${kind} data-refused-control="datetime-local" data-timezone-semantics="${timezoneSemantics}" data-precision="${precision}" name="${name}" value="${current}" autocomplete="off">`;
}

/**
 * A boolean is a `select`, not a checkbox, and the reason is that a checkbox
 * cannot count to three.
 *
 * An optional boolean has three states -- `true`, `false`, and no value stated --
 * and a checkbox has two. The first cut of this rendered a checkbox beside a
 * hidden `value="false"`, which made `null`, absent and `false` render
 * identically AND post `"false"`, so editing an unrelated field on the same form
 * silently rewrote a stored `null` to `false`. That is information destroyed
 * upstream of normalisation, where `U7` cannot recover it.
 *
 * The blank option is the third state, and that is the whole of its job.
 *
 * It previously carried a second argument -- that an untouched field posts `""`
 * here exactly as a bare text box does, so old and new readers submit alike --
 * and the capability floor was said to depend on it. **That argument is
 * withdrawn.** Submission equivalence between readers is not a supported
 * invariant of this renderer and must not be relied on when changing a control
 * or allocating the next floor; surface-manifest version 3 is what keeps an
 * unaware reader away from a field-bearing manifest.
 *
 * The blank stays present even when the field is REQUIRED. A create form has no
 * value yet, and a two-option select would preselect `true` -- materializing a
 * default is the one thing this layer must never do. What `required` means for
 * submission is `U7`'s.
 */
function renderBooleanControl(
  name: string,
  kind: string,
  value: unknown,
): string {
  const option = (optionValue: string, label: string): string =>
    `<option value="${optionValue}"${value === (optionValue === 'true') && typeof value === 'boolean' ? ' selected' : ''}>${label}</option>`;
  return `<select${kind} name="${name}" autocomplete="off"><option value=""></option>${option('true', 'Yes')}${option('false', 'No')}</select>`;
}

export function renderEnumControl(
  options: readonly CompiledFieldOption[],
  name: string,
  kind: string,
  index: number,
  value: unknown,
): string {
  if (options.length <= ENUM_SELECT_MAXIMUM_OPTIONS) {
    // The blank option is not decoration. Without it a select silently posts
    // its first option for a field the record never had a value for, which is
    // materializing a default at the one layer that is supposed to carry only
    // what was declared.
    const chosen = options.map(
      (option) =>
        `<option value="${escapeHtml(option.optionId)}"${option.optionId === value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`,
    );
    return `<select${kind} name="${name}" autocomplete="off"><option value=""></option>${chosen.join('')}</select>`;
  }
  const listId = `surface-field-options-${String(index)}`;
  // OWNER-JOURNEYS-5: a person picks and reads the option's words, never its
  // id; the form reader maps the words back (`enumChoiceFromWords`).
  const suggestions = options.map(
    (option) => `<option value="${escapeHtml(option.label)}"></option>`,
  );
  const shown =
    options.find((option) => option.optionId === value)?.label ?? value;
  return `<input${kind} name="${name}" value="${renderInputValue(shown)}" list="${listId}" autocomplete="off"><datalist id="${listId}">${suggestions.join('')}</datalist>`;
}

/** The kinds a generic form reads as an exact decimal. */
const STORED_DECIMAL_KINDS: ReadonlySet<string> = new Set([
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

/**
 * A stored exact decimal in the one spelling the write path admits -- no
 * leading or trailing zeros, no `-0`. PostgreSQL states a numeric at its
 * column's scale (`12.500000000000000000`); this is the same exact value as
 * `12.5`, found by text work alone. Anything that is not a plain decimal is
 * returned as it is, and refused by name if it is ever submitted.
 */
function canonicalStoredDecimal(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return value;
  const integer = match[2]!.replace(/^0+(?=\d)/u, '');
  const fraction = (match[3] ?? '').replace(/0+$/u, '');
  const negative = match[1] === '-' && (integer !== '0' || fraction !== '');
  return `${negative ? '-' : ''}${integer}${fraction ? `.${fraction}` : ''}`;
}

function renderInputValue(value: unknown): string {
  return value === null || value === undefined
    ? ''
    : escapeHtml(typeof value === 'string' ? value : JSON.stringify(value));
}

/**
 * A generic record page's value as a person reads it (LOOK-1 round 2): a
 * choice by its label, a date as a date, by the field's compiled kind --
 * never an option id or a raw instant.
 */
function isEmptyStored(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

function recordFieldValue(
  context: SurfaceComponentContext,
  record: SemanticRecordDto,
  fieldId: string,
): string {
  const value = record.values[fieldId];
  if (value === null || value === undefined || typeof value === 'number')
    return renderValue(value);
  return escapeHtml(displayFieldValue(context.view, record, fieldId, value));
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined)
    return '<span class="muted">—</span>';
  // ADR-0035 §6: numbers are right-aligned and tabular; text is left-aligned.
  // The alignment is CSS, but only the renderer knows the value is a number.
  if (typeof value === 'number')
    return `<span class="cell-numeric">${escapeHtml(String(value))}</span>`;
  return escapeHtml(typeof value === 'string' ? value : JSON.stringify(value));
}

/**
 * The slot-local message card. `data-status-role` is derived from the catalog
 * entry's consequence rather than pinned to `blocked` here — ADR-0048 §3, and
 * the reason a required-input message no longer reads as a failure.
 */
function diagnostic(ref: SurfaceMessageRef): string {
  return `<section class="diagnostic" role="alert" ${messageAttributes(ref)}>
    <div class="diagnostic__mark" aria-hidden="true">!</div>
    <div>${messageBody(ref, diagnosticEyebrow(), 'h2', true)}</div>
  </section>`;
}

// Declared List markup (canonical `surface.list`), rendered only from the
// closed registry; list-declaration.ts holds the markup-free request state.
/** What reads as a figure, so it sits right-aligned under its header. */
const NUMBER_KINDS: ReadonlySet<string> = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);

/** The fields a List declares as figures: every one a number. */
function numericListFields(list: SurfaceList): ReadonlySet<string> {
  const fields = new Set<string>();
  const progress = list.progress;
  if (progress) {
    Object.values(progress.outputs).forEach((field) => fields.add(field));
    if (progress.supply)
      Object.values(progress.supply.outputs).forEach((field) =>
        fields.add(field),
      );
  }
  list.figures?.sums.forEach((sum) => fields.add(sum.figureId));
  list.figures?.totals?.forEach((total) => fields.add(total.figureId));
  return fields;
}

function declaredStatusRole(
  column: DeclaredListColumn,
  record: SemanticRecordDto,
): string | null {
  const raw = record.values[column.field];
  return column.statusRoles?.find((entry) => entry.value === raw)?.role ?? null;
}

/** What of a charge so far is on an invoice already, and what is not. */
export const chargeSplit = (
  charge: Extract<ChargeSoFar, { readonly status: 'charge' }>,
) =>
  `${moneyText(charge.billed)} billed, ${moneyText(charge.unbilled)} not yet billed${charge.atEnd === null ? '' : `. ${atEndNote(charge)}`}${charge.overBilled ? `. ${charge.overBilled.join(' ')}` : ''}${charge.byHand ? `. ${charge.byHand.join(' ')}` : ''}`;

/**
 * RUNNING-CHARGE: the List as this page shows it -- a charge column the viewer
 * may not read (withheld, or not read) left out of its columns and views --
 * and each row's charge text beside its values. A row whose quote refused has
 * no text; its reason stands in the cell.
 */
export function withRunningCharges(
  list: SurfaceList,
  records: readonly SemanticRecordDto[],
  charges: Readonly<Record<string, ChargesSoFar>>,
): {
  readonly list: SurfaceList;
  readonly records: readonly SemanticRecordDto[];
  readonly refusal: (
    record: SemanticRecordDto,
    column: DeclaredListColumn,
  ) => string | null;
  readonly split: (
    record: SemanticRecordDto,
    column: DeclaredListColumn,
  ) => string | null;
} {
  const chargeColumns = list.columns.filter((column) => column.charge);
  if (chargeColumns.length === 0)
    return { list, records, refusal: () => null, split: () => null };
  const hidden = new Set(
    chargeColumns
      .filter((column) => charges[column.columnId]?.status !== 'read')
      .map((column) => column.columnId),
  );
  const shown = chargeColumns.filter((column) => !hidden.has(column.columnId));
  const cell = (recordId: string, columnId: string) => {
    const read = charges[columnId];
    return read?.status === 'read' ? read.cells[recordId] : undefined;
  };
  return {
    list: {
      ...list,
      columns: list.columns.filter((column) => !hidden.has(column.columnId)),
      views: list.views.map((view) =>
        view.layout
          ? {
              ...view,
              layout: {
                ...view.layout,
                columns: view.layout.columns.filter((id) => !hidden.has(id)),
              },
            }
          : view,
      ),
    },
    records: records.map((record) => {
      const texts = Object.fromEntries(
        shown.flatMap((column) => {
          const charge = cell(record.recordId, column.columnId);
          return charge?.status === 'charge'
            ? [[column.field, `${moneyText(charge.total)} ${charge.currency}`]]
            : [];
        }),
      );
      return Object.keys(texts).length === 0
        ? record
        : {
            ...record,
            displayValues: { ...(record.displayValues ?? {}), ...texts },
          };
    }),
    refusal: (record, column) => {
      if (!column.charge) return null;
      const charge = cell(record.recordId, column.columnId);
      return charge?.status === 'refused' ? charge.reason : null;
    },
    split: (record, column) => {
      if (!column.charge) return null;
      const charge = cell(record.recordId, column.columnId);
      return charge?.status === 'charge' ? chargeSplit(charge) : null;
    },
  };
}

/** TOTALS-SHOWN-1: a list page's totals, by record and by total. */
export interface ListTotals {
  /** Totals the viewer may see on no row: their columns are left out. */
  readonly hidden: ReadonlySet<string>;
  /** READ-SCOPE-1: those the company keeps from a role say so. */
  readonly keptFromRole?: ReadonlySet<string>;
  readonly rows: ReadonlyMap<
    string,
    Readonly<Record<string, string | { readonly missing: string }>>
  >;
  /** SMALL-GAPS-275: the figures that could be read, for a colour rule. */
  readonly figures?: ReadonlyMap<
    string,
    Readonly<Record<string, SemanticRecordDto['values'][string]>>
  >;
}

/**
 * The List with each row's totals beside its values. A column nobody of this
 * viewer's rights sees is left out and named in one line, as a figure is
 * never shown as zero because it may not be read.
 */
export function withListTotals(
  list: SurfaceList,
  records: readonly SemanticRecordDto[],
  totals: ListTotals | undefined,
): {
  readonly list: SurfaceList;
  readonly records: readonly SemanticRecordDto[];
  readonly missing: (
    record: SemanticRecordDto,
    column: DeclaredListColumn,
  ) => string | null;
  readonly note: string;
} {
  const shown = list.columns.filter((column) => column.total);
  if (!shown.length) return { list, records, missing: () => null, note: '' };
  const left = shown.filter((c) => totals?.hidden.has(c.field) ?? true);
  const gone = new Set(left.map((column) => column.columnId));
  const cell = (recordId: string, field: string) =>
    totals?.rows.get(recordId)?.[field];
  return {
    list: gone.size
      ? {
          ...list,
          columns: list.columns.filter((c) => !gone.has(c.columnId)),
          views: list.views.map((view) =>
            view.layout
              ? {
                  ...view,
                  layout: {
                    ...view.layout,
                    columns: view.layout.columns.filter((id) => !gone.has(id)),
                  },
                }
              : view,
          ),
        }
      : list,
    records: records.map((record) => {
      const texts = Object.fromEntries(
        shown.flatMap(({ field }) => {
          const text = cell(record.recordId, field);
          return typeof text === 'string' ? [[field, text]] : [];
        }),
      );
      return {
        ...record,
        values: { ...record.values, ...totals?.figures?.get(record.recordId) },
        displayValues: { ...(record.displayValues ?? {}), ...texts },
      };
    }),
    missing: (record, column) => {
      const text = column.total && cell(record.recordId, column.field);
      return typeof text === 'object' ? text.missing : null;
    },
    note: left.length
      ? `<p class="muted" data-list-totals-hidden>${escapeHtml(
          [false, true]
            .flatMap((forRole) => {
              const named = left.filter(
                (c) =>
                  (totals?.keptFromRole?.has(c.field) ?? false) === forRole,
              );
              return named.length
                ? [
                    `${named.map((c) => c.label).join(', ')}: ${forRole ? NOT_SHOWN_FOR_ROLE : NAME_NOT_SHOWN}.`,
                  ]
                : [];
            })
            .join(' '),
        )}</p>`
      : '',
  };
}

export interface DeclaredListRenderInput {
  readonly base: URLSearchParams;
  /** MARK-SENT-1: the "Issued, not sent" filter, on a type we send. */
  readonly sending?: ListSending;
  /** RUNNING-CHARGE: why a row's running charge cell is blank, if it is. */
  readonly chargeRefusal?: (
    record: SemanticRecordDto,
    column: DeclaredListColumn,
  ) => string | null;
  /** RUNNING-CHARGE-2: the billed and not yet billed parts of a cell. */
  readonly chargeSplit?: (
    record: SemanticRecordDto,
    column: DeclaredListColumn,
  ) => string | null;
  /** SCREENS-UPGRADE-1: typing into the rows, where this person may. */
  readonly typing?:
    | {
        readonly edit: RecordEdit;
        /** Where the row's save goes: the Edit form's own address. */
        readonly action: string;
        readonly cell: string | null;
        readonly saved: string | null;
      }
    | undefined;
  readonly unfilteredHref?: string | undefined;
  /** UI-CUSTOM-1: the surface's declared tones and sizing. */
  readonly presentation?: CompiledPresentation;
  readonly coverage: SharedListCoverage;
  readonly detailHref: (record: SemanticRecordDto) => string | null;
  readonly exportLimit: number | null;
  readonly list: SurfaceList;
  /** The request's instant: overdue dates are judged against its day. */
  readonly now: Date;
  readonly present: FieldPresenter;
  /** SCREENS-UPGRADE-1: the fields that hold a figure, to line them up. */
  readonly numbers?: ReadonlySet<string>;
  /** SMALL-GAPS-271: what a view keeps by the records its rows link to. */
  readonly linkedWords?: (
    link: string,
    linked: NonNullable<SurfaceList['views'][number]['linked']>[number],
  ) => string;
  /** The label queries current policy withheld (SHARED-LISTS-2). */
  readonly labelsWithheld?: ReadonlySet<string>;
  /** The progress query current policy withheld; its figures read "—". */
  readonly progressWithheld: string | null;
  /** The supply query current policy withheld; its figures read "—". */
  readonly supplyWithheld: string | null;
  /** The record type's own "New" link, when creation is offered here. */
  readonly createLink?: {
    readonly href: string;
    readonly label: string;
  } | null;
  readonly recordLabel: string;
  readonly records: readonly SemanticRecordDto[];
  /** Where a row's action leads, or `null` when it cannot be linked. */
  /** SCREENS-UPGRADE-1: the record page's own buttons put on every row. */
  readonly rowButtons?: (record: SemanticRecordDto, title: string) => string;
  readonly rowActionHref: (
    record: SemanticRecordDto,
    action: DeclaredListRowAction,
  ) => string | null;
  readonly selectionCell:
    ((record: SemanticRecordDto, title: string) => string) | null;
  readonly state: DeclaredListState;
}

/**
 * Says which figures a List reads without, and which views they would have
 * served: the progress columns -- with the supply's, which extend them -- or
 * the supply's alone (SUPPLY-WARNINGS), withheld by current policy, and the
 * views that keep open, covered or short rows, refused while they are.
 */
function withheldNote(
  list: SurfaceList,
  withheld: string,
  attribute: 'data-list-progress-withheld' | 'data-list-supply-withheld',
  outputs: ReadonlySet<string>,
  needs: (view: SurfaceList['views'][number]) => boolean,
  fallback: string,
): string {
  const series = (labels: readonly string[]) =>
    labels.length > 1
      ? `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)!}`
      : (labels[0] ?? '');
  const figures = orderedColumns(list)
    .filter((column) => outputs.has(column.field))
    .map((column) => column.label);
  const views = orderedViews(list)
    .filter(needs)
    .map((view) => view.label);
  const text = `${figures.length > 0 ? series(figures) : fallback} ${figures.length === 1 ? 'is' : 'are'} withheld by current policy${
    views.length > 0
      ? `; ${series(views)} ${views.length === 1 ? `needs ${figures.length === 1 ? 'it' : 'them'} and is` : `need ${figures.length === 1 ? 'it' : 'them'} and are`} unavailable`
      : ''
  }.`;
  return `<p class="muted" ${attribute}="${escapeHtml(withheld)}">${escapeHtml(text)}</p>`;
}

/** The note for what current policy withheld, if anything. */
function withheldFiguresNote(
  list: SurfaceList,
  progressWithheld: string | null,
  supplyWithheld: string | null,
): string {
  const progress = list.progress;
  if (!progress) return '';
  const supplyOutputs = Object.values(progress.supply?.outputs ?? {});
  if (progressWithheld !== null)
    return withheldNote(
      list,
      progressWithheld,
      'data-list-progress-withheld',
      new Set([...Object.values(progress.outputs), ...supplyOutputs]),
      (view) => view.open === true || view.supply !== undefined,
      'Progress figures',
    );
  if (supplyWithheld !== null && progress.supply)
    return withheldNote(
      list,
      supplyWithheld,
      'data-list-supply-withheld',
      new Set(supplyOutputs),
      (view) => view.supply !== undefined,
      'Supply figures',
    );
  return '';
}

/**
 * SHARED-LISTS-2: says which linked names a List opens without, and that it
 * cannot be sorted or searched by them. On a refused request it links to the
 * same view without what was refused.
 */
function withheldNamesNote(
  list: SurfaceList,
  withheld: ReadonlySet<string> | undefined,
  refused?: {
    readonly base: URLSearchParams;
    readonly state: DeclaredListState;
  },
): string {
  const cut = refused
    ? (list.views.find((saved) => saved.viewId === refused.state.viewId)
        ?.linked ?? [])
    : [];
  if (cut.length)
    return `<p class="muted" data-view-linked-withheld>${escapeHtml(
      `This view chooses its rows by ${[
        ...new Set(
          cut.map(
            ({ relation }) =>
              list.columns.find((column) => column.field === relation)?.label ??
              'a linked record',
          ),
        ),
      ].join(
        ' and ',
      )}, which you may not see, so it cannot be shown to you. Another view of this list may be open to you.`,
    )}</p>`;
  const names = withheld
    ? orderedColumns(list)
        .filter((column) => columnNameWithheld(column, withheld))
        .map((column) => column.label)
    : [];
  if (names.length === 0) return '';
  const several = names.length > 1;
  const series = several
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`
    : names[0]!;
  const narrowed =
    refused &&
    (refused.state.search !== '' ||
      refused.state.sortIsExplicit ||
      refused.state.referenceScope !== undefined);
  const open = narrowed
    ? ` <a href="${escapeHtml(
        `/?${declaredListParameters(refused.state, refused.base, {
          page: 1,
          referenceScope: undefined,
          search: '',
          sortIsExplicit: false,
        }).toString()}`,
      )}">Show this list without searching or sorting</a>`
    : '';
  return `<p class="muted" data-list-names-withheld>${escapeHtml(
    `${series} ${several ? 'are' : 'is'} ${NAME_NOT_SHOWN}, so this list cannot be searched, or sorted by ${several ? 'them' : 'it'}.`,
  )}${open}</p>`;
}

/** Saved-view tabs; counts are server counts of each view under the current search and filters. */
function renderDeclaredListViews(
  list: SurfaceList,
  state: DeclaredListState,
  base: URLSearchParams,
  counts: Readonly<Record<string, number>>,
): string {
  return renderViewTabs(
    'list-views',
    'Views',
    orderedViews(list).map((view) => ({
      href: `/?${declaredListParameters(state, base, {
        page: 1,
        viewId: view.viewId,
        ...(view.layout ? { sortIsExplicit: false } : {}),
      }).toString()}`,
      label: view.label,
      viewId: view.viewId,
      count: counts[view.viewId],
      ...(view.viewId === state.viewId && { current: 'page' }),
    })),
  );
}

/**
 * One applied tone: colour + dot + word on a tinted ground (UX grammar). A
 * declared rule shows its word; a rule a release derives may show a glyph,
 * the word then its accessible name. Neutral is the outlined, role-less pill.
 */
function tonePill(applied: AppliedTone): string {
  const role =
    applied.tone === 'neutral' ? '' : ` data-status-role="${applied.tone}"`;
  return applied.mark
    ? ` <span class="status-pill"${role} ${applied.mark.attribute}="true"><span aria-hidden="true">${escapeHtml(applied.mark.glyph)}</span><span class="sr-only">${escapeHtml(applied.reason)}</span></span>`
    : ` <span class="status-pill"${role} data-tone-rule="${escapeHtml(applied.ruleId)}">${escapeHtml(applied.reason)}</span>`;
}

/** Exported for the presentation render witness (UI-CUSTOM-1). */
/** The List's CSV export link, or why it is refused, at the control row's end. */
function listExportControl(
  list: SurfaceList,
  input: DeclaredListRenderInput,
  state: DeclaredListState,
  base: DeclaredListRenderInput['base'],
  coverage: SharedListCoverage,
): string {
  if (!list.export || input.exportLimit === null) return '';
  if (coverage.totalCount > input.exportLimit)
    return `<p class="list-export list-export--refused" data-list-export="over-limit">Export is limited to ${escapeHtml(String(input.exportLimit))} records; narrow the view to export.</p>`;
  return coverage.totalCount > 0
    ? `<a class="secondary-action list-export" data-list-export="csv" href="${escapeHtml(`/?${declaredListParameters(state, base, { page: 1 }).toString()}&export=csv`)}" download>Export CSV (${escapeHtml(String(coverage.totalCount))})</a>`
    : '';
}

/** The kinds one plain control in a cell can hold whole. */
const TYPED_KINDS: ReadonlySet<string> = new Set([
  'textFieldType',
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
  'dateFieldType',
  'booleanFieldType',
  'enumFieldType',
]);

/** The Edit form's field a List column shows, when a cell can hold it. */
function typedField(
  edit: RecordEdit,
  column: DeclaredListColumn,
): CompiledSurfaceField | null {
  if (
    column.relation ||
    column.reference ||
    column.role === 'status' ||
    !edit.fieldIds.has(column.field)
  )
    return null;
  const field = edit.form.fields?.find((f) => f.fieldId === column.field);
  return field &&
    TYPED_KINDS.has(field.kind) &&
    field.logical?.logicalType !== 'longText'
    ? field
    : null;
}

type ListTyping = NonNullable<DeclaredListRenderInput['typing']>;

const typedRowId = (record: SemanticRecordDto) => `type-${record.recordId}`;

/** SCREENS-UPGRADE-1: one value of the open row, in its Edit form's control. */
function typedCell(
  { edit, cell }: ListTyping,
  column: DeclaredListColumn,
  record: SemanticRecordDto,
): string {
  const field = typedField(edit, column)!;
  const inputField = edit.operation.inputFields?.find(
    (f) => f.fieldId === column.field,
  );
  const stored = record.values[column.field];
  const value =
    STORED_DECIMAL_KINDS.has(field.kind) && typeof stored === 'string'
      ? canonicalStoredDecimal(stored)
      : stored;
  return renderFormControl(field, inputField, column.field, 0, value, {
    attributes: ` form="${escapeHtml(typedRowId(record))}" aria-label="${escapeHtml(column.label)}"${cell === column.field ? ' autofocus' : ''}${nativeRequiredAdmissible(field, inputField) ? ' required' : ''}`,
    currencyRecord: record,
  }).html;
}

/**
 * The open row's form: its Edit form's own update with its revision, for the
 * values the row shows and no other. A blank means what it does on that form
 * (`blankMeans`).
 */
function typedRowForm(
  { edit, action }: ListTyping,
  record: SemanticRecordDto,
  columns: readonly DeclaredListColumn[],
  title: string,
  listAddress: string,
): string {
  const fields = columns.flatMap((column) => {
    const field = typedField(edit, column);
    const inputField = edit.operation.inputFields?.find(
      (f) => f.fieldId === column.field,
    );
    if (!field) return [];
    const stored = record.values[column.field];
    const meaning = inputField
      ? blankMeans(
          inputField,
          stored,
          true,
          storedValueHidden(field, inputField, stored),
        )
      : null;
    // A row has no room for the choice: what it cannot show, it leaves.
    return [
      {
        fieldId: column.field,
        intent: meaning === 'choose' ? 'nothing' : meaning,
      },
    ];
  });
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`;
  return `<form id="${escapeHtml(typedRowId(record))}" class="row-typing" method="post" action="${escapeHtml(action)}">${hidden('operationId', edit.operation.operationId)}${hidden('idempotencyKey', randomUUID())}${hidden('recordId', record.recordId)}${hidden('expectedRevision', String(record.revision))}${hidden(ROW_FIELDS, fields.map((f) => f.fieldId).join(' '))}${hidden(ROW_LIST, listAddress)}${fields
    .map(({ fieldId, intent }) =>
      intent ? hidden(`${FORM_EMPTY_INTENT_PREFIX}${fieldId}`, intent) : '',
    )
    .join(
      '',
    )}<button type="submit" class="primary-action" aria-label="${escapeHtml(`Save ${title}`)}">Save</button><a class="secondary-action" data-form-cancel href="${escapeHtml(`/?${listAddress}#row-${record.recordId}`)}">Cancel</a></form>`;
}

const typeRowHref = (
  state: DeclaredListState,
  base: URLSearchParams,
  recordId: string,
  fieldId: string,
) => {
  const parameters = declaredListParameters(state, base, { typing: recordId });
  parameters.set('cell', fieldId);
  // No row anchor: a browser that follows one skips the value's own focus.
  return `/?${parameters.toString()}`;
};

/** A stored percentage as a bar's width, held between 0 and 100. */
function percentShare(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const share = Number(value);
  return Number.isFinite(share)
    ? Math.round(Math.min(100, Math.max(0, share)) * 100) / 100
    : null;
}

/**
 * SCREENS-UPGRADE-1: how this person sees the List -- what groups its rows and
 * which of its columns show. It is this page's address and nothing stored; the
 * browser may remember it for the person (surface-client.ts).
 */
function listDisplayControl(
  input: DeclaredListRenderInput,
  offered: readonly DeclaredListColumn[],
  shown: readonly DeclaredListColumn[],
): string {
  const { state, base } = input;
  if (offered.length < 2) return '';
  const groups = groupableColumns(offered);
  const kept = [
    ...declaredListParameters(state, base, {
      page: 1,
      group: undefined,
      shown: undefined,
    }).entries(),
  ]
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  const changed = state.group !== undefined || state.shown !== undefined;
  const reset = `/?${declaredListParameters(state, base, { group: undefined, shown: undefined }).toString()}`;
  return `<details class="list-display" data-list-display="${escapeHtml(String(base.get('surface') ?? ''))}"><summary class="secondary-action">Display${changed ? '<span class="sr-only">, changed</span><span class="list-display__mark" aria-hidden="true"></span>' : ''}</summary><form method="get" action="/">${kept}${
    groups.length
      ? `<label class="list-display__group"><span>Group by</span><select name="group"><option value="">Nothing</option>${groups
          .map(
            (column) =>
              `<option value="${escapeHtml(column.columnId)}"${state.group === column.columnId ? ' selected' : ''}>${escapeHtml(column.label)}</option>`,
          )
          .join('')}</select></label>`
      : ''
  }<fieldset><legend>Columns</legend>${offered
    .map((column) => {
      // The title always shows, so it is said and not drawn as a dead tick.
      if (column.role === 'title')
        return `<p class="list-display__always">${escapeHtml(column.label)} <span>always shows</span></p>`;
      return `<label><input type="checkbox" name="column" value="${escapeHtml(column.columnId)}" aria-label="${escapeHtml(`Show ${column.label}`)}"${shown.includes(column) ? ' checked' : ''}> ${escapeHtml(column.label)}</label>`;
    })
    .join(
      '',
    )}</fieldset><div class="list-display__actions"><button type="submit">Show</button>${changed ? `<a class="secondary-action" data-list-display-reset href="${escapeHtml(reset)}">Reset</a>` : ''}</div></form></details>`;
}

export function renderDeclaredList(input: DeclaredListRenderInput): string {
  const { list, state, coverage, base } = input;
  const labelsWithheld = input.labelsWithheld ?? new Set<string>();
  // A withheld name is no order to offer: the rows' order would tell it.
  const offered = orderedColumns(list, state.viewId).map((column) =>
    columnNameWithheld(column, labelsWithheld)
      ? { ...column, sortable: false }
      : column,
  );
  // SCREENS-UPGRADE-1: the columns this person chose, and what groups the rows.
  const columns = state.shown
    ? offered.filter((column) => state.shown!.includes(column.columnId))
    : offered;
  const groupColumn = offered.find(
    (column) => column.columnId === state.group && column.sortable,
  );
  const typing = input.typing;
  const typed = new Set(
    typing
      ? columns
          .filter((column) => typedField(typing.edit, column) !== null)
          .map((column) => column.columnId)
      : [],
  );
  const cellText = (
    column: (typeof columns)[number],
    record: SemanticRecordDto,
  ) => declaredCellText(column, record, input.present, labelsWithheld);
  const activeView = list.views.find((view) => view.viewId === state.viewId);
  const titleColumn =
    columns.find((column) => column.role === 'title') ?? columns[0]!;
  const fixed = new Map(
    activeView?.filters.map((filter) => [filter.field, filter.value]),
  );
  const filters = orderedFilters(list);
  const adjustableFilters = filters.filter(
    (filter) => !fixed.has(filter.field),
  );
  const pinnedFilters = filters
    .flatMap((filter) => {
      const option = filter.options.find(
        (option) => option.value === fixed.get(filter.field),
      );
      return option
        ? [
            `<span class="muted">${escapeHtml(filter.label)} is ${escapeHtml(option.label)}</span>`,
          ]
        : [];
    })
    .join(' ');
  // LIST-FILTERS: a pin the List declares no filter for still says what it
  // narrows to, in the column's heading and the value's own label.
  const undeclaredPins = (activeView?.filters ?? [])
    .filter(
      (filter) =>
        !isViewerOperand(filter.value) &&
        !filters.some((declared) => declared.field === filter.field),
    )
    .map((filter) => {
      const heading = columns.find(
        (column) => column.field === filter.field,
      )?.label;
      const sample = input.records[0];
      const value = sample
        ? input.present(sample, filter.field, filter.value)
        : null;
      return `<span class="muted" data-view-pin>${escapeHtml(
        heading
          ? value
            ? `${heading} is ${value}`
            : `Only the chosen ${heading}`
          : 'Narrowed by this view',
      )}</span>`;
    })
    .join(' ');
  // SMALL-GAPS-271: and one that reads the records its rows link to.
  const linkedPins = (activeView?.linked ?? [])
    .map((linked) => {
      const link =
        list.columns.find((column) => column.field === linked.relation)
          ?.label ?? 'linked record';
      return input.linkedWords
        ? `<span class="muted" data-view-linked>${escapeHtml(
            `This view ${input.linkedWords(link, linked)}.`,
          )}</span>`
        : '';
    })
    .join(' ');
  // X6 W5: a view narrowed to the signed-in person says so, and an unlinked
  // person is told why the list is empty. Others with access still see all.
  const viewerNotice =
    activeView && isViewerBoundView(activeView)
      ? `<p class="muted" data-viewer-filter>Filtered to you. Others with access can see these records.</p>${
          coverage.viewer?.linked === false
            ? '<p class="muted" role="status" data-viewer-unlinked>You are not linked to a worker. Ask an owner to link your sign-in.</p>'
            : ''
        }`
      : '';
  const pageCount = Math.max(
    1,
    Math.ceil(coverage.totalCount / Math.max(1, coverage.effectivePageSize)),
  );
  const page =
    Math.floor(coverage.pageOffset / Math.max(1, coverage.effectivePageSize)) +
    1;
  const firstVisible =
    coverage.returnedCount === 0 ? 0 : coverage.pageOffset + 1;
  const lastVisible = coverage.pageOffset + coverage.returnedCount;
  const narrowed =
    state.search.length > 0 ||
    adjustableFilters.some(
      (filter) => state.filterValues[filter.filterId] !== undefined,
    ) ||
    state.referenceScope !== undefined;
  const formHidden = [
    ...declaredListParameters(state, base, { page: 1 }).entries(),
  ]
    .filter(
      ([name]) =>
        name !== 'q' &&
        name !== 'page' &&
        name !== 'sort' &&
        name !== 'dir' &&
        !list.filters.some((filter) => filter.filterId === name),
    )
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
    )
    .join('');
  // A control's accessible name is its label alone: a select nested in its
  // label would be announced with its current option ("Currency All").
  const controlId = (suffix: string) =>
    `list-${String(input.list.columns[0]?.columnId ?? 'list').replaceAll(/[^A-Za-z0-9_-]/gu, '-')}-${suffix}`;
  const filterControls = adjustableFilters
    .map(
      (filter, index) =>
        `<div class="form-field"><label for="${controlId(`filter-${String(index)}`)}">${escapeHtml(filter.label)}</label><select id="${controlId(`filter-${String(index)}`)}" name="${escapeHtml(filter.filterId)}"><option value="">All</option>${filter.options
          .map(
            (option) =>
              `<option value="${escapeHtml(option.value)}"${state.filterValues[filter.filterId] === option.value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`,
          )
          .join('')}</select></div>`,
    )
    .join('');
  const sortable = columns.filter((column) => column.sortable);
  const current = state.sort[0];
  const sortControls =
    sortable.length > 0
      ? `<div class="form-field"><label for="${controlId('sort')}">Sort by</label><select id="${controlId('sort')}" name="sort">${sortable
          .map(
            (column) =>
              `<option value="${escapeHtml(column.columnId)}"${current?.columnId === column.columnId ? ' selected' : ''}>${escapeHtml(column.label)}</option>`,
          )
          .join(
            '',
          )}</select></div><div class="form-field"><label for="${controlId('dir')}">Order</label><select id="${controlId('dir')}" name="dir"><option value="asc"${current?.direction === 'descending' ? '' : ' selected'}>Ascending</option><option value="desc"${current?.direction === 'descending' ? ' selected' : ''}>Descending</option></select></div>`
      : '';
  const clearHref = `/?${declaredListParameters(state, base, { filterValues: {}, referenceScope: undefined, page: 1, search: '' }).toString()}`;
  // UI-POLISH-1: one control row -- search, filters, sort, Apply, then
  // Export at its end. On a phone the row folds behind one "Filter"
  // disclosure that counts what narrows the List, so records come first; on
  // a wide screen the disclosure is transparent (ledger-styles.ts).
  const activeFilters =
    (state.search.length > 0 ? 1 : 0) +
    adjustableFilters.filter(
      (filter) => state.filterValues[filter.filterId] !== undefined,
    ).length +
    (state.referenceScope !== undefined ? 1 : 0);
  const exportControl = listExportControl(list, input, state, base, coverage);
  const controls = `<details class="list-filter" data-list-filter${activeFilters ? ` data-active-filters="${String(activeFilters)}"` : ''}><summary class="secondary-action">Filter${activeFilters ? ` <span class="list-filter__count" aria-label="${String(activeFilters)} active">${String(activeFilters)}</span>` : ''}</summary><form class="list-controls" data-list-search method="get" action="/">${formHidden}${labelsWithheld.size > 0 ? '' : `<div class="form-field list-controls__search"><label><span>Search ${escapeHtml(input.recordLabel.toLowerCase())}</span><input type="search" name="q" value="${escapeHtml(state.search)}" maxlength="240" autocomplete="off" placeholder="Search ${escapeHtml(input.recordLabel.toLowerCase())}"></label></div>`}${filterControls}${sortControls}<div class="list-controls__actions"><button type="submit">Apply</button>${narrowed ? `<a class="secondary-action" href="${escapeHtml(clearHref)}">Clear</a>` : ''}</div></form></details>`;
  // What the view says about itself (who it is filtered to, what it is pinned
  // to) and Export stay outside the disclosure: a phone that never opens
  // Filter still reads why a List is empty and can still export it.
  const sendingFilter = renderSendingFilter(
    input.sending,
    (change) => `/?${declaredListParameters(state, base, change).toString()}`,
  );
  const notes =
    viewerNotice ||
    linkedPins ||
    pinnedFilters ||
    undeclaredPins ||
    sendingFilter
      ? `<div class="list-notes">${viewerNotice}${pinnedFilters}${undeclaredPins}${linkedPins}${sendingFilter}</div>`
      : '';
  const display = listDisplayControl(input, offered, columns);
  const typingControl =
    typed.size > 0 && input.records.length > 0
      ? `<a class="secondary-action" data-list-typing="${state.typing ? 'on' : 'off'}" href="${escapeHtml(`/?${declaredListParameters({ ...state, typing: undefined }, base, state.typing ? {} : { typing: 'on' }).toString()}`)}">${state.typing ? 'Done editing' : 'Edit rows'}</a>`
      : '';
  const controlBar = `<div class="list-bar">${notes}${controls}<div class="list-tools">${display}${typingControl}${exportControl}</div></div>`;
  const sortState = new Map(
    state.sort.map((sort) => [sort.columnId, sort.direction]),
  );
  // Numbers sit right-aligned in their own column (LOOK-1): money columns
  // and the List's declared sums, totals, progress and supply figures.
  const numeric = numericListFields(list);
  const kind = (column: (typeof columns)[number]) =>
    column.format === 'money' ||
    column.total ||
    numeric.has(column.field) ||
    (column.role !== 'title' && input.numbers?.has(column.field))
      ? ' data-cell-kind="number"'
      : '';
  // UI-CUSTOM-1: declared tones (the release's own first), column sizing
  // and density. Nothing renders, and no byte changes, when none is declared.
  const tones = listTones(list, input.presentation);
  const active =
    input.presentation?.revision.status === 'active'
      ? input.presentation.revision
      : null;
  const declaredRuleIds = new Set(
    active?.toneRules.map((rule) => rule.ruleId) ?? [],
  );
  const sizing = new Map(
    (active?.sizing ?? []).flatMap((entry) =>
      entry.kind === 'listColumn' ? [[entry.fieldId, entry] as const] : [],
    ),
  );
  const sized = (column: (typeof columns)[number]) => {
    const entry = sizing.get(column.field);
    return entry
      ? ` data-column-width="${entry.width}" data-column-wrap="${entry.overflow === 'wrap' ? 'wrap' : 'clip'}"`
      : '';
  };
  // A clipped column clips its text, never the cell: a tone pill sits
  // outside the clip and always shows (UX grammar: never colour alone).
  // (A sized column that does not wrap clips; `sized` names it "clip".)
  const clipped = (column: (typeof columns)[number], html: string) => {
    const entry = sizing.get(column.field);
    return entry && entry.overflow !== 'wrap'
      ? `<span class="cell-clip">${html}</span>`
      : html;
  };
  const density = active
    ? (active.viewDensity.find((view) => view.viewId === state.viewId)
        ?.density ?? active.density)
    : null;
  const unavailable = new Set<string>();
  const header = columns
    .map((column) => {
      const direction = sortState.get(column.columnId);
      if (!column.sortable)
        return `<th scope="col"${kind(column)}${sized(column)}>${escapeHtml(column.label)}</th>`;
      const nextDirection =
        direction === 'ascending' ? 'descending' : 'ascending';
      const href = `/?${declaredListParameters(state, base, {
        page: 1,
        sort: [{ columnId: column.columnId, direction: nextDirection }],
        sortIsExplicit: true,
      }).toString()}`;
      const mark =
        direction === 'ascending'
          ? '↑'
          : direction === 'descending'
            ? '↓'
            : '↕';
      return `<th scope="col"${kind(column)}${sized(column)} aria-sort="${direction ?? 'none'}"><a class="list-sort" href="${escapeHtml(href)}" data-sort-column="${escapeHtml(column.columnId)}">${escapeHtml(column.label)} <span aria-hidden="true">${mark}</span><span class="sr-only">${direction ? `, sorted ${direction}; activate to sort ${nextDirection}` : ', activate to sort ascending'}</span></a></th>`;
    })
    .join('');
  // UI-POLISH-1: a row action that only opens the record page the row's
  // title already links to (a declared "View") is not repeated; the Actions
  // column shows only when some row on the page has an action of its own.
  const rowAction = (record: SemanticRecordDto) => {
    const action = declaredRowAction(list, record);
    const href = action ? input.rowActionHref(record, action) : null;
    return action && href && href !== input.detailHref(record)
      ? { action, href }
      : null;
  };
  const rowActions =
    !!input.rowButtons ||
    ((list.rowActions ?? []).length > 0 &&
      input.records.some((record) => rowAction(record) !== null));
  // The row's one action -- the first whose condition holds -- as a link to
  // its record page at the named section, named with the row it opens.
  const actionCell = (record: SemanticRecordDto, title: string) => {
    if (!rowActions) return '';
    const chosen = rowAction(record);
    const action = chosen?.action;
    const href = chosen?.href;
    const own = input.rowButtons?.(record, title) ?? '';
    // A row whose only action repeats its title link shows nothing here.
    const declared = chosen ? null : declaredRowAction(list, record);
    if (
      !own &&
      declared &&
      input.detailHref(record) !== null &&
      input.rowActionHref(record, declared) === input.detailHref(record)
    )
      return '<td data-column-label="Actions" data-cell-role="actions"></td>';
    return `<td data-column-label="Actions" data-cell-role="actions"${own ? ' data-row-buttons' : ''}>${
      action && href
        ? `<a class="secondary-action" href="${escapeHtml(href)}" data-row-action="${escapeHtml(action.actionId)}" aria-label="${escapeHtml(`${action.label} ${title}`)}">${escapeHtml(action.label)}</a>`
        : own
          ? ''
          : '<span class="muted">—</span>'
    }${own}</td>`;
  };
  // A heading before the first row of each group. The rows come from the
  // server in this order, so a group is never split within the List; its
  // count is said only where the whole List is on this page.
  const width =
    columns.length +
    (input.selectionCell ? 1 : 0) +
    (rowActions ? 1 : 0) +
    (state.typing && typed.size > 0 ? 1 : 0);
  const groupOf = (record: SemanticRecordDto) =>
    groupColumn ? (cellText(groupColumn, record) ?? '') : '';
  let previousGroup: string | null = null;
  const groupHeading = (record: SemanticRecordDto): string => {
    if (!groupColumn) return '';
    const group = groupOf(record);
    if (group === previousGroup) return '';
    previousGroup = group;
    const role = declaredStatusRole(groupColumn, record);
    const members = input.records.filter((row) => groupOf(row) === group);
    return `<tr class="list-group" data-list-group><th scope="colgroup" colspan="${String(width)}"><span class="list-group__name"${role ? ` data-status-role="${escapeHtml(role)}"` : ''}>${escapeHtml(group || `No ${groupColumn.label.toLowerCase()}`)}</span>${pageCount === 1 ? ` <span class="list-group__count">${String(members.length)}</span>` : ''}</th></tr>`;
  };
  const listAddress = declaredListParameters(state, base).toString();
  const body = input.records
    .map((record) => {
      const judged = tones.length ? presentRow(tones, record.values) : null;
      for (const ruleId of judged?.unavailable ?? [])
        if (declaredRuleIds.has(ruleId)) unavailable.add(ruleId);
      const values = columns.map((column) => {
        const late = overdueDays(list, column, record, input.now);
        const tone = judged?.cells.get(column.field);
        const role =
          column === titleColumn
            ? 'title'
            : column.role === 'status' || tone || late !== null
              ? 'status'
              : null;
        return { column, late, tone, role };
      });
      const cardFact = compactCardFacts(
        values.filter(({ role }) => !role),
        ({ column }) => column.priority,
      );
      const cells = values
        .map((value) => {
          const { column, late, tone, role } = value;
          const text = cellText(column, record);
          const pill = tone ? tonePill(tone) : '';
          if (
            typing &&
            state.typing === record.recordId &&
            typed.has(column.columnId) &&
            !record.archived
          )
            return `<td data-column-label="${escapeHtml(column.label)}"${kind(column)}${sized(column)}${role ? ` data-cell-role="${role}"` : ''} data-column-id="${escapeHtml(column.columnId)}" data-cell-typing>${typedCell(typing, column, record)}</td>`;
          const card =
            list.compact === 'scrollTable'
              ? ''
              : role
                ? ` data-cell-role="${role}"`
                : cardFact(value);
          // The label leads and the column id ends the cell's attributes, as
          // readers of the List's markup expect; the kind sits between.
          // A zero figure reads faint, so the figures that matter stand out
          // (LOOK-1 round 3).
          const zero =
            text !== null &&
            kind(column) !== '' &&
            /^-?0(?:\.0+)?$/u.test(text);
          const label = `data-column-label="${escapeHtml(column.label)}"${column.format === 'date' && !list.compact ? ' data-cell-kind="date"' : kind(column)}${zero ? ' data-zero' : ''}${sized(column)}${card} data-column-priority="${String(column.priority)}" data-column-id="${escapeHtml(column.columnId)}"`;
          if (column === titleColumn) {
            const title = text ?? record.recordId.slice(0, 8);
            const href = input.detailHref(record);
            return `<td ${label}>${clipped(column, href ? `<a class="record-link" href="${escapeHtml(href)}" aria-label="Open ${escapeHtml(input.recordLabel)} ${escapeHtml(title)}">${escapeHtml(title)}</a>` : escapeHtml(title))}${record.archived ? ' <span class="status-pill" data-status-role="attention">Archived</span>' : ''}${judged?.row ? tonePill(judged.row) : ''}${pill}</td>`;
          }
          if (column.role === 'status') {
            const role = declaredStatusRole(column, record);
            return `<td ${label}>${text === null ? '<span class="muted">—</span>' : `<span class="status-pill"${role ? ` data-status-role="${escapeHtml(role)}"` : ''}>${escapeHtml(text)}</span>`}${pill}</td>`;
          }
          if (column.relation && text !== null) {
            const recordId = record.relationLabels?.[column.field]?.recordId;
            if (recordId) {
              const href = `/?${declaredListParameters(state, base, { page: 1, referenceScope: { relationId: column.field, recordId } })}`;
              return `<td ${label}>${clipped(column, `<a href="${escapeHtml(href)}" aria-label="${escapeHtml(`Filter by ${column.label} ${text}`)}">${escapeHtml(text)}</a>`)}${pill}</td>`;
            }
          }
          // A declared overdue date reads "N days late" when the row meets its
          // view's conditions -- the same ones its tab was counted by.
          // A holding tone rule follows -- among them what the row is short
          // of now, which the List's supply declares (SUPPLY-WARNINGS).

          if (columnNameWithheld(column, labelsWithheld))
            return `<td ${label}><span class="muted" data-name-withheld>${escapeHtml(text ?? '')}</span>${pill}</td>`;

          const refused =
            text === null
              ? (input.chargeRefusal?.(record, column) ?? null)
              : null;
          if (refused !== null)
            return `<td ${label}><span class="muted" data-charge-refused>—<br>${escapeHtml(refused)}</span>${pill}</td>`;
          const split = input.chargeSplit?.(record, column) ?? null;
          if (split !== null && text !== null)
            return `<td ${label}>${escapeHtml(text)}<br><span class="muted" data-charge-split>${escapeHtml(split)}</span>${pill}</td>`;
          const shown =
            text === null
              ? '<span class="muted">—</span>'
              : clipped(column, escapeHtml(text));
          const share = sizing.get(column.field)?.bar
            ? percentShare(record.values[column.field])
            : null;
          const bar =
            share === null
              ? ''
              : `<svg class="cell-bar" aria-hidden="true" focusable="false"><rect class="cell-bar__track" width="100%" height="6" rx="3"></rect><rect width="${String(share)}%" height="6" rx="3"></rect></svg>`;
          // A rule's word stands before a figure, so the figures of a column
          // end on one line; after anything else.
          const leads = kind(column) !== '';
          return `<td ${label}${bar ? ' data-cell-bar' : ''}>${leads && pill ? `${pill.trimStart()} ` : ''}${bar}${
            state.typing && typed.has(column.columnId) && !record.archived
              ? `<a class="cell-edit" href="${escapeHtml(typeRowHref(state, base, record.recordId, column.field))}" aria-label="${escapeHtml(`Edit ${column.label}: ${text ?? 'blank'}`)}">${shown}</a>`
              : shown
          }${late === null ? '' : ` <span class="status-pill" data-status-role="attention" data-overdue-days="${String(late)}">${escapeHtml(`${String(late)} ${late === 1 ? 'day' : 'days'} late`)}</span>`}${leads ? '' : pill}</td>`;
        })
        .join('');
      const title =
        cellText(titleColumn, record) ?? record.recordId.slice(0, 8);
      const rowTone = judged?.row
        ? ` data-row-tone="${judged.row.tone}" data-tone-rule="${escapeHtml(judged.row.ruleId)}"`
        : '';
      const open =
        typing && state.typing === record.recordId && !record.archived;
      const marks = state.typing
        ? ` id="row-${escapeHtml(record.recordId)}"${typing?.saved === record.recordId ? ' data-row-saved' : ''}${open ? ' data-row-typing' : ''}`
        : '';
      const typingCell =
        state.typing && typed.size > 0
          ? `<td data-column-label="Save" data-cell-role="actions">${
              open
                ? typedRowForm(typing, record, columns, title, listAddress)
                : typing?.saved === record.recordId
                  ? '<span class="status-pill" data-status-role="success" role="status">Saved</span>'
                  : ''
            }</td>`
          : '';
      return `${groupHeading(record)}<tr data-compact-card="true"${rowTone} data-record-id="${escapeHtml(record.recordId)}"${marks}>${input.selectionCell ? input.selectionCell(record, title) : ''}${cells}${actionCell(record, title)}${typingCell}</tr>`;
    })
    .join('');
  const emptyViewHref =
    narrowed || state.sending || (activeView && !viewIsUnfiltered(activeView))
      ? (input.unfilteredHref ?? allRecordsHref(base, list))
      : null;
  const empty =
    coverage.totalCount === 0
      ? `<div class="data-empty" data-data-state="empty" data-list-empty="${emptyViewHref ? 'narrowed' : 'view'}">${emptyViewHref ? narrowedListBody(emptyViewHref) : emptyListBody(input.createLink)}</div>`
      : '';
  const pageLink = (target: number, text: string, rel?: string) =>
    `<a class="list-page-link" href="${escapeHtml(`/?${declaredListParameters(state, base, { page: target }).toString()}`)}"${rel ? ` rel="${rel}"` : ''}>${text}</a>`;
  const paging =
    pageCount > 1
      ? `<nav class="list-pagination" aria-label="List pages">${page > 1 ? `${pageLink(1, 'First')}${pageLink(page - 1, 'Previous', 'prev')}` : ''}<span class="list-page-status" data-list-page="${String(page)}" data-list-page-count="${String(pageCount)}">Page ${String(page)} of ${String(pageCount)}</span>${page < pageCount ? `${pageLink(page + 1, 'Next', 'next')}${pageLink(pageCount, 'Last')}` : ''}<form class="list-page-jump" method="get" action="/">${[
          ...declaredListParameters(state, base, { page: 1 }).entries(),
        ]
          .map(
            ([name, value]) =>
              `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`,
          )
          .join(
            '',
          )}<label><span class="sr-only">Go to page</span><input type="number" name="page" min="1" max="${String(pageCount)}" value="${String(page)}" inputmode="numeric"></label><button class="secondary-action" type="submit">Go</button></form></nav>`
      : '';
  const count = `${String(coverage.totalCount)} matching ${coverage.totalCount === 1 ? 'record' : 'records'}`;
  // Which of them are shown says something only when some are not.
  const range =
    coverage.totalCount > lastVisible - firstVisible + 1
      ? `Showing ${String(firstVisible)}–${String(lastVisible)}`
      : '';
  // A List that compares dates with today names the day it was counted on.
  const anchor = list.views.some((view) => view.before)
    ? ` data-list-anchor="${escapeHtml(startOfTodayUtc(input.now).toISOString())}"`
    : '';
  // Figures withheld by current policy are said once, above the rows.
  const withheld =
    withheldFiguresNote(list, input.progressWithheld, input.supplyWithheld) +
    withheldNamesNote(list, input.labelsWithheld);
  // A rule that could not be judged on some row says so quietly, once.
  const toneNote = unavailable.size
    ? `<p class="muted list-tone-note" data-tone-unavailable="${escapeHtml([...unavailable].join(' '))}">Some colour rules could not be judged for every row: ${escapeHtml(
        tones
          .filter((rule) => unavailable.has(rule.ruleId))
          .map((rule) => rule.reason)
          .join(', '),
      )}.</p>`
    : '';
  return `<section class="panel data-panel" data-data-state="exact" data-list-result="${escapeHtml(coverage.schemaVersion)}" data-declared-list="true"${anchor}><div class="panel__heading"><div><h2>${escapeHtml(input.recordLabel)}</h2></div><div class="list-summary"><span class="list-count" data-list-total="${String(coverage.totalCount)}">${escapeHtml(count)}</span>${range ? `<span class="muted">${escapeHtml(range)}</span>` : ''}</div></div>${withheld}${toneNote}${controlBar}${empty}${input.records.length > 0 ? `<div class="data-table-wrap" data-list-rendering="responsive-single"${list.compact ? ` data-compact="${escapeHtml(list.compact)}"` : ''}${density ? ` data-density="${density}"` : ''}><table><thead><tr>${input.selectionCell ? '<th scope="col"><span class="sr-only">Select</span></th>' : ''}${header}${rowActions ? '<th scope="col">Actions</th>' : ''}${state.typing && typed.size > 0 ? '<th scope="col"><span class="sr-only">Save</span></th>' : ''}</tr></thead><tbody>${body}</tbody></table></div>` : ''}${paging}</section>`;
}

export function renderDocumentSection(
  view: RuntimeViewContract.RequestRuntimeView,
  target: {
    surfaceId: string;
    recordId: string;
    companyId: string | null;
    entityId: string;
  },
  scannerLabel: string | null,
): string {
  const projection = view.projections.documents;
  const declaration = projection
    ? DocumentsProjectionSchema.parse(projection.payload)
    : null;
  const path =
    '/documents?' +
    new URLSearchParams({
      surface: target.surfaceId,
      record: target.recordId,
      ...(target.companyId ? { company: target.companyId } : {}),
    });
  const templates = declaration?.templates;
  const actions = (templates?.pointers ?? [])
    .flatMap(({ templateId, activeRevisionId }) => {
      const template = templates?.revisions.find(
        (revision) =>
          revision.revisionId === activeRevisionId &&
          revision.entityId === target.entityId,
      );
      if (
        !template ||
        !declaration?.bindings.some(
          ({ entityId, surfaceIds }) =>
            entityId === target.entityId &&
            surfaceIds.some((id) => id === target.surfaceId),
        )
      )
        return [];
      const preview = new URLSearchParams(path.slice(path.indexOf('?') + 1));
      preview.set('mode', 'template-preview');
      preview.set('template', templateId);
      return [
        `<form data-document-generate="${escapeHtml(templateId)}"><span>${escapeHtml(template.label)}</span>
      <a href="/documents?${escapeHtml(preview.toString())}" target="_blank" rel="noopener">Preview template</a>
      ${scannerLabel ? '<button type="submit">Generate PDF</button>' : ''}</form>`,
      ];
    })
    .join('');
  const section = () => {
    const form = scannerLabel
      ? `<form data-document-upload data-field=""><label>Choose file <input type="file" name="file" accept="application/pdf,image/jpeg,image/png"></label><label data-document-camera hidden>Take photo <input type="file" name="photo" accept="image/jpeg,image/png" capture="environment"></label><button type="submit">Attach</button></form>`
      : '';
    return `<div data-document-field=""><h3>Attachments</h3><ul data-document-rows></ul>${form}</div>`;
  };
  // Each files field is its own block, drawn outside the collapsed panel.
  const blocks = renderFilesFields(view, target, {
    kind: 'record',
    recordId: target.recordId,
    uploads: Boolean(scannerLabel),
  });
  const fieldBlocks = blocks
    ? `<section class="panel data-panel files-panel" data-files-section><h2>Images and files</h2>${blocks}</section>`
    : '';
  return `${fieldBlocks}<section class="panel data-panel"><details data-documents="${escapeHtml(path)}"><summary><h2>${blocks ? 'Other attachments and documents' : 'Files'}</h2></summary>${scannerLabel ? `<p>${escapeHtml(scannerLabel)}</p>` : ''}<p role="status" data-documents-status></p>${actions}${section()}<button type="button" data-documents-more hidden>Show more files</button></details></section>`;
}

function renderAddressField(name: string, value: unknown, attributes: string) {
  const context = addressEditor.getStore();
  const binding = context?.projection.bindings.find((b) =>
    name.endsWith(b.fieldId),
  );
  const session = randomUUID();
  const accounts = context?.accounts ?? [];
  const lookup =
    binding && accounts.length
      ? `<label>Map provider<select name="${name}.installation"><option value="">Save text only</option>${accounts.map((a) => `<option value="${a.installationId}" data-company="${a.companyId}"${accounts.length === 1 && a.enrichment ? ' selected' : ''}>${escapeHtml(a.account)} · ${a.provider === 'fake' ? 'Demo Maps' : 'Google Maps'}</option>`).join('')}</select></label><input type="hidden" name="${name}.session" value="${session}"><input type="hidden" name="${name}.choice"><span data-address-results aria-live="polite"></span><template data-address-option><button type="button"></button></template>`
      : '';
  const address = SavedAddressSchema.safeParse(value);
  const draft = AddressInputSchema.safeParse(value);
  const current = address.success ? address.data : draft.data;
  const component = (
    key: string,
    label: string,
    text: string | undefined,
    max: number,
  ) =>
    '<label>' +
    label +
    '<input name="' +
    name +
    '.' +
    key +
    '" maxlength="' +
    max +
    '" value="' +
    escapeHtml(text ?? '') +
    '"></label>';
  return (
    `<span data-address-editor data-field="${escapeHtml(binding?.fieldId ?? '')}" data-query="${escapeHtml(binding?.suggestQueryId ?? '')}" data-record="${escapeHtml(context?.recordId ?? '')}">` +
    '<input type="text" autocomplete="street-address" maxlength="512" name="' +
    name +
    '"' +
    attributes +
    ' value="' +
    escapeHtml(current?.text ?? '') +
    '">' +
    lookup +
    '</span>' +
    '<details><summary>Address details and pin</summary>' +
    '<label>Street lines<textarea name="' +
    name +
    '.lines" maxlength="643">' +
    escapeHtml(current?.lines?.join('\n') ?? '') +
    '</textarea></label>' +
    component('city', 'City', current?.city, 120) +
    component('region', 'State or province', current?.region, 120) +
    component('postalCode', 'Postal code', current?.postalCode, 24) +
    component('country', 'Country code', current?.country, 2) +
    component('latitude', 'Your pin latitude', current?.pin?.latitude, 14) +
    component('longitude', 'Your pin longitude', current?.pin?.longitude, 14) +
    '</details>'
  );
}

interface ProposedEntry {
  readonly civil?: string;
  readonly zone?: string;
  readonly offsetSeconds?: number;
  readonly offsets?: readonly number[];
}

/**
 * ADR-0087: a logical dateTime entry -- a civil date and time in one-minute
 * steps, a zone for a per-record field, the recorded capture kept for the
 * untouched rule, and both offsets after a refused repeated hour.
 */
export function renderDateTimeEntry(
  binding: DateTimeBinding,
  name: string,
  value: unknown,
  attributes: string,
  workingCompany?: string,
): string {
  const saved = SavedDateTimeSchema.safeParse(value).data;
  const proposed = (saved ? null : (value as ProposedEntry | null)) ?? null;
  const civil = (saved?.civil ?? proposed?.civil ?? '').slice(0, 16);
  const zone = saved?.zone ?? proposed?.zone ?? '';
  const parts = [
    `<input type="datetime-local" step="60"${attributes} data-date-time-field="${escapeHtml(binding.zoneSource.kind)}" name="${name}" value="${escapeHtml(civil)}" autocomplete="off">`,
  ];
  if (saved) {
    // The recorded capture: re-sending it unchanged leaves it untouched.
    parts.push(
      `<input type="hidden" name="${name}:recorded" value="${escapeHtml(`${saved.civil}|${saved.zone}|${String(saved.offsetSeconds)}`)}">`,
      `<small class="form-hint">Recorded ${escapeHtml(formatRecordZone(saved))}</small>`,
    );
  }
  if (binding.zoneSource.kind === 'perRecordIana') {
    // Keep historical zone names selectable across tzdb revisions.
    const choices =
      zone && !dateTimeZones.includes(zone)
        ? [zone, ...dateTimeZones]
        : dateTimeZones;
    const options = choices
      .map(
        (option) =>
          `<option value="${escapeHtml(option)}"${option === zone ? ' selected' : ''}>${escapeHtml(option)}</option>`,
      )
      .join('');
    parts.push(
      `<select name="${name}:zone" aria-label="Time zone"><option value="">Company calendar zone</option>${options}</select>`,
    );
  } else if (workingCompany) {
    parts.push(
      `<input type="hidden" name="${name}:company" value="${escapeHtml(workingCompany)}">`,
    );
  }
  if (proposed?.offsets?.length) {
    parts.push(
      `<select name="${name}:offset" required aria-label="Which ${escapeHtml(civil.slice(11))}"><option value="">Choose the offset</option>${proposed.offsets
        .map(
          (offset) =>
            `<option value="${String(offset)}">${escapeHtml(offsetLabel(offset))}</option>`,
        )
        .join('')}</select>`,
    );
  }
  return `<span class="date-time-entry">${parts.join('')}</span>`;
}

export function openItemAccountsHtml(
  result: OpenItemAccountsResult,
  url: URL,
  link: (entity: string, id: string) => string | null,
  companyLabel?: string,
  partyPage?: { options: { id: string; label: string }[]; next: string | null },
) {
  const h = escapeHtml;
  if (result.kind !== 'accounts') {
    if (result.kind !== 'narrow')
      return '<p role="alert">View not available</p>';
    if (!partyPage) return '<p role="alert">Narrow the filter</p>';
    const params = new URLSearchParams(url.search);
    for (const key of [
      'account',
      'currency',
      'balancePage',
      'balanceRevision',
      'overdue',
      'cursor',
      'q',
    ])
      params.delete(key);
    const hidden = [...params]
      .map(
        ([key, value]) =>
          '<input type="hidden" name="' +
          h(key) +
          '" value="' +
          h(value) +
          '">',
      )
      .join('');
    const choices = partyPage.options.map((option) => {
      const target = new URLSearchParams(params);
      target.set('account', option.id);
      return (
        '<li><a href="?' +
        h(target.toString()) +
        '">' +
        h(option.label) +
        '</a></li>'
      );
    });
    params.set('q', url.searchParams.get('q') ?? '');
    if (partyPage.next) params.set('cursor', partyPage.next);
    return (
      '<p role="alert">Too many items to show. Choose a customer to view their balances.</p>' +
      '<form method="get">' +
      hidden +
      '<label>Customer name <input name="q" value="' +
      h(url.searchParams.get('q') ?? '') +
      '"></label><button>Find customer</button></form>' +
      (choices.length
        ? '<ul>' + choices.join('') + '</ul>'
        : '<p>No matching customers.</p>') +
      (partyPage.next
        ? '<a href="?' + h(params.toString()) + '">More customers</a>'
        : '')
    );
  }
  const { accounts, horizon, selectedParty } = result;
  const context =
    '<p>' +
    h(companyLabel ?? result.coverage.company) +
    ' · Declared open items · ' +
    h(horizon.businessDate) +
    ' · ' +
    h(horizon.zone) +
    ' · day starts ' +
    h(horizon.boundary) +
    '</p><p>Balances cover the released open-item sources. Legacy and opening balances require reconciliation for this company.</p>';
  const href = (
    party: string | null,
    overdue: boolean,
    currency?: string | null,
  ) => {
    const p = new URLSearchParams(url.searchParams);
    for (const name of [
      'account',
      'currency',
      'overdue',
      'balancePage',
      'balanceRevision',
    ])
      p.delete(name);
    if (party) p.set('account', party);
    if (currency !== undefined) p.set('currency', currency ?? '');
    if (overdue) p.set('overdue', 'yes');
    return h('?' + p.toString());
  };
  const selected = selectedParty?.id ?? null;
  const code = (c: string | null) => h(c ?? 'No currency');
  const amount = (v: string | null) =>
    v === null ? 'Unavailable (mixed currencies)' : h(v);
  if (selected && accounts.length > 0 && url.searchParams.has('currency')) {
    const account = accounts.find(
      (a) =>
        a.partyId === selected &&
        (a.currency ?? '') === url.searchParams.get('currency'),
    );
    if (!account) return '<p role="alert">Account view not available</p>';
    const { partyTitle, currency, details, bands } = account;
    const age = (n: number | null) =>
      n === null
        ? 'No due date'
        : n === 0
          ? 'Due today'
          : n > 0
            ? String(n) + ' days overdue'
            : 'Not yet due';
    return (
      context +
      '<a href="' +
      href(selected, false) +
      '">All balances</a><h2>' +
      h(partyTitle) +
      ' · ' +
      code(currency) +
      '</h2>' +
      '<dl><dt>Open charges</dt><dd>' +
      amount(account.debit) +
      '</dd><dt>Unapplied credit</dt><dd>' +
      amount(account.credit) +
      '</dd><dt>Net owed</dt><dd>' +
      amount(account.net) +
      (account.net?.startsWith('-') ? ' (credit on account)' : '') +
      '</dd><dt>Overdue charges</dt><dd>' +
      amount(account.overdue) +
      '</dd></dl>' +
      '<h3>Age of open charges</h3><dl>' +
      bands
        .map(
          (b) =>
            '<dt>' +
            h(
              DEFAULT_AGE_BANDS.find((d) => d.bandId === b.bandId)?.label ??
                'No due date',
            ) +
            '</dt><dd>' +
            amount(b.value) +
            '</dd>',
        )
        .join('') +
      '</dl>' +
      '<table><caption>Items explaining the balance</caption><thead><tr><th>Document</th><th>Document date</th><th>Due</th><th>Original</th><th>Applied</th><th>Still open</th></tr></thead><tbody>' +
      details
        .map((r) => {
          const target = link(r.entityId, r.recordId),
            title = h(r.label + ' ' + r.number);
          return (
            '<tr><th scope="row">' +
            (target ? '<a href="' + h(target) + '">' + title + '</a>' : title) +
            '</th><td>' +
            h(r.documentDate ?? '—') +
            '</td><td>' +
            h(r.dueDate ?? '—') +
            (r.side === 'debit' ? ' · ' + h(age(r.age)) : '') +
            '</td><td>' +
            h(r.total) +
            '</td><td>' +
            h(r.applied) +
            '</td><td>' +
            h(r.residual) +
            (currency === null && r.currency ? ' ' + h(r.currency) : '') +
            ' ' +
            r.side +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>'
    );
  }
  const overdue = url.searchParams.get('overdue') === 'yes';
  const listContext = selectedParty
    ? context +
      '<a href="' +
      href(null, false) +
      '">All customers</a><h2>' +
      h(selectedParty.title) +
      '</h2>'
    : context;
  const visible = accounts.filter(
    (a) =>
      !overdue ||
      (a.overdue === null
        ? a.details.some(
            (r) => r.side === 'debit' && r.age !== null && r.age > 0,
          )
        : /[1-9]/u.test(a.overdue)),
  );
  const size = REPORT_READER_POLICY.page;
  const revision = reportHash([
    result.coverage,
    horizon.calendarId,
    horizon.calendarVersion,
    horizon.businessDate,
    selected,
    overdue,
    visible,
  ]);
  const page = Number(url.searchParams.get('balancePage') ?? 1);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    (page > 1 && (page - 1) * size >= visible.length) ||
    ((page > 1 || url.searchParams.has('balanceRevision')) &&
      url.searchParams.get('balanceRevision') !== revision)
  )
    return (
      listContext +
      '<p role="alert">Balances changed. <a href="' +
      href(selected, overdue) +
      '">Refresh balances</a></p>'
    );
  const pageLink = (n: number, text: string) => {
    const params = new URLSearchParams(url.searchParams);
    params.set('balancePage', String(n));
    params.set('balanceRevision', revision);
    return '<a href="?' + h(params.toString()) + '">' + text + '</a>';
  };
  const pager =
    visible.length > size
      ? '<nav aria-label="Balance pages">' +
        (page > 1 ? pageLink(page - 1, 'Previous') + ' ' : '') +
        (page * size < visible.length ? pageLink(page + 1, 'Next') : '') +
        '</nav>'
      : '';
  return (
    listContext +
    '<nav aria-label="Balance views"><a href="' +
    href(selected, false) +
    '">All balances</a> · <a href="' +
    href(selected, true) +
    '">Overdue charges</a></nav>' +
    (visible.length
      ? '<table><thead><tr><th>Customer</th><th>Currency</th><th>Open charges</th><th>Unapplied credit</th><th>Net owed</th><th>Overdue charges</th></tr></thead><tbody>' +
        visible
          .slice((page - 1) * size, page * size)
          .map(
            (a) =>
              '<tr><th scope="row"><a href="' +
              href(a.partyId, overdue, a.currency) +
              '">' +
              h(a.partyTitle) +
              '</a></th><td>' +
              code(a.currency) +
              '</td><td>' +
              amount(a.debit) +
              '</td><td>' +
              amount(a.credit) +
              '</td><td>' +
              amount(a.net) +
              (a.net?.startsWith('-') ? ' (credit on account)' : '') +
              '</td><td>' +
              amount(a.overdue) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>' +
        pager
      : selectedParty && accounts.length === 0
        ? '<p>Nothing owed.</p>'
        : '<p>No open items in this view.</p>')
  );
}

function openAccountsForm(
  ask: OpenAccountsAsk,
  companies: readonly { readonly recordId: string; readonly label: string }[],
  answer: OpenAccountsAnswer | null,
): string {
  const day = answer?.kind === 'accounts' ? answer.day : (ask.day ?? '');
  const since =
    answer?.kind === 'accounts' && answer.statement
      ? answer.statement.since
      : (ask.since ?? '');
  const known = companies.some((c) => c.recordId === ask.company);
  return `<form method="get" action="/" class="open-accounts-form">
    <input type="hidden" name="${OPEN_ACCOUNTS_PARAMETER}" value="${ask.direction}">
    ${ask.party ? `<input type="hidden" name="party" value="${escapeHtml(ask.party)}">` : ''}
    ${
      companies.length
        ? `<label>Company <select name="company" required>${known ? '' : '<option value="">Choose a company</option>'}${companies
            .map(
              (c) =>
                `<option value="${escapeHtml(c.recordId)}"${c.recordId === ask.company ? ' selected' : ''}>${escapeHtml(c.label)}</option>`,
            )
            .join('')}</select></label>`
        : `<input type="hidden" name="company" value="${escapeHtml(ask.company ?? '')}">`
    }
    ${ask.party ? `<label>From <input type="date" name="since" value="${escapeHtml(since)}"></label>` : ''}
    <label>${ask.party ? 'Through' : 'At the end of'} <input type="date" name="day" value="${escapeHtml(day)}"></label>
    <label>Late by, in days <input name="ends" inputmode="numeric" value="${escapeHtml(ask.ends ?? DEFAULT_AGEING_DAYS.join(', '))}" aria-describedby="open-accounts-ends"></label>
    <button type="submit">Show</button>
    <small id="open-accounts-ends" class="form-hint">Where each group ends, for example 30, 60, 90.</small>
  </form>`;
}

/** Every party of the page, or the one line of a statement's own account. */
function openAccountsAgeing(
  answer: OpenAccounts,
  ask: OpenAccountsAsk,
  whole: boolean,
): string {
  const words = OPEN_ACCOUNTS_WORDS[answer.direction];
  const heads = [
    ...answer.bands.map((band) => band.label),
    'No due date',
    words.charges,
    words.credits,
    whole ? words.net : 'Balance',
  ];
  const cells = (row: Omit<AgeingRow, 'partyId' | 'partyTitle'>) =>
    [...row.bands, row.charges, row.credits, row.net]
      .map(
        (value) =>
          `<td class="print-amount">${escapeHtml(groupedAmount(value))}</td>`,
      )
      .join('');
  const party = (row: AgeingRow) =>
    `<a href="${escapeHtml(openAccountsHref({ ...ask, day: answer.day, party: row.partyId, print: false }))}">${escapeHtml(row.partyTitle)}</a>`;
  return answer.ageing
    .map(({ currency, rows, total }) => {
      const code = escapeHtml(currencyName(currency));
      const head = heads
        .map(
          (name) =>
            `<th scope="col" class="print-amount">${escapeHtml(name)}</th>`,
        )
        .join('');
      const table = whole
        ? `<thead><tr><th scope="col">${words.party}</th>${head}</tr></thead><tbody>${rows
            .map(
              (row) =>
                `<tr><th scope="row">${party(row)}</th>${cells(row)}</tr>`,
            )
            .join(
              '',
            )}</tbody><tfoot><tr><th scope="row">Total ${code}</th>${cells(total)}</tr></tfoot>`
        : `<thead><tr>${head}</tr></thead><tbody><tr>${cells(total)}</tr></tbody>`;
      return `<section class="print-section" data-currency="${escapeHtml(currency ?? '')}"><h2>${whole ? code : `Still open on ${escapeHtml(answer.day)} · ${code}`}</h2><div class="print-table"><table>${table}</table></div></section>`;
    })
    .join('');
}

/** The page says the ledger agrees, by how much it does not, or why neither. */
function openAccountsLedger(answer: OpenAccounts): string {
  const { ledger, direction } = answer;
  const words = OPEN_ACCOUNTS_WORDS[direction];
  if (!ledger) return '';
  const agreed = (row: LedgerAgreement) => {
    const code = escapeHtml(currencyName(row.currency));
    if (row.difference === null)
      return `<li data-ledger="differs"><strong>${code}: ${escapeHtml(groupedAmount(row.listed))} cannot be compared.</strong> These documents have no currency, so the ledger does not hold them.</li>`;
    return zeroAmount(row.difference)
      ? `<li data-ledger="agrees">${code}: this total equals the ledger’s ${words.account}, ${escapeHtml(groupedAmount(row.ledger!))}.</li>`
      : `<li data-ledger="differs" role="alert"><strong>${code}: this total does not equal the ledger.</strong> Here ${escapeHtml(groupedAmount(row.listed))}, the ledger’s ${words.account} ${escapeHtml(groupedAmount(row.ledger!))}, a difference of ${escapeHtml(groupedAmount(row.difference))}.</li>`;
  };
  let body: string;
  if (ledger.kind === 'compared')
    body = ledger.rows.length
      ? `<ul>${ledger.rows.map(agreed).join('')}</ul>`
      : `<p data-ledger="agrees">Nothing is open here, and the ledger’s ${words.account} is zero.</p>`;
  else
    body =
      ledger.kind === 'notReadable'
        ? '<p data-ledger="notReadable">Not compared with the ledger: you do not have access to the posted books of this company.</p>'
        : '<p data-ledger="notStarted">Not compared with the ledger: this company has not started its books.</p>';
  const unposted =
    ledger.kind === 'compared' && answer.unposted.length
      ? `<p>Documents of these types never post to the ledger, so any that are open here would cause a difference: ${escapeHtml(answer.unposted.join(', '))}.</p>`
      : '';
  return `<section class="print-section" aria-label="Compared with the ledger"><h2>Compared with the ledger</h2>${body}${unposted}</section>`;
}

function openAccountsStatement(
  account: OpenItemStatement,
  since: string,
  day: string,
  link: (entityId: string, recordId: string) => string | null,
): string {
  const money = (value: string | null) =>
    `<td class="print-amount">${value === null ? '' : escapeHtml(groupedAmount(value))}</td>`;
  return `<section class="print-section" data-statement-currency="${escapeHtml(account.currency ?? '')}"><h2>${escapeHtml(currencyName(account.currency))}</h2><div class="print-table"><table><thead><tr><th scope="col">Date</th><th scope="col">Document</th><th scope="col">Due</th><th scope="col" class="print-amount">Charges</th><th scope="col" class="print-amount">Payments and credits</th><th scope="col" class="print-amount">Balance</th></tr></thead><tbody>
    <tr><td>${escapeHtml(since)}</td><th scope="row">Opening balance</th><td></td><td></td><td></td>${money(account.opening)}</tr>${account.lines
      .map((line) => {
        const href = link(line.entityId, line.recordId);
        const name = escapeHtml(line.label + ' ' + line.number);
        return `<tr><td>${escapeHtml(line.day)}</td><th scope="row">${href ? `<a href="${escapeHtml(href)}">${name}</a>` : name}${line.kind === 'withdrawn' ? ' withdrawn' : ''}</th><td>${escapeHtml(line.dueDate ?? '')}</td>${money(line.charge)}${money(line.credit)}${money(line.balance)}</tr>`;
      })
      .join(
        '',
      )}</tbody><tfoot><tr><td>${escapeHtml(day)}</td><th scope="row">Closing balance</th><td></td>${money(account.charges)}${money(account.credits)}${money(account.closing)}</tr></tfoot></table></div></section>`;
}

/** The body of the page, or of the printable statement. */
export function openAccountsBody(
  ask: OpenAccountsAsk,
  answer: OpenAccountsAnswer | null,
  companies: readonly { readonly recordId: string; readonly label: string }[],
  link: (entityId: string, recordId: string) => string | null,
): { readonly title: string; readonly html: string } {
  const words = OPEN_ACCOUNTS_WORDS[ask.direction];
  const company =
    companies.find((c) => c.recordId === ask.company)?.label ?? '';
  const statement = answer?.kind === 'accounts' ? answer.statement : null;
  const title = statement
    ? `Statement: ${statement.partyTitle}`
    : ask.party
      ? 'Statement'
      : words.title;
  if (answer?.kind !== 'accounts')
    return {
      title,
      html: `<header><h1>${escapeHtml(title)}</h1></header>${openAccountsForm(ask, companies, answer)}${answer ? `<p role="alert" data-open-accounts="${answer.kind}">${escapeHtml(OPEN_ACCOUNTS_REFUSALS[answer.kind])}</p>` : '<p>Choose a company.</p>'}`,
    };
  const facts = `<p>${escapeHtml(company)}${company ? ' · ' : ''}${statement ? `${escapeHtml(statement.since)} to ${escapeHtml(answer.day)}` : `at the end of ${escapeHtml(answer.day)}`} · ${escapeHtml(answer.zone)}</p>`;
  if (ask.party) {
    const accounts = statement?.accounts ?? [];
    const body = accounts.length
      ? accounts
          .map((a) =>
            openAccountsStatement(a, statement!.since, answer.day, link),
          )
          .join('') + openAccountsAgeing(answer, ask, false)
      : `<p>No documents up to ${escapeHtml(answer.day)}.</p>`;
    if (ask.print)
      return {
        title,
        html: `<article class="print-document" data-statement><header class="print-header"><p class="eyebrow">${escapeHtml(company)}</p><h1>${escapeHtml(title)}</h1><p>${escapeHtml(statement?.since ?? '')} to ${escapeHtml(answer.day)}</p></header>${body}<footer class="print-footer"><p class="print-guidance">Use your browser's Print command to print this statement or save it as PDF.</p></footer></article>`,
      };
    return {
      title,
      html: `<header><h1>${escapeHtml(title)}</h1>${facts}</header><p><a href="${escapeHtml(openAccountsHref({ ...ask, party: null, since: null }))}">${escapeHtml(words.title)}</a>${accounts.length ? ` · <a href="${escapeHtml(openAccountsHref({ ...ask, day: answer.day, since: statement!.since, print: true }))}">Print statement</a>` : ''}</p>${openAccountsForm(ask, companies, answer)}${body}`,
    };
  }
  return {
    title,
    html: `<header><h1>${escapeHtml(title)}</h1>${facts}</header>${openAccountsForm(ask, companies, answer)}${openAccountsLedger(answer)}${answer.ageing.length ? openAccountsAgeing(answer, ask, true) : `<p>Nothing was open at the end of ${escapeHtml(answer.day)}.</p>`}`,
  };
}

/* SALES-TAX-T8: the tax report. Its words are in `tax-report.ts`. */
type TaxReportLinks = {
  /** The name of a type of document, and the page of one of them. */
  readonly typeName: (type: string) => string;
  readonly link: (type: string, record: string) => string | null;
};

function taxDocumentHtml(
  document: TaxReport['broken'][number]['document'],
  { typeName, link }: TaxReportLinks,
  none: string,
): string {
  if (!document) return escapeHtml(none);
  const name = `${typeName(document.type)} ${document.number ?? ''}`.trim();
  const href = link(document.type, document.record);
  return href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(name)}</a>`
    : escapeHtml(name);
}

/** Said above every figure: the books agree, or what does not, by name. */
function taxTieHtml(report: TaxReport, links: TaxReportLinks): string {
  if (report.ties)
    return report.accounts.length
      ? '<p role="status" data-tax-tie="agrees">The tax of these bills agrees with the tax accounts in the books.</p>'
      : '<p role="status" data-tax-tie="empty">No tax account moved in this period.</p>';
  const more = report.brokenCount - report.broken.length;
  return `<section class="print-section" role="alert" data-tax-tie="differs"><h2>Does not agree with the books</h2><p>${TIE_WARNING}</p><ul>${report.accounts
    .filter((row) => !zeroAmount(row.difference))
    .map(
      (row) =>
        `<li data-tax-account-differs>${escapeHtml(leftOverSentence(row))}</li>`,
    )
    .join('')}${report.broken
    .map((row) => {
      // The sentence is escaped whole; its first words become the link.
      const [, after] = escapeHtml(brokenSentence(row, '\u0000')).split(
        '\u0000',
      );
      return `<li data-tax-broken="${row.why}">${escapeHtml(row.day)}: ${taxDocumentHtml(row.document, links, 'A document you may not open')}${after ?? ''}</li>`;
    })
    .join(
      '',
    )}${more > 0 ? `<li>And ${String(more)} more.</li>` : ''}</ul></section>`;
}

/** Bills older than the books: named once, with what to ask the accountant. */
function taxEarlyHtml(report: TaxReport, links: TaxReportLinks): string {
  if (!report.earlyCount) return '';
  const more = report.earlyCount - report.early.length;
  return `<section class="print-section" data-tax-early><h2>Older than the books</h2><p>${escapeHtml(earlyNote(report.meta.booksStart))}</p><ul>${report.early
    .map(
      (row) =>
        `<li>${escapeHtml(row.day)}: ${taxDocumentHtml(row.document, links, 'A document you may not open')}, ${escapeHtml(row.currency)} ${escapeHtml(groupedAmount(row.stored))}</li>`,
    )
    .join(
      '',
    )}${more > 0 ? `<li>And ${String(more)} more.</li>` : ''}</ul></section>`;
}

const taxCountingHtml = () =>
  `<section class="print-section" data-tax-counting><h2>${TAX_COUNTING.title}</h2><p>${TAX_COUNTING.lead}</p><ul>${TAX_COUNTING.points.map((point) => `<li>${point}</li>`).join('')}</ul></section>`;

function taxUnpostedHtml(report: TaxReport, links: TaxReportLinks): string {
  const { unposted } = report;
  if (!unposted)
    return '<p data-tax-unposted="unknown">Issued documents without an entry in the books could not be counted.</p>';
  if (!unposted.counts.length)
    return '<p data-tax-unposted="none">Every document issued in this period is in the books.</p>';
  const all = unposted.counts.reduce((sum, row) => sum + row.count, 0);
  return `<section class="print-section" data-tax-unposted="some"><h2>Issued, but not in the books</h2><p>Nothing here is counted above.</p><ul>${unposted.counts
    .map(
      (row) =>
        `<li>${escapeHtml(currencyName(row.currency))}: ${String(row.count)} ${escapeHtml(unpostedWords(row.reason))}.</li>`,
    )
    .join(
      '',
    )}</ul><p>${unposted.rows.map((row) => taxDocumentHtml(row.document, links, 'A document you may not open')).join(', ')}${all > unposted.rows.length ? `, and ${String(all - unposted.rows.length)} more` : ''}</p></section>`;
}

/** The body of the page, or of its print. */
export function taxReportBody(
  ask: TaxReportAsk,
  answer: TaxReportAnswer | null,
  companies: readonly { readonly recordId: string; readonly label: string }[],
  links: TaxReportLinks,
): { readonly title: string; readonly html: string } {
  const company =
    companies.find((c) => c.recordId === ask.company)?.label ?? '';
  const report = answer?.kind === 'report' ? answer : null;
  const from = report?.meta.from ?? ask.from ?? '';
  const through = report?.meta.through ?? ask.through ?? '';
  const at: TaxReportAsk = { ...ask, from, through, page: 1, output: 'page' };
  const known = companies.some((c) => c.recordId === ask.company);
  const form = `<form method="get" action="/" class="open-accounts-form"><input type="hidden" name="${TAX_REPORT_PARAMETER}" value="">${
    companies.length
      ? `<label>Company <select name="company" required>${known ? '' : '<option value="">Choose a company</option>'}${companies
          .map(
            (c) =>
              `<option value="${escapeHtml(c.recordId)}"${c.recordId === ask.company ? ' selected' : ''}>${escapeHtml(c.label)}</option>`,
          )
          .join('')}</select></label>`
      : `<input type="hidden" name="company" value="${escapeHtml(ask.company ?? '')}">`
  }<label>From <input type="date" name="from" value="${escapeHtml(from)}"></label><label>Through <input type="date" name="through" value="${escapeHtml(through)}"></label><button type="submit">Show</button></form>`;
  if (!report)
    return {
      title: TAX_REPORT_TITLE,
      html: `<header><h1>${TAX_REPORT_TITLE}</h1></header>${form}${answer && answer.kind !== 'report' ? `<p role="alert" data-tax-report="${answer.kind}">${escapeHtml(answer.kind === 'narrow' ? narrowSentence(answer) : TAX_REPORT_REFUSALS[answer.kind])}</p>` : '<p>Choose a company.</p>'}`,
    };
  const print = ask.output === 'print';
  const named: TaxReportLinks = print ? { ...links, link: () => null } : links;
  const amount = (value: string, behind?: TaxReportAsk['behind']) => {
    const shown = escapeHtml(groupedAmount(value));
    return `<td class="print-amount">${behind && !print ? `<a href="${escapeHtml(taxReportHref({ ...at, behind }))}">${shown}</a>` : shown}</td>`;
  };
  const heads = (names: readonly string[], plain: number) =>
    names
      .map(
        (name, n) =>
          `<th scope="col"${n < plain ? '' : ' class="print-amount"'}>${escapeHtml(name)}</th>`,
      )
      .join('');
  const { behind } = ask;
  const tax = report.taxes.find(
    (row) => row.tax === behind?.tax && row.currency === behind.currency,
  );
  const account = report.accounts.find(
    (row) => row.account === behind?.account,
  );
  const title =
    behind && report.behind
      ? `${TAX_FIGURE_WORDS[behind.figure]}${account ? `: account ${account.code} ${account.label}` : TAX_SALES_ROWS.some((name) => name === behind.figure) ? '' : `: ${tax ? taxReportName(tax) : (behind.tax ?? 'Tax not named')}`}`
      : TAX_REPORT_TITLE;
  const tie = taxTieHtml(report, named);
  let body: string;
  if (behind && report.behind) {
    const { rows, sum, count, page, pages } = report.behind;
    body = count
      ? `<section class="print-section" data-tax-behind><h2>${escapeHtml(behind.currency)}</h2><div class="print-table"><table><thead><tr>${heads(['Date', 'Document', 'What', 'Entry', 'Amount'], 4)}</tr></thead><tbody>${rows
          .map(
            (row) =>
              `<tr><td>${escapeHtml(row.day)}</td><th scope="row">${taxDocumentHtml(row.document, named, row.source ? 'A document you may not open' : 'Journal entry')}</th><td>${escapeHtml(originWords(row))}</td><td>${escapeHtml(row.entry ?? '')}</td>${amount(row.amount)}</tr>`,
          )
          .join(
            '',
          )}</tbody><tfoot><tr><th scope="row" colspan="4">Total of all ${String(count)}</th>${amount(sum)}</tr></tfoot></table></div></section>${
          pages > 1 && !print
            ? `<p>Page ${String(page)} of ${String(pages)}${[page - 1, page + 1]
                .filter((n) => n >= 1 && n <= pages)
                .map(
                  (n) =>
                    ` · <a href="${escapeHtml(taxReportHref({ ...at, page: n }))}">${n < page ? 'Previous' : 'Next'}</a>`,
                )
                .join('')}</p>`
            : ''
        }`
      : '<p>Nothing is behind this figure in this period.</p>';
  } else {
    const currencies = Object.keys(report.currencies).sort();
    body =
      currencies
        .map((currency) => {
          const code = escapeHtml(currency);
          const taxes = report.taxes.filter((row) => row.currency === currency);
          const accounts = report.accounts.filter(
            (row) => row.currency === currency,
          );
          const sales = report.sales.find((row) => row.currency === currency);
          return `<section class="print-section" data-tax-currency="${code}"><h2>${code}</h2>${
            taxes.length
              ? `<div class="print-table"><table data-tax-table="taxes"><thead><tr>${heads(['Tax', 'Place', ...TAX_COLUMNS.map((c) => TAX_FIGURE_WORDS[c])], 2)}</tr></thead><tbody>${taxes
                  .map(
                    (row) =>
                      `<tr><th scope="row">${escapeHtml(taxReportName(row))}</th><td>${escapeHtml(row.place ?? '')}</td>${TAX_COLUMNS.map(
                        (figure) =>
                          amount(row[figure], {
                            figure,
                            currency,
                            tax: row.tax,
                            account: null,
                          }),
                      ).join('')}</tr>`,
                  )
                  .join(
                    '',
                  )}</tbody></table></div><p>${escapeHtml(TAX_HAND_NOTE)}</p>`
              : ''
          }${sales ? `<h3>Sales</h3><div class="print-table"><table data-tax-table="sales"><tbody>${TAX_SALES_ROWS.map((figure) => `<tr><th scope="row">${TAX_FIGURE_WORDS[figure]}</th>${amount(sales[figure], { figure, currency, tax: null, account: null })}</tr>`).join('')}</tbody></table></div>${sales.bareCount ? `<p data-tax-bare>${escapeHtml(bareNote(sales.bareCount))}</p>` : ''}` : ''}${
            accounts.length
              ? `<h3>Compared with the books</h3><div class="print-table"><table data-tax-table="accounts"><thead><tr>${heads(['Account', ...TAX_ACCOUNT_COLUMNS.map((c) => TAX_FIGURE_WORDS[c]), 'Left over'], 1)}</tr></thead><tbody>${accounts
                  .map(
                    (row) =>
                      `<tr><th scope="row">${escapeHtml(row.code)} ${escapeHtml(row.label)}</th>${TAX_ACCOUNT_COLUMNS.map(
                        (figure) =>
                          amount(row[figure], {
                            figure,
                            currency,
                            tax: null,
                            account: row.account,
                          }),
                      ).join('')}${amount(row.difference)}</tr>`,
                  )
                  .join('')}</tbody></table></div>`
              : ''
          }</section>`;
        })
        .join('') || '<p>No sale and no bill with tax in this period.</p>';
    body += taxEarlyHtml(report, named) + taxUnpostedHtml(report, named);
  }
  const facts = `${escapeHtml(company)}${company ? ' · ' : ''}${escapeHtml(from)} to ${escapeHtml(through)} · ${escapeHtml(report.meta.zone)}`;
  const guidance = `${taxCountingHtml()}<p>${escapeHtml(madeAt(report))}. Nothing is filed from here.</p>`;
  const opened = report.meta.opened
    ? `<p data-tax-opened>${openedNote(ask.through)}</p>`
    : '';
  if (print)
    return {
      title,
      html: `<article class="print-document" data-tax-report="print"><header class="print-header"><p class="eyebrow">${escapeHtml(company)}</p><h1>${escapeHtml(title)}</h1><p>${escapeHtml(from)} to ${escapeHtml(through)}</p></header>${tie}${body}<footer class="print-footer">${guidance}<p class="print-guidance">Use your browser's Print command to print this report or save it as PDF.</p></footer></article>`,
    };
  return {
    title,
    html: `<header><h1>${escapeHtml(title)}</h1><p>${facts}</p></header><p>${behind ? `<a href="${escapeHtml(taxReportHref({ ...at, behind: null }))}">${TAX_REPORT_TITLE}</a> · ` : ''}<a href="${escapeHtml(taxReportHref({ ...at, output: 'print' }))}">Print</a> · <a download href="${escapeHtml(taxReportHref({ ...at, output: 'csv' }))}">Export CSV</a></p>${behind ? '' : form + opened}${tie}${body}${guidance}`,
  };
}

/** MERGE-RECORDS-1: the record page's one line about a merged duplicate. */
export function mergedNoticeHtml(
  standing: RecordMergeStanding,
  link: (recordId: string) => string | null,
): string {
  const { into } = standing;
  if (!into) return '';
  const href = link(into.recordId);
  const name = href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(into.label)}</a>`
    : escapeHtml(into.label);
  return `<p class="panel" role="status" data-merged-into="${escapeHtml(into.recordId)}">Merged into ${name} on ${escapeHtml(mergeDay(into.at, standing.zone ?? null))}. ${into.stockMoved ? 'Its stock moved there, so it cannot be restored.' : 'Restoring it takes the merge back.'}</p>`;
}

const mergeSideHtml = (
  side: MergeSide,
  link: (entityId: string, recordId: string) => string | null,
  entityId: string,
) => {
  const href = link(entityId, side.recordId);
  return href
    ? `<a href="${escapeHtml(href)}">${escapeHtml(side.label)}</a>`
    : escapeHtml(side.label);
};

/** MERGE-RECORDS-1: choose the record that stays, preview, confirm, done. */
export function recordMergeBody(
  ask: RecordMergeAsk,
  standing: RecordMergeStanding | null,
  answer: RecordMergeAnswer | null,
  found: readonly {
    readonly recordId: string;
    readonly name: string;
    readonly detail: string;
  }[],
  link: (entityId: string, recordId: string) => string | null,
  requestKey: string,
): { readonly title: string; readonly html: string } {
  const title = 'Merge duplicate';
  const page = (html: string) => ({
    title,
    html: `<header><h1>${title}</h1></header>${html}`,
  });
  const again = `<p><a href="${escapeHtml(recordMergeHref(ask))}">Choose another record</a></p>`;
  if (answer?.kind === 'refused')
    return page(
      `<p role="alert" data-merge-refused="${escapeHtml(answer.reason)}">${escapeHtml(RECORD_MERGE_REFUSALS[answer.reason] ?? RECORD_MERGE_REFUSALS.unavailable!)}</p>${answer.reason === 'changed' ? `<p><a href="${escapeHtml(recordMergeHref(ask))}">Preview again</a></p>` : again}`,
    );
  if (answer?.kind === 'merged')
    return page(
      `<p role="status" data-merged>${mergeSideHtml(answer.duplicate, link, ask.entityId)} was merged into ${mergeSideHtml(answer.keep, link, ask.entityId)}.${answer.stockMoved ? ' Its stock moved with it.' : ''}</p>`,
    );
  if (answer?.kind === 'preview') {
    const { duplicate, keep } = answer;
    const sides = `<dl class="record-fields"><div><dt>Goes away</dt><dd>${mergeSideHtml(duplicate, link, ask.entityId)}</dd></div><div><dt>Stays</dt><dd>${mergeSideHtml(keep, link, ask.entityId)}</dd></div></dl>`;
    const other = `<p><a href="${escapeHtml(recordMergeHref({ entityId: ask.entityId, duplicateId: keep.recordId, keepId: duplicate.recordId }))}">Keep ${escapeHtml(duplicate.label)} instead</a></p>`;
    if (!answer.confirmation) {
      const groups = answer.blockers
        .map((group) => {
          const more = group.count - group.shown.length;
          const names = group.shown.map(
            (one) =>
              mergeSideHtml(one, link, group.entityId) +
              (one.why?.length ? ` (${escapeHtml(mergeReason(one.why))})` : ''),
          );
          if (more > 0)
            names.push(
              `${String(more)} more${group.shown.length < Math.min(5, group.count) ? ' (some you cannot open)' : ''}`,
            );
          return `<li data-merge-blocker="${escapeHtml(group.entityId)}"><strong>${escapeHtml(group.typeLabel)}</strong>: ${names.join(', ')}</li>`;
        })
        .join('');
      const guards = answer.guards
        .map(
          (guard) =>
            `<li data-merge-guard="${escapeHtml(guard)}">${escapeHtml(RECORD_MERGE_GUARDS[guard] ?? 'Something else still uses it.')}</li>`,
        )
        .join('');
      return page(
        `${sides}<p role="alert" data-merge-blocked>${escapeHtml(duplicate.label)} cannot be merged yet: something on these is not finished, or not billed, paid or returned yet. Finish them first, or change them to name ${escapeHtml(keep.label)}:</p><ul>${groups}${guards}</ul>${other}${again}`,
      );
    }
    return page(
      `${sides}<h2>What happens</h2><ul data-merge-effects>${mergeEffects(
        answer,
      )
        .map((effect) => `<li>${escapeHtml(effect)}</li>`)
        .join(
          '',
        )}</ul><form method="post" action="${escapeHtml(recordMergeHref(ask))}"><input type="hidden" name="mergeToken" value="${escapeHtml(answer.confirmation.token)}"><input type="hidden" name="mergeDigest" value="${escapeHtml(answer.confirmation.digest)}">${answer.confirmation.stockToken ? `<input type="hidden" name="mergeStockToken" value="${escapeHtml(answer.confirmation.stockToken)}">` : ''}<input type="hidden" name="mergeKey" value="${escapeHtml(requestKey)}"><button type="submit" class="primary-action">Merge</button></form>${other}${again}`,
    );
  }
  if (!standing)
    return page(
      `<p role="alert" data-merge-refused="notFound">${escapeHtml(RECORD_MERGE_REFUSALS.notFound!)}</p>`,
    );
  const from = standing.from.length
    ? `<h2>Merged into this record</h2><ul data-merged-from>${standing.from.map((one) => `<li>${escapeHtml(one.label)} on ${escapeHtml(mergeDay(one.at, standing.zone ?? null))}</li>`).join('')}</ul>`
    : '';
  const self = mergeSideHtml(standing.record, link, ask.entityId);
  if (!standing.mayMerge)
    return page(
      `<p>${self}</p><p role="alert" data-merge-refused="${standing.into ? 'mergedElsewhere' : standing.record.archived ? 'archived' : 'notAllowed'}">${escapeHtml(RECORD_MERGE_REFUSALS[standing.into ? 'mergedElsewhere' : standing.record.archived ? 'archived' : 'notAllowed']!)}</p>${from}`,
    );
  const results = found.length
    ? `<ul data-merge-choices>${found.map((one) => `<li><a href="${escapeHtml(recordMergeHref({ ...ask, keepId: one.recordId }))}">${escapeHtml(one.name)}</a>${one.detail ? ` <span>${escapeHtml(one.detail)}</span>` : ''}</li>`).join('')}</ul>`
    : `<p>No other record matches.</p>`;
  return page(
    `<p>${self} is the duplicate. Which record should stay?</p><form method="get" action="/"><input type="hidden" name="merge" value="${escapeHtml(ask.duplicateId)}"><input type="hidden" name="type" value="${escapeHtml(ask.entityId)}"><label>Search by name or code <input type="search" name="find" maxlength="64" value="${escapeHtml(ask.search)}"></label> <button type="submit" class="secondary-action">Search</button></form>${results}${mergeAlikeHtml(ask, standing.alike)}${from}`,
  );
}

/** PARTS-BY-SECTION-1: choose the other record, read what moves, say yes, done. */
export function lineMoveBody(
  ask: LineMoveAsk,
  answer: LineMoveAnswer,
  link: (entityId: string, recordId: string) => string | null,
  requestKey: string,
): { readonly title: string; readonly html: string } {
  const title = 'Move a line';
  const page = (html: string) => ({
    title,
    html: `<header><h1>${title}</h1></header>${html}`,
  });
  const again = `<p><a href="${escapeHtml(lineMoveHref({ ...ask, to: null }))}">Choose another one</a></p>`;
  if (answer.kind === 'refused')
    return page(
      `<p role="alert" data-line-move-refused="${escapeHtml(answer.reason)}">${escapeHtml(answer.sentence ?? LINE_MOVE_REFUSALS[answer.reason] ?? LINE_MOVE_REFUSALS.unavailable!)}</p>${
        answer.reason === 'changed'
          ? `<p><a href="${escapeHtml(lineMoveHref(ask))}">Check it again</a></p>`
          : ask.to
            ? again
            : ''
      }`,
    );
  const named = (entityId: string, side: MergeSide) => {
    const href = link(entityId, side.recordId);
    return href
      ? `<a href="${escapeHtml(href)}">${escapeHtml(side.label)}</a>`
      : escapeHtml(side.label);
  };
  const record = named(answer.record.entityId, answer.record);
  const line = answer.line ? `Line ${escapeHtml(answer.line)}` : 'The line';
  const from = answer.from ? named(answer.partEntity, answer.from) : 'none yet';
  if (answer.kind === 'moved')
    return page(
      `<p role="status" data-line-moved>${line} of ${record} counts for ${named(answer.partEntity, answer.to)} now.</p>`,
    );
  if (answer.kind === 'choose')
    return page(
      `<p>${line} of ${record} counts for: ${from}. Which one are its parts for?</p>${
        answer.choices.length
          ? `<ul data-line-move-choices>${answer.choices.map((one) => `<li><a href="${escapeHtml(lineMoveHref({ ...ask, to: one.recordId }))}">${escapeHtml(one.label)}</a></li>`).join('')}</ul>`
          : `<p>There is no other one that belongs to the same record and that you can open.</p>`
      }`,
    );
  return page(
    `<dl class="record-fields"><div><dt>Line</dt><dd>${line} of ${record}</dd></div><div><dt>From</dt><dd>${from}</dd></div><div><dt>To</dt><dd>${named(answer.partEntity, answer.to)}</dd></div></dl><h2>What happens</h2><ul data-line-move-effects>${lineMoveEffects(
      answer,
    )
      .map((effect) => `<li>${escapeHtml(effect)}</li>`)
      .join(
        '',
      )}</ul><form method="post" action="${escapeHtml(lineMoveHref(ask))}"><input type="hidden" name="lineMoveToken" value="${escapeHtml(answer.confirmation.token)}"><input type="hidden" name="lineMoveDigest" value="${escapeHtml(answer.confirmation.digest)}"><input type="hidden" name="lineMoveKey" value="${escapeHtml(requestKey)}"><button type="submit" class="primary-action">Move the line</button></form>${again}`,
  );
}

/** Probable duplicates: names or codes equal but for how they are written. */
function mergeAlikeHtml(
  ask: RecordMergeAsk,
  groups: RecordMergeStanding['alike'],
): string {
  if (!groups.length) return '';
  const own = groups.find((group) =>
    group.some((one) => one.recordId === ask.duplicateId),
  );
  const others = groups.filter((group) => group !== own);
  const pick = (duplicateId: string, keep: MergeSide) =>
    `<a href="${escapeHtml(recordMergeHref({ entityId: ask.entityId, duplicateId, keepId: keep.recordId }))}">${escapeHtml(keep.label)}</a>`;
  return [
    own
      ? `<h2>Almost the same name or code</h2><ul data-merge-alike>${own
          .filter((one) => one.recordId !== ask.duplicateId)
          .map((one) => `<li>${pick(ask.duplicateId, one)}</li>`)
          .join('')}</ul>`
      : '',
    others.length
      ? `<h2>Other probable duplicates</h2><p>Their names or codes differ only by capitals, spaces, punctuation or a word such as Inc. Choose the one that should stay. At most ten groups are shown.</p><ul data-merge-probable>${others
          .map(
            (group) =>
              `<li>${group.map((one, at) => pick(group[at === 0 ? 1 : 0]!.recordId, one)).join(' or ')}</li>`,
          )
          .join('')}</ul>`
      : '',
  ].join('');
}

/** BUDGET-CHARTS-1: a report's chart, above the table with the same figures.
 * One ink, and every bar has its name and figure as text. */
function reportChartHtml(
  chart: ReportChart,
  table: string,
  /** The groups whose rows are on this page of the table. */
  rows: ReadonlyMap<string, string>,
): string {
  const figures = reportFigures(chart, rows);
  return figures
    ? `<div class="report-with-chart"${chart.shape === 'heat' ? ' data-wide' : ''}><div>${figures}</div><div>${table}</div></div>`
    : table;
}

/** The chart itself, one figure for each currency or unit. */
function reportFigures(
  chart: ReportChart,
  rows: ReadonlyMap<string, string>,
): string {
  const h = escapeHtml;
  const figureOf = (point: Pick<ChartPoint, 'unit' | 'value'>) =>
    point.value === null
      ? 'No value'
      : point.value + (point.unit ? ` ${point.unit}` : '');
  // SCREENS-UPGRADE-1: a mark leads to its own row, where that row is on this
  // page; pointed at or reached by key it says what it is.
  const mark = (point: ChartPoint, html: string) => {
    const row = point.group === undefined ? undefined : rows.get(point.group);
    return row
      ? `<a href="#${h(row)}" aria-label="${h(`${point.label}: ${figureOf(point)}`)}">${html}</a>`
      : html;
  };
  const says = (point: ChartPoint) =>
    `<title>${h(`${point.label}: ${figureOf(point)}`)}</title>`;
  const stackedHtml = (grid: ChartGrid) => {
    const known = (cells: readonly (ChartPoint | null)[]) =>
      cells.reduce((sum, cell) => sum + Number(cell?.value ?? 0), 0);
    const longest = Math.max(...grid.rows.map((row) => known(row.cells))) || 1;
    const slot = (i: number) =>
      grid.rest && i === grid.across.length - 1 ? 'rest' : String(i + 1);
    const legend = `<ul class="report-chart-key">${grid.across.map((name, i) => `<li data-series="${slot(i)}">${h(name)}</li>`).join('')}</ul>`;
    return `${legend}<ul>${grid.rows
      .map((row) => {
        let from = 0;
        const parts = row.cells.map((cell, i) => {
          const width = (Number(cell?.value ?? 0) / longest) * 100;
          if (!cell || width <= 0) return '';
          const x = from;
          from += width;
          return mark(
            cell,
            `<rect data-series="${slot(i)}" x="${x.toFixed(2)}%" width="${width.toFixed(2)}%" height="100%">${says(cell)}</rect>`,
          );
        });
        const unit = row.cells.find((cell) => cell?.unit)?.unit;
        return `<li data-chart-stack><span>${h(row.label)}</span><span>${h(figureOf({ value: row.total, ...(unit ? { unit } : {}) }))}</span><svg role="group" aria-label="${h(row.cells.flatMap((cell, i) => (cell ? [`${grid.across[i]!} ${figureOf(cell)}`] : [])).join(', '))}">${parts.join('')}</svg></li>`;
      })
      .join('')}</ul>`;
  };
  const heatHtml = (grid: ChartGrid, title: string) => {
    const largest = Math.max(
      ...grid.rows.flatMap((row) =>
        row.cells.map((cell) => Math.abs(Number(cell?.value ?? 0))),
      ),
    );
    const step = (value: string | null) =>
      value === null || !largest || Number(value) === 0
        ? 0
        : Math.max(1, Math.ceil((Math.abs(Number(value)) / largest) * 5));
    return `<div class="report-heat"><table><caption class="sr-only">${h(title)}, shaded by size</caption><thead><tr><td></td>${grid.across.map((name) => `<th scope="col">${h(name)}</th>`).join('')}</tr></thead><tbody>${grid.rows
      .map(
        (row) =>
          `<tr><th scope="row">${h(row.label)}</th>${row.cells
            .map((cell) =>
              cell
                ? `<td data-heat="${String(step(cell.value))}"${Number(cell.value ?? 0) < 0 ? ' data-below' : ''} title="${h(`${cell.label}: ${figureOf(cell)}`)}">${mark(cell, h(cell.value ?? '—'))}</td>`
                : '<td><span class="sr-only">Nothing</span></td>',
            )
            .join('')}</tr>`,
      )
      .join('')}</tbody></table></div>`;
  };
  const parts = chart.parts.map((part) => {
    const title =
      chart.measure + (part.partition ? ` · ${part.partition}` : '');
    const notes = part.notes.map((n) => `<p>${h(n)}</p>`).join('');
    const figure = (html: string) =>
      `<figure class="report-chart" data-report-chart="${chart.shape}"><figcaption>${h(title)}</figcaption>${html}${notes}</figure>`;
    if (part.grid)
      return figure(
        chart.shape === 'heat'
          ? heatHtml(part.grid, title)
          : stackedHtml(part.grid),
      );
    if (chart.shape !== 'line') {
      const at = barsAt(part.points);
      return figure(
        `<ul>${part.points
          .map((point, i) => {
            const bar = at[i];
            return `<li data-chart-bar><span>${mark(point, h(point.label))}</span><span>${h(figureOf(point))}</span><svg aria-hidden="true" focusable="false">${bar ? `<rect x="${String(bar.x)}%" y="0" width="${String(bar.width)}%" height="100%" rx="2"/>` : ''}</svg></li>`;
          })
          .join('')}</ul>`,
      );
    }
    const { dots, pieces, areas, stops, zero } = lineAt(part.points);
    const { width, height } = LINE_BOX;
    const named = namedPoints(part.points);
    // The level line stands at the foot unless something is below it.
    const said = [
      ...(part.points.some((p) => Number(p.value) < 0)
        ? ['The level line is zero.']
        : []),
      ...(stops
        ? ['Where the line stops, there is nothing for that time.']
        : []),
    ];
    return figure(
      `<svg viewBox="0 0 ${String(width)} ${String(height)}" role="img" aria-label="${h(`${title}: ${named.map(([name, p]) => `${name} ${p.label} ${figureOf(p)}`).join(', ')}`)}">${areas.map((p) => `<polygon points="${p}"/>`).join('')}<line class="report-chart-zero" x1="0" x2="${String(width)}" y1="${String(zero)}" y2="${String(zero)}"/>${pieces.map((p) => `<polyline points="${p}"/>`).join('')}${dots
        .map((dot, i) =>
          dot
            ? `<circle data-chart-point cx="${String(dot.x)}" cy="${String(dot.y)}" r="4">${says(part.points[i]!)}</circle>`
            : '',
        )
        .join(
          '',
        )}</svg>${said.length ? `<p>${said.join(' ')}</p>` : ''}<dl>${named.map(([name, p]) => `<div><dt>${name}</dt><dd>${mark(p, h(p.label))}: ${h(figureOf(p))}</dd></div>`).join('')}</dl>`,
    );
  });
  return parts.join('');
}

export function groupedReportHtml(
  report: RegisteredReport,
  url: URL,
  /** As people call it. */
  company: string,
  answer: Exclude<ReportResult, { kind: 'csv' }>,
  canExport: boolean,
) {
  const base = new URLSearchParams(url.search);
  for (const key of ['after', 'export', 'result']) base.delete(key);
  const href = (params: URLSearchParams) =>
    '/?' + escapeHtml(params.toString());
  // A filter's parameter is named by its path and field, as the request reads it.
  const filters = report.revision.body.filters.map((f) => {
    const field = reportColumnFor(report, f)!;
    const pid = filterParameterId(f);
    const input = (id: string, label: string, type: string) =>
      '<label>' +
      escapeHtml(label) +
      ' <input type="' +
      type +
      '" name="' +
      escapeHtml(id) +
      '" value="' +
      escapeHtml(base.get(id) ?? '') +
      '"></label>';
    if (f.kind === 'dateRange')
      return (
        '<fieldset><legend>' +
        escapeHtml(field.label) +
        '</legend>' +
        input(pid + '.from', 'From', 'date') +
        input(pid + '.until', 'Before', 'date') +
        '</fieldset>'
      );
    if (field.options)
      return (
        '<label>' +
        escapeHtml(field.label) +
        ' <select name="' +
        escapeHtml(pid) +
        '"' +
        (f.kind === 'membership' ? ' multiple' : '') +
        '><option value="">All</option>' +
        field.options
          .map(
            (o) =>
              '<option value="' +
              escapeHtml(o.id) +
              '"' +
              (base.getAll(pid).includes(o.id) ? ' selected' : '') +
              '>' +
              escapeHtml(o.label) +
              '</option>',
          )
          .join('') +
        '</select></label>'
      );
    return input(pid, field.label, 'text');
  });
  const filterFields = new Set(
    report.revision.body.filters.flatMap((f) => [
      filterParameterId(f),
      filterParameterId(f) + '.from',
      filterParameterId(f) + '.until',
    ]),
  );
  const hidden = [...base]
    .filter(([k]) => !filterFields.has(k))
    .map(
      ([k, v]) =>
        '<input type="hidden" name="' +
        escapeHtml(k) +
        '" value="' +
        escapeHtml(v) +
        '">',
    )
    .join('');
  const form = filters.length
    ? '<form method="get">' +
      hidden +
      filters.join('') +
      '<button>Apply filters</button></form>'
    : '';
  if (answer.kind !== 'page') {
    const text =
      answer.kind === 'refresh'
        ? 'Results changed. Refresh the report.'
        : answer.kind === 'narrow'
          ? 'Narrow the filter'
          : 'View not available';
    return (
      form +
      '<p role="status">' +
      text +
      '</p>' +
      (answer.kind === 'refresh'
        ? '<a href="' + href(base) + '">Refresh report</a>'
        : '')
    );
  }
  const isMoney = report.columns.some((c) => c.currency);
  const headings = [
    ...answer.dimensionLabels,
    ...(isMoney ? ['Currency'] : []),
    ...answer.measureLabels,
  ];
  const cell = (label: string, text: string) =>
    '<td data-label="' + escapeHtml(label) + '">' + escapeHtml(text) + '</td>';
  const groupRows = new Map(
    answer.chart && !answer.pivot
      ? answer.groups.map((r, i) => [chartGroup(r), `report-row-${String(i)}`])
      : [],
  );
  const row = (r: GroupedRow, total: boolean) =>
    (!total && groupRows.size
      ? '<tr id="' + groupRows.get(chartGroup(r))! + '">'
      : '<tr>') +
    answer.dimensionLabels
      .map((label, i) =>
        cell(
          label,
          total
            ? i === 0
              ? 'All groups'
              : ''
            : displayGroupKey(report, i, r.keys[i] ?? null, r.keyLabels?.[i]),
        ),
      )
      .join('') +
    (isMoney ? cell('Currency', partitionLabel(r)) : '') +
    r.cells
      .map((c, i) => {
        const m = effectiveMeasures(report)[i]!;
        const coverage =
          c.recordsWithoutMeasure > 0 &&
          m.operator.kind !== 'count' &&
          m.operator.kind !== 'distinctTargets'
            ? ' <small>' +
              c.recordsWithoutMeasure +
              (c.recordsWithoutMeasure === 1
                ? ' record without '
                : ' records without ') +
              escapeHtml(m.label) +
              '</small>'
            : '';
        return (
          '<td class="report-figure" data-label="' +
          escapeHtml(m.label) +
          '">' +
          // Tagged absence (an empty min, max or average) is never zero.
          escapeHtml(c.value ?? 'No value') +
          (c.unitId ? ' ' + escapeHtml(c.unitId) : '') +
          (c.exact
            ? ' <small>exact ' +
              escapeHtml(c.exact.sum) +
              ' / ' +
              c.exact.count +
              '</small>'
            : '') +
          coverage +
          '</td>'
        );
      })
      .join('') +
    '</tr>';
  const pivot = answer.pivot;
  const table = pivot
    ? renderPivotTable(report, { ...answer, pivot })
    : '<table class="grouped-report-table"><caption>' +
      escapeHtml(report.label) +
      '</caption><thead><tr>' +
      headings
        .map(
          (label, i) =>
            '<th scope="col"' +
            (i >= headings.length - answer.measureLabels.length
              ? ' class="report-figure"'
              : '') +
            '>' +
            escapeHtml(label) +
            '</th>',
        )
        .join('') +
      '</tr></thead><tbody>' +
      answer.groups.map((r) => row(r, false)).join('') +
      '</tbody><tfoot>' +
      answer.totals.map((r) => row(r, true)).join('') +
      '</tfoot></table>';
  const next = new URLSearchParams(base);
  if (answer.next) next.set('after', answer.next);
  const csv = new URLSearchParams(base);
  csv.set('export', 'csv');
  csv.set('result', answer.resultDigest);
  return (
    '<section class="report-page">' +
    form +
    '<p class="report-asof">' +
    escapeHtml(company) +
    ' · Business date ' +
    escapeHtml(answer.horizon.businessDate) +
    ' in ' +
    escapeHtml(answer.horizon.zone.replaceAll('_', ' ')) +
    (/^00:00(?::00)?$/u.test(answer.horizon.boundary)
      ? ''
      : ', from ' + escapeHtml(answer.horizon.boundary)) +
    ' · Read ' +
    escapeHtml(answer.horizon.readInstant.slice(0, 16).replace('T', ' ')) +
    ' UTC</p>' +
    (answer.chart ? reportChartHtml(answer.chart, table, groupRows) : table) +
    (answer.groups.length ? '' : '<p>No matching records</p>') +
    (answer.next
      ? '<a rel="next" href="' + href(next) + '">Next page</a>'
      : '') +
    (canExport ? ' <a download href="' + href(csv) + '">Export CSV</a>' : '') +
    '</section>'
  );
}

export function renderRecordImportSlot(
  target: ReleasedRecordImport,
  company: string,
  state: ImportTaskState,
  slot: string,
  /** Labels of the fields the server numbers: no file fills them. */
  assigned: readonly string[] = [],
) {
  const hidden = (name: string, value: string | number) =>
    `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}">`;
  const form = 'record-import-task';

  const h = escapeHtml;
  if (slot === 'decision')
    return `<h2>${h(target.label)}</h2><p>Company ${h(company)} · Create${target.ownership === 'tenantShared' ? ' · Shared across companies' : ''}</p>`;
  if (slot === 'primaryAction') {
    const action =
      state.stage === 'file'
        ? 'Upload CSV'
        : state.stage === 'map'
          ? 'Rehearse import'
          : state.stage === 'review' && state.terms
            ? 'Confirm import'
            : null;
    return action
      ? `<button type="submit" form="${form}">${action}</button>`
      : '';
  }
  if (slot !== 'scanInput') return '';
  if (state.stage === 'file')
    return `<form id="${form}" method="post" enctype="multipart/form-data">${hidden('importAction', 'upload')}<label>CSV file <input type="file" name="artifact" required accept=".csv,text/csv"></label><p>UTF-8 CSV, up to 1 MiB, 200 records, 64 columns and 16 KiB per cell.</p></form>`;
  if (state.stage === 'committed')
    return `<h3>Receipt ${h(state.receiptId)}</h3><ol>${state.records.map((r) => '<li>Row ' + h(String(r.row)) + ' · ' + (r.href ? '<a href="' + h(r.href) + '">' + h(r.recordId) + '</a>' : h(r.recordId)) + '</li>').join('')}</ol>`;
  const identity =
    hidden('jobId', state.jobId) + hidden('revision', state.revision);
  if (state.stage === 'map') {
    const inputs = state.columns
      .map(
        ({ header, sample, choice }, i) =>
          `<label id="column-${i + 1}">${h(header)} <small>${h(sample)}</small><select required name="column-${i + 1}"><option value="">Choose field</option><option value="ignore"${choice === null ? ' selected' : ''}>Ignore column</option>${target.fields.map((field) => `<option value="${h(field.fieldId)}"${field.fieldId === choice ? ' selected' : ''}>${h(field.label)} (${h(field.fieldId)})</option>`).join('')}</select></label>`,
      )
      .join('');
    const own = new Set(assigned.map((label) => label.trim().toLowerCase()));
    const numbered = state.columns
      .filter(({ header }) => own.has(header.trim().toLowerCase()))
      .map(
        ({ header }) =>
          `<p role="note" data-import-numbered>“${h(header)}” is given by the program when a record is saved. What the file says there is not taken: each record gets the next number.</p>`,
      )
      .join('');
    return `<form id="${form}" method="post">${hidden('importAction', 'rehearse')}${identity}${numbered}${inputs}</form>`;
  }
  const rows = state.rows
    .map(
      (r) =>
        `<tr><th scope="row">${h(String(r.row))}</th><td>${h(r.outcome)}</td><td>${r.code ? '<details><summary>' + (r.header ? h(r.header) + ' · ' : '') + h(r.code) + '</summary>' + h(r.message ?? '') + (r.reason ? ' · ' + h(r.reason) : '') + ' ' + h(r.fieldAnchors?.join(', ') ?? '') + (r.column ? ' · Column ' + h(String(r.column)) : '') + '</details>' : ''}</td></tr>`,
    )
    .join('');
  const review = `<table><caption>Rehearsal · 0 saved</caption><thead><tr><th>Row</th><th>Outcome</th><th>Finding</th></tr></thead><tbody>${rows}</tbody></table>`;
  return (
    review +
    (state.terms
      ? `<p>Create ${state.terms.rowCount} records</p><details><summary>Review details</summary><dl><dt>Job</dt><dd>${h(state.jobId)}</dd><dt>Revision</dt><dd>${state.revision}</dd><dt>File SHA-256</dt><dd>${h(state.terms.artifactSha256)}</dd><dt>Mapping hash</dt><dd>${h(state.terms.mappingHash)}</dd><dt>Rehearsal result digest</dt><dd>${h(state.terms.rehearsalResultDigest)}</dd></dl></details><form id="${form}" method="post">${hidden('importAction', 'confirm')}${Object.entries(
          state.terms,
        )
          .map(([k, v]) => hidden(k, v))
          .join('')}</form>`
      : '<p>Correct the file or mapping and rehearse again.</p>')
  );
}

const inquiryPrefix = 'inquiry.';
function inquiryUrl(
  base: URL,
  queryId: string,
  parameters: Record<string, string>,
) {
  const url = new URL(base);
  for (const key of [...url.searchParams.keys()])
    if (key.startsWith(inquiryPrefix)) url.searchParams.delete(key);
  url.searchParams.set('inquiry', queryId);
  for (const [key, value] of Object.entries(parameters))
    if (value) url.searchParams.set(inquiryPrefix + key, value);
  return url;
}
function recordInquiryContent(
  url: URL,
  queryId: string,
  report: RecordInquiry,
  allowed: Set<string>,
): string {
  const hidden = (key: string, value: string) =>
    `<input type="hidden" name="${escapeHtml(key)}" value="${escapeHtml(value)}">`;
  const current = Object.fromEntries(
    [...url.searchParams]
      .filter(([k]) => k.startsWith(inquiryPrefix))
      .map(([k, v]) => [k.slice(inquiryPrefix.length), v]),
  );
  const form = inquiryUrl(url, queryId, report.keep ?? {});
  const views = (report.links ?? []).map(({ label, parameters }) => {
    const href = inquiryUrl(url, queryId, parameters);
    return `<a href="${escapeHtml(href.pathname + href.search)}">${escapeHtml(label)}</a>`;
  });
  // Changing the window starts an ordinary inquiry. A link keeps its explicit basis until edited.
  const inputs = report.inputs
    .map(
      (i) =>
        `<label>${escapeHtml(i.label)} <input name="${escapeHtml(inquiryPrefix + i.name)}" type="${i.type}" value="${escapeHtml(i.type === 'checkbox' ? 'yes' : i.value)}"${i.type === 'checkbox' && i.value === 'yes' ? ' checked' : ''}></label>`,
    )
    .join(' ');
  const tables = report.tables
    .map(
      (t) =>
        `${t.pairs ? '<div class="data-table-wrap"><table class="review-pairs">' : '<table>'}<caption>${escapeHtml(t.label)}</caption><thead><tr>${t.columns.map((c) => '<th scope="col">' + escapeHtml(c) + '</th>').join('')}</tr></thead><tbody>${t.rows
          .map(
            (r) =>
              '<tr>' +
              r.cells
                .map((c, i) => {
                  const drill = [
                    ...(r.drill ? [r.drill] : []),
                    ...(r.drills ?? []),
                  ].find((d) => d.column === i && allowed.has(d.queryId));
                  const link = drill
                    ? inquiryUrl(url, drill.queryId, drill.parameters)
                    : null;
                  return (
                    (t.pairs
                      ? `<td data-column-label="${escapeHtml(t.columns[i] ?? '')}">`
                      : '<td>') +
                    (link
                      ? `<a href="${escapeHtml(link.pathname + link.search)}">${escapeHtml(c)}</a>`
                      : escapeHtml(c)) +
                    '</td>'
                  );
                })
                .join('') +
              '</tr>',
          )
          .join('')}</tbody></table>${t.pairs ? '</div>' : ''}`,
    )
    .join('');
  const next = report.next
    ? inquiryUrl(url, queryId, { ...current, cursor: report.next })
    : null;
  return `<section><h3>${escapeHtml(report.title)}</h3><form method="get">${[...form.searchParams].map(([k, v]) => hidden(k, v)).join('')}${inputs} <button>Run report</button></form>${views.length ? '<p>' + views.join(' · ') + '</p>' : ''}${report.notes.map((n) => '<p>' + escapeHtml(n) + '</p>').join('')}${tables}${next ? `<a href="${escapeHtml(next.pathname + next.search)}">Next page</a>` : ''}</section>`;
}

function renderRecordInquirySection(section?: RecordInquirySection): string {
  if (!section || (!section.links.length && !section.status)) return '';
  const { url, links, page, status, allowed } = section;
  const navigation = links.map(({ title, queryId }) => {
    const href = inquiryUrl(url, queryId, {});
    return `<a href="${escapeHtml(href.pathname + href.search)}">${escapeHtml(title)}</a>`;
  });
  return (
    '<section class="panel"><h2>Reports</h2><nav aria-label="Record reports">' +
    navigation.join(' · ') +
    '</nav>' +
    (page
      ? recordInquiryContent(url, page.queryId, page.report, allowed)
      : status
        ? `<p role="status">${escapeHtml(status)}</p>`
        : '') +
    '</section>'
  );
}

export function statementAccountActionsHtml(
  url: URL,
  selection: Omit<StatementSelection, 'templateId'>,
  businessDate: string,
  history: readonly StatementEdition[],
  offers: readonly { templateId: string; label: string }[],
  reviewTemplate: string | null,
  review: StatementReview | string | null,
) {
  if (!history.length && !offers.length) return '';
  const h = escapeHtml;
  const account = new URLSearchParams(url.search);
  account.delete('statementReview');
  const back = '/?' + account.toString();
  const endpoint = (mode: string, parameters: Record<string, string>) =>
    '/documents?' +
    new URLSearchParams({
      mode,
      company: selection.companyId,
      ...parameters,
    }).toString();
  const editions = history.map((entry) => {
    const action = entry.issued
      ? '<a href="' +
        h(endpoint('statement-download', { record: entry.id })) +
        '">Download original PDF</a>'
      : '<form method="post" action="' +
        h(endpoint('statement-resume', { record: entry.id, back })) +
        '"><button>Resume publication</button></form>';
    return (
      '<li><p>' +
      h(entry.date + ' · ' + entry.currency + ' · Edition ' + entry.edition) +
      (entry.predecessor ? ' · Corrected edition' : '') +
      (entry.issued ? ' · Issued' : ' · Pending publication') +
      '</p>' +
      action +
      '</li>'
    );
  });
  const latest = history.find(
    (entry) =>
      entry.date === businessDate && entry.currency === selection.currency,
  );
  const action = latest?.issued
    ? 'Review corrected edition'
    : 'Review statement';
  const links =
    latest && !latest.issued
      ? []
      : offers.map((offer) => {
          const parameters = new URLSearchParams(account);
          parameters.set('statementReview', offer.templateId);
          return (
            '<li><a href="?' +
            h(parameters.toString()) +
            '">' +
            h(action) +
            (offers.length > 1 ? ' · ' + h(offer.label) : '') +
            '</a></li>'
          );
        });
  const body =
    review && typeof review !== 'string' && reviewTemplate
      ? (() => {
          const parameters = {
            surface: selection.surfaceId,
            record: selection.partyId,
            currency: selection.currency,
            template: reviewTemplate,
            review: review.digest,
          };
          const predecessor = latest?.issued ? latest.id : null;
          return (
            '<h4>Review ' +
            (predecessor ? 'corrected edition' : 'customer statement') +
            '</h4><p>' +
            h(
              review.company +
                ' · ' +
                review.customer +
                ' · ' +
                review.day +
                ' · ' +
                selection.currency +
                ' · ' +
                review.lineCount +
                ' lines',
            ) +
            '</p><dl><dt>Open charges</dt><dd>' +
            h(review.charges) +
            '</dd><dt>Unapplied credit</dt><dd>' +
            h(review.credit) +
            '</dd><dt>Net owed</dt><dd>' +
            h(review.net) +
            (review.net.startsWith('-') ? ' (credit on account)' : '') +
            '</dd><dt>Overdue charges</dt><dd>' +
            h(review.overdue) +
            '</dd></dl>' +
            '<p><a href="' +
            h(endpoint('statement-preview', parameters)) +
            '">Open preview PDF</a></p><form method="post" action="' +
            h(
              endpoint('statement-issue', {
                ...parameters,
                back,
                occurrence: randomUUID(),
                ...(predecessor ? { predecessor } : {}),
              }),
            ) +
            '"><button>' +
            (predecessor ? 'Issue corrected edition' : 'Issue statement') +
            '</button> <a href="' +
            h(back) +
            '">Cancel</a></form>'
          );
        })()
      : typeof review === 'string'
        ? '<p role="alert">' + h(review) + '</p>'
        : '';
  return (
    '<section class="customer-statement-actions" aria-label="Customer statements"><h3>Customer statements</h3>' +
    (editions.length ? '<ul>' + editions.join('') + '</ul>' : '') +
    (links.length && !body ? '<ul>' + links.join('') + '</ul>' : '') +
    body +
    '</section>'
  );
}

/** RB-1: a v4 page as one table. Each column of the axis shows every
 * measure, then the row's own total; subtotal rows follow the last row of
 * their first group on the page; the footer carries each column's total and
 * the grand total, one row per currency (partitions never merge). */
function renderPivotTable(
  report: RegisteredReport,
  answer: ReportPage & { pivot: NonNullable<ReportPage['pivot']> },
) {
  const { pivot } = answer;
  const measures = effectiveMeasures(report);
  const isMoney = report.columns.some((c) => c.currency);
  const many = measures.length > 1;
  const measureHeads = (prefix: string) =>
    measures.map((m) => (many ? prefix + ' · ' + m.label : prefix));
  const headings = [
    ...answer.dimensionLabels,
    ...(isMoney ? ['Currency'] : []),
    ...pivot.columns.flatMap((c) => measureHeads(c.label)),
    ...(pivot.columns.length
      ? measureHeads('Total')
      : measures.map((m) => m.label)),
  ];
  const value = (label: string, c: GroupedCell, i: number) => {
    const m = measures[i]!;
    const coverage =
      c.recordsWithoutMeasure > 0 &&
      m.operator.kind !== 'count' &&
      m.operator.kind !== 'distinctTargets'
        ? ' <small>' +
          c.recordsWithoutMeasure +
          (c.recordsWithoutMeasure === 1
            ? ' record without '
            : ' records without ') +
          escapeHtml(m.label) +
          '</small>'
        : '';
    return (
      '<td data-label="' +
      escapeHtml(label) +
      '">' +
      // Tagged absence (an empty min, max or average) is never zero.
      escapeHtml(c.value ?? 'No value') +
      (c.unitId ? ' ' + escapeHtml(c.unitId) : '') +
      coverage +
      '</td>'
    );
  };
  const figures = (
    columns: readonly (readonly GroupedCell[])[],
    total: readonly GroupedCell[],
  ) =>
    columns
      .map((cells, c) =>
        cells
          .map((cell, i) =>
            value(measureHeads(pivot.columns[c]!.label)[i]!, cell, i),
          )
          .join(''),
      )
      .join('') +
    total
      .map((cell, i) =>
        value(
          pivot.columns.length ? measureHeads('Total')[i]! : measures[i]!.label,
          cell,
          i,
        ),
      )
      .join('');
  const keyCells = (r: GroupedRow, shown: number, first?: string) =>
    answer.dimensionLabels
      .map(
        (label, i) =>
          '<td data-label="' +
          escapeHtml(label) +
          '">' +
          escapeHtml(
            first !== undefined && i === 0
              ? first
              : i < shown
                ? displayGroupKey(
                    report,
                    i,
                    r.keys[i] ?? null,
                    r.keyLabels?.[i],
                  )
                : '',
          ) +
          '</td>',
      )
      .join('') +
    (isMoney
      ? '<td data-label="Currency">' + escapeHtml(partitionLabel(r)) + '</td>'
      : '');
  const sameFirst = (a: GroupedRow, b: GroupedRow) =>
    JSON.stringify([a.partition, a.keys[0]]) ===
    JSON.stringify([b.partition, b.keys[0]]);
  const body = answer.groups
    .map((r, i) => {
      const line =
        '<tr>' +
        keyCells(r, r.keys.length) +
        figures(pivot.rows[i] ?? [], r.cells) +
        '</tr>';
      const next = answer.groups[i + 1];
      if (next && sameFirst(r, next)) return line;
      const sub = pivot.subtotals.find((s) => sameFirst(s, r));
      return sub
        ? line +
            '<tr class="report-subtotal">' +
            keyCells(
              sub,
              1,
              displayGroupKey(
                report,
                0,
                sub.keys[0] ?? null,
                sub.keyLabels?.[0],
              ) + ' subtotal',
            ) +
            figures(sub.columns, sub.cells) +
            '</tr>'
        : line;
    })
    .join('');
  const foot = answer.totals
    .map(
      (t, i) =>
        '<tr>' +
        keyCells(t, 0, 'All groups') +
        figures(pivot.columnTotals[i] ?? [], t.cells) +
        '</tr>',
    )
    .join('');
  return (
    '<table class="grouped-report-table"><caption>' +
    escapeHtml(report.label) +
    (pivot.columnLabel ? ' · columns: ' + escapeHtml(pivot.columnLabel) : '') +
    '</caption><thead><tr>' +
    headings
      .map((label) => '<th scope="col">' + escapeHtml(label) + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    body +
    '</tbody><tfoot>' +
    foot +
    '</tfoot></table>'
  );
}

/**
 * OWNER-JOURNEYS-5 (ruling 6): what a waiting review request waits for, in
 * words. The list changes by itself in each of these states but PREPARED,
 * which waits for a person on Decisions.
 */
const REDRAFT_NOT_LIVE =
  'To try a change again, fix the cause and draft it again. If nothing else has gone live since, make some difference in it (for example its label): the same change is not reviewed twice.';

// STORAGE-ON-1 (review note 2): storage an approval finished belongs to it.
const UPGRADE_AGAIN =
  'Upgrade: fix the cause, then have it approved again on Decisions. If that is refused because its storage was already finished, approving it once more does not help: send another change, and once that is live the upgrade is closed and this page says how to prepare it again.';

const UPGRADE_CLOSED =
  'Upgrade: the application changed since this upgrade was prepared, so it cannot be approved any more. Ask whoever runs this installation to start the new version again: it is then prepared for the application as it is now and appears on Decisions.';

const REVIEW_REQUEST_WAITS = Object.freeze({
  REQUESTED:
    'the staff worker to prepare it for review. This list changes by itself.',
  PREPARING:
    'the staff worker to finish preparing it for review. This list changes by itself.',
  PREPARED: 'an approval on Decisions.',
  APPROVED: 'the staff worker to make it live. This list changes by itself.',
} as const);

/**
 * OWNER-JOURNEYS-5 (ruling 5): a request ready on Decisions links there by
 * the words "Ready on Decisions" (or "Ready for a reviewer on Decisions").
 * The link's address is the configured identity origin, set where the staff
 * session is added (`withStaffSession`); nothing here comes from the request.
 */
function reviewRequestSentence(status: string, reason: string): string {
  const ready = /^(Ready (?:for a reviewer )?on Decisions)(.*)$/su.exec(reason);
  if (status !== 'PREPARED' || !ready) return escapeHtml(reason);
  return (
    '<span data-staff-decisions>' +
    escapeHtml(ready[1]!) +
    '</span>' +
    escapeHtml(ready[2]!)
  );
}

// SEND-MAIL-1: "Send by email" on a document, and the list of reminders.

const emailHidden = (values: Readonly<Record<string, string | number>>) =>
  Object.entries(values)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(String(value))}">`,
    )
    .join('');
/** One email of the history: who, when, to whom, what, and what became of it. */
function emailLine(email: DocumentEmailRecord): string {
  const outcome = emailOutcome(email);
  const who = `${email.reminder === null ? '' : `Reminder, ${String(email.reminder)} days after it was due. `}Approved by ${recordedBy(email.approvedBy)} on ${email.approvedOn}, to ${email.said ? email.said.to : `(${NAME_NOT_SHOWN})`}, with ${email.fileName}.`;
  return `<li data-email-outcome="${escapeHtml(email.outcome)}"><strong>${escapeHtml(outcome)}</strong> ${escapeHtml(who)}${email.said ? `<details><summary>${escapeHtml(email.said.subject)}</summary><p class="work-log-body">${escapeHtml(email.said.words)}</p></details>` : ''}</li>`;
}

/** "Email" on the document's page. */
export function renderEmailPanel(input: {
  /** Null: they could not be read. */
  readonly emails: readonly DocumentEmailRecord[] | null;
  /** A statement's edition: which one, on a page that shows several. */
  readonly statement?: { readonly id: string; readonly label: string };
  /** It is in a stage it may be sent in. */
  readonly sendable: boolean;
  readonly may: boolean;
  readonly path: string;
  readonly revision: number;
  readonly sender: Pick<MailSender, 'nothingLeaves'>;
}): string {
  const { emails } = input;
  if (!input.sendable && !emails?.length) return '';
  const unsigned = emails?.some(({ outcome }) => outcome === 'signature');
  const waiting = emails?.some(
    ({ outcome }) => outcome === 'waiting' || outcome === 'handing',
  );
  const offer = !input.sendable
    ? ''
    : emails === null
      ? '<p>Whether this document was sent by email cannot be shown now. Try again.</p>'
      : !input.may
        ? '<p>Only somebody who may issue this document can send it.</p>'
        : waiting
          ? '<p>The last email is still on its way. You can send another when it is known what became of it.</p>'
          : `<form method="post" action="${escapeHtml(input.path)}">${emailHidden({ emailAction: 'prepare', expectedRevision: input.revision, ...(input.statement && { statement: input.statement.id }) })}<button type="submit">${DOCUMENT_EMAIL_LABEL}</button></form><p>You read the address, the words and the PDF first. ${escapeHtml(input.sender.nothingLeaves ?? 'It goes only after your yes.')}</p>`;
  const sign = unsigned
    ? '<p data-email-signature><strong>Your yes is recorded, and nothing has gone yet.</strong> Open Decisions, choose “Send a document by email” and sign it with your passkey within the hour.</p>'
    : '';
  return `<section class="panel" aria-label="Email" data-document-email><h2>Email${input.statement ? ` · ${escapeHtml(input.statement.label)}` : ''}</h2>${sign}${offer}${emails?.length ? `<ul>${emails.map(emailLine).join('')}</ul>` : ''}</section>`;
}

const noticeHtml = (notices: readonly string[]) =>
  notices
    .map(
      (notice) => `<p role="note"><strong>${escapeHtml(notice)}</strong></p>`,
    )
    .join('');

export function renderEmailForm(input: {
  readonly statement: string | null;
  readonly draft: EmailDraft;
  readonly path: string;
  readonly fileHref: string;
  readonly fileName: string;
  readonly customer: string;
  /** What is known, or missing, about the customer's own address. */
  readonly address: string;
  readonly notices: readonly string[];
}): string {
  const { draft } = input;
  return `<h1>${DOCUMENT_EMAIL_LABEL}</h1>${noticeHtml(input.notices)}<p>To ${escapeHtml(input.customer)}. ${escapeHtml(input.address)}</p><form method="post" action="${escapeHtml(input.path)}">${emailHidden({ emailAction: 'review', ...draftValues(draft), ...(input.statement && { statement: input.statement }) })}<div class="form-fields"><label><span>Email address</span><input name="to" type="text" inputmode="email" maxlength="${String(EMAIL_ADDRESS_MAXIMUM)}" value="${escapeHtml(draft.to)}" autocomplete="off" required></label><label><span>Subject</span><input name="subject" maxlength="${String(EMAIL_SUBJECT_MAXIMUM)}" value="${escapeHtml(draft.subject)}" autocomplete="off" required></label><label><span>Words</span><textarea name="words" rows="10" maxlength="${String(EMAIL_WORDS_MAXIMUM)}" required>\n${escapeHtml(draft.words)}</textarea></label></div><p>Attached: <a href="${escapeHtml(input.fileHref)}" target="_blank" rel="noopener">${escapeHtml(input.fileName)}</a></p><button class="primary-action" type="submit">Review the email</button><a class="secondary-action" href="${escapeHtml(input.path)}">Back to record</a></form>`;
}

/** The email exactly as it will go, and the yes. */
export function renderEmailReview(input: {
  readonly statement: string | null;
  readonly draft: EmailDraft;
  readonly said: DocumentEmailArguments;
  readonly path: string;
  readonly fileHref: string;
  readonly fileName: string;
  readonly source: string;
  readonly notices: readonly string[];
  readonly grant: string;
}): string {
  const { draft, said } = input;
  const { toFieldId, reminder, owed, ...rest } = said;
  const which = input.statement ? { statement: input.statement } : {};
  return `<h1>Send this email?</h1>${noticeHtml(input.notices)}<dl data-email-review><dt><strong>To</strong></dt><dd data-email-to>${escapeHtml(said.to)}</dd><dd>${escapeHtml(input.source)}</dd><dt><strong>Subject</strong></dt><dd data-email-subject>${escapeHtml(said.subject)}</dd><dt><strong>Words</strong></dt><dd data-email-words class="work-log-body">${escapeHtml(said.words)}</dd><dt><strong>Attached</strong></dt><dd><a href="${escapeHtml(input.fileHref)}" target="_blank" rel="noopener">${escapeHtml(input.fileName)}</a></dd></dl><form method="post" action="${escapeHtml(input.path)}">${emailHidden({ emailAction: 'confirm', expectedRevision: draft.expectedRevision, ...rest, ...reminderValues({ reminder, owed }), toFieldId: toFieldId ?? '', confirmationGrant: input.grant, ...which })}<button class="primary-action" type="submit">Yes, send it</button></form><form method="post" action="${escapeHtml(input.path)}">${emailHidden({ emailAction: 'edit', ...draftValues(draft), to: said.to, subject: said.subject, words: said.words, ...which })}<button type="submit">Change it</button></form><a class="secondary-action" href="${escapeHtml(input.path)}">Back to record</a>`;
}

/** The unpaid documents due for a reminder today; each is approved by itself. */
export function renderReminders(input: {
  readonly label: string;
  readonly rows: readonly ReminderRow[];
  /** More are due that this person may read. */
  readonly more: boolean;
  readonly back: string;
  readonly may: boolean;
  readonly sender: Pick<MailSender, 'nothingLeaves'>;
}): string {
  const h = escapeHtml;
  const days = (count: number) =>
    `${String(count)} ${count === 1 ? 'day' : 'days'}`;
  const rows = input.rows
    .map(
      (row) =>
        `<tr><td><a href="${h(row.path)}">${h(row.name)}</a></td><td>${h(row.customer ?? NAME_NOT_SHOWN)}</td><td>${h(row.owed)}</td><td>${h(row.due)}, ${h(days(row.late))} late</td><td>${h(days(row.days))} after it was due${row.last ? `<br><strong data-last-reminder>${h(row.last)}</strong>` : ''}${row.noAddress ? `<br><strong data-no-address>${h(row.noAddress)}</strong>` : ''}</td><td>${input.may ? `<form method="post" action="${h(row.path)}">${emailHidden({ emailAction: 'prepare', expectedRevision: row.revision, remind: row.days })}<button type="submit">Read and approve</button></form>` : ''}</td></tr>`,
    )
    .join('');
  return `<h1>Reminders to send</h1><p>${h(input.label)} that are not fully paid. Nothing goes by itself: read each one and say yes to it.</p>${noticeHtml(input.sender.nothingLeaves ? [input.sender.nothingLeaves] : [])}${input.may ? '' : '<p>Only somebody who may issue this document can send a reminder.</p>'}${
    rows
      ? `<table data-email-reminders><thead><tr><th>Document</th><th>Customer</th><th>Still to pay</th><th>Due</th><th>Reminder</th><th></th></tr></thead><tbody>${rows}</tbody></table>${input.more ? `<p>These are the ${String(input.rows.length)} that are latest. More are due; they follow when these are done.</p>` : ''}`
      : '<p data-no-reminders>No reminder is due today.</p>'
  }<a class="secondary-action" href="${h(input.back)}">Back to the list</a>`;
}

/** Each line that the void would make due again, and the lines it would not. */
export function voidDueHtml(due: VoidDue): string {
  if (due.status === 'none') return '';
  if (due.status === 'notShown')
    return '<p data-void-due="not-shown">Work on this document may become due to be billed again. Its lines cannot be shown to you: you may not read all of them, or they could not be read just now.</p>';
  return (
    `<section data-void-due="ready"><h2>What would be due to be billed again</h2><table><thead><tr><th scope="col">Line</th><th scope="col">Amount before tax</th></tr></thead><tbody>${due.lines
      .map(
        (line, k) =>
          `<tr><td>${escapeHtml(line.words ?? `Line ${String(k + 1)}`)}</td><td>${escapeHtml(`${due.currency} ${voidAmountText(line.amount)}`)}</td></tr>`,
      )
      .join(
        '',
      )}</tbody><tfoot><tr><th scope="row">Together</th><td>${escapeHtml(`${due.currency} ${voidAmountText(voidTotalOf(due))}`)}</td></tr></tfoot></table>` +
    (due.byHand
      ? `<p>${due.byHand === 1 ? 'One line was' : `${String(due.byHand)} lines were`} typed by hand and ${due.byHand === 1 ? 'does' : 'do'} not come back by itself. Type it on a new document if it is still owed.</p>`
      : '') +
    '</section>'
  );
}

/** The question: why, and whether the work is billed again. */
export function voidQuestionHtml(input: {
  readonly due: VoidDue;
  readonly reason: string;
  readonly again: VoidAgain | null;
  readonly problem: string | null;
  /** CREDIT-FREES-1: at a credit, whose own lines say what it is for. */
  readonly credit?: { readonly earlier: string };
}): string {
  const choice = (again: VoidAgain, words: string) =>
    `<p><label><input type="radio" name="${VOID_AGAIN_FIELD}" value="${again}"${input.again === again ? ' checked' : ''} required> ${VOID_AGAIN_LABEL[again]}</label><br><small>${words}</small></p>`;
  return (
    (input.problem ? `<p role="alert">${escapeHtml(input.problem)}</p>` : '') +
    voidDueHtml(input.due) +
    (input.credit
      ? `<p>With this credit all of these lines is taken back.${input.credit.earlier ? ` ${escapeHtml(input.credit.earlier)}` : ''}</p>`
      : `<div class="form-fields"><label><span>Why is it voided?</span><input name="${VOID_REASON_FIELD}" maxlength="${String(VOID_REASON_MAXIMUM)}" autocomplete="off" value="${escapeHtml(input.reason)}" required></label></div>`) +
    (input.due.status === 'none'
      ? ''
      : `<fieldset><legend>What happens to the work on it?</legend>${choice('bill', 'Its lines are due again: the next press of the billing button bills them.')}${choice('notBilled', input.credit ? 'Its lines stay billed, and no button bills them a second time. To change that later, void this credit and issue it again.' : 'Its lines stay marked as not to be billed, with your name and this reason. That can be taken back on this document’s page.')}</fieldset>`)
  );
}

/** CREDIT-FREES-1: on the page of a credit whose lines are billed again. */
export const creditFreedPanel = (freed: CreditFreed | null): string =>
  freed
    ? `<section class="panel" aria-label="Billed again" data-credit-freed><h2>Billed again</h2><p>${escapeHtml(`What this credit takes back whole, ${freed.lineIds.length === 1 ? 'one line' : `${String(freed.lineIds.length)} lines`}, became due to be billed again on ${freed.on}, said by ${byWhom(freed.by)}.`)}${freed.takenBack ? ' That was taken back when a credit of it was voided: it counts as billed.' : ''}</p></section>`
    : '';

/** On the page of the voided document itself. */
export function voidSaidPanel(input: {
  readonly said: VoidSaid | undefined;
  readonly mayBillAgain: boolean;
  readonly path: string;
  readonly revision: number;
}): string {
  const { said } = input;
  if (!said) return '';
  const undone = said.undone
    ? `<p>${escapeHtml(`Billed again since ${said.undone.on}, by ${byWhom(said.undone.by)}: ${said.undone.reason}`)}</p>`
    : '';
  const mark = isLetGo(said)
    ? '<p data-void-let-go><strong>Its lines are marked as not to be billed again.</strong></p>' +
      (input.mayBillAgain
        ? `<details><summary>${BILL_AGAIN_LABEL}</summary><form method="post" action="${escapeHtml(input.path)}"><input type="hidden" name="voidAction" value="review"><input type="hidden" name="expectedRevision" value="${String(input.revision)}"><div class="form-fields"><label><span>Why is it billed after all?</span><input name="${VOID_REASON_FIELD}" maxlength="${String(VOID_REASON_MAXIMUM)}" autocomplete="off" required></label></div><button type="submit">Review ${BILL_AGAIN_LABEL.toLowerCase()}</button></form></details>`
        : '<p>Only somebody who may void this document can take that back.</p>')
    : '';
  return `<section class="panel" aria-label="Void" data-void-said="${said.again}"><h2>Void</h2><p>${escapeHtml(voidSaidWords(said))}</p>${undone}${mark}</section>`;
}

/** On the page of money held above what its record billed; undefined: whether
 * it was cannot be read now. */
export const heldAbovePanel = (said: string | null | undefined): string =>
  said === null
    ? ''
    : `<section class="panel" aria-label="Held above the price" data-held-above><h2>Held above the price</h2><p>${escapeHtml(said === undefined ? 'What was said when this was held cannot be shown now. Try again.' : `When this was held: ${said}`)}</p></section>`;

/** On the page of the record whose work it was. */
export function letGoPanel(
  /** Null: there is some that this person may not read; undefined: not read. */
  found: readonly LetGo[] | null | undefined,
  hrefOf: (one: LetGo) => string | null,
): string {
  const section = (body: string) =>
    `<section class="panel" aria-label="Not to be billed" data-let-go><h2>Not to be billed</h2>${body}</section>`;
  if (found === undefined)
    return section(
      '<p>Whether work of this record was left as not to be billed cannot be shown now. Try again.</p>',
    );
  if (found === null)
    return section(
      '<p>Some work of this record is on a voided invoice you may not read, so whether it is billed again cannot be shown to you.</p>',
    );
  if (!found.length) return '';
  return section(
    `<ul>${found
      .map((one) => {
        const href = hrefOf(one);
        const number = escapeHtml(one.number || 'the voided invoice');
        return `<li><strong>${escapeHtml(`${one.currency} ${voidAmountText(one.amount)}`)}</strong> on ${href ? `<a href="${escapeHtml(href)}">${number}</a>` : number}. ${escapeHtml(voidSaidWords(one.said))}</li>`;
      })
      .join(
        '',
      )}</ul><p>No button bills it. To bill it after all, open that invoice and choose “${BILL_AGAIN_LABEL}”.</p>`,
  );
}
