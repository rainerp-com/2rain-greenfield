import type { FileLayout } from '../../canonical-model/src/file-layout.js';
import {
  lineLimitOffers,
  type LineLimitOffer,
} from '../../canonical-model/src/approval-lines.js';
import { knownForPages } from './known-for-page.js';
import type { EngineCatalogue } from '../../canonical-model/src/engine-sources.js';
import {
  isCompanyRule,
  isDrawing,
  type LogicBlockDefinition,
} from '../../canonical-model/src/logic-block.js';
import {
  companyQueries,
  companyQueryOffers,
  companyQuerySourceOffers,
  type CompanyQueryOffer,
  type CompanyQuerySourceOffer,
} from '../../canonical-model/src/company-query.js';
import { isLabel } from '../../canonical-model/src/label-paper.js';
import {
  companyPlaces,
  isRowPaper,
} from '../../canonical-model/src/row-papers.js';
import { recordCodesOf } from '../../canonical-model/src/record-codes.js';
import { linesEditedBy } from '../../canonical-model/src/own-lines.js';
import { noteUnreadOffer, unreadOffers } from './unread-offers.js';
import {
  documentTaxTies,
  salesTaxTargets,
  type SalesTaxLineMaker,
  type SalesTaxTarget,
} from './document-tax-draft.js';
import { taxRulesTargets, type TaxRulesTarget } from './tax-rules-draft.js';
import type { StartingValueOffer } from './starting-value-offers.js';
import type { RecordAdditionOffers } from './record-additions.js';
import { collectTargets, type CollectTarget } from './collect-draft.js';
import {
  timeBillingTargets,
  type TimeBillingTarget,
} from './time-billing-draft.js';
import {
  POSTING_RULE_ROLES,
  type RoleChoice,
} from '@north-star/canonical-model';
import {
  bookingStatesTargets,
  type BookingStatesTarget,
} from './booking-states.js';
import {
  type DocumentMatchTarget,
  documentMatchTargets,
} from './document-match-targets.js';
import { writesOffIn } from '../../canonical-model/src/write-off.js';
import { unpostedEntrances } from '../../canonical-model/src/posting-entrances.js';
import type { BookingSetTarget } from './booking-set.js';
import type { MenuOffer } from './change-kinds/declare-menu.js';
import type { LiveChangeOffer } from './change-kinds/declare-live-change.js';
import type { RecordTreeOffer } from './change-kinds/declare-record-tree.js';
import type { OddRuleOffer } from './change-kinds/declare-odd-rule.js';
import type { ExpectedNeedOffer } from './change-kinds/declare-expected-need.js';
import type { RecordCopyOffer } from './change-kinds/declare-record-copy.js';
import type { TakenLimitOffer } from './change-kinds/declare-taken-limit.js';
import type { NewBesideOffer } from './change-kinds/declare-new-beside.js';
import type { MenuCountOffer } from './change-kinds/declare-menu-count.js';
import type { ReadySetOffer } from './change-kinds/declare-ready-set.js';
import type { EnginePartOffer } from './change-kinds/declare-engine-part.js';
import type { ReadyBeforeOffer } from './change-kinds/declare-ready-before.js';
import type { MatchingOffer } from './change-kinds/declare-matching.js';
import type { RowRuleOffer } from './change-kinds/declare-row-rule.js';
import type { LoadLimitsOffer } from './change-kinds/declare-load-limits.js';
import type { PlacePlanOffer } from './change-kinds/declare-place-plan.js';
import type { FarDatesOffer } from './change-kinds/declare-far-dates.js';
import type { CompanyLookOffer } from './change-kinds/declare-company-look.js';
import type { OwnCompanyBillsOffer } from './change-kinds/declare-own-company-bills.js';
import type { ClockAsksOffer } from './change-kinds/declare-clock-asks.js';
import type { CostLinesOffer } from './change-kinds/declare-cost-lines.js';
import type { ClockStartOffer } from './change-kinds/declare-clock-start.js';
import type { DueTermsOffer } from './due-terms-offers.js';
import type { FollowerOffer } from './change-kinds/declare-follower.js';
import type { ResultMarkOffer } from './change-kinds/declare-result-mark.js';
import type { JournalTaxOffer } from './change-kinds/declare-journal-tax.js';
import type { BudgetOffer } from './change-kinds/declare-budget.js';
import type { OrderedCostOffer } from './change-kinds/declare-ordered-cost.js';
import type { FirstPageOffer } from './change-kinds/declare-first-page.js';
import type { OutsideFormOffer } from './change-kinds/declare-outside-form.js';
import type { ErasingOffer } from './change-kinds/declare-erasing.js';
import type { OutsidePageOffer } from './change-kinds/declare-outside-page.js';
import type { OutsideViewOffer } from './change-kinds/declare-outside-view.js';
import type { StepDeadlineOffer } from './change-kinds/declare-step-deadline.js';
import type { HeldMoneyOffer } from './change-kinds/declare-held-money.js';
import type { ChangeHistoryOffer } from './change-kinds/declare-change-history.js';
import type { FileImportOffer } from './change-kinds/declare-file-import.js';
import type { OtherNamesOffer } from './change-kinds/declare-other-names.js';
import type { PartnerCodesOffer } from './change-kinds/declare-partner-codes.js';
import type { RecordCodesOffer } from './change-kinds/declare-record-codes.js';
import type { BuyingOrdersOffer } from './change-kinds/declare-buying-orders.js';
import type { OpeningBillsOffer } from './apply/opening-bills.js';
import { catalogDefinition } from './catalog-definition.js';
import { madeTotalOffers, type MadeTotalOffer } from './made-totals-draft.js';
import { bookedTimeOffers, type BookedTimeOffer } from './booked-time-draft.js';
import type { CostPlanOffer } from './change-kinds/declare-cost-plan.js';
import type { MadePlanOffer } from './change-kinds/declare-made-plan.js';
import type { NumberingOffer } from './change-kinds/declare-numbering.js';
import type { TimeCorrectionsOffer } from './change-kinds/declare-time-corrections.js';
import type { DayClockOffer } from './change-kinds/declare-day-clock.js';
import type { ClockStagesOffer } from './change-kinds/declare-clock-stages.js';
import type { PreparedBillsOffer } from './change-kinds/declare-prepared-bills.js';
import { tickedButtonOffers, type TickedButtonOffer } from './ticked-button.js';
import type { NoBillYetOffer } from './change-kinds/declare-no-bill-yet.js';
import type { MonthlyBooksOffer } from './change-kinds/declare-monthly-books.js';
import type { KeptWhileOffer } from './change-kinds/declare-kept-while.js';
import type { RoleReadsOffer } from './change-kinds/declare-role-reads.js';
import type { KeptLinksOffer } from './change-kinds/declare-kept-links.js';
import type { LinkLaterOffer } from './change-kinds/declare-link-later.js';
import type { DocumentEmailOffer } from './document-email-offers.js';
import type { WorkPlanOffer } from './work-plan-revision.js';
import type { MeterReadingOffer } from './change-kinds/add-meter-reading.js';
import type { DueOffer } from './change-kinds/declare-due.js';
import type { StockCostsOffer } from './change-kinds/declare-stock-costs.js';
import type { LabourCostOffer } from './change-kinds/declare-labour-cost.js';
import type { PermissionByNameOffer } from './change-kinds/declare-permission-by-name.js';
import type { ResourceRowsTarget } from './resource-rows-revision.js';
import type { TimelineViewTarget } from './timeline-view-revision.js';
import { drawnListOf } from '../../canonical-model/src/drawing-design.js';
import type { PostingRuleDeclaration } from '../../canonical-model/src/posting-rule-schema.js';
import type { SingleCustomizationPatch } from './patch.js';
import {
  CHANGE_KINDS,
  changeKindTargets,
  type DesignPast,
} from './change-kinds/index.js';
import {
  paperFieldIds,
  stagesOf,
  workedFiguresOf,
  workedRefusal,
  type PaperDefinition,
} from '../../canonical-model/src/linked-paper.js';
import {
  linkedChoices,
  linkedLabelOf,
  placeToken,
  recordNumberFieldIds,
  type PaperVia,
} from '../../canonical-model/src/linked-names.js';
import type { ConditionValue } from '../../canonical-model/src/condition.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { sourceListTargets, savedViewTargets } from './source-list-targets.js';
import type { Condition } from '../../canonical-model/src/condition.js';
import type { LinkedViewFilter } from '../../canonical-model/src/linked-view-filter.js';
import { hasSource } from '../../canonical-model/src/source-list.js';
import { figureAdds } from '../../canonical-model/src/figure-columns.js';
import { chargeFigureId } from '../../canonical-model/src/charge-figure-source.js';
import type { SurfaceList } from '../../canonical-model/src/schemas.js';
import { listConditionValues } from '../../canonical-model/src/list-conditions.js';
import { customerDecisionStaffOnly } from '../../canonical-model/src/line-stock.js';
import { clockedLines, lineHours, type ClockedLines } from './line-hours.js';
import {
  timeEntriesChange,
  timeEntriesTargets,
  type TimeClockRulesChoices,
} from './time-clock.js';
import { workLogTargets, type WorkLogTarget } from './work-log.js';
import type {
  CustomerCreditChoice,
  SupplierMoneyOffers,
} from './customer-credit-refund.js';
import {
  openedRecordRemovals,
  openedRecordTargets,
  type OpenedRecordRemoval,
  type OpenedRecordTarget,
} from './opened-record.js';
import {
  guardMoveTargets,
  ruledActions,
  type GuardMoveTarget,
} from './guard-move.js';
import {
  activeSignatureSlots,
  relationLinkLabel,
  signatureTargets,
  type ActiveSignatureSlot,
  type SignatureTarget,
} from './signature-slot-draft.js';
import { lineFillOffers, type LineFillOffer } from './line-fill.js';
import { structureTargets, type StructureTarget } from './structure.js';
import {
  linkedStepRemovals,
  linkedStepTargets,
  type LinkedStepRemoval,
  type LinkedStepTarget,
} from './linked-step.js';
import { lineStockTargets, type LineStockTarget } from './line-stock-draft.js';
import { moveKindTargets, type MoveKindTarget } from './move-kind.js';
import { editStageTargets, type EditStageTarget } from './edit-stages.js';
import {
  lineStockEditTargets,
  type LineStockEditTarget,
} from './line-stock-edit-draft.js';
import {
  ratePlanBindingTargets,
  type RatePlanBindingTargets,
} from './billing-binding-draft.js';
import { wordedButtons, type WordedButton } from './line-words-draft.js';
import {
  billRuleButtons,
  stageBillTargets,
  type BillRuleButton,
  type StageBillTarget,
} from './bill-rules-draft.js';
import { billDayButtons, type BillDayButton } from './bill-day.js';
import { readyButtons, type ReadyButton } from './ready-to-bill-draft.js';
import { answerButtons, type AnswerButton } from './button-answers-draft.js';
import { fileButtons, type FileButton } from './button-files-draft.js';
import {
  conditionButtons,
  type ConditionButton,
} from './button-condition-draft.js';
import { pressUndoTargets, type PressUndoTarget } from './press-undo-draft.js';
import { lineMoveTargets, type LineMoveTarget } from './line-move-draft.js';
import {
  lineBillingTargets,
  shareBillingTargets,
  takenBillingTargets,
  type LineBillingTarget,
  documentGenerationTargets,
  type DocumentGenerationTarget,
} from './document-generation-draft.js';
import {
  slotPeriodTargets,
  type SlotPeriodTarget,
} from './booking-slot-period.js';
import {
  slotStockTargets,
  type SlotStockTarget,
} from './booking-slot-stock.js';
import {
  lifecycleActionTargets,
  type LifecycleActionTarget,
} from './lifecycle-action.js';
import {
  slotLossesTargets,
  type SlotLossesTarget,
} from './booking-slot-losses.js';
import {
  slotCorrectionsTargets,
  type SlotCorrectionsTarget,
} from './booking-slot-corrections.js';
import { slotLateTargets, type SlotLateTarget } from './booking-slot-late.js';
import {
  slotMakingTargets,
  type SlotMakingTarget,
} from './booking-slot-making.js';
import {
  slotDatesTargets,
  type SlotDatesTarget,
} from './booking-slot-dates.js';
import {
  slotExchangeTargets,
  type SlotExchangeTarget,
} from './booking-slot-exchange.js';
import { slotKindTargets, type SlotKindTarget } from './booking-slot-kind.js';
import {
  slotPauseTargets,
  type SlotPauseTarget,
} from './booking-slot-pause.js';
import {
  slotMomentsTargets,
  type SlotMomentsTarget,
} from './booking-slot-moments.js';
import { slotStopTargets, type SlotStopTarget } from './booking-slot-stop.js';
import {
  bookingSlotTasksTargets,
  type BookingSlotTasksTarget,
} from './booking-slot-tasks-draft.js';
import type { CustomizationPatch } from './patch.js';
import { relationLabels } from './relation-labels.js';
import {
  customerUploadTargets,
  type CustomerLinkTarget,
  type CustomerUploadTarget,
} from './customer-link.js';
import { LEDGER_GENERAL_LEDGER_CAPABILITY } from '../../canonical-model/src/ledger-document-posting.js';
import { namesNoRecord, tierBoundary } from './apply/shared.js';
import {
  postingCostObjectLinks,
  creditInvoiceLinks,
  postingRoles,
  targetPostingShape,
} from './open-item-posting.js';
import {
  bookingRuleTargets,
  type BookingRuleTargets,
} from './booking-rules.js';
import {
  bookingClassTargets,
  type BookingClassTarget,
} from './booking-class.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  type BookableResourceTarget,
  type BookingOwnerTarget,
} from './booking-slot.js';
import { mapTargets, type MapTarget } from './map-revision.js';
import type {
  WorkflowEngineFactTarget,
  WorkflowFileFieldTarget,
  WorkflowTransitionTarget,
} from '../../canonical-model/src/workflow-trigger-events.js';
import type { WorkflowScheduleFieldTarget } from '../../canonical-model/src/workflow-schedule.js';
import type { ClockViewTarget } from '../../canonical-model/src/clock-start.js';
import type { WorkflowConditionFieldTarget } from '../../canonical-model/src/workflow-condition.js';
import {
  presentationTargets,
  type PresentationTarget,
} from './presentation-revision.js';
import {
  reportTargets,
  sourceReportTargets,
  type ReportTarget,
  type SourceReportTargets,
} from './report-revision.js';
import {
  recordTemplateOffers,
  type RecordTemplateOffer,
} from '@north-star/canonical-model';
import {
  allPopupOptions,
  type PopupOption,
} from '../../canonical-model/src/popup-actions.js';
import type {
  DocumentTemplatePointer,
  DocumentTemplateRevision,
} from '../../canonical-model/src/document-template-schema.js';
import type { CalendarTarget } from './calendar-revision.js';
import type { BoardTarget } from './board-revision.js';
import { currentLayout, type LayoutTarget } from './layout-revision.js';
import { displayTypeForField } from '../../canonical-model/src/calculated-display-bindings.js';
import { unshownTotals, type UnshownTotal } from './apply/place-field.js';
import type { CalculatedDisplayTarget } from './calculated-display-draft.js';
import {
  isCustomizableRecordType,
  isNarrowableOperationId,
  type LayoutDefinition,
} from '@north-star/canonical-model';
import {
  bindValidationAggregate,
  formulaFieldType,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  bindLineTotals,
  decimalOperandType,
} from '../../canonical-model/src/line-totals.js';
import type { DisplayDecimalType } from '../../canonical-model/src/calculated-display.js';
import { resolveValidationPath } from '../../canonical-model/src/formula-validation-path.js';
import { VALIDATION_NODE_VERSION } from '../../canonical-model/src/formula-validation.js';
import {
  isLineEntity,
  isTenantId,
  linkableBuiltInHeader,
  linkableSharedBuiltIn,
  linkTarget,
  listColumnId,
} from './apply.js';
import { linkedViewChoices, type LinkedViewChoice } from './apply/list-view.js';
import type { LiteralValidationTarget } from './validation-draft.js';
import { asksMore, factOffers } from './when-then.js';

/**
 * What a person may point a change at, read from the live release's own
 * definition with the same §10.6 rules patch application enforces: record
 * types to add a field to, choice fields to add a choice to, and lists to
 * arrange. The Customize screen offers only these; the patch is still checked
 * again when it is applied.
 */
export interface DocumentTemplateChoice {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: string;
}

/** PAPER-NAMES-1: a field of a linked record; `fieldId` is its whole place
 * (`placeToken`), so the form and the drafter choose it as they do a field. */
