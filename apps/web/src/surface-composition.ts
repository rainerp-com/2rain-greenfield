import type { GonePast } from '../../../packages/canonical-model/src/ready-before.js';
import type { AskedShortGateway } from '../../../packages/runtime/src/asked-short.js';
import {
  duringPress,
  holdingBack,
  readyBeforePress,
  type ReadyBeforeGateway,
  type ReadyStanding,
} from '../../../packages/runtime/src/ready-before-press.js';
import {
  gonePastOf,
  readyBeforeHtml,
  readyListHref,
} from './ready-before-page.js';
import type { FigureOfField } from './list-file-pages.js';
import type { LineOver } from '../../../packages/canonical-model/src/approval-lines.js';
import { approvedMoveOf } from '../../../packages/runtime/src/approved-move.js';
import {
  pageRowsShown,
  type PageRows,
} from '../../../packages/canonical-model/src/page-entries.js';
import { insertsWhatItReadsBack } from '../../../packages/canonical-model/src/capability-inserts.js';
import type {
  MadeByPressGateway,
  MadeRecord,
} from '../../../packages/runtime/src/made-by-press.js';
import type { PressToldGateway } from './press-told.js';
import { companyMomentWords } from '../../../packages/runtime/src/company-time.js';
import {
  recordConditionHolds,
  type RecordCondition,
} from '../../../packages/canonical-model/src/record-condition.js';
import type { ClockedHours } from '../../../packages/canonical-model/src/cost-plan.js';
import {
  rateAskArgument,
  rateAskKey,
  rateAskValue,
  rateAskWords,
  type RateAsk,
} from '../../../packages/canonical-model/src/rate-asks.js';
import { inStockAlready } from '../../../packages/canonical-model/src/stock-numbers.js';
import {
  NOT_SHOWN_FOR_ROLE,
  NOT_VISIBLE_TO_YOU,
} from '../../../packages/canonical-model/src/role-reads.js';
import {
  isCompanyEntity,
  pressOfOperation,
  pressTickOf,
} from '../../../packages/canonical-model/src/role-choices.js';
import { recordColumnPath } from '../../../packages/canonical-model/src/record-sources.js';
import {
  opensRecords,
  totalOpens,
  totalsBehind,
  type OpenedTotal,
} from '../../../packages/runtime/src/total-records.js';
import { RECORDS_PER_PAGE, type OpenedRecord } from './report-records.js';
import { keptFromRoles } from '../../../packages/runtime/src/role-reads.js';
import { MOVE_CONDITION_SENTENCES } from '../../../packages/canonical-model/src/move-condition.js';
import {
  wordsElsewhere,
  wordsOf,
  type WordsAsked,
} from '../../../packages/canonical-model/src/words-agreed.js';
import { stockBesideMove } from '../../../packages/canonical-model/src/stock-beside-move.js';
import { labelOrName } from '../../../packages/canonical-model/src/called-by-number.js';
import { guardedFieldIds } from '../../../packages/runtime/src/agreed-prices.js';
import { resolveTypedEntry } from '../../../packages/canonical-model/src/date-time-field.js';
import { stageOfStep } from '../../../packages/canonical-model/src/surface-page-look.js';
import { givesTimeBack } from '../../../packages/canonical-model/src/document-generation-schema.js';
import { agreedPriceStop, billStopSentences } from './bill-stage-words.js';
import {
  overStagesOf,
  stageMovesOf,
} from '../../../packages/canonical-model/src/clock-stages.js';
import { clockAsksOf } from '../../../packages/canonical-model/src/clock-asks.js';
import {
  correctedRecordWords,
  correctionNotes,
  timeEntriesQuery,
  correctTimeOperation,
  answerWords,
  askedWords,
  designOf,
  type CorrectedEntryView,
} from '../../../packages/runtime/src/time-words.js';
import { isGenerateCharges } from '../../../packages/canonical-model/src/charge-stages.js';
import { hoursNotBillable } from './booking-billing-hours.js';
import {
  stepButton,
  type StepButtonGateway,
  type StepButtonShown,
} from './step-button.js';
import {
  taskCompanyOf,
  taskForCompany,
  tasksOfNamed,
  tickedTask,
  type OpenedTask,
  type TickedTask,
  type TickOffers,
} from './tick-press.js';
import { availablePopups } from '../../../packages/runtime/src/popup-actions.js';
import {
  popupOperationId,
  type CompiledPopup,
} from '../../../packages/canonical-model/src/popup-actions.js';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type {
  DescribeStepDraft,
  LineCells,
  LinkedActionReviewLine,
  StepWayOut,
  UnpaidBill,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { StepDraftLines } from '../../../packages/runtime/src/step-actions.js';
import {
  FORM_FILL_UNAVAILABLE,
  filesHereOffered,
  formFillOffered,
  type FillMode,
  type FormFillTarget,
  type FormFillTargetResolver,
} from './form-fill.js';
import {
  FileReadRefusal,
  isFillableKind,
  isNeverFilled,
  type FillField,
  type FillableFieldKind,
} from '../../../packages/runtime/src/file-read.js';
import {
  capturedTimeDisclosure,
  dateTimeBindings,
  quietDateOnly,
} from './date-time-field.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import {
  correctionReview,
  recordedWhen,
  recordStage,
  type CorrectionReview,
} from './booking-correction-review.js';
import { momentReview, recordedMoment } from './booking-moment-review.js';
import { opensSentence, stateLabelFromId } from './linked-step-review.js';
import {
  BOOKING_LIMITED_COMMANDS,
  bookingStateLimit,
} from '../../../packages/canonical-model/src/booking.js';
import { RULE_WORTH_SEEN } from '../../../packages/canonical-model/src/currency-words.js';
import { readsOfPostingStep } from '../../../packages/canonical-model/src/posted-amounts.js';
import {
  cancelledOnlyStates,
  compiledStateField,
} from '../../../packages/canonical-model/src/cancel-effects.js';
import {
  LINE_STOCK_DRAFT_CAPABILITY,
  type LineStockBinding,
} from '../../../packages/canonical-model/src/line-stock.js';
import { lineStockStepRefusal } from '../../../packages/runtime/src/line-stock-step-words.js';
import { calculatedDisplaysForQuery } from '../../../packages/runtime/src/calculated-display.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
  type SemanticQueryGateway,
  MAXIMUM_RELATION_TARGETS,
  totalsRead,
  type RegisteredQueryDefinition,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  declaresLinkedStep,
  linkedStepWhere,
  evaluateRegisteredOperationPrecondition,
  moveDeclaresLinkedStep,
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  letsGoOfOthers,
  type RegisteredOperationDefinition,
  type RegisteredOperationInputContract,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  SHARED_LIST_QUERY_VERSION,
  requireSharedListResult,
} from '../../../packages/runtime/src/list-behavior/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import { readablePressNotes } from '../../../packages/runtime/src/press-notes.js';

import {
  type CompiledSurfaceDefinition,
  type CompiledSurfaceInputField,
  type CompiledSurfaceOperationBinding,
  formFieldIds,
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
} from './surface-contract.js';
import {
  displayFieldValue,
  isTotal,
  logicalSuffix,
  presentedField,
  text,
} from './field-value-format.js';
import { compactCardFacts } from './compact-card.js';
import type { TickDraw } from './tick-actions.js';
import { escapeHtml as h } from './html.js';
import { filledLink } from '../../../packages/canonical-model/src/new-beside.js';
import {
  BESIDE_CHOSEN,
  besideButton,
  besideDefault,
  besideOffer,
} from './new-beside.js';
import {
  lineTableLook,
  pageLook,
  rowButtonsHtml,
  type RowButton,
} from './page-look.js';
import { moneyText } from './list-declaration.js';
import {
  choiceNames,
  lineNameJoins,
  withRecordsApart,
} from './choice-names.js';
import { NAME_NOT_SHOWN, nameWithheld } from './withheld-names.js';
import { workspaceGet } from './workspace-entry.js';
import {
  DECIMAL_KINDS,
  admitsChoice,
  canonicalDecimal,
  decimalProblem,
  renderChoice,
  renderSeries,
} from './control-semantics.js';
import { offsetLabel } from '../../../packages/canonical-model/src/date-time-field.js';
import {
  timeTotalNote,
  withRunningClocks,
} from '../../../packages/canonical-model/src/time-totals.js';
import { asksAtOut } from '../../../packages/canonical-model/src/bills-paid.js';
import { operationMessageRef } from './gateway-error-codes.js';
import {
  lateStockSentence,
  refusalDetails,
} from '../../../packages/runtime/src/refusal-sentences.js';
import { plainRefusalSentence, refusalSentence } from './plain-refusals.js';
import { refusalWords } from './refusal-words.js';
import {
  FOLLOWS_AGAIN,
  RecordFollowsRefusal,
  RecordFollowsReview,
} from '../../../packages/runtime/src/record-follows.js';
import {
  closeStoppedWords,
  reversalStopsClose,
  type JournalReversalsGateway,
} from './journal-reversal.js';
import {
  joinedPressNotes,
  needsReadingBeforeOpen,
  pressNotes,
  pressNotesHtml,
  pressOutcomeWords,
} from './press-notes.js';
import type {
  DatesPrice,
  DatesPriceRequest,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import {
  bookedEntry,
  datesReview,
  keptEnds,
  withNewEnd,
  type DatesReview,
} from './booking-dates-review.js';
import { farDatesSaid, type AskedDate } from './far-dates.js';
import { earlyHoursNotice } from './booking-early-charge.js';
import { uncertainFailure } from '../../../packages/runtime/src/uncertain-failure.js';
import {
  actionBookingSlot,
  actionBookingState,
  bookingCode,
  bookingRefusal,
  bookingReview,
  bookingHandedOverAt,
  bookingVerbWords,
  bookingNotices,
  holdInputs,
  intervalInstants,
  notAvailable,
  periodCompared,
  recordPeriod,
  bookingValue,
  exchangedFor,
  needlessInputs,
  exchangeReview,
  firstStepBooking,
  intervalEntry,
  intervalField,
  intervalValue,
  type IntervalEntry,
  LATE_RECORD_NOTE,
  type LiveBookings,
  bookingsFor,
  periodWords,
  loadLiveBookings,
  repeatedOffsets,
  resolveInterval,
  resolveWhen,
  shownInterval,
  slotBinding,
  statableMove,
  type StatableMove,
  attentionState,
  cautionSentence,
  handOverCaution,
  stockReview,
  type StockReview,
  usesBookingValues,
  WHEN_AT,
  endPassed,
  NEW_END,
  NEW_END_OFFSET,
  newEndAs,
  WHEN_OFFSET,
  momentWords,
  whenWords,
  startWords,
} from './booking-task.js';
import {
  ownerExchangeNotes,
  ownerLossNotes,
  unitExchangeNote,
  type ExchangeNote,
} from './booking-exchanges.js';
import {
  exchangeAsksWords,
  exchangeReasonNotes,
  unsignedSentence,
  type ExchangeReasonNote,
} from './exchange-asks.js';
import type { DocumentGateway } from '../../../packages/runtime/src/document-gateway.js';
import {
  END_PAUSE,
  END_PAUSE_CHOICES,
  openPause,
  pauseMoveLines,
  pauseProblem,
  pauseReviewLines,
  pauseTaskOf,
  returnProblem,
  UNTIL_AT,
  UNTIL_OFFSET,
} from './booking-pauses.js';
import {
  moveRefusalOf,
  validationRefusalForOperation,
} from './validation-refusal.js';
import {
  admitsZero,
  asksTakeQuantities,
  offerTakeQuantities,
  putBackAnswers,
  takeQuantities,
  takeQuantityProblems,
} from './take-quantities.js';
import {
  bookingsNote,
  expiryWords,
  numbersText,
  SharedLots,
  notFree as numbersNotFree,
  readNumbers,
  CHOSEN,
  moreNumbers,
  namedNumbers,
  NO_NUMBERS_HERE,
  type StockNumbersAtPlace,
  sentNumbers,
  submittedNumbers,
  typedNumbers,
  type StockNumberEntry,
  type StockNumberMode,
  type StockNumberOnHand,
  NUMBERS_WITHHELD,
  type StockNumbersGateway,
} from './stock-numbers.js';
import {
  arrivalDayName,
  type ArrivingLotView,
  type DailyStockGateway,
  typedLotDays,
} from './daily-stock.js';
import { canonicalStockTrackingNumber } from '../../../packages/canonical-model/src/stock-tracking.js';
import type { ReturnCreditOffer } from '../../../packages/canonical-model/src/return-credit.js';
import {
  takenBillingCautions,
  type LineStockPositionGateway,
  type ReturnCreditGateway,
  type SlipStockPositionGateway,
} from './line-position.js';
import type { UnbilledLinesGateway } from './bill-stage-words.js';
import {
  asksOnlyFoundCosts,
  foundCostAnswers,
  offerFoundCosts,
  postsStock,
  stockDifferenceRefusal,
  type StockDifferencesGateway,
} from './stock-difference.js';
import { offerShareBoxes, shareProblems, typedShares } from './share-boxes.js';
import {
  moveLinesAnswers,
  moveLinesProblems,
  moveLinesShown,
  movesLines,
  offerMoveLines,
} from './move-lines.js';
import { LINE_STOCK_QUANTITIES } from '../../../packages/canonical-model/src/line-stock.js';
import {
  duration,
  entityWords,
  clockOverSentence,
  clockStageSentence,
  clockWorkAsk,
  timeClockSentence,
  wallTime,
  type TimeClockMineView,
  type TimeClockOpenEntryView,
  type PayRateRowView,
  type TimeClockPageGateway,
  type TimeEntryRowView,
} from './time-clock.js';
import { TIME_CLOCK_NAME_TOKEN } from '../../../packages/canonical-model/src/time-clock.js';
import {
  cardHeaderText,
  emptyStateSentence,
  foldedBody,
  newestFirst,
  returnsToEntry as workLogReturnsToEntry,
  workLogCode,
  workLogSentence,
  WORK_LOG_DISCUSSION_HINT,
  WORK_LOG_HEADING,
  WORK_LOG_PAGE_SIZE,
  type ViewerPageGateway,
  type WorkLogSectionView,
} from './work-log.js';
import {
  VIEWER_NAME_TOKEN,
  WORK_LOG_READ_BINDING,
  type WorkLogReadRow,
} from '../../../packages/canonical-model/src/work-log.js';
import {
  messageAttributes,
  messageBody,
  saidForGeneral,
  surfaceMessage,
} from './message-render.js';
import type { SurfaceMessageCode } from './message-catalog.js';
import {
  approvalDeciderSentence,
  approvalFormOffered,
  type ApprovalStepTold,
  type RecordApprovalGateway,
  takenBackWords,
  type RecordApprovalRequest,
  type RequestTakenBack,
} from '../../../packages/runtime/src/record-approvals.js';
import {
  approvalFactRows,
  approvalFieldLabels as recordApprovalFieldLabels,
  approvalFieldWords as stepFieldLabels,
  approvalLabel as recordApprovalLabel,
  approvalLinesOver,
  approvalRefusal,
  approvalTargetRows,
  groupedAmount,
  linesNotShown,
  approvalStepsTable,
  linesOverTable,
  nameApprovalSteps,
  recordTypeWords,
  type ApprovalRow,
} from '../../../packages/runtime/src/approval-card.js';
import { recordApprovalSteps } from './approval-linked-step.js';

/**
 * NARROW-SCREENS-1, BATCH-254: the rows a person reads before Confirm. A
 * table on a wide screen; on a phone each row reads as label and value pairs
 * (`table.review-pairs` in ledger-styles.ts), so no figure is out of view. The
 * roles are written out because a table shown as blocks loses its own.
 */
export const reviewPairs = (
  columns: readonly string[],
  rows: readonly (readonly string[])[],
): string =>
  `<table class="review-pairs" role="table"><thead role="rowgroup"><tr role="row">${columns.map((c) => `<th scope="col" role="columnheader">${h(c)}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.map((row) => `<tr role="row">${row.map((cell, at) => `<td role="cell" data-column-label="${h(columns[at] ?? '')}">${h(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

export {
  displayFieldValue,
  fieldFileCell,
  outsideAnswerOf,
  logicalSuffix,
  presentedField,
  valueInFile,
} from './field-value-format.js';
/** TICK-ACT-1: how the pages of ticked rows write a value, a number, a table. */
/** PAY-FILE-1: what a field of any record is, for a file that has to write it
 * exactly: whether it is a number, and the currency or unit it stands in. */
export const figureOfField =
  (view: RequestRuntimeView): FigureOfField =>
  (fieldId, record) => {
    const field = presentedField(view, fieldId);
    return field
      ? {
          kind: field.kind,
          unit: field.logical ? logicalSuffix(field.logical, record) : null,
          money: field.logical?.logicalType === 'money',
        }
      : null;
  };
export const tickDraw = (view: RequestRuntimeView): TickDraw => ({
  value: (record, fieldId, value) =>
    displayFieldValue(view, record, fieldId, value),
  unit: (fieldId, record) => {
    const logical = presentedField(view, fieldId)?.logical;
    return {
      unit: logical ? logicalSuffix(logical, record) : null,
      money: logical?.logicalType === 'money',
    };
  },
  decimal: canonicalDecimal,
  table: reviewPairs,
});

const compositionMessage = (
  code: Extract<SurfaceMessageCode, `COMPOSITION_${string}`>,
  role: 'alert' | 'status' | null = null,
) =>
  `<div ${role ? `role="${role}"` : ''} ${messageAttributes({ code })}>${messageBody({ code }, '', 'h2')}</div>`;
/**
 * A section that did not load. One company's rows on a record every company
 * shares say which choice is missing; any other failure stays the section
 * failure, never an empty table.
 */
const childFailure = (error: CompositionData['children'][number]['error']) =>
  error === 'QUERY_LEGAL_ENTITY_SCOPE_REQUIRED'
    ? `<div role="status" ${messageAttributes({ code: error })}>${messageBody({ code: error }, 'Workspace', 'h2')}</div>`
    : compositionMessage('COMPOSITION_CHILD_FAILED', 'alert');

type Column = SurfaceComposition['fields'][number];
const columnPriority = (column: Column) =>
  column.presentation?.priority ?? column.orderKey;
type Action = SurfaceComposition['actions'][number];
type Value = Action['steps'][number]['bindings'][number]['value'];

/** A review can be omitted only when every declared step is an ordinary,
 * active operation that needs no human confirmation. */
function taskCanApplyDirectly(
  view: RequestRuntimeView,
  action: Action,
): boolean {
  if (action.presentation?.task || action.steps.length === 0) return false;
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  return action.steps.every((step) => {
    const operation = catalog.find(
      (candidate) => candidate.operationId === step.operation.targetId,
    );
    return (
      operation?.lifecycle === 'active' &&
      operation.tier === 'o0' &&
      operation.confirmation === 'none'
    );
  });
}

type Row = {
  record: SemanticRecordDto;
  cells: Readonly<Record<string, string>>;
  /** TOTALS-LINE-1: by column, the way from a total to what it counted. */
  opens?: Readonly<Record<string, string>>;
};
export interface CompositionData {
  /** SCREENS-UPGRADE-1: buttons this person may use on every row of a line table. */
  rowButtons?: Readonly<Record<string, readonly RowButton[]>>;
  /** BUTTON-ACTS-1: the buttons beside each line, by the type of the line. */
  lineButtons?: ReadonlyMap<string, readonly StepButtonShown[]>;
  record: SemanticRecordDto;
  fields: Row;
  fieldsFailed: boolean;
  /**
   * SHARED-LISTS-2: a field holding a linked record's ID reads "not shown to
   * you". The page opens; its tasks and its printed document are refused, as
   * they are while its fields are unread.
   */
  fieldNamesWithheld?: true;
  children: {
    definition: SurfaceComposition['children'][number];
    rows: Row[];
    status: 'ready' | 'empty' | 'failed';
    /**
     * SHARED-LISTS-2: a name on its rows reads "not shown to you". The rows
     * are shown; a task on them is refused, as it is while they are unread.
     */
    namesWithheld?: true;
    /** Why a section did not load: a failed read, or no company chosen yet. */
    error?: 'COMPOSITION_CHILD_FAILED' | 'QUERY_LEGAL_ENTITY_SCOPE_REQUIRED';
  }[];
  selections: Record<string, SemanticRecordDto>;
  selected: SemanticRecordDto | null;
  selectedDatasetId: string | null;
  url: string;
  scope: string | null;
  /** MADE-PLAN-1: the hours clocked on it, where it has such a total. */
  clocked?: ClockedHours;
  /** LINE-HOST-1: the record this line belongs to; absent on a record. */
  lineOf?: LineRecord;
  /** BILL-LINES-STAGE-1: why it is not billed in the stage it is in. */
  billStops?: readonly string[];
  /** BILL-CONTROL-1: its lines above a limit, by the action that waits. */
  linesOver?: readonly {
    readonly action: string;
    readonly count: number;
    readonly rows?: readonly LineOver[];
  }[];
  /** APPROVAL-STEPS-1: the steps of each action that waits for them here. */
  approvalSteps?: readonly {
    readonly action: string;
    readonly steps: readonly ApprovalStepTold[];
  }[];
  /** COUNT-BOOKS-1: what this posted count or stock document booked. */
  stockBooked?: readonly string[];
  /** CLOCK-FIX-1: why no clock may start at the stage the record is in. */
  clockStop?: string;
  /** OPENED-FILLS-1: the open work its clock is for, each with its page. */
  clockAsk?: {
    readonly sentence: string;
    readonly work: readonly LineLink[];
    readonly more: boolean;
  };
  /** UNIT-EXCHANGE-1: the units of its exchanged bookings, or the exchanged
   * bookings this unit was out on. */
  exchanges?: readonly ExchangeNote[];
  /** EXCHANGE-ASKS-1: why each was exchanged. */
  exchangeReasons?: readonly ExchangeReasonNote[];
  /** Current-request advisory offers, never authority for a later invocation. */
  offeredActionIds: ReadonlySet<string>;
  /** ROLE-SHARED-2: those among them that only a tick of the role opens. */
  ticked?: ReadonlyMap<string, TickedTask>;
  /** RETURN-CREDIT-1: what can be credited of what came back, on the record
   * and on its return. */
  returnCredits?: readonly ReturnCreditOffer[];
  /**
   * LINKED-STEP S1 (A6): composed actions withheld because a step is a move
   * that also does a linked step. Each is shown as a way to the move's own
   * review instead (the record page reviews it with prepareMoveReview).
   */
  linkedStepDoors?: readonly {
    readonly actionId: string;
    readonly label: string;
    readonly operationId: string;
    /** True when the door may post the page's record: one step, bound to it. */
    readonly door: boolean;
    /** The plain sentence shown instead when it may not. */
    readonly sentence: string;
    /**
     * DEFERRED-REVENUE-1: a single-step Task whose operation is reviewed by
     * its engine before confirmation (prepareIssueConfirmation), not a move.
     */
    readonly reviewed?: true;
    /** Which record its steps are on (`linkedStepWhere`). */
    readonly where?: string;
  }[];
  /**
   * BOOKING-SLOT-UI T3: the owner's live bookings, read once per render when
   * a Task of the page reads a booking value. Unavailable makes every booking
   * value unavailable.
   */
  bookings?: LiveBookings;
  approvals?: readonly RecordApprovalRequest[] | 'failed';
  /** UPGRADE-REPAIR-1: the reader's requests that a change of the application
   * took back. */
  takenBack?: readonly RequestTakenBack[];
  /**
   * TIME-CLOCK T7: the viewer's own open clocks, read once per render when a
   * Task of the page reads a time-clock value. 'failed' makes every such
   * value unavailable, so no Clock Task is offered.
   */
  timeClock?: TimeClockMineView | 'failed';
  /** TIME-CLOCK §6.3: the record's Time list, when its type records time. */
  timeEntries?: {
    readonly label: string;
    readonly rows: readonly TimeEntryRowView[] | null;
    /** What the same read answered of the record itself. */
    readonly values?: Readonly<Record<string, ImmutableJsonValue>>;
    readonly corrected?: readonly CorrectedEntryView[];
    /** TIME-RULES-1: what its clock asks, in the company's words. */
    readonly words?: {
      readonly asked: (about: string) => string;
      readonly answer: (about: string, value: string) => string;
    };
    /** The zone in which added time is read now. */
    readonly zone?: string;
  };
  /** Its type records time, and this person may not read it. */
  timeWithheld?: true;
  /**
   * LABOUR-COST-2: the pay rates of the record's company. Present only for a
   * viewer the server lets read them; `null` rows when the read failed.
   */
  /** `withheld`: this person may not read them. */
  payRates?: { readonly rows: readonly PayRateRowView[] | null } | 'withheld';
  /**
   * WORK-LOG T-viewer: the signed-in person's display name, resolved on the
   * server when a Task reads the viewer value. 'failed' makes it unavailable,
   * so the Task is not offered.
   */
  viewer?: { readonly name: string | null } | 'failed';
  /** WORK-LOG §6.3: the record's work log, when its type declares one. */
  workLog?: WorkLogSectionView;
  /**
   * TASKS-SURVIVE-1: confirmed Tasks on this record that did not finish (a
   * restart, a deploy, another server): who started each, when, and which
   * steps are done. Labels only.
   */
  taskJournals?: readonly TaskJournalNotice[] | 'failed';
  /** TASKS-SURVIVE-3: the viewer may edit the record, so may Dismiss. */
  taskJournalMayEdit?: boolean;
  /** LOST-SAYS-1: the zone of the company's calendar, where one is told. */
  companyZone?: string | null;
}
/** One unfinished Task as the record page shows it. */
export interface TaskJournalNotice {
  readonly journalId: string;
  readonly actionId: string;
  readonly label: string;
  readonly starterName: string | null;
  readonly startedByMe: boolean;
  readonly startedAt: Date;
  /** The application went live in another version since it started. */
  readonly moved: boolean;
  readonly done: readonly string[];
  readonly remaining: readonly string[];
  readonly uncertain: boolean;
  readonly started: boolean;
  /** BATCH-249B (P2): touched in the last two minutes; no Dismiss. */
  readonly running: boolean;
  /** BATCH-249E: its next step was refused, for certain: this sentence. */
  readonly refusedReason: string | null;
}
const ordered = <T extends { orderKey: number }>(values: readonly T[]): T[] =>
  [...values].sort((a, b) => a.orderKey - b.orderKey);
const recordValue = (
  record: SemanticRecordDto | null,
  field: string,
): ImmutableJsonValue => {
  if (!record) throw new Error('COMPOSITION_RECORD_REQUIRED');
  if (field === 'recordId') return record.recordId;
  if (field === 'revision') return record.revision;
  if (Object.hasOwn(record.values, field)) return record.values[field]!;
  const relation = record.relationLabels?.[field];
  if (relation) return relation.recordId;
  throw new Error('The declared record value is unavailable.');
};
/** A positive exact decimal, as a governed figure states one. */
const POSITIVE_DECIMAL = /^(?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*)$/;

/**
 * The relations of its record a composition names -- a column labelled
 * through the related record's get, or a link that opens it -- which the
 * record's get is asked to state (`relationTargets`). The validator admits a
 * name outside the record query's results only as a relation of the record.
 */
export function compositionRelationTargets(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
): readonly string[] {
  const composition = surface.composition;
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    surface.dataSourceQueryId,
  );
  if (!composition || !definition || definition.queryType !== 'get') return [];
  const results = new Set<string>([
    'recordId',
    'revision',
    ...definition.selections.map((selection) => selection.fieldId),
    ...Object.values(definition.readModel?.resultFields ?? {}),
    ...(definition.rollups ?? []).map((rollup) => rollup.fieldId),
    ...(definition.derivedTotals ?? []).map((total) => total.fieldId),
    ...calculatedDisplaysForQuery(view, definition.queryId).map(
      ({ declaration }) => declaration.fieldId,
    ),
  ]);
  const named: string[] = [
    ...new Set(
      [
        ...composition.fields.map((column) => column.field),
        ...composition.actions.flatMap((action) =>
          action.navigate?.record.source === 'record'
            ? [action.navigate.record.field]
            : [],
        ),
      ].filter((field) => !results.has(field)),
    ),
  ];
  // FACTS-OF-DATES-1: and the links its buttons ask about, as far as one read
  // states them; a button whose link is not stated is offered and asks itself.
  const conditions = buttonConditions(view);
  for (const action of composition.actions)
    for (const step of action.steps)
      for (const fact of conditions.get(step.operation.targetId)?.facts ?? [])
        if (
          fact.kind === 'link' &&
          !named.includes(fact.link) &&
          named.length < MAXIMUM_RELATION_TARGETS
        )
          named.push(fact.link);
  return named;
}

/** The record read a composition page and its Tasks make: the record, with the relations it names. */
function recordArguments(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  recordId: string | null,
): Record<string, ImmutableJsonValue> {
  const relationTargets = compositionRelationTargets(view, surface);
  return {
    recordId,
    includeArchived: false,
    ...(relationTargets.length
      ? { relationTargets: [...relationTargets] }
      : {}),
  };
}

/** The page seen from one row of a dataset: that row selected there. */
function withRow(
  data: CompositionData,
  datasetId: string,
  record: SemanticRecordDto,
): CompositionData {
  return {
    ...data,
    selected: record,
    selectedDatasetId: datasetId,
    selections: { ...data.selections, [datasetId]: record },
  };
}

/** One record as its page reads it, or null where it cannot be read. */
export async function pageRecord(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  recordId: string,
  scope: string | null,
  gateways: CompositionGateways,
): Promise<SemanticRecordDto | null> {
  const read = await query(
    view,
    gateways,
    surface.dataSourceQueryId,
    scope,
    recordArguments(view, surface, recordId),
  ).catch(() => null);
  return read?.records[0] ?? null;
}

async function query(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  queryId: string,
  scope: string | null,
  args: Record<string, ImmutableJsonValue>,
  /** SHARED-NAMES-1: only for a read whose shown field is checked after it. */
  names?: { readonly acceptNamesOnly: true },
) {
  const definition = registeredSemanticQueryFromPinnedView(view, queryId);
  if (!definition || definition.queryType === 'aggregate')
    throw new Error('The declared record query is unavailable.');
  if (definition.legalEntityScope && !scope)
    throw new Error('Choose a legal entity.');
  return gateways.queryGateway.invoke(
    view,
    {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        ...args,
        ...(definition.legalEntityScope
          ? { [definition.legalEntityScope.operand.parameterId]: scope }
          : {}),
      },
    },
    ...(names ? [names] : []),
  );
}

/** RECORD-PARTS-1: fields of a record as its page and its lists write them. */
export const presentCells = async (
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  scope: string | null,
  record: SemanticRecordDto,
  fieldIds: readonly string[],
  /** The record of a line, which may store the currency of its amounts. */
  header?: SemanticRecordDto,
): Promise<Readonly<Record<string, string>>> =>
  (
    await present(
      view,
      gateways,
      scope,
      record,
      fieldIds.map((field, orderKey) => ({
        columnId: field as Column['columnId'],
        field,
        label: '',
        orderKey,
      })),
      undefined,
      undefined,
      header,
    )
  ).cells;

/** The lines of a record, or the records that link to it, one page of their own
 * list, narrowed by the database. Null: that list is no more; `company`: one
 * has to be chosen first. */
export async function readRowsOf(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  record: SemanticRecordDto,
  { kind, relationId, queryId }: Omit<PageRows, 'source'>,
  scope: string | null,
): Promise<
  | { readonly records: readonly SemanticRecordDto[]; readonly more: boolean }
  | 'company'
  | null
> {
  const list = registeredSemanticQueryFromPinnedView(view, queryId);
  if (list?.queryType !== 'list') return null;
  if (list.legalEntityScope && !scope) return 'company';
  const key = kind === 'lines' ? 'parentScope' : 'referenceScope';
  const result = requireSharedListResult(
    await query(view, gateways, queryId, scope, {
      includeArchived: false,
      list: {
        schemaVersion: SHARED_LIST_QUERY_VERSION,
        cursor: null,
        matchMode: 'substring',
        pageSize: Math.min(pageRowsShown(kind), list.maximumResultCount),
        search: '',
        sort: [],
        relationLabels: [],
        [key]: { recordId: record.recordId, relationId },
      },
    }),
  );
  const applied = result.listCoverage[key];
  if (
    applied?.recordId !== record.recordId ||
    applied.relationId !== relationId
  )
    throw new Error('The query did not apply its exact record scope.');
  return {
    records: result.records as readonly SemanticRecordDto[],
    more: result.listCoverage.hasMore,
  };
}

/** A dataset column naming its rows' to-one link, read through the target's List. */
function isRowLinkColumn(
  view: RequestRuntimeView,
  column: SurfaceComposition['fields'][number],
): boolean {
  return (
    column.reference !== undefined &&
    registeredSemanticQueryFromPinnedView(view, column.reference.query.targetId)
      ?.queryType === 'list'
  );
}

/** The label joins a dataset's row link columns ask its List read for. */
function rowLinkLabels(
  view: RequestRuntimeView,
  columns: SurfaceComposition['fields'],
  /** Withheld label queries: their names are not asked for. */
  withheld: ReadonlySet<string>,
) {
  return columns
    .filter(
      (column) =>
        isRowLinkColumn(view, column) &&
        !withheld.has(column.reference!.query.targetId),
    )
    .map((column) => ({
      fieldId: column.reference!.labelField.targetId,
      queryId: column.reference!.query.targetId,
      relationId: column.field,
    }));
}

/**
 * The queries that name the columns' linked records and that current policy
 * withholds, asked once each before the rows are read (SHARED-LISTS-2).
 */
async function withheldNames(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  scope: string | null,
  columns: SurfaceComposition['fields'],
): Promise<ReadonlySet<string>> {
  const withheld = new Set<string>();
  const asked = new Set<string>();
  for (const column of columns) {
    const queryId = column.reference?.query.targetId;
    if (!queryId || asked.has(queryId)) continue;
    asked.add(queryId);
    if (
      await nameWithheld(
        view,
        gateways.queryGateway,
        queryId,
        scope === null ? [] : [scope],
        isRowLinkColumn(view, column) ? 'label' : 'query',
        columns.flatMap((other) =>
          other.reference?.query.targetId === queryId
            ? [other.reference.labelField.targetId]
            : [],
        ),
      )
    )
      withheld.add(queryId);
  }
  return withheld;
}

/**
 * A referenced record's label: an enumeration by its option's label -- a
 * location's status reads "Quarantine", not its option id (LOCATIONS) --
 * and any other field as the text it holds, as before.
 */
export function referenceLabel(
  view: RequestRuntimeView,
  fieldId: string,
  value: ImmutableJsonValue,
): string {
  const field = presentedField(view, fieldId);
  return field?.kind === 'enumFieldType'
    ? (field.options.find((option) => option.optionId === value)?.label ??
        text(value))
    : text(value);
}

/** What a linked record is called by: its label field, or the name it had while
 * the number its type is called by is missing (NUMBER-OWN-1). */
const labelOf = (
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  fieldId: string,
) =>
  labelOrName(
    view.projections.query.payload,
    record,
    fieldId,
    recordValue(record, fieldId),
  );

/** SHARED-NAMES-1: a field of a names-only record that is not its name. */
const fieldHidden = (record: SemanticRecordDto, fieldId: string): boolean =>
  record.namesOnly === true && !(fieldId in record.values);

async function present(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  scope: string | null,
  record: SemanticRecordDto,
  columns: readonly Column[],
  /**
   * Columns naming a relation of the record, such as an invoice's order. The
   * related record is read through its own get under current policy; one it
   * withholds reads "not shown to you" and one that is gone reads "—",
   * rather than failing the page that can itself be read.
   */
  related: ReadonlySet<string> = new Set(),
  /**
   * The record's own fields that hold another record's id, such as an item's
   * preferred location (REPLENISHMENT). One whose record is gone -- archived
   * or removed -- reads "—"; one current policy withholds reads "not shown
   * to you" and is counted in `onWithheld`, so a Task's re-check of its
   * context still refuses it.
   */
  absent: ReadonlySet<string> = new Set(),
  /** CUSTOMIZE-6 slice 2: the header of a line row, when it is one. */
  header?: SemanticRecordDto,
  /** The name queries withheld from the person (`withheldNames`). */
  withheld: ReadonlySet<string> = new Set(),
  /** Told of each withheld name that is not a `related` one. */
  onWithheld: () => void = () => undefined,
): Promise<Row> {
  const cells: Record<string, string> = {};
  for (const column of columns) {
    // LINE-ROWS-1: a row's own link, labelled by the target's List in the
    // same read under that List's policy and company scope.
    if (isRowLinkColumn(view, column)) {
      if (withheld.has(column.reference!.query.targetId)) {
        cells[column.columnId] = NAME_NOT_SHOWN;
        onWithheld();
        continue;
      }
      const label = record.relationLabels?.[column.field]?.label ?? null;
      cells[column.columnId] =
        label === null
          ? text(null)
          : referenceLabel(view, column.reference!.labelField.targetId, label);
      continue;
    }
    if (record.withheldFieldIds?.includes(column.field)) {
      // A total withheld here is named in the list with the same words.
      cells[column.columnId] = keptFromRoles(view).has(column.field)
        ? NOT_SHOWN_FOR_ROLE
        : guardedFieldIds(view).has(column.field) || isTotal(view, column.field)
          ? NAME_NOT_SHOWN
          : 'Unavailable';
      continue;
    }
    // READ-SCOPE-1: there is a link, and it leads to another person's record.
    if (record.relationLabels?.[column.field]?.label === NOT_VISIBLE_TO_YOU) {
      cells[column.columnId] = NOT_VISIBLE_TO_YOU;
      continue;
    }
    const value = recordValue(record, column.field);
    if (!column.reference || value === null) {
      cells[column.columnId] =
        column.format === 'money' && typeof value === 'string'
          ? moneyText(value)
          : related.has(column.field)
            ? text(null)
            : displayFieldValue(view, record, column.field, value, header);
      continue;
    }
    const notShown = () => {
      cells[column.columnId] = NAME_NOT_SHOWN;
      if (!related.has(column.field)) onWithheld();
    };
    if (withheld.has(column.reference.query.targetId)) {
      notShown();
      continue;
    }
    let result: Awaited<ReturnType<typeof query>>;
    try {
      result = await query(
        view,
        gateways,
        column.reference.query.targetId,
        scope,
        { recordId: value, includeArchived: false },
        { acceptNamesOnly: true },
      );
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) {
        notShown();
        continue;
      }
      throw error;
    }
    // READ-SCOPE-1: there is a record, and it is not this person's own.
    if (
      result.outcome === 'not-found' &&
      (await gateways.queryGateway.previewOwnRecordsOnly?.(
        view,
        column.reference.query.targetId,
        scope ? [scope].flat() : [],
      ))
    ) {
      cells[column.columnId] = NOT_VISIBLE_TO_YOU;
      continue;
    }
    if (
      (related.has(column.field) &&
        (result.outcome !== 'exact' || result.records.length !== 1)) ||
      (absent.has(column.field) &&
        (result.outcome === 'not-found' ||
          (result.outcome === 'exact' && result.records.length === 0)))
    ) {
      cells[column.columnId] = text(null);
      continue;
    }
    if (result.outcome !== 'exact' || result.records.length !== 1)
      throw new Error('A referenced record is unavailable.');
    if (fieldHidden(result.records[0]!, column.reference.labelField.targetId)) {
      notShown();
      continue;
    }
    cells[column.columnId] = referenceLabel(
      view,
      column.reference.labelField.targetId,
      labelOf(view, result.records[0]!, column.reference.labelField.targetId),
    );
  }
  return { record, cells };
}

/**
 * BOOKING-SLOT-UI §3.5 `booking.ownerStateNotAllowed`: the states the refused
 * operation's limit allows, in the record's own state words ("Quote or
 * Contract"), and the role it limits. A set's root carries no limit: its
 * members' own limits are read (the writer checks each member, 0140), and
 * when they differ nothing is named. A state is named only by its label in
 * the release, never by its ID; null when any label is missing or no limit
 * applies (the sentence then names no states).
 */
export function allowedStates(
  view: RequestRuntimeView,
  operationId: string,
): { readonly words: string; readonly slotIds: readonly string[] } | null {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const byId = (id: string) =>
    catalog.find((candidate) => candidate.operationId === id);
  const operation = byId(operationId);
  const members = (
    operation as
      { booking?: { memberOperations?: readonly string[] } } | undefined
  )?.booking?.memberOperations;
  const limited = (members ?? [operationId]).flatMap((id) => {
    const op = byId(id);
    const limit = op ? bookingStateLimit(op.precondition) : null;
    const slotId = (op as { booking?: { slotId?: string } } | undefined)
      ?.booking?.slotId;
    return limit ? [{ limit, slotId: slotId ?? '' }] : [];
  });
  const first = limited[0]?.limit;
  if (
    !first ||
    limited.some(
      ({ limit }) =>
        limit.fieldId !== first.fieldId ||
        limit.states.join() !== first.states.join(),
    )
  )
    return null;
  const field = presentedField(view, first.fieldId);
  const words = first.states.map((state) =>
    field?.kind === 'enumFieldType'
      ? field.options.find((option) => option.optionId === state)?.label
      : undefined,
  );
  if (words.some((word) => word === undefined)) return null;
  return {
    words:
      words.length > 1
        ? words.slice(0, -1).join(', ') + ' or ' + words.at(-1)!
        : words[0]!,
    slotIds: limited.map(({ slotId }) => slotId),
  };
}
/** The allowed states' words alone (see `allowedStates`). */
export function allowedStatesWords(
  view: RequestRuntimeView,
  operationId: string,
): string | null {
  return allowedStates(view, operationId)?.words ?? null;
}

/**
 * T5 (docs/design-notes/BOOKING-SLOT-UI.md §2.1, slice 3): a Task whose step 1
 * runs on the page's own record (binds `recordId` from it, and its operation
 * reads back the page's own type) is not offered while that operation's
 * precondition does not hold on the record, as the bare command it replaces
 * was not (`component-registry.ts` operationAvailableForRecord). Later steps
 * and steps over other types are not evaluated: an earlier step may make
 * theirs true, or they read another record (control C4). Only a precondition
 * that provably fails on the record withholds the offer; one the page image
 * cannot evaluate (a compared value absent from the image included) keeps
 * today's offer, because the executor (for booking,
 * `booking_apply`) is the authority either way.
 *
 * COUNT-BUTTON-2: nor is a Task whose first operation refuses every answer on
 * this type. The release's loader says which: the page sees no links.
 */
export function firstStepGuardHolds(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  action: SurfaceComposition['actions'][number],
): boolean {
  const step = action.steps[0];
  if (step && view.neverAnswered?.includes(step.operation.targetId))
    return false;
  if (
    !step?.bindings.some(
      (binding) =>
        binding.path.length === 1 &&
        binding.path[0] === 'recordId' &&
        binding.value.source === 'record' &&
        binding.value.field === 'recordId',
    )
  )
    return true;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === step.operation.targetId);
  const entityId = surfaceSourceEntityId(view, surface);
  if (!operation || entityId === null) return true;
  // FACTS-OF-DATES-1: what the owner asked of the record for this button.
  const gate = buttonConditions(view).get(operation.operationId);
  if (gate && recordConditionHolds(gate, statedOn(record)) === false)
    return false;
  // BOOKED-STAGES-1: Generate charges stays offered in a stage it refuses:
  // its own review says why, and which action comes first.
  if (isGenerateCharges(operation)) return true;
  // TAKE-OFFER-1: Take reads back its slip, so its declared record steps are
  // asked here, before the read-back test below would pass it unasked.
  if (
    'lineStock' in operation &&
    operation.lineStock?.host.entity === entityId &&
    !takeStepAllows(operation.lineStock.host.takeIn, record)
  )
    return false;
  if (
    registeredSemanticQueryFromPinnedView(
      view as never,
      operation.readBackQueryId,
    )?.sourceEntityId !== entityId
  )
    return true;
  // CANCEL-EFFECTS-1 (ruling 6): Hold, Confirm and Change hours are not
  // offered on a record in a state only cancelling moves reach (the booking
  // executor refuses them there, BOOKING_OWNER_CANCELLED); nor an exchange.
  const booking = (operation as { booking?: { operation?: string } }).booking;
  if (
    booking &&
    [...BOOKING_LIMITED_COMMANDS, 'swap'].includes(String(booking.operation))
  ) {
    const payload = view.projections.operation.payload;
    const field = compiledStateField(payload, entityId);
    const state = field ? record.values[field] : undefined;
    if (
      field &&
      typeof state === 'string' &&
      cancelledOnlyStates(payload, entityId, field).has(state)
    )
      return false;
  }
  return (
    evaluateRegisteredOperationPrecondition(
      operation.precondition,
      record.values,
      { absentUnknown: true },
    ).outcome !== 'refused'
  );
}

/**
 * CLOCK-FIX-1: the Clock in of this record type, when the stage of the record,
 * or of the record it is a line of, lets no clock start, and the sentence that
 * says so. A stage this person may not read, or that has no name, keeps the
 * offer: the clock's writer decides under the record's lock either way.
 */
async function clockStageStop(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  scope: string | null,
  gateways: CompositionGateways,
  data: Pick<CompositionData, 'lineOf'>,
): Promise<{ readonly operationId: string; readonly sentence: string } | null> {
  const clockIn = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (candidate) =>
      candidate.lifecycle === 'active' &&
      'timeClock' in candidate &&
      candidate.timeClock?.operation === 'clockIn' &&
      candidate.timeClock.entityId === record.entityId,
  );
  const clock =
    clockIn && 'timeClock' in clockIn ? clockIn.timeClock : undefined;
  if (clock?.operation !== 'clockIn') return null;
  // LOOSE-ENDS-271: the owner's choice first, then where the work is over.
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: unknown;
  };
  const rules = [
    ...(clock.stages ?? []).map((rule) => ({ ...rule, over: false })),
    ...[record.entityId, data.lineOf?.entityId].flatMap((type) => {
      const rule = type && overStagesOf(operations, surfaces, type);
      return rule ? [{ ...rule, over: true }] : [];
    }),
  ];
  for (const rule of rules) {
    const own = rule.entityId === record.entityId;
    let values: SemanticRecordDto['values'] | undefined = record.values;
    if (!own) {
      const parent = data.lineOf;
      if (parent?.entityId !== rule.entityId) continue;
      values = await query(
        view,
        gateways,
        `${rule.entityId.replace(':entity.', ':query.')}_get`,
        scope,
        { recordId: parent.recordId, includeArchived: false },
      )
        .then((read) =>
          read.outcome === 'exact' ? read.records[0]?.values : undefined,
        )
        .catch(() => undefined);
    }
    const stage = values?.[rule.stateFieldId];
    if (
      typeof stage !== 'string' ||
      rule.stateIds.includes(stage) !== rule.over
    )
      continue;
    const field = presentedField(view, rule.stateFieldId);
    const nameOf = (id: string) =>
      field?.kind === 'enumFieldType'
        ? field.options.find((option) => option.optionId === id)?.label
        : undefined;
    const allowed = rule.stateIds.map(nameOf);
    const here = nameOf(stage);
    if (rule.over) {
      if (here === undefined) continue;
      return {
        operationId: clockIn!.operationId,
        sentence: clockOverSentence({
          typeLabel: entityWords(record.entityId),
          recordLabel: own ? null : entityWords(rule.entityId),
          stage: here,
          leadsOn: stageMovesOf(operations, rule.entityId).some(
            (move) => move.from === stage && move.to !== stage,
          ),
        }),
      };
    }
    if (here === undefined || allowed.includes(undefined)) continue;
    return {
      operationId: clockIn!.operationId,
      sentence: clockStageSentence({
        typeLabel: entityWords(record.entityId),
        recordLabel: own ? null : entityWords(rule.entityId),
        stage: here,
        allowed: allowed as string[],
      }),
    };
  }
  return null;
}

/** The most open work named beside the clock. */
const CLOCK_WORK_NAMED = 20;
/**
 * OPENED-FILLS-1: the work that belongs to this record and is open, where the
 * owner says that time then goes on it. Only what this person may read is
 * named; where that is none, or it cannot be read now, the button stays and
 * the clock's writer answers.
 */
async function clockOpenWork(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  scope: string | null,
  gateways: CompositionGateways,
): Promise<
  | ({ readonly operationId: string } & NonNullable<
      CompositionData['clockAsk']
    >)
  | null
> {
  const clockIn = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (one) =>
      one.lifecycle === 'active' &&
      'timeClock' in one &&
      one.timeClock?.operation === 'clockIn' &&
      one.timeClock.entityId === record.entityId,
  );
  const clock =
    clockIn && 'timeClock' in clockIn ? clockIn.timeClock : undefined;
  const rule = clock?.operation === 'clockIn' ? clock.openWork : undefined;
  if (!rule) return null;
  const page = lineRecordPage(view, rule.entityId);
  if (!page) return null;
  const queryId = `${rule.entityId.replace(':entity.', ':query.')}_list`;
  const isLine = isRecordLine(view, rule.entityId);
  try {
    const found = [];
    let more = false;
    for (const value of rule.stateIds) {
      const result = requireSharedListResult(
        await query(view, gateways, queryId, scope, {
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: CLOCK_WORK_NAMED,
            search: '',
            sort: [],
            relationLabels: [],
            [isLine ? 'parentScope' : 'referenceScope']: {
              recordId: record.recordId,
              relationId: rule.relationId,
            },
            fieldFilters: [{ fieldId: rule.stateFieldId, value }],
          },
        }),
      );
      found.push(...result.records);
      more ||= result.listCoverage.hasMore;
    }
    return found.length
      ? {
          operationId: clockIn!.operationId,
          sentence: clockWorkAsk(
            entityWords(record.entityId),
            resourceLabel(view, rule.entityId),
          ),
          work: found.slice(0, CLOCK_WORK_NAMED).map((one) => ({
            href: linePageHref(view, page, one.recordId, scope),
            name: lineName(view, page, one),
            buttons: [],
          })),
          more: more || found.length > CLOCK_WORK_NAMED,
        }
      : null;
  } catch {
    return null;
  }
}

/**
 * TAKE-OFFER-1: withheld only when the record's stored state is known and is
 * not a declared take step. No steps declared, or a state this page cannot
 * read, keeps the offer: the draft step refuses under the record's lock.
 */
function takeStepAllows(
  takeIn:
    { readonly field: string; readonly states: readonly string[] } | undefined,
  record: SemanticRecordDto,
): boolean {
  const state = takeIn && record.values[takeIn.field];
  return typeof state !== 'string' || takeIn!.states.includes(state);
}

/**
 * TAKE-OFFER-1: Put back is pressed on the slip's page and waits for the same
 * steps of the record the slip was taken for. The record is reached through
 * the slip's own link and read with its own get, under the viewer's policy;
 * anything that cannot be read keeps the offer. Answers the binding whose
 * steps are not met, or null where Put back may be offered.
 */
export async function putBackStepBlock(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  slip: SemanticRecordDto,
  action: SurfaceComposition['actions'][number],
  scope: string | null,
  gateways: CompositionGateways,
): Promise<LineStockBinding | null> {
  try {
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const byId = (id: string) =>
      catalog.find((candidate) => candidate.operationId === id);
    const put = byId(action.steps[0]?.operation.targetId ?? '');
    if (
      !put ||
      'lineStock' in put ||
      put.effect.kind !== 'registeredCapabilityEffect' ||
      put.effect.capability.targetId !== LINE_STOCK_DRAFT_CAPABILITY
    )
      return null;
    const made = registeredSemanticQueryFromPinnedView(
      view as never,
      put.readBackQueryId,
    )?.sourceEntityId;
    const page = surfaceSourceEntityId(view, surface);
    const headerOf = (operationId: string) =>
      (
        byId(operationId) as
          { documentPosting?: { header?: { entity?: string } } } | undefined
      )?.documentPosting?.header?.entity;
    const takes = catalog.flatMap((candidate) => {
      const lineStock =
        'lineStock' in candidate ? candidate.lineStock : undefined;
      return lineStock &&
        headerOf(lineStock.return.returnOperation) === made &&
        headerOf(lineStock.slip.issueOperation) === page
        ? [lineStock]
        : [];
    });
    const binding = takes.length === 1 ? takes[0]! : null;
    if (!binding?.host.takeIn) return null;
    // The slip's own get, asked to state its link to the record.
    const linked = await query(
      view,
      gateways,
      surface.dataSourceQueryId,
      scope,
      {
        recordId: slip.recordId,
        includeArchived: false,
        relationTargets: [binding.slip.host],
      },
    );
    const recordId =
      linked.outcome === 'exact' && linked.records.length === 1
        ? linked.records[0]!.relationLabels?.[binding.slip.host]?.recordId
        : null;
    if (!recordId) return null;
    const read = await query(
      view,
      gateways,
      `${binding.host.entity.replace(':entity.', ':query.')}_get`,
      scope,
      { recordId, includeArchived: false },
    );
    const host =
      read.outcome === 'exact' && read.records.length === 1
        ? read.records[0]!
        : null;
    return host?.entityId !== binding.host.entity ||
      takeStepAllows(binding.host.takeIn, host)
      ? null
      : binding;
  } catch {
    return null;
  }
}

/**
 * REPAIR-EDGES-1: a press from an old page of a stock action its record's
 * state no longer allows says which state it needs, in the engine's own
 * sentence. Null for every other refusal, which keeps the general message.
 */
async function stockStepRefusal(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  action: SurfaceComposition['actions'][number],
  scope: string | null,
  gateways: CompositionGateways,
): Promise<string | null> {
  const operationId = action.steps[0]?.operation.targetId;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === operationId);
  const take =
    operation && 'lineStock' in operation ? operation.lineStock : undefined;
  if (take)
    return take.host.entity === surfaceSourceEntityId(view, surface) &&
      !takeStepAllows(take.host.takeIn, record)
      ? lineStockStepRefusal(view, take, 'taken')
      : null;
  const back = await putBackStepBlock(
    view,
    surface,
    record,
    action,
    scope,
    gateways,
  );
  return back && lineStockStepRefusal(view, back, 'put back');
}

/** FACTS-OF-DATES-1: what a page knows of its record for a button's condition:
 * a value, a linked record's ID, null for an empty one, undefined for one the
 * page does not state. "Not visible to you" is said only of a link that stands,
 * so it is filled in, for everybody; never whose it is. */
export const statedOn =
  (record: Pick<SemanticRecordDto, 'values' | 'relationLabels'>) =>
  (id: string): unknown => {
    if (Object.hasOwn(record.values, id)) return record.values[id];
    const link = record.relationLabels?.[id];
    return link?.label === NOT_VISIBLE_TO_YOU
      ? NOT_VISIBLE_TO_YOU
      : link && link.recordId;
  };

/** FACTS-OF-DATES-1: what each button of a design asks of its record. */
const buttonConditions = (
  view: RequestRuntimeView,
): ReadonlyMap<string, RecordCondition> =>
  new Map(
    (
      (
        view.projections.surface?.payload as
          | {
              documentGenerations?: readonly {
                operationId: string;
                gateWhen?: RecordCondition;
              }[];
            }
          | undefined
      )?.documentGenerations ?? []
    ).flatMap((one) =>
      one.gateWhen ? [[one.operationId, one.gateWhen] as const] : [],
    ),
  );

/** START-UNDO-1: whether this takes back what a press made: its review says so
 * beside the reason a person typed, which changes nothing of it. */
const takesBack = (view: RequestRuntimeView, operationId: string): boolean =>
  !!(
    view.projections.surface.payload as {
      documentGenerations?: readonly {
        operationId: string;
        target: { kind: string };
      }[];
    }
  ).documentGenerations?.some(
    (g) => g.operationId === operationId && g.target.kind === 'takeBack',
  );

/** The buttons that draft a credit for what came back, by their operation. */
const returnCreditOperations = (
  view: RequestRuntimeView,
): ReadonlySet<string> =>
  new Set(
    (
      (
        view.projections.surface.payload as {
          documentGenerations?: readonly {
            operationId: string;
            target: { kind: string };
          }[];
        }
      ).documentGenerations ?? []
    ).flatMap((g) =>
      g.target.kind === 'credit' || givesTimeBack(g.target)
        ? [g.operationId]
        : [],
    ),
  );

/**
 * ROLE-SHARED-1: the company a Task of the company's own page is pressed for by
 * a tick: that very company, named by the page's address. Null: no tick opens
 * this press here, and it is refused to a role of one company as before.
 */
export function tickCompanyOf(
  record: { readonly entityId: string; readonly recordId: string },
  operation: Parameters<typeof pressOfOperation>[0] | undefined,
): string | null {
  return operation !== undefined &&
    isCompanyEntity(record.entityId) &&
    pressTickOf(pressOfOperation(operation)) !== null
    ? record.recordId
    : null;
}

/** Whether the person may press these: by their rights, or one by a tick. */
async function mayPress(
  view: RequestRuntimeView,
  gateway: CompositionGateways['operationGateway'],
  record: SemanticRecordDto,
  operationIds: readonly string[],
  scope: string | null,
): Promise<boolean> {
  if (
    (await gateway.previewTaskEligibility(view, operationIds, scope)) ===
    'eligible'
  )
    return true;
  const [only, ...more] = operationIds;
  const company =
    only !== undefined && !more.length && isCompanyEntity(record.entityId)
      ? tickCompanyOf(
          record,
          parsePinnedOperationCatalog(view.projections.operation.payload).find(
            ({ operationId }) => operationId === only,
          ),
        )
      : null;
  return (
    company !== null &&
    (await gateway.previewTickEligibility(view, only!, company)) === 'eligible'
  );
}

export async function loadSurfaceComposition(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  requestUrl: string,
  scope: string | null,
  gateways: CompositionGateways,
): Promise<CompositionData> {
  const composition = surface.composition!;
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  const data: CompositionData = {
    record,
    fields: { record, cells: {} },
    fieldsFailed: false,
    children: [],
    selections: {},
    selected: null,
    selectedDatasetId: null,
    url: url.pathname + url.search,
    scope,
    offeredActionIds: new Set(),
  };
  const lineOf = await lineRecordOf(view, gateways, surface, record, scope);
  if (lineOf) data.lineOf = lineOf;
  const offeredActionIds = new Set<string>();
  const byTick = new Map<string, OpenedTask>();
  const tickOffers: TickOffers = new Map();
  if (gateways.stockDifferences && scope && postsStock(record.entityId))
    data.stockBooked = await gateways
      .stockDifferences(view, scope, record.entityId, record.recordId)
      .catch(() => ['What this booked could not be read just now.']);
  // RETURN-CREDIT-1: read once for the button and the words beside it. When
  // it cannot be read the button is not offered: no rights are assumed.
  const creditActions = returnCreditOperations(view);
  if (creditActions.size && gateways.returnCredit && scope)
    data.returnCredits = await gateways
      .returnCredit(view, scope, record)
      .catch(() => []);
  const opensByTick = async (action: Action): Promise<boolean> => {
    const task = await tickedTask(
      view,
      gateways.operationGateway,
      action,
      scope,
      tickOffers,
    );
    if (task) byTick.set(action.actionId, task);
    return task !== null;
  };
  await Promise.all(
    composition.actions
      .filter((action) => !action.navigate)
      .map(async (action) => {
        try {
          const credit = action.steps.find((step) =>
            creditActions.has(step.operation.targetId),
          );
          if (
            credit &&
            gateways.returnCredit &&
            !data.returnCredits?.some(
              (offer) =>
                offer.offered &&
                offer.operationId === credit.operation.targetId,
            )
          )
            return;
          if (
            action.steps.every(
              (step) => !requiresIssueReview(view, step.operation.targetId),
            ) &&
            firstStepGuardHolds(view, surface, record, action) &&
            ((await mayPress(
              view,
              gateways.operationGateway,
              record,
              action.steps.map((step) => step.operation.targetId),
              scope,
            )) ||
              (await opensByTick(action))) &&
            !(await putBackStepBlock(
              view,
              surface,
              record,
              action,
              scope,
              gateways,
            ))
          )
            offeredActionIds.add(action.actionId);
        } catch {
          // An unavailable policy decision withholds the offer, not the record.
        }
      }),
  );
  data.offeredActionIds = offeredActionIds;
  if (byTick.size) {
    data.ticked = await tasksOfNamed(view, gateways.queryGateway, byTick);
    for (const actionId of byTick.keys())
      if (!data.ticked.has(actionId)) offeredActionIds.delete(actionId);
  }
  const offers = (operationId: string) =>
    composition.actions.some(
      (action) =>
        offeredActionIds.has(action.actionId) &&
        action.steps.some((step) => step.operation.targetId === operationId),
    );
  data.billStops = billStopSentences(view, record, ownerLabel(surface), offers);
  data.linesOver = await linesOverNow(view, gateways, record, scope);
  data.approvalSteps = await approvalStepsNow(view, gateways, record, scope);
  const agreed = await agreedPriceStop(
    view,
    gateways.unbilledLines,
    record,
    scope,
    ownerLabel(surface),
    offers,
  );
  if (agreed) {
    data.billStops = [...data.billStops, agreed.sentence];
    for (const action of composition.actions)
      if (agreed.operationIds.has(action.steps[0]?.operation.targetId ?? ''))
        offeredActionIds.delete(action.actionId);
  }
  const clockStop = await clockStageStop(view, record, scope, gateways, data);
  if (clockStop) {
    const waiting = composition.actions.filter(
      (action) =>
        offeredActionIds.has(action.actionId) &&
        action.steps[0]?.operation.targetId === clockStop.operationId,
    );
    // Said to whom the button would be offered; nobody else learns of it.
    if (waiting.length) data.clockStop = clockStop.sentence;
    for (const action of waiting) offeredActionIds.delete(action.actionId);
  }
  const ask = clockStop
    ? null
    : await clockOpenWork(view, record, scope, gateways);
  const asking = composition.actions.filter(
    (action) =>
      offeredActionIds.has(action.actionId) &&
      action.steps[0]?.operation.targetId === ask?.operationId,
  );
  for (const action of asking) offeredActionIds.delete(action.actionId);
  if (usesTimeClockValues(composition))
    data.timeClock = gateways.timeClock
      ? await gateways.timeClock
          .myOpenEntries(view as never)
          .then((mine) => clocksOfThisSort(view, record.entityId, mine))
          .catch(() => 'failed' as const)
      : 'failed';
  // Not to a person whose clock runs here: they clock out.
  if (
    ask &&
    asking.length &&
    !(
      data.timeClock &&
      data.timeClock !== 'failed' &&
      data.timeClock.entries.some((entry) => entry.recordId === record.recordId)
    )
  )
    data.clockAsk = ask;
  const timeEntries = await loadTimeEntries(view, record, scope, gateways);
  if (timeEntries === 'withheld') data.timeWithheld = true;
  else if (timeEntries)
    data.timeEntries = {
      ...timeEntries,
      ...(await loadCorrections(view, record, scope, gateways)),
    };
  const lineButtons = await buttonsOfLines(view, composition, scope, gateways);
  if (lineButtons.size) data.lineButtons = lineButtons;
  const payRates = await loadPayRates(
    view,
    record,
    scope,
    gateways,
    composition,
  );
  if (payRates) data.payRates = payRates;
  if (usesViewerValues(composition))
    data.viewer = gateways.viewer
      ? await gateways.viewer
          .displayName(view as never)
          .then((name) => ({ name }) as const)
          .catch(() => 'failed' as const)
      : 'failed';
  const workLog = await loadWorkLog(view, record, scope, gateways);
  if (workLog) data.workLog = workLog;
  // A6: a composed action whose step is a move with a linked step is not
  // offered as a one-click action; where it was, the page offers the move's
  // review (a person confirms it there), never nothing.
  const doors: NonNullable<CompositionData['linkedStepDoors']>[number][] = [];
  const operationCatalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  for (const action of composition.actions) {
    if (action.navigate) continue;
    const linked = action.steps.find((step) =>
      moveDeclaresLinkedStep(view, step.operation.targetId),
    );
    const reviewed =
      !linked &&
      action.steps.length === 1 &&
      action.inputs.length === 0 &&
      requiresIssueReview(view, action.steps[0]!.operation.targetId)
        ? action.steps[0]!
        : null;
    if (reviewed) {
      // The engine reviews the record's due work itself; the door posts the
      // page's record to that review, where a person confirms or leaves.
      try {
        if (
          reviewed.bindings.some(
            (binding) =>
              binding.path.length === 1 &&
              binding.path[0] === 'recordId' &&
              binding.value.source === 'record' &&
              binding.value.field === 'recordId',
          ) &&
          (await mayPress(
            view,
            gateways.operationGateway,
            record,
            [reviewed.operation.targetId],
            scope,
          ))
        )
          doors.push({
            actionId: action.actionId,
            label: action.label,
            operationId: reviewed.operation.targetId,
            door: true,
            sentence: action.description ?? '',
            reviewed: true,
          });
      } catch {
        // An unavailable policy decision withholds the door.
      }
      continue;
    }
    if (!linked) continue;
    try {
      if (
        (await gateways.operationGateway.previewTaskEligibility(
          view,
          [linked.operation.targetId],
          scope,
        )) === 'eligible'
      ) {
        // D3: the door posts the page's own record, so it is offered only for
        // a single step bound to that record; anything else says where to go.
        const bound = linked.bindings.some(
          (binding) =>
            binding.path.length === 1 &&
            binding.path[0] === 'recordId' &&
            binding.value.source === 'record' &&
            binding.value.field === 'recordId',
        );
        const move = operationCatalog.find(
          (op) => op.operationId === linked.operation.targetId,
        );
        const moveLabel = (
          move && 'label' in move && typeof move.label === 'string'
            ? move.label
            : action.label
        ).toLowerCase();
        const source =
          move && move.effect.kind === 'transitionStateEffect'
            ? resourceLabel(view, move.effect.entity.targetId)
            : 'record';
        const steps =
          move && declaresLinkedStep(move) ? move.effect.linkedSteps : [];
        const step = steps[0] ?? null;
        const stepOp = step
          ? operationCatalog.find((op) => op.operationId === step.operationId)
          : undefined;
        const unitEntity =
          stepOp && 'booking' in stepOp && stepOp.booking
            ? (stepOp.booking as { resourceEntity?: unknown }).resourceEntity
            : undefined;
        const unit =
          typeof unitEntity === 'string'
            ? resourceLabel(view, unitEntity).toLowerCase()
            : 'unit';
        const target = step
          ? resourceLabel(view, step.targetEntityId).toLowerCase()
          : 'linked record';
        doors.push({
          actionId: action.actionId,
          label: action.label,
          operationId: linked.operation.targetId,
          door: action.steps.length === 1 && bound,
          where: linkedStepWhere(steps),
          // STEPS-1: a list is not one hand-over; its review names each step.
          sentence:
            steps.length > 1
              ? `Open the ${source.toLowerCase()} to ${moveLabel}; it also does ${String(steps.length)} steps, which you read there first.`
              : `Open the ${source.toLowerCase()} to ${moveLabel}; it also hands over the ${unit} on the ${target}.`,
        });
      }
    } catch {
      // An unavailable policy decision withholds the door as it does the offer.
    }
  }
  if (doors.length) data.linkedStepDoors = doors;
  if (usesBookingValues(composition))
    data.bookings = await loadLiveBookings(
      view,
      composition,
      record.recordId,
      scope,
      (v, request) => gateways.queryGateway.invoke(v, request),
      (fieldId) => presentedField(view, fieldId)?.kind === 'textFieldType',
    );
  // UNIT-EXCHANGE-1: which units an exchanged booking had, and when; and on a
  // unit's page, on which it was out. A read that fails shows nothing.
  const invokeRead: SemanticQueryGateway['invoke'] = (v, request) =>
    gateways.queryGateway.invoke(v, request);
  const isText = (fieldId: string) =>
    presentedField(view, fieldId)?.kind === 'textFieldType';
  const exchanged =
    data.bookings?.status === 'ready' ? data.bookings : undefined;
  const exchangeNotes = [
    ...(exchanged?.exchanged
      ? await ownerExchangeNotes(
          view,
          exchanged.exchanged,
          exchanged.zone,
          scope,
          invokeRead,
          isText,
        ).catch(() => [])
      : []),
    ...(exchanged
      ? await ownerLossNotes(view, exchanged, scope, invokeRead, isText).catch(
          () => [],
        )
      : []),
    await unitExchangeNote(
      view,
      record.entityId,
      record.recordId,
      scope,
      invokeRead,
      isText,
      Date.now(),
      async (queryId) =>
        (await gateways.queryGateway.previewEligibility(
          view,
          queryId,
          scope,
        )) === 'eligible',
    ).catch(() => null),
  ].filter((note) => note !== null);
  if (exchangeNotes.length) data.exchanges = exchangeNotes;
  if (exchanged?.exchangeReasons?.length)
    data.exchangeReasons = await exchangeReasonNotes(
      view,
      exchanged.exchangeReasons,
      exchanged.zone,
      scope,
      invokeRead,
      isText,
    ).catch(() => []);
  try {
    data.fields = await present(
      view,
      gateways,
      scope,
      withRunningClocks(record),
      composition.fields,
      new Set(compositionRelationTargets(view, surface)),
      new Set(
        composition.fields.flatMap((column) =>
          column.reference ? [column.field] : [],
        ),
      ),
      undefined,
      await withheldNames(view, gateways, scope, composition.fields),
      () => {
        data.fieldNamesWithheld = true;
      },
    );
    // TIME-TOTALS-1: a total of clocked time reads "Hidden" (never 0) when the
    // time is withheld; CLOCKS-1: and says when a clock still runs.
    const read = registeredSemanticQueryFromPinnedView(
      view,
      surface.dataSourceQueryId,
    );
    const hours =
      read?.queryType === 'get'
        ? read.rollups?.find(
            (r) => r.source === 'timeEntries' && r.operator !== 'count',
          )?.fieldId
        : undefined;
    const label = composition.fields.find((c) => c.field === hours)?.label;
    const worked =
      hours === undefined ? undefined : withRunningClocks(record).values[hours];
    if (label && typeof worked === 'string')
      data.clocked = { label, hours: worked };
    data.fields = {
      ...data.fields,
      cells: clockedTotalCells(
        read && read.queryType === 'get' ? (read.rollups ?? []) : [],
        composition.fields,
        data.fields.cells,
        record.withheldFieldIds ?? [],
        record.runningTime,
        record.values,
      ),
    };
    const opens = totalLinks(view, record.entityId, scope);
    data.fields.opens = Object.fromEntries(
      composition.fields.flatMap(({ columnId, field }) => {
        const href = opens(record, field);
        return href ? [[columnId, href]] : [];
      }),
    );
  } catch {
    data.fieldsFailed = true;
  }
  for (const definition of ordered(composition.children)) {
    const child: CompositionData['children'][number] = {
      definition,
      rows: [],
      status: 'empty',
    };
    data.children.push(child);
    try {
      const parent = definition.parent;
      if (!parent === !definition.fieldScope)
        throw new Error('Child queries require one exact record scope.');
      if (
        parent?.value.source === 'selected' &&
        !(parent.value.datasetId
          ? data.selections[parent.value.datasetId]
          : data.selected)
      )
        continue;
      const registered = registeredSemanticQueryFromPinnedView(
        view,
        definition.query.targetId,
      );
      if (!registered || registered.queryType !== 'list')
        throw new Error('Child query must be a registered list.');
      // One company's rows on a record every company shares wait for the
      // company to be chosen; that is not a failed read.
      if (registered.legalEntityScope && !scope) {
        child.status = 'failed';
        child.error = 'QUERY_LEGAL_ENTITY_SCOPE_REQUIRED';
        continue;
      }
      // A declared relation to the record, or the record's own id held in a
      // field of the dataset's entity: either way an exact restriction the
      // executor applies before the count and the page, and must echo.
      const restriction = parent
        ? {
            key:
              parent.ownership === 'reference'
                ? ('referenceScope' as const)
                : ('parentScope' as const),
            value: {
              recordId: String(resolveValue(parent.value, data, {}, {}, {})),
              relationId: parent.relationId,
            },
          }
        : null;
      const fieldFilters = definition.fieldScope
        ? [
            {
              fieldId: definition.fieldScope.fieldId,
              value: String(
                resolveValue(definition.fieldScope.value, data, {}, {}, {}),
              ),
            },
          ]
        : null;
      const withheld = await withheldNames(
        view,
        gateways,
        scope,
        definition.columns,
      );
      let cursor: string | null = null;
      do {
        const result: ReturnType<
          typeof requireSharedListResult<SemanticRecordDto>
        > = requireSharedListResult(
          await query(view, gateways, definition.query.targetId, scope, {
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: registered.maximumResultCount,
              search: '',
              sort: definition.sort ?? [],
              relationLabels: rowLinkLabels(view, definition.columns, withheld),
              ...(restriction ? { [restriction.key]: restriction.value } : {}),
              ...(fieldFilters ? { fieldFilters } : {}),
            },
          }),
        );
        if (restriction) {
          const applied = result.listCoverage[restriction.key];
          if (
            applied?.recordId !== restriction.value.recordId ||
            applied.relationId !== restriction.value.relationId
          )
            throw new Error('The query did not apply its exact record scope.');
        }
        // An executor that ignored the field scope cannot echo it, so a
        // broader list -- every record's rows -- is refused, never shown as
        // this record's.
        const echoed = result.listCoverage.fieldFilters;
        if (
          fieldFilters &&
          (echoed?.length !== fieldFilters.length ||
            fieldFilters.some(
              (filter, index) =>
                echoed[index]?.fieldId !== filter.fieldId ||
                echoed[index]?.value !== filter.value,
            ))
        )
          throw new Error('The query did not apply its exact field scope.');
        for (const row of result.records)
          child.rows.push(
            await present(
              view,
              gateways,
              scope,
              row,
              definition.columns,
              undefined,
              undefined,
              // A line reads a currency its header stores from this record.
              parent?.ownership === 'parentScopedChild' &&
                parent.value.source === 'record'
                ? record
                : undefined,
              withheld,
              () => {
                child.namesWithheld = true;
              },
            ),
          );
        if (
          result.listCoverage.hasMore &&
          (!result.records.length ||
            result.listCoverage.nextCursor === cursor ||
            child.rows.length > 1000)
        )
          throw new Error('The child list is incomplete.');
        cursor = result.listCoverage.nextCursor;
      } while (cursor !== null);
      child.status = child.rows.length ? 'ready' : 'empty';
      const chosen = child.rows.find(
        (row) =>
          row.record.recordId ===
          url.searchParams.get(`select:${definition.datasetId}`),
      )?.record;
      if (chosen) {
        data.selections[definition.datasetId] = chosen;
        data.selected = chosen;
        data.selectedDatasetId = definition.datasetId;
      }
    } catch {
      child.rows = [];
      child.status = 'failed';
      child.error = 'COMPOSITION_CHILD_FAILED';
    }
  }
  const activeDataset = url.searchParams.get('dataset');
  data.selectedDatasetId =
    activeDataset && data.selections[activeDataset] ? activeDataset : null;
  data.selected = data.selectedDatasetId
    ? data.selections[data.selectedDatasetId]!
    : null;
  const [approvals, takenBack] = await Promise.all([
    gateways.recordApprovals
      ?.history(view, { ...record, companyId: scope })
      .then((requests) => nameRecordApprovals(view, gateways, requests))
      .catch(() => 'failed' as const),
    gateways.recordApprovals
      ?.takenBack?.(view, { ...record, companyId: scope })
      .catch(() => []),
  ]);
  if (approvals !== undefined) data.approvals = approvals;
  // Told until the record has left the stage it was asked in.
  const operations = takenBack?.length
    ? parsePinnedOperationCatalog(view.projections.operation.payload)
    : [];
  const stands = takenBack?.filter(({ operationId }) => {
    const effect = operations.find(
      (one) => one.operationId === operationId && one.lifecycle === 'active',
    )?.effect;
    return (
      effect?.kind !== 'transitionStateEffect' ||
      record.values[effect.stateFieldId] === effect.fromStateId
    );
  });
  if (stands?.length) {
    data.takenBack = stands;
    data.companyZone = (await gateways.pressTold?.zoneOf(view, scope)) ?? null;
  }
  if (gateways.taskJournal && journalsCanExist(surface)) {
    const actions = new Set([
      ...composition.actions.map((action) => action.actionId),
      ...(surface.popupActions ?? []).map((popup) => popup.revision.actionId),
    ]);
    data.taskJournals = await gateways.taskJournal
      .onRecord(view, record.recordId)
      .then((journals) =>
        journals
          .filter((journal) => actions.has(journal.actionId))
          .map((journal) => ({
            journalId: journal.journalId,
            actionId: journal.actionId,
            label: journal.label,
            starterName: journal.starterName,
            startedByMe: journal.startedByMe,
            startedAt: journal.startedAt,
            moved:
              journal.releaseId !== view.release.releaseId ||
              journal.fence !== view.pointer.fence,
            done: journal.runLabels.slice(0, journal.nextRun),
            remaining: journal.runLabels.slice(journal.nextRun),
            uncertain: journal.uncertain,
            started: journal.started,
            running: journal.running,
            refusedReason: journal.refusedReason,
          })),
      )
      .catch(() => 'failed' as const);
    if (data.taskJournals !== 'failed' && data.taskJournals.length)
      data.companyZone =
        (await gateways.pressTold?.zoneOf(view, scope)) ?? null;
    if (
      data.taskJournals !== 'failed' &&
      data.taskJournals.some((journal) => !journal.startedByMe)
    )
      data.taskJournalMayEdit = await mayEditRecord(
        view,
        gateways,
        record.entityId,
        scope,
      );
  }
  return data;
}

/* BILL-CONTROL-1: the lines of a record that are above their limit, each with
 * both figures, wherever they are told: on the record, before the action that
 * waits for them, and to whoever lets them through. */
export function linesOverHtml(
  over: {
    readonly count: number;
    readonly rows?: readonly LineOver[] | undefined;
  },
  lead: string,
): string {
  if (!over.count) return '';
  if (!over.rows)
    return `<section data-lines-over><p role="note">${h(lead)} ${h(linesNotShown(over.count))}</p></section>`;
  const { columns, rows } = linesOverTable(over.rows);
  return (
    `<section data-lines-over><p role="note">${h(lead)}</p>` +
    `<div class="data-table-wrap"><table><thead><tr>${columns.map((label) => `<th>${h(label)}</th>`).join('')}</tr></thead><tbody>` +
    rows
      .map(
        (row) =>
          `<tr data-line-over>${row.map((cell) => `<td>${h(cell)}</td>`).join('')}</tr>`,
      )
      .join('') +
    '</tbody></table></div></section>'
  );
}

/**
 * BILL-CONTROL-1: the lines above a limit, for each action of this record that
 * waits for them where it stands now. Asked by the approval itself, so the page
 * says what the press will ask. A read that fails says nothing: the press still
 * asks.
 */
async function linesOverNow(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  record: SemanticRecordDto,
  company: string | null,
): Promise<NonNullable<CompositionData['linesOver']>> {
  const read = gateways.recordApprovals?.linesOver;
  if (!read) return [];
  const waits = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).filter((operation) => {
    const move =
      operation.lifecycle === 'active' ? approvedMoveOf(operation) : undefined;
    return (
      move?.entityId === record.entityId &&
      move.approval.lines !== undefined &&
      record.values[move.stateFieldId] === move.fromStateId
    );
  });
  const found = await Promise.all(
    waits.map(async ({ operationId, label }) => ({
      action: label ?? 'This action',
      over: await read(view, operationId, record.recordId, company).catch(
        () => undefined,
      ),
    })),
  );
  return found.flatMap(({ action, over }) =>
    over?.count ? [{ action, ...over }] : [],
  );
}

/** APPROVAL-STEPS-1: where every step of this record's actions stands now, for
 * whoever the approval itself tells. A read that fails says nothing. */
async function approvalStepsNow(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  record: SemanticRecordDto,
  company: string | null,
): Promise<NonNullable<CompositionData['approvalSteps']>> {
  const read = gateways.recordApprovals?.stepsOf;
  if (!read) return [];
  const found = [];
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const move =
      operation.lifecycle === 'active' ? approvedMoveOf(operation) : undefined;
    if (
      move?.entityId !== record.entityId ||
      !move.approval.inOrder ||
      record.values[move.stateFieldId] !== move.fromStateId
    )
      continue;
    const steps = await read(
      view,
      operation.operationId,
      record.recordId,
      company,
    ).catch(() => undefined);
    if (steps?.length)
      found.push({ action: operation.label ?? 'This action', steps });
  }
  return found;
}

/** The table of all steps, on the record and before the action is asked for. */
export function approvalStepsHtml(
  steps: readonly ApprovalStepTold[],
  lead: string,
): string {
  const { columns, rows } = approvalStepsTable(steps);
  return (
    `<section data-approval-steps><p role="note">${h(lead)}</p>` +
    `<div class="data-table-wrap"><table><thead><tr>${columns.map((label) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>` +
    rows
      .map(
        (row, at) =>
          `<tr data-approval-step="${String(steps[at]!.step)}"${steps[at]!.state ? ` data-step-state="${steps[at]!.state!}"` : ''}>${row.map((cell) => `<td>${h(cell)}</td>`).join('')}</tr>`,
      )
      .join('') +
    '</tbody></table></div></section>'
  );
}

/**
 * BATCH-249D: a Task journal is written only for a plan of two or more runs
 * (TASKS-SURVIVE-3, M6). BATCH-249G (F2): but one written under an earlier
 * release survives a design that cut its Task to one step, and starting any
 * action is checked against the record's unfinished journals; so a record
 * page with any action reads them and shows the box that clears them. A
 * record page with no action reads no journal.
 */
export function journalsCanExist(surface: CompiledSurfaceDefinition): boolean {
  return (
    (surface.composition?.actions.length ?? 0) > 0 ||
    (surface.popupActions?.length ?? 0) > 0
  );
}

/**
 * BATCH-249D: the record's unfinished Tasks are read first in the page's read
 * snapshot, while it still runs as the login role that may call the journal
 * function: no role switch. The store answers later asks in the same snapshot
 * from its memo, so a page reads them once. Failure is the later reader's.
 */
export async function readTaskJournalsFirst(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  recordId: string | null,
  gateways: Pick<CompositionGateways, 'taskJournal'>,
): Promise<void> {
  if (!gateways.taskJournal || !recordId || !journalsCanExist(surface)) return;
  await gateways.taskJournal.onRecord(view, recordId).catch(() => undefined);
}

function resolveValue(
  value: Value,
  data: CompositionData,
  inputs: Readonly<Record<string, string>>,
  results: Readonly<Record<string, SemanticRecordDto>>,
  generated: Record<string, string>,
  key = '',
): ImmutableJsonValue {
  switch (value.source) {
    case 'literal':
      return value.value;
    case 'record':
      return recordValue(data.record, value.field);
    case 'selected':
      return recordValue(
        value.datasetId
          ? (data.selections[value.datasetId] ?? null)
          : data.selected,
        value.field,
      );
    case 'input': {
      const input = inputs[value.inputId];
      if (input === undefined) throw new Error('A task input is missing.');
      // Admission refuses an empty required input, so an empty one here is an
      // optional input left blank: it is no value, never an empty string --
      // which a decimal, enumeration or date field would refuse.
      return input === '' ? null : input;
    }
    case 'step':
      return recordValue(results[value.stepId] ?? null, value.field);
    case 'generated': {
      if (value.value === 'scope') {
        if (!data.scope) throw new Error('Choose a legal entity.');
        return data.scope;
      }
      return (generated[key] ??=
        value.value === 'instant' ? new Date().toISOString() : randomUUID());
    }
    case 'booking':
      return bookingValue(data.bookings, value.slotId, value.field);
    case 'timeClock':
      return timeClockValue(data, value.field);
    case 'viewer':
      return viewerValue(data, value.field);
  }
}
/**
 * The generic viewer value: the signed-in person's own name, resolved on the
 * server. Unavailable throws, so no Task that needs it is offered.
 */
function viewerValue(data: CompositionData, field: string): ImmutableJsonValue {
  const viewer = data.viewer;
  if (field !== 'displayName' || !viewer || viewer === 'failed' || !viewer.name)
    throw new Error('Your name could not be read. Try again.');
  return viewer.name;
}
const usesViewerValues = (composition: SurfaceComposition) =>
  composition.actions.some(
    (action) =>
      action.label.includes(VIEWER_NAME_TOKEN) ||
      action.conditions.some((c) => c.value.source === 'viewer') ||
      action.steps.some((step) =>
        step.bindings.some((b) => b.value.source === 'viewer'),
      ),
  );
/**
 * CLOCK-FIX-1: a day and a job may run at once, so neither is in the way of
 * the other: a page reads only the clocks of its own record type's sort.
 */
function clocksOfThisSort(
  view: RequestRuntimeView,
  entityId: string,
  mine: TimeClockMineView,
): TimeClockMineView {
  const day = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).some(
    (operation) =>
      operation.lifecycle === 'active' &&
      'timeClock' in operation &&
      operation.timeClock?.operation === 'clockIn' &&
      operation.timeClock.entityId === entityId &&
      operation.timeClock.day === true,
  );
  return {
    ...mine,
    entries: mine.entries.filter((entry) => Boolean(entry.day) === day),
  };
}
/**
 * TIME-CLOCK T7: "is the viewer clocked in here", resolved on the server
 * from the viewer's own clock. Generic: any record Task may read it.
 */
function timeClockValue(
  data: CompositionData,
  field: string,
): ImmutableJsonValue {
  const mine = data.timeClock;
  if (!mine || mine === 'failed')
    throw new Error('Time could not be read. Try again.');
  const isHere = (entry: { entityId: string; recordId: string }) =>
    entry.recordId === data.record.recordId &&
    entry.entityId === data.record.entityId;
  const here = mine.entries.find(isHere);
  const elsewhere = mine.entries.find((entry) => !isHere(entry));
  switch (field) {
    case 'myName':
      if (!mine.name) throw new Error('Time could not be read. Try again.');
      return mine.name;
    case 'myOpenEntryId':
      return here?.entryId ?? null;
    case 'myOpenRevision':
      return here?.revision ?? null;
    case 'myOpenSince':
      return here?.startedAt ?? null;
    case 'myBreakSince':
      return here?.onBreakSince ?? null;
    case 'myOpenElsewhere':
      return elsewhere
        ? (elsewhere.title ?? `a ${entityWords(elsewhere.entityId)}`)
        : null;
    case 'myOpenElsewhereStale':
      return elsewhere ? elsewhere.stale : null;
    default:
      throw new Error('Time could not be read. Try again.');
  }
}
/** A Task label with the viewer's own name in it (T7); the label alone otherwise. */
export function taskLabel(
  action: Pick<Action, 'label'>,
  data: CompositionData | null | undefined,
): string {
  let label = action.label;
  if (label.includes(VIEWER_NAME_TOKEN)) {
    const viewer = data?.viewer;
    label = label.replaceAll(
      VIEWER_NAME_TOKEN,
      (viewer && viewer !== 'failed' ? viewer.name : null) ?? 'me',
    );
  }
  if (!label.includes(TIME_CLOCK_NAME_TOKEN)) return label;
  const mine = data?.timeClock;
  const name = mine && mine !== 'failed' ? mine.name : null;
  return label.replaceAll(TIME_CLOCK_NAME_TOKEN, name ?? 'me');
}
const usesTimeClockValues = (composition: SurfaceComposition) =>
  composition.actions.some(
    (action) =>
      action.label.includes(TIME_CLOCK_NAME_TOKEN) ||
      action.conditions.some((c) => c.value.source === 'timeClock') ||
      action.steps.some((step) =>
        step.bindings.some((b) => b.value.source === 'timeClock'),
      ),
  );
export async function loadTimeEntries(
  view: RequestRuntimeView,
  record: Pick<SemanticRecordDto, 'entityId' | 'recordId'>,
  scope: string | null,
  gateways: Pick<CompositionGateways, 'queryGateway'>,
): Promise<CompositionData['timeEntries'] | 'withheld'> {
  const query = timeEntriesQuery(view, record.entityId);
  if (!query) return undefined;
  const label = 'Time';
  const design = designOf(view);
  const metric = query.readModel?.resultFields.entries;
  try {
    const companyScope = query.legalEntityScope;
    if (companyScope && !scope) return { label, rows: null };
    const read = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: record.recordId,
        ...(companyScope && scope
          ? {
              [companyScope.operand.parameterId]:
                companyScope.cardinality === 'exactlyOne' ? scope : [scope],
            }
          : {}),
      },
    } as never);
    const rows = metric ? read.records[0]?.values[metric] : undefined;
    return {
      label,
      rows: Array.isArray(rows)
        ? (rows as unknown as TimeEntryRowView[])
        : null,
      values: read.records[0]?.values ?? {},
      ...(clockAsksOf(design, record.entityId) && {
        words: {
          asked: (about: string) => askedWords(design, record.entityId, about),
          answer: (about: string, value: string) =>
            answerWords(design, record.entityId, about, value),
        },
      }),
    };
  } catch (error) {
    // A viewer without the Time read sees no list (§6.3); a part its company
    // placed says so.
    if (error instanceof SemanticQueryPolicyDeniedError) return 'withheld';
    return { label, rows: null };
  }
}
/** Whether an action states recorded time (Add time): its times are then the
 * company's wall clock, typed to the minute, as the writer reads them. */
const statesTime = (view: RequestRuntimeView, action: Action): boolean => {
  const operationId = action.steps[0]?.operation.targetId;
  return parsePinnedOperationCatalog(view.projections.operation.payload).some(
    (op) =>
      op.operationId === operationId &&
      'timeClock' in op &&
      op.timeClock?.operation === 'correct',
  );
};
/** What was put right here. Nothing
 * is asked of a release without the block. */
async function loadCorrections(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  scope: string | null,
  gateways: CompositionGateways,
): Promise<
  Pick<NonNullable<CompositionData['timeEntries']>, 'corrected' | 'zone'>
> {
  const operation = correctTimeOperation(view, record.entityId);
  if (!operation) return {};
  const put = await gateways.timeClock
    ?.corrections?.(view as never, {
      entityId: record.entityId,
      recordId: record.recordId,
      companyId: scope,
    })
    .catch(() => null);
  return {
    ...(put?.corrected.length && { corrected: put.corrected }),
    ...(put?.zone && { zone: put.zone }),
  };
}
/** Whether a page has a button that starts an engine's action. */
export const hasEngineButtons = (surface: CompiledSurfaceDefinition) =>
  surface.popupActions?.some(
    ({ revision }) => revision.target.kind === 'engineAction',
  ) === true;
/** The buttons of a line's own page that act on it, for every kind of line of
 * this page: they stand beside each line too. */
async function buttonsOfLines(
  view: RequestRuntimeView,
  composition: SurfaceComposition,
  company: string | null,
  gateways: CompositionGateways,
): Promise<ReadonlyMap<string, readonly StepButtonShown[]>> {
  const found = new Map<string, readonly StepButtonShown[]>();
  // Without any such button no page of a line is looked for (page budget).
  if (
    !gateways.stepButtons ||
    !readCompiledSurfaceManifest(view).surfaces.some(hasEngineButtons)
  )
    return found;
  for (const child of composition.children) {
    const entityId =
      isLineTable(child) &&
      registeredSemanticQueryFromPinnedView(view, child.query.targetId)
        ?.sourceEntityId;
    const page = entityId && lineRecordPage(view, entityId);
    if (!page || found.has(entityId) || !hasEngineButtons(page)) continue;
    const buttons = await gateways.stepButtons
      .offered(view, {
        surfaceId: page.surfaceId,
        company,
        recordId: null,
      })
      .catch(() => []);
    found.set(
      entityId,
      buttons.filter(({ place }) => place === 'line'),
    );
  }
  return found;
}
/** The active Add a pay rate operation of a record type, or undefined. */
function payRateOperation(view: RequestRuntimeView, entityId: string) {
  return parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (op) =>
      op.lifecycle === 'active' &&
      'timeClock' in op &&
      op.timeClock?.operation === 'setRate' &&
      op.timeClock.entityId === entityId,
  );
}
/** COST-RATE-1: the rate a new one would be as close as, in words. */
function tiedRate(
  view: RequestRuntimeView,
  entityId: string,
  failure: unknown,
):
  | { readonly from: string; readonly words: string; readonly closer: boolean }
  | undefined {
  const { tied } = failure as {
    tied?: {
      from: string;
      matches: Readonly<Record<string, string | null>>;
      closer: boolean;
    };
  };
  const { timeClock } = (payRateOperation(view, entityId) ?? {}) as {
    readonly timeClock?: { readonly by?: readonly RateAsk[] };
  };
  return (
    tied && {
      from: tied.from,
      closer: tied.closer,
      words: rateAskWords(timeClock?.by, tied.matches),
    }
  );
}
/**
 * LABOUR-COST-2: the Pay rates list of a record page. The server answers null
 * to anyone who may not read rates, and then the page says nothing of them
 * unless the company placed the part.
 * A person without a sign-in is named through the Add a pay rate picker, under
 * the viewer's own read permission.
 */
async function loadPayRates(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  scope: string | null,
  gateways: CompositionGateways,
  composition: SurfaceComposition,
): Promise<CompositionData['payRates']> {
  const operation = payRateOperation(view, record.entityId);
  if (!operation || !gateways.timeClock?.payRates) return undefined;
  let rows: readonly PayRateRowView[] | null;
  try {
    rows = await gateways.timeClock.payRates(view as never, {
      entityId: record.entityId,
      recordId: record.recordId,
    });
  } catch {
    return { rows: null };
  }
  if (rows === null) return 'withheld';
  const { timeClock } = operation as {
    readonly timeClock?: { readonly by?: readonly RateAsk[] };
  };
  const task = composition.actions.find((action) =>
    action.steps.some(
      (step) => step.operation.targetId === operation.operationId,
    ),
  );
  /** The names of the records an input of that Task offers, by the viewer's own
   * right to read them; none to a viewer who may not. */
  const namesOf = async (input: Action['inputs'][number] | undefined) => {
    const names = new Map<string, string>();
    if (input?.labelField)
      try {
        for (const one of await referenceChoices(
          view,
          gateways,
          scope,
          input,
          record.recordId,
        ))
          names.set(
            one.recordId,
            text(recordValue(one, input.labelField.targetId)),
          );
      } catch {
        // A viewer who may not read them sees the rates without those names.
      }
    return names;
  };
  const people = rows.some(
    ({ personName, workerRecordId }) => personName === null && workerRecordId,
  )
    ? await namesOf(task?.inputs.find(({ type }) => type === 'reference'))
    : new Map<string, string>();
  // MADE-COST-1: what each rate is for, a value or a record.
  const work = new Map<
    string,
    {
      readonly label: string;
      readonly named: (value: string) => string | undefined;
    }
  >();
  for (const key of new Set(
    rows.flatMap(({ matches }) => Object.keys(matches ?? {})),
  )) {
    const field = timeClock?.by?.find((one) => rateAskKey(one) === key);
    const bound = task?.steps[0]?.bindings.find(
      ({ path, value }) =>
        path[1] === rateAskArgument(key) && value.source === 'input',
    )?.value as { readonly inputId?: string } | undefined;
    const names =
      field && field.kind !== 'link'
        ? null
        : await namesOf(
            task?.inputs.find(({ inputId }) => inputId === bound?.inputId),
          );
    work.set(key, {
      label: field?.label ?? 'Something no longer asked',
      named: (value) =>
        names ? names.get(value) : rateAskValue(field!, value),
    });
  }
  return {
    rows: rows.map((row) => ({
      ...row,
      personName:
        row.personName ??
        (row.workerRecordId === null
          ? null
          : (people.get(row.workerRecordId) ?? null)),
      ...(row.matches && {
        about: Object.entries(row.matches)
          .map(([key, value]) => {
            const field = work.get(key)!;
            return `${field.label}: ${(value !== null && field.named(value)) || 'not shown to you'}`;
          })
          .join(', '),
      }),
    })),
  };
}
/** The record type's work-log read, when its type declares a work log. */
function workLogQuery(view: RequestRuntimeView, entityId: string) {
  const queries = (
    view.projections.query.payload as {
      queries?: readonly {
        queryId: string;
        sourceEntityId: string;
        lifecycle?: string;
        readModel?: { binding: string; resultFields: Record<string, string> };
        legalEntityScope?: {
          cardinality: string;
          operand: { parameterId: string };
        };
      }[];
    }
  ).queries;
  return queries?.find(
    (query) =>
      query.lifecycle !== 'retired' &&
      query.sourceEntityId === entityId &&
      query.readModel?.binding === WORK_LOG_READ_BINDING,
  );
}
async function loadWorkLog(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  scope: string | null,
  gateways: CompositionGateways,
): Promise<WorkLogSectionView | undefined> {
  const query = workLogQuery(view, record.entityId);
  if (!query) return undefined;
  const binding = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (op) =>
      (op as { workLog?: { entityId?: string } }).workLog?.entityId ===
      record.entityId,
  ) as { workLog?: { sectionLabel?: unknown } } | undefined;
  const stored = binding?.workLog?.sectionLabel;
  const label =
    typeof stored === 'string' && stored.trim() ? stored : WORK_LOG_HEADING;
  const metric = query.readModel?.resultFields.entries;
  try {
    const companyScope = query.legalEntityScope;
    if (companyScope && !scope) return { label, rows: null };
    const read = await gateways.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: record.recordId,
        ...(companyScope && scope
          ? {
              [companyScope.operand.parameterId]:
                companyScope.cardinality === 'exactlyOne' ? scope : [scope],
            }
          : {}),
      },
    } as never);
    const rows = metric ? read.records[0]?.values[metric] : undefined;
    return {
      label,
      rows: Array.isArray(rows) ? (rows as unknown as WorkLogReadRow[]) : null,
    };
  } catch (error) {
    // A viewer without the log's read permission sees no section (§6.3).
    if (error instanceof SemanticQueryPolicyDeniedError) return undefined;
    return { label, rows: null };
  }
}
/** The Work log section of a record page (empty when the type has none). */
export function renderCompositionWorkLog(data: CompositionData): string {
  return data.workLog ? renderWorkLog(data.workLog) : '';
}
/** The Pay rates list of a record page (empty for everyone but a holder). */
/**
 * BOOKING-SLOT-UI §3.7 (C5): the composition's own resolver for a placed
 * button's declared-read conditions, over the page's one bookings read.
 */
export function compositionValueResolver(data: CompositionData | undefined) {
  return data
    ? (value: unknown) => resolveValue(value as Value, data, {}, {}, {})
    : undefined;
}
type Condition = Action['conditions'][number];
/** A Task's declared conditions over the page's values (offered only if all hold). */
export function taskConditionsHold(
  action: Action,
  data: CompositionData,
): boolean {
  return action.conditions.every((condition) => holds(condition, data));
}
/** A declared condition over governed values; an unavailable value never holds. */
function holds(condition: Condition, data: CompositionData): boolean {
  try {
    const actual = resolveValue(condition.value, data, {}, {}, {});
    if (condition.operator === 'positive')
      return typeof actual === 'string' && POSITIVE_DECIMAL.test(actual);
    return condition.operator === 'equals'
      ? actual === condition.compare
      : actual !== condition.compare;
  } catch {
    return false;
  }
}
/**
 * The rows a multi-row Task works through: the loaded rows of its dataset
 * whose conditions hold, each judged as that row's `selected` values, in the
 * dataset's order. A dataset that failed to load offers none.
 */
/** A multi-row Task's rows filled from their declared fill column. */
function prefilledRows(
  action: Action,
  data: CompositionData,
): Record<string, Record<string, string>> {
  const filled: Record<string, Record<string, string>> = {};
  const declared = action.rows;
  const child = declared
    ? data.children.find(
        (value) => value.definition.datasetId === declared.datasetId,
      )
    : undefined;
  if (!declared?.fillLabel || !child) return filled;
  for (const row of taskRows(action, data))
    for (const input of action.inputs) {
      const fill = input.perRow?.fillFrom;
      const column = fill
        ? child.definition.columns.find(
            (value) => value.columnId === fill.columnId,
          )
        : undefined;
      if (!column) continue;
      let value: ImmutableJsonValue = null;
      try {
        value = recordValue(row.record, column.field);
      } catch {
        /* An unstated figure fills nothing. */
      }
      if (typeof value === 'string' && POSITIVE_DECIMAL.test(value))
        (filled[row.record.recordId] ??= {})[input.inputId] = value;
    }
  return filled;
}

function taskRows(action: Action, data: CompositionData): Row[] {
  const rows = action.rows;
  if (!rows) return [];
  const child = data.children.find(
    (value) => value.definition.datasetId === rows.datasetId,
  );
  if (!child || child.status !== 'ready' || child.namesWithheld) return [];
  return child.rows.filter((row) =>
    rows.conditions.every((condition) =>
      holds(condition, withRow(data, rows.datasetId, row.record)),
    ),
  );
}
/** The page's values as one Task reads them (HIRE-RIGHT-1). */
const forTask = (action: Action, data: CompositionData): CompositionData => {
  const bookings = bookingsFor(data.bookings, action);
  return bookings && bookings !== data.bookings ? { ...data, bookings } : data;
};
function applicable(action: Action, page: CompositionData): boolean {
  const data = forTask(action, page);
  if (!action.navigate && !data.offeredActionIds.has(action.actionId))
    return false;
  // A task on rows with a withheld name is refused, so it is not offered.
  if (
    !action.navigate &&
    data.children.some(
      (child) =>
        child.namesWithheld && child.definition.datasetId === action.datasetId,
    )
  )
    return false;
  if (
    action.datasetId &&
    (!data.selected || action.datasetId !== data.selectedDatasetId)
  )
    return false;
  if (!action.conditions.every((condition) => holds(condition, data)))
    return false;
  // A link opens a stated record; a multi-row Task needs a row to work on.
  if (action.navigate) {
    try {
      const target = resolveValue(action.navigate.record, data, {}, {}, {});
      if (typeof target !== 'string' || !target) return false;
    } catch {
      return false;
    }
  }
  return !action.rows || taskRows(action, data).length > 0;
}

/**
 * OWNER-REPAIR-1: whether a Task shows or sends anything from the record's
 * sections. Its own operation is authorized by the server either way.
 */
export function taskUsesSections(action: Action): boolean {
  return Boolean(
    action.datasetId ||
    action.rows ||
    action.stockImpacts ||
    action.presentation?.task ||
    action.conditions.some((c) => c.value.source === 'selected') ||
    action.steps.some((step) =>
      step.bindings.some((b) => b.value.source === 'selected'),
    ),
  );
}

/**
 * Whether a Task may go on while a section of the record is unread: only one
 * made of clock operations alone that uses no section. Any other may post
 * lines it never names (an order's Invoice bills them all), so it is refused.
 */
export function taskRunsWithoutSections(
  action: Action,
  operations: readonly {
    readonly operationId: string;
    readonly timeClock?: unknown;
  }[],
): boolean {
  return (
    !taskUsesSections(action) &&
    action.steps.length > 0 &&
    action.steps.every((step) =>
      operations.some(
        (operation) =>
          operation.operationId === step.operation.targetId &&
          operation.timeClock !== undefined,
      ),
    )
  );
}

/** Only use a captured value when the governed display independently says it. */
function rowCapture(row: Row, column: Column): string | null {
  const value = row.cells[column.columnId];
  return value === undefined
    ? null
    : capturedTimeDisclosure(row.record?.values?.[column.field], value);
}

function compositionCell(
  surface: CompiledSurfaceDefinition,
  data: Pick<CompositionData, 'fields'>,
  id: string,
): string {
  const column = surface.composition?.fields.find((one) => one.columnId === id);
  const value = data.fields.cells[id] ?? '—';
  const capture = column ? rowCapture(data.fields, column) : null;
  if (capture) return capture;
  return totalLink(
    data.fields.opens?.[id],
    surface.fields?.find(({ fieldId }) => fieldId === column?.field)?.kind ===
      'dateFieldType'
      ? quietDateOnly(h(value))
      : h(value),
  );
}

/** An ordinary unarranged record gets the quiet defaults, never a page the
 * company explicitly arranged. Neither the release nor its saved layout is
 * changed; every value is from the same governed read. */
function unarrangedComposition(surface: CompiledSurfaceDefinition): boolean {
  return (
    !!surface.composition?.presentation?.header &&
    !surface.presentation &&
    !surface.layouts?.some((layout) => layout.body.mode === 'detail') &&
    !surface.fields?.some((field) => field.kind === 'addressFieldType')
  );
}

/** A composed block, printed total, or line total keeps its own placement. */
function compositionPlacedIds(
  surface: CompiledSurfaceDefinition,
): readonly string[] {
  const composition = surface.composition;
  if (!composition) return [];
  return [
    ...(composition.presentation?.print?.totals ?? []),
    ...(composition.presentation?.blocks ?? []).flatMap(
      (block) => block.columns,
    ),
    ...composition.children.flatMap((child) => child.totals ?? []),
  ];
}

/** What stands under a record's name: the design's own subtitle, else the
 * first two named reference fields. A hidden field is not a source of context. */
function compositionSubtitleIds(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): readonly string[] {
  const header = surface.composition!.presentation!.header!;
  const columns = surface.composition!.fields;
  const look = pageLook(surface, data.record);
  const shown = (id: string) =>
    !look?.hides(
      'field',
      columns.find((column) => column.columnId === id)?.field ?? '',
    );
  if (header.subtitle.length) return header.subtitle.filter(shown);
  const placed = new Set(compositionPlacedIds(surface));
  return ordered(columns)
    .filter(
      ({ reference, columnId }) =>
        reference &&
        !placed.has(columnId) &&
        shown(columnId) &&
        !isQuietFigure(data.fields.cells[columnId]),
    )
    .map(({ columnId }) => columnId)
    .slice(0, 2);
}

function subtitleCells(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): readonly string[] {
  return compositionSubtitleIds(surface, data).map((id) => {
    const column = surface.composition!.fields.find(
      (one) => one.columnId === id,
    );
    return (
      (column ? rowCapture(data.fields, column) : null) ??
      h(data.fields.cells[id] ?? '—')
    );
  });
}

const compositionBookingFacts = (
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
) =>
  unarrangedComposition(surface) &&
  !surface.composition?.presentation?.header?.facts.length &&
  data.bookings?.status === 'ready'
    ? (data.bookings.facts ?? [])
    : [];

/** Only present, ordinary short fields in an unarranged record's key facts.
 * The title, state and subtitle already name the context; totals and composed
 * multi-field blocks keep their declared places. Nothing is read afresh. */
export function compositionFactIds(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): readonly string[] {
  const composition = surface.composition;
  const header = composition?.presentation?.header;
  if (!composition || !header) return [];
  if (
    header.facts.length ||
    !unarrangedComposition(surface) ||
    !data.fields?.record ||
    data.fieldsFailed
  )
    return header.facts;
  const excluded = new Set([
    header.title,
    header.status,
    ...compositionSubtitleIds(surface, data),
    ...compositionPlacedIds(surface),
  ]);
  const look = pageLook(surface, data.record);
  return ordered(composition.fields)
    .filter((column) => {
      const value = data.fields.cells[column.columnId];
      // A named reference can open in Related; no duplicate name here.
      if (
        excluded.has(column.columnId) ||
        column.reference ||
        look?.hides('field', column.field) ||
        data.record?.withheldFieldIds?.includes(column.field) ||
        surface.withheldFieldIds?.includes(column.field) ||
        isQuietFigure(value) ||
        value === NAME_NOT_SHOWN ||
        value === NOT_SHOWN_FOR_ROLE ||
        value === NOT_VISIBLE_TO_YOU ||
        value === 'Unavailable'
      )
        return false;
      const kind = surface.fields?.find(
        ({ fieldId }) => fieldId === column.field,
      )?.kind;
      // Only a declared simple value or an actual captured point, not raw
      // engine instructions, attachment payload, or an arbitrary object.
      if (rowCapture(data.fields, column)) return true;
      return (
        !!kind &&
        [
          'textFieldType',
          'booleanFieldType',
          'integerFieldType',
          'exactDecimalFieldType',
          'moneyFieldType',
          'dateFieldType',
          'timeFieldType',
          'dateTimeFieldType',
          'quantityFieldType',
          'enumFieldType',
        ].includes(kind) &&
        value!.length <= 48 &&
        !/\n/u.test(value!)
      );
    })
    .slice(0, Math.max(0, 6 - compositionBookingFacts(surface, data).length))
    .map(({ columnId }) => columnId);
}

/** Presentation consumes refreshed, governed cells; it never derives business quantities. */
export function renderCompositionHeader(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  /** The status kind the record's own List declares for its state, if any. */
  statusRole: string | null = null,
): string {
  const header = surface.composition?.presentation?.header;
  if (!header) return '';
  if (data.fieldsFailed)
    return compositionMessage('COMPOSITION_CHILD_FAILED', 'alert');
  const cell = (id: string) => h(data.fields.cells[id] ?? '—');
  const step = badgeStep(surface, data);
  // The Ledger page header (LOOK-1): eyebrow, the record's number with its
  // status badge, then the subtitle. A state with no declared kind is the
  // neutral outlined badge.
  // The facts stay in the header's markup and are laid out after the
  // stepper (the header is `display:contents`; see ledger-styles.ts).
  // The eyebrow names the record's type: "Purchase order", not its page.
  return `<header class="composition-header"><div class="composition-title"><p class="eyebrow">${h(surface.oneLabel ?? surface.label.replace(/ detail$/iu, ''))}</p><div class="composition-heading"><h1>${data.lineOf?.line ? h(data.lineOf.line) : cell(header.title)}</h1>${header.status ? `<span class="composition-business-status"${statusRole ? ` data-status-role="${h(statusRole)}"` : ''}>${step ? h(step) : cell(header.status)}</span>` : ''}</div><div class="composition-subtitle">${subtitleCells(surface, data).join(' · ')}</div></div>${renderCompositionFacts(surface, data)}</header>`;
}

/**
 * The record's facts grid (LOOK-1): the header's declared facts, label over
 * value, in definition order; an empty value reads "—".
 */
function renderCompositionFacts(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): string {
  const header = surface.composition?.presentation?.header;
  const factIds = compositionFactIds(surface, data);
  const bookings = compositionBookingFacts(surface, data);
  if (!header || (!factIds.length && !bookings.length) || data.fieldsFailed)
    return '';
  const label = (id: string) =>
    h(
      surface.composition!.fields.find((column) => column.columnId === id)!
        .label,
    );
  const look = pageLook(surface, data.record);
  const fieldOf = (id: string) =>
    surface.composition!.fields.find((column) => column.columnId === id)!.field;
  const shownFacts = factIds.filter((id) => !look?.hides('field', fieldOf(id)));
  const facts = shownFacts.map((id) => {
    const value = data.fields.cells[id] ?? '—';
    // A fact declared showWhenEmpty stays shown even when empty.
    const column = surface.composition!.fields.find(
      (candidate) => candidate.columnId === id,
    );
    return {
      value,
      quiet: !column?.showWhenEmpty && isQuietFigure(value),
    };
  });
  const said = (id: string, _value: string) =>
    compositionCell(surface, data, id);
  return `<section class="panel composition-facts" aria-label="Key facts"><dl class="composition-header-facts">${bookings.map(({ label, name, state }) => `<div data-booking-fact><dt>${h(label)}</dt><dd>${name ? `${h(name)} <span class="booking-fact-state">${h(state)}</span>` : h(state)}</dd></div>`).join('')}${shownFacts.map((id, index) => `<div${facts[index]!.quiet ? ' data-field-quiet' : ''}${look?.fieldMarks(fieldOf(id)) ?? ''}><dt>${label(id)}</dt><dd>${look?.fieldValue(fieldOf(id), said(id, facts[index]!.value)) ?? said(id, facts[index]!.value)}${look?.fieldAfter(fieldOf(id)) ?? ''}</dd></div>`).join('')}</dl>${showAllFields(facts.filter((fact) => fact.quiet).length)}</section>`;
}

/**
 * UI-POLISH-1: a summary block leads with what is known. Only an EMPTY value
 * ("—", nothing) is quiet: it stays in the markup and is shown by the
 * block's own "Show all fields" disclosure (CSS `:has`, so it works with
 * scripts off). A zero is a fact (a balance, an on-hand quantity, a total)
 * and is never folded, whatever text it is formatted as.
 */
export function isQuietFigure(value: string | undefined): boolean {
  return value === undefined || value.trim() === '' || value === '—';
}

/** The disclosure that reveals a block's quiet fields; nothing when none. */
export function showAllFields(quiet: number): string {
  return quiet > 0
    ? `<details class="show-all-fields" data-show-all-fields><summary>Show all fields <span class="muted">(${String(quiet)} more)</span></summary></details>`
    : '';
}
/** A dataset's row name: its primary cell, else its first column's. */
function rowName(
  definition: SurfaceComposition['children'][number],
  row: Row,
): string {
  const named =
    definition.columns.find(
      (column) => column.presentation?.role === 'primary',
    ) ?? ordered(definition.columns)[0];
  return named ? (row.cells[named.columnId] ?? '—') : row.record.recordId;
}

/**
 * Declared exception banners (`presentation.alerts`): each shows while any
 * loaded row of its dataset states a positive value in its column, and names
 * those rows by their primary cell with that value -- an order's lines that
 * are short. A presence test over governed cells, never a derived total; a
 * dataset that failed to load states nothing. Not a live region, so it never
 * competes with an outcome's status.
 */
export function renderCompositionAlerts(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): string {
  return (surface.composition?.presentation?.alerts ?? [])
    .map((alert, index) => {
      const child = data.children.find(
        (value) => value.definition.datasetId === alert.datasetId,
      );
      const column = child?.definition.columns.find(
        (value) => value.columnId === alert.columnId,
      );
      if (!child || !column || child.status !== 'ready') return '';
      const flagged = child.rows.filter((row) => {
        try {
          const value = recordValue(row.record, column.field);
          return typeof value === 'string' && POSITIVE_DECIMAL.test(value);
        } catch {
          return false;
        }
      });
      if (!flagged.length) return '';
      const heading = `composition-alert-${String(index)}`;
      return `<section class="composition-alert" aria-labelledby="${heading}" data-composition-alert="${h(alert.columnId)}"><span class="composition-alert-marker" aria-hidden="true">!</span><div><h2 id="${heading}">${h(alert.label)}</h2><p>${h(alert.description)}</p><ul>${flagged.map((row) => `<li data-record-id="${h(row.record.recordId)}"><strong>${h(rowName(child.definition, row))}</strong> <span>${h(column.label)} ${h(row.cells[column.columnId] ?? '—')}</span></li>`).join('')}</ul></div></section>`;
    })
    .join('');
}

type ProgressionStepState =
  'complete' | 'current' | 'attention' | 'stopped' | 'upcoming';

/** Each step's state: stopped, needing attention, complete, current, or upcoming. */
export function compositionProgressionStates(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): readonly ProgressionStepState[] {
  const all = (conditions: readonly Condition[] | undefined) =>
    !!conditions?.length &&
    conditions.every((condition) => holds(condition, data));
  return (surface.composition?.presentation?.progression?.steps ?? []).map(
    (step) =>
      all(step.stopped)
        ? 'stopped'
        : all(step.attention)
          ? 'attention'
          : all(step.complete)
            ? 'complete'
            : all(step.current)
              ? 'current'
              : 'upcoming',
  );
}

const PROGRESSION_STATE_LABELS: Readonly<Record<ProgressionStepState, string>> =
  Object.freeze({
    attention: 'Needs attention',
    complete: 'Complete',
    current: 'Current',
    stopped: 'Stopped',
    upcoming: 'Upcoming',
  });

/**
 * The progression's states with one current step (LOOK-1 round 2): a later
 * step whose conditions also hold reads as upcoming until the earlier one
 * is complete.
 */
function oneCurrentStep(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): ReturnType<typeof compositionProgressionStates> {
  const reached = compositionProgressionStates(surface, data);
  const firstCurrent = reached.findIndex(
    (state) => state === 'current' || state === 'attention',
  );
  return reached.map((state, index) =>
    state === 'current' && firstCurrent >= 0 && index > firstCurrent
      ? ('upcoming' as const)
      : state,
  );
}

/**
 * The step the record's badge names (LOOK-1 round 3): the stepper's current
 * step, or its last once every step is complete -- so the badge and the
 * stepper never disagree. Null without a declared progression, or when no
 * step applies (the badge then reads the record's state).
 */
function badgeStep(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): string | null {
  const progression = surface.composition?.presentation?.progression;
  if (!progression || data.fieldsFailed) return null;
  const states = oneCurrentStep(surface, data);
  const current = states.findIndex(
    (state) => state === 'current' || state === 'attention',
  );
  if (current >= 0) return progression.steps[current]!.label;
  return states.every((state) => state === 'complete')
    ? (progression.steps.at(-1)?.label ?? null)
    : null;
}

/**
 * APP-QUALITY-1: the stages of a company's own record type that are behind
 * this one: those that no record can reach the present stage without. A stage
 * that only ends a record another way (a second end, such as Cancelled) is
 * left off the bar until a record is in it.
 */
function stagesPassed(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): { readonly passed: ReadonlySet<number>; readonly off: ReadonlySet<number> } {
  const steps = surface.composition?.presentation?.progression?.steps ?? [];
  const nothing = { passed: new Set<number>(), off: new Set<number>() };
  const stages = steps.map((step) => stageOfStep(step));
  const first = stages[0];
  if (!first || stages.some((one) => one?.fieldId !== first.fieldId))
    return nothing;
  const at = stages.findIndex(
    (one) => one?.stateId === recordValue(data.record, first.fieldId),
  );
  if (at < 0) return nothing;
  const moves = readCompiledSurfaceDataBinding(
    view,
    surface,
  ).operations.flatMap(({ transition }) => (transition ? [transition] : []));
  const reaches = (without?: string) => {
    const seen = new Set([first.stateId].filter((id) => id !== without));
    for (const from of seen)
      for (const move of moves)
        if (move.fromStateId === from && move.toStateId !== without)
          seen.add(move.toStateId);
    return seen.has(stages[at]!.stateId);
  };
  const last = stages.map(
    (one) => !moves.some((move) => move.fromStateId === one!.stateId),
  );
  return {
    passed: new Set(
      reaches()
        ? stages.flatMap((one, index) =>
            index !== at && !reaches(one!.stateId) ? [index] : [],
          )
        : [],
    ),
    off: new Set(
      moves.length
        ? stages.flatMap((_, index) =>
            index !== at && last[index] && last.indexOf(true) < index
              ? [index]
              : [],
          )
        : [],
    ),
  };
}

type NextStep =
  | { readonly action: Action }
  | { readonly operationId: string; readonly control: () => string };

/** NEXT-STEP-1: a task of the page itself that can be started now. */
export const offeredRecordTasks = (
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): readonly Action[] =>
  (surface.composition?.actions ?? []).filter(
    (action) => !action.datasetId && applicable(action, data),
  );

export function compositionNextStep(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  operationControl: (id: string) => (() => string) | undefined,
  fallbackOperations: readonly string[],
): NextStep | undefined {
  const progression = surface.composition?.presentation?.progression;
  if (
    !progression ||
    data.fieldsFailed ||
    compositionProgressionStates(surface, data).includes('stopped')
  )
    return undefined;
  const entries = progression.next.length
    ? progression.next
    : [
        ...fallbackOperations.map((targetId) => ({ operation: { targetId } })),
        // APP-QUALITY-1: what a record books goes on step by step, and each
        // step waits for the one before it. Undoing one is never the next.
        ...surface
          .composition!.actions.filter(
            ({ conditions }) =>
              conditions.length > 0 &&
              conditions.every(
                ({ operator, value }) =>
                  operator === 'equals' && value.source === 'booking',
              ),
          )
          .map(({ actionId }) => ({ action: actionId })),
      ];
  for (const entry of entries) {
    if ('action' in entry) {
      const action = surface.composition!.actions.find(
        (value) => value.actionId === entry.action,
      );
      if (action && applicable(action, data)) return { action };
    } else {
      const operationId = entry.operation.targetId;
      const control = operationControl(operationId);
      if (control) return { operationId, control };
    }
  }
  return undefined;
}

export function renderCompositionProgression(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  view: RequestRuntimeView,
  nextStep?: NextStep,
): string {
  const progression = surface.composition?.presentation?.progression;
  if (!progression || data.fieldsFailed) return '';
  const { passed, off } = stagesPassed(view, surface, data);
  const states = oneCurrentStep(surface, data).map((state, index) =>
    state === 'upcoming' && passed.has(index) ? ('complete' as const) : state,
  );
  const documents = (datasetId: string, label: string) => {
    const child = data.children.find(
      (value) => value.definition.datasetId === datasetId,
    );
    if (!child || child.status !== 'ready') return '';
    const opener = surface.composition!.actions.find(
      (action) =>
        action.datasetId === datasetId &&
        action.presentation?.placement === 'row' &&
        action.navigate,
    );
    const shown = child.rows.slice(0, 6);
    return `<ul class="composition-progression-documents" aria-label="${h(`${label} documents`)}">${shown
      .map((row) => {
        const rowData = withRow(data, datasetId, row.record);
        const name = h(rowName(child.definition, row));
        return `<li>${opener && applicable(opener, rowData) ? `<a href="${h(navigateHref(opener, rowData, view))}">${name}</a>` : `<span>${name}</span>`}</li>`;
      })
      .join(
        '',
      )}${child.rows.length > shown.length ? `<li><a href="#${h(datasetId)}">${h(`${String(child.rows.length - shown.length)} more in ${child.definition.label}`)}</a></li>` : ''}</ul>`;
  };
  const steps = progression.steps
    .map((step, index) => {
      if (off.has(index)) return '';
      const state = states[index]!;
      const marker =
        state === 'complete'
          ? '✓'
          : state === 'attention'
            ? '!'
            : state === 'stopped'
              ? '✕'
              : String(index + 1);
      return `<li data-step-state="${state}"${state === 'current' || state === 'attention' ? ' aria-current="step"' : ''}><span class="composition-progression-marker" aria-hidden="true">${marker}</span><div><span class="composition-progression-state">${PROGRESSION_STATE_LABELS[state]}</span><strong>${h(step.label)}</strong>${step.documents ? documents(step.documents, step.label) : ''}</div></li>`;
    })
    .join('');
  let next = '';
  let compact = false;
  const nextLink = (action: Action) =>
    actionLink(
      action,
      data,
      view,
      `Next action: ${action.label}`,
      nextButtonText(surface, action, data),
    );
  if (nextStep && 'action' in nextStep) {
    const { action } = nextStep;
    const sentence = nextSentence(surface, action, data);
    compact = sentence === recordSentence(surface, data);
    next = `<div class="composition-progression-next" data-next-action="${h(action.actionId)}"><div${compact ? ' class="sr-only"' : ''}><p class="eyebrow">Next step</p><strong>${h(sentence)}</strong></div>${pageLook(surface, data.record)?.dress(action.actionId, nextLink(action)) ?? nextLink(action)}</div>`;
  } else if (nextStep) {
    compact = true;
    next = `<div class="composition-progression-next" data-next-operation="${h(nextStep.operationId)}"><div class="sr-only"><p class="eyebrow">Next step</p><strong>${h(recordSentence(surface, data))}</strong></div>${pageLook(surface, data.record)?.dress(nextStep.operationId, nextStep.control()) ?? nextStep.control()}</div>`;
  }
  // At phone width the stepper's labels give way to this one line.
  const currentIndex = states.findIndex(
    (state) => state === 'current' || state === 'attention',
  );
  const stepLine =
    currentIndex >= 0
      ? `Step ${String(currentIndex + 1)} of ${String(states.length)} · ${progression.steps[currentIndex]!.label}`
      : null;
  return `<section class="panel composition-progression" aria-labelledby="composition-progression-heading" data-composition-progression${compact ? ' data-compact-progression' : ''}><header class="composition-progression-heading"><p class="eyebrow">Stages</p><h2 id="composition-progression-heading">${h(progression.title)}</h2></header><ol class="composition-progression-steps">${steps}</ol>${stepLine ? `<p class="composition-progression-phone" aria-hidden="true">${h(stepLine)}</p>` : ''}${next}</section>`;
}

/**
 * The next step's sentence (LOOK-1, spec §6), from the record's own figures
 * only. A Task over rows that fills each row from a declared column states
 * what is still open: "{open} of {total} {item} still open." for one line,
 * "{units} units still open on {lines} lines." for several -- the total read
 * from the dataset's declared line progress. Any other next step states the
 * record and where it stands.
 */
function nextSentence(
  surface: CompiledSurfaceDefinition,
  action: Action,
  data: CompositionData,
): string {
  const fill = action.inputs.find((input) => input.perRow?.fillFrom)?.perRow
    ?.fillFrom;
  const child = data.children.find(
    (value) => value.definition.datasetId === action.rows?.datasetId,
  );
  const column = child?.definition.columns.find(
    (value) => value.columnId === fill?.columnId,
  );
  if (!fill || !child || child.status !== 'ready' || !column)
    return recordSentence(surface, data);
  const open = taskRows(action, data)
    .map((row) => ({ row, value: decimalOf(row.record, column.field) }))
    .filter(
      (entry): entry is { row: Row; value: string } =>
        entry.value !== null && POSITIVE_DECIMAL.test(entry.value),
    );
  if (!open.length) return recordSentence(surface, data);
  if (open.length === 1) {
    const { row, value } = open[0]!;
    const progress = child.definition.presentation?.progress;
    const total = child.definition.columns.find(
      (candidate) => candidate.columnId === progress?.total,
    );
    // Figures read as the row's own cells show them.
    const shown = row.cells[column.columnId] ?? plainDecimal(value);
    const of = total ? row.cells[total.columnId] : undefined;
    return `${shown}${of ? ` of ${of}` : ''} ${rowName(child.definition, row)} still open.`;
  }
  return `${plainDecimal(sumDecimals(open.map((entry) => entry.value)))} units still open on ${String(open.length)} lines.`;
}

/**
 * The next step's button (LOOK-1 round 2): its label and the figure it acts
 * on, all declared -- what its rows still have open ("Receive 10"), what its
 * rows' positive condition sums ("Record payment 26.25"), or the record value
 * its offer is conditioned on ("Invoice 26.25"). No figure, the label alone.
 */
function nextButtonText(
  surface: CompiledSurfaceDefinition,
  action: Action,
  data: CompositionData,
): string {
  const figure = nextFigure(surface, action, data);
  return figure ? `${action.label} ${figure}` : action.label;
}

function nextFigure(
  surface: CompiledSurfaceDefinition,
  action: Action,
  data: CompositionData,
): string | null {
  const child = data.children.find(
    (value) => value.definition.datasetId === action.rows?.datasetId,
  );
  if (action.rows && child?.status === 'ready') {
    const fill = action.inputs.find((input) => input.perRow?.fillFrom)?.perRow
      ?.fillFrom;
    const counted =
      child.definition.columns.find(
        (column) => column.columnId === fill?.columnId,
      ) ??
      // Else the field the rows' own positive condition reads, such as an
      // invoice's balance still to be paid.
      child.definition.columns.find((column) =>
        action.rows!.conditions?.some(
          (condition) =>
            condition.operator === 'positive' &&
            condition.value.source === 'selected' &&
            condition.value.field === column.field,
        ),
      );
    if (!counted) return null;
    const values = taskRows(action, data)
      .map((row) => decimalOf(row.record, counted.field))
      .filter(
        (value): value is string =>
          value !== null && POSITIVE_DECIMAL.test(value),
      );
    if (!values.length) return null;
    const sum = sumDecimals(values);
    return counted.format === 'money' ? moneyText(sum) : plainDecimal(sum);
  }
  const condition = action.conditions.find(
    (value) => value.operator === 'positive' && value.value.source === 'record',
  );
  if (!condition || condition.value.source !== 'record') return null;
  const field = condition.value.field;
  const column = surface.composition!.fields.find(
    (value) => value.field === field,
  );
  const cell = column ? data.fields.cells[column.columnId] : undefined;
  if (cell && cell !== '—') return cell;
  const raw = decimalOf(data.record, field);
  return raw && POSITIVE_DECIMAL.test(raw) ? plainDecimal(raw) : null;
}

/** "{title} is {status}." -- the record and where it stands. */
function recordSentence(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): string {
  const header = surface.composition?.presentation?.header;
  const title = header ? data.fields.cells[header.title] : undefined;
  const status = header?.status ? data.fields.cells[header.status] : undefined;
  return title && status && status !== '—'
    ? `${title} is ${status}.`
    : (title ?? surface.label);
}

/** A row's stored decimal at a field, or null when it states none. */
function decimalOf(record: SemanticRecordDto, field: string): string | null {
  try {
    const value = recordValue(record, field);
    return typeof value === 'string' && /^-?\d+(?:\.\d+)?$/u.test(value)
      ? value
      : null;
  } catch {
    return null;
  }
}

/** A decimal without trailing fractional zeros: 10.000 reads 10. */
function plainDecimal(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
}

/** Compares two non-negative decimal strings exactly. */
function compareDecimals(left: string, right: string): number {
  const scale = Math.max(
    left.split('.')[1]?.length ?? 0,
    right.split('.')[1]?.length ?? 0,
  );
  const units = (value: string) => {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(`${whole}${fraction.padEnd(scale, '0')}`);
  };
  const delta = units(left) - units(right);
  return delta > 0n ? 1 : delta < 0n ? -1 : 0;
}

/** The exact sum of decimal strings, never through a float. */
function sumDecimals(values: readonly string[]): string {
  const scale = Math.max(
    0,
    ...values.map((value) => value.split('.')[1]?.length ?? 0),
  );
  const total = values.reduce((sum, value) => {
    const [whole, fraction = ''] = value.split('.');
    return sum + BigInt(`${whole}${fraction.padEnd(scale, '0')}`);
  }, 0n);
  const negative = total < 0n;
  const text = (negative ? -total : total).toString().padStart(scale + 1, '0');
  const integer = scale ? text.slice(0, -scale) : text;
  const decimals = scale ? text.slice(-scale).replace(/0+$/u, '') : '';
  return `${negative ? '-' : ''}${decimals ? `${integer}.${decimals}` : integer}`;
}

function selectionUrl(
  data: CompositionData,
  datasetId: string,
  recordId: string,
): URL {
  const url = new URL(data.url, 'http://surface-runtime.local');
  url.searchParams.set('dataset', datasetId);
  url.searchParams.set('selected', recordId);
  url.searchParams.set(`select:${datasetId}`, recordId);
  url.hash = datasetId;
  return url;
}
/**
 * Where a navigate action leads: its target page for the resolved record, in
 * the page's company. A document opened from this one (a row's receipt) comes
 * back here; the record this one refers to (an invoice's order) is opened as
 * itself, with no way "back" to a page that is not its own.
 */
function navigateHref(
  action: Action,
  data: CompositionData,
  view: RequestRuntimeView,
): string {
  const navigate = action.navigate!;
  const url = new URL(data.url, 'http://surface-runtime.local');
  url.hash = '';
  for (const name of [...url.searchParams.keys()])
    if (
      navigate.record.source === 'record' &&
      (name === 'dataset' || name === 'selected' || name.startsWith('select:'))
    )
      url.searchParams.delete(name);
  url.searchParams.set('surface', navigate.surface.targetId);
  url.searchParams.set(
    'record',
    String(resolveValue(navigate.record, data, {}, {}, {})),
  );
  if (navigate.record.source === 'record') url.searchParams.delete('returnTo');
  else url.searchParams.set('returnTo', data.url);
  const target = registeredSemanticQueryFromPinnedView(
    view,
    navigate.query.targetId,
  );
  if (target?.legalEntityScope && data.scope)
    url.searchParams.set(
      target.legalEntityScope.operand.parameterId,
      data.scope,
    );
  return url.pathname + url.search;
}
function actionLink(
  action: Action,
  data: CompositionData,
  view: RequestRuntimeView,
  /** An accessible name that differs from a control of the same label elsewhere on the page. */
  name?: string,
  /** The visible text, when it says more than the label (the next step's figure). */
  text?: string,
): string {
  const named = name ? ` aria-label="${h(name)}"` : '';
  const shown = h(text ?? taskLabel(action, data));
  if (action.navigate)
    return `<a class="button" href="${h(navigateHref(action, data, view))}"${named}>${shown}</a>`;
  return `<form method="post" action="${h(data.url)}"><input type="hidden" name="compositionAction" value="${h(action.actionId)}"><button type="submit" data-action-id="${h(action.actionId)}"${named}>${shown}</button></form>`;
}
/**
 * LINE-HOST-1: the way to one line of a record and back. A line of an
 * owner-built table has a page of its own, where its clock, its work log and
 * its bookings are. The table of lines opens it ("Open line"), and that page names
 * the record it is a line of. Both follow the stored relation between the
 * two; the design holds nothing for it.
 */
type LineChild = NonNullable<
  CompiledSurfaceDefinition['composition']
>['children'][number];

/** The child table that shows a record's own lines, by the stored relation. */
const isLineTable = (child: LineChild) =>
  child.parent?.ownership === 'parentScopedChild' &&
  child.parent.value.source === 'record' &&
  child.parent.value.field === 'recordId';

const lineRecordPage = (view: RequestRuntimeView, entityId: string) =>
  readCompiledSurfaceManifest(view).surfaces.find(
    (surface) =>
      surface.lifecycle === 'active' &&
      surface.surfaceRole === 'record' &&
      // What it reads is asked first: only the page found is bound whole.
      registeredSemanticQueryFromPinnedView(view, surface.dataSourceQueryId)
        ?.sourceEntityId === entityId &&
      surfaceSourceEntityId(view, surface) === entityId,
  );

function linePageHref(
  view: RequestRuntimeView,
  page: CompiledSurfaceDefinition,
  recordId: string,
  company: string | null,
): string {
  const parameters = new URLSearchParams({
    surface: page.surfaceId,
    record: recordId,
  });
  const scope = registeredSemanticQueryFromPinnedView(
    view,
    page.dataSourceQueryId,
  )?.legalEntityScope;
  if (scope && company) parameters.set(scope.operand.parameterId, company);
  return `/?${parameters.toString()}`;
}

/** GOING-OUT-1: the way to each bill that has to be issued or paid first. */
export function unpaidLinks(
  view: RequestRuntimeView,
  bills: readonly UnpaidBill[],
  company: string | null,
): string {
  const items = bills.map(({ entityId, recordId, name, draft }) => {
    const page = lineRecordPage(view, entityId);
    const words = `${resourceLabel(view, entityId)} ${name ?? ''}`.trim();
    return `<li>${
      page
        ? `<a href="${h(linePageHref(view, page, recordId, company))}">${h(words)}</a>`
        : h(words)
    }: ${draft ? 'issue it, or remove it' : 'it still has to be paid'}</li>`;
  });
  return items.length ? `<ul data-unpaid-bills>${items.join('')}</ul>` : '';
}

/** The field a record of this type is called by on its own page, if any. */
export function displayFieldOf(
  view: RequestRuntimeView,
  entityId: string,
): string | null {
  const page = lineRecordPage(view, entityId);
  return page
    ? readCompiledSurfaceDataBinding(view, page).displayFieldId
    : null;
}

/** What a line is called: its own name field, never its line number. */
function lineName(
  view: RequestRuntimeView,
  page: CompiledSurfaceDefinition,
  line: SemanticRecordDto,
): string | null {
  const field = readCompiledSurfaceDataBinding(view, page).displayFieldId;
  const value = field
    ? (line.displayValues?.[field] ?? line.values[field])
    : null;
  return typeof value === 'string' && value.trim() ? value : null;
}

interface LineLink {
  readonly href: string;
  readonly name: string | null;
  /** BUTTON-ACTS-1: the company's buttons that act on this line. */
  readonly buttons: readonly StepButtonShown[];
}

/**
 * The way to each line of `child`, or null where it opens nothing: not an
 * owner-built line table, or a page read under another right than the list
 * that showed the lines.
 */
function lineLinks(
  view: RequestRuntimeView,
  child: LineChild,
  company: string | null,
  buttons?: CompositionData['lineButtons'],
): ((line: SemanticRecordDto) => LineLink) | null {
  if (!isLineTable(child)) return null;
  const list = registeredSemanticQueryFromPinnedView(
    view,
    child.query.targetId,
  );
  if (!list?.sourceEntityId.includes(':entity.custom_')) return null;
  const page = lineRecordPage(view, list.sourceEntityId);
  const get =
    page && registeredSemanticQueryFromPinnedView(view, page.dataSourceQueryId);
  if (!page || get?.permissionId !== list.permissionId) return null;
  const entityId = list.sourceEntityId;
  return (line) => ({
    href: linePageHref(view, page, line.recordId, company),
    name: lineName(view, page, line),
    buttons: line.archived ? [] : (buttons?.get(entityId) ?? []),
  });
}

/** The buttons a line's own page shows on every row that lists it, and the
 * company's buttons that start an engine's act on that line. */
function lineRowButtons(
  view: RequestRuntimeView,
  child: LineChild,
  data: CompositionData,
): ((line: SemanticRecordDto) => string) | null {
  const own = data.rowButtons?.[child.datasetId] ?? [];
  const open = lineLinks(view, child, data.scope, data.lineButtons);
  const list =
    open && registeredSemanticQueryFromPinnedView(view, child.query.targetId);
  const page = list && linePageOf(view, child);
  if (!page || (!own.length && !data.lineButtons?.get(list.sourceEntityId)))
    return null;
  return (line) => {
    const { href, name, buttons } = open(line);
    return rowButtonsHtml(
      page,
      line,
      own,
      href,
      null,
      name ?? 'line',
      buttons.map((button) => ({
        ...button,
        html: stepButton(href, button, { described: name && `line ${name}` }),
      })),
    );
  };
}
export function linePageOf(
  view: RequestRuntimeView,
  child: LineChild,
): CompiledSurfaceDefinition | undefined {
  const list =
    isLineTable(child) &&
    registeredSemanticQueryFromPinnedView(view, child.query.targetId);
  return list ? lineRecordPage(view, list.sourceEntityId) : undefined;
}

/** Whether rows of this type are lines of a record, whoever is reading. */
export const isRecordLine = (
  view: RequestRuntimeView,
  entityId: string,
): boolean =>
  readCompiledSurfaceManifest(view).surfaces.some(
    (surface) =>
      surface.lifecycle === 'active' &&
      surface.surfaceRole === 'record' &&
      surface.composition?.children.some(
        (child) =>
          isLineTable(child) &&
          registeredSemanticQueryFromPinnedView(view, child.query.targetId)
            ?.sourceEntityId === entityId,
      ),
  );

/** The record that adds up the clocked hours of these lines, by its name. */
function hoursAddedOn(view: RequestRuntimeView, lineEntityId: string) {
  for (const surface of readCompiledSurfaceManifest(view).surfaces) {
    if (surface.lifecycle !== 'active' || surface.surfaceRole !== 'record')
      continue;
    const get = registeredSemanticQueryFromPinnedView(
      view,
      surface.dataSourceQueryId,
    );
    const total =
      get?.queryType === 'get'
        ? get.rollups?.find(
            (one) =>
              one.source === undefined &&
              // One narrowed to some lines may never have added this one.
              !one.filter &&
              !one.window &&
              one.lineEntityId === lineEntityId &&
              one.aggregandTotal?.source === 'timeEntries',
          )
        : undefined;
    if (total)
      return {
        record: surface.label.replace(/ detail$/iu, ''),
        hoursFieldId: total.aggregandTotal!.fieldId,
      };
  }
  return null;
}

/**
 * What the person who removes this line is told about its hours: the record
 * stops adding them up, and the entries stay. Null when no record adds them
 * or the line has none; a person who may not see the time reads no figure.
 */
export function lineRemovalWords(
  view: RequestRuntimeView,
  line: SemanticRecordDto,
): string | null {
  const added = hoursAddedOn(view, line.entityId);
  if (!added) return null;
  const { record, hoursFieldId } = added;
  const after = `Once the line is removed, the ${record} no longer adds them up. The time entries are kept.`;
  const hours = line.values[hoursFieldId];
  if (line.withheldFieldIds?.includes(hoursFieldId))
    return `You may not see the time of this line. If hours are clocked on it: ${after[0]!.toLowerCase()}${after.slice(1)}`;
  const running = line.runningTime?.[hoursFieldId];
  return typeof hours === 'string' && (running || /[1-9]/u.test(hours))
    ? `${hours} hours are clocked on this line${running?.clocks ? ` and ${running.hours} are still running` : running?.forgotten ? ', and a clock was left running on it' : ''}. ${after}`
    : null;
}

/** The record a line belongs to, as the reader may open it. */
export interface LineRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly surface: CompiledSurfaceDefinition;
  readonly href: string;
  readonly title: string;
  /** What this line is called, for its own heading. */
  readonly line: string | null;
}

/**
 * The record `line` is a line of; null for a record of its own, and when the
 * reader may not read that record. `nameOf` reads its name under their rights.
 */
async function loadLineRecord(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  page: CompiledSurfaceDefinition,
  line: SemanticRecordDto,
  company: string | null,
  nameOf: (entityId: string, recordId: string) => Promise<string | null>,
): Promise<LineRecord | null> {
  if (!line.entityId.includes(':entity.custom_')) return null;
  for (const surface of readCompiledSurfaceManifest(view).surfaces) {
    if (surface.lifecycle !== 'active' || surface.surfaceRole !== 'record')
      continue;
    const table = surface.composition?.children.find(
      (child) =>
        isLineTable(child) &&
        registeredSemanticQueryFromPinnedView(view, child.query.targetId)
          ?.sourceEntityId === line.entityId,
    );
    const owner = table && surfaceSourceEntityId(view, surface);
    if (!table || !owner) continue;
    const relationId = table.parent!.relationId;
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      page.dataSourceQueryId,
    )?.legalEntityScope;
    const stated = await gateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: page.dataSourceQueryId,
      arguments: {
        recordId: line.recordId,
        includeArchived: line.archived,
        relationTargets: [relationId],
        ...(scope && company ? { [scope.operand.parameterId]: company } : {}),
      },
    });
    const recordId = stated.records[0]?.relationLabels?.[relationId]?.recordId;
    const title = recordId ? await nameOf(owner, recordId) : null;
    return recordId && title !== null
      ? {
          entityId: owner,
          recordId,
          surface,
          href: linePageHref(view, surface, recordId, company),
          title,
          line: lineName(view, page, line),
        }
      : null;
  }
  return null;
}

/** LINE-HOST-1: the way to one line, named by it. Not a bare "Open": a record
 * may have an action of that name beside its lines. */
const lineLink = ({ href, name }: LineLink) =>
  `<a class="line-open" href="${h(href)}"${name ? ` aria-label="${h(`Open line ${name}`)}"` : ''}>Open line</a>`;

function renderPresentedChild(
  child: CompositionData['children'][number],
  data: CompositionData,
  surface: CompiledSurfaceDefinition,
  view: RequestRuntimeView,
): string {
  const definition = child.definition;
  const arranged = lineTableLook(surface, definition.datasetId);
  const byPriority = [...definition.columns].sort(
    (a, b) => columnPriority(a) - columnPriority(b),
  );
  const columns =
    arranged?.arrange(byPriority, (column) => column.field) ?? byPriority;
  const primary = columns.find(
    (column) => column.presentation?.role === 'primary',
  );
  const secondary = primary
    ? columns.filter((column) => column.presentation?.role === 'secondary')
    : [];
  const detail = columns.filter(
    (column) => column.presentation?.role === 'detail',
  );
  const displayed = primary
    ? columns.filter(
        (column) => !secondary.includes(column) && !detail.includes(column),
      )
    : columns;
  const actions = ordered(surface.composition!.actions).filter(
    (action) => action.datasetId === definition.datasetId,
  );
  const rowActions = actions.filter(
    (action) => action.presentation?.placement === 'row',
  );
  // Per-line progress (LOOK-1): a bar and "{done} of {total}" beside the
  // row's name, from the two quantity columns the dataset declares.
  const progress = definition.presentation?.progress;
  const progressTotal = definition.columns.find(
    (column) => column.columnId === progress?.total,
  );
  const progressDone = definition.columns.find(
    (column) => column.columnId === progress?.done,
  );
  const progressHeading =
    progressTotal && progressDone
      ? `<th scope="col" class="composition-progress-heading">Progress</th>`
      : '';
  const titleColumn = primary ?? displayed[0];
  // The progress figure follows its primary column. Secondary columns share
  // the same three places as ordinary facts; disclosed details stay disclosed.
  const cardFact =
    definition.presentation?.compact === 'scrollTable'
      ? () => ''
      : compactCardFacts(
          columns.flatMap((column) => {
            if (column === titleColumn)
              return progressHeading ? ['progress'] : [];
            return primary && detail.includes(column) ? [] : [column.columnId];
          }),
        );
  const progressCell = (row: Row) => {
    if (!progressTotal || !progressDone) return '';
    const total = decimalOf(row.record, progressTotal.field);
    const done = decimalOf(row.record, progressDone.field);
    if (total === null || done === null)
      return `<td data-cell-role="progress" data-column-label="Progress"${cardFact('progress')}>—</td>`;
    const state =
      !POSITIVE_DECIMAL.test(done) || !POSITIVE_DECIMAL.test(total)
        ? 'none'
        : compareDecimals(done, total) >= 0
          ? 'complete'
          : 'partial';
    return `<td data-cell-role="progress" data-column-label="Progress"${cardFact('progress')}><span class="line-progress" data-progress="${state}">${POSITIVE_DECIMAL.test(total) ? `<progress value="${h(done)}" max="${h(total)}">${h(done)} of ${h(total)}</progress>` : ''}<span><b>${h(row.cells[progressDone.columnId] ?? done)}</b> of ${h(row.cells[progressTotal.columnId] ?? total)}</span></span></td>`;
  };
  const cells = (row: Row, values: Column[], ranked = false) =>
    values
      .map(
        (column) =>
          `<span${ranked ? cardFact(column.columnId) : ''}><span class="composition-cell-label">${h(column.label)}</span> ${rowCapture(row, column) ?? h(row.cells[column.columnId] ?? '—')}</span>`,
      )
      .join('');
  // LINE-HOST-1: a record's own line opens its page, where its clock, its
  // work log and its bookings are.
  const openLine = lineLinks(view, definition, data.scope);
  const ownButtons = lineRowButtons(view, definition, data);
  const hasActions =
    ownButtons !== null ||
    definition.presentation?.selection !== 'none' ||
    rowActions.length > 0 ||
    openLine !== null;
  // On a sheet with totals, keep the amounts at the end of the row. Its
  // actions follow the product instead, preserving their links and forms.
  const print = surface.composition?.presentation?.print;
  const actionsAfter =
    print?.totals?.length &&
    print.datasets[0] === definition.datasetId &&
    primary
      ? primary
      : displayed.at(-1);
  const body =
    child.status === 'failed'
      ? childFailure(child.error)
      : child.status === 'empty'
        ? compositionMessage('COMPOSITION_CHILD_EMPTY')
        : `<div class="data-table-wrap"${definition.presentation?.compact ? ` data-compact="${h(definition.presentation.compact)}" tabindex="0" role="region" aria-label="${h(definition.label)} table; scroll for all columns"` : ''}><table><thead><tr>${displayed.map((column) => `<th scope="col"${arranged?.marks(column.field) ?? ''} class="${column.presentation?.role === 'quantity' ? 'composition-quantity' : ''}">${h(column.label)}</th>${column === actionsAfter && hasActions ? '<th scope="col">Actions</th>' : ''}${column === primary ? progressHeading : ''}`).join('')}</tr></thead><tbody>${child.rows
            .map((row) => {
              const selected =
                data.selections[definition.datasetId]?.recordId ===
                row.record.recordId;
              const active =
                selected && data.selectedDatasetId === definition.datasetId;
              const url = selectionUrl(
                data,
                definition.datasetId,
                row.record.recordId,
              );
              const rowData: CompositionData = {
                ...data,
                // A Task POST keeps selection in its query, without a fragment
                // that could override the dialog's initial focus after navigation.
                url: url.pathname + url.search,
                selected: row.record,
                selectedDatasetId: definition.datasetId,
                selections: {
                  ...data.selections,
                  [definition.datasetId]: row.record,
                },
              };
              const selectedActions =
                active && definition.presentation?.selectedActions === 'row'
                  ? actions.filter(
                      (action) =>
                        action.presentation?.placement === 'selection' &&
                        applicable(action, rowData),
                    )
                  : [];
              const actionCell = hasActions
                ? `<td data-cell-role="actions" data-column-label="Actions"${ownButtons ? ' data-row-buttons' : ''}>${selectedActions.map((action) => actionLink(action, rowData, view)).join('')}${definition.presentation?.selection !== 'none' ? `<a href="${h(url.pathname + url.search + url.hash)}" ${active ? 'aria-current="true"' : ''}>${active ? 'Selected' : 'Select'}</a>` : ''}${rowActions
                    .filter((action) => applicable(action, rowData))
                    .map((action) => actionLink(action, rowData, view))
                    // After the row's own controls: "Select" stays the first.
                    .join(
                      '',
                    )}${ownButtons?.(row.record) ?? ''}${openLine ? lineLink(openLine(row.record)) : ''}</td>`
                : '';
              const judged = arranged?.judge(row.record.values);
              const after = (column: Column) =>
                `${judged?.cell(column.field) ?? ''}${column === titleColumn ? (judged?.rowWord ?? '') : ''}`;
              const text = (column: Column) =>
                rowCapture(row, column) ??
                arranged?.clip(
                  column.field,
                  h(row.cells[column.columnId] ?? '—'),
                ) ??
                h(row.cells[column.columnId] ?? '—');
              return `<tr data-compact-card="true"${judged?.row ?? ''} data-presented-row="true" data-record-id="${h(row.record.recordId)}" ${selected ? 'data-selected="true"' : ''}>${displayed.map((column) => `<td data-column-label="${h(column.label)}"${arranged?.marks(column.field) ?? ''} data-column-priority="${column.presentation?.priority ?? column.orderKey}" data-cell-role="${column.presentation?.role ?? (column === titleColumn && !definition.presentation?.compact ? 'title' : 'value')}"${column === titleColumn ? '' : cardFact(column.columnId)}>${column === primary ? `<strong>${text(column)}</strong>${after(column)}<div class="composition-cell-secondary">${cells(row, secondary, true)}</div>${detail.length ? `<details class="composition-cell-details" data-cell-role="detail"><summary>Supporting details</summary><div class="composition-cell-secondary">${cells(row, detail)}</div></details>` : ''}` : text(column) + after(column)}</td>${column === actionsAfter ? actionCell : ''}${column === primary ? progressCell(row) : ''}`).join('')}</tr>`;
            })
            .join('')}</tbody></table></div>`;
  return `<section id="${h(definition.datasetId)}" class="panel data-panel composition-collection" data-composition-dataset="${h(definition.datasetId)}" data-resolution="${child.status}"${definition.presentation?.rail ? ' data-composition-rail' : ''}><div class="composition-collection-heading"><h2>${h(definition.label)}</h2>${definition.presentation?.description ? `<details><summary>About these quantities</summary><p class="composition-description">${h(definition.presentation.description)}</p></details>` : ''}</div>${body}</section>`;
}
/**
 * The totals block (LOOK-1) under the lines its printed document totals: the
 * declared print totals, each a label and its amount, the last the grand
 * total over a double rule. Shown only with the first printed dataset, when
 * it loaded.
 */
function renderCompositionTotals(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  child: CompositionData['children'][number],
): string {
  const print = surface.composition?.presentation?.print;
  if (
    !print?.totals?.length ||
    print.datasets[0] !== child.definition.datasetId ||
    child.status !== 'ready' ||
    data.fieldsFailed
  )
    return '';
  const label = (id: string) =>
    surface.composition!.fields.find((column) => column.columnId === id)
      ?.label ?? '';
  // A charge with nothing in it is not a line of the totals (round 3); the
  // grand total always is.
  const totals = print.totals;
  const shown = totals.filter(
    (id, index) =>
      index === totals.length - 1 || (data.fields.cells[id] ?? '—') !== '—',
  );
  // The grand total names its declared currency: "Total CAD" (round 3).
  const currency = print.currency
    ? data.fields.cells[print.currency]
    : undefined;
  const last = totals.at(-1);
  return `<dl class="composition-totals">${shown.map((id) => `<div><dt>${h(label(id))}${id === last && currency && currency !== '—' ? ` <span class="composition-totals__currency">${h(currency)}</span>` : ''}</dt><dd>${totalLink(data.fields.opens?.[id], h(data.fields.cells[id] ?? '—'))}</dd></div>`).join('')}</dl>`;
}

/**
 * TOTALS-SHOWN-1: the record's totals that stand under a table of its rows,
 * each a label and its amount, right-aligned; on a phone too they follow the
 * rows. The record's own read states them, so they show with no rows as well.
 */
function renderTotalsUnderRows(
  surface: CompiledSurfaceDefinition | undefined,
  data: CompositionData,
  child: CompositionData['children'][number],
): string {
  const ids = child.definition.totals ?? [];
  if (!surface || !ids.length || data.fieldsFailed) return '';
  return `<dl class="composition-totals" data-totals-under-rows>${ids
    .map((id) => {
      const column = surface.composition!.fields.find((c) => c.columnId === id);
      return column
        ? `<div data-field-id="${h(column.field)}"><dt>${h(column.label)}</dt><dd>${totalLink(data.fields.opens?.[id], h(data.fields.cells[id] ?? '—'))}</dd></div>`
        : '';
    })
    .join('')}</dl>`;
}

/** The URL of this record's printable document, preserving its scope. */
export function compositionPrintHref(data: CompositionData): string {
  const url = new URL(data.url, 'http://surface-runtime.local');
  for (const name of [...url.searchParams.keys()])
    if (name === 'dataset' || name === 'selected' || name.startsWith('select:'))
      url.searchParams.delete(name);
  url.searchParams.set('print', 'document');
  return url.pathname + url.search;
}

/**
 * A declared printable document (composition `presentation.print`): the header,
 * each named dataset IN FULL and the note, from the same governed load as the
 * record page. A dataset that failed or stopped short refuses the document --
 * a printed order is never the first page of one.
 */
export function renderCompositionPrintDocument(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  generatedAt: Date,
): { readonly complete: boolean; readonly html: string } {
  const print = surface.composition?.presentation?.print;
  const header = surface.composition?.presentation?.header;
  if (!print || !header) return { complete: false, html: '' };
  const printed = print.datasets.map((id) =>
    data.children.find((child) => child.definition.datasetId === id),
  );
  if (
    data.fieldsFailed ||
    data.fieldNamesWithheld ||
    printed.some(
      (child) => !child || child.status === 'failed' || child.namesWithheld,
    )
  )
    return {
      complete: false,
      html: compositionMessage('COMPOSITION_CHILD_FAILED', 'alert'),
    };
  const cell = (id: string) => h(data.fields.cells[id] ?? '—');
  const label = (id: string) =>
    h(
      surface.composition!.fields.find((column) => column.columnId === id)
        ?.label ?? '',
    );
  const tables = printed
    .map((child) => {
      const columns = ordered(child!.definition.columns);
      return `<section class="print-section"><h2>${h(child!.definition.label)}</h2>${
        child!.rows.length === 0
          ? '<p>None.</p>'
          : `<div class="print-table"><table><thead><tr>${columns.map((column) => `<th scope="col">${h(column.label)}</th>`).join('')}</tr></thead><tbody>${child!.rows
              .map(
                (row) =>
                  `<tr>${columns.map((column) => `<td>${h(row.cells[column.columnId] ?? '—')}</td>`).join('')}</tr>`,
              )
              .join(
                '',
              )}</tbody></table></div><p class="print-count">${String(child!.rows.length)} ${child!.rows.length === 1 ? 'line' : 'lines'}</p>`
      }</section>`;
    })
    .join('');
  const note = print.note ? data.fields.cells[print.note] : undefined;
  // Totals print as a labelled list under the lines: subtotal, tax, total.
  const totals = print.totals?.length
    ? `<dl class="print-totals">${print.totals.map((id) => `<div><dt>${label(id)}</dt><dd>${cell(id)}</dd></div>`).join('')}</dl>`
    : '';
  // A block prints its present lines in order, such as a ship-to address.
  const blocks = (surface.composition!.presentation?.blocks ?? [])
    .map((block) => {
      const lines = block.columns
        .map((id) => data.fields.cells[id])
        .filter((value): value is string => !!value && value !== '—');
      return `<section class="print-block"><h2>${h(block.label)}</h2>${lines.length ? `<p>${lines.map((line) => h(line)).join('<br>')}</p>` : '<p>None.</p>'}</section>`;
    })
    .join('');
  return {
    complete: true,
    html: `<article class="print-document" data-print-document="${h(surface.surfaceId)}"><header class="print-header"><p class="eyebrow">${h(print.label)}</p><h1>${cell(header.title)}</h1><p>${header.subtitle.map(cell).join(' · ')}</p>${header.status ? `<p class="print-status">${cell(header.status)}</p>` : ''}<dl class="print-facts">${header.facts.map((id) => `<div><dt>${label(id)}</dt><dd>${cell(id)}</dd></div>`).join('')}</dl></header>${blocks}${tables}${totals}${note && note !== '—' ? `<section class="print-section"><h2>${label(print.note!)}</h2><p class="print-note">${h(note)}</p></section>` : ''}<footer class="print-footer"><p>Printed ${h(generatedAt.toISOString().slice(0, 16).replace('T', ' '))} UTC from the current record.</p><p class="print-guidance">Use your browser's Print command to print this document or save it as PDF.</p></footer></article>`,
  };
}

type CompositionFieldData = Pick<CompositionData, 'fields' | 'fieldsFailed'> &
  Partial<CompositionData>;

/** Standalone consumers of a field section (e.g. an isolated form/read) do not
 * have the complete page context. In those callers, keep the old field
 * placement rather than moving a value into a header or rail they don't draw. */
function hasCompositionPage(
  data: CompositionFieldData,
): data is CompositionData {
  return (
    data.record !== undefined &&
    data.children !== undefined &&
    data.selections !== undefined &&
    data.selected !== undefined &&
    data.selectedDatasetId !== undefined &&
    data.scope !== undefined &&
    typeof data.url === 'string' &&
    data.offeredActionIds !== undefined
  );
}

export function renderCompositionFields(
  surface: CompiledSurfaceDefinition,
  data: CompositionFieldData,
): string {
  const full = hasCompositionPage(data) ? data : null;
  const look = pageLook(surface, data.record);
  if (data.fieldsFailed)
    return compositionMessage('COMPOSITION_CHILD_FAILED', 'alert');
  const header = surface.composition!.presentation?.header;
  const assigned = header
    ? [
        header.title,
        ...(full && unarrangedComposition(surface)
          ? compositionSubtitleIds(surface, full)
          : header.subtitle),
        ...(full ? compositionFactIds(surface, full) : header.facts),
        ...(full
          ? relatedReferenceActions(surface, full).map(
              ({ column }) => column.columnId,
            )
          : []),
        ...(header.status ? [header.status] : []),
        // The totals block shows these under the lines (LOOK-1 round 2).
        ...(surface.composition!.presentation?.print?.totals ?? []),
      ]
    : [];
  const blocks = surface.composition!.presentation?.blocks ?? [];
  const blocked = new Set([
    ...blocks.flatMap((block) => block.columns),
    // TOTALS-SHOWN-1: these stand under their rows.
    ...surface.composition!.children.flatMap((child) => child.totals ?? []),
  ]);
  const fields = surface.composition!.fields.filter(
    (column) =>
      !assigned.includes(column.columnId) &&
      !blocked.has(column.columnId) &&
      !look?.hides('field', column.field),
  );
  if (!fields.length && !blocks.length) return '';
  // A block reads as one card of its present lines, such as a ship-to
  // address, placed where its first column would be.
  const place = (columnId: string) =>
    surface.composition!.fields.find((column) => column.columnId === columnId)
      ?.orderKey ?? 0;
  // A record can explicitly keep an empty field visible in Details.
  const present = (columnId: string) => {
    const value = data.fields.cells[columnId];
    return !!value && value !== '—';
  };
  const cards = [
    ...fields
      .filter(
        (column) => !header || column.showWhenEmpty || present(column.columnId),
      )
      .map((column) => {
        const value = data.fields.cells[column.columnId] ?? '—';
        // Under a declared header an empty field waits behind "Show all
        // fields"; a field kept visible while empty stays shown.
        // Customize marks every field it adds `showWhenEmpty` (a stored,
        // replayed fact), so only a declared header's always-show is honoured:
        // an owner-built record type, which has none, folds its empty fields.
        // A header that names no facts of its own is one Customize wrote too.
        const quiet =
          !(
            header &&
            (header.facts.length ||
              !unarrangedComposition(surface) ||
              !data.fields.record) &&
            column.showWhenEmpty
          ) && isQuietFigure(value);
        const text = compositionCell(surface, data, column.columnId);
        return {
          orderKey: column.orderKey,
          quiet,
          html: `<div${quiet ? ' data-field-quiet' : ''}${look?.fieldMarks(column.field) ?? ''}><dt>${h(column.label)}</dt><dd>${look?.fieldValue(column.field, text) ?? text}${look?.fieldAfter(column.field) ?? ''}</dd></div>`,
        };
      }),
    ...blocks.map((block) => {
      const lines = block.columns
        .map((id) => data.fields.cells[id])
        .filter((value): value is string => !!value && value !== '—');
      return {
        orderKey: place(block.columns[0]!),
        quiet: false,
        // One compact line on screen; printed documents keep one per line.
        html: `<div data-composition-block><dt>${h(block.label)}</dt><dd>${lines.length ? lines.map((line) => h(line)).join(', ') : '—'}</dd></div>`,
      };
    }),
  ].sort((left, right) => left.orderKey - right.orderKey);
  // Stored fields the header does not carry, read back as saved. Under a
  // declared header the label is already the page's identity, so it is not
  // repeated as this panel's heading.
  if (!cards.length) return '';
  // The first facts show; the rest wait under More details (round 3).
  // Quiet (empty) fields (UI-POLISH-1) do not take one of the eight places.
  const loud = cards.filter((card) => !card.quiet);
  const quiet = cards.filter((card) => card.quiet);
  const lead = header ? new Set(loud.slice(0, 8)) : new Set(loud);
  const shown = cards.filter((card) => lead.has(card) || card.quiet);
  const rest = header ? loud.slice(8) : [];
  return `<section class="panel" data-composition-fields><h2>${h(header ? 'Details' : surface.label)}</h2><dl class="record-fields">${shown.map((card) => card.html).join('')}</dl>${showAllFields(quiet.length)}${rest.length ? `<details class="draft-more composition-more-fields"><summary>More details</summary><dl class="record-fields">${rest.map((card) => card.html).join('')}</dl></details>` : ''}</section>`;
}
/**
 * SMALL-CURES-1 (G): what a yes is about, where the engine draws no review of
 * its own: the lines that belong to the record, as its page shows them. Empty
 * for a record without lines, and where a line or a name could not be read.
 */
export function renderLinesUnderYes(data: CompositionData): string {
  return ordered(data.children.map((child) => child.definition))
    .flatMap((definition) => {
      const child = data.children.find((one) => one.definition === definition)!;
      if (!isLineTable(definition) || child.status !== 'ready') return [];
      const columns = ordered(definition.columns);
      return [
        `<h2>${h(definition.label)}</h2>${reviewPairs(
          columns.map(({ label }) => label),
          child.rows.map(({ cells }) =>
            columns.map(({ columnId }) => cells[columnId] ?? '—'),
          ),
        )}`,
      ];
    })
    .join('');
}

export function renderCompositionChildren(
  data: CompositionData,
  surface?: CompiledSurfaceDefinition,
  view?: RequestRuntimeView,
  region: 'all' | 'rail' | 'body' = 'all',
  /** Parts of the page that stand after its lists. */
  after = '',
  /** Existing, governed linked-record parts that belong in the default rail. */
  related = '',
): string {
  const rail: string[] = [];
  let hasRelated = false;
  if (region !== 'body' && surface && view) {
    const references = renderRelatedReferences(surface, data, view);
    if (references) rail.push(references);
    if (related) rail.push(related);
    hasRelated = !!(references || related);
  }
  if (region !== 'body' && data.taskJournals?.length)
    rail.push(
      renderTaskJournals(
        data.taskJournals,
        data.url,
        data.taskJournalMayEdit === true,
        data.companyZone,
      ),
    );
  if (region !== 'body' && view && data.takenBack?.length) {
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    rail.push(
      `<section class="composition-rail__group" data-requests-taken-back><h3>Taken back</h3>${data.takenBack
        .map(({ operationId, at, hadYes, changed }) => {
          const action = operations.find(
            (one) =>
              one.operationId === operationId && one.lifecycle === 'active',
          );
          return `<p>${h(
            takenBackWords(
              action
                ? {
                    label: action.label ?? 'this action',
                    asks:
                      approvedMoveOf(action) !== undefined ||
                      ('changeApproval' in action &&
                        action.changeApproval !== undefined),
                  }
                : null,
              companyMomentWords(at, data.companyZone ?? null),
              hadYes,
              changed,
            ),
          )}</p>`;
        })
        .join('')}</section>`,
    );
  }
  if (region !== 'body' && data.approvals?.length) {
    const operations = view
      ? parsePinnedOperationCatalog(view.projections.operation.payload)
      : [];
    const fieldLabels = recordApprovalFieldLabels(view);
    const status = {
      PENDING: { label: 'Pending', role: 'attention' },
      APPROVED: { label: 'Approved', role: 'success' },
      DECLINED: { label: 'Declined', role: 'blocked' },
      CONSUMED: { label: 'Applied', role: 'success' },
      WITHDRAWN: { label: 'Ended', role: 'neutral' },
    };
    rail.push(
      data.approvals === 'failed'
        ? '<p role="alert">Approval requests could not be loaded.</p>'
        : `<section class="composition-rail__group"><h3>Approval requests</h3><ul>${data.approvals
            .map((request) => {
              const decision = request.lapsed
                ? { label: 'No longer counts', role: 'attention' }
                : status[request.status];
              // OWNER-APPROVER-1: whoever the database would let decide (the
              // named approver, a sole owner, an asker who may decide) is
              // offered the form here, never without what is being approved. An
              // approval that no longer counts is replaced here too (B1).
              const decide = approvalFormOffered(request)
                ? recordApprovalForm(
                    operations,
                    request,
                    ' data-record-approval-decide',
                  )
                : '';
              return `<li><strong>${h(recordApprovalLabel(operations, request))}</strong> <span class="composition-business-status" data-status-role="${decision.role}">${decision.label}</span><dl class="record-fields">${recordApprovalTarget(request)}${recordApprovalFacts(request, fieldLabels)}</dl>${view && request.status !== 'DECLINED' && request.status !== 'CONSUMED' && request.status !== 'WITHDRAWN' ? recordApprovalSteps(operations, request, (id) => recordTypeLabel(view, id), stepFieldLabels(view), reviewPairs) : ''}${request.decisionReason ? `<div>${h(request.decisionReason)}</div>` : ''}${recordApprovalDecider(request)}${decide}</li>`;
            })
            .join('')}</ul></section>`,
    );
  }
  const datasets = data.children
    .filter(
      (child) =>
        region === 'all' ||
        (region === 'rail') === !!child.definition.presentation?.rail,
    )
    .filter(
      (child) =>
        !(
          surface &&
          pageLook(surface, data.record)?.hides(
            'lineTable',
            child.definition.datasetId,
          )
        ),
    )
    .map((child) => {
      if (child.definition.presentation && surface && view) {
        // The declared rail's datasets stack in one column beside the sheet
        // (LOOK-1 round 2), in their declared order.
        if (child.definition.presentation.rail) {
          rail.push(renderPresentedChild(child, data, surface, view));
          return '';
        }
        const presented = renderPresentedChild(child, data, surface, view);
        const totals =
          renderCompositionTotals(surface, data, child) +
          renderTotalsUnderRows(surface, data, child);
        return totals
          ? `${presented.slice(0, -'</section>'.length)}${totals}</section>`
          : presented;
      }
      const arranged = lineTableLook(surface, child.definition.datasetId);
      const inOrder = ordered(child.definition.columns);
      const columns =
        arranged?.arrange(inOrder, (column) => column.field) ?? inOrder;
      const primary =
        columns.find((column) => column.presentation?.role === 'primary') ??
        columns[0];
      const cardFact = compactCardFacts(
        columns.filter((column) => column !== primary),
        columnPriority,
      );
      const openLine = view
        ? lineLinks(view, child.definition, data.scope)
        : null;
      const rowOwn = view ? lineRowButtons(view, child.definition, data) : null;
      return `<section class="panel data-panel" data-composition-dataset="${h(child.definition.datasetId)}" data-resolution="${child.status}"><h2>${h(child.definition.label)}</h2>${
        child.status === 'failed'
          ? childFailure(child.error)
          : child.status === 'empty'
            ? compositionMessage('COMPOSITION_CHILD_EMPTY')
            : `<div class="data-table-wrap"><table><thead><tr><th>Select</th>${columns.map((column) => `<th scope="col"${arranged?.marks(column.field) ?? ''}>${h(column.label)}</th>`).join('')}</tr></thead><tbody>${child.rows
                .map((row) => {
                  const url = new URL(data.url, 'http://surface-runtime.local');
                  url.searchParams.set('dataset', child.definition.datasetId);
                  url.searchParams.set('selected', row.record.recordId);
                  url.searchParams.set(
                    `select:${child.definition.datasetId}`,
                    row.record.recordId,
                  );
                  const judged = arranged?.judge(row.record.values);
                  const text = (column: Column) =>
                    `${rowCapture(row, column) ?? arranged?.clip(column.field, h(row.cells[column.columnId] ?? '—')) ?? h(row.cells[column.columnId] ?? '—')}${judged?.cell(column.field) ?? ''}${column === primary ? (judged?.rowWord ?? '') : ''}`;
                  return `<tr data-compact-card="true"${judged?.row ?? ''} data-record-id="${h(row.record.recordId)}"><td data-column-label="Select" data-column-priority="0" data-cell-role="select"${rowOwn ? ' data-row-buttons' : ''}><a href="${h(url.pathname + url.search)}" ${data.selected?.recordId === row.record.recordId ? 'aria-current="true"' : ''}>${data.selected?.recordId === row.record.recordId ? 'Selected' : 'Select'}</a>${rowOwn?.(row.record) ?? ''}${openLine ? ` ${lineLink(openLine(row.record))}` : ''}</td>${columns.map((column, index) => `<td data-column-label="${h(column.label)}"${arranged?.marks(column.field) ?? ''} data-column-priority="${column.presentation?.priority ?? index + 1}"${column === primary ? ' data-cell-role="title"' : cardFact(column)}>${text(column)}</td>`).join('')}</tr>`;
                })
                .join('')}</tbody></table></div>`
      }${renderTotalsUnderRows(surface, data, child)}</section>`;
    })
    .join('');
  // RECORD-PARTS-1: what the engines know that stands after its lists.
  const children =
    datasets +
    (region === 'rail' ? '' : after + renderCompositionWorkLog(data));
  return rail.length > 0
    ? `${children}<section class="panel composition-rail" aria-labelledby="composition-rail-title"><h2 id="composition-rail-title" class="composition-rail__title">${hasRelated ? 'Related' : 'Linked'}</h2>${rail.join('')}</section>`
    : children;
}

/** Move only an already offered, named, read-only record reference into the
 * ordinary Related rail. The subtitle/key facts/explicit placement are not
 * duplicated. A withheld label, failed read, or arranged page never acquires
 * a new link. The same existing navigate action supplies the destination. */
export function relatedReferenceActions(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
): readonly { action: Action; column: Column; name: string }[] {
  if (
    !unarrangedComposition(surface) ||
    data.fieldsFailed ||
    !surface.slots?.some((slot) => slot.slot === 'childTables')
  )
    return [];
  const composition = surface.composition!;
  const header = composition.presentation!.header!;
  const assigned = new Set([
    header.title,
    header.status,
    ...compositionSubtitleIds(surface, data),
    ...compositionFactIds(surface, data),
    ...compositionPlacedIds(surface),
  ]);
  const look = pageLook(surface, data.record);
  const links: { action: Action; column: Column; name: string }[] = [];
  for (const column of ordered(composition.fields)) {
    if (
      !column.reference ||
      assigned.has(column.columnId) ||
      look?.hides('field', column.field)
    )
      continue;
    const name = data.fields.cells[column.columnId];
    if (
      !name ||
      isQuietFigure(name) ||
      name === NAME_NOT_SHOWN ||
      name === NOT_VISIBLE_TO_YOU ||
      name === NOT_SHOWN_FOR_ROLE ||
      name === 'Unavailable' ||
      data.record?.withheldFieldIds?.includes(column.field) ||
      surface.withheldFieldIds?.includes(column.field)
    )
      continue;
    const action = composition.actions.find(
      (candidate) =>
        !candidate.presentation &&
        !candidate.datasetId &&
        !composition.presentation?.progression?.next.some(
          (step) => 'action' in step && step.action === candidate.actionId,
        ) &&
        candidate.navigate?.record.source === 'record' &&
        candidate.navigate.record.field === column.field &&
        !look?.stops(candidate.actionId) &&
        applicable(candidate, data),
    );
    if (
      !action ||
      links.some((link) => link.action.actionId === action.actionId) ||
      // This is an existing ordinary menu/context action, not a new offer.
      !(
        composition.presentation?.progression ||
        composition.presentation?.context ||
        composition.presentation?.recordActions === 'progressive'
      )
    )
      continue;
    links.push({ action, column, name });
  }
  return links.slice(0, 4);
}

export function renderRelatedReferences(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  view: RequestRuntimeView,
): string {
  const links = relatedReferenceActions(surface, data);
  return links.length
    ? `<section class="related-reference-group" data-composition-rail><ul class="related-reference-list">${links
        .map(
          ({ action, column, name }) =>
            `<li><span class="related-reference-label">${h(column.label)}</span><span class="related-reference-name">${h(name)}</span><a class="secondary-action" href="${h(navigateHref(action, data, view))}">${h(action.label)}</a></li>`,
        )
        .join('')}</ul></section>`
    : '';
}

/**
 * The record-level tasks a document offers besides its next step: on a
 * document with a progression they sit in the Record actions menu with its
 * print link (LOOK-1 round 2: no task row and no prose above the lines);
 * elsewhere -- a customer's order defaults -- beside the context they change.
 */
function recordTasksOf(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  nextActionId?: string,
) {
  const related = new Set(
    relatedReferenceActions(surface, data).map(({ action }) => action.actionId),
  );
  return ordered(surface.composition!.actions).filter(
    (value) =>
      !related.has(value.actionId) &&
      !value.presentation &&
      !value.datasetId &&
      applicable(value, data) &&
      nextActionId !== value.actionId,
  );
}

/** A task's button as its page's look has it, or drawn somewhere else. */
const offered = (
  look: ReturnType<typeof pageLook>,
  action: Action,
  html: string,
) => look?.offer(action.actionId, html) ?? html;

/** The document's other tasks, record links without their own context, and print. */
export function renderCompositionMenu(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  view: RequestRuntimeView,
  nextActionId?: string,
): string {
  const presentation = surface.composition!.presentation;
  if (!presentation) return '';
  const tasks = recordTasksOf(surface, data, nextActionId).filter(
    (action) =>
      presentation.progression ||
      (action.navigate &&
        presentation.recordActions === 'progressive' &&
        !presentation.context),
  );
  const printLink = presentation.print
    ? `<a class="secondary-action composition-print" href="${h(compositionPrintHref(data))}">Print ${h(presentation.print.label.toLowerCase())}</a>`
    : '';
  const look = pageLook(surface, data.record);
  return `${tasks.map((action) => offered(look, action, actionLink(action, data, view))).join('')}${printLink}`;
}

/** What a press does to the records that follow, before its yes. */
const followsHtml = (follows: DatesReview['follows']): string =>
  follows
    ? `<section data-follows><p>This also changes records that follow:</p><ul>${follows.sentences.map((line) => `<li>${h(line)}</li>`).join('')}</ul></section>`
    : '';

/** "Tool was exchanged: Unit 1 from … to …, then Unit 2 since …." */
function exchangeNoteHtml(note: ExchangeNote): string {
  const uses = note.uses.map((use) => {
    const name = h(use.title ?? 'one you cannot open');
    return `${use.href ? `<a href="${h(use.href)}">${name}</a>` : name} ${h(use.when)}`;
  });
  return `<p class="composition-booking-notice" data-booking-exchanged>${h(note.lead)} ${uses.join(', then ')}.${note.after ? ` ${h(note.after)}` : ''}</p>`;
}

export function renderCompositionActions(
  surface: CompiledSurfaceDefinition,
  data: CompositionData,
  view: RequestRuntimeView,
  nextActionId?: string,
): string {
  const presentation = surface.composition!.presentation;
  const notices = bookingNotices(
    view,
    surface.composition!,
    data.bookings,
    ownerLabel(surface),
    (fieldId) => recordValue(data.record, fieldId),
    (fieldId) => recordApprovalFieldLabels(view).get(fieldId),
  )
    .map(
      (notice) =>
        `<p role="status" class="composition-booking-notice" data-booking-notice="${h(notice.kind)}">${h(notice.sentence)}</p>`,
    )
    .concat(
      (data.linesOver ?? []).map((one) =>
        linesOverHtml(
          one,
          `“${one.action}” waits until somebody lets these lines through:`,
        ),
      ),
      (data.approvalSteps ?? []).map(({ action, steps }) =>
        approvalStepsHtml(steps, `Who has to say yes before “${action}”:`),
      ),
      (data.billStops ?? []).map(
        (sentence) => `<p role="status" data-bill-stop>${h(sentence)}</p>`,
      ),
    )
    .concat(
      (data.stockBooked ?? []).map(
        (sentence) => `<p role="status" data-stock-booked>${h(sentence)}</p>`,
      ),
    )
    .concat(
      data.clockStop
        ? [`<p role="status" data-clock-stop>${h(data.clockStop)}</p>`]
        : [],
    )
    .concat(
      data.clockAsk
        ? [
            `<div role="status" data-clock-ask><p>${h(data.clockAsk.sentence)}</p><ul>${data.clockAsk.work.map(({ href, name }) => `<li><a href="${h(href)}">${h(name ?? 'One without a name')}</a></li>`).join('')}</ul>${data.clockAsk.more ? '<p>There are more than these.</p>' : ''}</div>`,
          ]
        : [],
    )
    .concat((data.exchanges ?? []).map(exchangeNoteHtml))
    .concat(
      (data.exchangeReasons ?? []).map(
        (one) =>
          `<p class="composition-booking-notice" data-exchange-reason>${h(`${one.role}, ${one.when}: ${one.to} took the place of ${one.from}. Reason: ${one.reason}`)}</p>`,
      ),
    )
    .join('');
  if (presentation) {
    const returnTo = new URL(
      data.url,
      'http://surface-runtime.local',
    ).searchParams.get('returnTo');
    const back = returnTo?.startsWith('/?')
      ? `<a class="composition-back" href="${h(returnTo)}">Back</a>`
      : '';
    const context = presentation.context;
    const actions = ordered(surface.composition!.actions).filter(
      (value) =>
        value.presentation?.placement === 'selection' &&
        data.children.find(
          (child) => child.definition.datasetId === value.datasetId,
        )?.definition.presentation?.selectedActions !== 'row' &&
        applicable(value, data),
    );
    const selection = data.children
      .flatMap((child) => {
        const row = child.rows.find(
          (row) =>
            row.record.recordId ===
            data.selections[child.definition.datasetId]?.recordId,
        );
        const identity = child.definition.columns.find(
          (column) => column.presentation?.role === 'primary',
        );
        return row && identity ? [row.cells[identity.columnId]] : [];
      })
      .join(' · ');
    // A document's other tasks are in its Record actions menu; elsewhere they
    // stay beside the context they change (a customer's order defaults).
    const recordTasks = presentation.progression
      ? []
      : recordTasksOf(surface, data, nextActionId);
    const controls = actions.length
      ? actionLink(actions[0]!, data, view) +
        (actions.length > 1
          ? `<details class="composition-context-overflow"><summary>More actions (${actions.length - 1})</summary>${actions
              .slice(1)
              .map((action) => actionLink(action, data, view))
              .join('')}</details>`
          : '')
      : '';
    const look = pageLook(surface, data.record);
    const taskLinks = (of: readonly Action[]) =>
      of
        .map((action) => offered(look, action, actionLink(action, data, view)))
        .join('');
    // BOOKING-SLOT-UI: a page with neither a progression nor a context (a
    // Customize-built record page) shows its record Tasks as buttons of
    // their own; before, such a Task was offered nowhere but a placed popup.
    const looseTasks =
      !context && !presentation.progression
        ? recordTasks.filter((action) => !action.navigate)
        : [];
    // One of the two is drawn: the tasks beside a context, or on their own.
    const drawn = context ? taskLinks(recordTasks) : taskLinks(looseTasks);
    const loose =
      !context && drawn
        ? `<div class="composition-local-actions composition-record-tasks" aria-label="Record tasks">${drawn}</div>`
        : '';
    const tasks =
      context && drawn
        ? `<div class="composition-local-actions" aria-label="Record tasks">${drawn}</div>`
        : '';
    // GREEN-TAG-1: a page without a context (a Customize-built record page)
    // still offers the moves of its selected line, under the table's name.
    const chosen =
      !context && controls
        ? `<section class="composition-context"><div class="composition-context-heading"><div><h2>${h(actions.map((action) => data.children.find((child) => child.definition.datasetId === action.datasetId)?.definition.label).find(Boolean) ?? '')}</h2>${selection ? `<p>${h(selection)}</p>` : ''}</div><div class="composition-local-actions" aria-label="Selected record actions">${controls}</div></div></section>`
        : '';
    // No prose and no section links: the heading names the context and, when
    // a row is selected, that row (LOOK-1 round 2).
    return `${back}${notices}${linkedStepDoorForms(data, surface.composition!.actions)}${context && (controls || tasks) ? `<section class="composition-context"><div class="composition-context-heading"><div><h2>${h(context.label)}</h2>${selection ? `<p>${h(selection)}</p>` : ''}</div>${controls ? `<div class="composition-local-actions" aria-label="Selected record actions">${controls}</div>` : ''}${tasks}</div></section>` : ''}${chosen}${loose}`;
  }
  const actions = ordered(surface.composition!.actions)
    .filter((action) => applicable(action, data))
    .map((action) => actionLink(action, data, view))
    .join('');
  const returnTo = new URL(
    data.url,
    'http://surface-runtime.local',
  ).searchParams.get('returnTo');
  const back = returnTo?.startsWith('/?')
    ? `<p><a href="${h(returnTo)}">Back</a></p>`
    : '';
  return `<div class="composition-actions">${back}${notices}${linkedStepDoorForms(data, surface.composition!.actions)}${surface.composition!.actions.length ? `<section class="panel command-bar" aria-label="Selected record actions">${actions || compositionMessage('COMPOSITION_SELECTION_REQUIRED')}</section>` : ''}</div>`;
}

type TaskInput = Action['inputs'][number];
/** The record type's name, as the page names it ("Visit"). */
/**
 * A6: the review door for each withheld composed action (see above). A door
 * shows only when the action is applicable on this page (its own conditions
 * and row selection, as `applicable` judges them) and is a single step bound
 * to the page's record; an applicable action that is not gets a sentence.
 */
export function linkedStepDoorForms(
  data: CompositionData,
  actions: readonly Action[],
): string {
  return (data.linkedStepDoors ?? [])
    .map((door) => {
      const action = actions.find(
        (candidate) => candidate.actionId === door.actionId,
      );
      if (
        !action ||
        !applicable(action, {
          ...data,
          offeredActionIds: new Set([action.actionId]),
        })
      )
        return '';
      if (!door.door)
        return `<p data-linked-step-door-note="${h(door.actionId)}">${h(door.sentence)}</p>`;
      if (door.reviewed)
        return `<form method="post" action="${h(data.url)}" data-review-door="${h(door.actionId)}"><input type="hidden" name="operationId" value="${h(door.operationId)}"><input type="hidden" name="recordId" value="${h(data.record.recordId)}"><input type="hidden" name="expectedRevision" value="${h(String(data.record.revision))}"><p>${h(door.sentence)} You review what it will do before you confirm it.</p><button data-action-id="${h(door.operationId)}">Review ${h(door.label)}</button></form>`;
      return `<form method="post" action="${h(data.url)}" data-linked-step-door="${h(door.actionId)}"><input type="hidden" name="operationId" value="${h(door.operationId)}"><input type="hidden" name="recordId" value="${h(data.record.recordId)}"><input type="hidden" name="expectedRevision" value="${h(String(data.record.revision))}"><p>${h(door.label)} also does ${h(door.where ?? 'a step on the record it links to')}; a person reviews and confirms it.</p><button data-action-id="${h(door.operationId)}">Review ${h(door.label)}</button></form>`;
    })
    .join('');
}
const ownerLabel = (surface: CompiledSurfaceDefinition) =>
  surface.label.replace(/\s+(?:detail|form|list)$/iu, '');
/** A record type's name from its record page, for a booking sentence. */
export function resourceLabel(
  view: RequestRuntimeView,
  entityId: string,
): string {
  const page = readCompiledSurfaceManifest(view).surfaces.find(
    (candidate) =>
      candidate.surfaceRole === 'record' &&
      surfaceSourceEntityId(view, candidate) === entityId,
  );
  return page ? ownerLabel(page) : 'unit';
}
/**
 * A record's display name through the entity's own record read (its get
 * query and declared display field), under the viewer's grants; null when
 * the viewer cannot read it or the type declares no display field.
 */
export async function recordDisplayName(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: { readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'> },
  entityId: string,
  recordId: string,
  company: string,
): Promise<string | null> {
  for (const surface of surfaces) {
    let binding: ReturnType<typeof readCompiledSurfaceDataBinding>;
    try {
      binding = readCompiledSurfaceDataBinding(view, surface);
    } catch {
      continue;
    }
    const display = binding.displayFieldId;
    if (
      binding.query.queryType !== 'get' ||
      binding.query.sourceEntityId !== entityId ||
      !display
    )
      continue;
    const scope = binding.query.legalEntityScope;
    try {
      const result = await gateways.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: binding.query.queryId,
        arguments: {
          includeArchived: false,
          recordId,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      });
      const row = result.records[0];
      const value = row
        ? (row.displayValues?.[display] ?? row.values[display])
        : null;
      return typeof value === 'string' && value.trim() !== '' ? value : null;
    } catch {
      return null;
    }
  }
  return null;
}

/** COMPANY-RULES-1: one record through this person's own read of its page. */
export async function readShownRecord(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: { readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'> },
  entityId: string,
  recordId: string,
  company: string,
  /** Links whose record is wanted too. */
  relationTargets: readonly string[] = [],
): Promise<SemanticRecordDto | null> {
  const query = surfaces
    .filter(({ surfaceRole }) => surfaceRole === 'record')
    .flatMap((surface) => {
      try {
        const read = readCompiledSurfaceDataBinding(view, surface).query;
        return read.queryType === 'get' && read.sourceEntityId === entityId
          ? [read]
          : [];
      } catch {
        return [];
      }
    })[0];
  if (!query) return null;
  const scope = query.legalEntityScope;
  return gateways.queryGateway
    .invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        includeArchived: false,
        recordId,
        ...(relationTargets.length && { relationTargets }),
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    })
    .then((result) => result.records[0] ?? null)
    .catch(() => null);
}

/** LINE-HOST-1: the record a line belongs to, by name; null when it cannot
 * be read by this person, and for a record of its own. */
export const lineRecordOf = (
  view: RequestRuntimeView,
  gateways: { readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'> },
  page: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  company: string | null,
): Promise<LineRecord | null> =>
  loadLineRecord(
    view,
    gateways.queryGateway,
    page,
    record,
    company,
    (entityId, recordId) =>
      recordDisplayName(
        view,
        readCompiledSurfaceManifest(view).surfaces,
        gateways,
        entityId,
        recordId,
        company ?? '',
      ),
  ).catch(() => null);

/** ONE-DOOR-1: approval requests with each linked record's name, as read. */
export function nameRecordApprovals(
  view: RequestRuntimeView,
  gateways: { readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'> },
  requests: readonly RecordApprovalRequest[],
): Promise<readonly RecordApprovalRequest[]> {
  return nameApprovalSteps(requests, (entityId, recordId, company) =>
    recordDisplayName(
      view,
      readCompiledSurfaceManifest(view).surfaces,
      gateways,
      entityId,
      recordId,
      company,
    ),
  );
}
/** The same, for a sentence about any linked record type. */
export function recordTypeLabel(
  view: RequestRuntimeView,
  entityId: string,
): string {
  return recordTypeWords(view, entityId) ?? 'linked record';
}
const bookingZone = (data: CompositionData) =>
  data.bookings?.status === 'ready' ? data.bookings.zone : null;

/**
 * The operation field a Task input is bound to by its steps, read from the
 * pinned operation contract. A text input bound to a decimal field takes the
 * shared exact-decimal semantics and that field's bounds; nothing is inferred
 * from the input's label or id.
 */
function boundInputField(
  view: RequestRuntimeView,
  action: Action,
  inputId: string,
): CompiledSurfaceInputField | null {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  for (const step of action.steps)
    for (const binding of step.bindings) {
      if (
        binding.value.source !== 'input' ||
        binding.value.inputId !== inputId ||
        binding.path.length !== 2 ||
        (binding.path[0] !== 'values' && binding.path[0] !== 'patch')
      )
        continue;
      const field = catalog
        .find((operation) => operation.operationId === step.operation.targetId)
        ?.inputContract?.fields.find(
          (candidate) => candidate.fieldId === binding.path[1],
        );
      if (field)
        return {
          fieldId: field.fieldId,
          kind: field.fieldKind,
          bounds: field.bounds,
          required: field.required,
          temporal: field.temporal,
        } as unknown as CompiledSurfaceInputField;
    }
  return null;
}

/**
 * An instant input bound to a UTC date-time field: offered as the explicit-UTC
 * date-and-time picker the draft editor uses, to the second, and sent in the
 * field's own canonical spelling. Any other instant input keeps its text box.
 */
function utcInstantInput(
  view: RequestRuntimeView,
  action: Action,
  input: TaskInput,
): CompiledSurfaceInputField | null {
  if (input.type !== 'instant') return null;
  const bound = boundInputField(view, action, input.inputId);
  return bound?.kind === 'dateTimeFieldType' &&
    bound.temporal?.timezoneSemantics === 'utcInstant'
    ? bound
    : null;
}

/**
 * The picker's value as the bound field stores it -- `2026-09-30T23:59` or
 * `...:59` becomes `2026-09-30T23:59:59.000Z` at millisecond precision -- or
 * null when it is no date and time. The instant is the one shown: UTC.
 */
function canonicalUtcInstant(
  value: string,
  field: CompiledSurfaceInputField,
): string | null {
  const match =
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?Z?$/u.exec(
      value,
    );
  if (!match) return null;
  const fraction = (match[5] ?? '').padEnd(3, '0');
  if (field.temporal?.precision !== 'millisecond' && Number(fraction) !== 0)
    return null;
  const canonical = `${match[1]}T${match[2]}:${match[3]}:${match[4] ?? '00'}${field.temporal?.precision === 'millisecond' ? `.${fraction}` : ''}Z`;
  const parsed = new Date(canonical);
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 19) === canonical.slice(0, 19)
    ? canonical
    : null;
}

/**
 * A derived input's value, read on the server from the row the action
 * selected: the declared column's field, through its declared exact get where
 * the column names one. It is never taken from the submission, so an operator
 * cannot type a unit that disagrees with the selected product.
 */
async function derivedInputValue(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  data: CompositionData,
  column: TaskColumn,
): Promise<string | null> {
  const declared = data.children
    .find((child) => child.definition.datasetId === column.datasetId)
    ?.definition.columns.find((value) => value.columnId === column.columnId);
  const selected = data.selections[column.datasetId];
  if (!declared || !selected) return null;
  const value = recordValue(selected, declared.field);
  if (declared.reference && typeof value === 'string' && value) {
    const result = await query(
      view,
      gateways,
      declared.reference.query.targetId,
      data.scope,
      { recordId: value, includeArchived: false },
      { acceptNamesOnly: true },
    );
    if (
      result.outcome !== 'exact' ||
      result.records.length !== 1 ||
      fieldHidden(result.records[0]!, declared.reference.labelField.targetId)
    )
      return null;
    const derived = labelOf(
      view,
      result.records[0]!,
      declared.reference.labelField.targetId,
    );
    return typeof derived === 'string' && derived ? derived : null;
  }
  return typeof value === 'string' && value ? value : null;
}

/** How a reviewed input reads: a choice by its offered label, anything else as entered. */
function shownInput(input: TaskInput, value: string): string {
  return input.presentation?.kind === 'choice'
    ? (input.presentation.options.find((option) => option.value === value)
        ?.label ?? value)
    : value;
}

/** A choice input's initial value: a stored record value it offers, else its declared default. */
function choiceDefault(input: TaskInput, data: CompositionData | null): string {
  const presentation = input.presentation;
  if (presentation?.kind !== 'choice') return '';
  if (presentation.defaultFrom && data) {
    try {
      const stored = recordValue(data.record, presentation.defaultFrom.field);
      if (
        typeof stored === 'string' &&
        presentation.options.some((option) => option.value === stored)
      )
        return stored;
    } catch {
      /* An unavailable record value is simply no default. */
    }
  }
  return presentation.defaultValue ?? '';
}

/** A reference input's initial choice: the record's stored value, when it is offered. */
function referenceDefault(
  input: TaskInput,
  data: CompositionData | null,
  choices: readonly SemanticRecordDto[],
): string {
  if (!input.defaultFrom || input.defaultFrom.source !== 'record' || !data)
    return '';
  try {
    const stored = recordValue(data.record, input.defaultFrom.field);
    return typeof stored === 'string' &&
      choices.some((choice) => choice.recordId === stored)
      ? stored
      : '';
  } catch {
    /* An unavailable record value is simply no default. */
    return '';
  }
}

type TaskPresentation = NonNullable<
  NonNullable<Action['presentation']>['task']
>;
type TaskColumn = TaskPresentation['summary']['identity'];
interface TaskConfirmationSnapshot {
  readonly identity: string;
  readonly secondary: string | null;
  readonly quantity: string;
  readonly unit: string;
  readonly context: string | null;
}
function taskColumnText(data: CompositionData, reference: TaskColumn): string {
  const child = data.children.find(
    (child) => child.definition.datasetId === reference.datasetId,
  );
  const row = child?.rows.find(
    (row) =>
      row.record.recordId === data.selections[reference.datasetId]?.recordId,
  );
  return row?.cells[reference.columnId] ?? '—';
}
function renderTaskSummary(
  data: CompositionData,
  task: TaskPresentation,
): string {
  const summary = task.summary;
  return `<section class="composition-task-summary" aria-label="Task selection"><strong>${h(taskColumnText(data, summary.identity))}</strong>${summary.secondary ? `<span class="muted">${h(taskColumnText(data, summary.secondary))}</span>` : ''}${summary.context ? `<p>${h(taskColumnText(data, summary.context))}</p>` : ''}${summary.quantity ? `<p><strong>${h(taskColumnText(data, summary.quantity.value))} ${h(taskColumnText(data, summary.quantity.unit))}</strong> ${h(summary.quantity.label)}</p>` : ''}</section>`;
}
function renderTaskConfirmation(
  task: TaskPresentation,
  snapshot: TaskConfirmationSnapshot,
): string {
  return `<section class="composition-task-confirmation" aria-label="Proposed action"><h3>${h(task.confirmation.title)} <strong>${h(snapshot.quantity)} ${h(snapshot.unit)}</strong></h3><p><strong>${h(snapshot.identity)}</strong>${snapshot.secondary ? ` <span class="muted">${h(snapshot.secondary)}</span>` : ''}</p>${snapshot.context ? `<p>${h(snapshot.context)}</p>` : ''}</section>`;
}
/** One run of a step: a step once, or a per-row step once for its row. */
interface TaskRun {
  readonly step: number;
  readonly row: string | null;
}
interface TaskSession {
  action: Action;
  /** ROLE-SHARED-2: for which company a tick presses it, written out. */
  companyLine?: string;
  surfaceId: string;
  data: CompositionData;
  identity: string;
  inputs: Record<string, string>;
  /**
   * What the confirmed steps send: the reviewed inputs, which may bind what
   * a review step resolved (an account token) in place of what was typed.
   * `inputs` keeps the typed values, so "Edit inputs" after a refused
   * confirmation shows what the person entered.
   */
  boundInputs?: Record<string, string>;
  /** The same for the per-row steps, by row. */
  boundRowInputs?: Record<string, Record<string, string>>;
  /**
   * A multi-row Task's rows, frozen with the context when the Task started,
   * in the dataset's order, and what was entered on each (per-row inputs).
   */
  rowIds: readonly string[];
  rowInputs: Record<string, Record<string, string>>;
  results: Record<string, SemanticRecordDto>;
  /**
   * Each row's own read-backs of its per-row steps, read by its later
   * per-row steps only -- a line's reservation, then reserving it.
   */
  rowResults: Record<string, Record<string, SemanticRecordDto>>;
  generated: Record<string, string>;
  /**
   * The runs to make, in order, with one request key each: fixed when a
   * multi-row Task is first confirmed (its included rows expand its per-row
   * steps), at creation otherwise. A retry replays the same runs and keys.
   */
  plan: readonly TaskRun[] | null;
  keys: string[];
  stepInputs: Record<string, ImmutableJsonValue>[];
  next: number;
  confirmed: boolean;
  preparation: number;
  prepared: {
    readonly id: string;
    readonly inputs: Readonly<Record<string, string>>;
    readonly presentation: TaskConfirmationSnapshot | null;
    /** What the review step showed for an input it resolved, by input id. */
    readonly shown: Readonly<Record<string, string>> | null;
    /** UNIT-STOCK-2: the stock a hand-over moves, as shown and confirmed. */
    readonly stock?: StockReview;
    /** UNIT-EXCHANGE-1: what an exchange does, as it was shown. */
    readonly exchange?: readonly string[];
    /** EXCHANGE-ASKS-1: what it does to the records that follow, as read. */
    readonly follows?: DatesReview['follows'];
    /** HIRE-CORRECT-1: what a change of dates does, as it was shown, and
     * whether the record's own dates follow. */
    readonly dates?: DatesReview;
    /** HIRE-CORRECT-1: what a correction of a hand-over or a return does. */
    readonly correction?: CorrectionReview;
    /** BOOKING-TIMES-1: the one instant the booking and its stock take, and
     * the words it was confirmed in. */
    readonly when?: {
      readonly instant: string | null;
      readonly words: string;
      /** PAUSE-RENT-1: until when it did not work, when that was stated. */
      readonly until?: string;
    };
    /** PAUSE-RENT-1: the exchange ends the down time of the one that leaves. */
    readonly endPause?: true;
    /** PAUSE-RENT-1: what an entry of down time does, as it was shown. */
    readonly downTime?: readonly string[];
    /** The rows the plan includes, in order, with their canonical values. */
    readonly rows: readonly string[];
    readonly rowInputs: Readonly<
      Record<string, Readonly<Record<string, string>>>
    >;
    /** What the review binds on each row in place of what was typed. */
    readonly boundRowInputs?: Readonly<
      Record<string, Readonly<Record<string, string>>>
    >;
    /** PRICE-FORMS-2: exactly what the step's own preview showed, if it did. */
    readonly stepShown?: string;
    /** LOT-EXPIRY-1: the lots that come in, as the review listed them. */
    readonly arriving?: readonly ArrivingLotView[];
    /** COUNT-BOOKS-1: what the step's confirmed input carries of it. */
    readonly stepCarries?: Readonly<Record<string, ImmutableJsonValue>>;
    /** CLOSE-LIST-1: what its steps wait for, by the step's action, as it stood
     * when it was reviewed, and what the person goes past with the yes. */
    readonly ready?: Readonly<Record<string, ReadyStanding>>;
    readonly past?: Readonly<Record<string, readonly GonePast[]>>;
    /** CURRENCY-1: what a posting step books at home, by operation and record. */
    readonly worths?: Readonly<Record<string, string>>;
  } | null;
  /** LINES-MOVE-1: the lines and records to choose from, as first read. */
  offers?: TaskInputOffers;
  /** COUNT-ORDER-2: what a refused review offers instead, each with the one
   * request key of its press. */
  ways?: readonly (StepWayOut & { readonly key: string })[];
  /** BOOKING-TIMES-1: when it happened, as typed. */
  when?: { readonly at: string; readonly offset: string };
  /** PAUSE-RENT-1: the same for until when it did not work. */
  until?: { readonly at: string; readonly offset: string };
  /** GOING-OUT-1: the new end a late hand-over asks for, as it was typed. */
  newEnd?: { readonly at: string; readonly offset: string };
  /** PAUSE-RENT-1: whether an exchange leaves the down time open. */
  keepsPause?: boolean;
  receipt: string | null;
  /** PRICED-SUPPLY-1: what the Task's presses returned as they committed. */
  presses?: ImmutableJsonValue[];
  /** NEXT-STEP-1: the presses this process made, for what each of them made;
   * one that another process made is not asked again. */
  made?: {
    readonly operationId: string;
    readonly key: string;
    readonly result: ImmutableJsonValue | null;
    readonly readBack: SemanticRecordDto;
  }[];
  /** Reviewed reference inputs by their labels, for a refusal sentence. */
  labels?: Readonly<Record<string, string>>;
  requestedApproval?: string;
  requestingApproval?: boolean;
  created: number;
  busy: boolean;
  committedWithheld: boolean;
  /** TASKS-SURVIVE-1: its plan and steps are written to the Task journal. */
  journaled?: boolean;
  /** The run whose input was written and whose outcome was not recorded. */
  uncertainRun?: number;
  /** BATCH-249E: names this process's last step-input write (a refusal). */
  attempt?: string;
  /** TASKS-SURVIVE-3: rebuilt from its journal (Finish), not from memory. */
  resumed?: boolean;
}
/** What the Task journal keeps to finish a Task on another process. */
interface TaskJournalFrame {
  readonly url: string;
  readonly scope: string | null;
  readonly inputs: Record<string, string>;
  readonly boundInputs: Record<string, string> | null;
  /** Absent in a frame written before SUPPLIER-RETURN-1: nothing was bound. */
  readonly boundRowInputs?: Record<string, Record<string, string>>;
  readonly labels: Readonly<Record<string, string>> | null;
  readonly rowIds: readonly string[];
  readonly rowInputs: Record<string, Record<string, string>>;
  readonly generated: Record<string, string>;
  readonly plan: readonly TaskRun[];
  readonly keys: readonly string[];
  readonly prepared: TaskSession['prepared'];
  /**
   * TASKS-SURVIVE-3: per run, whether its door writes its receipt under the
   * run's request key in the same transaction as its business write. Only
   * then is "no receipt" read as "nothing happened" (refusal, sweep,
   * Dismiss); any other run with no receipt is unknown.
   */
  readonly receipted: readonly boolean[];
  /**
   * TASKS-SURVIVE-3 (M1): the record, selections and Task rows as they were
   * reviewed and confirmed. Finish binds the remaining steps from these,
   * never from newer values; a door's own check refuses what has moved on.
   */
  readonly reviewed: {
    readonly record: SemanticRecordDto;
    readonly selected: SemanticRecordDto | null;
    readonly selectedDatasetId: string | null;
    readonly selections: Readonly<Record<string, SemanticRecordDto>>;
    readonly rows: Readonly<Record<string, SemanticRecordDto>>;
  };
}

/** The lot or serial number a line of a stock paper names, if any. */
const numberOfRow = (record: SemanticRecordDto | undefined): string | null => {
  const found = Object.entries(record?.values ?? {}).find(([field]) =>
    field.endsWith('_tracking_number'),
  )?.[1];
  return typeof found === 'string' && found ? found : null;
};
/** LOT-TRACE-1: a status of a place refuses nothing (ADR-0069, decision 4). */
const markedPlaceSentence = (place: string) =>
  `${place} is not marked as usable. That alone does not stop anything from leaving; only holding the place does.`;

/** Advisory changes are calculated from current governed stock reads. */
async function stockImpactRows(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  session: TaskSession,
  data: CompositionData,
  inputs: Readonly<Record<string, string>>,
  prepared: TaskSession['prepared'],
): Promise<string> {
  const impacts = session.action.stockImpacts;
  if (!impacts || session.confirmed) return '';
  const planned = new Map<
    string,
    {
      onHand: string;
      reserved: string;
      available: string;
      usable: boolean;
      location: string;
    }
  >();
  const sections: string[] = [];
  /** LOT-TRACE-1: what leaves a place that is marked, and what is held. */
  const marked = new Set<string>();
  const leaving: Parameters<
    NonNullable<StockNumbersGateway['heldGoods']>
  >[2][number][] = [];
  try {
    for (const impact of impacts) {
      const datasetId =
        impact.datasetId ??
        session.action.rows?.datasetId ??
        session.action.datasetId;
      const child = data.children.find(
        (value) => value.definition.datasetId === datasetId,
      );
      const rowIds = impact.datasetId
        ? (child?.rows.map((row) => row.record.recordId) ?? [])
        : session.action.rows
          ? (prepared?.rows ?? session.rowIds)
          : [data.selected?.recordId ?? data.record.recordId];
      for (const rowId of rowIds) {
        const row = child?.rows.find(
          (value) => value.record.recordId === rowId.split('#', 1)[0],
        );
        const context =
          row && datasetId ? withRow(data, datasetId, row.record) : data;
        const values = {
          ...inputs,
          ...(prepared?.rowInputs[rowId] ?? session.rowInputs[rowId] ?? {}),
        };
        const item = resolveValue(impact.item, context, values, {}, {});
        const location = resolveValue(impact.location, context, values, {}, {});
        const quantity = resolveValue(impact.quantity, context, values, {}, {});
        if (
          typeof item !== 'string' ||
          typeof location !== 'string' ||
          !location ||
          typeof quantity !== 'string' ||
          !/^-?\d+(?:\.\d+)?$/u.test(quantity)
        )
          continue;
        const key = JSON.stringify([impact.query.targetId, item, location]);
        let before = planned.get(key);
        if (!before) {
          const fields = impact.fields;
          const filters = [
            { fieldId: fields.item, value: item },
            { fieldId: fields.location, value: location },
          ];
          const result = requireSharedListResult(
            await query(view, gateways, impact.query.targetId, data.scope, {
              includeArchived: false,
              list: {
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                cursor: null,
                matchMode: 'substring',
                pageSize: 2,
                search: '',
                sort: [],
                relationLabels: [],
                fieldFilters: filters,
              },
            }),
          );
          if (
            result.listCoverage.hasMore ||
            result.records.length > 1 ||
            filters.some(
              (filter) =>
                !result.listCoverage.fieldFilters?.some(
                  (echoed) =>
                    echoed.fieldId === filter.fieldId &&
                    echoed.value === filter.value,
                ),
            )
          )
            throw new Error('Stock preview requires one exact stock identity');
          const stock = result.records[0];
          if (
            stock &&
            (recordValue(stock, fields.item) !== item ||
              recordValue(stock, fields.location) !== location)
          )
            throw new Error('Stock identity differs');
          const status = await query(
            view,
            gateways,
            impact.locationStatus.query.targetId,
            data.scope,
            { recordId: location, includeArchived: false },
          );
          const place = status.records[0];
          if (
            status.outcome !== 'exact' ||
            status.records.length !== 1 ||
            place?.recordId !== location
          )
            throw new Error('Location unavailable');
          const figure = (field: string) => {
            const value = stock ? recordValue(stock, field) : '0';
            if (typeof value !== 'string' || !/^-?\d+(?:\.\d+)?$/u.test(value))
              throw new Error('Stock figure unavailable');
            return plainDecimal(value);
          };
          const name = recordValue(place, impact.locationStatus.label);
          before = {
            onHand: figure(fields.onHand),
            reserved: figure(fields.reserved),
            available: figure(fields.available),
            usable:
              recordValue(place, impact.locationStatus.field) ===
              impact.locationStatus.usable,
            location: String(name),
          };
        }
        const delta = (direction: 'increase' | 'decrease' | 'unchanged') =>
          direction === 'unchanged'
            ? '0'
            : direction === 'increase'
              ? quantity
              : quantity.startsWith('-')
                ? quantity.slice(1)
                : `-${quantity}`;
        const onHandDelta = delta(impact.onHand);
        const reservedDelta = delta(impact.reserved);
        const after = {
          ...before,
          onHand: sumDecimals([before.onHand, onHandDelta]),
          reserved: sumDecimals([before.reserved, reservedDelta]),
          available: before.usable
            ? sumDecimals([
                before.available,
                onHandDelta,
                delta(
                  impact.reserved === 'increase'
                    ? 'decrease'
                    : impact.reserved === 'decrease'
                      ? 'increase'
                      : 'unchanged',
                ),
              ])
            : '0',
        };
        planned.set(key, after);
        if (impact.onHand !== 'unchanged' && onHandDelta.startsWith('-')) {
          if (!before.usable) marked.add(before.location);
          leaving.push({
            itemId: item,
            locationId: location,
            number: numberOfRow(row?.record),
          });
        }
        const measures = [
          ['onHand', 'On hand'],
          ['reserved', 'Reserved'],
          ['available', 'Available'],
        ] as const;
        sections.push(
          `<section class="composition-impact-line"><h4>${h(row && child ? rowName(child.definition, row) : session.action.label)} · ${h(before.location)}</h4><dl>${measures.map(([measure, label]) => `<div data-stock-impact="${measure}"><dt>${label}</dt><dd><span data-impact-before>${h(before![measure])}</span> → <strong data-impact-after>${h(after[measure])}</strong></dd></div>`).join('')}</dl></section>`,
        );
      }
    }
  } catch {
    return '<p role="status">Stock impact is unavailable. Refresh the document to try again.</p>';
  }
  const held = data.scope
    ? await gateways.stockNumbers
        ?.heldGoods?.(view as never, data.scope, leaving)
        .catch(() => undefined)
    : undefined;
  const says = [
    ...[...marked].map(markedPlaceSentence),
    ...new Set(
      leaving.flatMap(({ number }, at) =>
        held?.[at]
          ? [
              `${number ?? 'What is taken here'} is ${held[at]}. Only somebody who may hold stock moves it, to where it stays held; it cannot leave in any other way.`,
            ]
          : [],
      ),
    ),
  ];
  return (
    sections.join('') +
      says.map((one) => `<p data-stock-held>${h(one)}</p>`).join('') ||
    '<p>Enter the line details to see stock impact.</p>'
  );
}
/** Every run of the Task has committed and was read back. */
const finished = (session: TaskSession) =>
  session.plan !== null && session.next === session.plan.length;
/** The most rows one multi-row Task confirms at once. */
const MAXIMUM_TASK_ROWS = 200;
// Tokens retain the exact plan and retry inputs. They are not business authority:
// each step still goes through current policy, confirmation and the registered gateway.
const sessions = new Map<string, TaskSession>();
const identity = (view: RequestRuntimeView) =>
  JSON.stringify([
    view.tenantId,
    view.environmentId,
    view.principalId,
    view.release.releaseId,
    view.pointer.fence,
  ]);

/** Defaults are read once as a task opens. A shared input needs one common row value. */
async function applyTaskDefaults(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  session: TaskSession,
): Promise<void> {
  const data = session.data;
  const datasetId = session.action.rows?.datasetId ?? session.action.datasetId;
  const rows = session.action.rows
    ? taskRows(session.action, data).map((row) => row.record)
    : data.selected
      ? [data.selected]
      : [];
  for (const input of session.action.inputs) {
    const from = input.defaultFrom;
    if (from?.source !== 'selected') continue;
    const bound = boundInputField(view, session.action, input.inputId);
    const numeric =
      input.type === 'quantity' ||
      Boolean(bound && DECIMAL_KINDS.includes(bound.kind));
    const defaults = await Promise.all(
      rows.map(async (row) => {
        try {
          let value = recordValue(row, from.field);
          if (from.query && from.valueField && typeof value === 'string') {
            const result = await query(
              view,
              gateways,
              from.query.targetId,
              data.scope,
              { recordId: value, includeArchived: false },
            );
            if (
              result.outcome !== 'exact' ||
              result.records.length !== 1 ||
              result.records[0]?.recordId !== value
            )
              return null;
            value = recordValue(result.records[0], from.valueField.targetId);
          }
          if (
            typeof value !== 'string' ||
            (input.type === 'quantity' && !POSITIVE_DECIMAL.test(value))
          )
            return null;
          return numeric ? canonicalDecimal(value) : value;
        } catch {
          return null;
        }
      }),
    );
    if (input.perRow && datasetId) {
      rows.forEach((row, index) => {
        const value = defaults[index];
        if (value !== null && value !== undefined)
          (session.rowInputs[row.recordId] ??= {})[input.inputId] = value;
      });
      continue;
    }
    const value = defaults[0];
    if (
      value === null ||
      value === undefined ||
      !defaults.every((other) => other === value)
    )
      continue;
    if (input.type === 'reference') {
      const choices = await referenceChoices(
        view,
        gateways,
        data.scope,
        input,
        data.record.recordId,
      ).catch(() => []);
      if (!choices.some((record) => record.recordId === value)) continue;
    }
    session.inputs[input.inputId] = value;
  }
}

/**
 * APP-QUALITY-1: how a page shows the steps of its buttons. A page that says
 * nothing shows them over its record, as the library's own pages do: there the
 * review comes by itself once the boxes are filled, and the record stands
 * where it was when the step is done.
 */
export const taskDialogOf = (surface: CompiledSurfaceDefinition) =>
  surface.composition
    ? (surface.composition.presentation?.task ??
      ({ mode: 'nativeDialog', fallback: 'page' } as const))
    : undefined;

export async function submitCompositionAction(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  requestUrl: string,
  submission: Readonly<Record<string, string>>,
  gateways: CompositionGateways,
  renderTask: (
    html: string,
    data: CompositionData | null,
    statusCode: number,
    outcome?: { readonly inline: boolean; readonly html: string },
  ) => CompositionResponse,
  /** TASKS-SURVIVE-1: the Task token cookies this response sets or clears. */
  effects?: {
    readonly cookies: Map<string, { value: string; maxAge: number }>;
    /** NEXT-STEP-1: the page of a record a press made, by name; null for who
     * may not open it. */
    readonly pageOf?: (made: MadeRecord) => Promise<MadePage | null>;
    /** Where the person goes on, as the company chose for this button. */
    location?: string;
  },
): Promise<CompositionResponse> {
  const track: {
    token?: string;
    session?: TaskSession;
    made?: MadePage;
    pageOf?: (made: MadeRecord) => Promise<MadePage | null>;
  } = { ...(effects?.pageOf && { pageOf: effects.pageOf }) };
  const response = await submitTaskStage(
    view,
    surface,
    requestUrl,
    submission,
    gateways,
    renderTask,
    track,
  );
  const { token, session } = track;
  // What the press had to say is read first; the way on then stands beside it.
  if (
    effects &&
    track.made?.says === false &&
    session &&
    pageLook(surface, session.data.record)?.goesToMade(session.action.actionId)
  )
    effects.location = track.made.href;
  if (effects && token && session) {
    const name = taskCookieName(
      view,
      session.data.record.recordId,
      session.action.actionId,
    );
    if (finished(session)) effects.cookies.set(name, { value: '', maxAge: 0 });
    else if (session.prepared || session.confirmed)
      effects.cookies.set(name, {
        value: token,
        maxAge: TASK_COOKIE_SECONDS,
      });
  }
  return response;
}

/**
 * TASKS-SURVIVE-1: a Task token this process does not hold, for a Task whose
 * journal its starter presents: the Task as it was confirmed, its committed
 * steps' read-backs and the exact inputs written before each step. Null when
 * there is no such journal for this person, page, action and record.
 */
/**
 * BILL-TAKEN-1: the sentence a Task's engine refused with (bill, collect,
 * raise: `SEMANTIC_OPERATION_INPUT_INVALID` in words, plain-refusals.ts).
 * It is thrown inside the step's own transaction, which rolled back, so it is
 * a certain "no". Null for anything else, a message that is only a key
 * included.
 */
function engineRefusalSentence(failure: unknown): string | null {
  if (
    !(failure instanceof Error) ||
    failure.name !== 'Error' ||
    !('code' in failure) ||
    failure.code !== 'SEMANTIC_OPERATION_INPUT_INVALID'
  )
    return null;
  // Only the engine's own words: a key the page has words for stays as it was.
  const words = plainRefusalSentence(failure);
  return words === failure.message.trim() ? words : null;
}

/**
 * CLOSED-WORDS-1: a listed refusal that the database raised by its name
 * (P0001) undid the step that met it: that step wrote nothing.
 */
const raisedByName = (failure: unknown): boolean =>
  failure instanceof Error &&
  (failure as { code?: unknown }).code === 'P0001' &&
  refusalWords(failure)?.certain === true;

/**
 * TASKS-SURVIVE-3 (B1): an answer from the door itself that it refused, as
 * opposed to an error whose outcome is unknown (a lost connection, an
 * executor failure, anything unrecognised). BATCH-249F (R1): an allow-list
 * by meaning: a refusal class is counted only when what it carries is a
 * business or policy "no" decided from committed facts; anything that says
 * "busy", "timed out", "cancelled" or "lost" (`uncertainFailure`) is never a
 * refusal, so the journal stays unknown.
 */
export function typedRefusal(failure: unknown): boolean {
  if (!(failure instanceof Error)) return false;
  if (uncertainFailure(failure)) return false;
  if (
    engineRefusalSentence(failure) ||
    reversalStopsClose(failure) ||
    raisedByName(failure)
  )
    return true;
  if (failure.message === 'The operation was refused.') return true;
  if (
    [
      'ModuleRuntimeInterpreterError',
      'InventoryPostingError',
      'LineStockDraftRefusal',
      'BusinessWriteFenceError',
      'ReceiptCostRefusal',
      'SemanticOperationPolicyDeniedError',
      'SemanticOperationConfirmationRequiredError',
      'SemanticOperationConfirmationStaleError',
      'SemanticOperationConfirmationGrantError',
      'MalformedSemanticOperationRequestError',
      'NoSuchRegisteredOperationError',
      'NoSuchRegisteredCapabilityError',
      'SemanticOperationInvocationContextError',
    ].includes(failure.name)
  )
    return true;
  return (
    bookingCode(failure) !== null ||
    workLogCode(failure) !== null ||
    /^(?:timeClock|worker)\.[A-Za-z]+$/u.test(failure.message)
  );
}

/**
 * BATCH-249E: the plain sentence a refused step's record-page notice gives:
 * a field rule's message, a refusal that carries a plain sentence, or the
 * catalog's sentence with the refusal code. Never a typed value.
 */
function taskRefusalSentence(
  view: RequestRuntimeView,
  operationId: string,
  failure: unknown,
): string {
  const rule = validationRefusalForOperation(view, operationId, failure);
  if (rule) return rule.message;
  const plain = refusalSentence(failure);
  if (plain) return plain;
  const ref = operationMessageRef(failure);
  const message = surfaceMessage(ref.code);
  return message.subject === 'refusalCode' && ref.subject
    ? `${message.sentence} (${ref.subject}).`
    : `${message.sentence}.`;
}

/** RECORD-FOLLOWS-2: what a press on a booking would do to the records that
 * follow, found by the press itself, undone. Null: nothing. */
async function bookingPressFollows(
  view: RequestRuntimeView,
  gateway: Pick<SemanticOperationGateway, 'previewFollows'>,
  mediation: Pick<
    SemanticOperationMediationAuthority,
    'issueInvocation' | 'issueOrdinaryGrant'
  >,
  step: SurfaceComposition['actions'][number]['steps'][number],
  data: Parameters<typeof resolveValue>[1],
  inputs: Readonly<Record<string, string>>,
  /** What the review itself adds to what the person typed. */
  reviewed: Readonly<Record<string, ImmutableJsonValue>>,
): Promise<
  | {
      readonly follows: {
        readonly sentences: readonly string[];
        readonly digest: string;
      };
    }
  | { readonly refusal: string }
  | null
> {
  const input: Record<string, ImmutableJsonValue> = {};
  for (const { path, value } of step.bindings) {
    const found = resolveValue(value, data, inputs, {}, {});
    const bound =
      value.source === 'input' && typeof found === 'string' && found[0] === '{'
        ? (JSON.parse(found) as ImmutableJsonValue)
        : found;
    if (path.length === 1) input[path[0]!] = bound;
    else
      input[path[0]!] = {
        ...(input[path[0]!] as Record<string, ImmutableJsonValue>),
        [path[1]!]: bound,
      };
  }
  input.arguments = {
    ...(input.arguments as Record<string, ImmutableJsonValue>),
    ...reviewed,
  };
  const operationId = step.operation.targetId;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((one) => one.operationId === operationId);
  try {
    const follows = await gateway.previewFollows(
      view as never,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        confirmationGrant:
          operation?.confirmation === 'humanRequired'
            ? mediation.issueOrdinaryGrant(view as never, operationId, input)
            : null,
        idempotencyKey: randomUUID(),
      },
      mediation.issueInvocation(view as never, 'UI', data.scope),
    );
    return follows && { follows };
  } catch (error) {
    // Any other refusal is the confirmation's own, and is said there.
    if (error instanceof RecordFollowsRefusal)
      return { refusal: plainRefusalSentence(error)! };
    return null;
  }
}

/**
 * TASKS-SURVIVE-3 (B1): every door a Task step reaches through the operation
 * gateway writes its receipt under the step's request key in the transaction
 * of its business write (the record lists them), except booking: it answers a
 * new key from an earlier write by its source with no receipt under the new
 * key, and commits holds on a refusal.
 */
function writesReceiptWithBusiness(
  operation: ReturnType<typeof parsePinnedOperationCatalog>[number],
): boolean {
  return !('booking' in operation && operation.booking !== undefined);
}

/**
 * The company a record page's Tasks run in. A record every company shares (an
 * item) has no company of its own: its page carries the company its entry
 * names under the authorization List's operand, as `resolveWorkspaceEntry`
 * reads it, and its Tasks read their company sections there too
 * (CATALOG-EXTRAS).
 */
function taskScope(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  url: URL,
): string | null {
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    surface.dataSourceQueryId,
  );
  const operand =
    definition?.legalEntityScope ??
    (surface.surfaceRole === 'record' && surface.workspace?.entry
      ? registeredSemanticQueryFromPinnedView(
          view,
          surface.workspace.entry.authorizationQueryId,
        )?.legalEntityScope
      : undefined);
  return operand ? url.searchParams.get(operand.operand.parameterId) : null;
}

/**
 * TASKS-SURVIVE-3 (M3): whether this person may edit the record under policy
 * now. BATCH-249B: the general edit of its record type, which is every active
 * update of that type eligible for them in this company -- never the first
 * one in catalog order, which may be a narrow update (a notes-only edit).
 * No update, or any failure, answers no.
 */
export async function mayEditRecord(
  view: RequestRuntimeView,
  gateways: Pick<CompositionGateways, 'operationGateway'>,
  entityId: string,
  scope: string | null,
): Promise<boolean> {
  const updates = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )
    .filter(
      (operation) =>
        operation.lifecycle === 'active' &&
        operation.effect.kind === 'updateRecordEffect' &&
        'entity' in operation.effect &&
        operation.effect.entity.targetId === entityId,
    )
    .map((operation) => operation.operationId);
  if (updates.length === 0) return false;
  try {
    return (
      (await gateways.operationGateway.previewTaskEligibility(
        view,
        updates,
        scope,
      )) === 'eligible'
    );
  } catch {
    return false;
  }
}

async function resumeTask(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  requestUrl: string,
  submission: Readonly<Record<string, string>>,
  token: string,
  gateways: CompositionGateways,
): Promise<{ session: TaskSession } | { refusal: string } | null> {
  const claimed = await gateways
    .taskJournal!.claim(view, token)
    .catch(() => null);
  if (!claimed) return null;
  const url = new URL(requestUrl, 'http://surface-runtime.local');
  if (
    claimed.surfaceId !== surface.surfaceId ||
    claimed.actionId !== submission.compositionAction ||
    claimed.recordId !== url.searchParams.get('record')
  )
    return null;
  if (
    claimed.releaseId !== view.release.releaseId ||
    claimed.fence !== view.pointer.fence
  )
    return {
      refusal:
        '<div role="alert" data-task-journal-refusal><p>The application went live in another version since this task started. The steps done stay done; it is not finished under the new version.</p></div>',
    };
  const declared = surface.composition?.actions.find(
    (candidate) => candidate.actionId === claimed.actionId,
  );
  if (!declared) return null;
  const frame = claimed.frame as unknown as TaskJournalFrame;
  const read = await query(
    view,
    gateways,
    surface.dataSourceQueryId,
    frame.scope,
    recordArguments(view, surface, claimed.recordId),
  );
  const record = read.records[0];
  if (read.outcome !== 'exact' || record?.recordId !== claimed.recordId)
    return null;
  const data = await loadSurfaceComposition(
    view,
    surface,
    record,
    frame.url,
    frame.scope,
    gateways,
  );
  const action = data.ticked?.get(declared.actionId)?.action ?? declared;
  // TASKS-SURVIVE-3 (M1): the steps still to run bind what was reviewed and
  // confirmed, not what the record or its lines say now. A door's own
  // revision and state checks refuse a step whose record has moved on.
  data.record = frame.reviewed.record;
  data.selected = frame.reviewed.selected;
  data.selectedDatasetId = frame.reviewed.selectedDatasetId;
  data.selections = { ...frame.reviewed.selections };
  if (action.rows) {
    const child = data.children.find(
      (candidate) => candidate.definition.datasetId === action.rows!.datasetId,
    );
    if (child) {
      const now = new Map(child.rows.map((row) => [row.record.recordId, row]));
      child.rows = frame.rowIds.flatMap((rowId) => {
        const reviewedRow = frame.reviewed.rows[rowId];
        return reviewedRow
          ? [{ record: reviewedRow, cells: now.get(rowId)?.cells ?? {} }]
          : [];
      });
      child.status = 'ready';
    }
  }
  const results: Record<string, SemanticRecordDto> = {};
  const rowResults: Record<string, Record<string, SemanticRecordDto>> = {};
  // A step's input is not taken from here: the loop writes the input it
  // builds and runs the one the journal returns, which is the input written
  // first, before that step ever ran.
  let uncertainRun: number | undefined;
  for (const step of claimed.steps) {
    if (!step.committed) uncertainRun = step.run;
    const run = frame.plan[step.run];
    if (!step.committed || step.produced === null) continue;
    const stepId = run ? action.steps[run.step]?.stepId : undefined;
    if (!run || !stepId) return null;
    const produced = step.produced as unknown as SemanticRecordDto;
    if (run.row === null) results[stepId] = produced;
    else (rowResults[run.row] ??= {})[stepId] = produced;
  }
  return {
    session: {
      action,
      surfaceId: surface.surfaceId,
      data: forTask(action, data),
      identity: identity(view),
      inputs: { ...frame.inputs },
      ...(frame.boundInputs ? { boundInputs: { ...frame.boundInputs } } : {}),
      ...(frame.boundRowInputs ? { boundRowInputs: frame.boundRowInputs } : {}),
      ...(frame.labels ? { labels: frame.labels } : {}),
      rowIds: Object.freeze([...frame.rowIds]),
      rowInputs: frame.rowInputs,
      results,
      rowResults,
      generated: { ...frame.generated },
      plan: Object.freeze([...frame.plan]),
      keys: [...frame.keys],
      stepInputs: [],
      next: claimed.nextRun,
      ...(uncertainRun === claimed.nextRun ? { uncertainRun } : {}),
      confirmed: true,
      preparation: 0,
      prepared: frame.prepared,
      receipt: null,
      created: performance.now(),
      busy: false,
      committedWithheld: false,
      journaled: true,
      resumed: true,
    },
  };
}

/** What a step preview says, whole, so two of them can be compared. */
const shownStep = (
  preview: NonNullable<
    Awaited<
      ReturnType<CompositionGateways['operationGateway']['previewTaskStep']>
    >
  >,
) => JSON.stringify(preview);

async function submitTaskStage(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  requestUrl: string,
  submission: Readonly<Record<string, string>>,
  gateways: CompositionGateways,
  renderTask: (
    html: string,
    data: CompositionData | null,
    statusCode: number,
    outcome?: { readonly inline: boolean; readonly html: string },
  ) => CompositionResponse,
  track: {
    token?: string;
    session?: TaskSession;
    made?: MadePage;
    readonly pageOf?: (made: MadeRecord) => Promise<MadePage | null>;
  },
  /** COUNT-ORDER-2: what a way out just did, said above what comes next. */
  doneBefore?: string,
): Promise<CompositionResponse> {
  // One reader for this page or press: the check and the page it draws agree.
  const stockNumbers =
    gateways.stockNumbers?.forPage?.() ?? gateways.stockNumbers;
  let renderData: CompositionData | null = null;
  let displayInputs: Record<string, string> = {};
  let displayChoices: Record<string, SemanticRecordDto[]> = {};
  // BOOKING-EDGES-1 (N7): why a record offered to be booked is not free.
  let displayTaken: ReadonlyMap<string, string> | null = null;
  // LOT-TRACE-1: which of them are held: booked all the same, not handed over.
  let displayHeld: ReadonlyMap<string, string> | undefined;
  // The hours a Hold is for: those typed or reviewed, else the record's own.
  const statusWords =
    (entityId: string) =>
    (value: string, fieldId: string): string | null => {
      const options = (
        presentedField(view, fieldId) as {
          options?: readonly { optionId: string; label: string }[];
        } | null
      )?.options;
      return (
        options?.find((option) => option.optionId === value)?.label ??
        (value.includes(':state.') ? stateLabelFromId(value, entityId) : null)
      );
    };
  const freeFor = (
    current: TaskSession,
    data: CompositionData,
    choices: readonly SemanticRecordDto[],
    interval: string,
    atPresent?: Map<string, string>,
    counted?: Parameters<typeof notAvailable>[10],
  ) => {
    const hold = holdInputs(view, current.action);
    if (!hold || !choices.length) return Promise.resolve(null);
    const zone = bookingZone(data);
    const from = current.action.inputs.find(
      (input) => input.inputId === hold.intervalInputId,
    )?.periodFrom;
    return notAvailable(
      view,
      hold.slotId,
      choices.map((choice) => choice.recordId),
      statusWords(choices[0]!.entityId),
      intervalInstants(interval, zone) ??
        (from
          ? recordPeriod(from, (id) => recordValue(data.record, id), zone)
          : null),
      data.scope,
      gateways.queryGateway.invoke.bind(gateways.queryGateway),
      (fieldId) => presentedField(view, fieldId)?.kind === 'textFieldType',
      (entityId) => resourceLabel(view, entityId),
      atPresent,
      counted,
    );
  };
  let displaySuggestions: Readonly<Record<string, readonly string[]>> = {};
  let displayOffers: TaskInputOffers | null = null;
  let impactRows = '';
  // Presentation is reloaded through governed reads at every response boundary.
  // Never refresh the frozen execution context, step inputs, keys or outcomes.
  const taskDocument = async (
    body: () => string,
    inputs = session?.inputs ?? {},
    preparation: TaskSession['prepared'] = null,
    outcome?: () => string,
  ) => {
    const html = () =>
      `${doneBefore ? `<div role="status" data-task-way-done><p>${h(doneBefore)}</p></div>` : ''}${body()}`;
    renderData = null;
    displayInputs = { ...inputs };
    displayChoices = {};
    displayTaken = null;
    displayHeld = undefined;
    if (session) {
      try {
        await readTaskJournalsFirst(
          view,
          surface,
          session.data.record.recordId,
          gateways,
        );
        const result = await query(
          view,
          gateways,
          surface.dataSourceQueryId,
          session.data.scope,
          recordArguments(view, surface, session.data.record.recordId),
        );
        if (
          result.outcome !== 'exact' ||
          result.records.length !== 1 ||
          result.records[0]!.recordId !== session.data.record.recordId
        )
          throw new Error('Task record is unavailable');
        const fresh = await loadSurfaceComposition(
          view,
          surface,
          result.records[0]!,
          session.data.url,
          session.data.scope,
          gateways,
        );
        if (
          fresh.fieldsFailed ||
          fresh.fieldNamesWithheld ||
          (fresh.children.some(
            (child) => child.status === 'failed' || child.namesWithheld,
          ) &&
            !taskRunsWithoutSections(
              session.action,
              parsePinnedOperationCatalog(view.projections.operation.payload),
            )) ||
          Object.entries(session.data.selections).some(
            ([key, selected]) =>
              fresh.selections[key]?.recordId !== selected.recordId,
          )
        )
          throw new Error('Task context is unavailable');
        for (const input of session.action.inputs.filter(
          (input) => input.type === 'reference',
        )) {
          const choices = await referenceChoices(
            view,
            gateways,
            session.data.scope,
            input,
            session.data.record.recordId,
          );
          displayChoices[input.inputId] = choices;
          const hold = holdInputs(view, session.action);
          if (hold?.resourceInputId === input.inputId && !preparation) {
            displayTaken = await freeFor(
              session,
              fresh,
              choices,
              inputs[hold.intervalInputId] ?? '',
            );
            if (choices[0] && session.data.scope)
              displayHeld = await gateways.stockNumbers
                ?.heldUnits?.(
                  view as never,
                  session.data.scope,
                  choices[0].entityId,
                  choices.map(({ recordId }) => recordId),
                )
                .catch(() => undefined);
          }
          if (inputs[input.inputId]) {
            const selected = choices.find(
              (choice) => choice.recordId === inputs[input.inputId],
            );
            if (!selected) throw new Error('Task reference is unavailable');
            displayInputs[input.inputId] = referenceNames(
              view,
              choices,
              input.labelField!.targetId,
            ).get(selected.recordId)!;
          }
        }
        renderData = fresh;
        displaySuggestions =
          (!preparation &&
            !session.confirmed &&
            (await gateways.taskInputReview
              ?.suggestions(view, session.action, session.data.record.recordId)
              .catch(() => null))) ||
          {};
        displayOffers =
          session.offers ??
          ((!preparation &&
            !session.confirmed &&
            (await gateways.taskInputReview
              ?.offers?.(view, session.action, session.data.record.recordId)
              .catch(() => null))) ||
            null);
        const defaults = { ...inputs };
        for (const input of session.action.inputs)
          if (!(input.inputId in defaults) && input.type === 'reference')
            defaults[input.inputId] = referenceDefault(
              input,
              fresh,
              displayChoices[input.inputId] ?? [],
            );
        impactRows = await stockImpactRows(
          view,
          gateways,
          session,
          fresh,
          defaults,
          preparation,
        );
      } catch {
        // Receipts are gateway-issued recovery information, never cached business DTOs.
        const code = session.committedWithheld
          ? 'COMPOSITION_COMMITTED_WITHHELD'
          : finished(session)
            ? 'COMPOSITION_COMPLETE'
            : session.confirmed
              ? 'COMPOSITION_UNCERTAIN'
              : 'COMPOSITION_TASK_UNAVAILABLE';
        return renderTask(
          `<section class="panel" data-composition-task>${compositionMessage(code, 'status')}${session.receipt ? `<pre>${h(session.receipt)}</pre>` : ''}</section>`,
          null,
          session.receipt ? 200 : 422,
        );
      }
    }
    if (preparation && session?.prepared !== preparation)
      return renderTask(
        compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        renderData,
        422,
      );
    const popup = surface.popupActions?.find(
      (p) => p.revision.actionId === session?.action.actionId,
    );
    const dialogPolicy = popup ? { fallback: 'page' } : taskDialogOf(surface);
    const taskPolicy = session?.action.presentation?.task;
    const mainReferences = taskPolicy
      ? [
          taskPolicy.summary.identity,
          taskPolicy.summary.secondary,
          taskPolicy.summary.context,
          taskPolicy.summary.quantity?.value,
          taskPolicy.summary.quantity?.unit,
          taskPolicy.confirmation.unit,
          taskPolicy.confirmation.context?.source === 'column'
            ? taskPolicy.confirmation.context
            : undefined,
        ].filter((value): value is TaskColumn => Boolean(value))
      : [];
    const selection =
      renderData?.children
        .flatMap((child) => {
          const selected = renderData?.selections[child.definition.datasetId];
          const row = child.rows.find(
            (row) => row.record.recordId === selected?.recordId,
          );
          return row
            ? [
                `<section><h3>${h(child.definition.label)}</h3><dl class="record-fields">${ordered(
                  child.definition.columns,
                )
                  .filter((column) =>
                    taskPolicy
                      ? !mainReferences.some(
                          (reference) =>
                            reference.datasetId ===
                              child.definition.datasetId &&
                            reference.columnId === column.columnId,
                        )
                      : !dialogPolicy ||
                        ['primary', 'secondary', 'quantity'].includes(
                          column.presentation?.role ?? '',
                        ),
                  )
                  .map(
                    (column) =>
                      `<div><dt>${h(column.label)}</dt><dd>${h(row.cells[column.columnId] ?? '—')}</dd></div>`,
                  )
                  .join('')}</dl></section>`,
              ]
            : [];
        })
        .join('') ?? '';
    if (dialogPolicy && renderData && session) {
      const header = surface.composition?.presentation?.header;
      const phase = session.committedWithheld
        ? 'recovery'
        : finished(session)
          ? 'result'
          : session.confirmed
            ? 'recovery'
            : session.prepared && submission.taskStage !== 'edit'
              ? 'review'
              : 'entry';
      const display = readCompiledSurfaceDataBinding(
        view,
        surface,
      ).displayFieldId;
      const title =
        (header
          ? renderData.fields.cells[header.title]
          : display &&
            String(labelOf(view, renderData.record, display) ?? '')) ||
        surface.label;
      const context = (header?.subtitle ?? [])
        .map((id) => renderData!.fields.cells[id])
        .filter(Boolean)
        .join(' · ');
      return renderTask(
        `<section class="composition-task-resume" data-task-resume hidden><div><strong>${h(taskLabel(session.action, renderData))}</strong><span>What was already done stays done.</span></div><button type="button" data-task-open>${phase === 'result' || phase === 'recovery' ? 'See what was done' : 'Go on with it'}</button><a href="${h(renderData.url)}">Read the page again</a></section><dialog open id="composition-task" class="composition-task-dialog" data-composition-task data-task-fallback="${h(dialogPolicy.fallback)}" data-task-phase="${phase}" aria-labelledby="composition-task-heading"><header class="composition-task-header"><div><p>${h(title)}${context ? ` · ${h(context)}` : ''}</p><h2 id="composition-task-heading" data-task-heading tabindex="-1"${phase === 'entry' ? '' : ' data-task-initial-focus'}>${h(taskLabel(session.action, renderData))}</h2><span class="muted">${phase === 'entry' ? 'Fill in' : phase === 'review' ? 'Check and confirm' : phase === 'result' ? 'Done' : 'What was done so far'}</span></div><button type="button" class="secondary-action" data-task-close hidden aria-label="Close task">×</button></header><div class="composition-task-body">${taskTransportError}${session.companyLine ?? ''}${popup && phase === 'entry' && !session.companyLine ? renderPopupFillButton(view, surface, popup, renderData.record.recordId) : ''}${taskPolicy && phase === 'entry' ? renderTaskSummary(renderData, taskPolicy) : ''}${!taskPolicy && selection ? `<section class="composition-task-context" aria-label="Current selection">${selection}</section>` : ''}${html()}${taskPolicy && selection ? `<details class="composition-task-support"><summary>Supporting details</summary>${selection}</details>` : ''}</div></dialog>`,
        renderData,
        200,
        outcome ? { inline: true, html: outcome() } : undefined,
      );
    }
    return renderTask(
      `<section class="panel" data-composition-task>${session ? `<h1>${h(taskLabel(session.action, renderData))}</h1>${session.companyLine ?? ''}` : ''}${taskPolicy && renderData && !session?.prepared ? renderTaskSummary(renderData, taskPolicy) : ''}<div class="composition-task-layout"><div>${html()}${taskPolicy && selection ? `<details class="composition-task-support"><summary>Supporting details</summary>${selection}</details>` : ''}</div>${!taskPolicy && selection ? `<section class="composition-task-context"><h2>Current selection</h2>${selection}</section>` : ''}</div></section>`,
      renderData,
      renderData ? 200 : 422,
    );
  };
  const now = performance.now();
  for (const [key, session] of sessions)
    if (!session.busy && now - session.created > 3_600_000)
      sessions.delete(key);
  let token = submission.taskToken;
  let session = token ? sessions.get(token) : undefined;
  // Direct apply still starts from a form the server issued to this actor.
  if (!token && submission.taskStage === 'apply')
    return taskDocument(() =>
      compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
    );
  // TASKS-SURVIVE-1: Finish presents the token of the browser that reviewed
  // the Task; without it nothing is claimed.
  if (!token && submission.taskStage === 'finish')
    return taskDocument(
      () =>
        '<div role="alert" data-task-journal-refusal><p>This task can be finished only by the person who started it, in the browser where they reviewed it.</p></div>',
    );
  // TASKS-SURVIVE-3 (M3): Dismiss, from the record page's unfinished-task
  // box: a review that lists what was done and what never will be, then the
  // dismissal itself. It needs no token: the starter is known by the signed-in
  // person, anyone else by the permission to edit the record.
  if (
    (submission.taskStage === 'dismiss' ||
      submission.taskStage === 'dismissConfirm') &&
    gateways.taskJournal
  ) {
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const recordId = url.searchParams.get('record');
    const scope = taskScope(view, surface, url);
    const read = recordId
      ? await query(
          view,
          gateways,
          surface.dataSourceQueryId,
          scope,
          recordArguments(view, surface, recordId),
        )
      : null;
    const record = read?.records[0];
    const say = (sentence: string) =>
      taskDocument(
        () =>
          `<div role="alert" data-task-journal-refusal><p>${h(sentence)}</p></div><p><a href="${h(url.pathname + url.search)}">Back to the record</a></p>`,
      );
    if (!read || read.outcome !== 'exact' || record?.recordId !== recordId)
      return taskDocument(() =>
        compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
      );
    const journal = (
      await gateways.taskJournal.onRecord(view, recordId).catch(() => null)
    )?.find(
      (candidate) =>
        candidate.journalId === submission.taskJournal &&
        candidate.actionId === submission.compositionAction,
    );
    if (!journal) return say('This task is no longer unfinished.');
    // BATCH-249B (P2): a Task touched in the last two minutes may still be
    // running; the database refuses its Dismiss too.
    const running = () =>
      say(
        `${journal.label} is still running. Nothing was dismissed; if it does not finish, try again in a few minutes.`,
      );
    const mayEdit = journal.startedByMe
      ? false
      : await mayEditRecord(view, gateways, record.entityId, scope);
    if (!journal.startedByMe && !mayEdit)
      return say(
        'Only the person who started this task, or someone who may edit this record, can dismiss it.',
      );
    const list = (labels: readonly string[]) =>
      labels.length ? labels.map((label) => h(label)).join(', ') : 'none';
    const back = `<p><a href="${h(url.pathname + url.search)}">Back to the record</a></p>`;
    if (journal.running) return running();
    if (submission.taskStage === 'dismiss') {
      const done = journal.runLabels.slice(0, journal.nextRun);
      const remaining = journal.runLabels.slice(journal.nextRun);
      const who = journal.startedByMe
        ? 'you'
        : (journal.starterName ?? 'another person');
      const startedIn = (await gateways.pressTold?.zoneOf(view, scope)) ?? null;
      return taskDocument(
        () =>
          `<section data-task-dismiss-review><h2>${h(`Dismiss ${journal.label}?`)}</h2><p>Started by ${h(who)} at ${h(companyMomentWords(journal.startedAt.toISOString(), startedIn))}.</p><p>Done, and staying done (nothing is undone): ${list(done)}.</p><p>Will never be done: ${list(journal.uncertain ? remaining.slice(1) : remaining)}.</p>${journal.uncertain ? `<p>${h(remaining[0] ?? '')} may already be done: dismissing checks it by its receipt first and lists it where it belongs.</p>` : ''}<p>What was typed for this task is erased. Its steps cannot be finished afterwards.</p><form method="post" action="${h(url.pathname + url.search)}"><input type="hidden" name="compositionAction" value="${h(journal.actionId)}"><input type="hidden" name="taskJournal" value="${h(journal.journalId)}"><button name="taskStage" value="dismissConfirm">Dismiss task</button></form></section>${back}`,
      );
    }
    const dismissed = await gateways.taskJournal
      .dismiss(
        view,
        journal.journalId,
        mayEdit,
        (await gateways.viewer?.displayName(view as never).catch(() => null)) ??
          null,
      )
      .catch((error: unknown) =>
        error instanceof Error &&
        'reason' in error &&
        error.reason === 'running'
          ? ('running' as const)
          : undefined,
      );
    if (dismissed === 'running') return running();
    if (dismissed === undefined)
      return say(
        'The task could not be dismissed. Nothing changed; try again.',
      );
    if (dismissed === null) return say('This task is no longer unfinished.');
    return taskDocument(
      () =>
        `<section role="status" data-task-dismissed><p><strong>${h(dismissed.label)}</strong> was dismissed.</p><p>Done: ${list(dismissed.done)}.</p><p>Never done: ${list(dismissed.never)}.</p>${dismissed.unknown.length ? `<p>Could not be checked, so it may have been done: ${list(dismissed.unknown)}.</p>` : ''}</section>${back}`,
    );
  }
  // TASKS-SURVIVE-3 (M5): the stored journal wins over this process's memory
  // on Finish: a session another server advanced is claimed again from it.
  if (
    token &&
    session &&
    !session.busy &&
    submission.taskStage === 'finish' &&
    gateways.taskJournal &&
    session.journaled
  ) {
    sessions.delete(token);
    session = undefined;
  }
  // A confirmed Task this process does not hold (a restart, another server):
  // its journal, presented with its token by the person who started it.
  if (token && !session && gateways.taskJournal) {
    const resumed = await resumeTask(
      view,
      surface,
      requestUrl,
      submission,
      token,
      gateways,
    );
    if (resumed && 'refusal' in resumed)
      return taskDocument(() => resumed.refusal);
    if (resumed) {
      session = resumed.session;
      sessions.set(token, session);
    }
  }
  if (
    token &&
    (!session ||
      session.identity !== identity(view) ||
      session.surfaceId !== surface.surfaceId ||
      session.action.actionId !== submission.compositionAction ||
      (surface.popupActions?.some(
        (p) => p.revision.actionId === session?.action.actionId,
      ) &&
        session.data.url !==
          new URL(requestUrl, 'http://surface-runtime.local').pathname +
            new URL(requestUrl, 'http://surface-runtime.local').search) ||
      new URL(requestUrl, 'http://surface-runtime.local').searchParams.get(
        'record',
      ) !== session.data.record.recordId)
  ) {
    session = undefined;
    return taskDocument(() =>
      compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
    );
  }
  if (!session) {
    if (sessions.size >= 500)
      return taskDocument(() =>
        compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
      );
    const declared = surface.composition!.actions.find(
      (candidate) => candidate.actionId === submission.compositionAction,
    );
    const url = new URL(requestUrl, 'http://surface-runtime.local');
    const scope = taskScope(view, surface, url);
    const result = await query(
      view,
      gateways,
      surface.dataSourceQueryId,
      scope,
      recordArguments(view, surface, url.searchParams.get('record')),
    );
    if (!declared || !result.records[0])
      return taskDocument(() =>
        compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
      );
    const data = await loadSurfaceComposition(
      view,
      surface,
      result.records[0],
      requestUrl,
      scope,
      gateways,
    );
    const ticked = data.ticked?.get(declared.actionId);
    const forCompany = ticked && taskForCompany(ticked);
    const action = forCompany?.action ?? declared;
    const popup = surface.popupActions?.find(
      (p) => p.revision.actionId === action.actionId,
    );
    if (
      (popup &&
        !(
          await availablePopups(
            view,
            [popup],
            data.record,
            scope,
            gateways.operationGateway,
            compositionValueResolver(data),
            data.ticked,
          )
        ).length) ||
      !applicable(action, data) ||
      !action.steps.length
    ) {
      // Only to somebody who may do it: no words about steps to anyone else.
      const step =
        (await gateways.operationGateway
          .previewTaskEligibility(
            view,
            action.steps.map((step) => step.operation.targetId),
            scope,
          )
          .catch(() => null)) === 'eligible'
          ? await stockStepRefusal(
              view,
              surface,
              data.record,
              action,
              scope,
              gateways,
            )
          : null;
      return taskDocument(() =>
        step
          ? `<div role="alert" data-stock-step-refusal><p>${h(step)} Nothing was changed.</p></div><p><a href="${h(url.pathname + url.search)}">Back to the record</a></p>`
          : compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
      );
    }
    // TASKS-SURVIVE-3 (B1, M2): no new Task while one started on this record
    // and action is unfinished; the record page offers its Finish or Dismiss.
    if (gateways.taskJournal) {
      const journals = await gateways.taskJournal
        .onRecord(view, data.record.recordId)
        .catch(() => null);
      if (!journals)
        return taskDocument(
          () =>
            '<div role="alert" data-task-journal-refusal><p>Unfinished tasks on this record could not be checked, so this task was not started. Try again.</p></div>',
        );
      // BATCH-249E: a refused Task never blocks. The starter's own is
      // dismissed by starting again (the same audit line as Dismiss; what
      // was typed is erased); another person's stays for them or an editor.
      // Should its Dismiss fail (a Finish elsewhere has it running again),
      // it blocks as a running one does. BATCH-249F: the database dismisses
      // it only if it holds it refused when the dismissal locks it.
      const mine = journals.filter(
        (journal) =>
          journal.actionId === action.actionId &&
          journal.refusedReason != null &&
          journal.startedByMe,
      );
      const name = mine.length
        ? ((await gateways.viewer
            ?.displayName(view as never)
            .catch(() => null)) ?? null)
        : null;
      const dismissed = new Set<string>();
      for (const journal of mine)
        if (
          await gateways.taskJournal
            .dismiss(view, journal.journalId, false, name, true)
            .then(
              (result) => result !== null,
              () => false,
            )
        )
          dismissed.add(journal.journalId);
      const started = journals.find(
        (journal) =>
          journal.actionId === action.actionId &&
          journal.started &&
          !dismissed.has(journal.journalId) &&
          !(journal.refusedReason != null && !journal.startedByMe),
      );
      if (started)
        return taskDocument(
          () =>
            `<div role="alert" data-task-journal-refusal><p>${h(started.label)} was started on this record by ${h(started.startedByMe ? 'you' : (started.starterName ?? 'another person'))} and did not finish. Finish it or dismiss it from the record page first.</p></div><p><a href="${h(data.url)}">Back to the record</a></p>`,
        );
    }
    token = randomBytes(32).toString('base64url');
    session = {
      action,
      surfaceId: surface.surfaceId,
      data: forTask(action, data),
      identity: identity(view),
      inputs: {},
      rowIds: Object.freeze(
        taskRows(action, data).map((row) => row.record.recordId),
      ),
      // Each row starts with what is still open (LOOK-1 round 3, ruling):
      // the declared fill, applied as the Task opens; nothing is filled on
      // a guess.
      rowInputs: prefilledRows(action, data),
      results: {},
      rowResults: {},
      generated: {},
      // A multi-row Task's runs depend on the rows it confirms.
      plan: action.rows
        ? null
        : Object.freeze(action.steps.map((_, step) => ({ step, row: null }))),
      keys: action.rows ? [] : action.steps.map(() => randomUUID()),
      stepInputs: [],
      next: 0,
      confirmed: false,
      preparation: 0,
      prepared: null,
      receipt: null,
      created: now,
      busy: false,
      committedWithheld: false,
      ...(forCompany?.companyLine && { companyLine: forCompany.companyLine }),
    };
    await applyTaskDefaults(view, gateways, session);
    // TAKE-QUANTITY-1: one box per line that is still owed stock.
    const boxes =
      (await offerFoundCosts(
        view,
        gateways.operationGateway,
        action,
        scope,
        data.record,
      )) ??
      (await offerShareBoxes(
        view,
        gateways.unbilledLines,
        action,
        scope,
        data.record,
      )) ??
      (await offerTakeQuantities(
        view,
        gateways,
        action,
        scope,
        data.record,
        // RETURN-PART-2: the places this person may read, for goods set aside.
        (queryId, labelFieldId) =>
          referenceChoices(
            view,
            gateways,
            scope,
            {
              query: { targetId: queryId },
              labelField: { targetId: labelFieldId },
            } as Action['inputs'][number],
            data.record.recordId,
          ),
        stockNumbers,
      ));
    // LINES-MOVE-1: the lines to tick and the records they can go to.
    const moving = boxes
      ? null
      : await offerMoveLines(
          view,
          gateways.operationGateway,
          action,
          scope,
          data.record,
        );
    const asked = moving ?? boxes;
    if (asked) {
      session.action = asked.action;
      session.inputs = asked.inputs;
    }
    if (moving?.offers) session.offers = moving.offers;
    sessions.set(token, session);
  }
  const current = session;
  if (token) track.token = token;
  track.session = current;
  const popup = surface.popupActions?.find(
    (p) => p.revision.actionId === current.action.actionId,
  );
  // Re-read the actual record before advancing an open pop-up. The invocation
  // still carries the revision seen on open and checks it inside the write.
  if (popup && submission.taskToken && !current.confirmed) {
    const fresh = await query(
      view,
      gateways,
      surface.dataSourceQueryId,
      current.data.scope,
      recordArguments(view, surface, current.data.record.recordId),
    );
    const record = fresh.records[0];
    if (
      fresh.outcome !== 'exact' ||
      !record ||
      record.recordId !== current.data.record.recordId ||
      record.revision !== current.data.record.revision ||
      !(
        await availablePopups(
          view,
          [popup],
          record,
          current.data.scope,
          gateways.operationGateway,
          compositionValueResolver(current.data),
          current.data.ticked,
        )
      ).length
    ) {
      sessions.delete(token!);
      return renderTask(
        compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        null,
        422,
      );
    }
  }
  const boundSources =
    popup?.task?.steps[0]?.bindings.filter(
      (b) =>
        b.path.length === 2 &&
        ['arguments', 'patch', 'values'].includes(b.path[0]!) &&
        (b.value.source === 'record' || b.value.source === 'literal'),
    ) ?? [];
  const sourcesReview = () =>
    boundSources
      .map(
        (b) =>
          `<div><dt>${h(b.path.at(-1)!)} · ${b.value.source === 'record' ? 'Record field ' + h(b.value.field) : 'Fixed value'}</dt><dd>${h(text(resolveValue(b.value, current.data, {}, {}, {})))}</dd></div>`,
      )
      .join('');
  const direct =
    !boundSources.length && taskCanApplyDirectly(view, current.action);
  const taskOperationId = current.action.steps[0]?.operation.targetId;
  const approvalOperation =
    gateways.recordApprovals &&
    current.action.steps.length === 1 &&
    !current.action.rows
      ? parsePinnedOperationCatalog(view.projections.operation.payload).find(
          (operation) =>
            operation.lifecycle === 'active' &&
            ((operation.operationId === taskOperationId &&
              approvedMoveOf(operation) !== undefined) ||
              ('changeApproval' in operation &&
                operation.changeApproval !== undefined &&
                (operation.operationId === taskOperationId ||
                  operation.changeApproval.writer?.operationId ===
                    taskOperationId))),
        )
      : undefined;
  const apply =
    submission.taskStage === 'apply' && direct && !current.confirmed;
  const url = current.data.url;
  const back = `<p><a data-task-back href="${h(url)}">${popup ? 'Cancel' : 'Back'}</a></p>`;
  // A multi-row Task: its rows as they were when it started, the inputs asked
  // once per row and those the operator types (a derived one is read).
  const taskRowsDeclared = current.action.rows;
  const rowsDataset = taskRowsDeclared
    ? current.data.children.find(
        (child) => child.definition.datasetId === taskRowsDeclared.datasetId,
      )
    : undefined;
  // LOT-SERIAL-2: a row that names several lot or serial numbers is worked
  // through once for each, as `<row>#1`, `<row>#2`: the same row every time.
  const frozenRow = (rowId: string) =>
    rowsDataset?.rows.find(
      (row) => row.record.recordId === rowId.split('#', 1)[0],
    );
  const needless = needlessInputs(view, current.action);
  const headerInputs = current.action.inputs.filter((input) => !input.perRow);
  // One that is not asked is still sent, as left empty.
  const askedInputs = headerInputs.filter(
    ({ inputId }) => inputId !== needless.into,
  );
  const perRowInputs = ordered(current.action.inputs).filter(
    (input) => input.perRow,
  );
  const typedPerRow = perRowInputs.filter(
    (input) => input.presentation?.kind !== 'derived',
  );
  // A row's declared open-quantity control decides whether it is included.
  // Auxiliary defaults, such as ordered cost, must not keep an empty line in.
  const quantitySelectors = typedPerRow.filter(
    (input) => input.perRow?.fillFrom,
  );
  const inclusionInputs = quantitySelectors.length
    ? quantitySelectors
    : typedPerRow.filter(
        (input) => input.presentation?.kind !== 'stockNumbers',
      );
  const numbersInput = perRowInputs.find(
    (input) => input.presentation?.kind === 'stockNumbers',
  );
  const numbersPlan =
    numbersInput?.presentation?.kind === 'stockNumbers'
      ? numbersInput.presentation
      : null;
  /** A value the numbers read of their row: its item, or the place. */
  const numbersValue = (
    value: Value,
    row: Row,
    inputs: Readonly<Record<string, string>>,
  ): string | null => {
    try {
      const read = resolveValue(
        value,
        withRow(current.data, taskRowsDeclared!.datasetId, row.record),
        inputs,
        {},
        {},
      );
      return typeof read === 'string' && read ? read : null;
    } catch {
      return null;
    }
  };
  /** How each row's item is followed, and what is free where it leaves from. */
  /**
   * The one number a Task on a single line takes (no rows): its item, how it
   * is followed, and what is free at the place when it is chosen.
   */
  const loadOneNumber = async (
    input: Action['inputs'][number],
    inputs: Readonly<Record<string, string>>,
  ): Promise<NumbersOf> => {
    const none: NumbersOf = { mode: 'none', onHand: null };
    const plan = input.presentation;
    if (plan?.kind !== 'stockNumbers' || !stockNumbers) return none;
    const read = (value: Value) => {
      try {
        const found = resolveValue(value, current.data, inputs, {}, {});
        return typeof found === 'string' && found ? found : null;
      } catch {
        return null;
      }
    };
    const itemId = read(plan.item);
    if (!itemId) return none;
    const mode =
      (
        await stockNumbers.modes(view as never, current.data.scope, [itemId])
      ).get(itemId.toLowerCase()) ?? 'none';
    if (mode === 'none' || !plan.location) return { mode, onHand: null };
    const locationId = read(plan.location);
    return {
      mode,
      onHand:
        locationId && current.data.scope
          ? await stockNumbers.onHand(view as never, {
              company: current.data.scope,
              itemId,
              locationId,
              asked: namedNumbers(inputs[input.inputId] ?? ''),
            })
          : NO_NUMBERS_HERE,
    };
  };
  const loadNumbers = async (
    inputs: Readonly<Record<string, string>>,
    entered: Readonly<Record<string, Readonly<Record<string, string>>>>,
  ) => {
    const byRow = new Map<string, NumbersOf>();
    if (!numbersPlan) return byRow;
    const items = new Map(
      current.rowIds.flatMap((rowId) => {
        const row = frozenRow(rowId);
        const item = row && numbersValue(numbersPlan.item, row, inputs);
        return row && item ? [[rowId, { row, item }] as const] : [];
      }),
    );
    if (!items.size || !stockNumbers) return byRow;
    const modes = await stockNumbers.modes(view as never, current.data.scope, [
      ...new Set([...items.values()].map(({ item }) => item)),
    ]);
    for (const [rowId, { row, item }] of items) {
      const mode = modes.get(item.toLowerCase()) ?? 'none';
      const place = numbersPlan.location
        ? numbersValue(numbersPlan.location, row, inputs)
        : null;
      byRow.set(rowId, {
        mode,
        onHand:
          mode === 'none' || !numbersPlan.location
            ? null
            : place && current.data.scope
              ? await stockNumbers.onHand(view as never, {
                  company: current.data.scope,
                  itemId: item,
                  locationId: place,
                  asked: namedNumbers(
                    entered[rowId]?.[numbersInput!.inputId] ?? '',
                  ),
                })
              : NO_NUMBERS_HERE,
      });
    }
    return byRow;
  };
  /** LOT-EXPIRY-1: the lots typed because they come in, each with its item. */
  const typedArrivals = (
    rowIds: readonly string[],
    rowsPrepared: Readonly<Record<string, Readonly<Record<string, string>>>>,
    inputs: Readonly<Record<string, string>>,
  ) => {
    const lots: { itemId: string; lot: string }[] = [];
    if (numbersInput && numbersPlan && !numbersPlan.location)
      for (const rowId of rowIds) {
        const row = frozenRow(rowId);
        const lot = rowsPrepared[rowId]?.[numbersInput.inputId];
        const itemId = row && numbersValue(numbersPlan.item, row, inputs);
        if (lot && itemId) lots.push({ itemId, lot });
      }
    for (const input of headerInputs) {
      const plan = input.presentation;
      const lot = inputs[input.inputId];
      if (plan?.kind !== 'stockNumbers' || plan.location || !lot) continue;
      const itemId = resolveValue(plan.item, current.data, inputs, {}, {});
      if (typeof itemId === 'string' && itemId) lots.push({ itemId, lot });
    }
    return lots;
  };
  const rowField = (inputId: string, rowId: string) => `${inputId}@${rowId}`;
  // A Task that fills its rows from one declared column (what is still
  // open) shows that column as its figure; the rest of the line's figures
  // stay for readers but out of the grid's way, as does a derived per-row
  // value (LOOK-1 round 4: Item · Open · Receive · Unit cost).
  const fillColumns = new Set<string>(
    current.action.inputs.flatMap((input) =>
      input.perRow?.fillFrom ? [input.perRow.fillFrom.columnId] : [],
    ),
  );
  const figureClass = (column: { columnId: string }) =>
    fillColumns.size > 0 && !fillColumns.has(column.columnId)
      ? ' composition-task-context'
      : '';
  const rowColumns = () => {
    const columns = rowsDataset ? ordered(rowsDataset.definition.columns) : [];
    return {
      primary:
        columns.find((column) => column.presentation?.role === 'primary') ??
        columns[0],
      secondary: columns.filter(
        (column) => column.presentation?.role === 'secondary',
      ),
      quantities: columns.filter(
        (column) => column.presentation?.role === 'quantity',
      ),
    };
  };
  /** Each row's typed per-row values, as submitted (trimmed). */
  const enteredRows = () =>
    Object.fromEntries(
      current.rowIds.map((rowId) => [
        rowId,
        Object.fromEntries(
          typedPerRow.map((input) => [
            input.inputId,
            input.presentation?.kind === 'stockNumbers'
              ? submittedNumbers(rowField(input.inputId, rowId), submission)
              : (submission[rowField(input.inputId, rowId)] ?? '').trim(),
          ]),
        ),
      ]),
    ) as Record<string, Record<string, string>>;
  // Rows the reviewed plan includes, with what each run will write. After the
  // work is done the figures read before it (Received 0) are no longer true,
  // so the result shows only what was written (LOOP-1).
  const previewRows = (figures = true) => {
    const prepared = current.prepared;
    if (!taskRowsDeclared || !prepared || !rowsDataset) return '';
    const { primary } = rowColumns();
    const quantities = figures ? rowColumns().quantities : [];
    const cardFact = compactCardFacts<Column | (typeof perRowInputs)[number]>(
      [...quantities.filter((column) => !figureClass(column)), ...perRowInputs],
      (column) =>
        'columnId' in column ? columnPriority(column) : column.orderKey,
    );
    return `<div class="data-table-wrap composition-task-rows-review"><table><caption>${h(`${rowsDataset.definition.label} (${String(prepared.rows.length)})`)}</caption><thead><tr><th scope="col">${h(primary?.label ?? '')}</th>${quantities.map((column) => `<th scope="col" class="composition-quantity${figureClass(column)}">${h(column.label)}</th>`).join('')}${perRowInputs.map((input) => `<th scope="col"${input.presentation?.kind === 'derived' ? ' class="composition-task-derived"' : ''}>${h(input.label)}</th>`).join('')}</tr></thead><tbody>${prepared.rows
      .map((rowId) => {
        const row = frozenRow(rowId);
        return `<tr data-compact-card="true" data-task-row="${h(rowId)}"><td data-cell-role="primary" data-column-label="${h(primary?.label ?? '')}"><strong>${h(row ? rowName(rowsDataset.definition, row) : '—')}</strong></td>${quantities.map((column) => `<td data-cell-role="quantity" class="${figureClass(column).trim()}" data-column-label="${h(column.label)}"${cardFact(column)}>${h(row?.cells[column.columnId] ?? '—')}</td>`).join('')}${perRowInputs.map((input) => `<td data-column-label="${h(input.label)}"${cardFact(input)}>${h(prepared.rowInputs[rowId]?.[input.inputId] || '—')}</td>`).join('')}</tr>`;
      })
      .join('')}</tbody></table></div>`;
  };
  // BOOKING-EDGES-1 (N3): hours other than the record's own are compared.
  const periodReview = () =>
    headerInputs
      .map((input) =>
        periodCompared(
          input.periodFrom,
          (fieldId) => recordValue(current.data.record, fieldId),
          current.inputs[input.inputId] ?? '',
          bookingZone(current.data),
          ownerLabel(surface),
        ),
      )
      .filter((words) => words !== null)
      .map(
        (words) =>
          `<p class="composition-task-booking" data-task-period-differs>${h(words)}</p>`,
      )
      .join('');
  // CLOCK-FIX-1: Add time states times of the company's wall clock.
  const stating = statesTime(view, current.action);
  const statedZone = current.data.timeEntries?.zone;
  const previewInputs = (figures = true) =>
    current.action.presentation?.task && current.prepared?.presentation
      ? renderTaskConfirmation(
          current.action.presentation.task,
          current.prepared.presentation,
        )
      : `${reviewedBooking && 'unit' in reviewedBooking ? `<p class="composition-task-booking" data-task-booking><strong>${h(reviewedBooking.unit)}</strong> · ${h(reviewedBooking.hours)} · ${h(reviewedBooking.held)}</p>` : ''}${current.prepared?.when ? `<p class="composition-task-booking" data-task-when>${h(current.prepared.when.words)}</p>` : ''}${(current.prepared?.downTime ?? []).map((line) => `<p class="composition-task-booking" data-task-down-time>${h(line)}</p>`).join('')}${(current.prepared?.exchange ?? []).map((line) => `<p class="composition-task-booking" data-task-exchange>${h(line)}</p>`).join('')}${(current.prepared?.dates?.lines ?? []).map((line) => `<p class="composition-task-booking" data-task-dates>${h(line)}</p>`).join('')}${followsHtml(current.prepared?.dates?.follows ?? current.prepared?.follows)}${(current.prepared?.correction?.lines ?? []).map((line) => `<p class="composition-task-booking" data-task-correction>${h(line)}</p>`).join('')}${(current.prepared?.stock?.lines ?? []).map((line) => `<p class="composition-task-booking" data-task-stock>${h(line)}</p>`).join('')}${periodReview()}<dl class="composition-reviewed-inputs">${sourcesReview()}${askedInputs
          .filter((input) => input.inputId !== move?.inputId)
          .map(
            (input) =>
              `<div><dt>${h(input.label)}</dt><dd${current.prepared?.shown?.[input.inputId] !== undefined ? ' data-task-reviewed' : ''}>${h(current.prepared?.shown?.[input.inputId] ?? (input.type === 'interval' ? shownInterval(current.inputs[input.inputId] ?? '', bookingZone(current.data)) : stating && input.type === 'instant' ? (displayInputs[input.inputId] ?? '').replace('T', ' ') : shownInput(input, displayInputs[input.inputId] ?? '')))}</dd></div>`,
          )
          .join('')}</dl>${previewRows(figures)}`;
  const confirmLabel = () => {
    const declared =
      current.action.presentation?.task?.confirmation.confirmLabel;
    if (declared) return declared;
    const quantities = perRowInputs.filter(
      (input) => input.type === 'quantity',
    );
    if (
      taskRowsDeclared?.fillLabel &&
      quantities.length === 1 &&
      current.prepared
    ) {
      const quantity = quantities[0]!;
      return `${taskLabel(current.action, current.data)} ${plainDecimal(sumDecimals(current.prepared.rows.map((row) => current.prepared!.rowInputs[row]![quantity.inputId]!)))}`;
    }
    // A button that is itself called "Confirm …" is not said twice.
    const named = taskLabel(current.action, current.data);
    return /^confirm\b/iu.test(named) ? named : `Confirm ${named}`;
  };
  /** CLOSE-LIST-1: what is still open before a step, with the boxes for why. */
  const readyOf = () =>
    Object.entries(current.prepared?.ready ?? {}).map(
      ([operationId, standing]) => ({ operationId, standing }),
    );
  const readyOpen = (typed: Readonly<Record<string, string | undefined>>) =>
    readyOf()
      .map(({ operationId, standing }) =>
        readyBeforeHtml(
          standing,
          gonePastOf(typed),
          readyListHref(
            view,
            operationId,
            current.data.scope ?? current.data.record.recordId,
          ),
        ),
      )
      .join('');
  const readyStops = () =>
    readyOf().some(({ standing }) =>
      holdingBack(standing, []).some(({ mayPass }) => !mayPass),
    );
  const requestApprovalButton = approvalOperation
    ? '<button name="taskStage" value="requestApproval">Request approval</button>'
    : '';
  const hidden = `<input type="hidden" name="taskToken" value="${h(token!)}"><input type="hidden" name="compositionAction" value="${h(current.action.actionId)}">`;
  if (current.busy)
    return taskDocument(
      () => `${compositionMessage('COMPOSITION_BUSY', 'status')}${back}`,
    );
  if (current.committedWithheld)
    return taskDocument(
      () =>
        `${compositionMessage('COMPOSITION_COMMITTED_WITHHELD', 'status')}${back}`,
    );
  if (submission.taskStage === 'apply' && !direct)
    return taskDocument(() =>
      compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
    );
  if (stating && submission.taskStage === 'confirm' && !current.confirmed) {
    // The hours are the company's wall clock: another zone since the person
    // looked would store other hours than they confirm.
    const { zone } = await loadCorrections(
      view,
      current.data.record,
      current.data.scope,
      gateways,
    );
    if (zone !== statedZone) {
      current.prepared = null;
      return taskDocument(
        () =>
          `<div role="alert" data-time-zone-changed><p>${h(`The company’s time zone is ${zone ?? 'not set'} now. Nothing was recorded. Open Add time again and look at the times.`)}</p></div>${back}`,
      );
    }
  }
  let error = '';
  // Problems with the entered values, named beside each input.
  const fieldErrors = new Map<string, string>();
  // T1: an interval's entered wall times and any offsets it asks for.
  const intervalEntries: Record<string, IntervalEntry> = {};
  const intervalOffsets: Record<
    string,
    { readonly start?: readonly number[]; readonly end?: readonly number[] }
  > = {};
  // BOOKING-EDGES-1 (N7): the chosen record is not free for these hours.
  let notFree = '';
  // KIND-COUNT-1: how many of the kind are free for these hours.
  let freeOfKind = '';
  // More than that is asked for: said first, also where a Hold needs no yes.
  let shortOfKind = false;
  // GREEN-TAG-1: a stage the owner wants noticed, on what is booked.
  let caution: string | null = null;
  // T6: a booking refusal of step 1 that returns to the entry step.
  let bookingNotice = '';
  // BOOKING-TIMES-1: a hand-over or return may say when it happened.
  const move = statableMove(
    current.action,
    firstStepBooking(view, current.action),
    actionBookingState(current.data.bookings, current.action),
  );
  let whenProblem = '';
  let untilProblem = '';
  let newEndProblem = '';
  const pauseTask = pauseTaskOf(
    current.action,
    firstStepBooking(view, current.action),
  );
  /** PAUSE-RENT-1: the pauses this Task is about, as the page read them. */
  const pausesOf = () => {
    const slot = actionBookingSlot(current.action);
    return slot && current.data.bookings?.status === 'ready'
      ? current.data.bookings.pauses?.get(slot)
      : undefined;
  };
  /** The unit a booking sentence names: the booking's, or the one chosen. */
  const bookingUnitWords = (slot: string) => {
    // An exchange is refused because of the other unit, so it is named.
    const other = exchangedFor(current.action, current.inputs);
    if (other !== null)
      return (
        Object.entries(current.labels ?? {}).find(
          ([inputId]) => current.inputs[inputId] === other,
        )?.[1] || 'The other one'
      );
    try {
      return String(bookingValue(current.data.bookings, slot, 'resource'));
    } catch {
      const chosen = current.action.inputs.find(
        (input) => input.type === 'reference',
      );
      return (chosen && current.labels?.[chosen.inputId]) || 'The unit';
    }
  };
  /** The sentence for Hold, Change hours and Hand over, or null. */
  const warnOfHours = (
    entered: Readonly<Record<string, string>>,
    statedAt: string | null,
    /** The record's own dates that this very press changes. */
    dated: Readonly<Record<string, ImmutableJsonValue>> = {},
  ): string | null => {
    const operation = (
      parsePinnedOperationCatalog(view.projections.operation.payload).find(
        (candidate) =>
          candidate.operationId === current.action.steps[0]?.operation.targetId,
      ) as { booking?: { operation?: string } } | undefined
    )?.booking?.operation;
    const slot = actionBookingSlot(current.action);
    if (!slot || !['hold', 'changeInterval', 'start'].includes(operation ?? ''))
      return null;
    const bookings = current.data.bookings;
    const zone = bookingZone(current.data);
    const moment = (civil: string, offset?: number) => {
      const read = zone ? resolveTypedEntry(civil, zone, offset) : null;
      return read?.status === 'resolved' ? Date.parse(read.instant) : null;
    };
    const agreedEnd =
      bookings?.status === 'ready'
        ? bookings.slots.get(slot)?.agreed.end
        : null;
    const typed = current.action.inputs.find((i) => i.type === 'interval');
    const interval = typed ? intervalValue(entered[typed.inputId] ?? '') : null;
    const start =
      operation === 'start'
        ? Date.parse(statedAt ?? new Date().toISOString())
        : interval && moment(interval.start, interval.startOffsetSeconds);
    const end =
      operation === 'start'
        ? agreedEnd
          ? Date.parse(agreedEnd)
          : null
        : interval && moment(interval.end, interval.endOffsetSeconds);
    return start === null
      ? null
      : hoursNotBillable(
          view,
          {
            ...current.data.record,
            values: { ...current.data.record.values, ...dated },
          },
          slot,
          { start, end },
          operation === 'hold',
        );
  };
  // §3.2.5-6: Confirm/Cancel show the booking they act on, pinned at review.
  const reviewSlot = current.action.steps[0]?.bindings.some(
    (b) => b.value.source === 'booking' && b.value.field === 'bookingId',
  )
    ? actionBookingSlot(current.action)
    : null;
  const reviewedBooking = reviewSlot
    ? bookingReview(
        current.data.bookings,
        reviewSlot,
        slotBinding(view, reviewSlot)?.resourceEntity
          ? resourceLabel(view, slotBinding(view, reviewSlot)!.resourceEntity)
          : 'unit',
        (
          parsePinnedOperationCatalog(view.projections.operation.payload).find(
            (candidate) =>
              candidate.operationId ===
              current.action.steps[0]?.operation.targetId,
          ) as { booking?: { operation?: string } } | undefined
        )?.booking?.operation,
      )
    : null;
  // Problems with a row's entered values, keyed by the row's own input.
  const rowErrors = new Map<string, string>();
  let rowsError = '';
  let applyPrepared = false;
  // NEW-BESIDE-1: back from the small form of a linked type: the form as it
  // was typed, with nothing checked and nothing reviewed yet.
  if (submission.taskStage === 'draw' && !current.confirmed) {
    ++current.preparation;
    current.prepared = null;
    current.inputs = Object.fromEntries(
      headerInputs.flatMap((input) =>
        input.presentation?.kind === 'derived' || input.type === 'interval'
          ? []
          : [[input.inputId, submittedInput(submission, input.inputId)]],
      ),
    );
    for (const input of headerInputs)
      if (input.type === 'interval')
        intervalEntries[input.inputId] = intervalEntry(
          input.inputId,
          submission,
        );
    if (taskRowsDeclared) current.rowInputs = enteredRows();
  }
  if (
    submission.taskStage === 'fill' &&
    taskRowsDeclared?.fillLabel &&
    !current.confirmed
  ) {
    // Fill each row from its declared column -- what is still open -- and keep
    // everything else as entered. A row whose figure is not stated stays as it
    // was: nothing is filled on a guess.
    ++current.preparation;
    current.prepared = null;
    current.inputs = Object.fromEntries(
      headerInputs
        .filter((input) => input.presentation?.kind !== 'derived')
        .map((input) => [
          input.inputId,
          (submission[input.inputId] ?? '').trim(),
        ]),
    );
    current.rowInputs = enteredRows();
    for (const rowId of current.rowIds)
      for (const input of typedPerRow) {
        const fill = input.perRow?.fillFrom;
        const column = fill
          ? rowsDataset?.definition.columns.find(
              (value) => value.columnId === fill.columnId,
            )
          : undefined;
        const row = frozenRow(rowId);
        if (!column || !row) continue;
        let value: ImmutableJsonValue = null;
        try {
          value = recordValue(row.record, column.field);
        } catch {
          /* An unstated figure fills nothing. */
        }
        if (typeof value === 'string' && POSITIVE_DECIMAL.test(value))
          current.rowInputs[rowId]![input.inputId] = value;
      }
  }
  /** An earlier try's outcome is not known: the same request can be retried. */
  const uncertain = () =>
    taskDocument(
      () =>
        `${compositionMessage('COMPOSITION_UNCERTAIN', 'alert')}${previewInputs()}<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button name="taskStage" value="retry">Retry same request</button></form>${back}`,
    );
  // The step of a one-step Task on this record alone, worked out by its own
  // executor (RENTAL-FORMS-1); null when it cannot say.
  const previewStep = async (retryOf?: string) => {
    const [only, ...others] = current.action.steps;
    return only &&
      !others.length &&
      (asksOnlyFoundCosts(current.action) ||
        takesBack(view, only.operation.targetId) ||
        movesLines(view, only.operation.targetId)) &&
      current.data.scope
      ? gateways.operationGateway
          .previewTaskStep(view, only.operation.targetId, {
            recordId: current.data.record.recordId,
            expectedRevision: current.data.record.revision,
            company: current.data.scope,
            ...(retryOf !== undefined && { retryOf }),
            ...(current.action.inputs.length && {
              answers:
                moveLinesAnswers(current.action, current.inputs) ??
                foundCostAnswers(current.inputs),
            }),
          })
          .catch((error: unknown) => {
            // A retry that cannot be looked into stays a retry.
            if (retryOf !== undefined) throw error;
            return {
              kind: 'refused' as const,
              message: 'This could not be worked out. Try again.',
            };
          })
      : null;
  };
  /** COUNT-ORDER-2: a button for each way out of a refused review. */
  const waysOut = () =>
    (current.ways ?? [])
      .map(
        (way, index) =>
          `<form class="composition-task-footer" method="post" action="${h(url)}" data-task-way>${hidden}<input type="hidden" name="taskWay" value="${String(index)}"><button name="taskStage" value="way">${h(way.label)}</button></form>`,
      )
      .join('');
  if (submission.taskStage === 'way') {
    const way = current.ways?.[Number(submission.taskWay)];
    if (!way || current.confirmed)
      return taskDocument(() =>
        compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
      );
    if (current.busy)
      return taskDocument(
        () => `${compositionMessage('COMPOSITION_BUSY', 'status')}${back}`,
      );
    current.busy = true;
    try {
      const done = await gateways.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: way.operationId,
          input: way.input,
          confirmationGrant: null,
          idempotencyKey: way.key,
        },
        gateways.operationMediation.issueInvocation(
          view,
          'UI',
          current.data.scope,
        ),
      );
      if (done.outcome !== 'succeeded')
        throw new Error('The operation was refused.');
    } catch (failure) {
      const listed = refusalWords(failure);
      const words =
        stockDifferenceRefusal(failure) ??
        (listed?.certain
          ? listed.sentence
          : typedRefusal(failure)
            ? 'This was refused, perhaps because you may not do it any more. Nothing was changed. Open it again to see how the record stands.'
            : null);
      // Not known whether it was done: the same press asks for its receipt.
      return taskDocument(
        () =>
          `<div role="alert" data-plain-refusal><p>${h(words ?? 'It is not known whether this was done. Press it again: it is never done twice.')}</p></div>${words ? '' : waysOut()}${back}`,
      );
    } finally {
      current.busy = false;
    }
    // Then the same review once more, on the record as it is now.
    sessions.delete(token!);
    return submitTaskStage(
      view,
      surface,
      requestUrl,
      { compositionAction: current.action.actionId, taskStage: 'prepare' },
      gateways,
      renderTask,
      track,
      way.done,
    );
  }
  // PRICE-FORMS-2: a price published after the review changes what the step
  // does. The first confirmation works it out again; when it is not what the
  // person was shown, nothing runs and the new figures are reviewed instead.
  // A retry is asked again too, unless the first try did commit: then it
  // replays what was confirmed.
  let reviewAgain = false;
  if (
    (submission.taskStage === 'confirm' ||
      submission.taskStage === 'requestApproval') &&
    !current.confirmed &&
    current.prepared?.stepShown !== undefined &&
    submission.preparedId === current.prepared.id
  ) {
    const reviewed = current.prepared;
    const again = await previewStep();
    reviewAgain =
      !current.confirmed &&
      current.prepared === reviewed &&
      (!again || shownStep(again) !== reviewed.stepShown);
    // The same page confirmed twice at once: the other press is running.
    if (current.busy)
      return taskDocument(
        () => `${compositionMessage('COMPOSITION_BUSY', 'status')}${back}`,
      );
  } else if (
    submission.taskStage === 'retry' &&
    current.confirmed &&
    !current.requestingApproval &&
    current.next === 0 &&
    current.prepared?.stepShown !== undefined
  ) {
    const reviewed = current.prepared;
    // Held while it is worked out: a second press waits as for a running one.
    current.busy = true;
    try {
      const again = await previewStep(current.keys[0]);
      reviewAgain = !!again && shownStep(again) !== reviewed.stepShown;
    } catch {
      return uncertain();
    } finally {
      current.busy = false;
    }
    if (reviewAgain) {
      // The first try did nothing, so the Task is before its review again.
      current.confirmed = false;
      current.keys = current.keys.map(() => randomUUID());
      current.stepInputs = [];
    }
  }
  if (
    (submission.taskStage === 'prepare' && !current.confirmed) ||
    apply ||
    reviewAgain
  ) {
    const generation = ++current.preparation;
    current.prepared = null;
    const collected: Record<string, string> = {};
    for (const input of headerInputs) {
      if (input.inputId === move?.inputId) continue;
      const presentation = input.presentation;
      let value = submittedInput(submission, input.inputId);
      if (presentation?.kind === 'derived') {
        // Read on the server from the selected row; the submission is ignored.
        value =
          (await derivedInputValue(
            view,
            gateways,
            current.data,
            presentation.column,
          ).catch(() => null)) ?? '';
        if (!value)
          fieldErrors.set(
            input.inputId,
            'Not available for the selected line.',
          );
      } else if (input.type === 'interval') {
        // T1: wall times in the business calendar; a repeated time asks
        // which offset and is never resolved here silently (S6).
        const entry = intervalEntry(input.inputId, submission);
        intervalEntries[input.inputId] = entry;
        const outcome = resolveInterval(entry, bookingZone(current.data));
        value = '';
        if (outcome.kind === 'value')
          value = keptEnds(input, outcome.value, current.data.bookings);
        else if (outcome.kind === 'problem') {
          fieldErrors.set(input.inputId, outcome.problem);
          intervalOffsets[input.inputId] = outcome.offsets;
        }
      } else if (!admitsChoice(input, value)) {
        fieldErrors.set(input.inputId, 'Choose one of the offered values.');
        value = '';
      } else if (value && input.type === 'text') {
        const bound = boundInputField(view, current.action, input.inputId);
        if (bound && DECIMAL_KINDS.includes(bound.kind)) {
          const problem = decimalProblem(value, bound);
          if (problem) fieldErrors.set(input.inputId, problem);
          else value = canonicalDecimal(value) ?? value;
        }
      } else if (value && input.type === 'instant') {
        const bound = utcInstantInput(view, current.action, input);
        if (bound) {
          const canonical = canonicalUtcInstant(value, bound);
          if (canonical === null)
            fieldErrors.set(input.inputId, 'Enter a date and time.');
          else value = canonical;
        } else if (stating) {
          value = value.slice(0, 16);
          if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(value))
            fieldErrors.set(input.inputId, 'Enter a date and time.');
        }
      }
      if (
        input.type === 'quantity' &&
        value &&
        !POSITIVE_DECIMAL.test(value) &&
        !admitsZero(current.action, input.inputId, value)
      )
        fieldErrors.set(input.inputId, 'Enter a positive exact quantity.');
      if (input.required && !value && !fieldErrors.has(input.inputId))
        fieldErrors.set(input.inputId, 'Required.');
      collected[input.inputId] = value;
    }
    // After every other input, so the place and the quantity are known.
    for (const input of headerInputs) {
      if (input.presentation?.kind !== 'stockNumbers') continue;
      const { mode, onHand } = await loadOneNumber(input, collected);
      const read = readNumbers(
        collected[input.inputId]!,
        mode,
        canonicalDecimal(collected[input.presentation.quantity] ?? '') ?? '0',
      );
      const problem =
        'problem' in read
          ? read.problem
          : read.entries.length > 1
            ? 'Choose one number here.'
            : onHand === 'withheld'
              ? NUMBERS_WITHHELD
              : onHand && numbersNotFree(read.entries, onHand);
      if (problem) fieldErrors.set(input.inputId, problem);
      else if ('entries' in read)
        collected[input.inputId] = read.entries[0]?.number ?? '';
    }
    let statedAt: string | null = null;
    let statedUntil: string | null = null;
    // GOING-OUT-1: its booked end has passed, so the hand-over asks for a new
    // one; not where it left inside its hours and is only written down now.
    let laterInterval: string | null = null;
    const passed = endPassed(
      view,
      current.action,
      current.data.bookings,
      Date.now(),
    );
    if (move) {
      const typed = (name: string) => (submission[name] ?? '').trim();
      current.when = { at: typed(WHEN_AT), offset: typed(WHEN_OFFSET) };
      const outcome = resolveWhen(
        current.when.at,
        current.when.offset,
        bookingZone(current.data),
      );
      if (outcome.kind === 'value') statedAt = outcome.instant;
      else if (outcome.kind === 'problem') whenProblem = outcome.problem;
      // HIRE-CORRECT-1: the moment is what this Task is for.
      if (move.inputId) {
        if (outcome.kind === 'empty') whenProblem = 'Enter when it really was.';
        collected[move.inputId] = statedAt ?? '';
      }
      if (move.operation === 'swap' && openPause(pausesOf()))
        current.keepsPause = typed(END_PAUSE) === 'no';
      if (
        move.operation === 'stop' ||
        move.operation === 'goOn' ||
        move.operation === 'collected'
      ) {
        const problem =
          whenProblem === '' &&
          pauseProblem(
            move.operation,
            pausesOf(),
            { from: statedAt, until: null },
            bookingZone(current.data),
          );
        if (problem) whenProblem = problem.sentence;
      }
      if (move.operation === 'return' && whenProblem === '')
        whenProblem =
          returnProblem(pausesOf(), statedAt, bookingZone(current.data)) ?? '';
      if (move.operation === 'pause') {
        current.until = { at: typed(UNTIL_AT), offset: typed(UNTIL_OFFSET) };
        const until = resolveWhen(
          current.until.at,
          current.until.offset,
          bookingZone(current.data),
        );
        if (until.kind === 'value') statedUntil = until.instant;
        else if (until.kind === 'problem') untilProblem = until.problem;
        if (!whenProblem && !untilProblem) {
          const problem = pauseProblem(
            move.operation,
            pausesOf(),
            { from: statedAt, until: statedUntil },
            bookingZone(current.data),
          );
          if (problem?.at === 'from') whenProblem = problem.sentence;
          else if (problem) untilProblem = problem.sentence;
        }
      }
      // Said before the engine does: a time already past needs its note.
      if (
        !move.inputId &&
        statedAt &&
        !collected[move.noteInputId] &&
        Date.parse(statedAt) < Date.now()
      )
        fieldErrors.set(move.noteInputId, LATE_RECORD_NOTE);
    }
    // Without quantity selectors, preserve the ordinary all-empty-row rule.
    // Without inputs to type, every row is included.
    const includedRows: string[] = [];
    const preparedRows: Record<string, Record<string, string>> = {};
    if (taskRowsDeclared) {
      const entered = enteredRows();
      const numbers = await loadNumbers(collected, entered);
      // SHOP-STOCK-1: two lines never take the same goods of one lot.
      const sharedLots = new SharedLots();
      for (const rowId of current.rowIds) {
        const row = frozenRow(rowId);
        const values = entered[rowId]!;
        if (
          !row ||
          (inclusionInputs.length &&
            inclusionInputs.every((input) => !values[input.inputId]))
        )
          continue;
        const canonical: Record<string, string> = {};
        for (const input of perRowInputs) {
          const key = rowField(input.inputId, rowId);
          const presentation = input.presentation;
          let value = values[input.inputId] ?? '';
          if (presentation?.kind === 'derived') {
            // Read on the server from this row; never from the submission.
            value =
              (await derivedInputValue(
                view,
                gateways,
                withRow(current.data, taskRowsDeclared.datasetId, row.record),
                presentation.column,
              ).catch(() => null)) ?? '';
            if (!value) rowErrors.set(key, 'Not available for this line.');
          } else if (value && input.type === 'text') {
            const bound = boundInputField(view, current.action, input.inputId);
            if (bound && DECIMAL_KINDS.includes(bound.kind)) {
              const problem = decimalProblem(value, bound);
              if (problem) rowErrors.set(key, problem);
              else value = canonicalDecimal(value) ?? value;
            }
          }
          if (
            input.type === 'quantity' &&
            value &&
            !POSITIVE_DECIMAL.test(value)
          )
            rowErrors.set(key, 'Enter a positive exact quantity.');
          if (input.required && !value && !rowErrors.has(key))
            rowErrors.set(key, 'Required.');
          canonical[input.inputId] = value;
        }
        let entries: readonly StockNumberEntry[] = [];
        if (numbersInput && numbersPlan) {
          const { mode, onHand } = numbers.get(rowId) ?? {
            mode: 'none' as const,
            onHand: null,
          };
          // NUMBERS-MANY-1: a series that cannot be counted is said first.
          const typed = typedNumbers(
            rowField(numbersInput.inputId, rowId),
            submission,
          );
          const read =
            'problem' in typed
              ? typed
              : readNumbers(
                  values[numbersInput.inputId] ?? '',
                  mode,
                  canonicalDecimal(canonical[numbersPlan.quantity] ?? '') ??
                    '0',
                );
          // NUMBERS-MANY-1: a piece that comes in must not be here already.
          const incoming =
            'entries' in read && mode === 'unit' && !numbersPlan.location
              ? numbersValue(numbersPlan.item, row, collected)
              : null;
          const there =
            incoming && current.data.scope && 'entries' in read
              ? ((await stockNumbers?.inStock?.(view as never, {
                  company: current.data.scope,
                  itemId: incoming,
                  numbers: read.entries.map(({ number }) => number),
                })) ?? [])
              : [];
          const problem =
            'problem' in read
              ? read.problem
              : there.length
                ? inStockAlready(there)
                : onHand === 'withheld'
                  ? NUMBERS_WITHHELD
                  : onHand &&
                    (numbersNotFree(read.entries, onHand) ??
                      sharedLots.take(read.entries, onHand));
          if (problem)
            rowErrors.set(rowField(numbersInput.inputId, rowId), problem);
          else if ('entries' in read) entries = read.entries;
        }
        if (!entries.length) {
          includedRows.push(rowId);
          preparedRows[rowId] = numbersInput
            ? { ...canonical, [numbersInput.inputId]: '' }
            : canonical;
        }
        for (const [index, entry] of entries.entries()) {
          const key = entries.length === 1 ? rowId : `${rowId}#${index + 1}`;
          includedRows.push(key);
          preparedRows[key] = {
            ...canonical,
            [numbersPlan!.quantity]: entry.quantity,
            [numbersInput!.inputId]: entry.number,
          };
        }
      }
      current.rowInputs = entered;
      if (!includedRows.length) rowsError = 'Enter at least one line.';
      else if (includedRows.length > MAXIMUM_TASK_ROWS)
        rowsError = `Enter at most ${String(MAXIMUM_TASK_ROWS)} lines at a time.`;
    }
    for (const [inputId, problem] of [
      ...(await takeQuantityProblems(
        view,
        gateways,
        current.action,
        current.data.scope,
        current.data.record,
        collected,
        stockNumbers,
      )),
      ...(await shareProblems(
        view,
        gateways.unbilledLines,
        current.action,
        current.data.scope,
        current.data.record,
        collected,
      )),
      ...moveLinesProblems(current.action, collected),
    ])
      if (!fieldErrors.has(inputId)) fieldErrors.set(inputId, problem);
    const later =
      passed && newEndAs(surface.composition?.actions ?? [], passed.slotId);
    if (passed && later) {
      const typed = (name: string) => (submission[name] ?? '').trim();
      current.newEnd = { at: typed(NEW_END), offset: typed(NEW_END_OFFSET) };
      const zone = bookingZone(current.data);
      const end = resolveWhen(current.newEnd.at, current.newEnd.offset, zone);
      const was = zone ? momentWords(passed.agreed.end, zone) : '';
      if (end.kind === 'problem') newEndProblem = end.problem;
      else if (end.kind === 'value')
        if (Date.parse(end.instant) <= Date.now())
          newEndProblem = 'The new end has to be still to come.';
        else
          laterInterval = withNewEnd(
            later.action.inputs.find((i) => i.inputId === later.inputId)!,
            current.data.bookings,
            current.newEnd,
            zone!,
          );
      else if (
        !whenProblem &&
        (statedAt === null ||
          Date.parse(statedAt) >= Date.parse(passed.agreed.end))
      )
        newEndProblem = `Its booked end was ${was}. Enter until when it is out now.`;
    }
    const inputs = Object.freeze(collected);
    const referenceLabels: Record<string, string> = { ...inputs };
    if (
      fieldErrors.size ||
      rowErrors.size ||
      rowsError ||
      whenProblem ||
      untilProblem ||
      newEndProblem
    )
      error = 'Complete the required inputs.';
    try {
      for (const input of current.action.inputs.filter(
        (input) => input.type === 'reference',
      )) {
        if (!input.required && !inputs[input.inputId]) continue;
        const choices = await referenceChoices(
          view,
          gateways,
          current.data.scope,
          input,
          current.data.record.recordId,
        );
        const choice = choices.find(
          (choice) => choice.recordId === inputs[input.inputId],
        );
        // N7: not free for the hours chosen: the review says so. The engine
        // decides, under its locks, when it is confirmed.
        const hold = holdInputs(view, current.action);
        const atPresent = new Map<string, string>();
        // KIND-COUNT-1: the number free is said before the yes, either way.
        const counted = {
          wanted:
            (hold?.quantityInputId && inputs[hold.quantityInputId]) || '1',
          recordId: current.data.record.recordId,
          free: new Map<string, number>(),
          told: new Set<string>(),
        };
        const taken =
          choice &&
          hold?.resourceInputId === input.inputId &&
          inputs[hold.intervalInputId]
            ? (
                await freeFor(
                  current,
                  current.data,
                  [choice],
                  inputs[hold.intervalInputId]!,
                  atPresent,
                  counted,
                )
              )?.get(choice.recordId)
            : undefined;
        const free = choice && counted.free.get(choice.recordId);
        // ASKED-SHORT-1: most people read this and do not press any more, so what
        // the review finds is an ask as well. The same one counts once.
        if (choice && taken && !counted.told.has(choice.recordId)) {
          const hours = intervalInstants(
            inputs[hold!.intervalInputId]!,
            bookingZone(current.data),
          );
          const { entityId, recordId } = current.data.record;
          if (hours)
            gateways.askedShort?.keep(view, [
              {
                asking: { entityId, recordId },
                thing: {
                  entityId: choice.entityId,
                  recordId: choice.recordId,
                },
                hours: { from: hours.start, until: hours.end },
                asked: counted.wanted,
                // One thing by its name is there or it is not.
                ...(hold!.quantityInputId ? {} : { short: '1' }),
              },
            ]);
        }
        if (taken) {
          shortOfKind =
            free !== undefined || counted.told.has(choice!.recordId);
          const name = text(recordValue(choice!, input.labelField!.targetId));
          notFree = `${name}${free === undefined ? ` is not available: ${taken}` : `: ${taken}`}. ${
            counted.told.has(choice!.recordId)
              ? 'It can be booked all the same; more is then promised than there is.'
              : free
                ? 'Choose fewer or other hours; confirming this will be refused.'
                : 'Choose another or other hours; confirming this one will be refused.'
          }`;
        } else if (free !== undefined)
          freeOfKind = `${String(free)} of ${text(recordValue(choice!, input.labelField!.targetId))} ${free === 1 ? 'is' : 'are'} free for these hours.`;
        // HIRE-RIGHT-1: it may be booked for later, and is not ready today.
        const present = choice && !taken && atPresent.get(choice.recordId);
        const notYet =
          present &&
          `${text(recordValue(choice!, input.labelField!.targetId))} is ${present}. It can be booked for these later hours, but it is not handed over while that lasts.`;
        const marked =
          choice && hold?.resourceInputId === input.inputId
            ? attentionState(
                view,
                readCompiledSurfaceManifest(view).surfaces,
                choice.entityId,
                (id) => choice.values[id],
              )
            : null;
        if (marked)
          caution = cautionSentence(
            text(recordValue(choice!, input.labelField!.targetId)),
            stateLabelFromId(marked, choice!.entityId),
          );
        // HIRE-RIGHT-1: a new booking leaves an older one behind for good.
        const behind =
          choice &&
          hold?.resourceInputId === input.inputId &&
          current.data.bookings?.status === 'ready'
            ? current.data.bookings.lapsed?.slots.get(hold.slotId)
            : undefined;
        const closes =
          behind &&
          `The last booking here, for ${periodWords(behind.agreed, bookingZone(current.data))}, is over and nothing was handed over. Holding now closes it for good: if it did go out, go back and record that with Hand over first.`;
        if (notYet || closes)
          caution = [notYet, closes, caution].filter(Boolean).join(' ');
        if (!choice) error = 'Choose an available reference.';
        else
          referenceLabels[input.inputId] = referenceNames(
            view,
            choices,
            input.labelField!.targetId,
          ).get(choice.recordId)!;
      }
    } catch {
      error = 'Choose an available reference.';
    }
    // An older asynchronous validation cannot overwrite a later preparation or
    // a plan that has already crossed its synchronous confirmation boundary.
    if (generation !== current.preparation || current.confirmed)
      return taskDocument(() =>
        compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
      );
    current.inputs = inputs;
    current.labels = Object.freeze({ ...referenceLabels });
    if (!error && reviewedBooking && 'refusal' in reviewedBooking)
      return taskDocument(
        () =>
          `<div role="alert" data-booking-refusal><p>${h(reviewedBooking.refusal)}</p></div>${back}`,
      );
    if (!error) {
      const task = current.action.presentation?.task;
      const previewValue = (
        value: TaskPresentation['confirmation']['quantity'],
      ) =>
        value.source === 'input'
          ? (referenceLabels[value.inputId] ?? '')
          : taskColumnText(current.data, value);
      // Display copy is captured with the reviewed plan, never reconstructed from
      // mutable edits or fresh background DTOs. Current governed reads still gate disclosure.
      const presentation = task
        ? Object.freeze({
            identity: taskColumnText(current.data, task.summary.identity),
            secondary: task.summary.secondary
              ? taskColumnText(current.data, task.summary.secondary)
              : null,
            quantity: previewValue(task.confirmation.quantity),
            unit: taskColumnText(current.data, task.confirmation.unit),
            context: task.confirmation.context
              ? previewValue(task.confirmation.context)
              : null,
          })
        : null;
      // The review step, when a gateway reviews this action: the confirmed
      // input binds what it resolved, and the review shows what it found.
      const reviewed = gateways.taskInputReview
        ? await gateways.taskInputReview
            .review(
              view,
              current.action,
              current.data.record.recordId,
              inputs,
              {
                company: current.data.scope,
                rows: includedRows.map((rowId) => ({
                  rowId,
                  values: frozenRow(rowId)?.record.values ?? {},
                  inputs: preparedRows[rowId]!,
                })),
              },
            )
            .catch(() => ({
              kind: 'refused' as const,
              message: 'The inputs could not be reviewed. Try again.',
            }))
        : null;
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (reviewed?.kind === 'refused')
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(reviewed.message)}</p></div><form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button class="secondary-action" name="taskStage" value="edit">Change</button></form>${back}`,
        );
      const cautions = await takenBillingCautions(
        view,
        gateways.lineStockPosition,
        current.action.steps.map((step) => step.operation.targetId),
        current.data.scope,
        current.data.record,
      );
      // UNIT-EXCHANGE-1: what goes out, what comes back and for how long; not
      // free for the rest of the time is said here, with the reason.
      const exchange = await exchangeReview(
        view,
        current.action,
        current.data.bookings,
        current.data.record.recordId,
        current.data.scope,
        inputs,
        (v, request) => gateways.queryGateway.invoke(v, request),
        (fieldId) => presentedField(view, fieldId)?.kind === 'textFieldType',
        Date.now(),
        async (queryId) =>
          (await gateways.queryGateway.previewEligibility(
            view,
            queryId,
            current.data.scope,
          )) === 'eligible',
        statedAt,
        (operationId, bookingId, other) =>
          current.data.scope
            ? gateways.operationGateway.previewExchangeStage(
                view as never,
                operationId,
                current.data.record.recordId,
                bookingId,
                current.data.scope,
                other,
              )
            : Promise.resolve(null),
        (operationId, booking, other, names) =>
          current.data.scope
            ? exchangeAsksWords(
                view,
                gateways.operationGateway,
                operationId,
                current.data.record.recordId,
                booking,
                current.data.scope,
                other,
                {
                  ...names,
                  typeLabel: (entityId) => resourceLabel(view, entityId),
                  nameOf: (entityId, recordId) =>
                    recordDisplayName(
                      view,
                      readCompiledSurfaceManifest(view).surfaces,
                      gateways,
                      entityId,
                      recordId,
                      current.data.scope!,
                    ),
                },
              )
            : Promise.resolve(null),
      ).catch(() => ({
        refusal:
          'Whether the other one is free could not be read just now. Nothing was changed. Try again.',
      }));
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (exchange && 'refusal' in exchange)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(exchange.refusal)}</p></div><form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button class="secondary-action" name="taskStage" value="edit">Change</button></form>${back}`,
        );
      const datesAsked = await datesReview(
        view,
        laterInterval && later ? later.action : current.action,
        current.data.bookings,
        current.data.record,
        current.data.scope,
        laterInterval && later
          ? { ...inputs, [later.inputId]: laterInterval }
          : inputs,
        {
          invoke: (v, request) => gateways.queryGateway.invoke(v, request),
          mayRead: async (queryId) =>
            (await gateways.queryGateway.previewEligibility(
              view,
              queryId,
              current.data.scope,
            )) === 'eligible',
          isText: (fieldId) =>
            presentedField(view, fieldId)?.kind === 'textFieldType',
          typeLabel: (entityId) => resourceLabel(view, entityId),
          fieldLabel: (fieldId) =>
            recordApprovalFieldLabels(view).get(fieldId) ?? 'Its own date',
          owner: ownerLabel(surface),
          forDates: gateways.chargesSoFar?.forDates?.bind(null, view),
          ...(laterInterval && {
            outAt: statedAt ?? new Date().toISOString(),
          }),
        },
      ).catch(() => ({
        refusal:
          'Whether it is free for these dates could not be read just now. Nothing was changed. Try again.',
      }));
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      // GOING-OUT-1: the hand-over carries the new end itself.
      const reviewedDates =
        datesAsked && !('refusal' in datesAsked) && laterInterval
          ? {
              ...datesAsked,
              arguments: {
                ...datesAsked.arguments,
                interval: JSON.parse(laterInterval) as ImmutableJsonValue,
              },
            }
          : datesAsked;
      const datesFollow =
        reviewedDates &&
        !('refusal' in reviewedDates) &&
        Object.keys(reviewedDates.record).length
          ? await bookingPressFollows(
              view,
              gateways.operationGateway,
              gateways.operationMediation,
              current.action.steps[0]!,
              current.data,
              inputs,
              reviewedDates.arguments,
            )
          : null;
      const dates =
        datesFollow && reviewedDates && !('refusal' in reviewedDates)
          ? { ...reviewedDates, ...datesFollow }
          : reviewedDates;
      if (dates && 'refusal' in dates)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(dates.refusal)}</p></div><form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button class="secondary-action" name="taskStage" value="edit">Change</button></form>${back}`,
        );
      // GOING-OUT-1: what the company asks before it goes out: a hand-over that
      // would be refused gets no yes.
      const goes = firstStepBooking(view, current.action);
      const notNow =
        (goes?.operation === 'start' || goes?.operation === 'swap') &&
        current.data.scope &&
        asksAtOut(
          view.projections.operation.payload,
          current.data.record.entityId,
        )
          ? await gateways.operationGateway.previewGoingOut(
              view as never,
              current.action.steps[0]!.operation.targetId,
              current.data.record.recordId,
              current.data.scope,
            )
          : null;
      const unpaid = notNow
        ? unpaidLinks(
            view,
            await gateways.operationGateway
              .previewUnpaid(
                view as never,
                current.action.steps[0]!.operation.targetId,
                current.data.record.recordId,
                current.data.scope!,
              )
              .catch(() => []),
            current.data.scope,
          )
        : '';
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (notNow)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(notNow)}</p>${unpaid}</div>${back}`,
        );
      // RENT-STOPS-1: a press on a booking that moves no stock may move, make or
      // call off a record that follows its stop. One that posts tells it after.
      const pressed = firstStepBooking(view, current.action);
      const followStep = current.action.steps[0];
      const bookingFollow =
        followStep &&
        !laterInterval &&
        pressed?.bindingVersion === 'booking.fulfilment/v1' &&
        !pressed.stock &&
        pressed.operation !== 'swap'
          ? await bookingPressFollows(
              view,
              gateways.operationGateway,
              gateways.operationMediation,
              followStep,
              current.data,
              inputs,
              move?.inputId
                ? { ...(statedAt ? { start: statedAt } : {}) }
                : statedAt
                  ? { effectiveAt: statedAt }
                  : {},
            )
          : null;
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (bookingFollow && 'refusal' in bookingFollow)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(bookingFollow.refusal)}</p></div><form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button class="secondary-action" name="taskStage" value="edit">Change</button></form>${back}`,
        );
      const correction = await correctionReview(
        view,
        current.action,
        current.data.bookings,
        current.data.record,
        current.data.scope,
        statedAt,
        {
          invoke: (v, request) => gateways.queryGateway.invoke(v, request),
          previewEligibility: (...asked) =>
            gateways.queryGateway.previewEligibility(...asked),
          displayFieldOf: (entityId) => displayFieldOf(view, entityId),
          operationGateway: gateways.operationGateway,
          isText: (fieldId) =>
            presentedField(view, fieldId)?.kind === 'textFieldType',
          typeLabel: (entityId) => resourceLabel(view, entityId),
          owner: ownerLabel(surface),
          stage: recordStage(view, current.data.record),
          forDates: gateways.chargesSoFar?.forDates?.bind(null, view),
        },
      )
        .then(
          (review) =>
            review ??
            momentReview(
              view,
              current.action,
              current.data.bookings,
              current.data.record,
              current.data.scope,
              statedAt,
              gateways.chargesSoFar?.forDates?.bind(null, view),
            ),
        )
        .catch((failure: unknown) => ({
          refusal:
            bookingRefusal(
              bookingCode(failure) ?? '',
              '',
              {
                unit: 'The unit',
                owner: ownerLabel(surface),
                role: 'booking',
                zone: bookingZone(current.data),
                pinnedDeadline: null,
                verb: bookingVerbWords('correctActuals'),
                handedOverAt: null,
                states: null,
              },
              Date.now(),
            )?.sentence ??
            'What this changes could not be read just now. Nothing was changed. Try again.',
        }));
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (correction && 'refusal' in correction)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(correction.refusal)}</p></div><form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button class="secondary-action" name="taskStage" value="edit">Change</button></form>${back}`,
        );
      const stock = await stockReview(
        view,
        current.action,
        current.data.bookings,
        current.data.record.recordId,
        current.data.scope,
        gateways,
        (fieldId) => presentedField(view, fieldId)?.kind === 'textFieldType',
        inputs,
      ).catch((failure: unknown) => ({
        refusal:
          bookingRefusal(
            bookingCode(failure) ?? '',
            '',
            {
              unit: reviewSlot ? bookingUnitWords(reviewSlot) : 'The unit',
              owner: ownerLabel(surface),
              role: 'booking',
              zone: bookingZone(current.data),
              pinnedDeadline: null,
              verb: bookingVerbWords(
                firstStepBooking(view, current.action)?.operation ?? 'change',
              ),
              handedOverAt: null,
              states: null,
            },
            Date.now(),
          )?.sentence ??
          'The stock this moves could not be read just now. Nothing was changed. Try again.',
      }));
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (stock && 'refusal' in stock)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(stock.refusal)}</p></div>${back}`,
        );
      // EXCHANGE-ASKS-1: what follows the record an exchange is written down as.
      const exchangeStep = current.action.steps[0];
      const exchangeFollow =
        exchange && exchangeStep
          ? await bookingPressFollows(
              view,
              gateways.operationGateway,
              gateways.operationMediation,
              exchangeStep,
              current.data,
              inputs,
              {
                ...stock?.arguments[exchangeStep.stepId],
                ...(statedAt ? { effectiveAt: statedAt } : {}),
                ...(openPause(pausesOf()) && !current.keepsPause
                  ? { endPause: true }
                  : {}),
              },
            )
          : null;
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (exchangeFollow && 'refusal' in exchangeFollow)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(exchangeFollow.refusal)}</p></div><form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button class="secondary-action" name="taskStage" value="edit">Change</button></form>${back}`,
        );
      if (reviewed?.kind === 'reviewed' && reviewed.carried)
        current.inputs = { ...current.inputs, ...reviewed.carried };
      // RENTAL-FORMS-1: a Task of one step on this record alone shows what
      // the step's own executor says it would do, when it can say.
      caution ??= await handOverCaution(
        view,
        readCompiledSurfaceManifest(view).surfaces,
        current.action,
        current.data.bookings,
        current.data.scope,
        gateways.queryGateway.invoke.bind(gateways.queryGateway),
        stateLabelFromId,
      ).catch(
        () =>
          'Whether this is marked for attention could not be read just now. Look at its own page first.',
      );
      // EXCHANGE-ASKS-1: it goes out although nobody signed: said, not refused.
      const unsigned =
        firstStepBooking(view, current.action)?.operation === 'start'
          ? await unsignedSentence(
              view,
              gateways.documents,
              gateways.receiptRootKids ?? [],
              {
                entityId: current.data.record.entityId,
                recordId: current.data.record.recordId,
                companyId: current.data.scope,
              },
            ).catch(
              () =>
                'Whether this record is signed could not be read just now. Look at its page first.',
            )
          : null;
      const stepPreview = await previewStep();
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (stepPreview?.kind === 'refused') {
        const ways = ('ways' in stepPreview && stepPreview.ways) || [];
        current.ways = ways.map((way) => ({ ...way, key: randomUUID() }));
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>${h(stepPreview.message)}</p></div>${waysOut()}${('asks' in stepPreview && stepPreview.asks) || current.offers ? `<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button class="secondary-action" name="taskStage" value="edit">Change</button></form>` : ''}${back}`,
        );
      }
      const opened = opensSentence(
        view,
        current.action.steps.map((step) => step.operation.targetId),
        (entityId) => resourceLabel(view, entityId),
      );
      // BOOKING-EDGES-1 (N8): a move among the steps is warned of here too,
      // for every record it is asked to move that is known by now.
      // An exchange moves the other one by its own action: so do its rules.
      const looked: string[] = [...(exchange?.warnings ?? [])];
      const unlooked = new Set<string>();
      const worths: Record<string, string> = {};
      const pinned = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      );
      const ruled = ({ effect }: (typeof pinned)[number]) =>
        effect.kind === 'transitionStateEffect' &&
        effect.conditions !== undefined;
      // CURRENCY-1: it books by a posting rule, maybe in another currency.
      const booksByRule = ({ effect }: (typeof pinned)[number]) =>
        effect.kind === 'transitionStateEffect' &&
        readsOfPostingStep(
          view.projections.query.payload,
          effect.entity.targetId,
          effect.transition.targetId,
        ) !== null;
      const warns = pinned.filter(
        (operation) =>
          ruled(operation) ||
          // SELL-HOME-1: which slip its stock still needs.
          stockBesideMove(pinned, operation.effect) !== null ||
          letsGoOfOthers(pinned, operation) ||
          (operation.effect.kind === 'transitionStateEffect' &&
            (operation.effect.linkedSteps ?? []).some((linked) =>
              pinned.some(
                (one) => one.operationId === linked.operationId && ruled(one),
              ),
            )),
      );
      const moves = [
        ...new Set([...warns, ...pinned.filter((one) => booksByRule(one))]),
      ];
      for (const step of current.action.steps) {
        if (!moves.some((m) => m.operationId === step.operation.targetId))
          continue;
        const bound = step.bindings.find(
          (binding) =>
            binding.path.length === 1 && binding.path[0] === 'recordId',
        )?.value;
        // A record an earlier step makes, or a value only the run knows, is
        // not there to be looked at: that is said, never passed over.
        const known =
          bound?.source === 'record' ||
          bound?.source === 'input' ||
          bound?.source === 'selected' ||
          bound?.source === 'literal';
        if (!known) unlooked.add(step.operation.targetId);
        // OUTSIDE-1-A4: words are agreed to on the page of a record, never in a
        // Task: said before the steps that go first are done.
        const stepMove = moves.find(
          (m) => m.operationId === step.operation.targetId,
        );
        const wordsFirst = (asked: readonly WordsAsked[]) => {
          const words = wordsElsewhere(stepMove?.label ?? 'This action', asked);
          if (words && !words.sure) looked.push(words.sentence);
          return words?.sure
            ? taskDocument(
                () =>
                  `<div role="alert" data-task-review-refusal><p>${h(words.sentence)} Nothing was changed.</p></div>${back}`,
              )
            : null;
        };
        // Nobody can have agreed for a record this Task makes first.
        const unread =
          !known && stepMove
            ? wordsFirst(
                wordsOf(stepMove.effect).map(({ consent, askedWhen }) => ({
                  digest: '',
                  title: consent.title,
                  text: consent.text,
                  sure: askedWhen === undefined,
                })),
              )
            : null;
        if (unread) return unread;
        const ids =
          step.each && bound?.source === 'selected'
            ? includedRows
            : known
              ? [resolveValue(bound, current.data, inputs, {}, {})]
              : [];
        for (const id of ids)
          if (typeof id === 'string' && id) {
            // CURRENCY-1: what the step fills in, as far as it is known by now.
            const answers = Object.fromEntries(
              step.bindings.flatMap(({ path, value }) =>
                path.length === 2 &&
                path[0] === 'arguments' &&
                ['record', 'input', 'selected', 'literal'].includes(
                  value.source,
                )
                  ? [
                      [
                        path[1]!,
                        resolveValue(
                          value,
                          current.data,
                          { ...inputs, ...preparedRows[id] },
                          {},
                          {},
                        ),
                      ],
                    ]
                  : [],
              ),
            );
            // SELL-HOME-1: a press that would be refused is not offered.
            const stop = current.data.scope
              ? await gateways.operationGateway.previewMoveStop(
                  view as never,
                  step.operation.targetId,
                  id,
                  current.data.scope,
                  'nobodyHas',
                )
              : null;
            if (stop)
              return taskDocument(
                () =>
                  `<div role="alert" data-task-review-refusal><p>${h(stop)}</p></div>${back}`,
              );
            const words = wordsFirst(
              await gateways.operationGateway.previewWords(
                view as never,
                step.operation.targetId,
                id,
                current.data.scope,
              ),
            );
            if (words) return words;
            looked.push(
              ...(await gateways.operationGateway.previewMoveWarnings(
                view as never,
                step.operation.targetId,
                id,
                current.data.scope,
                [],
                answers,
              )),
            );
            // CURRENCY-1: the yes holds for the rate it was shown.
            const worth = await gateways.operationGateway.previewRuleWorth(
              view as never,
              step.operation.targetId,
              id,
              current.data.scope,
              answers,
            );
            if (worth !== null) {
              worths[`${step.operation.targetId} ${id}`] = worth;
              looked.push(worth);
            }
          }
      }
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      // CLOSE-LIST-1: the lists a step waits for, before the yes.
      const ready: Record<string, ReadyStanding> = {};
      for (const { operation, bindings } of current.action.steps) {
        const { targetId } = operation;
        if (!gateways.readyBefore || !readyBeforePress(view, targetId))
          continue;
        const given: Record<string, Record<string, unknown>> = {};
        let recordId: unknown;
        for (const { path, value } of bindings) {
          if (value.source === 'step' || value.source === 'generated') continue;
          const bound = resolveValue(value, current.data, inputs, {}, {});
          if (path.length === 1 && path[0] === 'recordId') recordId = bound;
          else if (path.length === 2)
            (given[path[0]!] ??= {})[path[1]!] = bound;
        }
        if (typeof recordId !== 'string') continue;
        const company = current.data.scope ?? recordId;
        const standing = await gateways.readyBefore.standing(view, {
          operationId: targetId,
          recordId,
          company,
          input: given,
        });
        if (standing) ready[targetId] = standing;
      }
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      // GOING-OUT-1: a date that is far away is said, whatever asked for it.
      const farZone =
        bookingZone(current.data) ?? current.data.companyZone ?? null;
      const typedDates = (
        asked: readonly (typeof current.action.inputs)[number][],
        values: Readonly<Record<string, string>>,
      ): AskedDate[] =>
        asked.flatMap((input) => {
          const value = values[input.inputId];
          if (!value) return [];
          if (input.type === 'interval') {
            const typed = intervalValue(value);
            return typed
              ? [
                  { label: `${input.label}: start`, value: typed.start },
                  { label: `${input.label}: end`, value: typed.end },
                ]
              : [];
          }
          return input.type === 'instant' ||
            ['dateFieldType', 'dateTimeFieldType'].includes(
              boundInputField(view, current.action, input.inputId)?.kind ?? '',
            )
            ? [{ label: input.label, value }]
            : [];
        });
      const wallDay = (instant: string | null) =>
        instant && momentWords(instant, farZone ?? 'UTC');
      const farSaid = farDatesSaid(
        view,
        current.data.record.entityId,
        [
          ...typedDates(current.action.inputs, inputs),
          ...includedRows.flatMap((rowId) =>
            typedDates(perRowInputs, preparedRows[rowId] ?? {}),
          ),
          ...(move
            ? [
                { label: whenLabel(move.operation), value: wallDay(statedAt) },
                { label: whenLabel('until'), value: wallDay(statedUntil) },
              ]
            : []),
          ...(laterInterval
            ? [{ label: whenLabel('newEnd'), value: current.newEnd?.at }]
            : []),
        ],
        farZone,
      );
      const warned = [
        ...farSaid.map(
          (sentence) => `<p role="alert" data-far-date>${h(sentence)}</p>`,
        ),
        ...(looked.length
          ? [
              `<p role="alert" data-move-warning>${h(MOVE_CONDITION_SENTENCES.warned([...new Set(looked)].join(' ')))}</p>`,
            ]
          : []),
        // CURRENCY-1: of a posting rule alone the books say it, and only in another currency.
        ...[...unlooked]
          .filter((id) => warns.some((m) => m.operationId === id))
          .map(
            (operationId) =>
              `<p role="alert" data-move-unlooked>${h(MOVE_CONDITION_SENTENCES.unlooked(moves.find((m) => m.operationId === operationId)?.label ?? 'A step'))}</p>`,
          ),
      ].join('');
      // BOOKED-STAGES-1: hours the record's own dates would leave unbilled are
      // said here, before they are recorded.
      const dated = dates?.record ?? {};
      const hoursWarning = warnOfHours(collected, statedAt, dated);
      // BILL-LINES-STAGE-1: the press will say this too.
      const billStops = billStopSentences(
        view,
        current.data.record,
        ownerLabel(surface),
        (operationId) =>
          current.action.steps.some(
            (step) => step.operation.targetId === operationId,
          ),
      )
        .map((sentence) => `<p role="status" data-bill-stop>${h(sentence)}</p>`)
        .join('');
      const stepHtml = stepPreview
        ? `${reviewAgain ? '<div role="alert" data-task-review-changed><p>What this would do has changed since you reviewed it. Nothing was done. Review it again and confirm.</p></div>' : ''}<section data-task-step-preview><p>${h(stepPreview.summary)}</p>${
            stepPreview.rows.length
              ? reviewPairs(stepPreview.columns, stepPreview.rows)
              : ''
          }</section>`
        : '';
      // LOT-EXPIRY-1: which lots come in, to ask for the day of each. When
      // that cannot be read, nothing is posted without having asked.
      const arriving: readonly ArrivingLotView[] | null =
        gateways.dailyStock && current.data.scope
          ? await gateways.dailyStock
              .arriving(view as never, current.data.scope, {
                operationIds: current.action.steps.map(
                  (step) => step.operation.targetId,
                ),
                recordId: current.data.record.recordId,
                typed: typedArrivals(includedRows, preparedRows, inputs),
              })
              .catch(() => null)
          : [];
      if (generation !== current.preparation || current.confirmed)
        return taskDocument(() =>
          compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
        );
      if (!arriving)
        return taskDocument(
          () =>
            `<div role="alert" data-task-review-refusal><p>Which lots come in could not be read just now. Nothing was changed. Try again.</p></div>${back}`,
        );
      // EARLY-OUT-1: what time before the agreed start costs, before the yes.
      const earlyNotice = earlyHoursNotice(
        view,
        current.action,
        { ...current.data.record.values, ...dated },
        {
          inputs: collected,
          statedAt,
          zone: bookingZone(current.data),
          now: Date.now(),
        },
      );
      const prepared = Object.freeze({
        id: randomUUID(),
        inputs:
          reviewed?.kind === 'reviewed'
            ? Object.freeze({ ...inputs, ...reviewed.inputs })
            : inputs,
        shown:
          reviewed?.kind === 'reviewed'
            ? Object.freeze({ ...reviewed.shown })
            : current.offers
              ? Object.freeze(moveLinesShown(current.offers, inputs))
              : null,
        ...(Object.keys(worths).length && { worths }),
        ...(stock ? { stock } : {}),
        ...(exchange ? { exchange: exchange.lines } : {}),
        ...(exchangeFollow ?? bookingFollow ?? {}),
        ...(dates ? { dates } : {}),
        ...(correction ? { correction } : {}),
        ...(move
          ? {
              when: {
                instant: statedAt,
                words: `${whenWords(
                  move.operation,
                  statedAt,
                  bookingZone(current.data),
                )}${statedUntil ? ` Works again ${momentWords(statedUntil, bookingZone(current.data) ?? 'UTC')}.` : ''}`,
                ...(statedUntil && { until: statedUntil }),
              },
            }
          : {}),
        ...(move?.operation === 'swap' &&
          openPause(pausesOf()) &&
          !current.keepsPause && { endPause: true as const }),
        ...((move?.operation === 'swap' || move?.operation === 'return') &&
          pausesOf() && {
            downTime: pauseMoveLines(
              move.operation,
              pausesOf(),
              statedAt,
              !current.keepsPause,
              bookingZone(current.data),
            ),
          }),
        ...(pauseTask && {
          downTime: pauseReviewLines(
            pauseTask,
            pausesOf(),
            { from: statedAt, until: statedUntil },
            bookingZone(current.data),
          ),
        }),
        presentation,
        rows: Object.freeze(includedRows),
        rowInputs: Object.freeze(
          Object.fromEntries(
            Object.entries(preparedRows).map(([rowId, values]) => [
              rowId,
              Object.freeze(values),
            ]),
          ),
        ),
        ...(reviewed?.kind === 'reviewed' &&
          reviewed.rowInputs && { boundRowInputs: reviewed.rowInputs }),
        ...(stepPreview && { stepShown: shownStep(stepPreview) }),
        ...(arriving.length && { arriving }),
        ...(stepPreview?.carries && { stepCarries: stepPreview.carries }),
        ...(Object.keys(ready).length && { ready }),
      });
      current.prepared = prepared;
      if (
        apply &&
        !readyOpen({}) &&
        !farSaid.length &&
        !earlyNotice &&
        !arriving.length &&
        !shortOfKind
      )
        applyPrepared = true;
      else
        return taskDocument(
          () =>
            `${notFree ? `<p role="alert" data-task-not-free>${h(notFree)}</p>` : ''}${freeOfKind ? `<p role="status" data-task-free-of-kind>${h(freeOfKind)}</p>` : ''}${warned}${caution ? `<p role="alert" data-task-caution>${h(caution)}</p>` : ''}${unsigned ? `<p role="alert" data-task-unsigned>${h(unsigned)}</p>` : ''}${opened ? `<p data-task-opens>${h(opened)}</p>` : ''}<section data-task-prepared><div data-task-review-summary${taskRowsDeclared && current.action.stockImpacts ? ' data-task-row-review' : ''}>${previewInputs()}</div>${reviewed?.kind === 'reviewed' && reviewed.notice ? `<div role="alert" data-task-review-notice><p>${h(reviewed.notice)}</p></div>` : ''}${hoursWarning ? `<div role="status" data-task-hours-warning><p>${h(hoursWarning)}</p></div>` : ''}${earlyNotice ? `<div role="status" data-task-early-charge><p>${h(earlyNotice)}</p></div>` : ''}${billStops}${reviewed?.kind === 'reviewed' && reviewed.table ? `<section data-task-step-preview><p>${h(reviewed.table.summary)}</p>${reviewPairs(reviewed.table.columns, reviewed.table.rows)}</section>` : ''}${stepHtml}${current.action.stockImpacts ? `<section class="composition-task-after" aria-label="What this does"><p class="eyebrow">What this does</p>${impactRows}</section>` : `<p class="composition-task-consequence">${h(current.action.description)}</p>`}${
              stating
                ? `<ul data-time-correction-notes>${correctionNotes(
                    correctedRecordWords(
                      view,
                      current.data.record.entityId,
                      current.data.timeEntries?.values ??
                        current.data.record.values,
                    ),
                    'add',
                  )
                    .map((note) => `<li>${h(note)}</li>`)
                    .join('')}</ul>`
                : ''
            }${cautions.length ? `<ul role="alert" data-task-cautions>${cautions.map((caution) => `<li>${h(caution)}</li>`).join('')}</ul>` : ''}<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<input type="hidden" name="preparedId" value="${h(prepared.id)}">${renderArrivingLots(arriving, {})}${readyOpen({})}<button class="secondary-action" name="taskStage" value="edit">Change</button>${readyStops() ? '' : `<button name="taskStage" value="confirm">${h(confirmLabel())}</button>`}${requestApprovalButton}</form></section>${back}`,
          inputs,
          prepared,
        );
    }
  }
  if (submission.taskStage === 'edit' && !current.confirmed) {
    ++current.preparation;
    current.prepared = null;
  }
  if (
    (submission.taskStage === 'confirm' ||
      submission.taskStage === 'requestApproval') &&
    (!current.prepared || submission.preparedId !== current.prepared.id)
  )
    return taskDocument(() =>
      compositionMessage('COMPOSITION_TASK_UNAVAILABLE', 'alert'),
    );
  if (
    applyPrepared ||
    submission.taskStage === 'confirm' ||
    (approvalOperation && submission.taskStage === 'requestApproval') ||
    ((submission.taskStage === 'retry' || submission.taskStage === 'finish') &&
      current.confirmed)
  ) {
    // CLOSE-LIST-1: the reasons belong to the yes; without one for each list
    // that is open the Task asks again. A retry keeps what was confirmed.
    if (
      current.prepared?.ready &&
      !current.confirmed &&
      submission.taskStage !== 'requestApproval'
    ) {
      const typed = gonePastOf(submission);
      if (readyOf().some(({ standing }) => holdingBack(standing, typed).length))
        return taskDocument(
          () =>
            `<div role="alert" data-ready-before-refused><p>Something is still open. ${readyStops() ? 'It has to be empty first.' : 'Say why you go past it, or finish it first.'}</p></div>${previewInputs()}<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<input type="hidden" name="preparedId" value="${h(current.prepared?.id ?? '')}">${readyOpen(submission)}<button class="secondary-action" name="taskStage" value="edit">Change</button>${readyStops() ? '' : `<button name="taskStage" value="confirm">${h(confirmLabel())}</button>`}</form>${back}`,
          current.inputs,
          current.prepared,
        );
      current.prepared = Object.freeze({
        ...current.prepared,
        past: Object.fromEntries(
          readyOf().map(({ operationId, standing }) => [
            operationId,
            typed.filter(({ key }) =>
              standing.checks.some((one) => one.key === key),
            ),
          ]),
        ),
      });
    }
    // LOT-EXPIRY-1: the days are kept before anything is posted, so that a
    // typed day is never lost. A lot that got another day since stops it.
    const lots = current.prepared!.arriving;
    if (lots && !current.confirmed) {
      const typed = typedLotDays(lots, submission);
      current.busy = true;
      const problem = await (
        'problem' in typed
          ? Promise.resolve(typed.problem)
          : typed.days.length
            ? gateways.dailyStock!.setDates(
                view as never,
                current.data.scope!,
                typed.days,
              )
            : Promise.resolve(null)
      )
        .catch(
          () => 'The days could not be saved, so nothing was done. Try again.',
        )
        .finally(() => {
          current.busy = false;
        });
      if (problem !== null)
        return taskDocument(
          () =>
            `<div role="alert" data-arriving-lots-refused><p>${h(problem)}</p></div>${previewInputs()}<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<input type="hidden" name="preparedId" value="${h(current.prepared?.id ?? '')}">${renderArrivingLots(lots, submission)}<button class="secondary-action" name="taskStage" value="edit">Change</button><button name="taskStage" value="confirm">${h(confirmLabel())}</button>${requestApprovalButton}</form>${back}`,
          current.inputs,
          current.prepared,
        );
    }
    current.boundInputs = { ...current.prepared!.inputs };
    if (!current.plan) {
      // Fixed once, at the first confirmation: each per-row step runs once for
      // every included row, in order, and every run keeps its own request key,
      // so a retry replays exactly the runs that were reviewed.
      const prepared = current.prepared!;
      current.rowInputs = Object.fromEntries(
        prepared.rows.map((rowId) => [rowId, { ...prepared.rowInputs[rowId] }]),
      );
      current.boundRowInputs = Object.fromEntries(
        Object.entries(prepared.boundRowInputs ?? {}).map(([rowId, bound]) => [
          rowId,
          { ...bound },
        ]),
      );
      const runs: TaskRun[] = current.action.steps.flatMap(
        (step, index): TaskRun[] =>
          step.each
            ? prepared.rows.map((row) => ({ step: index, row }))
            : [{ step: index, row: null }],
      );
      current.plan = Object.freeze(runs);
      current.keys = runs.map(() => randomUUID());
    }
    if (!current.confirmed)
      current.requestingApproval = submission.taskStage === 'requestApproval';
    // BATCH-249D: runs whose input this request wrote to the journal, and
    // the run that committed since the last journal write (written with the
    // next run's input, or with the end).
    const journalWritten = new Set<number>();
    let pendingDone: {
      readonly run: number;
      readonly produced: ImmutableJsonValue;
    } | null = null;
    // A run's exact input, bound from the reviewed values, its row and what
    // earlier runs produced (BATCH-249D: shared by the opening and the loop).
    const bindRunInput = (
      index: number,
      catalog: ReturnType<typeof parsePinnedOperationCatalog>,
    ): Record<string, ImmutableJsonValue> => {
      const run = current.plan![index]!;
      const step = current.action.steps[run.step]!;
      const operation = catalog.find(
        (candidate) => candidate.operationId === step.operation.targetId,
      );
      if (!operation) throw new Error('The declared operation is unavailable.');
      // A per-row run reads its row as the selection and its row's values.
      const row = run.row === null ? undefined : frozenRow(run.row);
      if (run.row !== null && (!row || !taskRowsDeclared))
        throw new Error('A task row is unavailable.');
      const context = row
        ? withRow(current.data, taskRowsDeclared!.datasetId, row.record)
        : current.data;
      const bound = current.boundInputs ?? current.inputs;
      const values =
        run.row === null
          ? bound
          : {
              ...bound,
              ...current.rowInputs[run.row],
              ...current.boundRowInputs?.[run.row],
            };
      const object: Record<string, ImmutableJsonValue> = {};
      for (const binding of step.bindings) {
        let target = object;
        for (const part of binding.path.slice(0, -1)) {
          if (['__proto__', 'constructor', 'prototype'].includes(part))
            throw new Error('Invalid input path');
          target[part] ??= {};
          target = target[part] as Record<string, ImmutableJsonValue>;
        }
        const key = binding.path.at(-1)!;
        if (['__proto__', 'constructor', 'prototype'].includes(key))
          throw new Error('Invalid input path');
        const resolved = resolveValue(
          binding.value,
          context,
          values,
          run.row === null
            ? current.results
            : { ...current.results, ...current.rowResults[run.row] },
          current.generated,
          `${step.stepId}${run.row === null ? '' : `@${run.row}`}:${binding.path.join('.')}`,
        );
        // T1: an interval input is bound whole, as booking takes it.
        const intervalInput =
          binding.value.source === 'input'
            ? current.action.inputs.find(
                (candidate) =>
                  binding.value.source === 'input' &&
                  candidate.inputId === binding.value.inputId &&
                  candidate.type === 'interval',
              )
            : undefined;
        const value: ImmutableJsonValue =
          intervalInput && typeof resolved === 'string'
            ? (JSON.parse(resolved) as ImmutableJsonValue)
            : resolved;
        // A create binds an optional relation only when a target was chosen.
        if (
          value === null &&
          binding.path.length === 2 &&
          binding.path[0] === 'relations' &&
          operation.inputContract?.relationInputs.some(
            (relation) => relation.relationId === key && !relation.required,
          )
        )
          continue;
        // An integer field's value is its canonical decimal string; a
        // bound record revision arrives as a number and is written as one.
        const boundKind =
          binding.path.length === 2 &&
          (binding.path[0] === 'values' || binding.path[0] === 'patch')
            ? operation.inputContract?.fields.find(
                (field) => field.fieldId === key,
              )?.fieldKind
            : undefined;
        // A decimal field takes its canonical form, as a typed one does:
        // a stored decimal read back from a record -- a receipt line's
        // cost -- arrives at its column's scale ("2.500000000000000000"),
        // which the provider refuses as input.
        target[key] =
          boundKind === 'integerFieldType' &&
          typeof value === 'number' &&
          Number.isSafeInteger(value)
            ? String(value)
            : boundKind &&
                DECIMAL_KINDS.includes(boundKind) &&
                typeof value === 'string'
              ? (canonicalDecimal(value) ?? value)
              : value;
      }
      // UNIT-STOCK-2: the stock this step moves, exactly as it was shown.
      const stock = current.prepared?.stock?.arguments[step.stepId];
      if (stock)
        object.arguments = {
          ...(object.arguments as Record<string, ImmutableJsonValue>),
          ...stock,
        };
      // HIRE-CORRECT-1: whether the record's own dates follow, as was shown.
      const dates = current.prepared?.dates;
      if (dates)
        object.arguments = {
          ...(object.arguments as Record<string, ImmutableJsonValue>),
          ...dates.arguments,
        };
      // HIRE-CORRECT-1: the stock a correction puts right, as it was shown.
      const correction = current.prepared?.correction;
      if (correction)
        object.arguments = {
          ...(object.arguments as Record<string, ImmutableJsonValue>),
          ...correction.arguments,
        };
      // BOOKING-TIMES-1: the instant that was shown, for this move alone.
      const statedAt = current.prepared?.when?.instant;
      if (statedAt && move?.stepId === step.stepId && !move.inputId)
        object.arguments = {
          ...(object.arguments as Record<string, ImmutableJsonValue>),
          effectiveAt: statedAt,
        };
      if (current.prepared?.endPause && move?.stepId === step.stepId)
        object.arguments = {
          ...(object.arguments as Record<string, ImmutableJsonValue>),
          endPause: true,
        };
      const until = current.prepared?.when?.until;
      if (until && move?.stepId === step.stepId)
        object.arguments = {
          ...(object.arguments as Record<string, ImmutableJsonValue>),
          until,
        };
      const quantities = takeQuantities(current.action, values);
      if (quantities) object[LINE_STOCK_QUANTITIES] = quantities;
      Object.assign(object, putBackAnswers(current.action, values));
      Object.assign(object, typedShares(current.action, values));
      const moved = moveLinesAnswers(current.action, values);
      if (moved) object.arguments = moved;
      Object.assign(object, current.prepared?.stepCarries);
      // CURRENCY-1: what a posting rule books at home, as it was shown.
      const worth =
        current.prepared?.worths?.[
          `${step.operation.targetId} ${String(object.recordId)}`
        ];
      if (worth) object[RULE_WORTH_SEEN] = worth;
      return object;
    };
    // TASKS-SURVIVE-1: before the first step, in one statement, the plan,
    // its request keys, rows and reviewed values go to the Task journal. A
    // journal that cannot be written refuses the Task; nothing runs.
    // TASKS-SURVIVE-3 (M6): a one-run Task has no half-done state and
    // writes no journal.
    if (
      gateways.taskJournal &&
      !current.journaled &&
      !current.requestingApproval &&
      current.plan!.length > 1
    ) {
      current.busy = true;
      try {
        const catalog = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        );
        const frame: TaskJournalFrame = {
          url: current.data.url,
          scope: current.data.scope,
          inputs: current.inputs,
          boundInputs: current.boundInputs ?? null,
          ...(current.boundRowInputs
            ? { boundRowInputs: current.boundRowInputs }
            : {}),
          labels: current.labels ?? null,
          rowIds: current.rowIds,
          rowInputs: current.rowInputs,
          generated: current.generated,
          plan: current.plan!,
          keys: current.keys,
          prepared: current.prepared,
          // A booking door can answer a new key from an earlier write by its
          // source (no receipt under the new key) and commits holds on a
          // refusal: its "no receipt" is unknown, never "nothing happened".
          receipted: current.plan!.map((run) => {
            const operation = catalog.find(
              (candidate) =>
                candidate.operationId ===
                current.action.steps[run.step]!.operation.targetId,
            );
            return (
              operation !== undefined && writesReceiptWithBusiness(operation)
            );
          }),
          reviewed: {
            record: withoutLabour(current.data.record),
            selected:
              current.data.selected && withoutLabour(current.data.selected),
            selectedDatasetId: current.data.selectedDatasetId,
            selections: Object.fromEntries(
              Object.entries(current.data.selections).map(([id, record]) => [
                id,
                withoutLabour(record),
              ]),
            ),
            rows: Object.fromEntries(
              current.rowIds.flatMap((rowId) => {
                const row = frozenRow(rowId);
                return row ? [[rowId, withoutLabour(row.record)]] : [];
              }),
            ),
          },
        };
        // BATCH-249D: the opening carries the first run's exact input, so
        // the journal is open and its first step written in one statement.
        // A binding that cannot be made here fails the same way in the loop,
        // before any door: then no journal is opened and nothing runs.
        let firstInput: Record<string, ImmutableJsonValue> | undefined;
        try {
          firstInput = current.stepInputs[0] ?? bindRunInput(0, catalog);
        } catch {
          firstInput = undefined;
        }
        // BATCH-249F (J2): the opening's first run is this Task's first
        // attempt at it (BATCH-249E).
        if (firstInput) current.attempt = randomUUID();
        if (firstInput)
          current.stepInputs[0] = (await gateways.taskJournal.write(
            view,
            token!,
            {
              next: { run: 0, input: firstInput, attempt: current.attempt! },
              opening: {
                surfaceId: surface.surfaceId,
                actionId: current.action.actionId,
                recordId: current.data.record.recordId,
                label: taskLabel(current.action, current.data),
                runLabels: current.plan!.map((run) => {
                  const step = current.action.steps[run.step]!;
                  const words =
                    catalog.find(
                      (candidate) =>
                        candidate.operationId === step.operation.targetId,
                    )?.label ??
                    (
                      step.stepId.split(/[.:]/u).at(-1) ?? step.stepId
                    ).replaceAll('_', ' ');
                  const row = run.row === null ? undefined : frozenRow(run.row);
                  return row && rowsDataset
                    ? `${words} (${rowName(rowsDataset.definition, row)})`
                    : words;
                }),
                frame: frame as unknown as Readonly<
                  Record<string, ImmutableJsonValue>
                >,
              },
            },
          )) as Record<string, ImmutableJsonValue>;
        if (firstInput) {
          current.journaled = true;
          journalWritten.add(0);
        }
      } catch (failure) {
        const reason =
          failure instanceof Error && 'reason' in failure
            ? failure.reason
            : null;
        return taskDocument(
          () =>
            `<div role="alert" data-task-journal-refusal><p>${
              reason === 'tooLarge'
                ? 'This task is too large to keep its progress safe. Confirm fewer lines at a time.'
                : reason === 'limit'
                  ? 'You have too many unfinished tasks. Finish or dismiss one from its record first.'
                  : reason === 'started'
                    ? 'This task was started on this record by someone and did not finish. Finish it or dismiss it from the record page first.'
                    : 'The progress of this task could not be saved, so nothing was done. Try again.'
            } What you entered is kept.</p></div>${previewInputs()}<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<input type="hidden" name="preparedId" value="${h(current.prepared?.id ?? '')}"><button class="secondary-action" name="taskStage" value="edit">Change</button><button name="taskStage" value="confirm">${h(confirmLabel())}</button></form>${back}`,
          current.inputs,
          current.prepared,
        );
      } finally {
        current.busy = false;
      }
    }
    current.confirmed = true;
    current.busy = true;
    let runningOperationId: string | null = null;
    /** The run whose door this request called (TASKS-SURVIVE-3, B1). */
    let invokedRun: number | null = null;
    try {
      const catalog = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      );
      const plan = current.plan!;
      for (; current.next < plan.length; current.next++) {
        const run = plan[current.next]!;
        const step = current.action.steps[run.step]!;
        const operation = catalog.find(
          (candidate) => candidate.operationId === step.operation.targetId,
        );
        if (!operation)
          throw new Error('The declared operation is unavailable.');
        let input: Record<string, ImmutableJsonValue> =
          current.stepInputs[current.next] ??
          bindRunInput(current.next, catalog);
        current.stepInputs[current.next] = input;
        // TASKS-SURVIVE-1: the step's exact input is written before it runs;
        // one written earlier (a run that may have committed) is kept and used.
        // BATCH-249D: with it, in the same statement, the run that committed
        // before it and what that run produced.
        // BATCH-249F (J2): each write of a next run is a new attempt
        // (BATCH-249E), sent with it.
        if (current.journaled && !journalWritten.has(current.next)) {
          current.attempt = randomUUID();
          input = (await gateways.taskJournal!.write(view, token!, {
            ...(pendingDone ? { done: pendingDone } : {}),
            next: { run: current.next, input, attempt: current.attempt },
          })) as Record<string, ImmutableJsonValue>;
          pendingDone = null;
          journalWritten.add(current.next);
          current.stepInputs[current.next] = input;
        }
        if (current.requestingApproval) {
          if (!approvalOperation)
            throw new Error('Approval is unavailable for this action.');
          const { arguments: args, ...recordInput } = input;
          current.requestedApproval = await gateways.recordApprovals!.submit(
            view,
            approvalOperation.operationId,
            approvalOperation.operationId === operation.operationId
              ? input
              : { ...recordInput, patch: args ?? {} },
            current.data.scope,
            // STEPS-2: what a list drafts, as this person's page reads it.
            stepDraftPages(
              view,
              (
                view.projections.surface.payload as {
                  surfaces?: readonly CompiledSurfaceDefinition[];
                }
              ).surfaces ?? [],
              gateways,
              current.data.scope ?? '',
              (id) => recordTypeLabel(view, id),
            ).describe,
          );
          continue;
        }
        // A run cut after it was written (a restart): when a write with its
        // own request key committed, the record it wrote is re-read by id,
        // not replayed -- not every door answers a repeated request from its
        // receipt once the record has moved on.
        if (current.journaled && current.uncertainRun === current.next) {
          const committed = await gateways.taskJournal!.committed(
            view,
            token!,
            current.keys[current.next]!,
          );
          // Only once the check answered (TASKS-SURVIVE-3, M5).
          delete current.uncertainRun;
          const target =
            typeof input.recordId === 'string'
              ? input.recordId
              : committed?.recordId;
          if (committed && target) {
            const read = await query(
              view,
              gateways,
              operation.readBackQueryId,
              current.data.scope,
              { recordId: target, includeArchived: false },
            );
            const readBack = read.records[0];
            if (
              read.outcome !== 'exact' ||
              read.records.length !== 1 ||
              readBack?.recordId !== target
            )
              throw new Error('The committed step cannot be read back.');
            if (run.row === null) current.results[step.stepId] = readBack;
            else (current.rowResults[run.row] ??= {})[step.stepId] = readBack;
            pendingDone = {
              run: current.next,
              produced: journalReadBack(readBack),
            };
            continue;
          }
        }
        const past = current.prepared?.past?.[operation.operationId] ?? [];
        const given = input;
        const grant =
          operation.confirmation === 'humanRequired'
            ? await duringPress(
                {
                  view,
                  operationId: operation.operationId,
                  input: given,
                  past,
                  byPerson: true,
                },
                () =>
                  Promise.resolve(
                    gateways.operationMediation.issueOrdinaryGrant(
                      view,
                      operation.operationId,
                      given,
                    ),
                  ),
              )
            : null;
        const goesPast = (
          invocation: ReturnType<
            typeof gateways.operationMediation.issueInvocation
          >,
        ) =>
          past.length
            ? gateways.operationMediation.goingPast(view, invocation, past)
            : invocation;
        runningOperationId = operation.operationId;
        invokedRun = current.next;
        const tickCompany =
          taskCompanyOf(
            current.data.ticked?.get(current.action.actionId),
            current.inputs,
          ) ?? tickCompanyOf(current.data.record, operation);
        const result = await gateways.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: operation.operationId,
            input,
            confirmationGrant: grant,
            idempotencyKey: current.keys[current.next]!,
          },
          tickCompany
            ? goesPast(
                gateways.operationMediation.issueTickPress(view, tickCompany),
              )
            : goesPast(
                gateways.operationMediation.issueInvocation(
                  view,
                  'UI',
                  current.data.scope,
                  undefined,
                  (
                    current.prepared?.dates?.follows ??
                    current.prepared?.follows
                  )?.digest,
                ),
              ),
        );
        if (result.outcome !== 'succeeded')
          throw new Error('The operation was refused.');
        current.receipt = JSON.stringify(result.trust);
        const press = pressNotes(result.capabilityResult);
        (current.presses ??= []).push(result.capabilityResult ?? null);
        if (!result.readBack) {
          current.committedWithheld = true;
          return taskDocument(
            () =>
              `${compositionMessage('COMPOSITION_COMMITTED_WITHHELD', 'status')}${press.notes.length ? '<p data-task-notes-withheld>It also left notes about lines it did not bill or took off. Ask someone who may read this record to check its draft.</p>' : ''}<pre>${h(JSON.stringify(result.trust))}</pre>${back}`,
          );
        }
        (current.made ??= []).push({
          operationId: operation.operationId,
          key: current.keys[current.next]!,
          result: result.capabilityResult ?? null,
          readBack: result.readBack,
        });
        // A per-row run's read-back is its row's alone: only that row's later
        // per-row steps read it.
        if (run.row === null) current.results[step.stepId] = result.readBack;
        else
          (current.rowResults[run.row] ??= {})[step.stepId] = result.readBack;
        // What it produced, once it committed: written with the next run's
        // input, or with the end (BATCH-249D).
        if (current.journaled)
          pendingDone = {
            run: current.next,
            produced: journalReadBack(result.readBack),
          };
      }
      // A finished Task's journal is erased at once, in the statement that
      // records its last run. BATCH-249G (F4): every step committed and was
      // read back in this request, so a failure of that last write (or a lost
      // answer) does not undo "done": the page says so, with the receipt, and
      // the record page's box (Finish finds the receipt) clears what is left.
      // The journal then stays (`journaled`), so Finish claims it from the
      // store, finds the last step's receipt and only closes it.
      let journalLeft = false;
      if (current.journaled) {
        const finishing = pendingDone;
        pendingDone = null;
        journalLeft = await gateways
          .taskJournal!.write(view, token!, {
            ...(finishing ? { done: finishing } : {}),
            finish: true,
          })
          .then(
            () => false,
            () => true,
          );
        current.journaled = journalLeft;
      }
      // An earlier step may have run in an earlier request: its notes are
      // shown as this person may read them now.
      const press = joinedPressNotes(
        await Promise.all(
          (current.presses ?? []).map(async (stored) =>
            pressNotes(
              await readablePressNotes(
                view,
                gateways.queryGateway,
                current.data.scope,
                stored,
              ),
            ),
          ),
        ),
      );
      const made = current.requestedApproval
        ? null
        : await madePage(view, gateways, current, track.pageOf);
      if (made)
        track.made = {
          ...made,
          says: journalLeft || needsReadingBeforeOpen(press, made.recordId),
        };
      // Only a wholly verified Task can put its outcome on the record.
      const outcome = () =>
        `<section class="composition-task-result" data-task-result role="status" aria-label="Result" tabindex="-1"><h3>${current.requestedApproval ? 'Approval requested' : `${h(taskLabel(current.action, current.data))}: ${pressOutcomeWords(press)}`}</h3>${pressNotesHtml(press)}${made ? `<p><a class="primary-action" data-task-made href="${h(made.href)}">Open ${h(made.title)}</a></p>` : ''}${previewInputs(false)}${current.requestedApproval ? '<p><a href="/?recordApprovals">Approval worklist</a></p>' : ''}${journalLeft ? '<p data-task-journal-left>Every step is done. Its progress note could not be cleared, so the record page may still list this task: Finish there closes it without doing anything again.</p>' : ''}</section><details class="composition-task-support"><summary>Details for support</summary>${compositionMessage('COMPOSITION_COMPLETE')}${current.receipt ? `<pre>${h(current.receipt)}</pre>` : ''}</details>`;
      return taskDocument(
        () => `${outcome()}${back}`,
        current.inputs,
        null,
        outcome,
      );
    } catch (failure) {
      // BATCH-249D: a run that committed before this failure is recorded
      // now, as it was before its write was merged with the next run's.
      const committedRun = pendingDone;
      pendingDone = null;
      if (
        committedRun &&
        current.journaled &&
        !(failure instanceof Error && failure.name === 'TaskJournalRefusal')
      )
        await gateways
          .taskJournal!.write(view, token!, { done: committedRun })
          .catch(() => undefined);
      // TASKS-SURVIVE-3 (M5): the journal refused the step (another server
      // moved it on): this process's memory is dropped; Finish claims it again.
      if (failure instanceof Error && failure.name === 'TaskJournalRefusal') {
        sessions.delete(token!);
        return taskDocument(
          () =>
            `<div role="alert" data-task-journal-refusal><p>This task moved on since this page was drawn. Nothing more was done here. Open the record to see where it stands and finish it.</p></div>${back}`,
        );
      }
      // TASKS-SURVIVE-3 (B1): a refusal before any step committed leaves no
      // journal, no record-page box and no typed values -- only when nothing
      // can have committed: this request never reached the first door (and
      // no earlier process may have), or the door answered with a typed
      // refusal and writes its receipt with its business write, and no
      // receipt under the first key exists. Anything else stays "unknown"
      // for Finish or Dismiss to resolve.
      // BATCH-249G (F1): never on a resumed session -- another server may
      // still be inside the first door; Dismiss or the sweep resolves it.
      if (current.journaled && current.next === 0 && !current.resumed) {
        const firstOperation = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).find(
          (candidate) =>
            candidate.operationId ===
            current.action.steps[current.plan![0]!.step]?.operation.targetId,
        );
        let nothing = invokedRun === null;
        if (
          !nothing &&
          (invokedRun === null || typedRefusal(failure)) &&
          firstOperation &&
          writesReceiptWithBusiness(firstOperation)
        )
          nothing =
            (await gateways
              .taskJournal!.committed(view, token!, current.keys[0]!)
              .catch(() => undefined)) === null;
        if (nothing) {
          await gateways
            .taskJournal!.close(view, token!)
            .catch(() => undefined);
          current.journaled = false;
        }
      }
      // BATCH-249E: a step its own door refused, for certain as B1 defines
      // it (a typed refusal from a door that writes its receipt with its
      // business write; the database checks there is no receipt under the
      // step's key and that this attempt wrote the step last), is recorded
      // as refused in the write that follows the step. A refused Task is
      // never "running": it is dismissed at once and does not stop a new
      // Task on this record. Anything else stays unknown.
      if (
        current.journaled &&
        invokedRun !== null &&
        invokedRun === current.next &&
        current.attempt &&
        typedRefusal(failure)
      ) {
        const refusedOperation = parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ).find(
          (candidate) =>
            candidate.operationId ===
            current.action.steps[current.plan![current.next]!.step]?.operation
              .targetId,
        );
        if (refusedOperation && writesReceiptWithBusiness(refusedOperation))
          await gateways
            .taskJournal!.refused(
              view,
              token!,
              current.next,
              current.attempt,
              taskRefusalSentence(view, refusedOperation.operationId, failure),
            )
            .catch(() => false);
      }
      // TASKS-SURVIVE-3 (M1): Finish binds what was confirmed; a step whose
      // record moved on since is refused by its own check, said plainly.
      if (
        current.resumed &&
        invokedRun !== null &&
        failure instanceof Error &&
        'code' in failure &&
        failure.code === 'MODULE_REVISION_CONFLICT'
      )
        return taskDocument(
          () =>
            `<div role="alert" data-task-changed-refusal><p>This record changed after the task was confirmed, so the next step was not done: a step is never done with newer values than the ones you confirmed. The steps done stay done. Dismiss the task from the record page, then start it again if it is still needed.</p></div>${back}`,
        );
      // T6: a booking refusal of the first step speaks in plain words; a
      // catalog-marked one returns to "1 · Enter details" keeping the inputs
      // under new request keys. Every other refusal is unchanged (C7).
      // TIME-CLOCK: a clock refusal speaks in plain words naming the person.
      const clockCode =
        failure instanceof Error &&
        /^(?:timeClock|worker)\.[A-Za-z]+$/u.test(failure.message) &&
        parsePinnedOperationCatalog(view.projections.operation.payload).some(
          (candidate) =>
            candidate.operationId ===
              current.action.steps[0]?.operation.targetId &&
            'timeClock' in candidate &&
            candidate.timeClock !== undefined,
        )
          ? failure.message
          : null;
      if (clockCode) {
        const mine =
          current.data.timeClock && current.data.timeClock !== 'failed'
            ? current.data.timeClock
            : null;
        const recordId = current.data.record.recordId;
        const sentence = timeClockSentence(clockCode, {
          name: mine?.name ?? null,
          typeLabel: entityWords(current.data.record.entityId),
          here: mine?.entries.find((e) => e.recordId === recordId) ?? null,
          elsewhere: mine?.entries.find((e) => e.recordId !== recordId) ?? null,
          stageStop: current.data.clockStop ?? null,
          asked: (
            clockAsksOf(designOf(view), current.data.record.entityId)?.atEnd ??
            []
          )
            .filter(
              ({ kind }) =>
                clockCode !== 'timeClock.photoMissing' || kind === 'photo',
            )
            .filter(({ fieldId }) => {
              const { missing } = failure as { missing?: readonly string[] };
              return !missing || missing.includes(fieldId);
            })
            .map(({ label }) => `“${label ?? ''}”`),
          approved: (failure as { said?: { by: string; at: string } }).said,
          tied: tiedRate(view, current.data.record.entityId, failure),
          payRate:
            payRateOperation(view, current.data.record.entityId)
              ?.operationId === current.action.steps[0]?.operation.targetId,
        });
        return taskDocument(
          () =>
            `<div role="alert" data-time-clock-refusal><p>${h(sentence)}</p></div>${back}`,
        );
      }
      const code = current.next === 0 ? bookingCode(failure) : null;
      const firstOperation = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find(
        (candidate) =>
          candidate.operationId === current.action.steps[0]?.operation.targetId,
      ) as { booking?: { operation?: string; slotId?: string } } | undefined;
      const slot = firstOperation?.booking?.slotId;
      // BOOKING-SLOT-UI-3: a state-limit refusal names the limited role and
      // its states (a set's member, not the set's root).
      const limit =
        code === 'booking.ownerStateNotAllowed'
          ? allowedStates(
              view,
              current.action.steps[0]?.operation.targetId ?? '',
            )
          : null;
      const limitSlot =
        limit?.slotIds.length === 1 ? limit.slotIds[0] : undefined;
      // WORK-LOG: a work-log refusal speaks in plain words naming the person;
      // the entry-step codes return to "1 · Enter details" (generic marks).
      const logCode =
        current.next === 0 &&
        (firstOperation as { workLog?: unknown } | undefined)?.workLog
          ? workLogCode(failure)
          : null;
      const viewerName =
        current.data.viewer && current.data.viewer !== 'failed'
          ? current.data.viewer.name
          : null;
      const logRefusal = logCode
        ? {
            sentence: workLogSentence(logCode, {
              name: viewerName,
              typeLabel: entityWords(current.data.record.entityId),
            }),
            returnsToEntry: workLogReturnsToEntry(logCode),
          }
        : null;
      // ACCOUNTING-WIRING-2 review fix L3: what the person reviewed changed
      // before the confirmation reached the ledger (a bank month's items or
      // reference, an intercompany plan). Back to the entry step, which
      // reviews again from the same inputs.
      const reviewChanged =
        current.next === 0 && reviewChangedRefusal(failure)
          ? {
              sentence:
                'This changed since you reviewed it. Review again before you confirm.',
              returnsToEntry: true,
            }
          : null;
      // MONEY-TO-BANK-1: another person banked or undid it first.
      const depositSentence =
        current.next === 0 ? depositChangedSentence(failure) : null;
      const depositChanged = depositSentence
        ? { sentence: depositSentence, returnsToEntry: true }
        : null;
      // TAKE-QUANTITY-1: the Take step refused before it wrote anything; its
      // sentence names only lines and slips of this record. Back to the boxes.
      const takeRefused =
        asksTakeQuantities(current.action) &&
        failure instanceof Error &&
        failure.name === 'LineStockDraftRefusal'
          ? { sentence: failure.message, returnsToEntry: true }
          : null;
      // BOOKING-EDGES-1: an exchange was refused by a rule on the action of the
      // one that goes out, met only now. All of it went back: another one can
      // be chosen.
      const moveRefused =
        current.next === 0 && firstOperation?.booking?.operation === 'swap'
          ? moveRefusalOf(failure)
          : undefined;
      // HIRE-RIGHT-1: why a hand-over is refused: the status its unit is in, or
      // who has had it since, as far as this person may read either.
      const refusedUnit =
        slot &&
        firstOperation?.booking?.operation === 'start' &&
        (code === 'booking.resourceBlocked' ||
          code === 'booking.capacityTaken') &&
        current.data.bookings?.status === 'ready'
          ? current.data.bookings.slots.get(slot)?.resourceId
          : null;
      const since = Date.parse(
        current.prepared?.when?.instant ?? new Date().toISOString(),
      );
      const because = refusedUnit
        ? ((
            await notAvailable(
              view,
              slot!,
              [refusedUnit],
              statusWords(slotBinding(view, slot!)!.resourceEntity),
              {
                start: new Date(
                  Math.min(since, Date.now() - 60_000),
                ).toISOString(),
                end: new Date().toISOString(),
              },
              current.data.scope,
              gateways.queryGateway.invoke.bind(gateways.queryGateway),
              (fieldId) =>
                presentedField(view, fieldId)?.kind === 'textFieldType',
              (entityId) => resourceLabel(view, entityId),
            )
          )?.get(refusedUnit) ?? null)
        : null;
      // RECORD-FOLLOWS-2: what follows changed since it was read, or cannot be
      // done: all of it went back, and the dates are reviewed again.
      const followsRefused =
        current.next === 0 &&
        (current.prepared?.dates || current.prepared?.exchange)
          ? failure instanceof RecordFollowsReview
            ? { sentence: FOLLOWS_AGAIN, returnsToEntry: true }
            : failure instanceof RecordFollowsRefusal
              ? {
                  sentence: plainRefusalSentence(failure)!,
                  returnsToEntry: true,
                }
              : null
          : null;
      const refusal =
        followsRefused ??
        (moveRefused && {
          sentence: moveRefused.message,
          returnsToEntry: true,
        }) ??
        reviewChanged ??
        depositChanged ??
        takeRefused ??
        logRefusal ??
        (code && slot
          ? bookingRefusal(
              code,
              firstOperation?.booking?.operation ?? '',
              {
                unit: bookingUnitWords(slot),
                owner: ownerLabel(surface),
                role:
                  slotBinding(view, limitSlot ?? slot)?.roleLabel ?? 'booking',
                zone: bookingZone(current.data),
                pinnedDeadline:
                  reviewedBooking && 'unit' in reviewedBooking
                    ? reviewedBooking.deadline
                    : null,
                verb: bookingVerbWords(
                  firstOperation?.booking?.operation ?? 'change',
                ),
                handedOverAt: bookingHandedOverAt(failure),
                states: limit?.words ?? null,
                stated: Boolean(current.prepared?.when?.instant),
                because:
                  code === 'booking.notPaid'
                    ? (refusalDetails(failure).why ?? null)
                    : because === 'not free then'
                      ? null
                      : because,
                ...(code === 'booking.invalidStart' &&
                  startWords(current.data.bookings, slot, since)),
              },
              Date.now(),
            )
          : null);
      if (refusal?.returnsToEntry && !current.action.rows) {
        // The first step was refused: nothing committed, the journal goes.
        if (current.journaled) {
          await gateways
            .taskJournal!.close(view, token!)
            .catch(() => undefined);
          current.journaled = false;
        }
        current.confirmed = false;
        current.plan = Object.freeze(
          current.action.steps.map((_, step) => ({ step, row: null })),
        );
        current.keys = current.action.steps.map(() => randomUUID());
        current.stepInputs = [];
        current.next = 0;
        current.prepared = null;
        ++current.preparation;
        if ('besideTime' in refusal && refusal.besideTime)
          whenProblem = refusal.sentence;
        else bookingNotice = refusal.sentence;
      } else if (refusal)
        return taskDocument(
          () =>
            `<div role="alert" data-booking-refusal><p>${h(refusal.sentence)}</p></div>${previewInputs()}${back}`,
        );
      else {
        // SIGNIN-CARE-1: which journals stop the close, and the way out.
        if (current.next === 0 && reversalStopsClose(failure)) {
          const company = current.data.record.recordId;
          const asked = current.stepInputs[0]?.arguments as
            Readonly<Record<string, unknown>> | undefined;
          const words = await closeStoppedWords(
            view,
            gateways.journalReversals,
            company,
            asked?.date,
          );
          const items = words.journals.map((journal) => {
            const page = lineRecordPage(view, journal.entityId);
            const name = page
              ? `<a href="${h(linePageHref(view, page, journal.recordId, company))}">${h(journal.name)}</a>`
              : h(journal.name);
            return `<li>${name}${h(journal.when)}</li>`;
          });
          return taskDocument(
            () =>
              `<div role="alert" data-close-stopped="reversals"><p>${h(words.why)}</p>${items.length ? `<ul>${items.join('')}</ul>` : ''}${words.more ? `<p>${h(words.more)}</p>` : ''}<p>${h(words.wayOut)}</p></div>${previewInputs()}${back}`,
          );
        }
        // BILL-TAKEN-1: the first step's engine said no, in its own words.
        const words =
          current.next === 0
            ? (engineRefusalSentence(failure) ??
              stockDifferenceRefusal(failure) ??
              // PICK-LIST-1: stock typed in later than the company allows.
              lateStockSentence(failure))
            : null;
        if (words)
          return taskDocument(
            () =>
              `<div role="alert" data-plain-refusal><p>${h(words)}</p></div>${previewInputs()}${back}`,
          );
        const ref = operationMessageRef(failure);
        const rule = runningOperationId
          ? validationRefusalForOperation(view, runningOperationId, failure)
          : undefined;
        // CLOSED-WORDS-1: why, in words, and what to do. A refusal that undid
        // its own step never says that something may have been done.
        const listed = refusalWords(failure);
        const refused =
          !rule &&
          listed?.certain &&
          !current.resumed &&
          typedRefusal(failure) &&
          !['LineStockDraftRefusal', 'ReceiptCostRefusal'].includes(
            (failure as Error).name,
          );
        if (refused && current.next === 0)
          return taskDocument(
            () =>
              `<div role="alert" data-plain-refusal><p>${h(listed.sentence)}</p></div>${previewInputs()}${back}`,
          );
        // COUNT-BOOKS-1: Reverse makes and reviews its count before it posts.
        const later =
          stockDifferenceRefusal(failure) ??
          lateStockSentence(failure) ??
          (refused ? listed.sentence : null);
        if (later)
          return taskDocument(
            () =>
              `<div role="alert" data-plain-refusal><p>${h(later)}</p><p>The steps before this one are done and stay done.</p></div>${previewInputs()}<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button name="taskStage" value="retry">Retry same request</button></form>${back}`,
          );
        error =
          'The operation could not be verified. Earlier steps may have committed. Retry uses the same inputs and request keys; inspect the order if needed.';
        return taskDocument(
          () =>
            `<div role="alert" ${rule ? 'data-form-validation-refusal' : messageAttributes(ref)}>${rule ? `<p>${h(rule.message)}</p>` : messageBody(ref, 'Operation', 'h2', false, saidForGeneral(ref, listed?.sentence))}</div>${rule && current.next === 0 ? '' : compositionMessage('COMPOSITION_UNCERTAIN', 'alert')}${previewInputs()}${rule ? '' : `<form class="composition-task-footer" method="post" action="${h(url)}">${hidden}<button name="taskStage" value="retry">Retry same request</button></form>`}${back}`,
        );
      }
    } finally {
      current.busy = false;
    }
  }
  if (current.confirmed) return uncertain();
  // LOT-SERIAL-2: what each row's item needs, and what is free to choose from.
  const shownNumbers = await loadNumbers(current.inputs, current.rowInputs);
  const shownOneNumber = new Map<string, NumbersOf>();
  for (const input of headerInputs)
    if (input.presentation?.kind === 'stockNumbers')
      shownOneNumber.set(
        input.inputId,
        await loadOneNumber(input, current.inputs),
      );
  // SHOP-STOCK-1: the first time a row's lots are offered, the ones that end
  // first are filled in, each only as far as the rows before left of it. What
  // a person left empty after that stays empty.
  const startingLots = new Map<string, string>();
  if (numbersPlan) {
    const shared = new SharedLots();
    const offered = (rowId: string) =>
      Object.keys(submission).some((name) =>
        name.startsWith(rowField(numbersInput!.inputId, rowId) + CHOSEN),
      );
    // What was chosen already comes off first, whichever row it is on.
    for (const chosen of [true, false])
      for (const [rowId, { mode, onHand }] of shownNumbers) {
        if (mode !== 'batch' || !onHand || onHand === 'withheld') continue;
        const row = current.rowInputs[rowId];
        const quantity =
          canonicalDecimal(row?.[numbersPlan.quantity] ?? '') ?? '0';
        const value = row?.[numbersInput!.inputId] ?? '';
        if (offered(rowId) || value) {
          const read = readNumbers(value, mode, quantity);
          if (chosen && 'entries' in read) shared.take(read.entries, onHand);
        } else if (!chosen)
          startingLots.set(rowId, numbersText(shared.first(onHand, quantity)));
      }
  }
  return taskDocument(() => {
    // Focus opens on the first input with a problem (autofocus without the
    // script), so the operator lands where the correction is needed.
    let focusTaken = false;
    const focus = (problem: string | undefined) => {
      const takes = !!problem && !focusTaken;
      if (takes) focusTaken = true;
      return takes;
    };
    const controls = ordered(
      askedInputs.filter((input) => input.inputId !== move?.inputId),
    ).map((input) => {
      if (input.inputId === needless.count)
        return `<input type="hidden" name="${h(input.inputId)}" value="1">`;
      const presentation = input.presentation;
      const problem = fieldErrors.get(input.inputId);
      const takesFocus = presentation?.kind !== 'derived' && focus(problem);
      const invalid = problem
        ? ` aria-invalid="true" aria-describedby="${h(input.inputId)}-error"${takesFocus ? ' data-task-initial-focus autofocus' : ''}`
        : '';
      const required = input.required ? ' required' : '';
      const value = current.inputs[input.inputId] ?? '';
      let control: string;
      let unknownFree = '';
      let addHere = '';
      const offeredHere = displayOffers?.inputs[input.inputId];
      if (offeredHere?.options.length)
        return `<div class="composition-input">${renderOfferedInput(input, offeredHere, value, invalid, input.required)}${problem ? `<small class="field-error" id="${h(input.inputId)}-error">${h(problem)}</small>` : ''}</div>`;
      if (input.type === 'interval')
        return renderIntervalInput(
          input.inputId,
          input.label,
          value,
          intervalEntries[input.inputId] ??
            // HIRE-CORRECT-1: the dates the booking has now.
            (!value && submission.taskStage !== 'prepare'
              ? bookedEntry(input, (renderData ?? current.data).bookings)
              : null) ??
            // BOOKING-EDGES-1 (N3): until the person types, the record's own.
            (!value && input.periodFrom && submission.taskStage !== 'prepare'
              ? (recordPeriod(
                  input.periodFrom,
                  (fieldId) =>
                    recordValue((renderData ?? current.data).record, fieldId),
                  bookingZone(current.data),
                )?.entry ?? null)
              : null),
          bookingZone(current.data),
          problem,
          intervalOffsets[input.inputId] ?? {},
          takesFocus,
        );
      if (input.type === 'reference' && input.query && input.labelField) {
        const choices = displayChoices[input.inputId] ?? [];
        const hold = holdInputs(view, current.action);
        // A declared record default preselects only until a value is submitted.
        const chosen =
          current.inputs[input.inputId] ??
          referenceDefault(input, renderData, choices);
        control = `<select name="${h(input.inputId)}"${required}${invalid}><option value="">Select…</option>${referenceOptions(view, choices, input.labelField.targetId, chosen, hold?.resourceInputId === input.inputId ? displayTaken : null, hold?.resourceInputId === input.inputId ? displayHeld : undefined)}</select>`;
        const listed = registeredSemanticQueryFromPinnedView(
          view,
          input.query.targetId,
        );
        // NEW-BESIDE-1: what a Task may choose from is asked again at its review.
        addHere = besideButton(
          besideOffer(
            view,
            listed?.sourceEntityId,
            filledLink(current.action, input.inputId),
          ),
          input.inputId,
          {
            chosen: {
              [input.inputId]: BESIDE_CHOSEN,
              taskStage: 'draw',
            },
            cancelled: { taskStage: 'draw' },
          },
        );
        // Not known is said, never shown as free.
        if (
          hold?.resourceInputId === input.inputId &&
          choices.length &&
          !displayTaken
        )
          unknownFree = `<small class="form-hint" data-task-free-unknown>Which of these are free could not be checked here. ${h(taskLabel(current.action, renderData))} still refuses one that is not.</small>`;
      } else if (presentation?.kind === 'derived')
        // Read-only: taken from the selected row, never from the submission.
        control = `<output class="derived-value" data-derived-input>${h(renderData ? taskColumnText(renderData, presentation.column) : '—')}</output>`;
      else if (presentation?.kind === 'choice')
        control = renderChoice(
          presentation,
          ` name="${h(input.inputId)}"${required}${invalid}`,
          value || choiceDefault(input, renderData),
          { required: input.required, keepCurrent: false, label: input.label },
        );
      else if (presentation?.kind === 'stockNumbers') {
        const { mode, onHand } = shownOneNumber.get(input.inputId)!;
        // An item that is not followed is asked for nothing.
        if (mode === 'none' && !problem) return '';
        control = renderOneNumber(input.inputId, onHand, value, invalid);
      } else if (presentation?.kind === 'multiline')
        control = `<textarea name="${h(input.inputId)}" rows="3"${required}${invalid}>${h(value)}</textarea>`;
      else if (utcInstantInput(view, current.action, input)) {
        // The explicit-UTC picker, to the second; a reviewed value shows as
        // it was entered, without the zone the label already names.
        const shown = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)/u.exec(
          displayInputs[input.inputId] ?? '',
        );
        control = `<input type="datetime-local" step="1" name="${h(input.inputId)}" value="${h(shown?.[1] ?? '')}"${required}${invalid}>`;
      } else if (stating && input.type === 'instant') {
        control = `<input type="datetime-local" step="60" name="${h(input.inputId)}" value="${h(displayInputs[input.inputId] ?? '')}"${required}${invalid}>`;
        unknownFree = `<small class="form-hint">A time of the company’s business calendar${statedZone ? `, ${h(statedZone)}` : ''}.</small>`;
      } else {
        const bound =
          input.type === 'text'
            ? boundInputField(view, current.action, input.inputId)
            : null;
        const numeric =
          input.type === 'quantity' ||
          (bound !== null && DECIMAL_KINDS.includes(bound.kind));
        const offered = displaySuggestions[input.inputId] ?? [];
        const list = `${input.inputId}-offered`;
        control = `<input name="${h(input.inputId)}" value="${h(displayInputs[input.inputId] ?? '')}"${required}${numeric ? ' inputmode="decimal" autocomplete="off"' : ''}${offered.length ? ` list="${h(list)}" autocomplete="off"` : ''}${invalid}>${offered.length ? `<datalist id="${h(list)}" data-task-offered>${offered.map((value) => `<option value="${h(value)}"></option>`).join('')}</datalist>` : ''}`;
      }
      // The problem describes the input (aria-describedby); it is not part of
      // its accessible name, so it sits after the label.
      const utc = utcInstantInput(view, current.action, input) ? ' (UTC)' : '';
      return `<div class="composition-input"><label class="field">${h(input.label)}${utc}${control}</label>${addHere}${unknownFree}${problem ? `<small class="field-error" id="${h(input.inputId)}-error">${h(problem)}</small>` : ''}</div>`;
    });
    if (move)
      controls.unshift(
        renderWhenInput(
          move.operation,
          current.when ??
            // HIRE-CORRECT-1: until the person types, what is recorded.
            recordedMoment(
              current.action,
              firstStepBooking(view, current.action),
              (renderData ?? current.data).bookings,
            ) ??
            recordedWhen(
              move.operation,
              current.action,
              (renderData ?? current.data).bookings,
            ),
          bookingZone(current.data),
          whenProblem,
          focus(whenProblem),
        ),
        ...(move.operation === 'swap' && openPause(pausesOf())
          ? [
              `<div class="composition-input"><label class="field">Marked as down<select name="${END_PAUSE}">${END_PAUSE_CHOICES.map(([value, label]) => `<option value="${value}"${(value === 'no') === Boolean(current.keepsPause) ? ' selected' : ''}>${h(label)}</option>`).join('')}</select></label></div>`,
            ]
          : []),
        ...(endPassed(
          view,
          current.action,
          (renderData ?? current.data).bookings,
          Date.now(),
        )
          ? [
              renderWhenInput(
                'newEnd',
                current.newEnd ?? { at: '', offset: '' },
                bookingZone(current.data),
                newEndProblem,
                focus(newEndProblem),
              ),
            ]
          : []),
        ...(move.operation === 'pause'
          ? [
              renderWhenInput(
                'until',
                current.until ?? { at: '', offset: '' },
                bookingZone(current.data),
                untilProblem,
                focus(untilProblem),
              ),
            ]
          : []),
      );
    // A multi-row Task's rows: one line each, its figures for context and an
    // input for each value asked per row, named with the line it belongs to.
    // Rows start empty; the fill control fills them on the server, so it works
    // without script, and a hidden default keeps Enter reviewing the Task.
    let rows = '';
    if (taskRowsDeclared && rowsDataset) {
      const fresh = renderData?.children.find(
        (child) => child.definition.datasetId === taskRowsDeclared.datasetId,
      );
      const { primary, secondary, quantities } = rowColumns();
      const cardFact = compactCardFacts(
        [...secondary, ...quantities.filter((column) => !figureClass(column))],
        columnPriority,
      );
      const errorId = 'composition-task-rows-error';
      const numericRowInput = (input: (typeof perRowInputs)[number]) =>
        input.type === 'quantity' ||
        (input.type === 'text' &&
          DECIMAL_KINDS.includes(
            boundInputField(view, current.action, input.inputId)?.kind ?? '',
          ));
      rows = `<fieldset class="composition-task-rows" data-task-rows="${h(taskRowsDeclared.datasetId)}"${rowsError ? ` aria-describedby="${errorId}"` : ''}><legend>${h(rowsDataset.definition.label)}</legend>${taskRowsDeclared.fillLabel ? `<button type="submit" class="secondary-action" name="taskStage" value="fill" formnovalidate>${h(taskRowsDeclared.fillLabel)}</button>` : ''}${rowsError ? `<small class="field-error" id="${errorId}">${h(rowsError)}</small>` : ''}<div class="data-table-wrap"><table><thead><tr><th scope="col">${h(primary?.label ?? '')}</th>${quantities.map((column) => `<th scope="col" class="composition-quantity${figureClass(column)}">${h(column.label)}</th>`).join('')}${perRowInputs.map((input) => `<th scope="col"${input.presentation?.kind === 'derived' ? ' class="composition-task-derived"' : numericRowInput(input) ? ' data-cell-kind="number"' : ''}>${h(input.label)}</th>`).join('')}</tr></thead><tbody>${current.rowIds
        .map((rowId) => {
          const cells =
            (
              fresh?.rows.find((row) => row.record.recordId === rowId) ??
              frozenRow(rowId)
            )?.cells ?? {};
          const name = primary ? (cells[primary.columnId] ?? '—') : '—';
          const context = secondary[0]
            ? `, ${secondary[0].label} ${cells[secondary[0].columnId] ?? '—'}`
            : '';
          return `<tr data-compact-card="true" data-task-row="${h(rowId)}"><td data-cell-role="primary" data-column-label="${h(primary?.label ?? '')}"><strong>${h(name)}</strong>${secondary.length ? `<div class="composition-cell-secondary">${secondary.map((column) => `<span${cardFact(column)}><span class="composition-cell-label">${h(column.label)}</span> ${h(cells[column.columnId] ?? '—')}</span>`).join('')}</div>` : ''}</td>${quantities.map((column) => `<td data-cell-role="quantity" class="${figureClass(column).trim()}" data-column-label="${h(column.label)}"${cardFact(column)}>${h(cells[column.columnId] ?? '—')}</td>`).join('')}${perRowInputs
            .map((input) => {
              const key = rowField(input.inputId, rowId);
              const problem = rowErrors.get(key);
              const described = `${key}-error`;
              const message = problem
                ? `<small class="field-error" id="${h(described)}">${h(problem)}</small>`
                : '';
              if (input.presentation?.kind === 'derived')
                return `<td class="composition-task-derived" data-column-label="${h(input.label)}"><output class="derived-value" data-derived-input>${h(cells[input.presentation.column.columnId] ?? '—')}</output>${message}</td>`;
              if (input.presentation?.kind === 'stockNumbers') {
                const { mode, onHand } = shownNumbers.get(rowId) ?? {
                  mode: 'none' as const,
                  onHand: null,
                };
                return `<td data-cell-role="input" data-column-label="${h(input.label)}">${renderNumbers({ key, label: `${input.label}, ${name}${context}`, mode, onHand, value: (onHand === null ? sentNumbers(key, submission) : undefined) ?? ((current.rowInputs[rowId]?.[input.inputId] ?? '') || (startingLots.get(rowId) ?? '')), sent: submission, attributes: problem ? ` aria-invalid="true" aria-describedby="${h(described)}"${focus(problem) ? ' data-task-initial-focus autofocus' : ''}` : '' })}${message}</td>`;
              }
              const numeric = numericRowInput(input);
              return `<td data-cell-role="input" data-column-label="${h(input.label)}"${numeric ? ' data-cell-kind="number"' : ''}><input name="${h(key)}" value="${h(current.rowInputs[rowId]?.[input.inputId] ?? '')}" aria-label="${h(`${input.label}, ${name}${context}`)}"${numeric ? ' inputmode="decimal" autocomplete="off"' : ''}${problem ? ` aria-invalid="true" aria-describedby="${h(described)}"${focus(problem) ? ' data-task-initial-focus autofocus' : ''}` : ''}>${message}</td>`;
            })
            .join('')}</tr>`;
        })
        .join('')}</tbody></table></div></fieldset>`;
    }
    const stage = direct ? 'apply' : 'prepare';
    const label = direct
      ? taskLabel(current.action, current.data)
      : (current.action.presentation?.task?.confirmation.reviewLabel ??
        `Review ${taskLabel(current.action, current.data)}`);
    const liveReview = !direct;
    return `${bookingNotice ? `<div role="alert" data-booking-refusal><p>${h(bookingNotice)}</p></div>` : ''}${error ? `<div data-task-input-error>${compositionMessage('COMPOSITION_INPUT_INVALID', 'alert')}</div>` : ''}<form class="composition-inputs" method="post" action="${h(url)}" novalidate${liveReview ? ' data-task-live-review' : ''}>${hidden}${taskRowsDeclared?.fillLabel || besideDefault(controls.join(''), 'yes') ? `<button type="submit" class="sr-only" name="taskStage" value="${stage}" tabindex="-1" aria-hidden="true" data-task-default></button>` : ''}${displayOffers ? `<p data-task-offers-note>${h(displayOffers.note)}</p>` : ''}${controls.join('')}${rows}<section class="composition-task-after" aria-label="What this does"${current.action.stockImpacts ? ' data-task-entry-impact' : ''}><p class="eyebrow">What this does</p>${current.action.stockImpacts ? impactRows : `<p class="composition-task-consequence">${h(current.action.description)}</p>`}</section><footer class="composition-task-footer"><a class="secondary-action" href="${h(url)}">Cancel</a><button name="taskStage" value="${stage}">${h(label)}</button></footer></form>${liveReview ? '<section data-task-inline-review hidden aria-label="Review and confirm"></section>' : ''}`;
  });
}

/** The records a reference input offers. BOOKING-EDGES-1 (N7): the ones that
 * are not free for the hours shown stand apart, each with its reason; other
 * hours may suit them, so they can be chosen and are checked again. */
/** SMALL-CURES-1: what each of these is called where one of them is chosen. */
const referenceNames = (
  view: RequestRuntimeView,
  choices: readonly SemanticRecordDto[],
  labelField: string,
) =>
  choiceNames(
    view,
    readCompiledSurfaceManifest(view).surfaces,
    choices,
    (record) => {
      const value = recordValue(record, labelField);
      return value === null ? null : text(value);
    },
  );

function referenceOptions(
  view: RequestRuntimeView,
  choices: readonly SemanticRecordDto[],
  labelField: string,
  chosen: string,
  taken: ReadonlyMap<string, string> | null,
  held?: ReadonlyMap<string, string>,
): string {
  const names = referenceNames(view, choices, labelField);
  const option = (record: SemanticRecordDto) => {
    const why = taken?.get(record.recordId);
    const hold = held?.get(record.recordId);
    const label = `${names.get(record.recordId)!}${hold ? ` (${hold})` : ''}`;
    return `<option value="${h(record.recordId)}" ${chosen === record.recordId ? 'selected' : ''}>${h(why ? `${label} (not available: ${why})` : label)}</option>`;
  };
  const free = choices.filter((one) => !taken?.has(one.recordId));
  const rest = choices.filter((one) => taken?.has(one.recordId));
  return `${free.map(option).join('')}${rest.length ? `<optgroup label="Not available for these hours">${rest.map(option).join('')}</optgroup>` : ''}`;
}

export const isTextField = (
  view: RequestRuntimeView,
  fieldId: string,
): boolean => presentedField(view, fieldId)?.kind === 'textFieldType';

/** DELIVER-UNIT-1: the stage or state a unit is in, by the owner's label. */
export function keptWords(
  view: RequestRuntimeView,
  { fieldId, value }: { readonly fieldId: string; readonly value: string },
): string {
  const field = presentedField(view, fieldId);
  return (
    (field?.kind === 'enumFieldType'
      ? field.options.find(({ optionId }) => optionId === value)?.label
      : undefined) ?? 'marked unavailable'
  );
}

type AskedTime = StatableMove['operation'] | 'until' | 'newEnd';
/** What a form calls the time it asks for. */
const whenLabel = (operation: AskedTime): string =>
  ({
    start: 'When it was handed over',
    return: 'When it came back',
    swap: 'When they were exchanged',
    pause: 'Since when it did not work',
    resume: 'When it worked again',
    stop: 'When the charge stops',
    goOn: 'When the charge goes on',
    until: 'Until when it did not work',
    newEnd: 'Until when it is out now',
    correctStart: 'When it was really handed over',
    correctEnd: 'When it really came back',
    collected: 'When it was collected',
    correctStop: 'When the charge really stopped',
    correctCollected: 'When it was really collected',
  })[operation];

/** BOOKING-TIMES-1: one optional time, the zone named under it. */
export function renderWhenInput(
  operation: AskedTime,
  typed: { readonly at: string; readonly offset: string },
  zone: string | null,
  problem: string,
  focus: boolean,
): string {
  const label = whenLabel(operation);
  const corrects = operation.startsWith('correct');
  const until = operation === 'until';
  const newEnd = operation === 'newEnd';
  const [atName, offsetName] = until
    ? [UNTIL_AT, UNTIL_OFFSET]
    : newEnd
      ? [NEW_END, NEW_END_OFFSET]
      : [WHEN_AT, WHEN_OFFSET];
  const errorId = `${atName}-error`;
  const offsets = repeatedOffsets(typed.at, zone);
  const invalid = problem
    ? ` aria-invalid="true" aria-describedby="${errorId}"${focus ? ' data-task-initial-focus autofocus' : ''}`
    : '';
  const which = offsets.length
    ? `<label class="field">Which ${h(typed.at.slice(11, 16))}?<select name="${offsetName}" required><option value="">Choose the offset</option>${offsets.map((o) => `<option value="${String(o)}"${typed.offset === String(o) ? ' selected' : ''}>${h(offsetLabel(o))}</option>`).join('')}</select></label>`
    : '';
  return `<div class="composition-input" data-task-when-input${problem ? ' data-task-when-refused' : ''}><label class="field">${h(label)}<input type="datetime-local" step="60" name="${atName}" value="${h(typed.at)}"${invalid}></label>${problem ? `<small class="field-error" id="${errorId}">${h(problem)}</small>` : ''}${which}<small class="form-hint">${until ? 'Leave this empty if it still does not work.' : newEnd ? 'Its booked end has passed. The booking moves to this end with the hand-over, or neither happens.' : `${corrects ? 'What is recorded now is filled in; change it.' : operation === 'stop' ? 'Leave this empty if it stops now; it may be a day still to come.' : 'Leave this empty if it happens now.'}${zone ? ` Times are in ${h(zone)}, the business calendar.` : ''}${corrects ? '' : ' An earlier time needs a note.'}`}</small></div>`;
}

/** T1's control. */
/** Two datetime-local fields, the zone named under them, offsets when asked. */
function renderIntervalInput(
  inputId: string,
  label: string,
  value: string,
  entry: IntervalEntry | null,
  zone: string | null,
  problem: string | undefined,
  offsets: {
    readonly start?: readonly number[];
    readonly end?: readonly number[];
  },
  focus: boolean,
): string {
  const stored = intervalValue(value);
  const shown = (part: 'start' | 'end') =>
    entry?.[part] ?? (stored ? stored[part].slice(0, 16) : '');
  const errorId = `${inputId}-error`;
  const invalid = problem
    ? ` aria-invalid="true" aria-describedby="${h(errorId)}"`
    : '';
  const field = (part: 'start' | 'end', first: boolean) => {
    const name = part === 'start' ? 'Start' : 'End';
    const choices = offsets[part];
    const chosen =
      entry?.[part === 'start' ? 'startOffset' : 'endOffset'] ?? '';
    return `<label class="field">${name}<input type="datetime-local" step="60" name="${h(intervalField(inputId, part))}" value="${h(shown(part))}" required${invalid}${first && focus ? ' data-task-initial-focus autofocus' : ''}></label>${
      choices?.length
        ? `<label class="field">Which ${h(shown(part).slice(11, 16))}?<select name="${h(intervalField(inputId, part === 'start' ? 'startOffset' : 'endOffset'))}" required><option value="">Choose the offset</option>${choices.map((o) => `<option value="${String(o)}"${chosen === String(o) ? ' selected' : ''}>${h(offsetLabel(o))}</option>`).join('')}</select></label>`
        : ''
    }`;
  };
  return `<fieldset class="composition-input composition-interval" data-task-interval="${h(inputId)}"><legend>${h(label)}</legend>${field('start', true)}${field('end', false)}<small class="form-hint">${zone ? `Times are in ${h(zone)}, the business calendar.` : 'The business calendar has no time zone yet.'}</small>${problem ? `<small class="field-error" id="${h(errorId)}">${h(problem)}</small>` : ''}</fieldset>`;
}

export const taskTransportError =
  '<p role="alert" data-task-transport-error hidden>The task response is unavailable. You can retry this step or refresh the page.</p>';

async function referenceChoices(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  scope: string | null,
  input: Action['inputs'][number],
  /** The page's own record, which an `excludeRecord` input never offers. */
  recordId: string,
): Promise<SemanticRecordDto[]> {
  if (!input.query || !input.labelField)
    throw new Error('Reference input is undeclared');
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    input.query.targetId,
  );
  if (!definition || definition.queryType !== 'list')
    throw new Error('Reference input requires a list');
  const records: SemanticRecordDto[] = [];
  let cursor: string | null = null;
  const relationLabels = await lineNameJoins(
    view,
    readCompiledSurfaceManifest(view).surfaces,
    gateways.queryGateway,
    input.query.targetId,
    scope,
  );
  // Declared eligibility narrows the list before paging, as a draft editor
  // picker's does; an executor that did not apply it cannot echo it.
  const relatedFilter = input.eligibility
    ? {
        queryId: input.eligibility.queryId,
        relationId: input.eligibility.relationId,
        fieldFilters: input.eligibility.filters.map((filter) => ({
          fieldId: filter.fieldId,
          value: filter.value,
        })),
      }
    : undefined;
  do {
    const page: ReturnType<typeof requireSharedListResult<SemanticRecordDto>> =
      requireSharedListResult(
        await query(
          view,
          gateways,
          input.query.targetId,
          scope,
          {
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: definition.maximumResultCount,
              search: '',
              sort: [],
              relationLabels: relationLabels.map((label) => ({ ...label })),
              ...(relatedFilter ? { relatedFilter } : {}),
            },
          },
          { acceptNamesOnly: true },
        ),
      );
    const applied = page.listCoverage.relatedFilter;
    if (
      relatedFilter &&
      (applied?.queryId !== relatedFilter.queryId ||
        applied.relationId !== relatedFilter.relationId ||
        applied.fieldFilters?.length !== relatedFilter.fieldFilters.length ||
        relatedFilter.fieldFilters.some(
          (filter, index) =>
            applied.fieldFilters?.[index]?.fieldId !== filter.fieldId ||
            applied.fieldFilters[index]?.value !== filter.value,
        ))
    )
      throw new Error('Reference eligibility was not applied');
    if (
      page.records.some((record) =>
        fieldHidden(record, input.labelField?.targetId ?? ''),
      )
    )
      throw new Error('Reference choices are not shown to this person');
    records.push(...page.records);
    if (
      page.listCoverage.hasMore &&
      (!page.records.length ||
        cursor === page.listCoverage.nextCursor ||
        records.length > 1000)
    )
      throw new Error('Reference choices are incomplete');
    cursor = page.listCoverage.nextCursor;
  } while (cursor !== null);
  // A duplicate is never merged into itself (CATALOG-EXTRAS): the record is
  // not offered, so a submitted choice of it is refused as unavailable.
  return [
    ...(await withRecordsApart(
      view,
      readCompiledSurfaceManifest(view).surfaces,
      input.excludeRecord
        ? records.filter((record) => record.recordId !== recordId)
        : records,
      (queryId, one) =>
        workspaceGet(view, gateways.queryGateway, queryId, scope, one),
    )),
  ];
}

/**
 * An optional review step for a Task's typed inputs (STOCK-ACCOUNT-SETUP-1).
 * `review` answers null for an action it does not review; otherwise it
 * resolves what was typed to the values the confirmed input binds and what
 * the review shows for each, or refuses in plain words. `suggestions`
 * offers values for a text input. The gateway decides which actions are its
 * own; the Task names no action.
 */
/**
 * TASKS-SURVIVE-1 S1: a confirmed Task's journal in the database (0214). The
 * private part is returned only by `claim`, to the person who started the
 * Task, presenting its token.
 */
export interface TaskJournalGateway {
  /**
   * BATCH-249D: one boundary of a confirmed Task in one statement: the
   * opening with the first run's input, the run that committed with what it
   * produced, then the next run's input (returned as stored) or the end.
   */
  write(
    view: RequestRuntimeView,
    token: string,
    boundary: {
      readonly opening?: {
        readonly surfaceId: string;
        readonly actionId: string;
        readonly recordId: string;
        readonly label: string;
        readonly runLabels: readonly string[];
        readonly frame: Readonly<Record<string, ImmutableJsonValue>>;
      };
      readonly done?: {
        readonly run: number;
        readonly produced: ImmutableJsonValue;
      };
      readonly next?: {
        readonly run: number;
        readonly input: ImmutableJsonValue;
        /** BATCH-249F (J2): this write's attempt id (BATCH-249E). */
        readonly attempt: string;
      };
      readonly finish?: true;
    },
  ): Promise<ImmutableJsonValue>;
  claim(
    view: RequestRuntimeView,
    token: string,
  ): Promise<{
    readonly releaseId: string;
    readonly fence: number;
    readonly surfaceId: string;
    readonly actionId: string;
    readonly recordId: string;
    readonly frame: Readonly<Record<string, ImmutableJsonValue>>;
    readonly nextRun: number;
    readonly runCount: number;
    readonly steps: readonly {
      readonly run: number;
      readonly input: ImmutableJsonValue;
      readonly produced: ImmutableJsonValue;
      readonly committed: boolean;
    }[];
  } | null>;
  /** Whether a write with this run's own request key committed. */
  committed(
    view: RequestRuntimeView,
    token: string,
    key: string,
  ): Promise<{ readonly recordId: string | null } | null>;
  /**
   * BATCH-249E: the step `attempt` wrote was refused by its own door; true
   * when the database found the refusal certain and recorded it.
   */
  refused(
    view: RequestRuntimeView,
    token: string,
    run: number,
    attempt: string,
    reason: string,
  ): Promise<boolean>;
  close(view: RequestRuntimeView, token: string): Promise<void>;
  /** TASKS-SURVIVE-3 (M3): ends an unfinished Task; null when not allowed. */
  dismiss(
    view: RequestRuntimeView,
    journalId: string,
    mayEdit: boolean,
    dismisserName: string | null,
    /** BATCH-249F: only when the database holds it refused right now. */
    refusedOnly?: boolean,
  ): Promise<{
    readonly label: string;
    readonly done: readonly string[];
    readonly never: readonly string[];
    readonly unknown: readonly string[];
  } | null>;
  onRecord(
    view: RequestRuntimeView,
    recordId: string,
  ): Promise<
    readonly {
      readonly journalId: string;
      readonly actionId: string;
      readonly label: string;
      readonly starterName: string | null;
      readonly startedByMe: boolean;
      readonly startedAt: Date;
      readonly releaseId: string;
      readonly fence: number;
      readonly runLabels: readonly string[];
      readonly nextRun: number;
      readonly runCount: number;
      readonly uncertain: boolean;
      readonly started: boolean;
      readonly running: boolean;
      readonly refusedReason: string | null;
    }[]
  >;
}

/**
 * TASKS-SURVIVE-1: the browser keeps a reviewed Task's token in a cookie of
 * its own per record and action, so the record page can finish the Task
 * after a restart. HttpOnly, same-site only; cleared when the Task is done.
 * TASKS-SURVIVE-3 (M2): the person is part of the name, as a digest (never a
 * readable id), so a second person reviewing the same Task in the same
 * browser never overwrites the first person's token.
 */
export function taskCookieName(
  view: Pick<RequestRuntimeView, 'tenantId' | 'environmentId' | 'principalId'>,
  recordId: string,
  actionId: string,
): string {
  return `northstar-task-${createHash('sha256').update(`${view.tenantId}\n${view.environmentId}\n${view.principalId}\n${recordId}\n${actionId}`).digest('hex').slice(0, 24)}`;
}
/** How long a reviewed Task's token cookie lives without a newer response. */
export const TASK_COOKIE_SECONDS = 7 * 24 * 3600;
/**
 * A Finish pressed on the record page presents the cookie's token: the one
 * this person's browser holds for that record and action (behind the staff
 * ingress the cookie carries the `__Host-` prefix).
 */
export function withTaskCookieToken(
  view: Pick<RequestRuntimeView, 'tenantId' | 'environmentId' | 'principalId'>,
  submission: Readonly<Record<string, string>>,
  requestUrl: string,
  cookieHeader: string | undefined,
): Readonly<Record<string, string>> {
  if (
    submission.taskStage !== 'finish' ||
    submission.taskToken ||
    !submission.compositionAction ||
    !cookieHeader
  )
    return submission;
  const record = new URL(
    requestUrl,
    'http://surface-runtime.local',
  ).searchParams.get('record');
  if (!record) return submission;
  const name = taskCookieName(view, record, submission.compositionAction);
  for (const part of cookieHeader.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if ((key === name || key === `__Host-${name}`) && value.length)
      return { ...submission, taskToken: value.join('=') };
  }
  return submission;
}
export function renderTaskJournals(
  journals: readonly TaskJournalNotice[] | 'failed',
  url: string,
  mayEdit: boolean,
  zone: string | null = null,
): string {
  if (journals === 'failed')
    return '<p role="alert" data-task-journal>Unfinished tasks could not be loaded.</p>';
  return journals
    .map((journal) => {
      const who = journal.startedByMe
        ? 'you'
        : (journal.starterName ?? 'another person');
      const when = companyMomentWords(journal.startedAt.toISOString(), zone);
      const list = (labels: readonly string[]) =>
        labels.length ? labels.map((label) => h(label)).join(', ') : 'none';
      const finish = journal.moved
        ? '<p>The application went live in another version since this task started. The steps done stay done; it cannot be finished under the new version.</p>'
        : journal.startedByMe
          ? `<form method="post" action="${h(url)}"><input type="hidden" name="compositionAction" value="${h(journal.actionId)}"><button name="taskStage" value="finish">${h(`Finish ${journal.label}`)}</button></form>`
          : `<p>Only ${h(who)} can finish it.</p>`;
      // TASKS-SURVIVE-3 (M3): the starter, or anyone who may edit the record.
      // BATCH-249B (P2): never while the Task may still be running
      // (BATCH-249E: a refused one is not running).
      const dismiss =
        !journal.running && (journal.startedByMe || mayEdit)
          ? `<form method="post" action="${h(url)}"><input type="hidden" name="compositionAction" value="${h(journal.actionId)}"><input type="hidden" name="taskJournal" value="${h(journal.journalId)}"><button class="secondary-action" name="taskStage" value="dismiss">${h(`Dismiss ${journal.label}`)}</button></form>`
          : '';
      // BATCH-249E: a refused step says so, with its reason, what stays done
      // and what was not done; starting the Task again is open to everyone.
      if (journal.refusedReason != null)
        return `<section class="composition-rail__group" data-task-journal-refused data-task-journal="${h(journal.actionId)}"><h3>Unfinished task</h3><p role="status"><strong>${h(journal.label)}</strong> was started by ${h(who)} at ${h(when)} and was refused at ${h(journal.remaining[0] ?? '')}: ${h(journal.refusedReason)}</p><p>Done, and staying done: ${list(journal.done)}.</p><p>Not done: ${list(journal.remaining)}.</p><p>${journal.startedByMe ? 'Starting it again dismisses this one first.' : 'It does not stop anyone starting it again.'}</p>${finish}${dismiss}</section>`;
      return `<section class="composition-rail__group" data-task-journal="${h(journal.actionId)}"><h3>Unfinished task</h3><p role="status"><strong>${h(journal.label)}</strong> was started by ${h(who)} at ${h(when)} and ${journal.running ? 'is still running. Dismiss is offered if it stays still for two minutes' : 'did not finish'}.</p><p>Done: ${list(journal.done)}.</p><p>Still to do: ${list(journal.remaining)}.</p>${journal.uncertain ? `<p>${h(journal.remaining[0] ?? '')} may already be done; finishing checks it and never does it twice.</p>` : ''}${finish}${dismiss}</section>`;
    })
    .join('');
}

/**
 * MONEY-TO-BANK-1: what a Task's own review offers to pick from, read as the
 * signed-in person. An input with offers is picked, not typed: one of them, or
 * with `many` any number, joined by commas. The note stands above the form.
 */
export interface TaskInputOffers {
  readonly note: string;
  readonly inputs: Readonly<
    Record<
      string,
      {
        readonly many: boolean;
        /** The list was cut short: a value it lacks may be typed. */
        readonly typed?: boolean;
        readonly options: readonly {
          readonly value: string;
          readonly label: string;
          /** LINES-MOVE-1: why it cannot be ticked; it is shown all the same. */
          readonly stop?: string;
        }[];
      }
    >
  >;
}
const offerField = (inputId: string, value: string) => `${inputId}@${value}`;
/** A submitted input: typed, or every offer ticked, still offered or not. */
export function submittedInput(
  submission: Readonly<Record<string, string>>,
  inputId: string,
): string {
  if (submission[inputId] !== undefined) return submission[inputId].trim();
  const prefix = offerField(inputId, '');
  return Object.keys(submission)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length))
    .join(', ');
}
export function renderOfferedInput(
  input: { readonly inputId: string; readonly label: string },
  offered: TaskInputOffers['inputs'][string],
  value: string,
  attributes: string,
  required: boolean,
): string {
  if (!offered.many && offered.typed) {
    const list = `${input.inputId}-offers`;
    return `<label class="field">${h(input.label)}<input name="${h(input.inputId)}" list="${h(list)}" autocomplete="off" value="${h(value)}"${required ? ' required' : ''}${attributes}></label><datalist id="${h(list)}">${offered.options.map((option) => `<option value="${h(option.value)}">${h(option.label)}</option>`).join('')}</datalist>`;
  }
  if (!offered.many)
    return `<label class="field">${h(input.label)}<select name="${h(input.inputId)}"${required ? ' required' : ''}${attributes}><option value="">Select…</option>${offered.options.map((option) => `<option value="${h(option.value)}"${option.value === value ? ' selected' : ''}>${h(option.label)}</option>`).join('')}</select></label>`;
  const ticked = new Set(value.split(',').map((one) => one.trim()));
  return `<fieldset data-task-offers${attributes}><legend>${h(input.label)}</legend><ul class="choice-list">${offered.options.map((option) => `<li><label><input type="checkbox" name="${h(offerField(input.inputId, option.value))}" value="yes"${option.stop ? ' disabled' : ticked.has(option.value) ? ' checked' : ''}> ${h(option.label)}${option.stop ? ` <small>stays: ${h(option.stop)}</small>` : ''}</label></li>`).join('')}</ul></fieldset>`;
}

export interface TaskInputReviewGateway {
  offers?(
    view: RequestRuntimeView,
    action: Action,
    recordId: string,
  ): Promise<TaskInputOffers | null>;
  suggestions(
    view: RequestRuntimeView,
    action: Action,
    recordId: string,
  ): Promise<Readonly<Record<string, readonly string[]>> | null>;
  review(
    view: RequestRuntimeView,
    action: Action,
    recordId: string,
    inputs: Readonly<Record<string, string>>,
    /** The page's company and the rows entered, with their values. */
    context?: {
      readonly company: string | null;
      readonly rows: readonly {
        readonly rowId: string;
        readonly values: Readonly<Record<string, unknown>>;
        readonly inputs: Readonly<Record<string, string>>;
      }[];
    },
  ): Promise<
    | null
    | {
        readonly kind: 'reviewed';
        readonly inputs: Readonly<Record<string, string>>;
        readonly shown: Readonly<Record<string, string>>;
        /**
         * Values the review keeps in the typed inputs, so "Edit inputs"
         * carries them to the next review (a review reference that the
         * next page of the same review must match).
         */
        readonly carried?: Readonly<Record<string, string>>;
        /** Values the per-row steps bind in place of the typed, by row. */
        readonly rowInputs?: Readonly<
          Record<string, Readonly<Record<string, string>>>
        >;
        /** Said on the review, before the confirmation. */
        readonly notice?: string;
        /** What the act would do, line by line. */
        readonly table?: {
          readonly summary: string;
          readonly columns: readonly string[];
          readonly rows: readonly (readonly string[])[];
        };
      }
    | { readonly kind: 'refused'; readonly message: string }
  >;
  /** What a person is told before confirming one operation on a record. */
  operationNotice?(
    view: RequestRuntimeView,
    operationId: string,
    recordId: string,
    company: string,
  ): Promise<string | undefined>;
}

/**
 * ACCOUNTING-WIRING-2 review fix L3: a refusal that says what the person
 * reviewed changed before the confirmation (a bank month's items or review
 * reference, an intercompany plan), anywhere in the error's cause chain, with
 * or without a detail after the code.
 */
const REVIEW_CHANGED =
  /(?:^|\s)(?:bank\.reviewChanged|bank\.outstandingChanged|ledger\.previewChanged|stockCost\.reviewChanged)(?::|$|\s)/u;
const refusedAs = (error: unknown, codes: RegExp): boolean => {
  for (let e: unknown = error, depth = 0; e && depth < 8; depth++) {
    const message = (e as { message?: unknown }).message;
    if (typeof message === 'string' && codes.test(message)) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
};
export const reviewChangedRefusal = (error: unknown): boolean =>
  refusedAs(error, REVIEW_CHANGED);

/**
 * MONEY-TO-BANK-1: what a person reads when somebody else banked the same
 * payment, or undid the same deposit, between their review and their
 * confirmation. Two deposits at the same moment end in the once-only index.
 */
export function depositChangedSentence(error: unknown): string | null {
  if (
    refusedAs(
      error,
      /\b(?:bank\.receiptAlreadyDeposited|bank\.notUndepositedReceipt)\b/u,
    )
  )
    return 'A chosen payment no longer waits to be banked: since you reviewed this it was put in another deposit, or voided. This deposit was not posted. Choose again from what still waits.';
  if (refusedAs(error, /\bbank\.depositVoided\b/u))
    return 'This deposit was already undone since you reviewed it. It was not undone twice.';
  return null;
}

/**
 * A record as a Task's journal stores it: without labour (LABOUR-COST-2), so
 * a labour figure is never written down. Every record the journal takes goes
 * through here: the reviewed ones its opening carries (BATCH-251, J1) and
 * what each step produced.
 */
function withoutLabour(record: SemanticRecordDto): SemanticRecordDto {
  const kept: {
    labourCost?: unknown;
    finishedGoods?: unknown;
    costPlan?: unknown;
    partsFor?: unknown;
  } = {
    ...record,
  };
  delete kept.labourCost;
  // MAKE-STOCK-1: nor what a record's goods cost.
  delete kept.finishedGoods;
  delete kept.costPlan;
  delete kept.partsFor;
  return kept as unknown as SemanticRecordDto;
}
/** What a Task's journal stores of a step's read-back. */
export function journalReadBack(record: SemanticRecordDto): ImmutableJsonValue {
  return withoutLabour(record) as unknown as ImmutableJsonValue;
}

/** LOT-SERIAL-2: what one line's numbers are asked against. */
interface NumbersOf {
  readonly mode: StockNumberMode;
  /** Null: typed. `withheld`: this person may not read stock there. */
  readonly onHand: StockNumbersAtPlace | 'withheld' | null;
}

/**
 * NEXT-STEP-1: the page of the one record a finished Task made, whatever made
 * it: a document its button drafts, or a record of another type that its step
 * reads back. Null where it made none or several, where a step of it ran
 * somewhere else, or where this person may not open it.
 */
async function madePage(
  view: RequestRuntimeView,
  gateways: CompositionGateways,
  session: TaskSession,
  pageOf: ((made: MadeRecord) => Promise<MadePage | null>) | undefined,
): Promise<(MadePage & { readonly recordId: string }) | null> {
  const presses = session.made ?? [];
  if (!pageOf || !presses.length || presses.length !== session.plan?.length)
    return null;
  const { record } = session.data;
  const found = new Map<string, MadeRecord>();
  const drafts = new Set(
    parsePinnedOperationCatalog(view.projections.operation.payload)
      .filter(insertsWhatItReadsBack)
      .map((one) => one.operationId),
  );
  try {
    for (const { operationId, key, result, readBack } of presses) {
      const made =
        readBack.entityId !== record.entityId
          ? // One that was there before was only moved on.
            readBack.revision === 1 || drafts.has(operationId)
            ? [readBack]
            : []
          : ((await gateways.madeByPress?.(view, operationId, key, result)) ??
            []);
      for (const one of made) found.set(`${one.entityId} ${one.recordId}`, one);
    }
    const [one, more] = [...found.values()];
    if (!one || more) return null;
    const page = await pageOf(one);
    return page && { ...page, recordId: one.recordId };
  } catch {
    // What was done stands; only the way to it is not shown.
    return null;
  }
}

/** NEXT-STEP-1: one record that a press made, where a person can open it. */
export interface MadePage {
  readonly href: string;
  readonly title: string;
  /** The press had something to say that is read before going on. */
  readonly says?: boolean;
}

export interface CompositionGateways {
  /** NEXT-STEP-1: the records a press made, by its own receipt. */
  readonly madeByPress?: MadeByPressGateway;
  /** EXCHANGE-ASKS-1: whether a record is signed, before its hand-over. */
  readonly documents?: Pick<DocumentGateway, 'signatures'> | null;
  readonly receiptRootKids?: readonly string[];
  /** SIGNIN-CARE-1: the journals a close is refused for. */
  readonly journalReversals?: JournalReversalsGateway;
  /** LINE-OWED-1: what a record's stock lines took and are still owed. */
  readonly lineStockPosition?: LineStockPositionGateway;
  /** EVERY-LINKED-1: what is billed of a line so far, before the press. */
  readonly unbilledLines?: UnbilledLinesGateway;
  /** LOT-SERIAL-2: how items are followed, and the numbers free at a place. */
  readonly stockNumbers?: StockNumbersGateway;
  /** LOT-EXPIRY-1: which lots a Task brings in, and the day of each. */
  readonly dailyStock?: Pick<DailyStockGateway, 'arriving' | 'setDates'>;
  /** CLOSE-LIST-1: what a step waits for, before its yes. */
  readonly readyBefore?: ReadyBeforeGateway;
  /** RETURN-PART-2: what one confirmed slip took and is still out. */
  readonly slipStockPosition?: SlipStockPositionGateway;
  /** RETURN-CREDIT-1: whether billed goods that came back can be credited. */
  readonly returnCredit?: ReturnCreditGateway;
  /** COUNT-BOOKS-1: what a posted count or stock document booked. */
  readonly stockDifferences?: StockDifferencesGateway;
  readonly taskInputReview?: TaskInputReviewGateway;
  /** HIRE-CORRECT-1: what a record would cost for the dates it could have. */
  readonly chargesSoFar?: {
    readonly forDates?:
      | ((
          view: RequestRuntimeView,
          input: DatesPriceRequest,
        ) => Promise<DatesPrice>)
      | undefined;
  };
  readonly taskJournal?: TaskJournalGateway;
  readonly recordApprovals?: RecordApprovalGateway;
  readonly pressTold?: Pick<PressToldGateway, 'zoneOf'>;
  /** ASKED-SHORT-1: keeps what a review found not to be had. */
  readonly askedShort?: AskedShortGateway;
  readonly timeClock?: TimeClockPageGateway;
  /** BUTTON-ACTS-1: every engine action behind a company's own button. */
  readonly stepButtons?: Pick<StepButtonGateway, 'offered'>;
  /** WORK-LOG: the signed-in person's display name (the viewer value). */
  readonly viewer?: ViewerPageGateway;
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: SemanticOperationGateway;
  readonly operationMediation: SemanticOperationMediationAuthority;
}
interface CompositionResponse {
  readonly html: string;
  readonly statusCode: number;
}

/** Re-exported for the record form post (CUSTOMIZE-6), which may not import control semantics directly. */
export { DECIMAL_KINDS, canonicalDecimal } from './control-semantics.js';

/**
 * The app-shell indicator (§6.4): the viewer's own open clocks with a Clock
 * out button each. It never shows another person's entry; a record the
 * viewer can no longer read is named only by its type.
 */
export function renderTimeClockIndicator(
  mine: TimeClockMineView | null,
  typeLabel: (entityId: string) => string,
  now: Date,
  /** The page the person is on; Clock out returns there. */
  returnTo?: string,
  /** CLOCKS-1: the day was not ended yet, because a job's clock runs. */
  askJobToo = false,
  /** TIME-RULES-1: what its clock asks of this person, in the company's words,
   * and the page of the record, where it is answered. */
  asked: (entry: TimeClockOpenEntryView) => {
    readonly words: readonly string[];
    readonly href: string | null;
    /** Breaks are not asked for here any more: a running one ends here. */
    readonly endBreak?: boolean;
  } = () => ({ words: [], href: null }),
): string {
  if (!mine || mine.entries.length === 0) return '';
  const onJob = mine.entries.find((entry) => !entry.day);
  const rows = mine.entries
    .map((entry) => {
      const where = entry.title ?? `a ${typeLabel(entry.entityId)}`;
      const open = Math.max(
        0,
        Math.floor((now.getTime() - Date.parse(entry.startedAt)) / 1000),
      );
      const words = entry.stale
        ? entry.day
          ? `Your day runs for ${duration(open)}. Forgot to end it?`
          : `Clocked in for ${duration(open)}. Forgot to clock out?`
        : `${entry.day ? 'Your day' : 'Clocked in'} · ${where} · since ${wallTime(entry.startedAt, entry.zone)}${entry.onBreakSince ? ` · on a break since ${wallTime(entry.onBreakSince, entry.zone)}` : ''}`;
      const { words: owed, href, endBreak } = asked(entry);
      const answer = owed.length
        ? ` <span data-time-clock-asks>To be filled in: ${h(owed.join(', '))}${href ? ` <a href="${h(href)}">Open it</a>` : ''}</span>`
        : '';
      return `<li data-time-clock-entry="${h(entry.entryId)}"><span>${h(words)}</span>${answer}<form method="post" action="/?timeClock=clockOut"><input type="hidden" name="entryId" value="${h(entry.entryId)}"><input type="hidden" name="entryRevision" value="${String(entry.revision)}">${returnTo ? `<input type="hidden" name="returnTo" value="${h(returnTo)}">` : ''}${entry.day && askJobToo && onJob ? `<input type="hidden" name="jobToo" value="yes"><button type="submit">${h(`End the day and the clock on ${onJob.title ?? `a ${typeLabel(onJob.entityId)}`}`)}</button>` : `<button type="submit">${entry.day ? 'End the day' : 'Clock out'}</button>`}${entry.onBreakSince && endBreak ? ' <button type="submit" name="breakOnly" value="yes">End the break</button>' : ''}</form></li>`;
    })
    .join('');
  const jobs = mine.entries.filter((entry) => !entry.day).length;
  const heading =
    jobs > 1 ? `<p>Clocked in to ${String(jobs)} records</p>` : '';
  return `<section class="time-clock-indicator" data-time-clock-indicator role="status" aria-label="Your clock">${heading}<ul>${rows}</ul></section>`;
}

/** One card of the work log: every string escaped, never markup (W11, W29). */
function renderWorkLogCard(row: WorkLogReadRow): string {
  const header = cardHeaderText(row);
  const marks = [
    row.workerLinked ? '' : 'not linked to a worker',
    row.kind === 'withdrawal' ? 'Withdrawn' : '',
  ].filter(Boolean);
  const { shown, rest } = foldedBody(row.body ?? '');
  const body = rest
    ? `<details class="work-log-fold"><summary><span class="work-log-body">${h(shown)}</span> <span>Show all</span></summary><span class="work-log-body">${h(rest)}</span></details>`
    : `<span class="work-log-body">${h(shown)}</span>`;
  return `<article class="work-log-entry" data-work-log-entry="${h(row.entryId)}"><p class="work-log-header">${h(header)}</p>${row.body === null ? '' : `<div class="work-log-text">${body}</div>`}${marks.length ? `<p class="muted">${h(marks.join(' · '))}</p>` : ''}</article>`;
}

/** The record page's Work log (§6.3), newest first, rendered from the read's rows. */
export function renderWorkLog(section: WorkLogSectionView): string {
  const label = h(section.label);
  if (section.rows === null)
    return `<section class="panel work-log" data-work-log><h2>${label}</h2><p>The work log could not be read. Try again.</p></section>`;
  const hint = section.hasDiscussion
    ? `<p class="muted">${h(WORK_LOG_DISCUSSION_HINT)}</p>`
    : '';
  if (section.rows.length === 0)
    return `<section class="panel work-log" data-work-log><h2>${label}</h2>${hint}<p>${h(emptyStateSentence(section.categoryLabels))}</p></section>`;
  const cards = newestFirst(section.rows).map(renderWorkLogCard);
  const first = cards.slice(0, WORK_LOG_PAGE_SIZE).join('');
  const older = cards.slice(WORK_LOG_PAGE_SIZE).join('');
  return `<section class="panel work-log" data-work-log><h2>${label}</h2>${hint}${first}${older ? `<details class="work-log-older"><summary>Show older</summary>${older}</details>` : ''}</section>`;
}

const uncheckedNote = (onHand: StockNumbersAtPlace): string => {
  const note = bookingsNote(onHand);
  return note ? ` <small data-stock-numbers-unchecked>${h(note)}</small>` : '';
};

/** One number for one line: picked where it is on hand, typed coming in. */
export function renderOneNumber(
  name: string,
  onHand: StockNumbersAtPlace | 'withheld' | null,
  value: string,
  attributes: string,
): string {
  if (onHand === 'withheld')
    return `<span data-stock-numbers="withheld">${h(NUMBERS_WITHHELD)}</span>`;
  if (onHand === null)
    return `<input name="${h(name)}" value="${h(value)}" autocomplete="off" data-stock-numbers="typed"${attributes}>`;
  const rows = onHand.rows.filter((row) => row.free !== '0');
  const more = moreNumbers(onHand);
  const unchecked = uncheckedNote(onHand);
  const words = (row: StockNumberOnHand) =>
    `${canonicalDecimal(row.free) ?? row.free} free${expiryWords(row)}`;
  if (more)
    return `<input name="${h(name)}" value="${h(value)}" list="${h(name)}-listed" autocomplete="off" data-stock-numbers="searched"${attributes}><datalist id="${h(name)}-listed">${rows.map((row) => `<option value="${h(row.number)}">${h(words(row))}</option>`).join('')}</datalist> <small data-stock-numbers-more>${h(more)}</small>${unchecked}`;
  return `<select name="${h(name)}" data-stock-numbers="chosen"${attributes}><option value="">${rows.length ? 'Select…' : 'No number is free here'}</option>${rows.map((row) => `<option value="${h(row.number)}"${row.number === canonicalStockTrackingNumber(value) ? ' selected' : ''}>${h(row.number)} (${h(words(row))})</option>`).join('')}</select>${unchecked}`;
}

/** The row's control: nothing for an item that is not followed. */
export function renderNumbers(options: {
  readonly key: string;
  readonly label: string;
  readonly mode: StockNumberMode;
  /** Null when the numbers are typed; the place's stock when they are chosen. */
  readonly onHand: StockNumbersAtPlace | 'withheld' | null;
  readonly value: string;
  /** What this very request sent, so a refused series stays in its boxes. */
  readonly sent?: Readonly<Record<string, string>>;
  readonly attributes: string;
}): string {
  const { key, label, mode, onHand, value, attributes, sent } = options;
  if (mode === 'none')
    return '<span class="muted" data-stock-numbers="none">Not tracked</span>';
  const example = mode === 'unit' ? 'One serial to a line' : 'L-17 = 12';
  if (onHand === null)
    return `<textarea name="${h(key)}" rows="${mode === 'unit' ? '3' : '2'}" aria-label="${h(label)}" data-stock-numbers="typed" placeholder="${example}"${attributes}>${h(value)}</textarea>${mode === 'unit' ? renderSeries(key, label, '', sent) : ''}`;
  if (onHand === 'withheld')
    return `<span data-stock-numbers="withheld">${h(NUMBERS_WITHHELD)}</span>`;
  const rows = onHand.rows.filter((row) => row.free !== '0');
  if (!rows.length)
    return `<span data-stock-numbers="empty">No number is free here${onHand.booked ? `; ${String(onHand.booked)} booked` : ''}</span>${uncheckedNote(onHand)}`;
  const named = value.split('\n').filter(Boolean);
  const chosen = new Map(
    named.map((line) => {
      const match = /^(.*\S)\s+=\s+(\S+)$/u.exec(line);
      return [
        canonicalStockTrackingNumber(match?.[1] ?? line),
        match?.[2] ?? (mode === 'unit' ? '1' : ''),
      ] as const;
    }),
  );
  const listed = new Set(rows.map((row) => row.number));
  // A typed number that is free is ticked in the list; one that is not stays
  // where it was typed, beside what is wrong with it.
  const typed = named.filter(
    (line) =>
      !listed.has(canonicalStockTrackingNumber(namedNumbers(line)[0] ?? '')),
  );
  const more = moreNumbers(onHand);
  return `<div data-stock-numbers="chosen">${rows
    .map((row, index) => {
      const { number, free } = row;
      const name = `name="${h(key + CHOSEN + number)}"`;
      const first = index === 0 ? attributes : '';
      return mode === 'unit'
        ? `<label class="stock-number"><input type="checkbox" ${name} value="1"${chosen.has(number) ? ' checked' : ''}${first}> ${h(number)}</label>`
        : `<label class="stock-number">${h(number)} <small>${h(canonicalDecimal(free) ?? free)} free${h(expiryWords(row))}</small> <input ${name} value="${h(chosen.get(number) ?? '')}" inputmode="decimal" autocomplete="off" aria-label="${h(`${label}, ${number}`)}"${first}></label>`;
    })
    .join(
      '',
    )}${more || typed.length ? `<label class="stock-number"><small data-stock-numbers-more>${h(more ?? 'Any other number')}</small> <textarea name="${h(key)}" rows="2" placeholder="${example}" aria-label="${h(`${label}, any other number`)}">${h(typed.join('\n'))}</textarea></label>` : ''}${uncheckedNote(onHand)}</div>`;
}

/** LOT-EXPIRY-1: a day for each lot that comes in without one. */
export function renderArrivingLots(
  lots: readonly ArrivingLotView[],
  typed: Readonly<Record<string, string>>,
): string {
  return lots.length
    ? `<fieldset data-arriving-lots><legend>Use by</legend><p>The last day each lot is good. Leave a day empty when none is known; it can be entered later on the page of the item.</p>${lots
        .map((one) => {
          const name = arrivalDayName(one);
          return one.expires === null
            ? `<label class="stock-number">${h(one.item)} · lot ${h(one.lot)} <input type="date" name="${h(name)}" value="${h(typed[name] ?? '')}" data-arriving-lot="${h(one.lot)}"></label>`
            : `<p data-arriving-lot="${h(one.lot)}">${h(one.item)} · lot ${h(one.lot)} is good to ${h(one.expires)} already.</p>`;
        })
        .join('')}</fieldset>`
    : '';
}

/**
 * TIME-CLOCK §6.4: one read per page load of the viewer's own open clocks,
 * shown in the top bar with a Clock out button each. Only a release that
 * declares a time block reads it; an unreadable clock shows nothing.
 */
export async function withTimeClockIndicator<
  Page extends { readonly html: string; readonly statusCode: number },
>(
  page: Page,
  url: URL,
  clock: TimeClockPageGateway,
  run: (read: (view: RequestRuntimeView) => Promise<string>) => Promise<string>,
  /** The outcome of this browser's last clock-out post (a cookie), never a link. */
  outcome: string | null = null,
): Promise<Page> {
  const marker = '<header class="topbar" data-time-clock>';
  const at = page.html.indexOf(marker);
  const end = at < 0 ? -1 : page.html.indexOf('</header>', at);
  if (page.statusCode !== 200 || end < 0) return page;
  let indicator = '';
  try {
    indicator = await run(async (view) => {
      const mine = await clock.myOpenEntries(view as never);
      const notice = !outcome
        ? ''
        : `<p class="time-clock-notice" role="status">${h(
            outcome === 'clockedOut'
              ? `${mine.name ?? 'You'} clocked out.`
              : outcome === 'breakEnded'
                ? `The break of ${mine.name ?? 'you'} ended.`
                : timeClockSentence(outcome, { name: mine.name }),
          )}</p>`;
      return (
        notice +
        renderTimeClockIndicator(
          mine,
          entityWords,
          new Date(),
          `${url.pathname}${url.search}`,
          outcome === 'timeClock.jobRunning',
          (entry) => {
            const design = designOf(view);
            const ends =
              outcome !== null &&
              /^timeClock\.(?:toFillIn|photoMissing|jobToFillIn)$/u.test(
                outcome,
              )
                ? (clockAsksOf(design, entry.entityId)?.atEnd ?? []).map(
                    ({ fieldId }) => fieldId,
                  )
                : [];
            const page = lineRecordPage(view, entry.entityId);
            return {
              endBreak: !clockAsksOf(design, entry.entityId)?.breaks?.pressed,
              words: [...ends, ...(entry.owed ?? [])].map((about) =>
                askedWords(design, entry.entityId, about),
              ),
              href: page
                ? linePageHref(
                    view,
                    page,
                    entry.recordId,
                    entry.companyId ?? null,
                  )
                : null,
            };
          },
        )
      );
    });
  } catch {
    indicator = '';
  }
  return indicator
    ? {
        ...page,
        html: page.html.slice(0, end) + indicator + page.html.slice(end),
      }
    : page;
}

/**
 * TIME-TOTALS-1: the record page's cells of totals over clocked time (the
 * record's own, or a roll-up of them): "Hidden" when withheld (never a
 * number), otherwise the value and, while a clock runs, that it is in it and
 * what is billed, paid or booked.
 */
export function clockedTotalCells(
  rollups: readonly {
    readonly fieldId: string;
    readonly source?: string;
    readonly operator?: string;
    readonly aggregandTotal?: { readonly source?: string };
  }[],
  columns: readonly { readonly columnId: string; readonly field: string }[],
  cells: Readonly<Record<string, string>>,
  withheld: readonly string[],
  running: SemanticRecordDto['runningTime'] = {},
  /** The record's own figures: what has ended. */
  ended: SemanticRecordDto['values'] = {},
): Readonly<Record<string, string>> {
  const clocked = new Map(
    rollups
      .filter(
        (rollup) =>
          rollup.source === 'timeEntries' ||
          rollup.aggregandTotal?.source === 'timeEntries',
      )
      // LINE-HOST-1: over the record's own lines, a removed line is out too.
      .map((rollup) => [
        rollup.fieldId,
        !!rollup.aggregandTotal && rollup.source === undefined,
      ]),
  );
  const out: Record<string, string> = { ...cells };
  for (const { columnId, field } of columns) {
    if (!(columnId in out)) continue;
    if (clocked.has(field) && withheld.includes(field)) {
      out[columnId] = 'Hidden';
      continue;
    }
    const own = clocked.has(field) ? ended[field] : null;
    // A number of entries counts the ended ones; a running clock is none yet.
    const counted = rollups.some(
      (one) => one.fieldId === field && one.operator === 'count',
    );
    const time = running[field];
    const note = timeTotalNote(
      counted && time ? { ...time, with: null } : time,
      typeof own === 'string' ? own : null,
      clocked.get(field),
    );
    if (note) out[columnId] = `${out[columnId]!} · ${note}`;
  }
  return out;
}

/**
 * What a person is shown before they decide a record approval: the action or
 * change by name, the line, who asked and the proposed values, then the form.
 * The Record approvals page and the record page's own rail share it, so
 * neither offers Approve without saying what is approved (OWNER-APPROVER-1).
 */
export {
  groupedAmount,
  recordApprovalFieldLabels,
  recordApprovalLabel,
  stepFieldLabels,
};

const cardRows = (rows: readonly ApprovalRow[]) =>
  rows
    .map(
      ({ label, value, mark }) =>
        `<div><dt>${h(label)}</dt><dd${mark ? ` ${mark.name}${mark.value === undefined ? '' : `="${h(mark.value)}"`}` : ''}>${h(value)}</dd></div>`,
    )
    .join('');

/** The line a request is about, when it is not the record itself. */
export const recordApprovalTarget = (request: RecordApprovalRequest): string =>
  cardRows(approvalTargetRows(request));

/** Who asked, and every proposed value (or why none is shown). */
export const recordApprovalFacts = (
  request: RecordApprovalRequest,
  labels: ReadonlyMap<string, string>,
): string => {
  const over = approvalLinesOver(request);
  return (
    cardRows(approvalFactRows(request, labels)) +
    (over &&
      `<div data-approval-lines-over>${linesOverHtml(over, over.lead)}</div>`)
  );
};

/** What the request says about who decides or decided it, or nothing. */
export function recordApprovalDecider(request: RecordApprovalRequest): string {
  const sentence = approvalDeciderSentence(request);
  return sentence ? `<p data-approval-decider>${h(sentence)}</p>` : '';
}

/**
 * The decision form. BATCH-250A (review M2): no Approve for a record the
 * person may not read; Decline stays, and the sentence says who approves. The
 * owner is named only where the owner truly can approve this request.
 */
export function recordApprovalForm(
  operations: readonly RegisteredOperationDefinition[],
  request: RecordApprovalRequest,
  attribute = '',
): string {
  const replacement = request.status === 'APPROVED';
  const refusal = approvalRefusal(operations, request);
  const buttons = `${
    refusal?.for === 'amount'
      ? `<p data-approval-amount-refused>${h(refusal.sentence)}</p>`
      : refusal
        ? `<p data-approval-read-required>${h(refusal.sentence)}</p>${refusal.change ? `<p data-approval-read-change>${h(refusal.change)}</p>` : ''}`
        : `<button name="decision" value="APPROVED">${replacement ? 'Replace approval' : 'Approve'}</button>`
  }${replacement ? '' : '<button name="decision" value="DECLINED">Decline</button>'}`;
  return `<form method="post" action="/?recordApprovals"${attribute}><input type="hidden" name="approvalId" value="${h(request.approvalId)}"><label>Reason <textarea name="reason" required maxlength="1000"></textarea></label>${buttons}</form>`;
}
// ---------------------------------------------------------------------------
// FILL-FROM-FILE-2: the form's fillable set, its button and the fill route's
// target. One `fillableFieldIds` marks the inputs and builds the reader's
// schema, so the page and the route cannot disagree.

/**
 * THE fillable set of a record form: the inputs the form draws, the operation
 * accepts from a person and nothing else writes. Never bank or terms fields,
 * and never one that picks another record.
 */
export function fillableFieldIds(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  operation: CompiledSurfaceOperationBinding,
  mode: FillMode,
  labelOf: (fieldId: string) => string,
): string[] {
  const contract = fillInputContract(view, operation.operationId);
  if (!contract || operation.inputFields === null) return [];
  // With a stored layout the form draws only the fields it places.
  const layout = surface.layouts?.find((l) => l.body.mode === mode)?.body;
  // The owner hid "Fill from file" on this form in Customize.
  if (layout?.fillFromFile === false) return [];
  const placed = layout
    ? new Set(layout.sections.flatMap((s) => s.fields.map((f) => f.id)))
    : null;
  const rendered = new Map(
    operation.inputFields.map((field) => [field.fieldId, field]),
  );
  const writable = new Set(contract.writableFieldIds);
  const owned = new Set<string>([
    ...writerFilledFieldIds(view, operation.operationId),
    ...(operation.derivedFields ?? []).map((field) => field.fieldId),
    ...(mode === 'edit'
      ? [
          ...(contract.createOnlyFieldIds ?? []),
          ...(operation.createOnlyFieldIds ?? []),
        ]
      : []),
  ]);
  const dateTimes = dateTimeBindings(view.projections.surface.payload);
  const picksRecord = recordPickingFieldIds(view);
  return formFieldIds(surface).filter((fieldId) => {
    const field = rendered.get(fieldId);
    return (
      field !== undefined &&
      writable.has(fieldId) &&
      !owned.has(fieldId) &&
      !dateTimes.has(fieldId) &&
      !picksRecord.has(fieldId) &&
      (placed === null || placed.has(fieldId)) &&
      !isNeverFilled(fieldId, labelOf(fieldId)) &&
      isFillableKind(field.kind)
    );
  });
}

/**
 * Text fields whose value is another record's id, picked from a list on some
 * form: a file's words are never a record, so they are left out everywhere.
 */
function recordPickingFieldIds(view: RequestRuntimeView): ReadonlySet<string> {
  return new Set(
    readCompiledSurfaceManifest(view).surfaces.flatMap((surface) =>
      (surface.form?.references ?? []).map((reference) =>
        String(reference.field),
      ),
    ),
  );
}

/** Fields a write assigns, derives or resolves itself: never an input. */
export function writerFilledFieldIds(
  view: RequestRuntimeView,
  operationId: string,
): ReadonlySet<string> {
  const contract = fillInputContract(view, operationId);
  return new Set([
    ...(contract?.assignedFields ?? []).map((field) => field.fieldId),
    ...(contract?.derivedFields ?? []).map((field) => field.fieldId),
    ...(contract?.resolvedValues ?? []).map((rule) => rule.fieldId),
  ]);
}

function fillInputContract(
  view: RequestRuntimeView,
  operationId: string,
): RegisteredOperationInputContract | null {
  const definition = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === operationId);
  return definition?.lifecycle === 'active'
    ? (definition.inputContract ?? null)
    : null;
}

/** What the form draws beside a field's box: its one currency, its unit. */
function countedIn(view: RequestRuntimeView, fieldId: string) {
  const logical = presentedField(view, fieldId)?.logical;
  return {
    // A currency each record names for itself is not known before the save.
    currency:
      logical?.logicalType === 'money' && logical.currency?.kind === 'fixed'
        ? logical.currency.currencyCode
        : null,
    unit:
      logical?.logicalType === 'quantity'
        ? (logical.unit?.label ?? null)
        : null,
  };
}

/**
 * Every field and record picker the form draws, fillable or not: a file's
 * headings are judged by these names. Filling is by `fillableFieldIds` alone.
 */
function drawnFormFieldIds(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  mode: FillMode,
): string[] {
  const { relationInputs } = readCompiledSurfaceDataBinding(view, surface);
  const placed = surface.layouts
    ?.find((l) => l.body.mode === mode)
    ?.body.sections.flatMap((s) => s.fields.map((f) => f.id));
  return (
    placed ?? [
      ...formFieldIds(surface),
      ...(relationInputs.status === 'known'
        ? relationInputs.relationInputs.map((one) => one.relationId)
        : []),
    ]
  );
}

/** The fields as the reader is told about them: labels, types, options. */
function describeFillFields(
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  operationId: string,
  labelOf: (fieldId: string) => string,
  ids: readonly string[],
): FillField[] {
  const contract = fillInputContract(view, operationId);
  const byId = new Map(contract?.fields.map((f) => [f.fieldId, f]));
  const declared = new Map(
    (surface.form?.fields ?? []).map((f) => [String(f.fieldId), f]),
  );
  const shown = new Map(
    (surface.fields ?? []).map((f) => [f.fieldId, f as FillShownField]),
  );
  return ids.flatMap((fieldId) => {
    const field = byId.get(fieldId);
    if (!field || !isFillableKind(field.fieldKind)) return [];
    const help = (declared.get(fieldId) as { help?: unknown } | undefined)
      ?.help;
    return [
      {
        fieldId,
        label: labelOf(fieldId),
        help: typeof help === 'string' && help.trim() ? help : null,
        kind: field.fieldKind as FillableFieldKind,
        maximumLength: field.bounds.maximumLength,
        precision: field.bounds.precision,
        scale: field.bounds.scale,
        ...countedIn(view, fieldId),
        // The words the form offers; its reader maps them back to the option.
        options: field.enumOptionIds.map((id) => ({
          id,
          label:
            shown
              .get(fieldId)
              ?.options?.find((option) => option.optionId === id)?.label ?? id,
        })),
        allowedTexts: field.allowedTexts ?? null,
      },
    ];
  });
}

interface FillShownField {
  readonly options?: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
}

/** What a pop-up calls each input the person types, by the field it writes. */
const popupLabel = (popup: CompiledPopup) => (fieldId: string) =>
  popup.task?.inputs.find((input) => input.inputId === fieldId)?.label ??
  fieldId;

/**
 * A pop-up's fillable set: the inputs the person types, never one the button
 * takes from the record or fixes, on the same terms as a form's fields.
 */
export function popupFillableFieldIds(
  view: RequestRuntimeView,
  popup: CompiledPopup,
): string[] {
  const contract = fillInputContract(view, popupOperationId(popup.revision)!);
  if (!contract) return [];
  const writable = new Set(contract.writableFieldIds);
  const owned = new Set<string>([
    ...(contract.assignedFields ?? []).map((field) => field.fieldId),
    ...(contract.derivedFields ?? []).map((field) => field.fieldId),
    ...(contract.resolvedValues ?? []).map((rule) => rule.fieldId),
  ]);
  const dateTimes = dateTimeBindings(view.projections.surface.payload);
  const kinds = new Map(contract.fields.map((f) => [f.fieldId, f.fieldKind]));
  const labelOf = popupLabel(popup);
  const picksRecord = new Set<string>([
    ...recordPickingFieldIds(view),
    ...(popup.task?.inputs ?? [])
      .filter((input) => input.type === 'reference')
      .map((input) => input.inputId),
  ]);
  return popup.revision.inputs
    .filter(({ source }) => source.kind === 'userEntry')
    .map(({ binding }) => binding)
    .filter(
      (fieldId) =>
        writable.has(fieldId) &&
        !owned.has(fieldId) &&
        !dateTimes.has(fieldId) &&
        !picksRecord.has(fieldId) &&
        !isNeverFilled(fieldId, labelOf(fieldId)) &&
        isFillableKind(kinds.get(fieldId) ?? ''),
    );
}

const renderPopupFillButton = (
  view: RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  popup: CompiledPopup,
  recordId: string,
) =>
  renderFillButton({
    surfaceId: surface.surfaceId,
    operationId: popupOperationId(popup.revision)!,
    mode: 'popup',
    recordId,
    actionId: popup.revision.actionId,
    fieldIds: popupFillableFieldIds(view, popup),
  });

/** The button, drawn only where the fill route serves this request. */
export function renderFillButton(target: {
  readonly surfaceId: string;
  readonly operationId: string;
  /** `document`: a form with lines, by the name of the open draft. */
  readonly mode: FillMode | 'popup' | 'document';
  readonly recordId: string | null;
  readonly actionId?: string;
  /** Where files go on the saved record that the form shows. */
  readonly filesAt?: string | null;
  readonly fieldIds: readonly string[];
}): string {
  if (!formFillOffered() || target.fieldIds.length === 0) return '';
  const attributes = [
    ['data-form-fill', ''],
    ['data-fill-surface', target.surfaceId],
    ['data-fill-operation', target.operationId],
    ['data-fill-mode', target.mode],
    ['data-fill-record', target.recordId ?? ''],
    ['data-fill-action', target.actionId ?? ''],
    ...(target.filesAt ? [['data-fill-files', target.filesAt]] : []),
  ]
    .map(([name, value]) => ` ${name}="${h(value!)}"`)
    .join('');
  return `<div class="form-fill"${attributes} hidden><button type="button" class="secondary-action" data-fill-pick>Fill from file</button><input type="file" accept="application/pdf,image/jpeg,image/png,text/csv,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx" multiple hidden data-fill-input aria-label="Files to fill this form from"><button type="button" class="secondary-action" data-fill-photo hidden>Take photo</button><input type="file" accept="image/jpeg,image/png" capture="environment" hidden data-fill-camera aria-label="Photo to fill this form from">${filesHereOffered() ? '<button type="button" class="link-action" data-fill-here>From an email</button><select data-fill-here-list aria-label="A file of an email" hidden></select>' : ''}<span class="form-fill__status" role="status" aria-live="polite" data-fill-status>PDF, picture or spreadsheet. Nothing is saved until you save it yourself.</span><button type="button" class="link-action" data-fill-undo hidden>Undo fill</button><template data-fill-again-template><button type="button" class="secondary-action" data-fill-again>Add the photo</button></template><template data-fill-mark-template><button type="button" class="form-fill__mark" data-fill-mark></button><span class="form-fill__source" data-fill-source hidden></span></template></div>`;
}

/**
 * Resolves the browser's claim (surface, operation, mode, record, page)
 * against the pinned release, as this person, in the page's own company.
 * Every refusal happens here, before any file is read.
 */
export const resolveFormFillTarget = async (
  options: Parameters<FormFillTargetResolver>[0],
  view: RequestRuntimeView,
  claim: URLSearchParams,
  labelsOf: (
    surface: CompiledSurfaceDefinition,
    surfaces: readonly CompiledSurfaceDefinition[],
    mode: FillMode,
  ) => (fieldId: string) => string,
): Promise<FormFillTarget> => {
  const refuse = (): never => {
    throw new FileReadRefusal(404, FORM_FILL_UNAVAILABLE);
  };
  const str = (key: string) => claim.get(key) ?? '';
  const mode = str('mode');
  const { surfaces } = readCompiledSurfaceManifest(view);
  const surface = surfaces.find(
    (s) => s.surfaceId === str('surface') && s.lifecycle === 'active',
  );
  if (!surface || !['create', 'edit', 'popup'].includes(mode)) return refuse();
  const query = registeredSemanticQueryFromPinnedView(
    view,
    surface.dataSourceQueryId,
  );
  const popup =
    mode === 'popup'
      ? surface.popupActions?.find(
          ({ revision }) => revision.actionId === str('action'),
        )
      : undefined;
  const operation =
    mode === 'popup'
      ? undefined
      : readCompiledSurfaceDataBinding(view, surface).operations.find(
          (candidate) =>
            candidate.operationId === str('operation') &&
            candidate.intent === (mode === 'edit' ? 'update' : 'create'),
        );
  const operationId =
    (popup && popupOperationId(popup.revision)) ?? operation?.operationId;
  if (!query || !operationId) return refuse();
  // The company is the page's, proved through the person's workspace entry;
  // one the request merely names is never used.
  let scope: string | null = null;
  if (query.legalEntityScope) {
    const search = str('page');
    const company = await options.company(view, {
      surfaceId: surface.surfaceId,
      search: search.length <= 2000 ? search : '',
    });
    scope = company?.companyId ?? null;
    if (scope === null) return refuse();
  }
  if (mode !== 'create') {
    // The record is read as this person, and the change still applies to it.
    const recordId = str('record');
    if (!/^[0-9a-f-]{36}$/u.test(recordId)) return refuse();
    const result = await options.queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: surface.dataSourceQueryId,
        arguments: {
          recordId,
          includeArchived: false,
          ...(query.legalEntityScope
            ? { [query.legalEntityScope.operand.parameterId]: scope }
            : {}),
        },
      })
      .catch(() => null);
    const record =
      result?.outcome === 'exact' && result.records.length === 1
        ? result.records[0]
        : undefined;
    if (
      !record ||
      (operation &&
        evaluateRegisteredOperationPrecondition(
          operation.precondition,
          record.values,
        ).outcome !== 'holds')
    )
      return refuse();
    if (popup) {
      // Offered exactly as the page offers it, conditions included.
      const { search } = new URL(str('page') || '/', 'http://fill.local');
      const data = surface.composition
        ? await loadSurfaceComposition(
            view,
            surface,
            record,
            `/${search}`,
            scope,
            options,
          ).catch(() => undefined)
        : undefined;
      const offered = await availablePopups(
        view,
        [popup],
        record,
        scope,
        options.operationGateway,
        compositionValueResolver(data),
      );
      if (offered.length === 0) return refuse();
    }
  }
  const own = await options.operationGateway
    .previewTaskEligibility(view, [operationId], scope)
    .catch(() => 'ineligible');
  // ROLE-SHARED-2: whom a tick lets save it fills what the tick may write.
  const ticked =
    own === 'eligible' || popup
      ? null
      : await options.operationGateway
          .previewTickPress(
            view,
            operationId,
            mode === 'edit' ? str('record') : null,
          )
          .catch(() => null);
  const eligible = ticked?.companyIds.length ? 'eligible' : own;
  if (eligible !== 'eligible')
    throw new FileReadRefusal(
      403,
      'You cannot save this form, so it cannot be filled.',
    );
  const formMode = mode as FillMode;
  const labelOf = popup
    ? popupLabel(popup)
    : labelsOf(surface, surfaces, formMode);
  const fields = describeFillFields(
    view,
    surface,
    operationId,
    labelOf,
    popup
      ? popupFillableFieldIds(view, popup)
      : fillableFieldIds(view, surface, operation!, formMode, labelOf),
  ).filter(({ fieldId }) => !ticked || ticked.fields.has(fieldId));
  const filled = new Set(fields.map((field) => field.fieldId));
  const drawn = popup
    ? (popup.task?.inputs ?? []).map((input) => input.inputId)
    : drawnFormFieldIds(view, surface, formMode);
  return {
    formName: popup?.revision.label.text ?? surface.label,
    fields,
    others: drawn
      .filter((fieldId) => !filled.has(fieldId))
      // Nor is a name told that the form does not draw for them.
      .filter(
        (fieldId) =>
          !ticked ||
          ticked.fields.has(fieldId) ||
          fieldId === ticked.relationId,
      )
      .map((fieldId) => ({
        label: labelOf(fieldId),
        ...countedIn(view, fieldId),
      })),
  };
};

/**
 * The rehearsal is one transaction, so its reads come one after another; a
 * page's loader asks several at once.
 */
function oneAtATime<T extends object>(gateway: T): T {
  let last: Promise<unknown> = Promise.resolve();
  return new Proxy(gateway, {
    get(target, key) {
      const member: unknown = Reflect.get(target, key, target);
      if (typeof member !== 'function') return member;
      return (...args: unknown[]) => {
        const next = last.then(
          () => Reflect.apply(member, target, args) as unknown,
        );
        last = next.catch(() => undefined);
        return next;
      };
    },
  });
}

/**
 * STEPS-2 (b), (c): under the sentences, the table each posting step's own
 * button shows: the same rows, so nothing is left for the person to look up.
 */
export function stepFiguresHtml(
  lines: readonly LinkedActionReviewLine[],
  nameOf: (operationId: string) => string,
  table: (
    columns: readonly string[],
    rows: readonly (readonly string[])[],
  ) => string,
): string {
  return lines
    .flatMap(({ figures, operationId, stepId }) =>
      figures?.rows.length
        ? [
            `<section data-step-figures="${h(stepId)}"><h2>${h(nameOf(operationId))}: what is posted</h2>${table(figures.columns, figures.rows)}</section>`,
          ]
        : [],
    )
    .join('');
}

/** How many records and lines of a draft the review shows. */
const DRAFT_RECORDS = 5;
const DRAFT_LINES = 60;

/**
 * STEPS-1 (c): the drafts an action also makes, for its confirmation page.
 * Each is read while the review's rehearsal has it, through the person's own
 * reads, so a figure they may not see is not shown here either.
 */
export function stepDraftPages(
  view: RequestRuntimeView,
  surfaces: readonly CompiledSurfaceDefinition[],
  gateways: Pick<CompositionGateways, 'queryGateway' | 'operationGateway'>,
  company: string,
  typeLabel: (entityId: string) => string,
  /** COMPANY-RULES-1: steps a rule asks for; their record's own fields are
   * shown as well, because the rule's yes is about one figure of it. */
  ruled: ReadonlySet<string> = new Set(),
  /** LOST-UNIT-1B: steps that may add to what an earlier step made. It is then
   * shown as it stands after the last of them, once. */
  adding: ReadonlySet<string> = new Set(),
): {
  readonly describe: DescribeStepDraft;
  readonly html: () => string;
  readonly made: ReadonlyMap<string, string>;
} {
  let drawnParts: { readonly of: string; readonly html: () => string }[] = [];
  /** LOST-SAYS-1: the drawn lines, for a cell that a later step writes. */
  let drawnLines: {
    readonly recordId: string;
    readonly fields: readonly string[];
    readonly cells: string[];
  }[] = [];
  const made = new Map<string, string>();
  const described = new Set<string>();
  const serial = {
    queryGateway: oneAtATime(gateways.queryGateway),
    operationGateway: oneAtATime(gateways.operationGateway),
  };
  const page = (entityId: string) =>
    surfaces.find((surface) => {
      if (surface.surfaceRole !== 'record' || !surface.composition)
        return false;
      try {
        const { query } = readCompiledSurfaceDataBinding(view, surface);
        return query.queryType === 'get' && query.sourceEntityId === entityId;
      } catch {
        return false;
      }
    });
  const describe: DescribeStepDraft = async (draft) => {
    if (!draft.entityId) return undefined;
    const label = typeLabel(draft.entityId);
    made.set(draft.stepId, label);
    // STEPS-2: a step that posts it shows its figures, not the lines again.
    const drawn = draft.recordIds.every((id) => described.has(id));
    for (const id of draft.recordIds) described.add(id);
    if (drawn && draft.recordIds.length && !adding.has(draft.stepId))
      return undefined;
    const of = draft.recordIds.join(' ');
    if (of) drawnParts = drawnParts.filter((part) => part.of !== of);
    const parts = {
      push: (html: string | (() => string)) =>
        drawnParts.push({
          of,
          html: typeof html === 'string' ? () => html : html,
        }),
    };
    const surface = page(draft.entityId);
    const hidden = `<p data-step-draft="hidden">You may not read the ${h(label)} it drafts, so its lines are not shown here.</p>`;
    if (!surface?.composition) {
      parts.push(hidden);
      return undefined;
    }
    const { composition } = surface;
    const { query } = readCompiledSurfaceDataBinding(view, surface);
    const tables: StepDraftLines['tables'][number][] = [];
    const queryIds = new Set<string>();
    let whole = true;
    for (const recordId of draft.recordIds.slice(0, DRAFT_RECORDS)) {
      const record = await serial.queryGateway
        .invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            includeArchived: false,
            recordId,
            ...(query.legalEntityScope && {
              [query.legalEntityScope.operand.parameterId]:
                query.legalEntityScope.cardinality === 'exactlyOne'
                  ? company
                  : [company],
            }),
          },
        })
        .then((result) => result.records[0] ?? null)
        .catch(() => null);
      if (!record) {
        parts.push(hidden);
        return undefined;
      }
      if (ruled.has(draft.stepId)) {
        const labels = recordApprovalFieldLabels(view);
        const own = Object.entries(record.values).filter(
          ([fieldId, value]) => value !== null && labels.has(fieldId),
        );
        parts.push(
          `<section data-step-draft="${h(draft.entityId)}"><h2>${h(label)}</h2>${reviewPairs(
            own.map(([fieldId]) => labels.get(fieldId)!),
            [
              own.map(([fieldId, value]) =>
                String(
                  record.displayValues?.[fieldId] ??
                    displayFieldValue(view, record, fieldId, value),
                ),
              ),
            ],
          )}</section>`,
        );
      }
      const lines = composition.children.filter(
        ({ parent }) =>
          parent?.ownership === 'parentScopedChild' &&
          parent.value.source === 'record',
      );
      const data = await loadSurfaceComposition(
        view,
        {
          ...surface,
          composition: { ...composition, actions: [], children: lines },
        },
        record,
        '/',
        company,
        serial as never,
      );
      for (const child of data.children) {
        const columns = child.definition.columns;
        const shown = child.rows.slice(0, DRAFT_LINES);
        const rows = shown.map(({ cells }) =>
          columns.map((column) => cells[column.columnId] ?? '—'),
        );
        drawnLines.push(
          ...shown.map(({ record: line }, at) => ({
            recordId: line.recordId,
            fields: columns.map((column) => String(column.field ?? '')),
            cells: rows[at]!,
          })),
        );
        const title = `${label}: ${child.definition.label}`;
        const more = child.rows.length - shown.length;
        if (child.status === 'failed') whole = false;
        queryIds.add(child.definition.query.targetId);
        tables.push({
          title,
          columns: columns.map((column) => column.label),
          rows,
          ...(more ? { more } : {}),
        });
        const { entityId } = draft;
        parts.push(
          () =>
            `<section data-step-draft="${h(entityId)}"><h2>${h(title)}</h2>${
              child.status === 'failed'
                ? '<p>These lines could not be shown. Open the record and use its own button instead.</p>'
                : shown.length
                  ? reviewPairs(
                      columns.map((column) => column.label),
                      rows,
                    )
                  : '<p>No lines.</p>'
            }${more ? `<p>And ${String(more)} more lines.</p>` : ''}</section>`,
        );
      }
    }
    if (draft.recordIds.length > DRAFT_RECORDS)
      parts.push(
        `<p>And ${String(draft.recordIds.length - DRAFT_RECORDS)} more of ${h(label)}.</p>`,
      );
    // STEPS-2 (c): the same tables, for the approver of what is issued.
    return whole ? { tables, queryIds: [...queryIds] } : undefined;
  };
  return {
    describe: Object.assign(describe, {
      restart: () => {
        drawnParts = [];
        drawnLines = [];
        made.clear();
        described.clear();
      },
      fill: ({ fieldId, values }: LineCells) => {
        // Only an empty cell: one withheld from this person stays so.
        for (const { recordId, fields, cells } of drawnLines) {
          const at = fields.indexOf(fieldId);
          const value = values[recordId];
          if (at >= 0 && value !== undefined && cells[at] === '—')
            cells[at] = value;
        }
      },
    }),
    html: () => drawnParts.map(({ html }) => html()).join(''),
    made,
  };
}

/*
 * TOTALS-LINE-1: totals on the pages. A figure opens exactly the records it
 * counted, on the page of its own record; and the totals of many rows are read
 * at once, for a table of them. It names no record type: what a total counts
 * and which page a record has is read from the design.
 */
type TotalsGet = RegisteredQueryDefinition;

/** The page of a record type, and the read its totals come with. */
export function totalPage(
  view: RequestRuntimeView,
  entityId: string,
): {
  readonly surface: CompiledSurfaceDefinition;
  readonly get: TotalsGet;
} | null {
  for (const surface of readCompiledSurfaceManifest(view).surfaces) {
    if (surface.lifecycle !== 'active' || surface.surfaceRole !== 'record')
      continue;
    const get = registeredSemanticQueryFromPinnedView(
      view,
      surface.dataSourceQueryId,
    );
    if (get?.queryType === 'get' && get.sourceEntityId === entityId)
      return { surface, get };
  }
  return null;
}

/** The record type a total belongs to. */
export function typeOfTotal(
  view: RequestRuntimeView,
  fieldId: string,
): string | undefined {
  const { queries = [] } = view.projections.query.payload as unknown as {
    readonly queries?: readonly TotalsGet[];
  };
  return queries.find((query) =>
    [...(query.rollups ?? []), ...(query.derivedTotals ?? [])].some(
      (total) => total.fieldId === fieldId,
    ),
  )?.sourceEntityId;
}

const addressOf = (
  page: NonNullable<ReturnType<typeof totalPage>>,
  recordId: string,
  company: string | null,
  open?: { readonly fieldId: string; readonly offset?: number },
): string => {
  const to = new URLSearchParams({
    surface: page.surface.surfaceId,
    record: recordId,
  });
  const scope = page.get.legalEntityScope;
  if (scope && company) to.set(scope.operand.parameterId, company);
  if (open) {
    to.set('open', open.fieldId);
    if (open.offset) to.set('openFrom', String(open.offset));
  }
  return `/?${to.toString()}`;
};

/**
 * The way from a figure to its records, for the records of one type. Null
 * where the figure counts nothing a person can open, or says no figure.
 */
export function totalLinks(
  view: RequestRuntimeView,
  entityId: string,
  company: string | null,
): (record: SemanticRecordDto, fieldId: string) => string | null {
  const page = totalPage(view, entityId);
  if (!page || !(page.get.rollups?.length ?? 0)) return () => null;
  const formulas = new Set(
    page.get.derivedTotals?.map((total) => total.fieldId),
  );
  return (record, fieldId) => {
    if (!totalOpens(page.get, fieldId)) return null;
    const withheld = record.withheldFieldIds?.includes(fieldId) ?? false;
    // A total over records of which this person sees only their own: the figure
    // is not told, but their own part of it may be opened, where nothing else
    // it is worked out from is kept from them.
    const own = record.ownTotalFieldIds ?? [];
    const mine =
      withheld &&
      own.length > 0 &&
      [...totalsRead(page.get, [fieldId])].every(
        (id) =>
          formulas.has(id) ||
          own.includes(id) ||
          Object.hasOwn(record.values, id),
      );
    return (withheld ? mine : typeof record.values[fieldId] === 'string')
      ? addressOf(page, record.recordId, company, { fieldId })
      : null;
  };
}

/** A figure as a link, or as it stands. `html` is safe markup already. */
export const totalLink = (
  href: string | null | undefined,
  html: string,
): string =>
  !href
    ? html
    : html === h(NOT_SHOWN_FOR_ROLE)
      ? `${html}. <a data-total-opens href="${h(href)}">See your own</a>`
      : `<a data-total-opens href="${h(href)}">${html}</a>`;

/**
 * Totals of many records of one type, in one read under the person's own
 * rights, with where the named links of each lead. A right that is missing is
 * missing for all of them: `withheld`. Where one record's figure cannot be
 * worked out, the others still are. A read states only so many links, so more
 * of them are asked for in groups; a link whose group could not be read is
 * absent from `relationLabels`, never named as leading nowhere.
 */
export async function totalsOfRecords(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  entityId: string,
  recordIds: readonly string[],
  company: string | null,
  fieldIds: readonly string[],
  relationIds: readonly string[] = [],
): Promise<ReadonlyMap<string, SemanticRecordDto> | 'withheld'> {
  const page = totalPage(view, entityId);
  const ids = [...new Set(recordIds)];
  if (!page || !ids.length) return new Map();
  const { get } = page;
  const scope = get.legalEntityScope;
  const read = async (
    asked: readonly string[],
    links: readonly string[],
    totals: readonly string[],
  ) => {
    const [recordId, ...besides] = asked;
    const result = await gateway.invoke(
      view as Parameters<SemanticQueryGateway['invoke']>[0],
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: get.queryId,
        arguments: {
          recordId: recordId!,
          includeArchived: false,
          ...(links.length && { relationTargets: [...links] }),
          ...(scope &&
            company && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
        },
      },
      {
        onlyTotals: totalsRead(get, totals),
        ...(besides.length && { besides }),
      },
    );
    return result.records;
  };
  const found = new Map<string, SemanticRecordDto>();
  for (
    let from = 0;
    from === 0 || from < relationIds.length;
    from += MAXIMUM_RELATION_TARGETS
  ) {
    const links = relationIds.slice(from, from + MAXIMUM_RELATION_TARGETS);
    // The totals come with the first group; the next ones add their links.
    const totals = from === 0 ? fieldIds : [];
    const keep = (records: readonly SemanticRecordDto[]) => {
      for (const record of records) {
        const before = found.get(record.recordId);
        if (from === 0) found.set(record.recordId, record);
        else if (before)
          found.set(record.recordId, {
            ...before,
            relationLabels: {
              ...before.relationLabels,
              ...record.relationLabels,
            },
          });
      }
    };
    try {
      keep(await read(ids, links, totals));
    } catch (refused) {
      if (refused instanceof SemanticQueryPolicyDeniedError) return 'withheld';
      for (const id of ids)
        await read([id], links, totals).then(keep, () => {
          // This one says that it could not be read; the others stand.
        });
    }
  }
  return found;
}

/** What a total is called on the pages: by its column, or by a part's. */
export function totalName(view: RequestRuntimeView, fieldId: string): string {
  const { surfaces } = readCompiledSurfaceManifest(view);
  for (const surface of surfaces) {
    const label =
      surface.composition?.fields.find((one) => one.field === fieldId)?.label ??
      surface.list?.columns.find((one) => one.field === fieldId)?.label ??
      surface.layouts
        ?.flatMap(({ body }) => body.parts ?? [])
        .flatMap(({ entries }) => entries.flatMap(({ columns }) => columns))
        .find(
          ({ columnId, label: said }) =>
            said !== undefined &&
            recordColumnPath(columnId).via.length === 0 &&
            columnId === fieldId,
        )?.label;
    if (label) return label;
  }
  return 'This figure';
}

/** Which figure of this record an address opens; null when it names none. */
export function openedTotalOf(
  url: URL,
): { readonly fieldId: string; readonly offset: number } | null {
  const fieldId = url.searchParams.get('open') ?? '';
  const offset = Number(url.searchParams.get('openFrom') ?? '0');
  return /^[a-z][\w.]*:[\w.-]+$/u.test(fieldId) &&
    fieldId.length <= 180 &&
    Number.isSafeInteger(offset) &&
    offset >= 0 &&
    offset <= 100_000
    ? { fieldId, offset }
    : null;
}
export { RECORDS_PER_PAGE as TOTAL_RECORDS_PER_PAGE, isTotal };

/** What an opened figure says to who sees only their own of the records behind
 * it; of a figure over several types, which of its totals are theirs alone. */
export function ownWords(
  opened: Exclude<OpenedTotal, { readonly kind: 'withheld' }>,
  behind: readonly { readonly fieldId: string; readonly name: string }[],
): string {
  if (opened.kind === 'records')
    return opened.ownOnly
      ? 'You see only your own records here. This figure and this list are worked out from those alone.'
      : '';
  const mine =
    opened.kind === 'several'
      ? behind.filter(({ fieldId }) => opened.own.includes(fieldId))
      : opened.ownOnly
        ? behind
        : [];
  if (!mine.length) return '';
  if (mine.length === behind.length)
    return 'You see only your own records here. This figure is worked out from those alone.';
  const names = (all: typeof behind) => all.map(({ name }) => name).join(', ');
  return `Worked out from your own records alone: ${names(mine)}. Worked out from everybody's: ${names(behind.filter((one) => !mine.includes(one)))}.`;
}

/** The figure and the records behind it, on a page of their own. */
export function openedTotalHtml(
  view: RequestRuntimeView,
  {
    record,
    title,
    company,
    asked,
    opened,
    names,
  }: {
    readonly record: SemanticRecordDto;
    /** What the record is called. */
    readonly title: string;
    readonly company: string | null;
    readonly asked: { readonly fieldId: string; readonly offset: number };
    readonly opened: OpenedTotal;
    readonly names: readonly OpenedRecord[];
  },
): string {
  const page = totalPage(view, record.entityId)!;
  const { fieldId, offset } = asked;
  const label = totalName(view, fieldId);
  const words = (id: string, value: string | null) =>
    value === null ? 'No value' : displayFieldValue(view, record, id, value);
  const figure = (id: string) => {
    const value = record.values[id];
    // A total that has no value says why.
    return record.unreadTotals?.[id]
      ? displayFieldValue(view, record, id, null)
      : words(id, typeof value === 'string' ? value : null);
  };
  const head = `<p><a href="${h(addressOf(page, record.recordId, company))}">Back to ${h(title)}</a></p><h1>${h(label)}: ${h(title)}</h1>`;
  const section = (body: string) =>
    `<section class="panel" data-opened-total="${h(opened.kind)}">${head}${body}</section>`;
  // Neither a figure nor a count: both would tell what is kept.
  if (opened.kind === 'withheld')
    return section('<p role="status">Not shown to you.</p>');
  const behind = totalsBehind(page.get, fieldId);
  const own = ownWords(
    opened,
    behind.map((one) => ({
      fieldId: one.fieldId,
      name: totalName(view, one.fieldId),
    })),
  );
  const said = `<p>${h(label)}: <strong data-opened-figure>${h(figure(fieldId))}</strong></p>${own ? `<p data-own-only>${h(own)}</p>` : ''}`;
  const parts =
    behind.length === 1 && behind[0]!.fieldId === fieldId
      ? ''
      : `<p>Worked out from:</p><ul>${behind
          .map((one) => {
            const text = `${totalName(view, one.fieldId)}: ${figure(one.fieldId)}`;
            return `<li>${opensRecords(one) ? `<a data-total-opens href="${h(addressOf(page, record.recordId, company, { fieldId: one.fieldId }))}">${h(text)}</a>` : h(text)}</li>`;
          })
          .join('')}</ul>`;
  if (opened.kind === 'several')
    return section(
      `${said}${parts}<p role="status">These figures have no one list between them. Open each by itself.</p>`,
    );
  if (opened.kind === 'narrow')
    return section(
      `${said}${parts}<p role="status">There are more records behind this figure than can be listed here, or they are of several companies. Open the record in one company.</p>`,
    );
  if (opened.kind === 'unready')
    return section(
      `${said}${parts}<p role="status">The records behind this figure cannot be listed yet: the index they are found by is not ready. Try again later.</p>`,
    );
  const { records, recordCount, adds, readInstant } = opened;
  const cell = (name: string, html: string) =>
    `<td data-label="${h(name)}">${html}</td>`;
  const next = offset + records.length;
  const count = `${String(recordCount)} ${recordCount === 1 ? 'record' : 'records'}`;
  const table = `<table class="grouped-report-table" data-total-records><caption>${h(`${label}: ${count}`)}</caption><thead><tr><th scope="col">Record</th>${adds ? `<th scope="col">${h(label)}</th>` : ''}</tr></thead><tbody>${records
    .map(({ value }, at) => {
      const { href = null, title: called = null } = names[at] ?? {};
      const text = h(called ?? 'Not shown');
      return `<tr>${cell('Record', href && called !== null ? `<a href="${h(href)}">${text}</a>` : text)}${adds ? cell(label, h(words(fieldId, value))) : ''}</tr>`;
    })
    .join(
      '',
    )}</tbody><tfoot><tr>${cell('Record', h(count))}${adds ? cell(label, h(figure(fieldId))) : ''}</tr></tfoot></table>`;
  return section(
    `${said}${parts}${table}${
      next < recordCount && records.length
        ? `<p><a rel="next" href="${h(addressOf(page, record.recordId, company, { fieldId, offset: next }))}">Next page</a></p>`
        : ''
    }<p class="muted">Read ${h(readInstant.slice(0, 16).replace('T', ' '))} UTC</p>`,
  );
}