export interface DocumentTemplateLinkedChoice extends DocumentTemplateChoice {
  readonly place: { readonly fieldId: string; readonly via: PaperVia };
}

export interface DocumentTemplateTable {
  readonly queryId: string;
  readonly relationId: string;
  readonly label: string;
  readonly fields: readonly DocumentTemplateChoice[];
  readonly names?: readonly DocumentTemplateLinkedChoice[];
  /** PAPERS-LINKED-1: the stages of linked records, which may be left out. */
  readonly stages?: readonly {
    readonly stateId: string;
    readonly label: string;
  }[];
}

export interface DocumentTemplateTarget {
  readonly entityId: string;
  readonly label: string;
  readonly queries: ReadonlyArray<{
    readonly queryId: string;
    readonly fields: readonly DocumentTemplateChoice[];
    readonly names?: readonly DocumentTemplateLinkedChoice[];
    /** PAPERS-LINKED-1: the figures this read works out, when it has any. */
    readonly worked?: readonly DocumentTemplateChoice[];
  }>;
  readonly tables: readonly DocumentTemplateTable[];
  /** YEAR-SLIPS-1: the fields of the company, for a layout for rows of a report. */
  readonly company?: readonly DocumentTemplateChoice[];
  /**
   * PAPERS-LINKED-1: the records that link here, one entry a link and list,
   * with what can stand under each of them.
   */
  readonly linked?: ReadonlyArray<
    DocumentTemplateTable & { readonly lines: readonly DocumentTemplateTable[] }
  >;
  readonly templates: readonly DocumentTemplateRevision[];
  /** SCAN-1: its records can have codes, so a paper may print them. */
  readonly codes?: true;
  readonly linkedPublications?: readonly {
    revisionId: string;
    definitionId: string;
    label: string;
  }[];
}

/** TIME-CLOCK §5.4: a record type that can record time, with its drafted change. */
export interface TimeEntriesOffer {
  readonly entityId: string;
  readonly label: string;
  readonly declared: boolean;
  /** LINE-HOST-1: the record these are lines of, by name. */
  readonly lineOf?: string;
  /** What that record says about their hours, before a clock is on them. */
  readonly lines?: ClockedLines;
  /** Other records count its quantities, so it takes no clock. */
  readonly counted?: true;
  /** CLOCK-FIX-1: its clock is a person's whole day, no hours of a job. */
  readonly day?: true;
  /** The block (and the recommended rules when none exist), drafted now. */
  readonly change: CustomizationPatch | null;
}

/** SMART-LIST-1: a saved view as the form shows it again. */
export interface SavedViewTarget {
  readonly viewId: string;
  readonly label: string;
  readonly columns: readonly string[];
  readonly sort: readonly {
    readonly columnId: string;
    readonly direction: string;
  }[];
  readonly filters: readonly {
    readonly field: string;
    readonly value: string;
  }[];
  readonly linked?: readonly LinkedViewFilter[];
  readonly conditions?: Condition;
  readonly totals?: readonly string[];
  readonly tells?: string;
  /** BILL-CONTROL-1: the view is a file for another program. */
  readonly file?: {
    readonly dates: string;
    readonly layout?: FileLayout | undefined;
    readonly once?: true | undefined;
  };
}

/** COST-LATER-1: a field that keeps an amount back though nothing copies into
 * it any more: what did, and until when. */
export interface KeptBackField {
  readonly entityId: string;
  readonly label: string;
  readonly by: string;
  readonly until?: string;
}

export interface CustomizationTargets {
  readonly keptBack?: readonly KeptBackField[];
  /** CUSTOMIZE-FORMS-1: moves that may also do a step on the record they link to. */
  readonly linkedSteps?: readonly LinkedStepTarget[];
  /** LINKED-STEP-MOVE-2: the steps moves do today, each may be taken off. */
  readonly linkedStepRemovals?: readonly LinkedStepRemoval[];
  /** GREEN-TAG-1: steps that can open a record, and those that do. */
  readonly openedRecords?: readonly OpenedRecordTarget[];
  readonly openedRecordRemovals?: readonly OpenedRecordRemoval[];
  /** CUSTOMIZE-FORMS-1: lines tables that may take stock. */
  readonly lineStock?: readonly LineStockTarget[];
  /** MOVE-KIND-1: lifecycle moves whose meaning the owner may declare. */
  readonly moveKinds?: readonly MoveKindTarget[];
  /** GREEN-TAG-1: the further stages a record can be opened for editing in. */
  readonly editStages?: readonly EditStageTarget[];
  /** HOLD-EDIT-1: existing stock settings whose holds the owner may change. */
  readonly lineStockEdits?: readonly LineStockEditTarget[];
  /** CODE-READ-1: the company's own calculations and queries, to open, change,
   * copy or take off; without what they compiled to. */
  readonly programs?: readonly LogicBlockDefinition[];
  /** CODE-READ-1: the queries of them that no longer fit the design. */
  readonly idlePrograms?: readonly string[];
  /** CODE-READ-1: the lists a company's own query can read. */
  readonly queryLists?: readonly CompanyQueryOffer[];
  /** And the rows engines give. */
  readonly querySources?: readonly CompanyQuerySourceOffer[];
  /** CUSTOMIZE-FORMS-1: what a rate plan binding may name. */
  readonly ratePlanBindings?: RatePlanBindingTargets;
  /** CUSTOMIZE-FORMS-2: record types whose button may create another. */
  readonly lineBilling?: readonly LineBillingTarget[];
  /** EVERY-LINKED-1: lines billed up to a percent typed at each press. */
  readonly shareBilling?: readonly LineBillingTarget[];
  /** INVOICE-WORDS-1: live buttons whose lines can say what is billed. */
  readonly wordedButtons?: readonly WordedButton[];
  /** SMALL-GAPS-275: live buttons that can say what is ready to bill. */
  readonly readyButtons?: readonly ReadyButton[];
  /** PICK-1: live billing buttons, and who types the day of their bills. */
  readonly billDays?: readonly BillDayButton[];
  readonly conditionButtons?: readonly ConditionButton[];
  readonly answerButtons?: readonly AnswerButton[];
  readonly fileButtons?: readonly FileButton[];
  readonly billRules?: readonly BillRuleButton[];
  readonly stageBills?: readonly StageBillTarget[];
  /** HOURS-TO-BILL-1: records whose clocked time an invoice can bill. */
  readonly timeBilling?: readonly TimeBillingTarget[];
  /** SALES-TAX-T3A: invoices the sales tax form can turn on, with their credits. */
  readonly salesTax?: readonly SalesTaxTarget[];
  /** SALES-TAX-T4A: taxed invoices whose lines the company's rules can answer. */
  readonly taxRules?: readonly TaxRulesTarget[];
  /** RATED-SOURCES-1: invoice types a collect button can be put on. */
  readonly collect?: readonly CollectTarget[];
  readonly documentGenerations?: readonly DocumentGenerationTarget[];
  /** START-UNDO-1: presses whose records one button can take back. */
  readonly pressUndos?: readonly PressUndoTarget[];
  /** LINES-MOVE-1: line tables whose lines a button can move. */
  readonly lineMoves?: readonly LineMoveTarget[];
  /** CUSTOMIZE-FORMS-2: booking roles whose owner page lacks their Tasks. */
  readonly bookingSlotTasks?: readonly BookingSlotTasksTarget[];
  /** UNIT-STOCK-2: tracked booking roles, and what stock each moves or could. */
  readonly bookingSlotStock?: readonly SlotStockTarget[];
  readonly bookingSlotPeriods?: readonly SlotPeriodTarget[];
  /** UNIT-EXCHANGE-1: tracked booking roles, and whether each can exchange. */
  readonly bookingSlotExchange?: readonly SlotExchangeTarget[];
  /** HIRE-CORRECT-1: booking roles, and whether the page changes their dates. */
  readonly bookingSlotDates?: readonly SlotDatesTarget[];
  /** HIRE-CORRECT-1: tracked roles, and whether what was recorded of a
   * hand-over or return can be put right. */
  readonly bookingSlotCorrections?: readonly SlotCorrectionsTarget[];
  /** GOING-OUT-1: the roles that can go out after their booked end. */
  readonly bookingSlotLate?: readonly SlotLateTarget[];
  /** PICK-1: the roles, and what of a booking each of them asks. */
  readonly bookingSlotMaking?: readonly SlotMakingTarget[];
  /** LOST-UNIT-1B: the record types that can get one more action. */
  readonly lifecycleActions?: readonly LifecycleActionTarget[];
  /** LOST-UNIT-1B: the roles whose booked one can be reported lost. */
  readonly bookingSlotLosses?: readonly SlotLossesTarget[];
  /** PAUSE-RENT-1: tracked booking roles, and whether each records down time. */
  readonly bookingSlotDownTime?: readonly SlotPauseTarget[];
  /** KIND-COUNT-1: roles that can also ask for some of a kind. */
  readonly bookingSlotKinds?: readonly SlotKindTarget[];
  /** PAUSE-RENT-1: and whether the charge can stop before the return. */
  readonly bookingSlotChargeStop?: readonly SlotStopTarget[];
  readonly bookingSlotMoments?: readonly SlotMomentsTarget[];
  /**
   * CROSS-RECORD-RULES §2.4: record types whose moves can wait for a linked
   * record: their moves and their links to record types with stages.
   */
  readonly guardMoves?: readonly GuardMoveTarget[];
  /** WORK-LOG §5.3: record types that may carry a work log. */
  readonly workLogs?: readonly WorkLogTarget[];
  /** BOM-1: record types whose lines can be filled from a linked record. */
  readonly lineFills?: readonly LineFillOffer[];
  /** BOM-3a: record types whose lines can contain another list. */
  readonly structures?: readonly StructureTarget[];
  /** TIME-CLOCK: record types that may record time, and the rules in force. */
  readonly timeEntries?: readonly TimeEntriesOffer[];
  /** LINE-HOST-1: lines people clock on, and whether their record says so. */
  readonly clockedLines?: readonly ClockedLines[];
  readonly timeClockRules?: TimeClockRulesChoices | null;
  readonly customerLinkTargets?: readonly CustomerLinkTarget[];
  /**
   * BUILDER-REFUND-CHOICE-1: customer credits the signed-in author may refund
   * in cash, recomputed by the drafter from the live definition and the
   * trusted caller's readable list (DraftingOptions.refundReadable); never
   * built from the definition alone.
   */
  readonly customerCreditRefunds?: readonly CustomerCreditChoice[];
  /** BILL-CONTROL-1: money paid to a supplier, and a supplier's credit. */
  readonly supplierMoney?: SupplierMoneyOffers;
  /** DEPOSIT-HOLD-1: the record types money can be held for. */
  readonly heldMoneyTargets?: readonly {
    readonly target: string;
    readonly label: string;
  }[];
  /**
   * BUILDER-SUPPLIER-SELECTION-1: supplier record types the signed-in author
   * may link a bill and payment to, recomputed by the drafter from the live
   * definition and the trusted caller's readable list
   * (DraftingOptions.supplierReadable); never taken from the caller.
   */
  readonly supplierSettlements?: readonly {
    readonly target: string;
    readonly label: string;
  }[];
  /**
   * BANK-RECONCILIATION-1: customer invoice record types the signed-in author
   * may link a customer receipt to, recomputed by the drafter from the live
   * definition and the trusted caller's readable list
   * (DraftingOptions.receiptReadable); never taken from the caller. A
   * receipt waits in undeposited funds until a bank deposit takes it.
   */
  readonly customerReceipts?: readonly {
    readonly target: string;
    readonly label: string;
  }[];
  /**
   * OWNER-PURCHASE-2: bill and invoice types a credit note may be applied to,
   * recomputed by the drafter from the same readable list as the receipts;
   * never taken from the caller.
   */
  readonly creditNotes?: readonly {
    readonly target: string;
    readonly label: string;
    readonly direction: 'receivable' | 'payable';
    /** SUPPLIER-CREDIT-1: its goods can be sent back and credited. */
    readonly goods?: true;
  }[];
  /**
   * BUILDER-EXISTING-1: record types the signed-in author can read that can
   * still gain clocked time, stock cost or a customer invoice, recomputed by
   * the drafter as customerReceipts is; never taken from the caller.
   */
  readonly recordAdditions?: readonly RecordAdditionOffers[];
  /**
   * AI-NEW-RECORD-1: the record type "New record with lines" was opened on and
   * the record types the signed-in author may link to, filled only by
   * `proposeLinkedDocument`; never taken from the caller.
   */
  readonly linkedDocuments?: {
    readonly parent: { readonly target: string; readonly label: string };
    readonly links: readonly {
      readonly target: string;
      readonly label: string;
    }[];
  };
  /** SIGN-SLOT-CUSTOMIZE S3 (§5.1): record types a new signature slot can be signed on. */
  readonly signatureTargets?: readonly SignatureTarget[];
  /** S3 (§5.2, §5.5): active signature slots, for Change consent wording. */
  readonly signatureSlots?: readonly ActiveSignatureSlot[];
  readonly customerUploadTargets?: readonly CustomerUploadTarget[];
  readonly bookingRules?: BookingRuleTargets;
  readonly bookingClasses?: readonly BookingClassTarget[];
  readonly bookableResources?: readonly BookableResourceTarget[];
  readonly bookingOwners?: readonly BookingOwnerTarget[];
  /** BOOKING-SLOT-UI slice 3: booking roles whose owner has states to limit them to. */
  readonly bookingStates?: readonly BookingStatesTarget[];
  readonly maps?: readonly MapTarget[];
  readonly presentation?: readonly PresentationTarget[];
  readonly reports?: readonly ReportTarget[];
  /** BOOKS-REPORT-1: reports over what engines list. */
  readonly sourceReports?: SourceReportTargets;
  readonly popupActions?: readonly PopupOption[];
  /** TICK-ACT-1: the lists whose ticked rows can have a button. */
  readonly tickedButtons?: readonly TickedButtonOffer[];
  readonly documentTemplateTargets?: readonly DocumentTemplateTarget[];
  readonly templateBindings?: readonly RecordTemplateOffer[];
  readonly calendars?: readonly CalendarTarget[];
  readonly resourceRows?: readonly ResourceRowsTarget[];
  readonly timelines?: readonly TimelineViewTarget[];
  readonly bookingSets?: readonly BookingSetTarget[];
  readonly menuOffers?: readonly MenuOffer[];
  readonly liveChangeOffers?: readonly LiveChangeOffer[];
  readonly recordTreeOffers?: readonly RecordTreeOffer[];
  readonly oddRuleOffers?: readonly OddRuleOffer[];
  readonly expectedNeedOffers?: readonly ExpectedNeedOffer[];
  readonly recordCopyOffers?: readonly RecordCopyOffer[];
  readonly takenLimitOffers?: readonly TakenLimitOffer[];
  readonly newBesideOffers?: readonly NewBesideOffer[];
  readonly menuCountOffers?: readonly MenuCountOffer[];
  readonly readySetOffers?: readonly ReadySetOffer[];
  readonly enginePartOffers?: readonly EnginePartOffer[];
  readonly readyBeforeOffers?: readonly ReadyBeforeOffer[];
  readonly matchingOffers?: readonly MatchingOffer[];
  readonly rowRuleOffers?: readonly RowRuleOffer[];
  readonly loadLimitsOffers?: readonly LoadLimitsOffer[];
  readonly placePlanOffers?: readonly PlacePlanOffer[];
  readonly farDatesOffers?: readonly FarDatesOffer[];
  readonly companyLookOffers?: readonly CompanyLookOffer[];
  readonly ownCompanyBillsOffers?: readonly OwnCompanyBillsOffer[];
  readonly clockStartOffers?: readonly ClockStartOffer[];
  readonly clockAsksOffers?: readonly ClockAsksOffer[];
  readonly costLinesOffers?: readonly CostLinesOffer[];
  readonly dueTermsOffers?: readonly DueTermsOffer[];
  readonly followerOffers?: readonly FollowerOffer[];
  readonly resultMarkOffers?: readonly ResultMarkOffer[];
  readonly journalTaxOffers?: readonly JournalTaxOffer[];
  readonly budgetOffers?: readonly BudgetOffer[];
  readonly orderedCostOffers?: readonly OrderedCostOffer[];
  readonly firstPageOffers?: readonly FirstPageOffer[];
  readonly outsideViewOffers?: readonly OutsideViewOffer[];
  readonly outsidePageOffers?: readonly OutsidePageOffer[];
  readonly outsideFormOffers?: readonly OutsideFormOffer[];
  readonly erasingOffers?: readonly ErasingOffer[];
  readonly stepDeadlineOffers?: readonly StepDeadlineOffer[];
  readonly heldMoneyOffers?: readonly HeldMoneyOffer[];
  readonly changeHistoryOffers?: readonly ChangeHistoryOffer[];
  readonly fileImportOffers?: readonly FileImportOffer[];
  readonly recordCodesOffers?: readonly RecordCodesOffer[];
  readonly partnerCodesOffers?: readonly PartnerCodesOffer[];
  readonly otherNamesOffers?: readonly OtherNamesOffer[];
  readonly buyingOrdersOffers?: readonly BuyingOrdersOffer[];
  readonly openingBillsOffers?: readonly OpeningBillsOffer[];
  readonly madePlanOffers?: readonly MadePlanOffer[];
  readonly costPlanOffers?: readonly CostPlanOffer[];
  /** MADE-PLAN-1: what a record's buttons make, to total on the record. */
  readonly madeTotals?: readonly MadeTotalOffer[];
  /** FACTS-OF-DATES-1: booking roles whose real time a total can count. */
  readonly bookedTimes?: readonly BookedTimeOffer[];
  readonly numberingOffers?: readonly NumberingOffer[];
  readonly startingValueOffers?: readonly StartingValueOffer[];
  readonly clockStagesOffers?: readonly ClockStagesOffer[];
  readonly dayClockOffers?: readonly DayClockOffer[];
  readonly timeCorrectionsOffers?: readonly TimeCorrectionsOffer[];
  readonly preparedBillsOffers?: readonly PreparedBillsOffer[];
  readonly noBillYetOffers?: readonly NoBillYetOffer[];
  readonly monthlyBooksOffers?: readonly MonthlyBooksOffer[];
  readonly keptWhileOffers?: readonly KeptWhileOffer[];
  readonly roleReadsOffers?: readonly RoleReadsOffer[];
  readonly keptLinksOffers?: readonly KeptLinksOffer[];
  readonly linkLaterOffers?: readonly LinkLaterOffer[];
  readonly documentEmailOffers?: readonly DocumentEmailOffer[];
  readonly workPlans?: readonly WorkPlanOffer[];
  readonly meterReadingOffers?: readonly MeterReadingOffer[];
  readonly dueOffers?: readonly DueOffer[];
  readonly stockCostsOffers?: readonly StockCostsOffer[];
  readonly labourCostOffers?: readonly LabourCostOffer[];
  readonly permissionByNameOffers?: readonly PermissionByNameOffer[];
  readonly boards?: readonly BoardTarget[];
  readonly layouts?: readonly LayoutTarget[];
  readonly documentTargets?: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  /** Live files fields, which can gain an internal upload category. */
  readonly documentFields?: readonly {
    readonly entityId: string;
    readonly fieldId: string;
    readonly label: string;
  }[];
  readonly calculatedDisplayTargets?: readonly CalculatedDisplayTarget[];
  /** TOTALS-SHOWN-1: live totals that could be shown and are not. */
  readonly unshownTotals?: readonly (UnshownTotal & {
    readonly recordType: string;
  })[];
  /**
   * TAX-2: document types declareDocumentTax may tax: an open item with lines
   * and a document date, not taxed yet. A credit-side one needs a tax point.
   */
  /** COST-MANY-1: record types that can collect costs and do not yet. */
  readonly costObjectTargets?: readonly {
    readonly entityId: string;
    readonly label: string;
  }[];
  readonly journalCostObjectTargets?: readonly {
    operationId: string;
    label: string;
  }[];
  readonly postingTargets?: readonly {
    entityId: string;
    label: string;
    lined: boolean;
    roleIds: readonly string[];
    /** JOB-PROFITABILITY-2: line links to a cost-object record type. */
    costObjectLinks?: readonly { relationId: string; label: string }[];
    /** DEFERRED-REVENUE-1: a lined invoice may recognize lines over time. */
    recognizable?: true;
    /** PREPAID-SPREAD-1: a lined bill may spread its lines' costs over months. */
    spreadable?: true;
    /** DEFERRED-REVENUE-1: links a lined credit may name as the deferred invoice it credits. */
    creditLinks?: readonly { relationId: string; label: string }[];
  }[];
  /** BILL-ACCOUNT-1: types that post, whose lines may say their account and
   * do not yet, with the roles as they stand. */
  readonly lineAccountTargets?: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly defaultRoleId: string;
    readonly roleIds: readonly string[];
    readonly chosen: boolean;
  }[];
  readonly documentTaxTargets?: readonly DocumentTaxTarget[];
  /**
   * POSTING-RULES-1: owner-built company-owned types addPostingRule may post,
   * with every ID it names (steps, date, currency, amounts, line tables,
   * dimension links) and whether a rule already exists (then replace).
   */
  readonly postingRuleTargets?: readonly PostingRuleTarget[];
  /**
   * POSTING-RULES-3: the same types and choices, with the labels the
   * Customize form "When <record> posts to the books" shows (screen only;
   * the drafter reads `postingRuleTargets`).
   */
  readonly postingRuleForms?: readonly PostingRuleFormTarget[];
  /** JOB-RIGHT-1: actions into the stage that posts, which post nothing (screen
   * only): what an app has from before such an action was refused. */
  readonly unpostedActions?: readonly string[];
  /** P2P-1: document types declareDocumentMatch may match, with what it may name. */
  readonly documentMatchTargets?: readonly DocumentMatchTarget[];
  readonly validationTargets?: readonly LiteralValidationTarget[];
  readonly workflowSdk?: string;
  /** CODE-FLOW-1: the workflows of the design, each may be taken off. */
  readonly workflowIds?: readonly string[];
  /** Record types whose creations the release's create operations record (ADR-0073 A1). */
  readonly workflowRecordTypeIds?: readonly string[];
  /**
   * Per admissible machine, the states a recordTransitioned trigger may name:
   * computed by the compiler's own admission rule (workflowTransitionTargets).
   */
  readonly workflowTransitionTargets?: readonly WorkflowTransitionTarget[];
  /** FAB-GAPS-3 F2: the stages a total may count by, per record type. */
  readonly childLifecycles?: readonly ChildLifecycleOffer[];
  /** SIGNIN-PAGE-1: names only, listed by the signed-in page's drafter. */
  readonly namedMoves?: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly moves: readonly string[];
    readonly stages: readonly string[];
  }[];
  /**
   * Per (fact, owner type) an engine binding declares, the values an
   * engineFactChanged trigger may name: the compiler's own admission rule
   * (workflowEngineFactTargets).
   */
  readonly workflowEngineFactTargets?: readonly WorkflowEngineFactTarget[];
  /**
   * Per record type, the date and date-time fields a scheduledOnField trigger
   * may name, with the contract to pin: the compiler's own admission rule
   * (scheduleFieldContract).
   */
  readonly workflowScheduleFieldTargets?: readonly WorkflowScheduleFieldTarget[];
  /**
   * X4-CONDITION-TRIGGERS: per record type, the own stored fields a
   * conditionOnRecord trigger may read (workflowConditionFieldTargets, the
   * compiler's own binder).
   */
  readonly workflowConditionFieldTargets?: readonly WorkflowConditionFieldTarget[];
  /** BILL-IN-1: the files fields a file may be handed in on. */
  readonly workflowFileFieldTargets?: readonly WorkflowFileFieldTarget[];
  /** Whether something here posts the receipt of `goodsReceiptPosted`. */
  readonly workflowOldStart?: boolean;
  /** START-1: the saved views a clock may start one run for each record of. */
  readonly workflowClockViewTargets?: readonly ClockViewTarget[];
  readonly linkTargets?: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly companyOwned: boolean;
  }[];
  /**
   * BUILTIN-LINKS-1: built-in company documents an optional link to a record
   * type the owner built may be added to (`linkableBuiltInHeader`, the rule
   * apply enforces). EXT-FIELDS-1: a shared built-in record is listed with
   * `sharedTargetsOnly`: its link points only to a shared record type the
   * owner built (`linkableSharedBuiltIn`). The screen form and the AI drafter
   * both read this list.
   */
  readonly builtInLinkSources?: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly sharedTargetsOnly?: true;
  }[];
  /**
   * OWNER-APPROVER-1: the staff roles an approval may name as its approver
   * (requireApproval `approver.roleKey`), with the permissions each one names.
   */
  readonly approverRoles?: readonly {
    readonly roleKey: string;
    readonly label: string;
    readonly permissions: 'all' | readonly string[];
    /** SHARED-NAMES-1: the role sees the names every company shares. */
    readonly sharedNames?: true;
    /** ROLE-CHOICES-1: what the company ticked for the role. */
    readonly choices?: readonly RoleChoice[];
  }[];
  /**
   * APPROVAL-FORM-1: the moves that need an approval now, with the settings
   * a change of who approves must repeat (the Customize form shows them too).
   */
  readonly approvedMoves?: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly action: string;
    readonly roleKey?: string;
    readonly byAmount?: true;
    readonly byLines?: true;
    readonly inOrder?: true;
    readonly requesterMayDecide: boolean;
  }[];
  /**
   * BILL-CONTROL-1: the lines an approval can look at (requireApproval `lines`),
   * their figures and what each can be compared with.
   */
  readonly comparedLines?: readonly (LineLimitOffer & {
    readonly entityId: string;
  })[];
  readonly metricLists?: readonly MetricListTarget[];
  readonly permissionRoleKeys?: readonly string[];
  readonly permissionRoleLabels?: Readonly<Record<string, string>>;
  readonly permissionRestrictions?: readonly {
    readonly operationId: string;
    readonly roleKey: string;
    readonly own?: true | undefined;
  }[];
  /** LINES-FOLLOW-1: line tables by the action that edits them, whose lines a
   * role can be held to where it made them itself. */
  readonly ownLineActions?: readonly {
    readonly id: string;
    readonly label: string;
  }[];
  readonly permissionActions?: readonly {
    readonly id: string;
    readonly label: string;
  }[];
  readonly choiceFields: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly options: readonly string[];
  }[];
  readonly forms?: readonly {
    readonly surfaceId: string;
    readonly label: string;
    readonly fields: readonly {
      readonly fieldId: string;
      readonly label: string;
      readonly upFront: boolean;
    }[];
  }[];
  readonly lists: readonly {
    readonly columns: readonly {
      readonly hidden?: true;
      readonly fieldId: string;
      readonly label: string;
    }[];
    readonly label: string;
    readonly surfaceId: string;
    /** SMART-LIST-1: its rows come from an engine: what one row is. `isNew`:
     * the list is still to be made, and `surfaceId` is the source. */
    readonly ofSource?: {
      readonly row: string;
      readonly isNew?: true;
      /** The company has a list over this source already. */
      readonly made?: true;
      /** How many days back it goes, and could go at most. */
      readonly reaches?: { readonly days: number; readonly most: number };
      /** Lists the engine suggests, as the changes that make them. */
      readonly ready?: readonly {
        readonly label: string;
        readonly patches: readonly unknown[];
      }[];
    };
    /** The saved views it has, which can be changed or taken off. */
    readonly views?: readonly SavedViewTarget[];
    readonly savedView?: {
      readonly columns: readonly {
        readonly columnId: string;
        readonly label: string;
        readonly title: boolean;
        readonly sortable: boolean;
        /** It can be added up under the rows. */
        readonly adds?: true;
        /** A figure the list does not show yet; a view can add it. */
        readonly extra?: true;
      }[];
      readonly filters: readonly {
        readonly field: string;
        readonly label: string;
        readonly options: readonly { value: string; label: string }[];
      }[];
      /** LIST-FILTERS: choice fields and the status a view can pin by value. */
      readonly choices?: readonly {
        readonly field: string;
        readonly label: string;
        readonly status: boolean;
        readonly options: readonly { value: string; label: string }[];
      }[];
      /** LIST-FILTERS: links to the workers a view can read as 'mine'. */
      readonly mine?: readonly {
        readonly field: string;
        readonly label: string;
      }[];
      /** SMALL-GAPS-271: stages and choices of the records its links name. */
      readonly linked?: readonly LinkedViewChoice[];
      /** SMART-LIST-1: dates, numbers, amounts and links it can compare. */
      readonly compared?: readonly ConditionValue[];
      /** Each record belongs to a company, which has a day of its own. */
      readonly ofCompany?: true;
    };
  }[];
  /** CODE-SCREEN-1: the drawings of saved views, to change or take off. */
  readonly drawings?: readonly (LogicBlockDefinition & {
    /** Why it draws nothing now; its view is a table meanwhile. */
    readonly idle?: string;
  })[];
  readonly recordTypes: readonly {
    readonly parent?: {
      readonly entityId: string;
      readonly relationId: string;
    };
    readonly entityId: string;
    readonly label: string;
    readonly tenantAuthored: boolean;
  }[];
}

/**
 * FAB-GAPS-3 F2 (amendment 7): per tenant record type with an active
 * lifecycle, the stage labels a total's `stages` may name. CROSS-RECORD-RULES
 * S2 reuses this catalog; it does not add its own.
 */
export interface ChildLifecycleOffer {
  readonly entityId: string;
  readonly label: string;
  readonly stages: readonly string[];
}

function childLifecycleOffers(definition: {
  readonly entities: readonly Json[];
  readonly stateMachines?: readonly Json[];
}): { childLifecycles?: readonly ChildLifecycleOffer[] } {
  const offers = (definition.stateMachines ?? []).flatMap((machine) => {
    const entityId = String((machine.entity as Json).targetId);
    const entity = definition.entities.find((e) => e.entityId === entityId);
    return machine.lifecycle !== 'retired' && entity && isTenantId(entityId)
      ? [
          {
            entityId,
            label: String(entity.label),
            stages: (machine.states as Json[]).map((s) => String(s.label)),
          },
        ]
      : [];
  });
  return offers.length ? { childLifecycles: offers } : {};
}

export interface DocumentTaxTarget {
  readonly entityId: string;
  readonly label: string;
  readonly side: 'debit' | 'credit';
  readonly direction: 'receivable' | 'payable';
  /** SALES-TAX-T3A: a credit that takes back lines of this invoice type. */
  readonly takesLinesOf?: string;
  /** Charges and buttons that draft its lines and name no tax code. */
  readonly makers?: readonly SalesTaxLineMaker[];
}

export interface MetricListTarget {
  readonly surfaceId: string;
  readonly label: string;
  readonly views: readonly {
    readonly viewId: string;
    readonly label: string;
  }[];
  readonly measures: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
}

type Json = Record<string, unknown>;

/** The manual journals whose lines can still name a record (X21). */
export function journalCostObjectTargets(definition: {
  readonly operations?: readonly Json[] | undefined;
  readonly entities?: readonly Json[] | undefined;
}): { readonly operationId: string; readonly label: string }[] {
  return (definition.operations ?? []).flatMap((op) => {
    const binding = op.documentPosting as Json | undefined;
    const header = binding?.header as Json | undefined;
    if (
      op.lifecycle === 'retired' ||
      binding?.engine !== LEDGER_GENERAL_LEDGER_CAPABILITY ||
      !namesNoRecord(binding) ||
      !header
    )
      return [];
    const entity = (definition.entities ?? []).find(
      (candidate) => candidate.entityId === header.entity,
    );
    return [
      {
        operationId: String(op.operationId),
        label: String(entity?.label ?? header.entity),
      },
    ];
  });
}

/**
 * COST-MANY-1: the owner-built record types that can still collect costs:
 * owned by a company, opened by name, and not already collecting them. The
 * type keeps its place when another one collects costs too.
 */
export function costObjectTargets(definition: {
  readonly costObjects?: readonly unknown[] | undefined;
  readonly entities?: readonly Json[] | undefined;
}): { readonly entityId: string; readonly label: string }[] {
  const collecting = new Set(
    ((definition.costObjects ?? []) as readonly Json[]).map((c) => c.entityId),
  );
  return (definition.entities ?? []).flatMap((entity) =>
    entity.lifecycle !== 'retired' &&
    isTenantId(String(entity.entityId)) &&
    !collecting.has(entity.entityId) &&
    !isLineEntity(definition as never, String(entity.entityId)) &&
    linkTarget(definition as never, String(entity.entityId))?.companyOwned
      ? [{ entityId: String(entity.entityId), label: String(entity.label) }]
      : [],
  );
}

type RecordTypeSource = {
  readonly entities: readonly Json[];
  readonly relations?: readonly Json[];
};

const eligible = isCustomizableRecordType;

/** Each line table's record type and the link to it. */
const lineParents = (definition: RecordTypeSource) =>
  new Map(
    (definition.relations ?? [])
      .filter(
        (r) => r.ownership === 'parentScopedChild' && r.lifecycle !== 'retired',
      )
      .map((r) => [
        (r.sourceEntity as Json).targetId,
        {
          entityId: String((r.targetEntity as Json).targetId),
          relationId: String(r.relationId),
        },
      ]),
  );

/**
 * CUSTOMIZE-OPEN-1: the record types a person may change, alone. A page that
 * needs one type's label reads this and not `customizationTargets`, which
 * works out what every kind of change could be pointed at (3 s with ten
 * record types).
 */
export function customizableRecordTypes(
  definition: RecordTypeSource,
): CustomizationTargets['recordTypes'] {
  const parents = lineParents(definition);
  return definition.entities
    .filter((entity) => eligible(String(entity.entityId)))
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
      tenantAuthored: isTenantId(String(entity.entityId)),
      ...(parents.has(entity.entityId)
        ? { parent: parents.get(entity.entityId)! }
        : {}),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What one release offers for printed documents, their links and signatures. */
export type DocumentOffers = Pick<
  CustomizationTargets,
  'documentTemplateTargets' | 'customerLinkTargets' | 'signatureTargets'
>;

/** The documents, customer links and signatures alone (BATCH-258): a contract
 * drafted over a design still being changed asks for nothing else, and every
 * other list of a large design takes seconds. */
export function documentOffers(
  definition: Parameters<typeof customizationTargets>[0],
): DocumentOffers {
  const entityLabel = new Map(
    definition.entities.map((entity) => [
      String(entity.entityId),
      String(entity.label),
    ]),
  );
  const recordQueryIds = new Set(
    definition.surfaces
      .filter(
        (surface) =>
          surface.surfaceRole === 'record' && surface.lifecycle === 'active',
      )
      .map((surface) => (surface.dataSource as Json)?.targetId),
  );
  const recordNumbers = recordNumberFieldIds(
    definition as unknown as PaperDefinition,
  );
  const printedNow = JSON.stringify(
    (definition.documentTemplateRevisions ?? []).map(({ layout }) => layout),
  );
  const queryChoices = (query: Json) => ({
    queryId: String(query.queryId),
    fields: ((query.selections ?? []) as Json[]).flatMap(({ field }) => {
      const member = definition.fields.find(
        ({ fieldId }) => fieldId === (field as Json)?.targetId,
      );
      return member?.lifecycle === 'active' &&
        ['public', 'internal'].includes(String(member.classification)) &&
        // PAPER-NAMES-1: another record's number says nothing on a paper; a
        // template that already prints one can still be opened.
        (!recordNumbers.has(String(member.fieldId)) ||
          printedNow.includes(String(member.fieldId)))
        ? [
            {
              fieldId: String(member.fieldId),
              label: String(member.label),
              kind: String((member.fieldType as Json).kind),
            },
          ]
        : [];
    }),
  });
  const recordQueries = definition.queries.filter(
    (query) =>
      query.tier === 'q0' &&
      query.lifecycle === 'active' &&
      !query.readModel &&
      (query.filter as Json)?.kind === 'booleanPredicate' &&
      (query.filter as Json)?.value === true &&
      ((query.parameters ?? []) as Json[]).length ===
        (query.legalEntityScope ? 1 : 0),
  );
  // PAPER-NAMES-1: fields of the records a record of this type links to.
  const placesOf = new Map<string, readonly DocumentTemplateLinkedChoice[]>();
  const linkNames = new Map<string, string>();
  const linkName = (relationId: string) => {
    let name = linkNames.get(relationId);
    if (name === undefined)
      linkNames.set(
        relationId,
        (name = relationLinkLabel(definition, relationId)),
      );
    return name;
  };
  const names = (
    query: Json,
    company: boolean,
    /** The type of the paper's own record. */
    header: string,
  ): { readonly names?: readonly DocumentTemplateLinkedChoice[] } => {
    const entityId = String((query.sourceEntity as Json).targetId);
    const key = `${entityId} ${String(company)} ${header}`;
    let found = placesOf.get(key);
    if (!found)
      placesOf.set(
        key,
        (found = linkedChoices(
          definition as unknown as PaperDefinition,
          entityId,
          company,
          linkName,
          header,
        ).map((one) => ({
          fieldId: placeToken(one),
          label: one.label,
          kind: one.kind,
          place: { fieldId: one.fieldId, via: one.via },
        }))),
      );
    return found.length ? { names: found } : {};
  };
  // PAPERS-LINKED-1: what a get works out, offered as the compiler admits it.
  const workedChoices = (query: Json): DocumentTemplateChoice[] => {
    const v6 = definition as unknown as Parameters<typeof workedFiguresOf>[0];
    const read = query as unknown as Parameters<typeof workedFiguresOf>[1] & {
      readonly queryId: string;
    };
    const declared = [
      v6.rollups,
      v6.derivedTotals,
      v6.calculatedDisplayFields,
    ].flatMap((all) =>
      (all ?? []).filter(
        ({ entityId }) => entityId === read.sourceEntity.targetId,
      ),
    );
    if (!declared.length) return [];
    const figures = workedFiguresOf(v6, read);
    return typeof figures === 'string'
      ? []
      : declared
          .filter(
            ({ fieldId }) =>
              workedRefusal(v6, read, figures, fieldId, null) === null,
          )
          .map(({ fieldId, label }) => ({ fieldId, label, kind: 'worked' }));
  };
  const listsOf = (
    relation: Json,
    company: boolean | null,
    header: string,
    name: (childId: string) => string,
  ): DocumentTemplateTable[] => {
    const childId = String((relation.sourceEntity as Json).targetId);
    const stages = stagesOf(
      {
        stateMachines: definition.stateMachines ?? [],
      } as unknown as Parameters<typeof stagesOf>[0],
      childId,
    )?.states;
    return recordQueries
      .filter(
        (query) =>
          query.queryType === 'list' &&
          (query.sourceEntity as Json).targetId === childId &&
          (company === null || Boolean(query.legalEntityScope) === company),
      )
      .map((query) => ({
        ...queryChoices(query),
        ...names(query, Boolean(query.legalEntityScope), header),
        relationId: String(relation.relationId),
        label: name(childId),
        ...(stages && { stages }),
      }))
      .filter(({ fields }) => fields.length);
  };
  const linkedTables = (
    entityId: string,
  ): NonNullable<DocumentTemplateTarget['linked']> => {
    const company = recordQueries.some(
      (query) =>
        query.queryType === 'get' &&
        (query.sourceEntity as Json).targetId === entityId &&
        query.legalEntityScope,
    );
    const to = (target: string, owned: boolean) =>
      (definition.relations ?? []).filter(
        (relation) =>
          relation.lifecycle === 'active' &&
          (relation.targetEntity as Json).targetId === target &&
          (relation.ownership === 'reference' ||
            (owned && relation.ownership === 'parentScopedChild')),
      );
    return to(entityId, false).flatMap((relation) =>
      listsOf(
        relation,
        company,
        entityId,
        (childId) =>
          `${entityLabel.get(childId) ?? childId} (${relationLinkLabel(definition, String(relation.relationId))})`,
      ).map((table) => ({
        ...table,
        lines: to(
          String((relation.sourceEntity as Json).targetId),
          true,
        ).flatMap((under) =>
          listsOf(
            under,
            company,
            entityId,
            (childId) => entityLabel.get(childId) ?? childId,
          ),
        ),
      })),
    );
  };
  const coded = new Set(recordCodesOf(definition).map((one) => one.entityId));
  const company = companyPlaces(definition as unknown as PaperDefinition);
  const documentTemplateTargets: DocumentTemplateTarget[] =
    definition.languageVersion === 'v6'
      ? definition.entities.flatMap((entity) => {
          const entityId = String(entity.entityId);
          const label = String(entity.label);
          if (
            entity.lifecycle !== 'active' ||
            !definition.queries.some(
              (query) =>
                query.queryType === 'get' &&
                query.tier === 'q0' &&
                query.lifecycle === 'active' &&
                recordQueryIds.has(query.queryId) &&
                (query.sourceEntity as Json).targetId === entityId,
            )
          )
            return [];
          const queries = recordQueries
            .filter(
              (query) =>
                query.queryType === 'get' &&
                (query.sourceEntity as Json).targetId === entityId,
            )
            .map((query) => {
              const worked = workedChoices(query);
              return {
                ...queryChoices(query),
                ...names(query, Boolean(query.legalEntityScope), entityId),
                ...(worked.length && { worked }),
              };
            })
            .filter(({ fields }) =>
              fields.some(
                ({ kind }) =>
                  kind === 'textFieldType' || kind === 'integerFieldType',
              ),
            );
          if (!queries.length) return [];
          const linked = linkedTables(entityId);
          const tables = (definition.relations ?? []).flatMap((relation) => {
            if (
              relation.ownership !== 'parentScopedChild' ||
              relation.lifecycle !== 'active' ||
              (relation.targetEntity as Json).targetId !== entityId
            )
              return [];
            const childId = String((relation.sourceEntity as Json).targetId);
            return recordQueries
              .filter(
                (query) =>
                  query.queryType === 'list' &&
                  (query.sourceEntity as Json).targetId === childId,
              )
              .map((query) => ({
                ...queryChoices(query),
                ...names(query, Boolean(query.legalEntityScope), entityId),
                relationId: String(relation.relationId),
                label: entityLabel.get(childId) ?? childId,
              }))
              .filter(({ fields }) => fields.length);
          });
          const templates = (definition.documentTemplateRevisions ?? []).filter(
            (revision) =>
              revision.entityId === entityId &&
              definition.documentTemplatePointers?.some(
                ({ activeRevisionId }) =>
                  activeRevisionId === revision.revisionId,
              ),
          );
          const linkedPublications = (definition.customerLinks ?? [])
            .flatMap((l) =>
              l.entityId === entityId && l.purpose.revisionId !== undefined
                ? [{ ...l, revisionId: l.purpose.revisionId }]
                : [],
            )
            .map((l) => ({
              revisionId: l.revisionId,
              definitionId: l.definitionId,
              label: l.label,
            }));
          return [
            {
              entityId,
              label,
              queries,
              tables,
              ...(linked.length && { linked }),
              ...(company.length && { company }),
              templates,
              ...(coded.has(entityId) && { codes: true as const }),
              ...(linkedPublications.length ? { linkedPublications } : {}),
            },
          ];
        })
      : [];
  const customerLinkTargets: CustomerLinkTarget[] =
    documentTemplateTargets.flatMap((target) => {
      const recipients = (definition.relations ?? []).flatMap((r) =>
        r.lifecycle === 'active' &&
        r.ownership === 'reference' &&
        Boolean(r.recipientScope) &&
        r.cardinality === 'manyToOne' &&
        (r.sourceEntity as Json).targetId === target.entityId
          ? [
              {
                relationId: String(r.relationId),
                label: String(
                  entityLabel.get(String((r.targetEntity as Json).targetId)) ??
                    r.relationId,
                ),
              },
            ]
          : [],
      );
      if (!recipients.length) return [];
      return target.templates
        .filter(
          (t) =>
            !isLabel(t) &&
            !isRowPaper(t) &&
            recordQueries.some(
              (q) => q.queryId === t.headerQueryId && q.legalEntityScope,
            ),
        )
        .map((t) => ({
          entityId: target.entityId,
          label: target.label,
          templateId: t.templateId,
          revisionId: t.revisionId,
          publication: t.label,
          recipients,
          ...(decisionMoves(definition, target.entityId).length
            ? { moves: decisionMoves(definition, target.entityId) }
            : {}),
          ...signatureSlots(definition, target.entityId, t.templateId),
          fields: paperFieldIds(
            definition as unknown as PaperDefinition,
            t,
          ).map((id) => ({
            id,
            label: String(
              linkedLabelOf(t, id) ??
                definition.fields.find((f) => f.fieldId === id)?.label ??
                target.queries
                  .flatMap(({ worked }) => worked ?? [])
                  .find(({ fieldId }) => fieldId === id)?.label ??
                id,
            ),
          })),
        }));
    });
  return {
    ...(customerLinkTargets.length
      ? {
          customerLinkTargets,
          signatureTargets: signatureTargets(definition, customerLinkTargets),
        }
      : {}),
    ...(documentTemplateTargets.length > 0 ? { documentTemplateTargets } : {}),
  };
}

/** Every level, also below an object that is itself frozen already: the page
 * of everybody who opens Customize reads these same lists. */
function freezeWhole(value: unknown, seen: Set<object>): void {
  if (typeof value !== 'object' || value === null || seen.has(value)) return;
  seen.add(value);
  Object.freeze(value);
  for (const entry of Object.values(value)) freezeWhole(entry, seen);
}

/**
 * APP-SIZE-1: what `customizationTargets` offers on one design, frozen, and
 * whether every form of it could be read. A caller that keeps the offers of a
 * live design keeps only whole ones: an error that passes must not hide a form
 * for as long as the release is live. They name nobody: who asks, and what
 * they may do, is added to them outside, at each opening.
 */
export function readOffers(
  definition: Parameters<typeof customizationTargets>[0],
  past?: DesignPast,
): { readonly targets: CustomizationTargets; readonly whole: boolean } {
  const before = unreadOffers();
  const targets = customizationTargets(definition, past);
  freezeWhole(targets, new Set());
  return { targets, whole: unreadOffers() === before };
}

/** LINES-FOLLOW-1: the tables of lines of the record types a company built. */
function ownLineActions(
  definition: { readonly operations?: readonly Json[] },
  labels: ReadonlyMap<string, string>,
): Pick<CustomizationTargets, 'ownLineActions'> {
  const found = (definition.operations ?? []).flatMap((operation) => {
    const id = String(operation.operationId);
    const table =
      operation.lifecycle === 'active' ? linesEditedBy(definition, id) : null;
    return table !== null && isTenantId(table)
      ? [{ id, label: labels.get(table) ?? table }]
      : [];
  });
  return found.length ? { ownLineActions: found } : {};
}

export function customizationTargets(
  definition: {
    readonly customerLinks?:
      | readonly {
          definitionId: string;
          label: string;
          entityId: string;
          purpose: { kind: string; revisionId?: string };
        }[]
      | undefined;
    readonly documentTemplatePointers?:
      readonly DocumentTemplatePointer[] | undefined;
    readonly documentTemplateRevisions?:
      readonly DocumentTemplateRevision[] | undefined;
    readonly calculatedDisplayFields?: LayoutDefinition['calculatedDisplayFields'];
    readonly documentFields?: readonly Json[] | undefined;
    readonly documentCategories?: readonly Json[] | undefined;
    readonly openItemPostings?:
      readonly { readonly openItemEntityId: string }[] | undefined;
    readonly postingRules?:
      | readonly {
          readonly sourceTypeId: string;
          readonly postStepId?: string | undefined;
          readonly reverseStepId?: string | undefined;
          readonly retired?: true | undefined;
          readonly switchedOn?: 'made' | 'later' | undefined;
        }[]
      | undefined;
    readonly documentTaxes?:
      readonly { readonly entityId: string }[] | undefined;
    readonly costObjects?: readonly { readonly entityId: string }[] | undefined;
    readonly ledgerDimensions?:
      | readonly {
          readonly entityId: string;
          readonly label?: string | undefined;
        }[]
      | undefined;
    readonly openItems?:
      | readonly {
          readonly entityId: string;
          readonly side: string;
          readonly direction: string;
          readonly documentDateFieldId?: string | undefined;
          readonly lines?: unknown;
        }[]
      | undefined;
    readonly entities: readonly Json[];
    readonly fields: readonly Json[];
    readonly languageVersion?: string;
    readonly operations?: readonly Json[];
    readonly permissions?: readonly Json[] | undefined;
    readonly staffRoles?: readonly unknown[] | undefined;
    readonly operationRoleNarrowings?: CustomizationTargets['permissionRestrictions'];
    readonly queries: readonly Json[];
    readonly relations?: readonly Json[];
    readonly stateMachines?: readonly Json[];
    readonly surfaces: readonly Json[];
  },
  past?: DesignPast,
): CustomizationTargets {
  const entityLabel = new Map(
    definition.entities.map((entity) => [
      String(entity.entityId),
      String(entity.label),
    ]),
  );
  const parents = lineParents(definition);
  const recordTypes = customizableRecordTypes(definition);
  const recordQueryIds = new Set(
    definition.surfaces
      .filter(
        (surface) =>
          surface.surfaceRole === 'record' && surface.lifecycle === 'active',
      )
      .map((surface) => (surface.dataSource as Json)?.targetId),
  );
  const documentEntityIds = new Set(
    definition.queries
      .filter(
        (query) =>
          query.queryType === 'get' &&
          query.tier === 'q0' &&
          query.lifecycle === 'active' &&
          !query.readModel &&
          recordQueryIds.has(query.queryId),
      )
      .map((query) => (query.sourceEntity as Json)?.targetId),
  );
  const documentTargets = definition.entities
    .filter(
      (entity) =>
        entity.lifecycle === 'active' && documentEntityIds.has(entity.entityId),
    )
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
  const documentFields = (definition.documentFields ?? [])
    .filter(
      (field) => field.lifecycle !== 'retired' && field.type !== 'signature',
    )
    .map((field) => ({
      entityId: String(field.entityId),
      fieldId: String(field.fieldId),
      label: String(field.label),
    }));
  // TOTALS-RULE-1: the actions a rule can stop, by the stage they lead to.
  const actionsOf = (entityId: string) =>
    ruledActions(definition as unknown as Json, entityId);
  const validationTargets =
    definition.languageVersion === 'v6'
      ? recordTypes.flatMap(({ entityId, label }) => {
          const operationIds = (definition.operations ?? []).flatMap(
            (operation) => {
              const effect = operation.effect as Json | undefined;
              return operation.lifecycle === 'active' &&
                operation.tier === 'o0' &&
                (effect?.kind === 'createRecordEffect' ||
                  effect?.kind === 'updateRecordEffect') &&
                (effect.entity as Json | undefined)?.targetId === entityId
                ? [String(operation.operationId)]
                : [];
            },
          );
          if (!operationIds.length) return [];
          const fields = definition.fields.flatMap((field) => {
            if (
              (field.entity as Json | undefined)?.targetId !== entityId ||
              field.lifecycle !== 'active' ||
              (field.classification !== 'public' &&
                field.classification !== 'internal')
            )
              return [];
            const valueType = formulaFieldType(
              field as Parameters<typeof formulaFieldType>[0],
              definition as unknown as Parameters<typeof formulaFieldType>[1],
            );
            return valueType
              ? [
                  {
                    fieldId: String(field.fieldId),
                    label: String(field.label),
                    valueType,
                  },
                ]
              : [];
          });
          const relatedFields = (definition.relations ?? []).flatMap(
            (relation) => {
              if (
                (relation.sourceEntity as Json | undefined)?.targetId !==
                entityId
              )
                return [];
              const relationId = String(relation.relationId);
              const targetId = (relation.targetEntity as Json | undefined)
                ?.targetId;
              return definition.fields.flatMap((field) => {
                if ((field.entity as Json | undefined)?.targetId !== targetId)
                  return [];
                const path = resolveValidationPath(
                  {
                    schemaVersion: VALIDATION_NODE_VERSION,
                    kind: 'path',
                    relationIds: [relationId],
                    fieldId: String(field.fieldId),
                  },
                  entityId,
                  definition as unknown as Parameters<
                    typeof resolveValidationPath
                  >[2],
                );
                const valueType =
                  path &&
                  formulaFieldType(
                    path.field,
                    definition as unknown as Parameters<
                      typeof formulaFieldType
                    >[1],
                  );
                if (!path || !valueType) return [];
                const relationLabel = (
                  relationId.split(':relation.')[1] ?? relationId
                ).replaceAll('_', ' ');
                return [
                  {
                    relationId,
                    fieldId: path.field.fieldId,
                    label: `${entityLabel.get(String(targetId)) ?? relationLabel} · ${path.field.label} (${relationLabel})`,
                    valueType,
                  },
                ];
              });
            },
          );
          // G13: the record's totals a rule can compare a field with.
          const totals = (
            ((definition as { rollups?: readonly Json[] }).rollups ??
              []) as readonly Json[]
          ).flatMap((rollup) => {
            if (rollup.entityId !== entityId) return [];
            const bound = bindValidationAggregate(
              definition as unknown as Parameters<
                typeof bindValidationAggregate
              >[0],
              entityId,
              String(rollup.fieldId),
            );
            return bound && typeof bound !== 'string'
              ? [
                  {
                    fieldId: bound.fieldId,
                    label: String(rollup.label),
                    valueType: bound.valueType,
                  },
                ]
              : [];
          });
          // FAB-GAPS-2: what a division reads, typed as the binder types an
          // operand: stored-currency money, totals and derived totals too.
          const bound = bindLineTotals(
            definition as unknown as Parameters<typeof bindLineTotals>[0],
          );
          const totalTypes =
            bound.status === 'bound'
              ? bound.binding.totalTypes
              : new Map<string, DisplayDecimalType>();
          const ratioOperands = [
            ...definition.fields.flatMap((field) => {
              if (
                (field.entity as Json | undefined)?.targetId !== entityId ||
                field.lifecycle !== 'active' ||
                (field.classification !== 'public' &&
                  field.classification !== 'internal')
              )
                return [];
              const type = decimalOperandType(
                definition as unknown as Parameters<
                  typeof decimalOperandType
                >[0],
                field as unknown as Parameters<typeof decimalOperandType>[1],
              );
              return type
                ? [
                    {
                      fieldId: String(field.fieldId),
                      label: String(field.label),
                      valueType: { kind: 'decimal' as const, ...type },
                      total: false,
                    },
                  ]
                : [];
            }),
            ...(
              [
                ...(((definition as { rollups?: readonly Json[] }).rollups ??
                  []) as readonly Json[]),
                ...(((definition as { derivedTotals?: readonly Json[] })
                  .derivedTotals ?? []) as readonly Json[]),
              ] as readonly Json[]
            ).flatMap((total) => {
              const type = totalTypes.get(String(total.fieldId));
              return total.entityId === entityId && type
                ? [
                    {
                      fieldId: String(total.fieldId),
                      label: String(total.label),
                      valueType: { kind: 'decimal' as const, ...type },
                      total: true,
                    },
                  ]
                : [];
            }),
          ];
          // FACTS-OF-DATES-1: or a date of them, for a time between two dates.
          const datedField = (field: Json): true | undefined =>
            (field.fieldType as Json | undefined)?.kind === 'dateFieldType' ||
            (
              (definition as { dateTimeFields?: readonly Json[] })
                .dateTimeFields ?? []
            ).some(({ fieldId }) => fieldId === field.fieldId)
              ? true
              : undefined;
          // G16-LINKED-READS-S2: a stored value reads a number of the
          // record's own header (its parent link) and no other link.
          const computedTotals = new Set(
            [
              ...(((definition as { rollups?: readonly Json[] }).rollups ??
                []) as readonly Json[]),
              ...(((definition as { derivedTotals?: readonly Json[] })
                .derivedTotals ?? []) as readonly Json[]),
            ].map((total) => String(total.fieldId)),
          );
          const headerFields = (definition.relations ?? []).flatMap(
            (relation) => {
              if (
                (relation.sourceEntity as Json | undefined)?.targetId !==
                  entityId ||
                relation.ownership !== 'parentScopedChild' ||
                relation.lifecycle !== 'active'
              )
                return [];
              const headerId = (relation.targetEntity as Json | undefined)
                ?.targetId;
              if (headerId === entityId) return [];
              return definition.fields.flatMap((field) => {
                if (
                  (field.entity as Json | undefined)?.targetId !== headerId ||
                  field.lifecycle !== 'active' ||
                  (field.classification !== 'public' &&
                    field.classification !== 'internal') ||
                  computedTotals.has(String(field.fieldId))
                )
                  return [];
                const type = decimalOperandType(
                  definition as unknown as Parameters<
                    typeof decimalOperandType
                  >[0],
                  field as unknown as Parameters<typeof decimalOperandType>[1],
                );
                const date = datedField(field);
                return (type && type.currency === null) || date
                  ? [
                      {
                        relationId: String(relation.relationId),
                        fieldId: String(field.fieldId),
                        label: String(field.label),
                        ...(date ? { date } : {}),
                      },
                    ]
                  : [];
              });
            },
          );
          // UNIVERSAL-CALCULATIONS-2 (a): the numbers of each record this
          // record links to (a reference link), read by a stored formula.
          const linkLabel = relationLabels(definition);
          const linkFields = (definition.relations ?? []).flatMap(
            (relation) => {
              if (
                (relation.sourceEntity as Json | undefined)?.targetId !==
                  entityId ||
                relation.ownership !== 'reference' ||
                relation.cardinality !== 'manyToOne' ||
                relation.lifecycle !== 'active'
              )
                return [];
              const linkedId = (relation.targetEntity as Json | undefined)
                ?.targetId;
              const link = linkLabel(String(relation.relationId));
              return definition.fields.flatMap((field) => {
                if (
                  (field.entity as Json | undefined)?.targetId !== linkedId ||
                  field.lifecycle !== 'active' ||
                  (field.classification !== 'public' &&
                    field.classification !== 'internal') ||
                  computedTotals.has(String(field.fieldId))
                )
                  return [];
                const type = decimalOperandType(
                  definition as unknown as Parameters<
                    typeof decimalOperandType
                  >[0],
                  field as unknown as Parameters<typeof decimalOperandType>[1],
                );
                const date = datedField(field);
                return (type && type.currency === null) || date
                  ? [
                      {
                        relationId: String(relation.relationId),
                        link,
                        fieldId: String(field.fieldId),
                        label: String(field.label),
                        ...(date ? { date } : {}),
                      },
                    ]
                  : [];
              });
            },
          );
          // UNIVERSAL-CALCULATIONS-2 (b): the numbers of the records each
          // collection of this record holds (a line table, or the records
          // linking to it), totalled inside a formula.
          const workedOut = new Set(
            (
              (definition as { derivedDecimals?: readonly Json[] })
                .derivedDecimals ?? []
            ).map((entry) => entry.fieldId),
          );
          const collections = (definition.relations ?? []).flatMap(
            (relation) => {
              if (
                (relation.targetEntity as Json | undefined)?.targetId !==
                  entityId ||
                relation.cardinality !== 'manyToOne' ||
                relation.lifecycle !== 'active' ||
                (relation.ownership !== 'parentScopedChild' &&
                  relation.ownership !== 'reference')
              )
                return [];
              const sourceId = String(
                (relation.sourceEntity as Json | undefined)?.targetId,
              );
              if (sourceId === entityId) return [];
              const collection = entityLabel.get(sourceId) ?? sourceId;
              return definition.fields.flatMap((field) => {
                if (
                  (field.entity as Json | undefined)?.targetId !== sourceId ||
                  field.lifecycle !== 'active' ||
                  (field.classification !== 'public' &&
                    field.classification !== 'internal')
                )
                  return [];
                const type = decimalOperandType(
                  definition as unknown as Parameters<
                    typeof decimalOperandType
                  >[0],
                  field as unknown as Parameters<typeof decimalOperandType>[1],
                );
                return type
                  ? [
                      {
                        relationId: String(relation.relationId),
                        collection,
                        fieldId: String(field.fieldId),
                        label: String(field.label),
                        // A total adds up a value every row has.
                        ...(field.presence === 'required' ||
                        workedOut.has(field.fieldId)
                          ? {}
                          : { optional: true as const }),
                      },
                    ]
                  : [];
              });
            },
          );
          // FORMULAS-1: the texts, yes/no and choices a formula reads and fills.
          const otherKinds = (definition.relations ?? []).reduce<
            NonNullable<LiteralValidationTarget['otherKinds']>
          >(
            (found, relation) => {
              const from = (relation.sourceEntity as Json | undefined)
                ?.targetId;
              const to = (relation.targetEntity as Json | undefined)?.targetId;
              if (
                relation.lifecycle !== 'active' ||
                relation.cardinality !== 'manyToOne' ||
                from === to ||
                (relation.ownership !== 'parentScopedChild' &&
                  relation.ownership !== 'reference')
              )
                return found;
              const relationId = String(relation.relationId);
              return [
                ...found,
                ...(from === entityId
                  ? kindsOf(definition, to)
                      .filter(({ holds }) => holds !== 'date')
                      .map((field) => ({
                        ...field,
                        relationId,
                        ...(relation.ownership === 'reference'
                          ? { link: linkLabel(relationId) }
                          : {}),
                      }))
                  : []),
                ...(to === entityId
                  ? kindsOf(definition, from).map((field) => ({
                      ...field,
                      relationId,
                      collection: entityLabel.get(String(from)) ?? String(from),
                    }))
                  : []),
              ];
            },
            kindsOf(definition, entityId).filter(
              ({ holds }) => holds !== 'date',
            ),
          );
          const facts = factOffers(definition, entityId, linkLabel);
          const actions = actionsOf(entityId);
          return fields.length || asksMore(facts)
            ? [
                {
                  ...(collections.length ? { collections } : {}),
                  entityId,
                  label,
                  operationIds,
                  fields,
                  ratioOperands,
                  ...(relatedFields.length ? { relatedFields } : {}),
                  ...(headerFields.length ? { headerFields } : {}),
                  ...(linkFields.length ? { linkFields } : {}),
                  ...(totals.length ? { totals } : {}),
                  ...(actions.length ? { actions } : {}),
                  ...(otherKinds.length ? { otherKinds } : {}),
                  ...(asksMore(facts) ? { facts } : {}),
                },
              ]
            : [];
        })
      : [];
  const unshown = unshownTotals(definition as unknown as Json).map((total) => ({
    ...total,
    recordType: entityLabel.get(total.entityId) ?? total.entityId,
  }));
  const calculatedDisplayTargets: CalculatedDisplayTarget[] = [];
  if (definition.languageVersion === 'v6') {
    const surfaces = definition.surfaces.flatMap((surface) => {
      const kind = surface.surfaceRole;
      if (
        (kind !== 'list' && kind !== 'record') ||
        surface.lifecycle !== 'active'
      )
        return [];
      const query = definition.queries.find(
        (query) =>
          query.lifecycle === 'active' &&
          query.queryId ===
            (surface.dataSource as Json | undefined)?.targetId &&
          !query.readModel &&
          query.tier === 'q0' &&
          query.queryType === (kind === 'record' ? 'get' : 'list'),
      );
      if (!query) return [];
      const entityId = String((query.sourceEntity as Json).targetId);
      const declared =
        kind === 'list'
          ? (surface.list as Json | undefined)?.columns
          : (surface.composition as Json | undefined)?.fields;
      const columns =
        declared ??
        (isTenantId(entityId) && parents.has(entityId)
          ? query.selections
          : undefined);
      if (!Array.isArray(columns)) return [];
      const surfaceId = String(surface.surfaceId);
      const used = (definition.calculatedDisplayFields ?? []).filter(
        ({ displaySinks }) =>
          displaySinks.some((sink) => sink.surfaceId === surfaceId),
      ).length;
      if (
        columns.length + used >= (kind === 'list' ? 16 : 48) ||
        columns.some(({ orderKey }) => Number(orderKey) + used >= 1_000_000)
      )
        return [];
      const fields = (
        query.selections as readonly { field: { targetId: string } }[]
      ).map(({ field }) => field.targetId);
      return [
        {
          kind,
          surfaceId,
          label: String(surface.label),
          entityId: String((query.sourceEntity as Json).targetId),
          fields,
        },
      ];
    });
    for (const record of surfaces.filter(({ kind }) => kind === 'record')) {
      const fields = definition.fields.flatMap((field) => {
        if (
          !record.fields.includes(String(field.fieldId)) ||
          field.lifecycle !== 'active'
        )
          return [];
        const valueType = displayTypeForField(
          field as Parameters<typeof displayTypeForField>[0],
          definition as unknown as Parameters<typeof displayTypeForField>[1],
        );
        return valueType
          ? [
              {
                fieldId: String(field.fieldId),
                label: String(field.label),
                valueType,
              },
            ]
          : [];
      });
      if (fields.length)
        calculatedDisplayTargets.push({
          entityId: record.entityId,
          label: record.label,
          recordSurfaceId: record.surfaceId,
          fields,
          lists: surfaces.filter(
            ({ kind, entityId, fields: listFields }) =>
              kind === 'list' &&
              entityId === record.entityId &&
              fields.some(({ fieldId }) => listFields.includes(fieldId)),
          ),
        });
    }
  }
  const choiceFields = definition.fields
    .filter(
      (field) =>
        isTenantId(String(field.fieldId)) &&
        (field.fieldType as Json).kind === 'enumFieldType',
    )
    .map((field) => ({
      fieldId: String(field.fieldId),
      label: `${entityLabel.get(String((field.entity as Json).targetId)) ?? ''} — ${String(field.label)}`,
      options: ((field.fieldType as Json).options as Json[])
        .slice()
        .sort((left, right) => Number(left.orderKey) - Number(right.orderKey))
        .map((option) => String(option.label)),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
  const queryEntity = new Map(
    definition.queries.map((query) => [
      String(query.queryId),
      String((query.sourceEntity as Json | undefined)?.targetId ?? ''),
    ]),
  );
  const forms = definition.surfaces
    .filter((surface) => surface.surfaceRole === 'form' && !surface.layouts)
    .map((surface) => {
      const fields = ((surface.documentEditor as Json | undefined)
        ?.headerFields ??
        (surface.form as Json | undefined)?.fields ??
        []) as Json[];
      return {
        surfaceId: String(surface.surfaceId),
        label: String(surface.label),
        fields: fields
          .filter((field) => isTenantId(String(field.fieldId)))
          .map((field) => ({
            fieldId: String(field.fieldId),
            label: String(field.label),
            upFront: field.disclosure !== 'more',
          })),
      };
    })
    .filter((form) => form.fields.length > 0);
  // Once for the whole design (`engine-sources.ts`), not once for each list.
  const catalogue = engineCatalogue(definition);
  const figuresOffered = (
    query: Json | undefined,
    entityId: string,
    list: unknown,
  ) =>
    (query?.legalEntityScope as Json | undefined)?.cardinality === 'exactlyOne'
      ? (catalogue.figuresOf.get(entityId) ?? []).filter(
          // Once: the older spelling of a figure is that figure.
          ({ figureId }) =>
            figureId !== chargeFigureId(entityId) ||
            !((list as SurfaceList | undefined)?.columns ?? []).some(
              ({ charge }) => charge,
            ),
        )
      : [];
  const availableColumns = (surface: Json) => {
    const query = definition.queries.find(
      (q) => q.queryId === (surface.dataSource as Json).targetId,
    );
    const entityId = (query?.sourceEntity as Json | undefined)?.targetId;
    const columns = (
      ((surface.list as Json | undefined)?.columns ??
        ((query?.selections ?? []) as Json[]).map((selection) => {
          const fieldId = (selection.field as Json).targetId;
          return {
            field: fieldId,
            label: definition.fields.find((field) => field.fieldId === fieldId)
              ?.label,
            orderKey: selection.orderKey,
          };
        })) as Json[]
    )
      .slice()
      .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))
      .map((c) => ({ fieldId: String(c.field), label: String(c.label) }));
    return [
      ...columns,
      // SMART-LIST-1: figures an engine declares of these records.
      ...figuresOffered(query, String(entityId), surface.list)
        .filter(({ figureId }) => !columns.some((c) => c.fieldId === figureId))
        .map(({ figureId, label }) => ({
          fieldId: figureId,
          label,
          hidden: true as const,
        })),
      ...definition.fields
        .filter(
          (f) =>
            (f.entity as Json).targetId === entityId &&
            !columns.some((c) => c.fieldId === f.fieldId),
        )
        .map((f) => ({
          fieldId: String(f.fieldId),
          label: String(f.label),
          hidden: true as const,
        })),
    ];
  };
  const lists = definition.surfaces
    .filter(
      (surface) =>
        surface.surfaceRole === 'list' &&
        !hasSource(surface.list) &&
        eligible(
          queryEntity.get(String((surface.dataSource as Json).targetId)) ?? '',
        ),
    )
    .map((surface) => {
      const surfaceId = String(surface.surfaceId);
      const columns = availableColumns(surface);
      const declared = surface.list as Json | undefined;
      const entity = queryEntity.get(
        String((surface.dataSource as Json).targetId),
      )!;
      const [namespace, entityName] = entity.split(':');
      const declaredColumns = declared?.columns as Json[] | undefined;
      const visible = declaredColumns
        ? declaredColumns
            .slice()
            .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))
            .map((column) => ({
              columnId: String(column.columnId),
              label: String(column.label),
              title: column.role === 'title',
              sortable: column.sortable === true,
            }))
        : columns
            .filter((column) => !('hidden' in column))
            .map((column, index) => ({
              columnId: listColumnId(
                namespace!,
                entityName!.slice('entity.'.length),
                column.fieldId,
              ),
              label: column.label,
              title: index === 0,
              sortable: true,
            }));
      const own = new Set(visible.map(({ columnId }) => columnId));
      const figures = figuresOffered(
        (definition.queries as Json[]).find(
          (q) => q.queryId === (surface.dataSource as Json).targetId,
        ),
        entity,
        declared,
      );
      const addable = new Set(
        figures.filter(figureAdds).map(({ figureId }) => figureId),
      );
      const filters = (declared?.filters ?? []) as NonNullable<
        CustomizationTargets['lists'][number]['savedView']
      >['filters'];
      // LIST-FILTERS: what a view may pin beyond the declared List filters.
      const machine = ((definition.stateMachines ?? []) as Json[]).find(
        (m) => (m.entity as Json).targetId === entity,
      );
      // A field the list already declares a filter for is offered once, as that filter.
      const declaredFilterFields = new Set(
        filters.map((filter) => filter.field),
      );
      const choices = [
        ...(machine
          ? [
              {
                field: `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`,
                label: 'Status',
                status: true,
                options: (machine.states as Json[]).map((state) => ({
                  value: String(state.stateId),
                  label: String(state.label),
                })),
              },
            ]
          : []),
        ...definition.fields.flatMap((f) => {
          const type = f.fieldType as Json | undefined;
          // A normalized package also lists the lifecycle's state field.
          const statusId = machine
            ? `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`
            : null;
          return (f.entity as Json).targetId === entity &&
            f.fieldId !== statusId &&
            type?.kind === 'enumFieldType'
            ? [
                {
                  field: String(f.fieldId),
                  label: String(f.label),
                  status: false,
                  options: (type.options as Json[]).map((option) => ({
                    value: String(option.optionId),
                    label: String(option.label),
                  })),
                },
              ]
            : [];
        }),
      ].filter((choice) => !declaredFilterFields.has(choice.field));
      const mine = ((declaredColumns ?? []) as Json[]).flatMap((column) => {
        const relation = (definition.relations ?? []).find(
          (r) => r.relationId === column.field,
        );
        const target = relation
          ? definition.entities.find(
              (e) => e.entityId === (relation.targetEntity as Json).targetId,
            )
          : undefined;
        return column.relation === true &&
          relation &&
          (relation.sourceEntity as Json).targetId === entity &&
          relation.cardinality === 'manyToOne' &&
          target?.accountLinkTarget
          ? [{ field: String(column.field), label: String(column.label) }]
          : [];
      });
      const linked = linkedViewChoices(
        definition as unknown as Json,
        String(entity),
        (declaredColumns ?? []) as Json[],
      );
      const ofCompany =
        (definition.queries as Json[]).find(
          (q) => q.queryId === (surface.dataSource as Json).targetId,
        )?.legalEntityScope !== undefined;
      const compared = listConditionValues(
        definition as unknown as Parameters<typeof listConditionValues>[0],
        String(entity),
        (declaredColumns ?? []) as Json[] as never,
        catalogue,
        (linked) => tierBoundary(linked) === null,
      );
      return {
        columns,
        label: String(surface.label),
        surfaceId,
        ...savedViewTargets(surface),
        ...(((declared?.views as Json[] | undefined)?.filter(
          (view) => view.layout,
        ).length ?? 0) < 8 && visible.length > 0
          ? {
              savedView: {
                columns: [
                  ...visible.map((column) => ({
                    ...column,
                    ...(addable.has(column.columnId) && {
                      adds: true as const,
                    }),
                  })),
                  ...figures
                    .filter(({ figureId }) => !own.has(figureId))
                    .map((figure) => ({
                      columnId: figure.figureId,
                      label: figure.label,
                      title: false,
                      sortable: figure.known === 'every',
                      ...(figureAdds(figure) && { adds: true as const }),
                      extra: true as const,
                    })),
                ],
                filters,
                choices,
                mine,
                ...(linked.length && { linked }),
                ...(compared.length && { compared }),
                ...(ofCompany && { ofCompany: true as const }),
              },
            }
          : {}),
      };
    })
    .concat(sourceListTargets(definition as never, catalogue) as never)
    .sort((left, right) => left.label.localeCompare(right.label));
  const builtInLinkSources = definition.entities
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      const shared = linkableSharedBuiltIn(definition, entityId);
      return shared || linkableBuiltInHeader(definition, entityId)
        ? [
            {
              entityId,
              label: String(entity.label),
              ...(shared ? { sharedTargetsOnly: true as const } : {}),
            },
          ]
        : [];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
  const knownOf = knownForPages(definition, catalogue);
  const linkTargets = definition.entities
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      const target = linkTarget(definition, entityId);
      return target
        ? [
            {
              entityId,
              label: String(entity.label),
              companyOwned: target.companyOwned,
            },
          ]
        : [];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
  const metricLists = definition.surfaces.some(
    (surface) =>
      String(surface.surfaceId).endsWith(':surface.inventory_today') &&
      surface.launcher,
  )
    ? definition.surfaces
        .flatMap((surface) => {
          const list = surface.list as Json | undefined;
          if (
            !list ||
            surface.surfaceRole !== 'list' ||
            surface.lifecycle !== 'active'
          )
            return [];
          const query = definition.queries.find(
            (candidate) =>
              candidate.queryId === (surface.dataSource as Json).targetId,
          );
          if (
            !query ||
            query.queryType !== 'list' ||
            query.tier !== 'q0' ||
            query.lifecycle !== 'active' ||
            query.readModel
          )
            return [];
          return [
            {
              surfaceId: String(surface.surfaceId),
              label: String(surface.label),
              views: (list.views as Json[]).map((view) => ({
                viewId: String(view.viewId),
                label: String(view.label),
              })),
              measures: (list.progress || list.figures
                ? []
                : ((query.listSumFields ?? []) as string[])
              ).map((fieldId) => ({
                fieldId,
                label: String(
                  definition.fields.find((field) => field.fieldId === fieldId)
                    ?.label,
                ),
              })),
            },
          ];
        })
        .sort((left, right) => left.label.localeCompare(right.label))
    : [];
  const journalTargets = journalCostObjectTargets(definition);
  const costTargets = costObjectTargets(
    definition as Parameters<typeof costObjectTargets>[0],
  );
  const approvedMoves = (
    (definition.stateMachines ?? []) as readonly Json[]
  ).flatMap((machine) => {
    if (machine.lifecycle === 'retired') return [];
    const entityId = String((machine.entity as Json).targetId);
    return (machine.transitions as readonly Json[]).flatMap((transition) => {
      const approval = transition.approval as Json | undefined;
      if (!approval) return [];
      const roleKey = (approval.approver as Json | undefined)?.roleKey;
      return [
        {
          entityId,
          label: entityLabel.get(entityId) ?? entityId,
          action: String(transition.label),
          ...(roleKey !== undefined && { roleKey: String(roleKey) }),
          ...(approval.steps !== undefined && { byAmount: true as const }),
          ...(approval.lines !== undefined && { byLines: true as const }),
          ...(approval.inOrder !== undefined && { inOrder: true as const }),
          requesterMayDecide: approval.requesterMayDecide === true,
        },
      ];
    });
  });
  const comparedLines = (
    (definition.stateMachines ?? []) as readonly Json[]
  ).flatMap((machine) => {
    if (machine.lifecycle === 'retired') return [];
    const entityId = String((machine.entity as Json).targetId);
    return lineLimitOffers(definition, entityId).map((offer) => ({
      entityId,
      ...offer,
    }));
  });
  const postingTargets = (definition.openItems ?? []).flatMap((item) => {
    const shape = targetPostingShape(definition, item.entityId);
    if (
      !shape ||
      !eligible(item.entityId) ||
      !definition.entities.some(
        (e) => e.entityId === item.entityId && e.lifecycle !== 'retired',
      ) ||
      definition.openItemPostings?.some(
        (p) => p.openItemEntityId === item.entityId,
      ) ||
      definition.operations?.some(
        (o) =>
          ((o.documentPosting as Json | undefined)?.header as Json | undefined)
            ?.entity === item.entityId,
      )
    )
      return [];
    return [
      {
        entityId: item.entityId,
        label: entityLabel.get(item.entityId) ?? item.entityId,
        lined: shape.lineEntityId !== null,
        roleIds: postingRoles(shape),
        ...(() => {
          const links = postingCostObjectLinks(
            definition as Parameters<typeof postingCostObjectLinks>[0],
            shape.lineEntityId,
          ).map((l) => ({
            relationId: l.relationId,
            label: entityLabel.get(l.targetEntityId) ?? l.targetEntityId,
          }));
          return links.length ? { costObjectLinks: links } : {};
        })(),
        ...(shape.direction === 'receivable' &&
        shape.side === 'debit' &&
        shape.lineEntityId !== null
          ? { recognizable: true as const }
          : {}),
        ...(shape.direction === 'payable' &&
        shape.side === 'debit' &&
        shape.lineEntityId !== null
          ? { spreadable: true as const }
          : {}),
        ...(creditInvoiceLinks(definition, item.entityId).length
          ? { creditLinks: creditInvoiceLinks(definition, item.entityId) }
          : {}),
      },
    ];
  });
  const lineAccountTargets = (definition.openItemPostings ?? []).flatMap(
    (rule) => {
      const entityId = rule.openItemEntityId;
      const { counterRole } = rule as unknown as {
        readonly counterRole: {
          readonly defaultRoleId: string;
          readonly allowedRoleIds: readonly string[];
          readonly lineRoleFieldId?: string;
          readonly lineAccountFieldId?: string;
        };
      };
      const item = definition.openItems?.find(
        (i) => i.entityId === entityId,
      ) as Json | undefined;
      return !item?.lines ||
        item.credits ||
        item.returned ||
        counterRole.lineAccountFieldId ||
        !eligible(entityId) ||
        !definition.entities.some(
          (e) => e.entityId === entityId && e.lifecycle !== 'retired',
        )
        ? []
        : [
            {
              entityId,
              label: entityLabel.get(entityId) ?? entityId,
              defaultRoleId: counterRole.defaultRoleId,
              roleIds: counterRole.allowedRoleIds,
              chosen: counterRole.lineRoleFieldId !== undefined,
            },
          ];
    },
  );
  const taxed = new Set(
    (definition.documentTaxes ?? []).map((tax) => String(tax.entityId)),
  );
  const documentTaxTargets: DocumentTaxTarget[] = (definition.openItems ?? [])
    .filter(
      (item) =>
        item.lines !== undefined &&
        item.documentDateFieldId !== undefined &&
        !taxed.has(String(item.entityId)) &&
        !writesOffIn(definition, String(item.entityId)) &&
        definition.entities.some(
          (entity) =>
            entity.entityId === item.entityId && entity.lifecycle !== 'retired',
        ),
    )
    .map((item) => ({
      entityId: String(item.entityId),
      label: entityLabel.get(String(item.entityId)) ?? String(item.entityId),
      side: item.side === 'credit' ? ('credit' as const) : ('debit' as const),
      direction:
        item.direction === 'payable'
          ? ('payable' as const)
          : ('receivable' as const),
      ...documentTaxTies(definition, item),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
  const matchTargets = documentMatchTargets(definition);
  const postingRuleTargets = postingRuleTargetsOf(definition, entityLabel);
  const unpostedActions = unpostedEntrances(definition).map(
    ({ stands }) => stands,
  );
  const postingRuleForms = postingRuleFormsOf(definition, postingRuleTargets);
  return Object.freeze({
    ...(postingRuleTargets.length ? { postingRuleTargets } : {}),
    ...(unpostedActions.length ? { unpostedActions } : {}),
    ...(postingRuleForms.length ? { postingRuleForms } : {}),
    ...(journalTargets.length
      ? { journalCostObjectTargets: journalTargets }
      : {}),
    ...(costTargets.length ? { costObjectTargets: costTargets } : {}),
    ...(postingTargets.length ? { postingTargets } : {}),
    ...(lineAccountTargets.length ? { lineAccountTargets } : {}),
    bookingRules: bookingRuleTargets(definition),
    bookingClasses: bookingClassTargets(definition),
    bookableResources: bookableResourceTargets(definition),
    bookingOwners: bookingOwnerTargets(definition),
    ...bookingStatesOffers(definition),
    ...(documentTaxTargets.length ? { documentTaxTargets } : {}),
    ...(matchTargets.length ? { documentMatchTargets: matchTargets } : {}),
    ...(validationTargets.length ? { validationTargets } : {}),
    ...(calculatedDisplayTargets.length ? { calculatedDisplayTargets } : {}),
    ...(unshown.length ? { unshownTotals: unshown } : {}),
    ...(definition.operationRoleNarrowings && {
      permissionRestrictions: definition.operationRoleNarrowings,
    }),
    ...ownLineActions(definition, entityLabel),
    ...(definition.operations && {
      permissionActions: definition.operations
        .filter(
          (operation) =>
            operation.lifecycle === 'active' &&
            isNarrowableOperationId(String(operation.operationId)),
        )
        .map((operation) => ({
          id: String(operation.operationId),
          label: String(
            operation.label ??
              String(operation.operationId)
                .split(':operation.')
                .at(-1)!
                .replaceAll('_', ' '),
          ),
        }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    }),
    templateBindings: recordTemplateOffers(definition),
    maps: mapTargets(definition),
    presentation: presentationTargets(
      definition as unknown as Parameters<typeof presentationTargets>[0],
      () => catalogue,
    ),
    tickedButtons: tickedButtonOffers(definition),
    popupActions: allPopupOptions(definition),
    // CHANGE-KIND-SCAFFOLD-1: the offers of every descriptor kind.
    ...changeKindTargets(
      CHANGE_KINDS,
      definition as unknown as Readonly<Record<string, unknown>>,
      past,
      catalogue,
    ),
    reports: reportTargets(definition),
    sourceReports: sourceReportTargets(definition),
    layouts: definition.surfaces.flatMap((s) =>
      (['create', 'edit', 'detail'] as const).flatMap((mode) => {
        const target = currentLayout(definition, s, mode);
        return target
          ? [
              mode === 'detail'
                ? {
                    ...target,
                    known: knownOf(s as Json),
                    composed: (s as Json).composition !== undefined,
                  }
                : target,
            ]
          : [];
      }),
    ),
    choiceFields,
    forms,
    linkTargets,
    ...(builtInLinkSources.length ? { builtInLinkSources } : {}),
    ...(definition.staffRoles?.length
      ? {
          approverRoles: (definition.staffRoles as readonly Json[]).map(
            (role) => ({
              roleKey: String(role.roleKey),
              label: String(role.label),
              permissions:
                role.applicationPermissions === 'all'
                  ? ('all' as const)
                  : (role.applicationPermissions as readonly string[]),
              ...(role.sharedNames === true && { sharedNames: true as const }),
              ...(Array.isArray(role.choices) && {
                choices: role.choices as RoleChoice[],
              }),
            }),
          ),
        }
      : {}),
    ...(approvedMoves.length ? { approvedMoves } : {}),
    ...(comparedLines.length ? { comparedLines } : {}),
    lists,
    ...drawingsOf(definition),
    recordTypes,
    ...childLifecycleOffers(definition),
    ...(documentTargets.length > 0 ? { documentTargets } : {}),
    ...(documentFields.length > 0 ? { documentFields } : {}),
    ...documentOffers(definition),
    ...activeSignatureSlots(definition),
    ...timeClockOffers(definition),
    ...workLogOffers(definition),
    ...guardMoveOffers(definition),
    ...lineFillTargets(definition),
    ...structureOffers(definition),
    ...formOffers(definition, catalogue),
    ...uploadTargets(definition),
    ...(metricLists.length ? { metricLists } : {}),
  });
}

function uploadTargets(
  definition: Parameters<typeof customerUploadTargets>[0],
) {
  const targets = customerUploadTargets(definition);
  return targets.length ? { customerUploadTargets: targets } : {};
}

/**
 * X14 Decide: the moves a customer decision may designate, offered once the
 * record type has a lifecycle. Only ordinary moves without a staff approval
 * block or review fields are listed; the compiler admits the final pair.
 */
function decisionMoves(
  definition: {
    operations?: readonly unknown[];
    stateMachines?: readonly unknown[];
  },
  entityId: string,
): { operationId: string; label: string; from: string; to: string }[] {
  const machine = (definition.stateMachines ?? []).find(
    (m) =>
      (m as Json).lifecycle === 'active' &&
      ((m as Json).entity as Json).targetId === entityId,
  ) as Json | undefined;
  if (!machine) return [];
  const states = machine.states as Json[];
  const stateLabel = (id: unknown) =>
    String(states.find((state) => state.stateId === id)?.label ?? id);
  return (definition.operations ?? []).flatMap((value) => {
    const operation = value as Json;
    const effect = operation.effect as Json | undefined;
    const move = (machine.transitions as Json[]).find(
      (t) =>
        effect?.kind === 'transitionStateEffect' &&
        t.transitionId === (effect.transition as Json).targetId,
    );
    return operation.lifecycle === 'active' &&
      move &&
      !move.approval &&
      !move.argumentFields &&
      // HOLD-WRITERS-1 (review H1): a move only staff may press is not offered.
      !customerDecisionStaffOnly(
        definition,
        entityId,
        String(operation.operationId),
      )
      ? [
          {
            operationId: String(operation.operationId),
            label: String(move.label),
            from: stateLabel((move.fromState as Json).targetId),
            to: stateLabel((move.toState as Json).targetId),
          },
        ]
      : [];
  });
}

/**
 * X14 Sign: the signature slots a link for this publication may ask for, the
 * slots of the record type that sign this template. Omitted when there are
 * none, so a target without slots keeps its bytes.
 */
function signatureSlots(
  definition: { readonly documentFields?: readonly Json[] | undefined },
  entityId: string,
  templateId: string,
): { signatureSlots?: { fieldId: string; label: string }[] } {
  const slots = (definition.documentFields ?? []).flatMap((field) =>
    field.type === 'signature' &&
    // SIGN-SLOT-CUSTOMIZE S1: a retired slot is never offered to a link.
    field.lifecycle !== 'retired' &&
    field.entityId === entityId &&
    (field.source as Json | undefined)?.templateId === templateId
      ? [{ fieldId: String(field.fieldId), label: String(field.label) }]
      : [],
  );
  return slots.length ? { signatureSlots: slots } : {};
}

/** TIME-CLOCK §5.4: the Customize entries for time, from the definition. */
function timeClockOffers(definition: unknown): {
  timeEntries?: readonly TimeEntriesOffer[];
  clockedLines?: readonly ClockedLines[];
  timeClockRules?: TimeClockRulesChoices | null;
} {
  const source = definition as Parameters<typeof timeEntriesTargets>[0];
  let offered: ReturnType<typeof timeEntriesTargets>;
  try {
    offered = timeEntriesTargets(source);
  } catch {
    noteUnreadOffer();
    return {};
  }
  if (!offered.length) return {};
  const rules = (definition as { timeClockRules?: TimeClockRulesChoices })
    .timeClockRules;
  const lines = clockedLines(source);
  return {
    ...(lines.length ? { clockedLines: lines } : {}),
    timeEntries: offered.map((target) => {
      let change: CustomizationPatch | null = null;
      if (!target.declared && !target.counted)
        try {
          change = timeEntriesChange(source, { entityId: target.entityId });
        } catch {
          noteUnreadOffer();
          change = null;
        }
      const own =
        target.lineOf === undefined ? null : lineHours(source, target.entityId);
      return { ...target, ...(own && { lines: own }), change };
    }),
    timeClockRules: rules
      ? {
          overlap: rules.overlap,
          flagOpenAfterHours: rules.flagOpenAfterHours,
          selfCorrect: rules.selfCorrect,
        }
      : null,
  };
}

/** BOM-3a: the record types "Lines can contain another list" offers. */
function structureOffers(definition: unknown): {
  structures?: readonly StructureTarget[];
} {
  const offered = structureTargets(definition);
  return offered.length ? { structures: offered } : {};
}

/**
 * CUSTOMIZE-FORMS-1: the catalogs of linked steps, line stock and rate plan
 * bindings, each omitted when it offers nothing so other targets keep their
 * bytes.
 */
function formOffers(
  definition: unknown,
  catalogue: EngineCatalogue,
): {
  linkedSteps?: readonly LinkedStepTarget[];
  linkedStepRemovals?: readonly LinkedStepRemoval[];
  openedRecords?: readonly OpenedRecordTarget[];
  openedRecordRemovals?: readonly OpenedRecordRemoval[];
  lineStock?: readonly LineStockTarget[];
  lineStockEdits?: readonly LineStockEditTarget[];
  queryLists?: readonly CompanyQueryOffer[];
  querySources?: readonly CompanyQuerySourceOffer[];
  programs?: readonly LogicBlockDefinition[];
  idlePrograms?: readonly string[];
  ratePlanBindings?: RatePlanBindingTargets;
  lineBilling?: readonly LineBillingTarget[];
  shareBilling?: readonly LineBillingTarget[];
  wordedButtons?: readonly WordedButton[];
  readyButtons?: readonly ReadyButton[];
  billDays?: readonly BillDayButton[];
  conditionButtons?: readonly ConditionButton[];
  answerButtons?: readonly AnswerButton[];
  fileButtons?: readonly FileButton[];
  billRules?: readonly BillRuleButton[];
  stageBills?: readonly StageBillTarget[];
  timeBilling?: readonly TimeBillingTarget[];
  collect?: readonly CollectTarget[];
  taxRules?: readonly TaxRulesTarget[];
  salesTax?: readonly SalesTaxTarget[];
  madeTotals?: readonly MadeTotalOffer[];
  bookedTimes?: readonly BookedTimeOffer[];
  documentGenerations?: readonly DocumentGenerationTarget[];
  pressUndos?: readonly PressUndoTarget[];
  lineMoves?: readonly LineMoveTarget[];
  bookingSlotTasks?: readonly BookingSlotTasksTarget[];
  bookingSlotStock?: readonly SlotStockTarget[];
  bookingSlotPeriods?: readonly SlotPeriodTarget[];
  bookingSlotExchange?: readonly SlotExchangeTarget[];
  bookingSlotDates?: readonly SlotDatesTarget[];
  lifecycleActions?: readonly LifecycleActionTarget[];
  bookingSlotLosses?: readonly SlotLossesTarget[];
  bookingSlotCorrections?: readonly SlotCorrectionsTarget[];
  bookingSlotLate?: readonly SlotLateTarget[];
  bookingSlotMaking?: readonly SlotMakingTarget[];
  bookingSlotKinds?: readonly SlotKindTarget[];
  bookingSlotDownTime?: readonly SlotPauseTarget[];
  bookingSlotChargeStop?: readonly SlotStopTarget[];
  bookingSlotMoments?: readonly SlotMomentsTarget[];
} {
  // A catalog that cannot be read hides only its own forms, so the rest of
  // Customize still opens; the failure is logged, never silent, and the
  // catalogs are tested directly over their fixtures (customize-forms test).
  const safe = <T>(name: string, read: () => T, fallback: T): T => {
    try {
      return read();
    } catch (error) {
      noteUnreadOffer();
      console.error(
        `Customize could not read the ${name} catalog; its form is hidden.`,
        error,
      );
      return fallback;
    }
  };
  /** A design that is still being drafted lacks what the compiler adds, such as
   * the stage field of a list that got its stages in the same set. */
  let whole: ReturnType<typeof catalogDefinition> | undefined;
  const asCompiled = () => (whole ??= catalogDefinition(definition));
  // The billing form drafts the very same steps offered above it. Share only
  // a successful read on this one visit. Each failed form keeps its own error.
  let links: readonly LinkedStepTarget[] | undefined;
  const linksHere = () => (links ??= linkedStepTargets(definition));
  const linkedSteps = safe('linked step', linksHere, []);
  const removals = safe(
    'linked step removal',
    () => linkedStepRemovals(definition),
    [],
  );
  const openedRecords = safe(
    'opened record',
    () => openedRecordTargets(asCompiled()),
    [],
  );
  const openedRemovals = safe(
    'opened record removal',
    () => openedRecordRemovals(definition),
    [],
  );
  const lineStock = safe('line stock', () => lineStockTargets(definition), []);
  const moveKinds = safe('move meaning', () => moveKindTargets(definition), []);
  const editStages = safe(
    'stages for editing',
    () => editStageTargets(definition),
    [],
  );
  const lineStockEdits = safe(
    'line stock edit',
    () => lineStockEditTargets(definition),
    [],
  );
  const ratePlanBindings = safe(
    'rate plan binding',
    () => ratePlanBindingTargets(definition),
    {
      plans: [],
      billedTypes: [],
      invoices: [],
    },
  );
  const queryLists = safe(
    'query lists',
    () => companyQueryOffers(definition, relationLabels(definition), catalogue),
    [],
  );
  const querySources = safe(
    'query sources',
    () => companyQuerySourceOffers(catalogue),
    [],
  );
  const programs = safe(
    'programs',
    () =>
      (
        (definition as { logicBlocks?: readonly LogicBlockDefinition[] })
          .logicBlocks ?? []
      )
        .filter((block) => !isCompanyRule(block) && !isDrawing(block))
        .map(({ compiled, ...block }) => {
          void compiled;
          return block;
        }),
    [],
  );
  const idlePrograms = safe(
    'idle programs',
    () => {
      const queries = companyQueries(definition);
      return queries.ids.filter((id) => typeof queries.of(id) === 'string');
    },
    [],
  );
  const lineBilling = safe(
    'line billing',
    () => [
      ...lineBillingTargets(definition),
      ...takenBillingTargets(definition),
    ],
    [],
  );
  const shareBilling = safe(
    'billing in shares',
    () => shareBillingTargets(definition),
    [],
  );
  const billDays = safe(
    'the day of a bill',
    () => billDayButtons(definition),
    [],
  );
  const readied = safe(
    'what is ready to bill',
    () => readyButtons(definition),
    [],
  );
  const answered = safe(
    'what the answers of a button become',
    () => answerButtons(definition),
    [],
  );
  const filed = safe(
    'which files a button takes along',
    () => fileButtons(definition),
    [],
  );
  const conditioned = safe(
    'when a button is there',
    () => conditionButtons(definition),
    [],
  );
  const billRules = safe(
    'what the lines of a bill are',
    () => billRuleButtons(definition),
    [],
  );
  const stageBills = safe(
    'stages that prepare a bill',
    () => stageBillTargets(definition, linksHere()),
    [],
  );
  const worded = safe(
    'words of billing buttons',
    () => wordedButtons(definition),
    [],
  );
  const bookedTimes = safe(
    'the time of a booking',
    () => bookedTimeOffers(definition),
    [],
  );
  const madeTotals = safe(
    'totals of what a button made',
    () => madeTotalOffers(asCompiled()),
    [],
  );
  const timeBilling = safe(
    'clocked time billing',
    () => timeBillingTargets(definition),
    [],
  );
  const collect = safe('collect', () => collectTargets(definition), []);
  const salesTax = safe('sales tax', () => salesTaxTargets(definition), []);
  const taxRules = safe('tax rules', () => taxRulesTargets(definition), []);
  const documentGenerations = safe(
    'document generation',
    () => documentGenerationTargets(definition),
    [],
  );
  const pressUndos = safe('press undo', () => pressUndoTargets(definition), []);
  const lineMoves = safe('line move', () => lineMoveTargets(definition), []);
  const bookingSlotTasks = safe(
    'booking role Tasks',
    () => bookingSlotTasksTargets(definition),
    [],
  );
  const bookingSlotStock = safe(
    'booking role stock',
    () => slotStockTargets(definition),
    [],
  );
  const bookingSlotPeriods = safe(
    'booking role dates',
    () => slotPeriodTargets(definition),
    [],
  );
  const bookingSlotExchange = safe(
    'booking role exchange',
    () => slotExchangeTargets(definition),
    [],
  );
  const bookingSlotLate = safe(
    'booking role late hand-over',
    () => slotLateTargets(definition),
    [],
  );
  const bookingSlotMaking = safe(
    'booking role asking',
    () => slotMakingTargets(definition),
    [],
  );
  const bookingSlotCorrections = safe(
    'booking role corrections',
    () => slotCorrectionsTargets(definition),
    [],
  );
  const lifecycleActions = safe(
    'more actions',
    () => lifecycleActionTargets(definition),
    [],
  );
  const bookingSlotLosses = safe(
    'booking role losses',
    () => slotLossesTargets(definition),
    [],
  );
  const bookingSlotDates = safe(
    'booking role change of dates',
    () => slotDatesTargets(definition),
    [],
  );
  const bookingSlotDownTime = safe(
    'booking role down time',
    () => slotPauseTargets(definition),
    [],
  );
  const bookingSlotKinds = safe(
    'booking role down time',
    () => slotKindTargets(definition),
    [],
  );
  const bookingSlotChargeStop = safe(
    'booking role charge stop',
    () => slotStopTargets(definition),
    [],
  );
  const bookingSlotMoments = safe(
    'booking role collection',
    () => slotMomentsTargets(definition),
    [],
  );
  return {
    ...(lineBilling.length ? { lineBilling } : {}),
    ...(shareBilling.length ? { shareBilling } : {}),
    ...(worded.length ? { wordedButtons: worded } : {}),
    ...(readied.length ? { readyButtons: readied } : {}),
    ...(billDays.length ? { billDays } : {}),
    ...(conditioned.length ? { conditionButtons: conditioned } : {}),
    ...(answered.length ? { answerButtons: answered } : {}),
    ...(filed.length ? { fileButtons: filed } : {}),
    ...(billRules.length ? { billRules } : {}),
    ...(stageBills.length ? { stageBills } : {}),
    ...(timeBilling.length ? { timeBilling } : {}),
    ...(madeTotals.length ? { madeTotals } : {}),
    ...(bookedTimes.length ? { bookedTimes } : {}),
    ...(collect.length ? { collect } : {}),
    ...(salesTax.length ? { salesTax } : {}),
    ...(taxRules.length ? { taxRules } : {}),
    ...(documentGenerations.length ? { documentGenerations } : {}),
    ...(pressUndos.length ? { pressUndos } : {}),
    ...(lineMoves.length ? { lineMoves } : {}),
    ...(bookingSlotTasks.length ? { bookingSlotTasks } : {}),
    ...(bookingSlotStock.length ? { bookingSlotStock } : {}),
    ...(bookingSlotPeriods.length ? { bookingSlotPeriods } : {}),
    ...(bookingSlotExchange.length ? { bookingSlotExchange } : {}),
    ...(bookingSlotDates.length ? { bookingSlotDates } : {}),
    ...(bookingSlotCorrections.length ? { bookingSlotCorrections } : {}),
    ...(bookingSlotLate.length ? { bookingSlotLate } : {}),
    ...(bookingSlotMaking.length ? { bookingSlotMaking } : {}),
    ...(bookingSlotLosses.length ? { bookingSlotLosses } : {}),
    ...(lifecycleActions.length ? { lifecycleActions } : {}),
    ...(bookingSlotDownTime.length ? { bookingSlotDownTime } : {}),
    ...(bookingSlotKinds.length ? { bookingSlotKinds } : {}),
    ...(bookingSlotChargeStop.length ? { bookingSlotChargeStop } : {}),
    ...(bookingSlotMoments.length ? { bookingSlotMoments } : {}),
    ...(linkedSteps.length ? { linkedSteps } : {}),
    ...(removals.length ? { linkedStepRemovals: removals } : {}),
    ...(openedRecords.length ? { openedRecords } : {}),
    ...(openedRemovals.length ? { openedRecordRemovals: openedRemovals } : {}),
    ...(lineStock.length ? { lineStock } : {}),
    ...(moveKinds.length ? { moveKinds } : {}),
    ...(editStages.length ? { editStages } : {}),
    ...(lineStockEdits.length ? { lineStockEdits } : {}),
    ...(ratePlanBindings.plans.length && ratePlanBindings.billedTypes.length
      ? { ratePlanBindings }
      : {}),
    ...(queryLists.length ? { queryLists } : {}),
    ...(querySources.length ? { querySources } : {}),
    ...(programs.length ? { programs } : {}),
    ...(idlePrograms.length ? { idlePrograms } : {}),
  };
}

/** CROSS-RECORD-RULES §2.4: the moves that can wait, from the definition. */
function guardMoveOffers(definition: unknown): {
  guardMoves?: readonly GuardMoveTarget[];
} {
  try {
    const offered = guardMoveTargets(
      definition as Parameters<typeof guardMoveTargets>[0],
    );
    return offered.length ? { guardMoves: offered } : {};
  } catch {
    noteUnreadOffer();
    return {};
  }
}

/** BOOKING-SLOT-UI slice 3: the roles a state limit may be set on. */
function bookingStatesOffers(definition: unknown): {
  bookingStates?: readonly BookingStatesTarget[];
} {
  try {
    const offered = bookingStatesTargets(definition);
    return offered.length ? { bookingStates: offered } : {};
  } catch {
    noteUnreadOffer();
    return {};
  }
}

/** WORK-LOG §5.3: the Customize entries for a work log, from the definition. */
function workLogOffers(definition: unknown): {
  workLogs?: readonly WorkLogTarget[];
} {
  try {
    const offered = workLogTargets(
      definition as Parameters<typeof workLogTargets>[0],
    );
    return offered.length ? { workLogs: offered } : {};
  } catch {
    noteUnreadOffer();
    return {};
  }
}

/** BOM-1: the Customize offers for "Fill lines from a linked record". */
function lineFillTargets(definition: unknown): {
  lineFills?: readonly LineFillOffer[];
} {
  try {
    const offered = lineFillOffers(
      definition as Parameters<typeof lineFillOffers>[0],
    );
    return offered.length ? { lineFills: offered } : {};
  } catch {
    noteUnreadOffer();
    return {};
  }
}

/** A choice the posting-rule form offers: the submitted value and its label. */
export interface PostingRuleFormChoice {
  readonly value: string;
  readonly label: string;
}

/**
 * POSTING-RULES-3: one type the form "When <record> posts to the books" may
 * post, every choice labelled. Amount values are `field <fieldId>`,
 * `lineSum <relationId> <fieldId>`, `line <relationId> <fieldId>` or
 * `balance`; dimension values are `<scope> <relationId>` (scope `header` or
 * the line table's relation). Only what `postingRuleTargetsOf` offers is
 * listed, plus the dimension links the model accepts.
 */
export interface PostingRuleFormTarget {
  readonly entityId: string;
  readonly label: string;
  readonly hasRule: boolean;
  /**
   * BATCH-249C (review R3): the type's rule in force or ended. A new rule
   * keeps its two steps (the apply function refuses any other); `ended`
   * says the steps taken since posted nothing.
   */
  readonly rule?: {
    readonly postStep: string;
    readonly reverseStep?: string;
    readonly ended: boolean;
    /** RULE-ACCOUNT-1: a rule of before, which has never booked: the change that
     * switches it on, which makes the same rule again. */
    readonly still?: Extract<
      SingleCustomizationPatch,
      { kind: 'addPostingRule' }
    >;
  };
  readonly steps: readonly PostingRuleFormChoice[];
  readonly dates: readonly PostingRuleFormChoice[];
  readonly currencies: readonly PostingRuleFormChoice[];
  readonly amounts: readonly PostingRuleFormChoice[];
  readonly dimensions: readonly PostingRuleFormChoice[];
  readonly roles: readonly PostingRuleFormChoice[];
  /** Each field and link ID the choices name, by its label (the sentence's words). */
  readonly labels: Readonly<Record<string, string>>;
}

const sameRuleAgain = (
  rule: PostingRuleDeclaration,
): Extract<SingleCustomizationPatch, { kind: 'addPostingRule' }> => ({
  kind: 'addPostingRule',
  schemaVersion: 'v6',
  entity: rule.sourceTypeId,
  ...(rule.lineRelationId !== undefined && {
    lineRelation: rule.lineRelationId,
  }),
  postStep: rule.postStepId,
  ...(rule.reverseStepId !== undefined && { reverseStep: rule.reverseStepId }),
  dateField: rule.dateFieldId,
  currencyField: rule.currencyFieldId,
  replace: true,
  legs: rule.legs.map((leg) => ({ ...leg, amount: { ...leg.amount } })),
});

function postingRuleFormsOf(
  definition: Parameters<typeof customizationTargets>[0],
  targets: readonly PostingRuleTarget[],
): PostingRuleFormTarget[] {
  const fieldLabel = (id: string) =>
    String(definition.fields.find((f) => f.fieldId === id)?.label ?? id);
  const relations = (definition.relations ?? []).filter(
    (r) => r.lifecycle !== 'retired',
  );
  const relationLabel = (id: string) =>
    String(relations.find((r) => r.relationId === id)?.label ?? id);
  const dimensionTargets = new Set([
    ...(definition.costObjects ?? []).map((c) => c.entityId),
    // SHOP-RESULT-1A: a posting rule gets the company's own kinds in a later
    // slice, with its undo.
    ...(definition.ledgerDimensions ?? [])
      .filter((d) => d.label === undefined)
      .map((d) => d.entityId),
  ]);
  const dimensionLinks = (owner: string, scope: string, suffix: string) =>
    relations
      .filter(
        (r) =>
          (r.sourceEntity as Json | undefined)?.targetId === owner &&
          r.cardinality === 'manyToOne' &&
          r.ownership === 'reference' &&
          dimensionTargets.has(
            String((r.targetEntity as Json | undefined)?.targetId),
          ),
      )
      .map((r) => ({
        value: `${scope} ${String(r.relationId)}`,
        label: `${String(r.label)}${suffix}`,
      }));
  const choice = (id: string) => ({ value: id, label: fieldLabel(id) });
  const roleLabel = (id: string) => {
    const name = id.split('.').at(-1)!.replaceAll('_', ' ');
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  return targets.map((target) => {
    const tables = target.lineTables.map((table) => ({
      ...table,
      label: relationLabel(table.relationId),
      lineEntityId: String(
        (
          relations.find((r) => r.relationId === table.relationId)
            ?.sourceEntity as Json | undefined
        )?.targetId ?? '',
      ),
    }));
    const rule = (definition.postingRules ?? []).find(
      (r) => r.sourceTypeId === target.entityId,
    );
    return {
      entityId: target.entityId,
      label: target.label,
      hasRule: target.hasRule,
      ...(rule?.postStepId === undefined
        ? {}
        : {
            rule: {
              postStep: rule.postStepId,
              ...(rule.reverseStepId === undefined
                ? {}
                : { reverseStep: rule.reverseStepId }),
              ended: rule.retired === true,
              ...(!rule.switchedOn &&
                rule.retired !== true && {
                  still: sameRuleAgain(rule as PostingRuleDeclaration),
                }),
            },
          }),
      steps: target.steps.map((step) => ({
        value: step.transitionId,
        label: step.label,
      })),
      dates: target.dateFields.map(choice),
      currencies: target.currencyFields.map(choice),
      amounts: [
        ...target.amountFields.map((id) => ({
          value: `field ${id}`,
          label: fieldLabel(id),
        })),
        ...tables.flatMap((table) =>
          table.amountFields.flatMap((id) => [
            {
              value: `lineSum ${table.relationId} ${id}`,
              label: `Total of ${fieldLabel(id)} on the ${table.label}`,
            },
            {
              value: `line ${table.relationId} ${id}`,
              label: `Each line's ${fieldLabel(id)} (${table.label}, one line each)`,
            },
          ]),
        ),
        { value: 'balance', label: 'What the other lines leave' },
      ],
      dimensions: [
        ...dimensionLinks(target.entityId, 'header', ''),
        ...tables.flatMap((table) =>
          dimensionLinks(
            table.lineEntityId,
            table.relationId,
            ` (on each of the ${table.label})`,
          ),
        ),
      ],
      roles: target.roleIds.map((id) => ({ value: id, label: roleLabel(id) })),
      labels: Object.fromEntries([
        ...[
          ...target.dateFields,
          ...target.currencyFields,
          ...target.amountFields,
          ...tables.flatMap((table) => table.amountFields),
        ].map((id) => [id, fieldLabel(id)]),
        ...relations.map((r) => [
          String(r.relationId),
          relationLabel(String(r.relationId)),
        ]),
      ]),
    };
  });
}

/** POSTING-RULES-1: one type a posting rule may post, with what it may name. */
export interface PostingRuleTarget {
  readonly entityId: string;
  readonly label: string;
  readonly hasRule: boolean;
  readonly steps: readonly { transitionId: string; label: string }[];
  readonly dateFields: readonly string[];
  readonly currencyFields: readonly string[];
  readonly amountFields: readonly string[];
  readonly lineTables: readonly {
    relationId: string;
    amountFields: readonly string[];
  }[];
  readonly roleIds: readonly string[];
}

function postingRuleTargetsOf(
  definition: Parameters<typeof customizationTargets>[0],
  entityLabel: ReadonlyMap<string, string>,
): PostingRuleTarget[] {
  const live = (x: Json) => x.lifecycle !== 'retired';
  const fieldsOf = (
    entityId: string,
    kind: string,
    extra?: (f: Json) => boolean,
  ) =>
    definition.fields
      .filter(
        (f) =>
          live(f) &&
          (f.entity as Json | undefined)?.targetId === entityId &&
          (f.fieldType as Json | undefined)?.kind === kind &&
          (!extra || extra(f)),
      )
      .map((f) => String(f.fieldId))
      .sort();
  const posted = new Set(
    (definition.operations ?? []).flatMap((op) => {
      const header = (op.documentPosting as Json | undefined)?.header as
        Json | undefined;
      return header ? [String(header.entity)] : [];
    }),
  );
  return definition.entities
    .filter(
      (e) =>
        live(e) &&
        isTenantId(String(e.entityId)) &&
        e.companyOwnership === 'entityOwned' &&
        !posted.has(String(e.entityId)),
    )
    .flatMap((e) => {
      const entityId = String(e.entityId);
      const machines = (definition.stateMachines ?? []).filter(
        (m) => live(m) && (m.entity as Json | undefined)?.targetId === entityId,
      );
      if (machines.length !== 1) return [];
      const steps = ((machines[0]!.transitions ?? []) as Json[]).map((t) => ({
        transitionId: String(t.transitionId),
        label: String(t.label),
      }));
      const dateFields = fieldsOf(
        entityId,
        'dateFieldType',
        (f) => f.presence === 'required',
      );
      const currencyFields = fieldsOf(
        entityId,
        'textFieldType',
        (f) =>
          f.presence === 'required' &&
          (f.fieldType as Json).maximumLength === 3,
      );
      if (!steps.length || !dateFields.length || !currencyFields.length)
        return [];
      const lineTables = (definition.relations ?? [])
        .filter(
          (r) =>
            live(r) &&
            r.ownership === 'parentScopedChild' &&
            (r.targetEntity as Json | undefined)?.targetId === entityId,
        )
        .map((r) => ({
          relationId: String(r.relationId),
          amountFields: fieldsOf(
            String((r.sourceEntity as Json).targetId),
            'exactDecimalFieldType',
          ),
        }));
      return [
        {
          entityId,
          label: entityLabel.get(entityId) ?? entityId,
          hasRule: (definition.postingRules ?? []).some(
            (r) => r.sourceTypeId === entityId && r.retired !== true,
          ),
          steps,
          dateFields,
          currencyFields,
          amountFields: fieldsOf(entityId, 'exactDecimalFieldType'),
          lineTables,
          roleIds: Object.keys(POSTING_RULE_ROLES).sort(),
        },
      ];
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** CODE-SCREEN-1: nothing at all for a design without a drawing. */
function drawingsOf(definition: object): {
  readonly drawings?: NonNullable<CustomizationTargets['drawings']>;
} {
  const { logicBlocks = [] } = definition as {
    logicBlocks?: readonly LogicBlockDefinition[];
  };
  const drawings = logicBlocks.filter(isDrawing).map((block) => {
    const list = drawnListOf(definition, block);
    return typeof list === 'string' ? { ...block, idle: list } : block;
  });
  return drawings.length ? { drawings } : {};
}

/** FORMULAS-1: the fields of a record type that hold no number. A stage is no
 * choice here: actions move it. */
function kindsOf(
  definition: {
    readonly fields: readonly Json[];
    readonly stateMachines?: readonly Json[];
  },
  entityId: unknown,
): readonly {
  readonly fieldId: string;
  readonly label: string;
  readonly holds: 'text' | 'yesNo' | 'choice' | 'date';
  readonly options?: readonly { readonly id: string; readonly label: string }[];
  readonly most?: number;
}[] {
  const stages = new Set(
    (definition.stateMachines ?? []).map(
      (machine) => (machine.stateField as Json | undefined)?.fieldId,
    ),
  );
  const kinds = {
    textFieldType: 'text',
    booleanFieldType: 'yesNo',
    enumFieldType: 'choice',
    dateFieldType: 'date',
  } as const;
  return definition.fields.flatMap((field) => {
    const type = field.fieldType as Json | undefined;
    const kind = String(type?.kind);
    if (
      (field.entity as Json | undefined)?.targetId !== entityId ||
      field.lifecycle !== 'active' ||
      (field.classification !== 'public' &&
        field.classification !== 'internal') ||
      !Object.hasOwn(kinds, kind) ||
      stages.has(field.fieldId)
    )
      return [];
    const holds = kinds[kind as keyof typeof kinds];
    return [
      {
        fieldId: String(field.fieldId),
        label: String(field.label),
        holds,
        ...(holds === 'choice'
          ? {
              options: (type!.options as readonly Json[]).map((option) => ({
                id: String(option.optionId),
                label: String(option.label),
              })),
            }
          : {}),
        ...(holds === 'text' ? { most: Number(type!.maximumLength) } : {}),
      },
    ];
  });
}
